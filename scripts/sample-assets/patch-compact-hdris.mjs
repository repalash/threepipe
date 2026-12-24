// Adds to the Poly Haven HDRIs in the tables their 2k map as an EXR with a compact copy in its header, hosted in an a/
// folder each, keeping everything else of them.
//
//   npm run assets -- patch-compact-hdris --maps <dir> --out <out> [--api <url>] [--token-file <file>] [--apply]
//
// <dir> has <name>_2k.exr files. Each is a whole EXR that every reader opens; its header has one more attribute, `ijhdr`,
// with an 8-bit copy of the map (two AVIF images, 25 to 500 kB for most maps). The row's URL ends in `?ijhdr=<bytes>`: a loader that knows
// it (iJewel's viewer) asks for those first bytes alone, any other one loads the file. The row: format exr, variant ijhdr,
// resolution 2k, never the default file, so nothing that uses the asset today changes.
//
// It stages the folders in <out>/a/ and writes <out>/catalog.json, which `npm run assets -- upload --out <out>
// --folders-only --apply` uploads. Then run it again with --apply: it writes the rows, and only of maps that are online.
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {stageFolder} from './a-folders.mjs'
import {adminToken, assetProblems, fromTables, purgeCatalog, writeAssets} from './catalog-tables.mjs'

const {values: args} = parseArgs({options: {
    maps: {type: 'string'},
    out: {type: 'string'},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    apply: {type: 'boolean', default: false},
}})
if (!args.maps || !args.out) throw new Error('--maps <dir with <name>_2k.exr files> and --out <dir> are needed')

const VARIANT = 'ijhdr'
/** Where the header attribute `ijhdr` of an EXR ends (the bytes a loader asks for) and the size of the map */
function readHeader(b) {
    if (b.readUInt32LE(0) !== 20000630) throw new Error('not an EXR')
    let o = 8, end = 0, box
    const text = () => { const at = b.indexOf(0, o); const s = b.toString('latin1', o, at); o = at + 1; return s }
    while (b[o] !== 0) {
        const name = text()
        text() // its type
        const size = b.readUInt32LE(o)
        o += 4
        if (name === 'dataWindow') box = [b.readInt32LE(o), b.readInt32LE(o + 4), b.readInt32LE(o + 8), b.readInt32LE(o + 12)]
        o += size
        if (name === VARIANT) end = o
    }
    if (!end) throw new Error('no compact copy in its header')
    return {end, width: box[2] - box[0] + 1, height: box[3] - box[1] + 1}
}

const files = new Map()
for (const f of fs.readdirSync(args.maps).filter(n => n.endsWith('_2k.exr')).sort()) {
    const from = path.join(args.maps, f)
    const bytes = fs.readFileSync(from)
    let header
    try { header = readHeader(bytes) } catch (e) { throw new Error(`${f}: ${e.message}`) }
    const {end, width, height} = header
    const url = stageFolder(args.out, [{path: f, bytes}]).url(f)
    files.set(f.slice(0, -'_2k.exr'.length), {format: 'exr', variant: VARIANT, resolution: '2k', label: 'EXR with a compact copy', url: `${url}?ijhdr=${end}`,
        size: bytes.length, width, height, is_default: false, metadata: {compact_bytes: end}})
}
// what upload-folders.mjs reads: the folders to upload
fs.writeFileSync(path.join(args.out, 'catalog.json'), JSON.stringify({rows: [...files].map(([name, f]) => ({source: 'poly-haven', name, url: f.url}))}))
console.log(`${files.size} maps staged in ${path.join(args.out, 'a')}, ${([...files.values()].reduce((n, f) => n + f.size, 0) / 1e6).toFixed(0)} MB`)

// each asset from the public API (a staff key writes the catalog, but reads no tables). With the token, as a row is written
// back whole: a request with one is not answered from the cache, which can hold an older row
const token = adminToken(args['token-file'], {staff: true})
if (args.apply && !token) throw new Error('no token to write the catalog with: ADMIN_SERVICE_TOKEN (environment or --token-file), or a staff key TP_CLOUD_KEY (environment or ~/.config/threepipe-cloud/.env)')
const headers = token ? {authorization: `Bearer ${token}`} : {}
const rows = []
const names = [...files.keys()]
await Promise.all(Array.from({length: 8}, async() => {
    while (names.length) {
        const name = names.shift()
        const res = await fetch(`${args.api}/api/v1/catalog/assets/poly-haven/${encodeURIComponent(name)}`, {headers})
        if (res.status === 404) { console.log(`not in the catalog: ${name}`); continue }
        if (!res.ok) throw new Error(`${name}: ${res.status}`)
        const asset = await res.json()
        rows.push(fromTables(asset, asset.files, asset.parts))
    }
}))
// one such file per asset: a new one takes the place of the old
const changed = rows.filter(r => !r.files.some(f => f.url === files.get(r.name).url))
    .map(r => ({...r, files: [...r.files.filter(f => f.variant !== VARIANT), files.get(r.name)]}))
const problems = changed.flatMap(r => assetProblems(r).map(p => `${r.name}: ${p}`))
if (problems.length) throw new Error(`the rows are not valid:\n${problems.join('\n')}`)
console.log(`${rows.length} of them in the catalog; ${changed.length} get their compact map`)
if (!args.apply) { console.log('checked; nothing written (--apply writes)'); process.exit(0) }

const online = []
const queue = [...changed]
await Promise.all(Array.from({length: 8}, async() => {
    while (queue.length) {
        const row = queue.shift()
        const {url, size} = files.get(row.name)
        const res = await fetch(url, {method: 'HEAD'})
        if (res.ok && Number(res.headers.get('content-length')) === size) online.push(row)
        else console.error(`${row.name}: ${res.status}, not uploaded as staged: its row is left as it is`)
    }
}))
const failures = await writeAssets(args.api, token, online)
if (failures.length) console.error(`${failures.length} requests failed:\n${failures.map(f => f.message).join('\n')}`)
else console.log(`${online.length} assets written; cache: ${await purgeCatalog(args.api, token)}`)
process.exit(failures.length || online.length < changed.length ? 1 : 0)
