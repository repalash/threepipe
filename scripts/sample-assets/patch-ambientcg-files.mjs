// Adds ambientCG's single files (preview maps, preview EXRs: ambientcg.mjs) to the files of the ambientCG assets already
// in the tables, keeping everything else of them. New builds have them already (build-catalog.mjs).
//
//   npm run assets -- patch-ambientcg [--api <url>] [--token-file <file>] [--apply]
//
// Run it when nothing else writes those rows (the render loops insert rows from their own catalogs).
import {parseArgs} from 'node:util'
import {ambientcgPreviewFiles} from './ambientcg.mjs'
import {adminToken, readAssets, toFile, writeAssets} from './catalog-tables.mjs'

const {values: args} = parseArgs({options: {
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    apply: {type: 'boolean', default: false},
}})
// the catalog tables are admin-only, reads too
const token = adminToken(args['token-file'])
if (!token) throw new Error('no token: ADMIN_SERVICE_TOKEN (environment or --token-file), or a staff key TP_CLOUD_KEY (environment or ~/.config/threepipe-cloud/.env)')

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
// the assets, with their files
const rows = await readAssets(args.api, token, `source == "ambientcg"`)
const changed = []
for (const asset of rows) {
    const files = preview.get(asset.name)
    if (!files?.length) continue
    const have = new Set(asset.files.map(f => f.url ?? f.map_urls?.color))
    const add = files.filter(f => !have.has(f.url ?? f.map_urls?.color)).map(toFile)
    if (!add.length) continue
    changed.push({...asset, files: [...asset.files, ...add]})
}
console.log(`${rows.length} ambientCG assets; ${changed.length} get single files (${preview.size} assets in the API)`)
if (!args.apply) { console.log('checked; nothing written (--apply writes)'); process.exit(0) }
const failures = await writeAssets(args.api, token, changed)
console.log(failures.length ? `${failures.length} requests failed:\n${failures.map(f => f.message).join('\n')}` : `${changed.length} assets written`)
process.exit(failures.length ? 1 : 0)
