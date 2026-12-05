// Rewrites the authors of the rows already in the tables as {name, role, kind, url?, credit?} objects (authors.mjs),
// with the ai-generated / ai-assisted tags they give, keeping everything else of the rows. New builds write objects.
//
//   npm run assets:migrate-authors -- [--api <url>] [--token-file <file>] [--apply]
//
// Run it when nothing else writes rows with the old shape (the render loops insert rows from their own catalogs).
import fs from 'node:fs'
import {parseArgs} from 'node:util'
import {aiTags, toAuthors} from './authors.mjs'

const {values: args} = parseArgs({options: {
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    apply: {type: 'boolean', default: false},
}})
const ASSET_COLUMNS = ['kind', 'set_name', 'name', 'label', 'tags', 'license', 'authors', 'source_url', 'url', 'thumb_url', 'video_url', 'size', 'triangles', 'poly', 'metadata']

const rows = []
for (let offset = 0; ; offset += 500) {
    const res = await fetch(`${args.api}/api/v1/table/threepipe_assets/select?` + new URLSearchParams({limit: '500', offset: String(offset), order: 'id'}))
    if (!res.ok) throw new Error(`select ${offset}: ${res.status}`)
    const page = await res.json()
    rows.push(...page)
    if (page.length < 500) break
}
const changed = [], kinds = {}
for (const row of rows) {
    const before = JSON.parse(row.authors ?? 'null')
    if (!Array.isArray(before) || !before.length) continue
    // a manifest's port_of was written into the authors as a plain string before ("mrdoob, Codevember 2026 / 18 /
    // Pendulum (MIT)", the amiens world): the person whose work it ports, their work as credit
    const port = before.findIndex(a => typeof a === 'string' && /^[^,()]+,\s*Codevember\b/.test(a))
    const authors = port < 0 ? toAuthors(before) : toAuthors(before.filter((_, i) => i !== port), {original: before[port].replace(/\s*\(MIT\)\s*$/, '')})
    for (const a of authors) kinds[`${a.role}/${a.kind}`] = (kinds[`${a.role}/${a.kind}`] ?? 0) + 1
    const tags = [...new Set([...JSON.parse(row.tags ?? '[]'), ...aiTags(authors)])].sort()
    if (JSON.stringify(authors) === JSON.stringify(before) && JSON.stringify(tags) === row.tags) continue
    changed.push({...Object.fromEntries(ASSET_COLUMNS.map(c => [c, row[c] ?? null])), authors: JSON.stringify(authors), tags: JSON.stringify(tags)})
}
console.log(`${rows.length} rows; ${changed.length} get object authors; roles/kinds: ${JSON.stringify(kinds)}`)
for (const r of changed.slice(0, 3)) console.log(`  ${r.set_name}/${r.name}: ${r.authors}`)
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
