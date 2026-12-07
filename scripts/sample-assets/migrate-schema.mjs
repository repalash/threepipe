// Converts the catalog's rows to the tables of 2026-12-07 (services/cloud/teenybase.ts): each row's metadata.files
// become rows of threepipe_asset_files, its tags rows of threepipe_asset_tags, the status tags (broken, wip) the
// `status` column, and the licence `commercial` and `attribution`; `key` and `files_main` are set by the endpoint
// that writes them (POST /api/v1/catalog/assets). Everything else of a row stays as it is: previews (thumb_url,
// video_url, metadata.thumbnails, videos, screenshots), light, exposure, views, counts, authors, its id and created.
// The previews exist only in the rows, so the rows are converted rather than imported again.
//
//   npm run assets:migrate-schema -- [--api <url>] [--token-file <file>] [--apply] [--purge]
//   npm run assets:migrate-schema -- --from <dir> --api http://127.0.0.1:8787 --token-file services/cloud/.dev.vars --apply
//
// Without --apply it only reads and reports: how many rows, files and tags, the statuses and licence terms, and every
// row that doesn't convert. Rows that already have a `key` are converted already and skipped, so a second run writes
// only what the first one missed. Run it right after the worker with the new schema is deployed: the deploy adds the
// columns and tables, this fills them.
//
// --from <dir>: the rows and links from assets.json and links.json in <dir> (the table API's select output) instead of
// the tables, written to --api with their id and created, links too: a copy of the catalog into another database
// (a local worker). --purge: purges the catalog's cached responses at the edge after writing (the edge cache's endpoint).
// --apply first saves the rows and links it read to --backup (a folder, default tmp/catalog-migrate-<time>/, the same
// shape --from reads), and after writing reads every asset back (GET /api/v1/catalog/assets/<set>/<name>) and compares it
// with its row: the same columns, metadata, tags and files, in order.
// The admin token: ADMIN_SERVICE_TOKEN from the environment or --token-file (a .prod.vars or .dev.vars). Never printed.
// Reads without a token work only on a worker from before 2026-12-07, where the tables were public.
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {adminToken, purgeCatalog, selectAll, toAsset, writeAssets} from './catalog-tables.mjs'

/** JSON with sorted keys, to compare */
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]])) : x)
/** What differs between an asset as written and as the API reads it back */
function differences(asset, read) {
    const out = []
    for (const k of ['kind', 'set_name', 'name', 'label', 'license', 'source_url', 'url', 'thumb_url', 'video_url', 'size', 'triangles', 'poly', 'status', 'commercial', 'attribution', 'created'])
        if (k in asset && canon(asset[k] ?? null) !== canon(read[k] ?? null)) out.push(`${k}: ${canon(asset[k])} → ${canon(read[k])}`)
    if (canon(asset.authors) !== canon(read.authors)) out.push('authors')
    if (canon(asset.metadata) !== canon(read.metadata ?? {})) out.push('metadata')
    if (canon([...asset.tags].sort()) !== canon(read.tags)) out.push('tags')
    if (canon(asset.files) !== canon(read.files)) out.push(`files (${asset.files.length} → ${read.files?.length})`)
    if (read.key !== `${asset.set_name}/${asset.name}`) out.push(`key ${read.key}`)
    return out
}

const {values: args} = parseArgs({options: {
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    from: {type: 'string'},
    apply: {type: 'boolean', default: false},
    purge: {type: 'boolean', default: false},
    backup: {type: 'string'},
}})
const token = adminToken(args['token-file'])
const copy = !!args.from

const rows = copy ? JSON.parse(fs.readFileSync(path.join(args.from, 'assets.json'), 'utf8')) : await selectAll(args.api, 'threepipe_assets', {token})
const links = copy ? JSON.parse(fs.readFileSync(path.join(args.from, 'links.json'), 'utf8')) : await selectAll(args.api, 'threepipe_asset_links', {token})
console.log(`${rows.length} rows and ${links.length} links ${copy ? `from ${args.from}` : `in ${args.api}`}`)

const done = copy ? [] : rows.filter(r => r.key)
const assets = [], problems = []
for (const row of rows) {
    if (!copy && row.key) continue
    const {id, asset, problems: p} = toAsset(row, {keepCreated: copy})
    if (p.length) problems.push(`${id}: ${p.join('; ')}`)
    else assets.push(asset)
}
const count = (list, f) => list.reduce((m, x) => { const k = String(f(x)); m[k] = (m[k] ?? 0) + 1; return m }, {})
const files = assets.reduce((n, a) => n + a.files.length, 0), tags = assets.reduce((n, a) => n + a.tags.length, 0)
const keys = new Set(rows.map(r => `${r.set_name}/${r.name}`))
const dangling = links.filter(l => !keys.has(l.from_asset) || !keys.has(l.to_asset))
const moved = assets.filter(a => a.files.length).length
console.log(`already converted: ${done.length}; to convert: ${assets.length}; don't convert: ${problems.length}`)
console.log(`files rows: ${files} (from the metadata.files of ${moved} rows; ${assets.length - moved} rows have no files: ${JSON.stringify(count(assets.filter(a => !a.files.length), a => a.kind))})`)
console.log(`tags rows: ${tags} (${new Set(assets.flatMap(a => a.tags)).size} distinct tags; the status tags left the tags)`)
console.log(`status: ${JSON.stringify(count(assets, a => a.status))}`)
console.log(`commercial: ${JSON.stringify(count(assets, a => a.commercial))}; attribution: ${JSON.stringify(count(assets, a => a.attribution))}`)
console.log(`licences with commercial unknown: ${JSON.stringify(count(assets.filter(a => a.commercial === null), a => a.license))}`)
console.log(`file formats: ${JSON.stringify(count(assets.flatMap(a => a.files), f => f.format))}`)
const extra = assets.flatMap(a => a.files).filter(f => f.metadata)
if (extra.length) console.log(`files with other fields (in their metadata): ${extra.length}, ${JSON.stringify(count(extra, f => Object.keys(f.metadata).sort().join(',')))}`)
console.log(`links: ${links.length}, ${dangling.length} to or from an asset not in the rows${dangling.length ? ': ' + dangling.slice(0, 5).map(l => `${l.from_asset} ${l.relation} ${l.to_asset}`).join(', ') : ''}`)
const bytes = JSON.stringify(assets).length
console.log(`request bodies: ${(bytes / 1e6).toFixed(1)} MB in all`)
if (problems.length) console.log(`rows that don't convert (nothing is written for them):\n  ${problems.join('\n  ')}`)
if (!args.apply) {
    console.log('read only; nothing written (--apply writes)')
    process.exit(problems.length ? 1 : 0)
}
if (!token) throw new Error('no ADMIN_SERVICE_TOKEN: set it in the environment or give --token-file')

const backup = args.backup ?? path.join('tmp', `catalog-migrate-${new Date().toISOString().replace(/[:.]/g, '-')}`)
if (!copy) {
    fs.mkdirSync(backup, {recursive: true})
    fs.writeFileSync(path.join(backup, 'assets.json'), JSON.stringify(rows))
    fs.writeFileSync(path.join(backup, 'links.json'), JSON.stringify(links))
    console.log(`the rows and links as read: ${backup}`)
}
const start = Date.now()
const failures = await writeAssets(args.api, token, assets)
// a copy brings its links; in the same database the links stay as they are (they already name assets by key)
if (copy && links.length) {
    const values = links.map(l => ({id: l.id, from_asset: l.from_asset, relation: l.relation, to_asset: l.to_asset}))
    for (let i = 0; i < values.length; i += 25) {
        const res = await fetch(`${args.api}/api/v1/table/threepipe_asset_links/insert`, {method: 'POST', headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'},
            body: JSON.stringify({values: values.slice(i, i + 25), or: 'REPLACE'})})
        if (!res.ok) failures.push(`links ${i}: ${res.status} ${(await res.text()).slice(0, 200)}`)
    }
}
console.log(`${assets.length} assets written in ${((Date.now() - start) / 1000).toFixed(1)} s${failures.length ? `; ${failures.length} requests failed:\n  ${failures.join('\n  ')}` : ''}`)
if (args.purge) console.log(await purgeCatalog(args.api, token))

// every asset read back through the API and compared with what was written
const queue = [...assets], wrong = []
await Promise.all(Array.from({length: 8}, async() => {
    while (queue.length) {
        const a = queue.shift()
        const res = await fetch(`${args.api}/api/v1/catalog/assets/${encodeURIComponent(a.set_name)}/${encodeURIComponent(a.name)}`, {headers: {authorization: `Bearer ${token}`}})
        const d = res.ok ? differences(a, await res.json()) : [`HTTP ${res.status}`]
        if (d.length) wrong.push(`${a.set_name}/${a.name}: ${d.join('; ')}`)
    }
}))
console.log(`read back: ${assets.length - wrong.length} of ${assets.length} assets as written${wrong.length ? `; different:\n  ${wrong.slice(0, 40).join('\n  ')}` : ''}`)
process.exit(failures.length || problems.length || wrong.length ? 1 : 0)
