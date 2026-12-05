// Adds ambientCG's single files (preview maps, preview EXRs: ambientcg.mjs) to the metadata.files of the ambientCG rows
// already in the tables, keeping everything else of them. New builds have them already (build-catalog.mjs).
//
//   npm run assets:patch-ambientcg -- [--api <url>] [--token-file <file>] [--apply]
//
// Run it when nothing else writes those rows (the render loops insert rows from their own catalogs).
import fs from 'node:fs'
import {parseArgs} from 'node:util'
import {ambientcgPreviewFiles} from './ambientcg.mjs'

const {values: args} = parseArgs({options: {
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    apply: {type: 'boolean', default: false},
}})
const ASSET_COLUMNS = ['kind', 'set_name', 'name', 'label', 'tags', 'license', 'authors', 'source_url', 'url', 'thumb_url', 'video_url', 'size', 'triangles', 'poly', 'metadata']

// the API's previewLinks of every material and HDRI
const preview = new Map()
for (const type of ['Material', 'HDRI']) {
    for (let offset = 0; ; offset += 250) {
        const res = await fetch(`https://ambientcg.com/api/v2/full_json?type=${type}&limit=250&offset=${offset}&sort=Alphabet&include=previewData`, {headers: {'User-Agent': 'threepipe-catalog'}})
        if (!res.ok) throw new Error(`ambientCG ${type} ${offset}: ${res.status}`)
        const page = await res.json()
        for (const a of page.foundAssets) preview.set(a.assetId, ambientcgPreviewFiles(a))
        if (!page.foundAssets.length || offset + 250 >= page.numberOfResults) break
    }
}
// the rows
const rows = []
for (let offset = 0; ; offset += 500) {
    const res = await fetch(`${args.api}/api/v1/table/threepipe_assets/select?` + new URLSearchParams({where: `set_name == "ambientcg"`, limit: '500', offset: String(offset)}))
    const page = await res.json()
    rows.push(...page)
    if (page.length < 500) break
}
const changed = []
for (const row of rows) {
    const files = preview.get(row.name)
    if (!files?.length) continue
    const metadata = JSON.parse(row.metadata ?? '{}')
    const have = new Set((metadata.files ?? []).map(f => f.url ?? f.map_urls?.color))
    const add = files.filter(f => !have.has(f.url ?? f.map_urls?.color))
    if (!add.length) continue
    metadata.files = [...metadata.files ?? [], ...add]
    changed.push({...Object.fromEntries(ASSET_COLUMNS.map(c => [c, row[c] ?? null])), metadata: JSON.stringify(metadata)})
}
console.log(`${rows.length} ambientCG rows; ${changed.length} get single files (${preview.size} assets in the API)`)
if (!args.apply) { console.log('checked; nothing written (--apply writes)'); process.exit(0) }
let token = process.env.ADMIN_SERVICE_TOKEN
if (!token && args['token-file']) token = /^ADMIN_SERVICE_TOKEN\s*=\s*(.+)$/m.exec(fs.readFileSync(args['token-file'], 'utf8'))?.[1].trim().replace(/^["']|["']$/g, '')
if (!token) throw new Error('no ADMIN_SERVICE_TOKEN: set it in the environment or give --token-file')
for (let i = 0; i < changed.length; i += 50) {
    const res = await fetch(`${args.api}/api/v1/table/threepipe_assets/insert`, {method: 'POST', headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'},
        body: JSON.stringify({values: changed.slice(i, i + 50), or: 'REPLACE'})})
    if (!res.ok) throw new Error(`insert ${i}: ${res.status} ${(await res.text()).slice(0, 200)}`)
}
console.log(`${changed.length} rows written`)
