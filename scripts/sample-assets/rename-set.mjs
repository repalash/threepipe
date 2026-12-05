// Renames a set in the catalog tables, keeping everything else of its rows (previews, counts, metadata) as it is:
// writes the rows and links under the new name, then deletes the old ones. The files keep their URLs.
//
//   npm run assets:rename-set -- --from webgi-props --to props [--api <url>] [--token-file <file>] [--apply]
//
// Without --apply it only says what it would do. The admin token: ADMIN_SERVICE_TOKEN from the environment or
// --token-file (a .prod.vars or .dev.vars). Never printed.
import fs from 'node:fs'
import {parseArgs} from 'node:util'

const {values: args} = parseArgs({options: {
    from: {type: 'string'},
    to: {type: 'string'},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    apply: {type: 'boolean', default: false},
}})
if (!args.from || !args.to || args.from === args.to) throw new Error('--from and --to (different) are needed')
const slug = /^[a-z0-9][a-z0-9-]*$/
if (!slug.test(args.to)) throw new Error(`--to must be a slug: ${args.to}`)
const ASSET_COLUMNS = ['kind', 'set_name', 'name', 'label', 'tags', 'license', 'authors', 'source_url', 'url', 'thumb_url', 'video_url', 'size', 'triangles', 'poly', 'metadata']
const LINK_COLUMNS = ['from_asset', 'relation', 'to_asset']
const q = s => JSON.stringify(s)

async function select(table, where) {
    const out = []
    for (let offset = 0; ; offset += 500) {
        const res = await fetch(`${args.api}/api/v1/table/${table}/select?` + new URLSearchParams({where, limit: '500', offset: String(offset)}))
        if (!res.ok) throw new Error(`${table} select: ${res.status} ${await res.text()}`)
        const rows = await res.json()
        out.push(...rows)
        if (rows.length < 500) return out
    }
}
const rename = id => id.startsWith(args.from + '/') ? args.to + id.slice(args.from.length) : id
const rows = await select('threepipe_assets', `set_name == ${q(args.from)}`)
const clash = await select('threepipe_assets', `set_name == ${q(args.to)}`)
const links = [...await select('threepipe_asset_links', `from_asset ~ ${q(args.from + '/%')}`), ...await select('threepipe_asset_links', `to_asset ~ ${q(args.from + '/%')}`)]
const uniqueLinks = [...new Map(links.map(l => [l.id, l])).values()]
console.log(`${rows.length} rows in ${args.from}, ${uniqueLinks.length} links to or from them; ${clash.length} rows already in ${args.to}`)
const clashing = clash.filter(c => rows.some(r => r.name === c.name)).map(c => c.name)
if (clashing.length) throw new Error(`${args.to} already has ${clashing.join(', ')}: nothing written`)
if (!rows.length) process.exit(0)
if (!args.apply) { console.log('checked; nothing written (--apply writes)'); process.exit(0) }

let token = process.env.ADMIN_SERVICE_TOKEN
if (!token && args['token-file']) token = /^ADMIN_SERVICE_TOKEN\s*=\s*(.+)$/m.exec(fs.readFileSync(args['token-file'], 'utf8'))?.[1].trim().replace(/^["']|["']$/g, '')
if (!token) throw new Error('no ADMIN_SERVICE_TOKEN: set it in the environment or give --token-file')
async function call(table, op, body) {
    const res = await fetch(`${args.api}/api/v1/table/${table}/${op}`, {method: 'POST', headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'}, body: JSON.stringify(body)})
    if (!res.ok) throw new Error(`${table} ${op}: ${res.status} ${(await res.text()).slice(0, 300)}`)
}
const pick = (r, columns) => Object.fromEntries(columns.map(c => [c, r[c] ?? null]))
// the new rows and links first, then the old ones go: a failure in between leaves both, never neither
for (let i = 0; i < rows.length; i += 50) await call('threepipe_assets', 'insert', {values: rows.slice(i, i + 50).map(r => ({...pick(r, ASSET_COLUMNS), set_name: args.to})), or: 'REPLACE'})
const newLinks = uniqueLinks.map(l => ({...pick(l, LINK_COLUMNS), from_asset: rename(l.from_asset), to_asset: rename(l.to_asset)}))
for (let i = 0; i < newLinks.length; i += 100) await call('threepipe_asset_links', 'insert', {values: newLinks.slice(i, i + 100), or: 'REPLACE'})
await call('threepipe_asset_links', 'delete', {where: `from_asset ~ ${q(args.from + '/%')} | to_asset ~ ${q(args.from + '/%')}`})
await call('threepipe_assets', 'delete', {where: `set_name == ${q(args.from)}`})
console.log(`${rows.length} rows and ${newLinks.length} links now in ${args.to}; ${args.from} removed`)
