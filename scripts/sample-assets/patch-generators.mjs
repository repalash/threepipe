// Adds the generator module (generators.mjs) to rows already in the tables: `metadata.generator`, a `tpgen` entry in
// its files and the tag `generator`, keeping everything else of them (previews, counts). New builds have them
// already (a list entry's `generators: {base, prefix}`).
//
//   npm run assets:patch-generators -- --source threepipe --base https://files.threepipe.org/p/generators/v1/ --prefix prop- [--tag procedural] [--apply]
//
// Only rows whose module answers (HEAD 200) are changed. Without --apply it only says what it would do.
import {parseArgs} from 'node:util'
import {generatorFile, generatorOf} from './generators.mjs'
import {adminToken, readAssets, toFile, writeAssets} from './catalog-tables.mjs'

const {values: args} = parseArgs({options: {
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    source: {type: 'string'},
    base: {type: 'string'},
    prefix: {type: 'string', default: ''},
    tag: {type: 'string', default: 'procedural'},
    apply: {type: 'boolean', default: false},
}})
if (!args.source || !args.base?.endsWith('/')) throw new Error('--source and --base (ending with /) are needed')
// the catalog tables are admin-only, reads too
const token = adminToken(args['token-file'])
if (!token) throw new Error('no ADMIN_SERVICE_TOKEN: set it in the environment or give --token-file')

const rows = (await readAssets(args.api, token, `source == ${JSON.stringify(args.source)}`)).filter(r => r.tags.includes(args.tag))
const changed = [], missing = []
for (const asset of rows) {
    const generator = generatorOf({base: args.base, prefix: args.prefix}, asset.name, asset.metadata.recipe?.seed)
    const head = await fetch(generator.url, {method: 'HEAD'})
    if (!head.ok) { missing.push(asset.name); continue }
    const tags = [...new Set([...asset.tags, 'generator'])].sort()
    changed.push({...asset, tags, metadata: {...asset.metadata, generator}, files: [...asset.files.filter(f => f.load_as !== 'tpgen'), toFile(generatorFile(generator))]})
}
console.log(`${rows.length} assets of ${args.source} tagged ${args.tag}; ${changed.length} get their generator${missing.length ? `; no module for ${missing.join(', ')}` : ''}`)
if (!args.apply) { console.log('checked; nothing written (--apply writes)'); process.exit(0) }
const failures = await writeAssets(args.api, token, changed)
console.log(failures.length ? `${failures.length} requests failed:\n${failures.map(f => f.message).join('\n')}` : `${changed.length} assets written`)
process.exit(failures.length ? 1 : 0)
