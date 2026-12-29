import parseSpdx from 'spdx-expression-parse'
// the facets' vocabulary, shared with the catalog scripts (one list): a JavaScript module without types (allowJs would
// also type-check the pages' scripts, which are text here), typed where it is used below
// @ts-expect-error TS7016: no declaration file for a .mjs outside this project
import {FACETS, OPEN_FACETS} from '../../../scripts/sample-assets/facets.mjs'
// the files of the image and file kinds (formats, how a browser shows a file, their checks), shared with the catalog
// scripts the same way
// @ts-expect-error TS7016: no declaration file for a .mjs outside this project
import * as kindFiles from '../../../scripts/sample-assets/kind-files.mjs'

/**
 * The catalog's vocabulary and the rules of a written asset, in one place (src/catalog.ts uses them; the unit tests import
 * this module alone, test/catalog.test.mjs). Pure functions, no Worker API.
 */

/**
 * The kinds of asset: one kind is one viewer of the /catalog page (src/page/catalog.client.js VIEWERS) and one renderer of
 * the catalog's previews (scripts/sample-assets). Any format can be in any kind: the format only picks the loader in it.
 * What an asset is (a world, a generator, a test) is a tag, not a kind.
 *   model        a 3D view: meshes, whole worlds, point clouds, splats, 3D tiles (with its parameters when it has a generator)
 *   material     a material on the shader ball
 *   environment  what lights a scene and stands behind it: hdr, exr, or an image (jpg, png, webp)
 *   texture      an image
 *   page         something you open and use on the web, framed (a game, a demo, an app, a tool, a gallery: tags say
 *                which), with a link to it; a site that refuses a frame shows its still and video
 *   link         something you read, watch or download elsewhere that the catalog doesn't show itself (a book, a paper,
 *                a tutorial, a course, an article, a video, a talk, a repo, a dataset, an asset pack): a card with its
 *                cover, its `metadata.resource` and a link to it
 *   animation    a skeletal clip, played on a model with its skeleton: the clip and its models share a `rig:` tag, and one
 *                `preview_on` link names the model its preview uses (any model with the clip's bone names plays it)
 *   image        a picture shown as itself (concept art, a UI concept, a reference sheet, a render): its files in a browser
 *                image format (IMAGE_FORMATS), other sizes of it, or with metadata.frames {count, fps} a sequence, its files
 *                the frames in order
 *   file         anything else, to download (code, docs, data, a zip, a video, audio): its format the extension of its url,
 *                metadata.view how a browser shows it (text, markdown, pdf, video, audio, or download: set here from the
 *                format, FILE_VIEWS)
 *   preset       settings an app applies to what is open in it (a lighting rig, a film template of Photo Studio): a json file
 *                the app reads, metadata.preset {app, type} which app and what of it
 * The image's, file's and preset's rules are in scripts/sample-assets/kind-files.mjs (kindFilesProblem), shared with the scripts.
 */
export const CATALOG_KINDS = ['model', 'material', 'environment', 'texture', 'page', 'animation', 'link', 'image', 'file', 'preset'] as const
/** The kinds of part (what is inside an asset's file, threepipe_asset_parts): textures, for now */
export const PART_KINDS = ['texture'] as const
/**
 * An asset's status (no CHECK in the table: a new one is added here). Only our own markers set it (metadata.<status>
 * holds the reason: metadata.wip, metadata.broken, metadata.hidden), never a source's tags.
 *   ok       listed
 *   wip      shows and works, with a known problem (metadata.wip says which)
 *   broken   doesn't load or render right
 *   hidden   kept, with its key and links, but out of the default lists (a duplicate, hidden with a variant_of link to
 *            the asset it duplicates)
 *   pending  sent, not reviewed yet
 */
export const CATALOG_STATUSES = ['ok', 'wip', 'broken', 'hidden', 'pending'] as const
/** Statuses only admins list (and `status=all`): anyone else gets 401/403 for them */
export const ADMIN_STATUSES: readonly string[] = ['hidden', 'pending']
/**
 * The relations of a link from one asset to another (threepipe_asset_links), snake_case:
 *   uses            a world uses each model and environment it loads (their licences and credits add up to the world's)
 *   preview_on      an animation's preview and live view play it on this model (any model with the clip's `rig:` tag can)
 *   variant_of      the same thing in another look
 *   generated_by    the generator or kit row that builds it
 *   derived_from    a remix or a seed variant of it; a port or conversion of it (code or data came from it: a generator
 *                   from the library it ports, an asset from the game it was taken from)
 *   based_on        made by its method or design, nothing copied (a generator from the paper or library it follows)
 *   optimized_from  an optimized copy of it
 */
export const CATALOG_RELATIONS = ['uses', 'preview_on', 'variant_of', 'generated_by', 'derived_from', 'optimized_from', 'based_on'] as const
/** The roles and kinds of an author (threepipe_assets.authors: {name, role, kind, url?, credit?}) */
export const AUTHOR_ROLES = ['author', 'co-author', 'original', 'tool'] as const
export const AUTHOR_KINDS = ['person', 'organisation', 'ai'] as const

/**
 * Facets: tags `prefix:value`. The fixed vocabulary of scripts/sample-assets/facets.mjs (style, setting, era, size,
 * material, palette, category), and the open ones (OPEN_FACETS, from there too), whose value is any slug: `rig:` (the skeleton a model has and a
 * clip plays on, e.g. rig:rocketbox-female) and `kit:` (the kit a model is a piece of, from one maker's set of pieces
 * that fit together, e.g. kit:kenney-city-kit-roads).
 */
export const FACET_VOCABULARY: Record<string, readonly string[] | null> = {
    ...FACETS as Record<string, readonly string[]>,
    ...Object.fromEntries((OPEN_FACETS as string[]).map(f => [f, null])),
}

/**
 * The sources (who made the assets): their label and home page. A new source is added here (there is no sources table);
 * the summary and an asset send its label. A source not here shows its name.
 */
export const CATALOG_SOURCES: Record<string, {label: string, url?: string}> = {
    'threepipe': {label: 'threepipe', url: 'https://threepipe.org'},
    'poly-haven': {label: 'Poly Haven', url: 'https://polyhaven.com'},
    'ambientcg': {label: 'ambientCG', url: 'https://ambientcg.com'},
    'khronos': {label: 'Khronos glTF samples', url: 'https://github.com/KhronosGroup/glTF-Sample-Assets'},
    'gltf-research-scenes': {label: 'glTF research scenes', url: 'https://github.com/ErfanMo77/gltf-research-scenes'},
    'blender': {label: 'Blender', url: 'https://www.blender.org'},
    'threejs': {label: 'three.js examples', url: 'https://threejs.org'},
    'sketchfab': {label: 'Sketchfab', url: 'https://sketchfab.com'},
    'microsoft-rocketbox': {label: 'Microsoft Rocketbox', url: 'https://github.com/microsoft/Microsoft-Rocketbox'},
    'mcguire': {label: 'McGuire Computer Graphics Archive', url: 'https://casual-effects.com/data/'},
    'voron': {label: 'Voron Design', url: 'https://vorondesign.com'},
    'usd-wg': {label: 'USD Working Group assets', url: 'https://github.com/usd-wg/assets'},
    '3dbenchy': {label: '3DBenchy', url: 'https://www.3dbenchy.com'},
    'web3d': {label: 'Web3D Consortium', url: 'https://www.web3d.org'},
    'lsu': {label: 'LSU XYZ scans', url: 'https://xyz.cct.lsu.edu'},
    'ldraw': {label: 'LDraw', url: 'https://www.ldraw.org'},
    'plateau': {label: 'Project PLATEAU', url: 'https://www.mlit.go.jp/plateau/'},
    'cesium': {label: 'Cesium 3D Tiles samples', url: 'https://github.com/CesiumGS/3d-tiles-samples'},
    'bertt': {label: 'bertt 3D Tiles samples', url: 'https://github.com/bertt/cesium_3dtiles_samples'},
    'kenney': {label: 'Kenney', url: 'https://kenney.nl'},
    'quaternius': {label: 'Quaternius', url: 'https://quaternius.com'},
    'smithsonian': {label: 'Smithsonian 3D', url: 'https://3d.si.edu'},
    'pixar': {label: 'Pixar One Twenty Eight', url: 'https://renderman.pixar.com/pixar-one-twenty-eight'},
    'solar-system-scope': {label: 'Solar System Scope', url: 'https://www.solarsystemscope.com/textures/'},
    'nasa': {label: 'NASA', url: 'https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/'},
    'physically-based': {label: 'Physically Based', url: 'https://physicallybased.info'},
    'nidorx-matcaps': {label: 'Matcaps (nidorx)', url: 'https://github.com/nidorx/matcaps'},
    'texture-ninja': {label: 'Texture Ninja', url: 'https://texture.ninja'},
    'cgbookcase': {label: 'cgbookcase', url: 'https://www.cgbookcase.com'},
    'sharetextures': {label: 'ShareTextures', url: 'https://www.sharetextures.com'},
    'scenario': {label: 'Scenario'},
    'openai': {label: 'OpenAI'},
    'nvidia-simready': {label: 'NVIDIA SimReady'},
    'treegen': {label: 'ProcThreeTree', url: 'https://github.com/SamG-Coder/ProcThreeTree'},
    'alexwohlbruck-landmarks': {label: 'Landmarks (Alex Wohlbruck)', url: 'https://github.com/alexwohlbruck'},
    'texturecan': {label: 'TextureCan', url: 'https://www.texturecan.com'},
}
export const sourceInfo = (s: string) => CATALOG_SOURCES[s] ?? {label: s}

export const SOURCE = /^[a-z0-9][a-z0-9._-]{0,79}$/
export const NAME = /^[A-Za-z0-9._-]{1,160}$/
/** a file's format (the loader's extension) and variant */
export const FORMAT = /^[a-z0-9][a-z0-9+-]{0,15}$/
export const VARIANT = /^[a-z0-9][a-z0-9._-]{0,39}$/
const SLUG = /^[a-z0-9][a-z0-9._-]{0,79}$/
export const TAG_MAX = 100

/**
 * A tag as stored and searched: NFC, trimmed, inner whitespace one space, lower case ("Pedestrian crossing " →
 * "pedestrian crossing"). Facets too: their vocabulary is lower case.
 */
export const normTag = (t: string) => t.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()

/** What is wrong with a normalised tag, or '' */
export function tagProblem(t: string): string {
    if (!t) return 'an empty tag'
    if (t.length > TAG_MAX) return `"${t.slice(0, 40)}…": at most ${TAG_MAX} characters`
    const i = t.indexOf(':')
    if (i < 0) return ''
    const prefix = t.slice(0, i), value = t.slice(i + 1)
    if (!(prefix in FACET_VOCABULARY)) return `"${t}": a tag with ":" is a facet, and ${prefix}: is not one (${Object.keys(FACET_VOCABULARY).join(', ')})`
    const values = FACET_VOCABULARY[prefix]
    if (values ? !values.includes(value) : !SLUG.test(value)) return `"${t}": ${values ? `not a value of ${prefix}: (scripts/sample-assets/facets.mjs)` : `${prefix}: takes a slug`}`
    return ''
}

/** Whether `v` has a control character (U+0000-U+001F, U+007F) */
function hasControl(v: string) {
    for (let i = 0; i < v.length; i++) {
        const c = v.charCodeAt(i)
        if (c < 0x20 || c === 0x7f) return true
    }
    return false
}
/**
 * Whether `v` is an absolute http(s) URL with nothing a browser or a Location header would read otherwise (no spaces or
 * control characters): never javascript:, data: or a relative path.
 */
export function httpUrl(v: unknown, max = 2000): v is string {
    if (typeof v !== 'string' || !v || v.length > max || /\s/.test(v) || hasControl(v)) return false
    try {
        const u = new URL(v)
        return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname
    } catch { return false }
}

/** A licence: an SPDX expression (`CC-BY-4.0`, `MIT OR Apache-2.0`, `LicenseRef-CC-BY-SA`), checked with the SPDX lists */
export function spdxLicense(v: unknown): boolean {
    if (typeof v !== 'string' || !v || v.length > 200) return false
    try { parseSpdx(v); return true } catch { return false }
}

/** What is wrong with an asset's authors (null, or [{name, role, kind, url?, credit?}]), or '' */
export function authorsProblem(v: unknown): string {
    if (v === undefined || v === null) return ''
    if (!Array.isArray(v) || v.length > 50) return 'authors: up to 50 objects {name, role, kind, url?, credit?}'
    for (const [i, a] of v.entries()) {
        const at = `authors[${i}]`
        if (!a || typeof a !== 'object' || Array.isArray(a)) return `${at}: an object {name, role, kind, url?, credit?}`
        const extra = Object.keys(a).filter(k => !['name', 'role', 'kind', 'url', 'credit'].includes(k))
        if (extra.length) return `${at}: unknown fields ${extra.join(', ')}`
        if (typeof a.name !== 'string' || !a.name.trim() || a.name.length > 200) return `${at}.name: text`
        if (!(AUTHOR_ROLES as readonly string[]).includes(a.role)) return `${at}.role: one of ${AUTHOR_ROLES.join(', ')}`
        if (!(AUTHOR_KINDS as readonly string[]).includes(a.kind)) return `${at}.kind: one of ${AUTHOR_KINDS.join(', ')}`
        if (a.url !== undefined && a.url !== null && !httpUrl(a.url)) return `${at}.url: an http(s) URL`
        if (a.credit !== undefined && a.credit !== null && !(typeof a.credit === 'string' && a.credit.length <= 500)) return `${at}.credit: text`
    }
    return ''
}

/**
 * The first value under a key `url` or `*_url` (any depth) of metadata that is not an http(s) URL, as its path, or ''.
 * The page and apps turn these into links and loads.
 */
export function metadataUrlProblem(v: unknown, path = 'metadata', depth = 0): string {
    if (depth > 8 || !v || typeof v !== 'object') return ''
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        const p = Array.isArray(v) ? `${path}[${k}]` : `${path}.${k}`
        if (!Array.isArray(v) && (k === 'url' || k.endsWith('_url')) && x !== null && x !== undefined && !httpUrl(x)) return p
        const inner = metadataUrlProblem(x, p, depth + 1)
        if (inner) return inner
    }
    return ''
}

/**
 * The a/ folders of the catalog's generator builds (`assets -- patch-generators --build`, scripts/sample-assets/README.md):
 * the only scripts of the files host /catalog may run (src/catalogPage.ts, its CSP), and so the only folders a catalog row's
 * generator may be in (generatorProblem). Anyone signed in can upload to a/, so not all of it. A new build: add its folder
 * here and deploy before its rows are written.
 */
export const GENERATOR_FOLDERS = [
    // 2026-12-16 (threepipe-webgi#48): update only for the models that change over time. Replaces d985790a6625dea0
    // (2026-12-14, every model returned update): no row uses it since the switch of 2026-12-18
    '3b718d36386fb195',
    // 2026-12-22: TreeGen Studio's presets (generators/treegen, threejs-tree-gen 2.22.0, #424, #425): 2,037 modules and
    // one shared chunk, the trees with the growth parameters (the variants of species × age × seed)
    'dfa9199311ef76d2',
]

/** The formats of an image (png, jpg, webp, avif, gif, svg: a browser shows them in an <img>, which runs no script) */
export const IMAGE_FORMATS: readonly string[] = kindFiles.IMAGE_FORMATS
/** The files of an image sequence at most (other assets: 100) */
export const FRAMES_MAX: number = kindFiles.FRAMES_MAX
/** How a browser shows a file of the `file` kind, by its format ({text: [...], markdown, pdf, video, audio}) */
export const FILE_VIEWS: Record<string, readonly string[]> = kindFiles.FILE_VIEWS
/** A file's metadata.view: text, markdown, pdf, video, audio, or download (a browser can't show it) */
export const fileView: (format: string | undefined) => string = kindFiles.fileView
/** What is wrong with the files of an image or a file (formats, a sequence's frames, metadata.view), or '' (other kinds: '') */
export const kindFilesProblem: (kind: unknown, files: {format: string, url?: unknown, [k: string]: unknown}[], metadata: unknown) => string = kindFiles.kindFilesProblem
/** The MIME type of an image's or a file's format, when known */
export const MIME_TYPES: Record<string, string> = kindFiles.MIME_TYPES

/** What a link is (its `metadata.resource.type`); the same word is its tag */
export const RESOURCE_TYPES = ['book', 'paper', 'tutorial', 'course', 'article', 'video', 'talk', 'repo', 'docs', 'tool', 'dataset', 'asset-pack'] as const

/**
 * An ISBN-10 (nine digits and a check digit, 0-9 or X: the digits weighted 10 to 1 sum to a multiple of 11) or an
 * ISBN-13 (978 or 979 and ten more digits: weighted 1, 3, 1, 3 … they sum to a multiple of 10); hyphens and spaces ignored
 */
export function isbnValid(text: string): boolean {
    const s = text.replace(/[-\s]/g, '').toUpperCase()
    if (/^\d{9}[\dX]$/.test(s)) return [...s].reduce((sum, ch, i) => sum + (ch === 'X' ? 10 : +ch) * (10 - i), 0) % 11 === 0
    if (/^97[89]\d{10}$/.test(s)) return [...s].reduce((sum, ch, i) => sum + +ch * (i % 2 ? 3 : 1), 0) % 10 === 0
    return false
}

/**
 * What is wrong with an asset's metadata.resource, or '': what a `link` is, {type, year?, publisher?, isbn?, doi?,
 * cost?, language?}: a link must have one, nothing else may
 */
export function resourceProblem(kind: unknown, r: unknown): string {
    if (kind !== 'link') return r === undefined || r === null ? '' : 'metadata.resource: only a link has one'
    if (!r || typeof r !== 'object' || Array.isArray(r)) return `metadata.resource: a link needs {type: one of ${RESOURCE_TYPES.join(', ')}, year?, publisher?, isbn?, doi?, cost?, language?}`
    const o = r as Record<string, unknown>
    const known = ['type', 'year', 'publisher', 'isbn', 'doi', 'cost', 'language']
    const other = Object.keys(o).find(k => !known.includes(k))
    if (other) return `metadata.resource.${other}: not a field (${known.join(', ')})`
    if (!(RESOURCE_TYPES as readonly unknown[]).includes(o.type)) return `metadata.resource.type: one of ${RESOURCE_TYPES.join(', ')}`
    if (o.year !== undefined && !(Number.isInteger(o.year) && (o.year as number) >= 1000 && (o.year as number) <= 3000)) return 'metadata.resource.year: a year'
    const text = (k: string, max: number) => o[k] === undefined || typeof o[k] === 'string' && (o[k] as string).length > 0 && (o[k] as string).length <= max
    if (!text('publisher', 200)) return 'metadata.resource.publisher: text, up to 200 characters'
    if (o.isbn !== undefined && !(typeof o.isbn === 'string' && isbnValid(o.isbn))) return 'metadata.resource.isbn: an ISBN-10 or ISBN-13 (with its check digit)'
    if (o.doi !== undefined && !(typeof o.doi === 'string' && /^10\.\d{4,9}\/\S{1,200}$/.test(o.doi))) return 'metadata.resource.doi: a DOI (10.xxxx/…)'
    if (o.cost !== undefined && !['free', 'paid'].includes(o.cost as string)) return 'metadata.resource.cost: free or paid'
    if (o.language !== undefined && !(typeof o.language === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(o.language))) return 'metadata.resource.language: a language tag (en, pt-BR)'
    return ''
}

/**
 * What is wrong with an asset's metadata.generator, or '': a procedural model's generator module, pinned by hash:
 * {url, sha256, chunks?: [{url, sha256}], ...} where url is the module and
 * chunks the files it imports, all on the files host's a/ (immutable), each with the sha256 of its bytes. /catalog runs
 * only a module whose files match. `folders`: the URLs of the folders the module and its chunks must be in (on the files
 * host, GENERATOR_FOLDERS); none: any (local dev, where the files are on the API's origin).
 */
export function generatorProblem(g: unknown, folders?: string[]): string {
    if (g === undefined || g === null) return ''
    if (!g || typeof g !== 'object' || Array.isArray(g)) return 'metadata.generator: {url, sha256, chunks?: [{url, sha256}]}'
    const o = g as Record<string, unknown>
    const sha = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
    if (!httpUrl(o.url) || !sha(o.sha256)) return 'metadata.generator: url and sha256 (the hex sha256 of the module\'s bytes) are needed'
    if (o.chunks !== undefined && !(Array.isArray(o.chunks) && o.chunks.length <= 100
        && o.chunks.every(c => c && typeof c === 'object' && httpUrl((c as Record<string, unknown>).url) && sha((c as Record<string, unknown>).sha256))))
        return 'metadata.generator.chunks: up to 100 {url, sha256}'
    if (folders) {
        const urls = [o.url as string, ...((o.chunks ?? []) as {url: string}[]).map(c => c.url)]
        // as the browser resolves it: a URL with `..` (or `%2e%2e`) or other parts a URL normalises is refused
        const normal = (u: string) => { try { return new URL(u).href === u } catch { return false } }
        const outside = urls.find(u => !normal(u) || !folders.some(f => u.startsWith(f)))
        if (outside) return `metadata.generator: ${outside.slice(0, 200)} is not in a generator folder (${folders.join(', ')}; GENERATOR_FOLDERS in src/catalogRules.ts): /catalog would not run it`
    }
    return ''
}

/** A file of an asset as the asset link reads it */
export interface LinkFile {format: string, variant: string | null, version: string | null, resolution: string | null, lod: number | null, url: string | null, is_default: number}
/** What an asset link asks for (empty: any) */
export interface FileWant {format: string, variant: string, version: string, res: string, lod: string}

/** Numeric-aware order of versions (v2 < v10), an unversioned file first: the latest is the last */
const versionOrder = (a: string | null, b: string | null) => a === b ? 0 : a === null ? -1 : b === null ? 1 : a.localeCompare(b, 'en', {numeric: true})

/**
 * The file an asset link answers with: the files that match what is asked (format, variant, version, res, lod), and of
 * those the default file when it matches; else, for what was not asked, the one most like the default (its variant, lod
 * and format: `?res=4k` of an HDR gives the 4k HDR, not the 4k EXR; plain before draco unless `?variant=draco`), the latest
 * version, then the order written. Nothing asked: the default file. undefined when none matches.
 */
export function pickFile(files: LinkFile[], want: FileWant): LinkFile | undefined {
    const lod = want.lod === '' ? undefined : Number(want.lod)
    const matches = files.filter(f => f.url && (!want.format || f.format === want.format) && (!want.variant || f.variant === want.variant)
        && (!want.version || f.version === want.version) && (!want.res || f.resolution === want.res) && (lod === undefined || f.lod === lod))
    if (matches.length < 2) return matches[0]
    const def = files.find(f => f.is_default)
    const like = (k: 'variant' | 'lod' | 'format') => (f: LinkFile) => def ? (f[k] ?? null) === (def[k] ?? null) ? 0 : 1 : (f[k] ?? null) === null ? 0 : 1
    const keys: ((a: LinkFile, b: LinkFile) => number)[] = [(a, b) => b.is_default - a.is_default]
    if (!want.variant) keys.push((a, b) => like('variant')(a) - like('variant')(b))
    if (lod === undefined) keys.push((a, b) => like('lod')(a) - like('lod')(b))
    if (!want.format) keys.push((a, b) => like('format')(a) - like('format')(b))
    if (!want.version) keys.push((a, b) => versionOrder(b.version, a.version))
    return matches.map((f, i) => ({f, i})).sort((a, b) => {
        for (const k of keys) { const d = k(a.f, b.f); if (d) return d }
        return a.i - b.i
    })[0].f
}

/** A URL's extension, lower case */
export const urlExtension = (u: string) => (u.split(/[?#]/)[0].split('/').pop()!.split('.').slice(1).pop() ?? '').toLowerCase()

/** The kinds whose default file may load others next to it (a GLB's textures, a glTF's buffers, a tileset's tiles) */
export const SIBLING_KINDS: readonly string[] = ['model', 'material', 'animation']

/**
 * What the path after an asset link's `<source>/<name>/` asks for:
 * - `<name>.<format>` (`…/khronos/DamagedHelmet/DamagedHelmet.glb`), a format the asset has a file in: that file. The
 *   asset's name and not its file's, which changes when the file moves (its URL may have a hash);
 * - anything else: a file next to the default one, which its loader asks for relative to the link (`Textures/colormap.png`).
 */
export function linkPath(name: string, path: string, files: {format: string, url: string | null}[]): {format: string} | {sibling: string} {
    const format = [...new Set(files.filter(f => f.url).map(f => f.format))].find(f => path === linkFileName(name, f))
    return format ? {format} : {sibling: path}
}
/** The file name an asset link ends with: the asset's name and the format, once (a name like `cottage.zip` has it already) */
export const linkFileName = (name: string, format: string) => name.toLowerCase().endsWith('.' + format) ? name : `${name}.${format}`

/**
 * The URL of a file next to an asset's default file, for {@link linkPath}'s `sibling`; undefined when it is not one: it
 * stays in that file's folder (no `..`, no other host), as an asset link never redirects anywhere the catalog doesn't name.
 */
export function siblingUrl(defaultUrl: string, path: string): string | undefined {
    if (path.length > 500 || path.includes('\\') || [...path].some(ch => ch < ' ') || path.split('/').some(s => !s || s === '.' || s === '..')) return undefined
    try {
        const file = new URL(defaultUrl)
        file.search = file.hash = ''
        const folder = file.href.slice(0, file.href.lastIndexOf('/') + 1)
        // a file at a host's root has the whole host next to it
        if (folder === file.origin + '/') return undefined
        const url = new URL(folder + path.split('/').map(encodeURIComponent).join('/')).href
        return url.startsWith(folder) && url.length > folder.length ? url : undefined
    } catch { return undefined }
}
