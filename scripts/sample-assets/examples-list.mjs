// The threepipe examples as catalog rows (kind page): writes lists/examples.json, one entry per example folder with an
// index.html, from examples/index.html (its labels and categories) and the folders themselves.
//
//   npm run assets -- examples-list [--base https://threepipe.org] [--no-check]
//
// An entry: name `example-<folder>` (source threepipe), its page https://threepipe.org/examples/<folder>/ (the released
// build), its source on GitHub (`source_url` and `metadata.source`), tags `example`, its category in the index and the
// plugins it shows, licence Apache-2.0 (the repo's), authors from the folder's git history (who wrote its lines, with
// Co-Authored-By trailers; authorsOf). The `_` folders are tools of the repo, not public pages (threepipe.org answers 404): left out.
// Each page is asked for on --base (a HEAD): the ones that don't answer 200 are listed, and marked `broken` in the list
// (`--no-check` skips the requests and keeps the marks of the list before).
// render-examples.mjs renders the previews of these entries and writes the rows (catalog.json) for upload and insert.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'

const {values: args} = parseArgs({options: {
    base: {type: 'string', default: 'https://threepipe.org'},
    'no-check': {type: 'boolean', default: false},
}})
const ROOT = path.resolve(import.meta.dirname, '../..')
const EXAMPLES = path.join(ROOT, 'examples')
const OUT = path.join(import.meta.dirname, 'lists/examples.json')
const REPO = 'https://github.com/repalash/threepipe'

/** The index's examples: folder → {label, category}, in its order */
function indexEntries() {
    // commented-out entries are not in the index (the page shows none of them)
    const html = fs.readFileSync(path.join(EXAMPLES, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
    const text = s => s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
    const out = new Map()
    let category = null
    for (const m of html.matchAll(/<h2 class="category">([\s\S]*?)<\/h2>|<li><a[^>]*href="\.\/([^"/]+)\/"[^>]*>([\s\S]*?)<\/a><\/li>/g)) {
        if (m[1] !== undefined) category = text(m[1])
        else if (!out.has(m[2])) out.set(m[2], {label: text(m[3]), category})
    }
    return out
}

/** A category as a tag: `Realistic Rendering (webgi)` → realistic-rendering, `UI Plugins / Config` → ui-plugins-config */
const categoryTag = c => c.replace(/\(.*?\)/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
/** A plugin's class name as a tag: SSGIPlugin → ssgi-plugin, Object3DWidgetsPlugin → object3d-widgets-plugin, GLTFKHRMaterialVariantsPlugin → gltf-khr-material-variants-plugin */
const pluginTag = p => p.replace(/^GLTF(?=[A-Z])/, 'GLTF-').replace(/HDRi/g, 'Hdri').replace(/([a-z])([A-Z])/g, '$1-$2').replace(/([A-Z0-9]+)([A-Z][a-z])/g, '$1-$2').toLowerCase()
// in most examples as their setup, not what they show: a tag only where the example is about it (its folder's name)
const COMMON = new Set(['LoadingScreenPlugin', 'TweakpaneUiPlugin', 'PickingPlugin', 'SSAAPlugin', 'RenderTargetPreviewPlugin', 'GBufferPlugin',
    'ProgressivePlugin', 'DropzonePlugin', 'Object3DWidgetsPlugin', 'TransformControlsPlugin', 'AssetExporterPlugin', 'UndoManagerPlugin',
    'VelocityBufferPlugin', 'FileTransferPlugin', 'BaseImporterPlugin', 'AViewerPlugin', 'AViewerPluginSync', 'IViewerPlugin', 'PipelinePassPlugin'])
const SOURCE_FILES = /\.(ts|tsx|js|jsx|mjs|html|vue|svelte)$/

/** The plugins the example shows: the ones its folder is named after, else those it uses besides the usual setup */
function pluginsOf(folder) {
    const used = new Set()
    // the folder's own files (git's: no build output, the compiled script.js is ignored)
    const files = execFileSync('git', ['-C', ROOT, 'ls-files', '--', `examples/${folder}`], {encoding: 'utf8'}).split('\n').filter(f => SOURCE_FILES.test(f) && !f.endsWith('.d.ts'))
    for (const f of files) {
        const text = fs.readFileSync(path.join(ROOT, f), 'utf8')
        for (const [p] of text.matchAll(/\b[A-Z][A-Za-z0-9]*Plugin\b/g)) used.add(p)
    }
    const named = [...used].filter(p => folder === pluginTag(p) || folder.startsWith(pluginTag(p) + '-') || folder.includes(pluginTag(p).replace(/-plugin$/, '')) && pluginTag(p).replace(/-plugin$/, '').length > 3)
    return (named.length ? named : [...used].filter(p => !COMMON.has(p))).sort()
}

/** The <title> of an example's page */
const titleOf = folder => /<title>([^<]*)<\/title>/i.exec(fs.readFileSync(path.join(EXAMPLES, folder, 'index.html'), 'utf8'))?.[1].trim()

const ME = {name: 'repalash', role: 'author', kind: 'person', url: 'https://github.com/repalash'}
const PEOPLE = {'Palash Bansal': ME}
/**
 * The folder's authors from its git history: who wrote its lines (the lines each commit added, for its author and its
 * Co-Authored-By trailers), with at least AUTHOR_SHARE of them, and whoever added the folder. A change across all
 * examples (a link in every index.html) doesn't make its writer an author of each.
 */
const AUTHOR_SHARE = 0.2
function authorsOf(folder) {
    const out = execFileSync('git', ['-C', ROOT, 'log', '--reverse', '--numstat', '--format=@@%an%n%(trailers:key=Co-Authored-By,valueonly)', '--', `examples/${folder}`], {encoding: 'utf8'})
    const lines = new Map()
    let first, total = 0
    for (const commit of out.split('@@').slice(1)) {
        const rows = commit.split('\n')
        const names = [], numstat = []
        for (const r of rows) {
            const m = /^(\d+|-)\t(\d+|-)\t/.exec(r)
            if (m) numstat.push(m[1] === '-' ? 0 : parseInt(m[1]))
            else if (r.trim() && !numstat.length) names.push(r.replace(/\s*<[^>]*>\s*$/, '').trim())
        }
        const added = numstat.reduce((n, v) => n + v, 0)
        const who = [...new Set(names.map(n => /^claude\b/i.test(n) ? 'Claude' : n))]
        first ??= who
        total += added
        for (const n of who) lines.set(n, (lines.get(n) ?? 0) + added)
    }
    const names = [...lines].filter(([n, l]) => first.includes(n) || total && l / total >= AUTHOR_SHARE).map(([n]) => n)
    const authors = names.map(n => PEOPLE[n] ?? (n === 'Claude' ? {name: 'Claude', role: 'co-author', kind: 'ai', url: 'https://claude.ai'} : {name: n, role: 'co-author', kind: 'person'}))
    if (!authors.length) authors.push(ME) // a folder git doesn't know yet (not committed): the repo's
    return authors.sort((a, b) => (a.kind === 'ai') - (b.kind === 'ai') || (a.role !== 'author') - (b.role !== 'author'))
}

const index = indexEntries()
const folders = fs.readdirSync(EXAMPLES, {withFileTypes: true})
    .filter(d => d.isDirectory() && !d.name.startsWith('_') && fs.existsSync(path.join(EXAMPLES, d.name, 'index.html'))).map(d => d.name)
// the index's order, then the folders it doesn't list
folders.sort((a, b) => {
    const ia = [...index.keys()].indexOf(a), ib = [...index.keys()].indexOf(b)
    return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib) || a.localeCompare(b)
})
const before = fs.existsSync(OUT) ? new Map(JSON.parse(fs.readFileSync(OUT, 'utf8')).assets.map(a => [a.folder, a])) : new Map()
const assets = folders.map(folder => {
    const at = index.get(folder)
    const plugins = pluginsOf(folder)
    const tags = [...new Set(['example', ...at ? [categoryTag(at.category)] : ['unlisted'], ...plugins.map(pluginTag)])]
    const page = `${args.base}/examples/${folder}/`
    const source = `${REPO}/tree/master/examples/${folder}`
    return {
        folder, source: 'threepipe', name: `example-${folder}`, kind: 'page', label: at?.label || titleOf(folder) || folder,
        url: page, source_url: source, license: 'Apache-2.0', authors: authorsOf(folder), tags,
        metadata: {source, ...at ? {category: at.category} : {}, ...plugins.length ? {plugins} : {}},
        ...before.get(folder)?.broken && args['no-check'] ? {broken: before.get(folder).broken} : {},
    }
})

const notOk = []
if (!args['no-check']) {
    const queue = [...assets]
    await Promise.all(Array.from({length: 8}, async() => {
        while (queue.length) {
            const a = queue.shift()
            let status
            for (let attempt = 0; attempt < 3 && (status === undefined || status >= 500); attempt++) {
                status = await fetch(a.url, {method: 'HEAD', redirect: 'follow'}).then(r => r.status).catch(e => String(e?.cause?.code ?? e))
                if (typeof status !== 'number') status = 599
            }
            if (status !== 200) {
                a.broken = `${a.url} answers ${status}`
                notOk.push(`${a.folder} ${status}`)
            }
        }
    }))
}
const list = {
    builder: 'render-examples', // rows by render-examples.mjs (assets -- catalog leaves this list out)
    about: 'The threepipe examples as page rows: npm run assets -- examples-list writes this file (scripts/sample-assets/examples-list.mjs)',
    source: 'threepipe', tag: 'example', assets,
}
fs.writeFileSync(OUT, JSON.stringify(list, null, 1) + '\n')
const count = (f) => Object.entries(assets.reduce((m, a) => { for (const k of [f(a)].flat()) m[k] = (m[k] ?? 0) + 1; return m }, {})).sort((a, b) => b[1] - a[1])
console.log(`${assets.length} examples (${assets.filter(a => !index.has(a.folder)).length} not in the index: ${assets.filter(a => !index.has(a.folder)).map(a => a.folder).join(' ')})`)
console.log('categories', count(a => a.metadata.category ?? '-').map(([k, n]) => `${k} ${n}`).join(', '))
console.log(`ai-assisted (Claude in the history): ${assets.filter(a => a.authors.some(x => x.kind === 'ai')).length}`)
console.log(args['no-check'] ? 'pages not checked (--no-check)' : `pages not answering 200 on ${args.base}: ${notOk.length ? notOk.join(', ') : 'none'}`)
console.log(`wrote ${path.relative(ROOT, OUT)}`)
