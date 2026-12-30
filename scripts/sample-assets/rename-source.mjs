// Renames a source (who made the assets) in the catalog tables, keeping everything else of its assets (previews, counts,
// metadata, files, tags, parts, how much they were used, their votes) as it is: writes the assets and links under the new name, moves
// their use and votes to it (their rank comes back with the next nightly run), then deletes the old rows, files, tags, parts and links. The files keep their URLs. Use since the last
// nightly run is not in the tables yet and is lost (services/cloud/README.md, How assets are used): best run after one.
//
//   npm run assets -- rename-source --from <old> --to <new> [--api <url>] [--token-file <file>] [--apply] [--purge]
//
// Without --apply it only says what it would do. The admin token (the catalog tables are admin-only, reads too):
// ADMIN_SERVICE_TOKEN from the environment or --token-file (a .prod.vars or .dev.vars). Never printed.
import {parseArgs} from 'node:util'
import {adminToken, purgeCatalog, readAssets, selectAll, writeAssets} from './catalog-tables.mjs'

const {values: args} = parseArgs({options: {
    from: {type: 'string'},
    to: {type: 'string'},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    apply: {type: 'boolean', default: false},
    purge: {type: 'boolean', default: false},
}})
if (!args.from || !args.to || args.from === args.to) throw new Error('--from and --to (different) are needed')
const slug = /^[a-z0-9][a-z0-9-]*$/
if (!slug.test(args.to)) throw new Error(`--to must be a slug: ${args.to}`)
const token = adminToken(args['token-file'])
if (!token) throw new Error('no ADMIN_SERVICE_TOKEN: set it in the environment or give --token-file (a staff key does not open the table API this script reads)')
const LINK_COLUMNS = ['from_asset', 'relation', 'to_asset']
const q = s => JSON.stringify(s)

const assets = await readAssets(args.api, token, `source == ${q(args.from)}`)
const clash = await selectAll(args.api, 'threepipe_assets', {where: `source == ${q(args.to)}`, token, select: 'name'})
const prefix = q(args.from + '/%')
const links = [...await selectAll(args.api, 'threepipe_asset_links', {where: `from_asset ~ ${prefix}`, token}), ...await selectAll(args.api, 'threepipe_asset_links', {where: `to_asset ~ ${prefix}`, token})]
const uniqueLinks = [...new Map(links.map(l => [l.id, l])).values()]
console.log(`${assets.length} assets in ${args.from}, ${uniqueLinks.length} links to or from them; ${clash.length} assets already in ${args.to}`)
const clashing = clash.filter(c => assets.some(r => r.name === c.name)).map(c => c.name)
if (clashing.length) throw new Error(`${args.to} already has ${clashing.join(', ')}: nothing written`)
if (!assets.length) process.exit(0)
if (!args.apply) { console.log('checked; nothing written (--apply writes)'); process.exit(0) }

async function call(table, op, body) {
    const res = await fetch(`${args.api}/api/v1/table/${table}/${op}`, {method: 'POST', headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'}, body: JSON.stringify(body)})
    if (!res.ok) throw new Error(`${table} ${op}: ${res.status} ${(await res.text()).slice(0, 300)}`)
}
const rename = id => id.startsWith(args.from + '/') ? args.to + id.slice(args.from.length) : id
// the new assets and links first, then the old ones go: a failure in between leaves both, never neither
const failures = await writeAssets(args.api, token, assets.map(a => ({...a, source: args.to})))
if (failures.length) throw new Error(`nothing deleted, writing failed:\n${failures.map(f => f.message).join('\n')}`)
const newLinks = uniqueLinks.map(l => ({...Object.fromEntries(LINK_COLUMNS.map(c => [c, l[c]])), from_asset: rename(l.from_asset), to_asset: rename(l.to_asset)}))
for (let i = 0; i < newLinks.length; i += 24) await call('threepipe_asset_links', 'insert', {values: newLinks.slice(i, i + 24), or: 'REPLACE'})
// a source is once in a key, before its slash. REPLACE: an asset of the new name that was deleted may have left a row
for (const [table, column] of [['threepipe_asset_daily', 'asset'], ['threepipe_asset_domains', 'asset'], ['threepipe_asset_scores', 'asset'], ['threepipe_asset_likes', 'asset'], ['threepipe_asset_votes', 'asset_a'], ['threepipe_asset_votes', 'asset_b']])
    await call(table, 'update', {where: `${column} ~ ${prefix}`, set: {[column]: `replace(${column}, ${q(args.from + '/')}, ${q(args.to + '/')})`}, or: 'REPLACE'})
// a vote between sets names a source as `source:<name>` (a kit's name stays); the sets' scores are written again by the next run
for (const column of ['set_a', 'set_b'])
    await call('threepipe_set_votes', 'update', {where: `${column} == ${q('source:' + args.from)}`, set: {[column]: q('source:' + args.to)}, or: 'REPLACE'})
await call('threepipe_asset_links', 'delete', {where: `from_asset ~ ${prefix} | to_asset ~ ${prefix}`})
await call('threepipe_asset_files', 'delete', {where: `asset ~ ${prefix}`})
await call('threepipe_asset_tags', 'delete', {where: `asset ~ ${prefix}`})
await call('threepipe_asset_parts', 'delete', {where: `asset ~ ${prefix}`})
await call('threepipe_assets', 'delete', {where: `source == ${q(args.from)}`})
console.log(`${assets.length} assets and ${newLinks.length} links now in ${args.to}; ${args.from} removed`)
if (args.purge) console.log(await purgeCatalog(args.api, token))
