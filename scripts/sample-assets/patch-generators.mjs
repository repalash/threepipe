// Adds the generator module (generators.mjs) to rows already in the tables: `metadata.generator`, a `tpgen` entry in
// `metadata.files` and the tag `generator`, keeping everything else of them (previews, counts). New builds have them
// already (a list entry's `generators: {base, prefix}`).
//
//   npm run assets:patch-generators -- --set props --base https://files.threepipe.org/p/generators/v1/ --prefix prop- [--tag procedural] [--apply]
//
// Only rows whose module answers (HEAD 200) are changed. Without --apply it only says what it would do.
import fs from 'node:fs'
import {parseArgs} from 'node:util'
import {generatorFile, generatorOf} from './generators.mjs'

const {values: args} = parseArgs({options: {
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    set: {type: 'string'},
    base: {type: 'string'},
    prefix: {type: 'string', default: ''},
    tag: {type: 'string', default: 'procedural'},
    apply: {type: 'boolean', default: false},
}})
if (!args.set || !args.base?.endsWith('/')) throw new Error('--set and --base (ending with /) are needed')
const ASSET_COLUMNS = ['kind', 'set_name', 'name', 'label', 'tags', 'license', 'authors', 'source_url', 'url', 'thumb_url', 'video_url', 'size', 'triangles', 'poly', 'metadata']

const res = await fetch(`${args.api}/api/v1/table/threepipe_assets/select?` + new URLSearchParams({where: `set_name == ${JSON.stringify(args.set)}`, limit: '500'}))
if (!res.ok) throw new Error(`select: ${res.status}`)
const rows = (await res.json()).filter(r => JSON.parse(r.tags ?? '[]').includes(args.tag))
const changed = [], missing = []
for (const row of rows) {
    const metadata = JSON.parse(row.metadata ?? '{}')
    const generator = generatorOf({base: args.base, prefix: args.prefix}, row.name, metadata.recipe?.seed)
    const head = await fetch(generator.url, {method: 'HEAD'})
    if (!head.ok) { missing.push(row.name); continue }
    metadata.generator = generator
    metadata.files = [...(metadata.files ?? []).filter(f => f.format !== 'tpgen'), generatorFile(generator)]
    const tags = [...new Set([...JSON.parse(row.tags ?? '[]'), 'generator'])].sort()
    changed.push({...Object.fromEntries(ASSET_COLUMNS.map(c => [c, row[c] ?? null])), tags: JSON.stringify(tags), metadata: JSON.stringify(metadata)})
}
console.log(`${rows.length} rows in ${args.set} tagged ${args.tag}; ${changed.length} get their generator${missing.length ? `; no module for ${missing.join(', ')}` : ''}`)
if (!args.apply) { console.log('checked; nothing written (--apply writes)'); process.exit(0) }
let token = process.env.ADMIN_SERVICE_TOKEN
if (!token && args['token-file']) token = /^ADMIN_SERVICE_TOKEN\s*=\s*(.+)$/m.exec(fs.readFileSync(args['token-file'], 'utf8'))?.[1].trim().replace(/^["']|["']$/g, '')
if (!token) throw new Error('no ADMIN_SERVICE_TOKEN: set it in the environment or give --token-file')
for (let i = 0; i < changed.length; i += 50) {
    const r = await fetch(`${args.api}/api/v1/table/threepipe_assets/insert`, {method: 'POST', headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'},
        body: JSON.stringify({values: changed.slice(i, i + 50), or: 'REPLACE'})})
    if (!r.ok) throw new Error(`insert ${i}: ${r.status} ${(await r.text()).slice(0, 200)}`)
}
console.log(`${changed.length} rows written`)
