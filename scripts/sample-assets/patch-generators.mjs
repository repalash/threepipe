// Gives procedural assets their generator module, pinned by hash (generators.mjs): `metadata.generator` {url, sha256,
// chunks: [{url, sha256}], load_as, seed?}, its file in `files` (format js, load_as tpgen) and the tag `generator`,
// keeping everything else of them (previews, counts). New builds have them already (a list entry's
// `generators: {base, prefix}`).
//
//   npm run assets -- patch-generators --build <the generators' build> --out <dir>      stage it as an a/ folder
//   npm run assets -- patch-generators --source threepipe --base <a/ folder URL> --dir <its staged copy> --prefix model- [--tag procedural] [--apply] [--purge]
//   npm run assets -- patch-generators --rows <catalog.json> --base <URL> [--dir <copy>] --prefix model-   a pending set's rows, in place
//
// --build stages the build (model-<name>.js, chunks/, index.json; no source maps) in <out>/a/<id>/ and prints its URL:
// upload it with `npm run assets -- upload --out <out> --apply` (after the a/ folders are deployed), then patch the rows.
// The rows of --source tagged --tag, in the tables of --api (or the rows of --rows): each gets the module of its name, its
// hashes read from --dir (a local copy of the folder) or fetched from --base. In the tables, only rows whose module
// answers on --base (HEAD 200) are changed. Without --apply it only says what it would do.
import fs from 'node:fs'
import {parseArgs} from 'node:util'
import {generatorFile, generatorOf, stageGenerators} from './generators.mjs'
import {adminToken, purgeCatalog, readAssets, toFile, writeAssets} from './catalog-tables.mjs'

const {values: args} = parseArgs({options: {
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    'token-file': {type: 'string'},
    source: {type: 'string'},
    base: {type: 'string'},
    dir: {type: 'string'},
    prefix: {type: 'string', default: ''},
    tag: {type: 'string', default: 'procedural'},
    build: {type: 'string'},
    out: {type: 'string'},
    rows: {type: 'string'},
    apply: {type: 'boolean', default: false},
    purge: {type: 'boolean', default: false},
}})

if (args.build) {
    if (!args.out) throw new Error('--build needs --out <dir>')
    const {id, base, dir, files} = stageGenerators(args.build, args.out)
    console.log(`${files} files as the a/ folder ${id} in ${dir}: ${base}\nupload: npm run assets -- upload --out ${args.out} --apply; then --base ${base} --dir ${dir}`)
    process.exit(0)
}
if (!args.base?.endsWith('/')) throw new Error('--base (ending with /) is needed')

/** The asset (or row metadata) with its pinned generator */
const pin = async(name, metadata) => generatorOf({base: args.base, prefix: args.prefix, dir: args.dir}, name, metadata.recipe?.seed ?? metadata.generator?.seed)

if (args.rows) {
    // a pending set (catalog.json, rows in the shape of before: metadata.files in metadata)
    const catalog = JSON.parse(fs.readFileSync(args.rows, 'utf8'))
    let n = 0
    for (const row of catalog.rows) {
        const metadata = JSON.parse(row.metadata ?? '{}')
        if (!metadata.generator) continue
        const generator = await pin(row.name, metadata)
        metadata.generator = generator
        metadata.files = [...(metadata.files ?? []).filter(f => f.load_as !== 'tpgen'), generatorFile(generator)]
        row.metadata = JSON.stringify(metadata)
        n++
    }
    console.log(`${n} of ${catalog.rows.length} rows of ${args.rows} have a generator, pinned to ${args.base}`)
    if (args.apply) fs.writeFileSync(args.rows, JSON.stringify(catalog, null, 2))
    else console.log('checked; nothing written (--apply writes the file)')
    process.exit(0)
}

if (!args.source) throw new Error('--source is needed')
// the catalog tables are admin-only, reads too
const token = adminToken(args['token-file'])
if (!token) throw new Error('no token: ADMIN_SERVICE_TOKEN (environment or --token-file), or a staff key TP_CLOUD_KEY (environment or ~/.config/threepipe-cloud/.env)')
const rows = (await readAssets(args.api, token, `source == ${JSON.stringify(args.source)}`)).filter(r => r.tags.includes(args.tag))
const changed = [], missing = []
for (const asset of rows) {
    let generator
    try { generator = await pin(asset.name, asset.metadata) } catch { missing.push(asset.name); continue }
    const head = await fetch(generator.url, {method: 'HEAD'})
    if (!head.ok) { missing.push(asset.name); continue }
    const tags = [...new Set([...asset.tags, 'generator'])].sort()
    changed.push({...asset, tags, metadata: {...asset.metadata, generator}, files: [...asset.files.filter(f => f.load_as !== 'tpgen'), toFile(generatorFile(generator))]})
}
console.log(`${rows.length} assets of ${args.source} tagged ${args.tag}; ${changed.length} get their generator${missing.length ? `; no module for ${missing.join(', ')}` : ''}`)
if (!args.apply) { console.log('checked; nothing written (--apply writes)'); process.exit(0) }
const failures = await writeAssets(args.api, token, changed)
console.log(failures.length ? `${failures.length} requests failed:\n${failures.map(f => f.message).join('\n')}` : `${changed.length} assets written`)
if (args.purge) console.log(await purgeCatalog(args.api, token))
process.exit(failures.length ? 1 : 0)
