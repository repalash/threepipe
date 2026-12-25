// The previews of rows the catalog has rendered already, fetched back into a build's folders, for a rebuild made where
// their render isn't (a licence change of rows rendered on another machine or in another <out>): render-catalog's setUrls
// then gives the rebuilt rows their thumbnails and videos again, and the render skips them, as for any rendered row.
//
//   npm run assets -- previews-from-catalog --out <out> [--api <url>] [--only name,name]
//
// For each row of <out>/catalog.json whose preview folder (<out>/<previews>/) has no render marker: the catalog's row
// (GET /api/v1/catalog/assets/<source>/<name>), and every file of its metadata.thumbnails and metadata.videos that is in
// that folder on the files host, downloaded there; then the marker, saying where they came from (and, for a page, the
// frame it found; for a row counted on the render page, its counts). A row the catalog has no previews of is left as it
// is (the render makes them). Nothing is uploaded: the files are on the host already (upload with --folders-only).
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {DONE} from './previews.mjs'

const {values: args} = parseArgs({options: {
    out: {type: 'string'},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    only: {type: 'string'},
}})
if (!args.out) throw new Error('--out <dir with catalog.json> is needed')
const FILES = 'https://files.threepipe.org'
const UA = {'user-agent': 'threepipe-asset-catalog (https://threepipe.org)'}
const only = args.only ? new Set(args.only.split(',')) : undefined
const catalog = JSON.parse(fs.readFileSync(path.join(args.out, 'catalog.json'), 'utf8'))
let fetched = 0, rows = 0, none = 0, had = 0
for (const row of catalog.rows) {
    if (only && !only.has(row.name)) continue
    const dir = path.join(args.out, row.previews)
    if (fs.existsSync(path.join(dir, DONE))) { had++; continue }
    const res = await fetch(`${args.api}/api/v1/catalog/assets/${row.source}/${row.name}`, {headers: UA})
    if (!res.ok) { none++; continue }
    const live = await res.json()
    const m = live.metadata ?? {}
    const prefix = `${FILES}/${row.previews}/`
    const urls = [...new Set([...(m.thumbnails ?? []), ...(m.videos ?? [])].map(f => f.url).filter(u => u?.startsWith(prefix)))]
    if (!urls.length) { none++; continue }
    fs.mkdirSync(dir, {recursive: true})
    for (const url of urls) {
        const file = path.join(dir, decodeURIComponent(url.slice(prefix.length)))
        if (fs.existsSync(file)) continue
        const r = await fetch(url, {headers: UA})
        if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`)
        fs.writeFileSync(file + '.part', Buffer.from(await r.arrayBuffer()))
        fs.renameSync(file + '.part', file)
        fetched++
    }
    // the counts a render page found (a format the catalog can't read): the catalog's row has them
    const stats = row.measure ? Object.fromEntries(Object.entries({triangles: live.triangles, vertices: m.vertices, points: m.points, meshes: m.meshes,
        materials: m.materials, textures: m.textures, animations: m.animations}).filter(([, v]) => v !== undefined && v !== null)) : undefined
    fs.writeFileSync(path.join(dir, DONE), JSON.stringify({fetched_from: `${args.api}/api/v1/catalog/assets/${row.source}/${row.name}`, at: new Date().toISOString(),
        ...row.kind === 'page' ? {page: true, frame: m.frame} : {}, ...stats && Object.keys(stats).length ? {stats} : {}, ...m.exposure !== undefined ? {exposure: m.exposure} : {}, ...m.light ? {light: m.light} : {}, ...live.tags?.includes('needs-lights') ? {needsLights: true} : {}}))
    rows++
}
console.log(`${rows} rows' previews fetched from the catalog (${fetched} files), ${had} rendered here already, ${none} with none in the catalog (the render makes them)`)
