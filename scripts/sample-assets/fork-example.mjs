// Copies an example to a folder to edit, as a start for a showcase example (add-example.mjs publishes it):
//
//   npm run assets -- fork-example <catalog key or repo example folder> <dir>
//
// - A showcase of the catalog (`threepipe/example-<slug>`, any page row whose code is an a/ folder): its a/ folder's files,
//   as they are (the folder's list needs a staff key, TP_CLOUD_KEY).
// - An example of the repo (`examples/<folder>`, or just the folder's name): its files, made to run on their own, as a
//   showcase must: the TypeScript as JavaScript (types stripped), the repo's builds (../../dist, ../../plugins/<name>/dist:
//   in the import map, a script's src or an import) as the latest release of each package on jsDelivr, the shared files of
//   examples/examples-utils it uses copied next to it.
// Writes fork.json in <dir>: what it was forked from (add-example reads it for --fork-of). Then edit, and
//   npm run assets -- add-example <dir> --name <slug> --label "…" --category "…"
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {adminToken} from './catalog-tables.mjs'
import {FORK_NOTE, npmVersions} from './showcase.mjs'

const [from, dir] = process.argv.slice(2)
if (!from || !dir) {
    console.error('npm run assets -- fork-example <catalog key or repo example folder> <dir>')
    process.exit(1)
}
if (fs.existsSync(dir) && fs.readdirSync(dir).length) {
    console.error(`${dir} is not empty`)
    process.exit(1)
}
const ROOT = path.resolve(import.meta.dirname, '../..')
const API = (process.env.TP_CLOUD_API || 'https://cloud.threepipe.org').replace(/\/+$/, '')
const folder = from.replace(/^examples\//, '').replace(/\/$/, '')
const write = (rel, data) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), {recursive: true})
    fs.writeFileSync(path.join(dir, rel), data)
}

if (!from.includes('/') || from.startsWith('examples/')) await fromRepo(folder)
else await fromCatalog(from)

/** A showcase of the catalog: its a/ folder, file by file */
async function fromCatalog(key) {
    const [source, ...name] = key.split('/')
    const res = await fetch(`${API}/api/v1/catalog/assets/${encodeURIComponent(source)}/${encodeURIComponent(name.join('/'))}`)
    if (!res.ok) throw new Error(`${key}: the catalog answers ${res.status}`)
    const asset = await res.json()
    if (asset.kind !== 'page') throw new Error(`${key} is a ${asset.kind}, not a page: only an example (a page row whose code is an a/ folder) can be forked`)
    const id = /^https:\/\/files\.threepipe\.org\/a\/([0-9a-f]+)\//.exec(asset.url ?? '')?.[1]
    if (!id) throw new Error(`${key}: its page (${asset.url}) is not an a/ folder: only a showcase example can be forked from the catalog`)
    const token = adminToken(undefined, {staff: true})
    if (!token) throw new Error('the folder\'s list needs a staff key: TP_CLOUD_KEY (environment or ~/.config/threepipe-cloud/.env)')
    const files = []
    for (let cursor = ''; ;) {
        const list = await fetch(`${API}/api/v1/folders/list/a/${id}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, {headers: {Authorization: `Bearer ${token}`}})
        if (!list.ok) throw new Error(`a/${id}: the folder's list answers ${list.status}`)
        const page = await list.json()
        files.push(...page.files)
        if (!(cursor = page.next)) break
    }
    for (const f of files) {
        const rel = f.path.replace(new RegExp(`^a/${id}/`), '')
        if (rel === FORK_NOTE) continue // the original's own note: this copy gets its own
        const body = await fetch(f.url)
        if (!body.ok) throw new Error(`${f.url}: ${body.status}`)
        write(rel, Buffer.from(await body.arrayBuffer()))
    }
    write(FORK_NOTE, JSON.stringify({from_key: key, from_url: `https://files.threepipe.org/a/${id}/`, label: asset.label, at: new Date().toISOString()}, null, 1) + '\n')
    console.log(`forked ${key} (a/${id}/, ${files.length} files) into ${dir}`)
}

/** An example of the repo, made to run on its own */
async function fromRepo(name) {
    const src = path.join(ROOT, 'examples', name)
    if (!fs.existsSync(path.join(src, 'index.html'))) throw new Error(`examples/${name}: no such example`)
    const ts = createRequire(import.meta.url)('typescript')
    // the examples' own build settings (examples/tsconfig.build.json, as npm run build-examples compiles them): legacy
    // decorators (threepipe's @uniform, @bindToValue), their target and modules
    const config = path.join(ROOT, 'examples/tsconfig.build.json')
    const {options} = ts.parseJsonConfigFileContent(ts.readConfigFile(config, ts.sys.readFile).config, ts.sys, path.dirname(config))
    const transpile = code => ts.transpileModule(code, {compilerOptions: {...options, noEmit: false, declaration: false, sourceMap: false}}).outputText
    // the released version of each package the import map names by the repo's build
    const latest = new Map()
    const released = async pkg => {
        if (!latest.has(pkg)) latest.set(pkg, (await npmVersions(pkg)).latest)
        return latest.get(pkg)
    }
    const pluginName = p => JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins', p, 'package.json'), 'utf8')).name
    /** A path to the repo's build of the core or a plugin (../../dist/…, ../../plugins/<name>/dist/…) as its latest release on jsDelivr */
    const pin = async(v, what) => {
        let pkg, file
        let r = /^(?:\.\/)?\.\.\/\.\.\/dist\/(.+)$/.exec(v)
        if (r) [pkg, file] = ['threepipe', r[1]]
        else if ((r = /^(?:\.\/)?\.\.\/\.\.\/plugins\/([^/]+)\/dist\/(.+)$/.exec(v))) [pkg, file] = [pluginName(r[1]), r[2]]
        if (!pkg) return v
        const version = await released(pkg)
        if (!version) { notes.push(`${what}: ${pkg} is not on npm, so ${v} stays: add-example will refuse it`); return v }
        return `https://cdn.jsdelivr.net/npm/${pkg}@${version}/dist/${file}`
    }
    const notes = []
    /** Every quoted path to the repo's build in a page or a script, pinned (pin) */
    const pinAll = async(text, rel) => {
        for (const m of [...text.matchAll(/(['"])((?:\.\/)?\.\.\/\.\.\/(?:dist|plugins\/[^/'"]+\/dist)\/[^'"]+)\1/g)]) {
            const to = await pin(m[2], `${rel}: ${m[2]}`)
            if (to !== m[2]) text = text.replace(m[0], m[1] + to + m[1])
        }
        return text
    }
    // examples-utils/<file> the copy uses, followed through their own relative imports
    const utils = new Set()
    const useUtils = text => {
        for (const m of text.matchAll(/\.\.\/examples-utils\/([\w.-]+)/g)) utils.add(m[1])
        return text.replaceAll('../examples-utils/', './examples-utils/')
    }
    const files = execFileSync('git', ['-C', ROOT, 'ls-files', '--', `examples/${name}`], {encoding: 'utf8'}).split('\n').filter(Boolean)
    for (const f of files) {
        const rel = path.relative(`examples/${name}`, f)
        let text = fs.readFileSync(path.join(ROOT, f), 'utf8')
        if (rel === 'capture.json') { write(rel, text); continue }
        if (/\.ts$/.test(rel) && !rel.endsWith('.d.ts')) { write(rel.replace(/\.ts$/, '.js'), useUtils(await pinAll(transpile(text), rel))); continue }
        if (/\.d\.ts$/.test(rel)) continue
        if (/\.(tsx|jsx|vue|svelte)$/.test(rel)) notes.push(`${rel} is copied as it is: a browser runs it only with the build or loader the page has`)
        if (/\.html?$/.test(rel)) {
            text = text.replace(/data-scripts="[^"]*"/g, m => m.replace(/\.ts\b/g, '.js').replace(/(\.\/script\.js);\1/, '$1'))
            text = text.replaceAll('href="../llms.txt"', 'href="https://threepipe.org/examples/llms.txt"')
            // the repo's builds in the import map as released packages on jsDelivr
            const maps = [...text.matchAll(/(<script type="importmap">)([\s\S]*?)(<\/script>)/g)]
            for (const m of maps) {
                const map = JSON.parse(m[2])
                for (const [k, v] of Object.entries(map.imports ?? {})) map.imports[k] = await pin(v, k)
                text = text.replace(m[0], `${m[1]}\n${JSON.stringify(map, null, 4)}\n${m[3]}`)
            }
        }
        // a script's src (html-js-sample's UMD build), an inline module's or a script's import (react-js-sample)
        if (/\.(html?|m?js|jsx)$/.test(rel)) text = await pinAll(text, rel)
        write(rel, /\.(html?|m?js|jsx)$/.test(rel) ? useUtils(text) : text)
    }
    for (const u of utils) {
        // a .js import of examples-utils is its .ts source, transpiled; an .mjs is copied
        const source = path.join(ROOT, 'examples/examples-utils', u.replace(/\.js$/, '.ts'))
        const plain = path.join(ROOT, 'examples/examples-utils', u)
        const text = u.endsWith('.js') && fs.existsSync(source) ? transpile(fs.readFileSync(source, 'utf8')) : fs.existsSync(plain) ? fs.readFileSync(plain, 'utf8') : undefined
        if (text === undefined) { notes.push(`examples-utils/${u}: not found`); continue }
        write(`examples-utils/${u}`, text)
        // what it imports next to it (a Set's loop goes on to what is added meanwhile)
        for (const m of text.matchAll(/from\s*['"]\.\/([\w.-]+)['"]|import\s*['"]\.\/([\w.-]+)['"]/g)) utils.add(m[1] ?? m[2])
    }
    const commit = execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim()
    write(FORK_NOTE, JSON.stringify({from_key: `threepipe/example-${name}`, from_repo: `https://github.com/repalash/threepipe/tree/${commit}/examples/${name}`,
        versions: Object.fromEntries(latest), at: new Date().toISOString()}, null, 1) + '\n')
    console.log(`forked examples/${name} into ${dir}: ${files.length} files, ${utils.size} of examples-utils; threepipe packages pinned to ${[...latest].map(([p, v]) => `${p}@${v}`).join(', ') || 'none'}`)
    for (const n of notes) console.log(`  note: ${n}`)
}
