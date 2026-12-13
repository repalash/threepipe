// The catalog's tables in threepipe cloud (services/cloud/teenybase.ts, src/catalog.ts): reading them with the admin token,
// and writing assets through POST /api/v1/catalog/assets, which writes an asset's row, its files, tags and parts in one D1
// batch. Shared by insert-catalog.mjs, migrate-schema.mjs and the patch scripts.
//
// An asset as it is written (the endpoint derives `key`, `files_main` and the tag rows from it):
//   {kind, source, name, label, tags: [...], license, authors: [...], source_url, url, thumb_url, video_url, size,
//    triangles, poly, status, commercial, attribution, metadata: {...}, files: [{format, url, is_default, ...}],
//    parts: [{kind: 'texture', name, role, width, height, thumb_url, metadata}], id?, created?}
// kind is the viewer that shows it (CATALOG_KINDS below), source who made it; the key is `<source>/<name>`.
// A row of catalog.json (build-catalog.mjs) has an older shape: JSON text columns, the files in metadata.files and the
// status as a tag. toAsset() turns one into an asset.
import fs from 'node:fs'

/** The kinds (services/cloud/src/catalog.ts CATALOG_KINDS): one kind is one viewer of /samples and one renderer here */
export const CATALOG_KINDS = ['model', 'material', 'environment', 'texture', 'page', 'animation']
/** Columns of an asset row that are copied as they are */
const COPY = ['kind', 'source', 'name', 'label', 'license', 'source_url', 'url', 'thumb_url', 'video_url', 'size', 'triangles', 'poly']
/** A file's own fields (threepipe_asset_files); anything else of a file goes into its metadata */
const FILE_FIELDS = ['format', 'resolution', 'lod', 'label', 'url', 'size', 'triangles', 'width', 'height', 'load_as', 'maps', 'map_urls', 'normal_convention']
/** Tags that are the status now (a column): `broken` wins over `wip` */
export const STATUS_TAGS = ['broken', 'wip']

/* ---------- licences ---------- */

// what each licence allows: commercial 1 yes, 0 no, null not known; attribution 1 when it asks for credit.
// `neutral` parts don't decide either (a legal mark: a trademark notice for a logo, not a licence of the asset)
const TERMS = [
    [/^(CC0-1\.0|Unlicense|0BSD|MIT-0|CC-PDDC)$/, {commercial: 1, attribution: 0}],
    // LicenseRef-CC-BY, -SA, -ND: a Creative Commons licence its source gives without a version (the guide)
    [/^(LicenseRef-)?CC-BY(-SA|-ND)?(-\d\.\d)?$/, {commercial: 1, attribution: 1}],
    [/^(LicenseRef-)?CC-BY-NC(-SA|-ND)?(-\d\.\d)?$/, {commercial: 0, attribution: 1}],
    [/^(MIT|Apache-2\.0|BSD-2-Clause|BSD-3-Clause|ISC|Zlib)$/, {commercial: 1, attribution: 1}],
    // limited to testing (the guide: the CRYENGINE and 3DRT models)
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

/** The status from the status tags: broken, wip or ok */
export const statusOf = tags => tags.includes('broken') ? 'broken' : tags.includes('wip') ? 'wip' : 'ok'

/** A metadata.files entry as a file of the files table: its own fields, the rest in its metadata */
export function toFile(f) {
    const out = {}
    for (const k of FILE_FIELDS) if (f[k] !== undefined && f[k] !== null && f[k] !== '') out[k] = f[k]
    const rest = Object.fromEntries(Object.entries(f).filter(([k, v]) => k !== 'default' && !FILE_FIELDS.includes(k) && v !== undefined && v !== null))
    if (Object.keys(rest).length) out.metadata = rest
    out.is_default = !!f.default
    return out
}

/**
 * An asset to write from a row in the older shape (catalog.json, or a row migrate-schema converted): the files out of
 * metadata.files, the status out of the tags, commercial and attribution from the licence, its parts as they are.
 * `problems` lists what stops it (nothing is written for such a row); `created` and the row's `id` are kept when
 * `keepCreated` (a copy, or the migration).
 */
export function toAsset(row, {keepCreated = false} = {}) {
    const problems = []
    const id = `${row.source}/${row.name}`
    if (!CATALOG_KINDS.includes(row.kind)) problems.push(`kind ${row.kind}: one of ${CATALOG_KINDS.join(', ')}`)
    let tags = [], metadata = {}, authors = null
    try { tags = parse(row.tags, []) } catch { problems.push('tags are not JSON') }
    try { metadata = parse(row.metadata, {}) } catch { problems.push('metadata is not JSON') }
    try { authors = parse(row.authors, null) } catch { problems.push('authors are not JSON') }
    if (!Array.isArray(tags)) { problems.push('tags are not an array'); tags = [] }
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) { problems.push('metadata is not an object'); metadata = {} }
    const {files: entries = [], ...rest} = metadata
    if (!Array.isArray(entries)) problems.push('metadata.files is not an array')
    const files = (Array.isArray(entries) ? entries : []).map(toFile)
    for (const [i, f] of files.entries()) {
        if (!f.format) problems.push(`file ${i}: no format`)
        if (!f.url && !f.map_urls) problems.push(`file ${i}: no url or map_urls`)
    }
    const defaults = files.filter(f => f.is_default)
    if (files.length && defaults.length !== 1) problems.push(`${defaults.length} default files`)
    if (defaults[0] && defaults[0].url !== row.url) problems.push(`the default file is not the url (${defaults[0].url})`)
    let parts = []
    try { parts = parse(row.parts, []) } catch { problems.push('parts are not JSON') }
    if (!Array.isArray(parts)) { problems.push('parts are not an array'); parts = [] }
    const status = statusOf(tags)
    const asset = {
        ...Object.fromEntries(COPY.map(k => [k, row[k] ?? null])),
        tags: [...new Set(tags.filter(t => !STATUS_TAGS.includes(t)))],
        authors,
        status,
        ...licenceTerms(row.license),
        metadata: rest,
        files,
        parts,
        ...keepCreated && row.created ? {created: row.created} : {},
        ...keepCreated && row.id ? {id: row.id} : {},
    }
    return {id, asset, problems}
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
export function adminToken(tokenFile) {
    if (process.env.ADMIN_SERVICE_TOKEN) return process.env.ADMIN_SERVICE_TOKEN
    if (!tokenFile) return undefined
    return /^ADMIN_SERVICE_TOKEN\s*=\s*(.+)$/m.exec(fs.readFileSync(tokenFile, 'utf8'))?.[1].trim().replace(/^["']|["']$/g, '')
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
    if (rows.some(r => !r.key)) throw new Error(`${rows.filter(r => !r.key).length} rows have no key: run npm run assets:migrate-schema first`)
    // the files and parts in the order they were written (the default file first): the catalog's own endpoint gives that
    // order, the table API only orders by a column
    const read = new Map()
    const queue = [...rows]
    await Promise.all(Array.from({length: 8}, async() => {
        while (queue.length) {
            const r = queue.shift()
            const path = `${encodeURIComponent(r.source)}/${encodeURIComponent(r.name)}`
            read.set(r.key, await call(`${api}/api/v1/catalog/assets/${path}`, {headers: {authorization: `Bearer ${token}`}}, `${r.key}`))
        }
    }))
    return rows.map(r => fromTables(r, read.get(r.key).files, read.get(r.key).parts ?? []))
}

/** Statements the endpoint runs for an asset (its row, three deletes, the inserts of its files, tags and parts), to fill a request */
const statementsOf = a => 4 + Math.ceil(a.files.length / 5) + Math.ceil(a.tags.length / 33) + Math.ceil((a.parts?.length ?? 0) / 11)
const BATCH_STATEMENTS = 800, BATCH_ASSETS = 100

/** Requests of at most 100 assets and 800 statements each */
export function writeBatches(assets) {
    const out = []
    let cur = [], n = 0
    for (const a of assets) {
        const s = statementsOf(a)
        if (cur.length && (cur.length >= BATCH_ASSETS || n + s > BATCH_STATEMENTS)) { out.push(cur); cur = []; n = 0 }
        cur.push(a); n += s
    }
    if (cur.length) out.push(cur)
    return out
}

/** Writes assets (rows, files, tags) through POST /api/v1/catalog/assets, `atOnce` requests at a time; → failures */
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
                failures.push(e.message)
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
