// Publishes a showcase example: an example that lives only in the catalog, as a page row whose code is an a/ folder of
// threepipe cloud, pinned to a released threepipe. For staff, and agents with a staff key (TP_CLOUD_KEY, from an access
// link; README.md, The threepipe examples).
//
//   npm run assets -- add-example <folder> --name <slug> --label "<label>" --category <category> [--tags a,b]
//       [--license <SPDX>] [--author "<name>"] [--source <slug>] [--fork-of <catalog key>] [--no-render] [--no-insert]
//
// 1. Checks the folder: an index.html, every threepipe import a released version on a CDN (npm has it), nothing outside
//    the folder. It says what is wrong and changes nothing.
// 2. Uploads it as an a/ folder (cloud:upload's --folder): a changed folder is a new a/ folder, so a rerun with the same
//    --name updates the example (its row points at the new folder).
//    The authors: --author, else repalash (threepipe's); the licence: --license, else Apache-2.0 (the repo's). Another
//    --source needs both.
// 3. Adds or updates its entry in lists/examples-showcase.json (commit it): the row `<source>/example-<slug>` (source
//    threepipe by default), kind page, tags example, showcase, the category and --tags, the page the a/ folder's
//    index.html; --fork-of (or the folder's fork.json, from fork-example) a `derived_from` link to that row. A
//    capture.json in the folder is its recipe (render-examples.mjs).
// 4. Renders its previews with render-examples on the GPU browser (one client) into --out (tmp/examples-showcase), and
//    uploads them to p/samples/<source>/example-<slug>/; --no-render: none, the row has no previews until a render.
// 5. Writes the row with assets -- insert --remote (a staff key can write the catalog); --no-insert runs only the
//    insert's checks, and prints the command that writes it.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {FORK_NOTE, readFolder, releaseProblems, REPO_LIST, SHOWCASE_LIST, showcaseEntry, upsertEntry, versionsOf} from './showcase.mjs'

const {values: args, positionals} = parseArgs({allowPositionals: true, options: {
    name: {type: 'string'},
    label: {type: 'string'},
    category: {type: 'string'},
    tags: {type: 'string'},
    license: {type: 'string'},
    author: {type: 'string'},
    source: {type: 'string', default: 'threepipe'},
    'fork-of': {type: 'string'},
    'no-render': {type: 'boolean', default: false},
    'no-insert': {type: 'boolean', default: false},
    out: {type: 'string', default: 'tmp/examples-showcase'},
}})
const dir = positionals[0]
if (!dir || !args.name) {
    console.error('npm run assets -- add-example <folder> --name <slug> --label "<label>" --category <category> [--tags a,b] [--license <SPDX>] [--author "<name>"] [--source <slug>] [--fork-of <key>] [--no-render] [--no-insert]')
    process.exit(1)
}
const here = import.meta.dirname
const node = (script, ...a) => execFileSync(process.execPath, [path.join(here, script), ...a], {stdio: 'inherit'})

// 1. the checks
if (!fs.existsSync(path.join(dir, 'index.html'))) {
    console.error(`${dir}: no index.html`)
    process.exit(1)
}
const files = readFolder(dir)
const problems = releaseProblems(files, await versionsOf(files))
if (problems.length) {
    console.error(`${dir} can't be published yet:\n  ${problems.join('\n  ')}`)
    process.exit(1)
}
const note = fs.existsSync(path.join(dir, FORK_NOTE)) ? JSON.parse(fs.readFileSync(path.join(dir, FORK_NOTE), 'utf8')) : undefined
const forkOf = args['fork-of'] ?? note?.from_key
const own = args.source === 'threepipe'
if (!own && (!args.author || !args.license)) {
    console.error(`another source (${args.source}): --author and --license are needed (whose it is, and its licence)`)
    process.exit(1)
}
const entryOf = folderUrl => showcaseEntry({
    slug: args.name, source: args.source, label: args.label, category: args.category, tags: args.tags?.split(','),
    license: args.license ?? 'Apache-2.0', forkOf,
    authors: [args.author ? {name: args.author, role: 'author', kind: 'person'} : {name: 'repalash', role: 'author', kind: 'person', url: 'https://github.com/repalash'}],
    capture: files['capture.json'] ? JSON.parse(files['capture.json']) : undefined,
}, folderUrl)
entryOf('https://files.threepipe.org/a/0/') // the options' checks, before the upload

// 2. the a/ folder
const upload = execFileSync(process.execPath, [path.join(here, '../cloud-upload.mjs'), dir, 'a/', '--folder'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']})
process.stdout.write(upload)
const folderUrl = /The folder: (\S+)/.exec(upload)?.[1]
if (!folderUrl) {
    console.error('the upload gave no folder: run it again (it uploads what is missing)')
    process.exit(1)
}

// 3. the list
const list = fs.existsSync(SHOWCASE_LIST) ? JSON.parse(fs.readFileSync(SHOWCASE_LIST, 'utf8')) : {
    builder: 'render-examples', about: 'The showcase examples: pages that live only in the catalog, their code an a/ folder (npm run assets -- add-example)', assets: []}
const repoNames = new Set(JSON.parse(fs.readFileSync(REPO_LIST, 'utf8')).assets.map(a => `${a.source}/${a.name}`))
const entry = entryOf(folderUrl)
const {list: next, updated} = upsertEntry(list, entry, repoNames)
fs.writeFileSync(SHOWCASE_LIST, JSON.stringify(next, null, 1) + '\n')
console.log(`${updated ? 'updated' : 'added'} ${entry.source}/${entry.name} in ${path.relative(process.cwd(), SHOWCASE_LIST)} (commit it): ${entry.url}`)

// 4. the previews, and catalog.json with this row only
node('render-examples.mjs', '--out', args.out, '--list', 'showcase', '--only', args.name, '--rows', 'only', '--force', ...args['no-render'] ? ['--no-render'] : [])

// the previews to p/samples/<source>/example-<slug>/ (they can be redone)
if (!args['no-render']) node('upload-folders.mjs', '--out', args.out, '--previews-only', '--apply')

// 5. the row
// a write doesn't purge the catalog's cached answers (a day at the edge): --purge, once, so the new row shows now
node('insert-catalog.mjs', '--out', args.out, '--remote', ...args['no-insert'] ? [] : ['--apply', '--purge'])
if (args['no-insert']) console.log(`not written (--no-insert): npm run assets -- insert --out ${args.out} --remote --apply --purge`)
