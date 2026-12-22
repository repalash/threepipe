// Gives the materials already in the tables their maps as parts (kind texture: a role, the size, a 256 px thumbnail, the
// map's URL in metadata), as the textures inside a model are: the asset panel's Contains, and the Textures tab's
// Inside models and materials (Palash, 2026-12-10: parts show an asset's contents and make them searchable). Keeps
// everything else of the rows (their previews, files, tags, links).
//
//   npm run assets -- patch-material-parts --out <dir> [--source poly-haven|ambientcg] [--limit N] [--api <url>] [--token-file <file>] [--recheck] [--apply]
//
// The maps: Poly Haven's from its API (each map a file at every resolution: the 1k JPEG), ambientCG's single-file maps
// (the row's `maps` file, map_urls). Each map is downloaded once, its thumbnail written to <dir>/p/samples/<source>/textures/
// <hash>.webp (the folder a model's texture thumbnails use); with --apply the thumbnails are uploaded (cloud-upload, the
// threepipe cloud key) and then the rows written. Run it when nothing else writes those rows.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import sharp from 'sharp'
import {adminToken, readAssets, writeAssets} from './catalog-tables.mjs'

const {values: args} = parseArgs({options: {
    out: {type: 'string'},
    source: {type: 'string'},
    limit: {type: 'string'},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    apply: {type: 'boolean', default: false},
    // also the materials that have parts: those with fewer parts than maps (a map that failed in an earlier run) are done again
    recheck: {type: 'boolean', default: false},
}})
if (!args.out) throw new Error('--out <dir>: where the thumbnails are written before the upload')
const token = adminToken(args['token-file'])
if (!token) throw new Error('no token: ADMIN_SERVICE_TOKEN (environment or --token-file), or a staff key TP_CLOUD_KEY (environment or ~/.config/threepipe-cloud/.env)')
const FILES = 'https://files.threepipe.org'
const HEADERS = {'User-Agent': 'threepipe-catalog'}

/** A map's role (the material slot it fills) from its key in the source: Poly Haven's Diffuse, nor_gl, Rough, arm, ...; ambientCG's color, normal, ... */
const ROLES = {diffuse: 'baseColor', color: 'baseColor', col: 'baseColor', albedo: 'baseColor', nor_gl: 'normal', normal: 'normal', rough: 'roughness', roughness: 'roughness',
    ao: 'occlusion', displacement: 'displacement', disp: 'displacement', metal: 'metalness', metalness: 'metalness', arm: 'occlusionRoughnessMetalness',
    opacity: 'opacity', alpha: 'opacity', mask: 'opacity', emission: 'emissive', emissive: 'emissive', bump: 'bump', translucency: 'translucency', spec: 'specular', specular: 'specular'}
/** Poly Haven's files that are not maps of their own: the formats of the whole material, the DirectX normal and a repack (the GL normal, Rough and AO are there) */
const SKIP = new Set(['blend', 'gltf', 'mtlx', 'nor_dx', 'rough_ao'])
const label = key => key.replace(/_/g, ' ').replace(/\bnor gl\b/i, 'normal').replace(/\barm\b/i, 'AO/roughness/metal')

/** The maps of a material row: [{key, url}] */
async function mapsOf(asset) {
    if (asset.source === 'ambientcg') {
        // the single-file map set (stored as a file with map_urls; its format is the maps' image format)
        const set = asset.files.find(f => f.map_urls)
        return set ? Object.entries(set.map_urls).map(([key, url]) => ({key, url})) : []
    }
    if (asset.source === 'poly-haven') {
        const res = await fetch(`https://api.polyhaven.com/files/${asset.name}`, {headers: HEADERS})
        if (!res.ok) throw new Error(`Poly Haven's API: ${res.status}`)
        const files = await res.json()
        return Object.entries(files).filter(([key]) => !SKIP.has(key)).flatMap(([key, byRes]) => {
            const at = byRes['1k'] ?? byRes[Object.keys(byRes).sort()[0]]
            const f = at?.jpg ?? at?.png
            return f?.url ? [{key, url: f.url}] : []
        })
    }
    return []
}

/** A map's bytes; null when the source has no such file (404, 410). A 429, a 5xx or no answer is asked again, then thrown */
async function mapBytes(url) {
    let last
    for (let attempt = 0; attempt < 4; attempt++) {
        if (attempt) await new Promise(r => setTimeout(r, 1000 * 2 ** attempt))
        const res = await fetch(url, {headers: HEADERS}).catch(e => ({ok: false, status: e?.cause?.code ?? 'network error'}))
        if (res.ok) return Buffer.from(await res.arrayBuffer())
        if (res.status === 404 || res.status === 410) return null
        last = res.status
    }
    throw new Error(`${url}: ${last}`)
}

/**
 * One part per map: the image downloaded, its size read, its thumbnail written (once per image, by its hash). All or
 * nothing: a map that could not be read (other than missing at the source) throws, so the material is not written and a
 * later run takes it again
 */
async function partsOf(asset, maps) {
    const parts = []
    for (const {key, url} of maps) {
        const bytes = await mapBytes(url)
        if (!bytes) { console.log(`  ${asset.source}/${asset.name} ${key}: not at the source (404)`); continue }
        const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12)
        const dir = `p/samples/${asset.source}/textures`
        const file = path.join(args.out, dir, `${hash}.webp`)
        let width, height
        try {
            ;({width, height} = await sharp(bytes).metadata())
            if (!fs.existsSync(file)) {
                fs.mkdirSync(path.dirname(file), {recursive: true})
                await sharp(bytes).resize(256, 256, {fit: 'inside', withoutEnlargement: true}).webp({quality: 80}).toFile(file)
            }
        } catch (e) { throw new Error(`${key}: not an image sharp reads (${String(e.message ?? e).slice(0, 80)})`) }
        parts.push({kind: 'texture', name: `${asset.label} ${label(key)}`, role: ROLES[key.toLowerCase()] ?? key.toLowerCase().slice(0, 40), width, height,
            thumb_url: `${FILES}/${dir}/${hash}.webp`, metadata: {hash, size: bytes.length, url, map: key}})
    }
    return parts
}

/** n at a time */
async function pool(items, n, fn) {
    const out = new Array(items.length)
    let i = 0
    await Promise.all(Array.from({length: Math.min(n, items.length)}, async() => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k) } }))
    return out
}

const where = `kind == "material"${args.source ? ` & source == "${args.source}"` : ''}`
let rows = (await readAssets(args.api, token, where)).filter(a => args.recheck || !a.parts?.length)
if (args.limit) rows = rows.slice(0, parseInt(args.limit))
console.log(`${rows.length} materials${args.recheck ? '' : ' without parts'}`)
let done = 0
const changed = (await pool(rows, 6, async asset => {
    try {
        const maps = await mapsOf(asset)
        // --recheck: a material with a part for each map is complete
        if (asset.parts?.length && asset.parts.length >= maps.length) return null
        const parts = await partsOf(asset, maps)
        if (++done % 100 === 0) console.log(`  ${done} / ${rows.length}`)
        return parts.length ? {...asset, parts} : null
    } catch (e) {
        console.log(`  ${asset.source}/${asset.name}: ${String(e.message ?? e).slice(0, 120)}`)
        return null
    }
})).filter(Boolean)
console.log(`${changed.length} materials get ${changed.reduce((n, a) => n + a.parts.length, 0)} parts; thumbnails in ${path.join(args.out, 'p/samples')}`)
if (!args.apply) { console.log('checked; nothing written (--apply uploads the thumbnails, then writes)'); process.exit(0) }
// the thumbnails first: a row never names a thumbnail that isn't there
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..')
execFileSync('node', [path.join(root, 'scripts/cloud-upload.mjs'), path.join(args.out, 'p/samples'), 'p/samples/'], {stdio: 'inherit'})
const failures = await writeAssets(args.api, token, changed)
console.log(failures.length ? `${failures.length} requests failed:\n${failures.map(f => f.message).join('\n')}` : `${changed.length} assets written`)
// the catalog's edge cache (tag catalog) holds the lists and the parts until a purge
const purge = await fetch(`${args.api}/api/v1/catalog/purge`, {method: 'POST', headers: {authorization: `Bearer ${token}`}})
console.log(purge.ok ? 'purged' : `purge: ${purge.status} (POST /api/v1/catalog/purge again)`)
process.exit(failures.length ? 1 : 0)
