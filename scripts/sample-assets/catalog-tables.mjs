// The catalog's tables in threepipe cloud (services/cloud/teenybase.ts, src/catalog.ts): reading them with the admin token,
// and writing assets through POST /api/v1/catalog/assets, which writes an asset's row, its files, tags and parts in one D1
// batch. Shared by insert-catalog.mjs, migrate-schema.mjs and the patch scripts.
//
// An asset as it is written (the endpoint derives `key`, `files_main` and the tag rows from it):
//   {kind, source, name, label, tags: [...], license, authors: [...], source_url, url, thumb_url, video_url, size,
//    triangles, poly, status, commercial, attribution, metadata: {...}, files: [{format, variant, url, is_default, ...}],
//    parts: [{kind: 'texture', name, role, width, height, thumb_url, metadata}], id?, created?}
// kind is the viewer that shows it (CATALOG_KINDS below), source who made it; the key is `<source>/<name>`.
// A row of catalog.json (build-catalog.mjs) has an older shape: JSON text columns and the files in metadata.files.
// toAsset() turns one into an asset, and assetProblems() checks it as the Worker does (the contract of 2026-12-14:
// tmp/cloud-catalog-review/fix-contract.md), so a set is checked here before anything is written.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import parseSpdx from 'spdx-expression-parse'
import {unknownFacets} from './facets.mjs'
import {fileView, FRAMES_MAX, kindFilesProblem} from './kind-files.mjs'

/** The kinds (services/cloud/src/catalog.ts CATALOG_KINDS): one kind is one viewer of /samples and one renderer here */
export const CATALOG_KINDS = ['model', 'material', 'environment', 'texture', 'page', 'animation', 'link', 'image', 'file']
/**
 * The statuses (validated in the Worker; no SQL CHECK): ok (listed), wip (shows, but not right yet), broken (doesn't load
 * or render), hidden (left out of lists: a duplicate, or replaced), pending (a submission waiting for review).
 */
export const CATALOG_STATUSES = ['ok', 'wip', 'broken', 'hidden', 'pending']
/**
 * The statuses our own markers set: `metadata.<status>` holds the reason (`metadata.broken: "…"`), the first one found
 * wins. Never a source's tags: ambientCG's `broken` tag describes broken tiles, not the asset.
 */
export const MARKED_STATUSES = ['broken', 'wip', 'hidden']
/**
 * The relations of threepipe_asset_links, snake_case (services/cloud/src/catalogRules.ts CATALOG_RELATIONS):
 *   uses            a page or a world uses the assets it shows or loads
 *   preview_on      an animation's preview and live view play it on this model (any model with its `rig:` tag can)
 *   variant_of      the same asset in another form, look or copy
 *   generated_by    the generator or kit that builds it
 *   derived_from    a remix or a seed variant of it; a port or conversion of it (code or data came from it: a generator
 *                   from the library it ports, an asset from the game it was taken from)
 *   based_on        made by its method or design, nothing copied (a generator from the paper or library it follows)
 *   optimized_from  an optimized copy of it
 */
export const CATALOG_RELATIONS = ['uses', 'preview_on', 'variant_of', 'generated_by', 'derived_from', 'optimized_from', 'based_on']
export const AUTHOR_ROLES = ['author', 'co-author', 'original', 'tool']
export const AUTHOR_KINDS = ['person', 'organisation', 'ai']
/** Columns of an asset row that are copied as they are */
const COPY = ['kind', 'source', 'name', 'label', 'license', 'source_url', 'url', 'thumb_url', 'video_url', 'size', 'triangles', 'poly']
/** A file's own fields (threepipe_asset_files); anything else of a file goes into its metadata */
const FILE_FIELDS = ['format', 'variant', 'version', 'resolution', 'lod', 'label', 'url', 'size', 'triangles', 'width', 'height', 'load_as', 'maps', 'map_urls', 'normal_convention']
const SLUG = /^[a-z0-9][a-z0-9._-]{0,79}$/, NAME = /^[A-Za-z0-9._-]{1,160}$/
/** A file's format or variant: lower-case letters, digits and dashes */
const TOKEN = /^[a-z0-9][a-z0-9.+-]{0,39}$/

/* ---------- licences ---------- */

// what each licence allows: commercial 1 yes, 0 no, null not known; attribution 1 when it asks for credit.
// `neutral` parts don't decide either (a legal mark: a trademark notice for a logo, not a licence of the asset)
const TERMS = [
    [/^(CC0-1\.0|Unlicense|0BSD|MIT-0|CC-PDDC)$/, {commercial: 1, attribution: 0}],
    // LicenseRef-CC-BY, -SA, -ND: a Creative Commons licence its source gives without a version (the guide)
    [/^(LicenseRef-)?CC-BY(-SA|-ND)?(-\d\.\d)?$/, {commercial: 1, attribution: 1}],
    [/^(LicenseRef-)?CC-BY-NC(-SA|-ND)?(-\d\.\d)?$/, {commercial: 0, attribution: 1}],
    [/^(MIT|Apache-2\.0|BSD-2-Clause|BSD-3-Clause|ISC|Zlib)$/, {commercial: 1, attribution: 1}],
    // copyleft: commercial use allowed, with the licence and credit kept (the Voron printhead)
    [/^(GPL|LGPL|AGPL)-[23]\.0(-only|-or-later)$/, {commercial: 1, attribution: 1}],
    // Japan's Public Data License 1.0 (compatible with CC BY 4.0: PLATEAU) and the Web3D Consortium's BSD-style licence
    // of its Savage examples (https://www.web3d.org/x3d/content/examples/license.html)
    [/^LicenseRef-(PDL-1\.0|Web3D-Savage)$/, {commercial: 1, attribution: 1}],
    // NASA's images and media: not copyrighted, NASA asks to be credited and not to imply its endorsement
    // (https://www.nasa.gov/nasa-brand-center/images-and-media/)
    [/^LicenseRef-NASA-Media$/, {commercial: 1, attribution: 1}],
    // ShareTextures' "custom CC0-based license" (https://www.sharetextures.com/p/license): any use, commercial too, with no
    // credit, but no redistribution of the files without its written permission, so not CC0-1.0
    [/^LicenseRef-ShareTextures$/, {commercial: 1, attribution: 0}],
    // limited to testing (the guide: the CRYENGINE and 3DRT models)
    // OpenGame's Game Character Database: free in one's own games, also sold ones, without credit; no redistribution (a link only)
    [/^LicenseRef-OpenGame-GCD$/, {commercial: 1, attribution: 0}],
    [/^LicenseRef-(3DRT-Testing|CRYENGINE-Agreement)$/, {commercial: 0, attribution: 1}],
    [/^LicenseRef-LegalMark-/, 'neutral'],
]
const termsOf = id => TERMS.find(([re]) => re.test(id))?.[1] ?? {commercial: null, attribution: 1}

/**
 * {commercial, attribution} of an SPDX expression. AND: every part applies (commercial only when all allow it, credit
 * when any asks); OR: the user picks (commercial when any allows it, no credit when any needs none). `;` is read as AND
 * (a note like "CC0-1.0; environment map CC-BY-3.0"), and the licence id is the last word of a part. Not known (no
 * licence, or one not in TERMS): commercial null, attribution 1.
 */
export function licenceTerms(license) {
    if (!license || !String(license).trim()) return {commercial: null, attribution: 1}
    // tokens: parentheses, the operators, and runs of other words (a run is one licence: its last word is the id)
    const tokens = String(license).replace(/\s+WITH\s+\S+/g, '').match(/\(|\)|;|[^\s();]+/g) ?? []
    let i = 0
    const UNKNOWN = {commercial: null, attribution: 1}
    const all = parts => { // AND: every part applies; 'neutral' parts don't count
        parts = parts.filter(p => p !== 'neutral')
        if (!parts.length) return 'neutral'
        const c = parts.map(p => p.commercial)
        return {commercial: c.includes(0) ? 0 : c.includes(null) ? null : 1, attribution: parts.some(p => p.attribution) ? 1 : 0}
    }
    const any = alts => { // OR: the user picks the most open alternative
        alts = alts.map(a => a === 'neutral' ? UNKNOWN : a)
        const c = alts.map(a => a.commercial)
        return {commercial: c.includes(1) ? 1 : c.includes(null) ? null : 0, attribution: alts.some(a => !a.attribution) ? 0 : 1}
    }
    const factor = () => {
        if (tokens[i] === '(') { i++; const v = expr(); if (tokens[i] === ')') i++; return v }
        const words = []
        while (i < tokens.length && !['(', ')', ';', 'AND', 'OR'].includes(tokens[i])) words.push(tokens[i++])
        return words.length ? termsOf(words[words.length - 1]) : 'neutral'
    }
    const term = () => {
        const parts = [factor()]
        while (tokens[i] === 'AND' || tokens[i] === ';') { i++; parts.push(factor()) }
        return all(parts)
    }
    const expr = () => {
        const alts = [term()]
        while (tokens[i] === 'OR') { i++; alts.push(term()) }
        return alts.length === 1 ? alts[0] : any(alts)
    }
    const v = expr()
    return v === 'neutral' ? UNKNOWN : v
}

/* ---------- the older shape → an asset ---------- */

const parse = (v, fallback) => v === null || v === undefined || v === '' ? fallback : typeof v === 'string' ? JSON.parse(v) : v

/**
 * The status from our own markers: `metadata.broken`, `metadata.wip` or `metadata.hidden` (the reason, text), the first
 * of MARKED_STATUSES found; else ok. Tags never set it (a source's tag `broken` describes the asset: broken tiles).
 */
export function statusOf(metadata) {
    return MARKED_STATUSES.find(s => typeof metadata?.[s] === 'string' && metadata[s].trim()) ?? 'ok'
}

/**
 * A tag as the catalog keeps it: trimmed, inner whitespace one space, lower-case (NFC). Facets (`prefix:value`,
 * facets.mjs) are lower-case too. The same tag twice is one.
 */
export const normaliseTag = t => String(t).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
export const normaliseTags = tags => [...new Set(tags.map(normaliseTag).filter(Boolean))]

/** The extension of a URL's path, lower-case: `…/a.glb` → glb, `…/x.glb.zip` → zip, `…/index.html?scene=props` → html */
export function extensionOf(url) {
    if (!url) return undefined
    let pathname
    try { pathname = new URL(url).pathname } catch { return undefined }
    const last = pathname.split('/').pop() ?? ''
    let name = last
    try { name = decodeURIComponent(last) } catch { /* a malformed escape: the name as it is */ }
    const ext = /\.([A-Za-z0-9]{1,10})$/.exec(name)?.[1]?.toLowerCase()
    return ext && ({jpeg: 'jpg', htm: 'html', tif: 'tiff'}[ext] ?? ext)
}

/**
 * Formats of before 2026-12-14 that were not the file's own: a variant of a glTF (Khronos' glTF-Draco, glTF-KTX-BasisU,
 * ...; Blender's Draco GLB) by its name here, or what loads it (`tpgen`, `page`, `tileset`, which load_as or the page
 * frame says) or what is in a zip (glb) — those become the file's extension with no variant. `maps` was an ambientCG map
 * set (single images).
 */
const VARIANT_NAMES = {'gltf-embedded': 'embedded', 'binary-ktx-etc1s-draco': 'ktx2-etc1s-draco', 'ktx-basisu-draco': 'ktx2-draco', maps: 'maps',
    ...Object.fromEntries(['draco', 'ktx2', 'meshopt', 'meshopt-ext', 'quantized', 'webp', 'jpg', 'jpg-png', 'ibl'].map(v => [v, v]))}

/**
 * A metadata.files entry with `format` the extension the file loads with (its URL's: glb, gltf, hdr, exr, zip, js,
 * html, json, ...; a map set's maps') and `variant` what tells it from the plain file of the same format, resolution
 * and lod (draco, ktx2, meshopt, quantized, webp, embedded, ibl, png, facial, studio, ...). An entry already in this
 * shape is kept; one of before has its old format read as above. A loader of its own stays `load_as` (acgzip,
 * phmatgltf, tpgen, tileset).
 */
export function fileShape(f) {
    const ext = extensionOf(f.url ?? Object.values(f.map_urls ?? {})[0])
    const old = f.format
    let variant = f.variant ?? null
    // any other old format named the file's loader (tpgen, page, tileset) or what is in a zip (glb): no variant
    if (!variant && old && old !== ext) variant = VARIANT_NAMES[old] ?? null
    const out = {...f, format: ext ?? old}
    if (variant) out.variant = variant
    else delete out.variant
    return out
}

const URL_COLUMNS = ['url', 'thumb_url', 'video_url', 'source_url']
/** A URL with its spaces encoded (Khronos' `Box With Spaces`): a space is never part of a URL */
const encodeSpaces = u => typeof u === 'string' ? u.replace(/ /g, '%20') : u ?? null

/** A metadata.files entry as a file of the files table: its own fields, the rest in its metadata */
export function toFile(entry) {
    const f = fileShape({...entry, ...entry.url ? {url: encodeSpaces(entry.url)} : {}})
    const out = {}
    for (const k of FILE_FIELDS) if (f[k] !== undefined && f[k] !== null && f[k] !== '') out[k] = f[k]
    const rest = Object.fromEntries(Object.entries(f).filter(([k, v]) => k !== 'default' && !FILE_FIELDS.includes(k) && v !== undefined && v !== null))
    if (Object.keys(rest).length) out.metadata = rest
    out.is_default = !!f.default
    return out
}

/** '1k' → 1024, '1.5k' → 1536, '2048' → 2048 (as the Worker reads a resolution); NaN for anything else */
export const pixelsOf = r => {
    const m = /^(\d+(?:\.\d+)?)(k?)$/i.exec(String(r ?? ''))
    return m ? Number(m[1]) * (m[2] ? 1024 : 1) : NaN
}

/**
 * The files of an environment (metadata.files entries, `default` on one) with a single HDR or EXR as the default when
 * the default needs a loader of its own (`load_as`: ambientCG's zips, acgzip): the one nearest `near` in resolution.
 * Any app's setEnvironmentMap opens it, and the stable link gives it; the zip stays one of the files. Unchanged when
 * there is no such file or the default needs no loader.
 */
export function singleFileDefault(entries, near = '2k') {
    const def = entries.find(f => f.default)
    if (!def?.load_as) return entries
    const target = pixelsOf(near)
    const singles = entries.filter(f => f.url && ['hdr', 'exr'].includes(extensionOf(f.url)) && pixelsOf(f.resolution) > 0)
        .sort((a, b) => Math.abs(Math.log(pixelsOf(a.resolution) / target)) - Math.abs(Math.log(pixelsOf(b.resolution) / target)))
    if (!singles.length) return entries
    const was = {...def}
    delete was.default
    return [{default: true, ...singles[0]}, was, ...entries.filter(f => f !== def && f !== singles[0])]
}

/**
 * Files that only their maps' image format tells apart (ambientCG's 1K-JPG and 1K-PNG zips: the same format, resolution
 * and lod) get it as their variant, except those in the default file's maps format (the plain ones): `?variant=png`.
 */
export function mapsVariants(files) {
    const plain = files.find(f => f.is_default)?.maps
    const key = f => [f.format, f.variant ?? '', f.resolution ?? '', f.lod ?? ''].join('|')
    const groups = new Map()
    for (const f of files) groups.set(key(f), [...groups.get(key(f)) ?? [], f])
    return files.map(f => !f.variant && f.maps && f.maps !== plain && groups.get(key(f)).length > 1 && new Set(groups.get(key(f)).map(g => g.maps)).size > 1
        ? {...f, variant: f.maps} : f)
}

/**
 * An asset to write from a row in the older shape (catalog.json, or a row migrate-schema converted): the files out of
 * metadata.files (fileShape), the status from our markers (statusOf), the tags normalised, commercial and attribution
 * from the licence, its parts as they are. `problems` lists what stops it (nothing is written for such a row): the
 * row's shape and everything assetProblems() checks. `created` and the row's `id` are kept when `keepCreated` (a copy,
 * or the migration).
 */
export function toAsset(row, {keepCreated = false} = {}) {
    const problems = []
    const id = `${row.source}/${row.name}`
    if (row.set_name !== undefined && row.source === undefined) problems.push('set_name: the row is in the shape of before 2026-12-10 (convert it: npm run assets -- migrate-schema --convert)')
    let tags = [], metadata = {}, authors = null
    try { tags = parse(row.tags, []) } catch { problems.push('tags are not JSON') }
    try { metadata = parse(row.metadata, {}) } catch { problems.push('metadata is not JSON') }
    try { authors = parse(row.authors, null) } catch { problems.push('authors are not JSON') }
    if (!Array.isArray(tags)) { problems.push('tags are not an array'); tags = [] }
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) { problems.push('metadata is not an object'); metadata = {} }
    const {files: entries = [], ...rest} = metadata
    if (!Array.isArray(entries)) problems.push('metadata.files is not an array')
    const files = mapsVariants((Array.isArray(entries) ? entries : []).map(toFile))
    let parts = []
    try { parts = parse(row.parts, []) } catch { problems.push('parts are not JSON') }
    if (!Array.isArray(parts)) { problems.push('parts are not an array'); parts = [] }
    const asset = {
        ...Object.fromEntries(COPY.map(k => [k, URL_COLUMNS.includes(k) ? encodeSpaces(row[k]) : row[k] ?? null])),
        tags: normaliseTags(tags),
        authors,
        status: statusOf(rest),
        ...licenceTerms(row.license),
        metadata: rest,
        files,
        parts,
        ...keepCreated && row.created ? {created: row.created} : {},
        ...keepCreated && row.id ? {id: row.id} : {},
    }
    // a file's metadata.view from its default file's format, as the Worker writes it (one stored before FILE_VIEWS
    // changed is replaced, not refused)
    if (asset.kind === 'file' && files.length) asset.metadata = {...asset.metadata, view: fileView((files.find(f => f.is_default) ?? files[0]).format)}
    problems.push(...assetProblems(asset))
    return {id, asset, problems}
}

/* ---------- the checks (the Worker's, as the contract of 2026-12-14 sets them) ---------- */

/** An absolute http(s) URL with no spaces or control characters (catalogRules.ts httpUrl) */
const isUrl = u => {
    // eslint-disable-next-line no-control-regex -- control characters are what it refuses
    if (typeof u !== 'string' || !u || u.length > 2000 || /[\s\u0000-\u001f\u007f]/.test(u)) return false
    try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') && !!x.hostname } catch { return false }
}
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * A licence written as a note (`CC0-1.0; environment map CC-BY-3.0`: the research scenes' README) as an SPDX expression,
 * every part's id joined with AND (licenceTerms reads `;` the same way), and the note kept: {license, note}. A valid
 * expression stays as it is (note undefined); one this can't read gives license undefined.
 */
export function spdxOf(text) {
    if (text === null || text === undefined || !licenceProblem(text)) return {license: text ?? null}
    const ids = String(text).split(';').map(part => part.trim().split(/\s+/).pop())
    const license = ids.join(' AND ')
    return licenceProblem(license) ? {license: undefined, note: String(text)} : {license, note: String(text)}
}

/** An SPDX expression (`LicenseRef-*` for licences without an SPDX id); null when the licence isn't known */
export function licenceProblem(license) {
    if (license === null || license === undefined) return undefined
    try { parseSpdx(String(license)); return undefined } catch (e) { return `license ${JSON.stringify(license)} is not an SPDX expression (${e.message})` }
}

/**
 * The first value under a key `url` or `*_url` (any depth) of metadata that is not an http(s) URL, as its path, or ''
 * (catalogRules.ts metadataUrlProblem: the page and apps turn these into links and loads)
 */
export function metadataUrlProblem(v, at = 'metadata', depth = 0) {
    if (depth > 8 || !v || typeof v !== 'object') return ''
    for (const [k, x] of Object.entries(v)) {
        const p = Array.isArray(v) ? `${at}[${k}]` : `${at}.${k}`
        if (!Array.isArray(v) && (k === 'url' || k.endsWith('_url')) && x !== null && x !== undefined && !isUrl(x)) return p
        const inner = metadataUrlProblem(x, p, depth + 1)
        if (inner) return inner
    }
    return ''
}

/** What stops an asset (the shape toAsset gives) from being written: [] when it can be */
export function assetProblems(a) {
    const out = []
    if (!CATALOG_KINDS.includes(a.kind)) out.push(`kind ${a.kind}: one of ${CATALOG_KINDS.join(', ')}`)
    if (!SLUG.test(a.source ?? '')) out.push(`source ${a.source}: a lower-case slug`)
    if (!NAME.test(a.name ?? '')) out.push(`name ${a.name}: a slug`)
    if (!CATALOG_STATUSES.includes(a.status)) out.push(`status ${a.status}: one of ${CATALOG_STATUSES.join(', ')}`)
    if (typeof a.label !== 'string' || !a.label || a.label.length > 500) out.push('label: text')
    for (const k of ['url', 'thumb_url', 'video_url', 'source_url']) if (a[k] !== null && a[k] !== undefined ? !isUrl(a[k]) : k === 'url') out.push(`${k}: an http(s) URL (${String(a[k]).slice(0, 80)})`)
    const licence = licenceProblem(a.license)
    if (licence) out.push(licence)
    if (a.authors !== null && a.authors !== undefined) {
        if (!Array.isArray(a.authors)) out.push('authors: an array')
        else for (const au of a.authors) {
            if (!isObject(au) || typeof au.name !== 'string' || !au.name.trim()) { out.push(`an author is not {name, role, kind}: ${JSON.stringify(au).slice(0, 80)}`); continue }
            if (!AUTHOR_ROLES.includes(au.role) || !AUTHOR_KINDS.includes(au.kind)) out.push(`author ${au.name}: role ${au.role}, kind ${au.kind}`)
            if (au.url !== undefined && !isUrl(au.url)) out.push(`author ${au.name}: url ${au.url}`)
            if (au.credit !== undefined && au.credit !== null && !(typeof au.credit === 'string' && au.credit.length <= 500)) out.push(`author ${au.name}: credit`)
            const extra = Object.keys(au).filter(k => !['name', 'role', 'kind', 'url', 'credit'].includes(k))
            if (extra.length) out.push(`author ${au.name}: fields ${extra.join(', ')}`)
        }
    }
    if (!Array.isArray(a.tags) || a.tags.length > 200) out.push('tags: up to 200')
    else {
        const bad = a.tags.filter(t => typeof t !== 'string' || !t || t.length > 100 || t !== normaliseTag(t))
        if (bad.length) out.push(`tags not normalised: ${bad.slice(0, 5).map(t => JSON.stringify(t)).join(', ')}`)
        const unknown = unknownFacets(a.tags)
        if (unknown.length) out.push(`tags not in the facet vocabulary (facets.mjs): ${unknown.join(', ')}`)
    }
    if (isObject(a.metadata)) {
        const bad = metadataUrlProblem(a.metadata)
        if (bad) out.push(`${bad}: an http(s) URL`)
        if (a.metadata.preview_model?.url) out.push('metadata.preview_model.url: an animation names its model by a preview_on link, not a URL')
        // a generator is pinned by hash (catalogRules.ts generatorProblem): the module and every chunk with its sha256
        const g = a.metadata.generator
        if (g !== undefined && g !== null) {
            const sha = v => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
            if (!isObject(g) || !isUrl(g.url) || !sha(g.sha256)) out.push('metadata.generator: url and sha256 of its module are needed (pin it: --generators)')
            else if (g.chunks !== undefined && !(Array.isArray(g.chunks) && g.chunks.length <= 100 && g.chunks.every(c => isObject(c) && isUrl(c.url) && sha(c.sha256)))) out.push('metadata.generator.chunks: up to 100 {url, sha256}')
            const tpgen = (a.files ?? []).filter(f => f.load_as === 'tpgen')
            if (isObject(g) && tpgen.some(f => f.url !== g.url)) out.push(`the generator's file (load_as tpgen) is not metadata.generator.url (${g.url})`)
        }
    }
    const files = a.files ?? []
    // an image sequence (metadata.frames) has a file per frame
    const sequence = a.kind === 'image' && isObject(a.metadata?.frames)
    if (files.length > (sequence ? FRAMES_MAX : 100)) out.push(`files: up to ${sequence ? FRAMES_MAX : 100}`)
    // an image's and a file's formats, a sequence's frames (kind-files.mjs, as the Worker checks them)
    const kindFiles = kindFilesProblem(a.kind, files, a.metadata)
    if (kindFiles) out.push(kindFiles)
    for (const [i, f] of files.entries()) {
        if (!TOKEN.test(f.format ?? '')) out.push(`file ${i}: format ${f.format}`)
        if (f.variant !== undefined && !TOKEN.test(f.variant)) out.push(`file ${i}: variant ${f.variant}`)
        if (!f.url && !isObject(f.map_urls)) out.push(`file ${i}: no url or map_urls`)
        if (f.url !== undefined && !isUrl(f.url)) out.push(`file ${i}: url ${String(f.url).slice(0, 80)}`)
        for (const u of Object.values(f.map_urls ?? {})) if (!isUrl(u)) out.push(`file ${i}: map url ${String(u).slice(0, 80)}`)
    }
    const defaults = files.filter(f => f.is_default)
    if (files.length && defaults.length !== 1) out.push(`${defaults.length} default files`)
    if (defaults[0] && defaults[0].url !== a.url) out.push(`the default file is not the url (${defaults[0].url})`)
    // two files a stable link can't tell apart (format, variant, resolution, lod): the second can't be picked. Not the
    // frames of a sequence: they are one image, its first frame the one a link gives
    const seen = new Map()
    for (const f of sequence ? [] : files) {
        if (!f.url) continue
        const k = [f.format, f.variant ?? '', f.resolution ?? '', f.lod ?? ''].join('|')
        if (seen.has(k) && seen.get(k) !== f.url) out.push(`two files with the same format, variant, resolution and lod: ${seen.get(k)} and ${f.url}`)
        seen.set(k, f.url)
    }
    for (const p of a.parts ?? []) if (p.thumb_url !== undefined && p.thumb_url !== null && !isUrl(p.thumb_url)) out.push(`part ${p.name}: thumb_url`)
    return out
}

/** What is wrong with a link: its relation (CATALOG_RELATIONS), its ends (keys in `keys`, when given) */
export function linkProblems(l, keys) {
    const out = []
    if (!CATALOG_RELATIONS.includes(l.relation)) out.push(`relation ${l.relation}: one of ${CATALOG_RELATIONS.join(', ')}`)
    if (l.from_asset === l.to_asset) out.push('a link to itself')
    if (keys) for (const k of [l.from_asset, l.to_asset]) if (!keys.has(k)) out.push(`an unknown asset ${k}`)
    return out.length ? [`link ${l.from_asset} ${l.relation} ${l.to_asset}: ${out.join('; ')}`] : []
}

/** An asset read from the tables (a row, its file rows and parts, the newer shape), to write again after a change */
export function fromTables(row, files, parts = []) {
    const asset = {...Object.fromEntries(COPY.map(k => [k, row[k] ?? null]))}
    asset.tags = parse(row.tags, [])
    asset.authors = parse(row.authors, null)
    asset.metadata = parse(row.metadata, {})
    asset.status = row.status
    asset.commercial = row.commercial ?? null
    asset.attribution = row.attribution
    asset.files = files.map(f => {
        const out = {}
        for (const k of FILE_FIELDS) if (f[k] !== null && f[k] !== undefined) out[k] = k === 'map_urls' ? parse(f[k], null) : f[k]
        const meta = parse(f.metadata, null)
        if (meta) out.metadata = meta
        out.is_default = !!f.is_default
        return out
    })
    asset.parts = parts.map(p => { const out = {...p}; delete out.asset; return out })
    return asset
}

/* ---------- the API ---------- */

/** The admin token: ADMIN_SERVICE_TOKEN from the environment or a .prod.vars / .dev.vars file. Never printed. */
/**
 * The admin token (ADMIN_SERVICE_TOKEN from the environment or --token-file); with `staff`, else a staff member's key
 * (TP_CLOUD_KEY from the environment or ~/.config/threepipe-cloud/.env, as cloud-upload reads it), which the cloud
 * accepts for the catalog's own API (the writes, the purge). Not for the table API (selectAll, readAssets): a key gets
 * 403 there, so the scripts that read or write the tables take the admin token only
 */
export function adminToken(tokenFile, {staff = false} = {}) {
    if (process.env.ADMIN_SERVICE_TOKEN) return process.env.ADMIN_SERVICE_TOKEN
    if (tokenFile) {
        const admin = /^ADMIN_SERVICE_TOKEN\s*=\s*(.+)$/m.exec(fs.readFileSync(tokenFile, 'utf8'))?.[1].trim().replace(/^["']|["']$/g, '')
        if (admin) return admin
    }
    if (!staff) return undefined
    if (process.env.TP_CLOUD_KEY) return process.env.TP_CLOUD_KEY
    const envFile = path.join(os.homedir(), '.config/threepipe-cloud/.env')
    if (!fs.existsSync(envFile)) return undefined
    return /^TP_CLOUD_KEY\s*=\s*(.+)$/m.exec(fs.readFileSync(envFile, 'utf8'))?.[1].trim().replace(/^["']|["']$/g, '')
}

async function call(url, init, what) {
    for (let attempt = 0; ; attempt++) {
        const res = await fetch(url, init).catch(e => ({ok: false, status: e?.cause?.code ?? 'network error', text: async() => String(e)}))
        if (res.ok) return res.json()
        // under load D1 or the network can refuse for a moment; a 4xx is an answer
        if (attempt >= 3 || (typeof res.status === 'number' && res.status < 500 && res.status !== 429)) throw new Error(`${what}: ${res.status} ${(await res.text()).slice(0, 400)}`)
        await new Promise(r => setTimeout(r, 1000 * 2 ** attempt))
    }
}

/**
 * Every row of a table that matches `where` (teenybase's table API, 500 at a time in id order). The catalog tables are
 * admin-only to read: the token is needed, except on a database before 2026-12-07, where they were public.
 */
export async function selectAll(api, table, {where, token, select} = {}) {
    const out = []
    for (let offset = 0; ; offset += 500) {
        const params = new URLSearchParams({limit: '500', offset: String(offset), order: 'id', ...where ? {where} : {}, ...select ? {select} : {}})
        const page = await call(`${api}/api/v1/table/${table}/select?${params}`, {headers: token ? {authorization: `Bearer ${token}`} : {}}, `${table} select`)
        out.push(...page)
        if (page.length < 500) return out
    }
}

/**
 * The assets of a `where` on threepipe_assets with their files and parts (fromTables), for a script that changes and
 * writes them (a write replaces the files, tags and parts, so all of them are read).
 */
export async function readAssets(api, token, where) {
    const rows = await selectAll(api, 'threepipe_assets', {where, token})
    if (rows.some(r => !r.key)) throw new Error(`${rows.filter(r => !r.key).length} rows have no key: run npm run assets -- migrate-schema first`)
    // the files and parts in the order they were written (the default file first): the catalog's own endpoint gives that
    // order, the table API only orders by a column
    const read = new Map()
    const queue = [...rows]
    await Promise.all(Array.from({length: 8}, async() => {
        while (queue.length) {
            const r = queue.shift()
            const assetPath = `${encodeURIComponent(r.source)}/${encodeURIComponent(r.name)}`
            read.set(r.key, await call(`${api}/api/v1/catalog/assets/${assetPath}`, {headers: {authorization: `Bearer ${token}`}}, `${r.key}`))
        }
    }))
    return rows.map(r => fromTables(r, read.get(r.key).files, read.get(r.key).parts ?? []))
}

/**
 * Statements the endpoint runs for an asset (its row, three deletes, the inserts of its files, tags and parts; with
 * `links`, one delete and their inserts), to fill a request
 */
const statementsOf = a => 4 + Math.ceil(a.files.length / 5) + Math.ceil(a.tags.length / 33) + Math.ceil((a.parts?.length ?? 0) / 11) +
    (a.links ? 1 + Math.ceil(a.links.length / 25) : 0)

/**
 * The assets with their outgoing links (`links: [{relation, asset}]`: the endpoint replaces an asset's links with them,
 * so a link removed from a set goes too), in an order where a link's target is written before (or with) the asset that
 * links to it: the endpoint refuses a link to an asset that isn't there yet.
 */
export function withLinks(assets, links) {
    const byKey = new Map(assets.map(a => [`${a.source}/${a.name}`, {...a, links: []}]))
    for (const l of links) byKey.get(l.from_asset)?.links.push({relation: l.relation, asset: l.to_asset})
    // Tarjan's strongly connected components: a component's assets link to each other in a cycle, so they are written in
    // one request (GROUP); the components come out targets first
    const out = [], index = new Map(), low = new Map(), stack = [], onStack = new Set()
    let next = 0
    const connect = key => {
        index.set(key, next); low.set(key, next); next++
        stack.push(key); onStack.add(key)
        for (const {asset: to} of byKey.get(key).links) {
            if (!byKey.has(to)) continue // an asset outside the set: written already
            if (!index.has(to)) { connect(to); low.set(key, Math.min(low.get(key), low.get(to))) }
            else if (onStack.has(to)) low.set(key, Math.min(low.get(key), index.get(to)))
        }
        if (low.get(key) !== index.get(key)) return
        const component = []
        for (let k; k !== key;) { k = stack.pop(); onStack.delete(k); component.push(byKey.get(k)) }
        for (const a of component) GROUP.set(a, component)
        out.push(...component.reverse())
    }
    for (const key of byKey.keys()) if (!index.has(key)) connect(key)
    return out
}
/** The assets that have to be in one request (a cycle of links), by asset (withLinks) */
const GROUP = new WeakMap()
// the Worker's limits of one write (services/cloud/src/catalog.ts WRITE_MAX, STATEMENTS_MAX, FILES_PER_WRITE)
const BATCH_STATEMENTS = 800, BATCH_ASSETS = 100, BATCH_FILES = 4000

/**
 * Requests of at most 100 assets, 800 statements and 4,000 files each, in order; the assets of a cycle of links (withLinks) stay in
 * one request, and a cycle too big for one is an error before anything is written
 */
export function writeBatches(assets) {
    const out = []
    let cur = [], n = 0, files = 0
    for (let i = 0; i < assets.length;) {
        const group = GROUP.get(assets[i]) ?? [assets[i]]
        const s = group.reduce((t, a) => t + statementsOf(a), 0), f = group.reduce((t, a) => t + (a.files?.length ?? 0), 0)
        if (group.length > BATCH_ASSETS || s > BATCH_STATEMENTS || f > BATCH_FILES) throw new Error(`${group.length} assets link to each other in a cycle (${group.slice(0, 3).map(a => `${a.source}/${a.name}`).join(', ')}, ...): too many for one request`)
        if (cur.length && (cur.length + group.length > BATCH_ASSETS || n + s > BATCH_STATEMENTS || files + f > BATCH_FILES)) { out.push(cur); cur = []; n = 0; files = 0 }
        cur.push(...group); n += s; files += f
        i += group.length
    }
    if (cur.length) out.push(cur)
    return out
}

/**
 * Writes assets (rows, files, tags) through POST /api/v1/catalog/assets, `atOnce` requests at a time; → the failed
 * requests: [{message, keys}] (a request is one D1 batch: all of its assets are written, or none).
 */
export async function writeAssets(api, token, assets, {atOnce = 4, log = console.log} = {}) {
    const queue = writeBatches(assets)
    const total = queue.length
    const failures = []
    let done = 0
    await Promise.all(Array.from({length: atOnce}, async() => {
        while (queue.length) {
            const batch = queue.shift()
            try {
                await call(`${api}/api/v1/catalog/assets`, {method: 'POST', headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'},
                    body: JSON.stringify({assets: batch})}, `write ${batch[0].source}/${batch[0].name} (+${batch.length - 1})`)
            } catch (e) {
                failures.push({message: e.message, keys: batch.map(a => `${a.source}/${a.name}`)})
            }
            if (++done % 10 === 0 || done === total) log(`  ${done} of ${total} requests`)
        }
    }))
    return failures
}

/**
 * Purges the catalog's cached responses at the edge, once after a run (POST /api/v1/catalog/purge, admin). The endpoint
 * comes with the edge cache (cloud plan PR 1); before it, the scripts' --purge reports that it isn't there.
 */
export async function purgeCatalog(api, token) {
    const res = await fetch(`${api}/api/v1/catalog/purge`, {method: 'POST', headers: {authorization: `Bearer ${token}`}})
    if (res.status === 404) return 'no purge endpoint on this worker (it comes with the edge cache)'
    if (!res.ok) throw new Error(`purge: ${res.status} ${(await res.text()).slice(0, 200)}`)
    return 'purged'
}
