// Bakes curated recipes of the catalog's generators (variants/<list>.json: {generator, suffix, label, params, seed?,
// tags}) as their own rows: each recipe is built by its generator row's pinned module in a GPU browser
// (examples/_bake-generator: RuntimeGeneratorPlugin, threepipe's GLB export, as the catalog page's Download GLB) and
// staged as an a/ folder; the rows go to a manifest in the catalog's manifest shape (build-catalog.mjs manifestRows):
// `<generator>-<suffix>`, `module` the generator row's, `relations` [variant_of the generator row], the recipe with
// the generator's other parameters at their defaults, the generator row's tags with the recipe's.
//
//   npm run dev -- --host 0.0.0.0 --port <port>          serves examples/_bake-generator
//   npm run assets -- bake-variants --list variants/props.json --source threepipe --out <dir> --page <dev server URL> [--only a,b]
//   npm run assets -- bake-variants --out <dir> --manifest    the manifest staged as an a/ folder in <dir>/a/, for a list's `manifest`
//
// The browser: the GPU one of ~/.aibox/host/browser.url (Playwright of its version in --pw, as render-catalog.mjs; not
// while a render runs: closing a page restarts it). A run goes on where its
// manifest stopped. Then: assets -- upload, a list naming the manifest and the generators' build, catalog, render, insert.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {createRequire} from 'node:module'
import os from 'node:os'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {stageFolder} from './a-folders.mjs'

const {values: args} = parseArgs({options: {
    list: {type: 'string'},
    source: {type: 'string', default: 'threepipe'},
    out: {type: 'string'},
    page: {type: 'string'},
    only: {type: 'string'},
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    manifest: {type: 'boolean', default: false},
    pw: {type: 'string', default: '/tmp/pw'}, // Playwright of the browser server's version (as render-catalog.mjs)
}})
if (!args.out) throw new Error('--out <dir> is needed')
const manifestFile = path.join(args.out, 'manifest.json')

if (args.manifest) {
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
    // in <out>/a/ with the variants' folders: `assets -- upload --out <out>` uploads it with them
    const folder = stageFolder(args.out, [{path: 'manifest.json', bytes: Buffer.from(JSON.stringify(manifest))}])
    console.log(`${manifest.props.length} variants: ${folder.url('manifest.json')} (staged in ${folder.dir})`)
    process.exit(0)
}
if (!args.list || !args.page) throw new Error('--list and --page are needed')

const list = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, args.list), 'utf8'))
let recipes = list.variants
if (args.only) {
    const only = new Set(args.only.split(','))
    recipes = recipes.filter(r => only.has(r.generator) || only.has(`${r.generator}-${r.suffix}`))
}

/** The generator row (its pinned module, parameters, tags), read once */
const rows = new Map()
async function rowOf(name) {
    if (!rows.has(name)) {
        const res = await fetch(`${args.api}/api/v1/catalog/assets/${encodeURIComponent(args.source)}/${encodeURIComponent(name)}`, {headers: {'user-agent': 'catalog-script'}})
        if (!res.ok) throw new Error(`${args.source}/${name}: ${res.status}`)
        const row = await res.json()
        if (!row.metadata?.generator?.url) throw new Error(`${args.source}/${name} has no generator`)
        rows.set(name, row)
    }
    return rows.get(name)
}

fs.mkdirSync(args.out, {recursive: true})
const done = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : {props: []}
const have = new Set(done.props.map(p => p.name))
const todo = recipes.filter(r => !have.has(`${r.generator}-${r.suffix}`))

// the GPU browser, as render-catalog.mjs connects (the server's current path from /json). One page for the run: closing
// a page restarts the server, so this doesn't run while a render does
const {chromium} = createRequire(import.meta.url)(path.resolve(args.pw, 'node_modules/playwright'))
const host = fs.readFileSync(path.join(os.homedir(), '.aibox/host/browser.url'), 'utf8').split('\n')[0].trim().replace(/^ws:\/\/([^/]+).*/, '$1')
const errors = []
let browser, page
/** The bake page on the GPU browser; again after the browser went away (it restarts when a page closes or crashes) */
async function open() {
    await browser?.close().catch(() => {})
    let last
    for (let attempt = 0; attempt < 15; attempt++) {
        try {
            const {wsEndpointPath} = JSON.parse(execFileSync('curl', ['-s', '-m', '5', '-H', 'Host: 127.0.0.1:3145', `http://${host}/json`], {encoding: 'utf8'}))
            browser = await chromium.connect(`ws://${host}${wsEndpointPath}`, {headers: {Host: '127.0.0.1:3145'}, timeout: 30000})
            page = await browser.newPage({viewport: {width: 256, height: 256}})
            page.on('pageerror', e => errors.push(e.message))
            await page.goto(new URL('/examples/_bake-generator/index.html', args.page).href, {waitUntil: 'load', timeout: 120000})
            await page.waitForFunction(() => window.__ready, null, {timeout: 120000})
            return
        } catch (e) {
            last = e
            await new Promise(resolve => setTimeout(resolve, 3000))
        }
    }
    throw last
}
await open()
const gone = e => /closed|crashed|disconnected/i.test(String(e?.message ?? e))
const bakeOn = (url, params, seed) => page.evaluate(([u, p, s]) => window.__bake(u, p, s), [url, params, seed])
const failed = []
try {
    for (const r of todo) {
        const name = `${r.generator}-${r.suffix}`
        try {
            const row = await rowOf(r.generator)
            const m = row.metadata, spec = m.params ?? {}
            // the generator's parameters at their defaults (the row's params: {value} as built), the recipe's over them
            const params = {...Object.fromEntries(Object.entries(spec).map(([k, p]) => [k, p.value ?? p.default])), ...r.params}
            const seed = r.seed ?? m.recipe?.seed ?? m.generator.seed ?? 0
            // the browser went away (a crash, a restart): open it again and try this one once more
            const out = await bakeOn(m.generator.url, params, seed).catch(async e => {
                if (!gone(e)) throw e
                console.log(`${name}: the browser went away, again`)
                await open()
                return bakeOn(m.generator.url, params, seed)
            })
            // one GLB per level of detail, as the generator rows have them: <name>.glb, <name>-lod1.glb, ...
            const files = out.levels.map((l, i) => ({path: i ? `${name}-lod${i}.glb` : `${name}.glb`, bytes: Buffer.from(l.glb, 'base64'), triangles: l.triangles}))
            const folder = stageFolder(args.out, files)
            const tags = [...new Set([...(row.tags ?? []).filter(t => t !== 'gallery'), ...r.tags])]
            done.props.push({
                kind: 'model', set_name: row.folder ?? 'models', name, label: `${row.label ?? r.generator} (${r.label})`, tags,
                module: r.generator, relations: [['variant_of', `${args.source}/${r.generator}`]],
                url: folder.url(files[0].path), files: files.map((f, i) => ({lod: i, url: folder.url(f.path), bytes: f.bytes.length, triangles: f.triangles})),
                metadata: {recipe: {...m.recipe, params, seed}},
                doc: `${m.doc ?? ''} This one: ${r.label} (${Object.entries(r.params).map(([k, v]) => `${k} ${v}`).join(', ')}).`.trim(),
                params: spec, bounds: out.bounds,
            })
            fs.writeFileSync(manifestFile, JSON.stringify(done, null, 1))
            console.log(`${name}: ${files.map(f => `${(f.bytes.length / 1e6).toFixed(1)} MB ${f.triangles} tris`).join(' | ')}`)
        } catch (e) {
            failed.push({name, error: String(e?.message ?? e)})
            console.error(`${name}: ${e?.message ?? e}`)
        }
    }
} finally {
    await page.goto('about:blank').catch(() => {})
    await browser.close()
}
console.log(`${done.props.length} in ${manifestFile}; this run ${todo.length - failed.length}, ${failed.length} failed${errors.length ? `; page errors: ${errors.slice(0, 3).join(' | ')}` : ''}`)
