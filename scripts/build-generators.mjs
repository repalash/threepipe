// PROTOTYPE (2026-12-05): builds generator modules (threepipe-webgi's worlds/generators/*.ts) into ES modules that
// GeneratorPlugin loads. Final home: threepipe-webgi (`npm run build:generators`). Plan:
// issues/open/catalog-generators-plan-2026-12-05.md.
//
//   node scripts/build-generators.mjs <generators dir> <out dir>
//
// GEN_ONLY=<regex> builds only the entries whose name matches (a quick check of one model).
//
// threepipe is not bundled: `import {...} from 'threepipe'` in a generator becomes a read of the app's threepipe,
// which GeneratorPlugin hands over before it imports the module (globalThis.__threepipeGenerators.threepipe). So a
// generator works in any app, bundled or with an import map, with one copy of three.js. Shared code (the props, the
// kit) is split into chunks that every generator of a build shares.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {build} from 'vite'
import {init, parse} from 'es-module-lexer'

const [dir, out] = process.argv.slice(2)
if (!dir || !out) throw new Error('usage: build-generators.mjs <generators dir> <out dir>')
// entries: each <name>.ts in the folder (not the *Generator.ts helpers), and `prop-<id>` for each id in props.json
// (a prop is a thin wrapper around its PropDef: a module made here instead of 26 files)
const entries = Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith('.ts') && !/Generator\.ts$|\.d\.ts$/.test(f))
    .map(f => [f.replace(/\.ts$/, ''), path.resolve(dir, f)]))
// a model is a thin wrapper around its PropDef: a module made here per id instead of a file each. models.json gives
// `model-<id>` (contract v2), props.json the older `prop-<id>` names
const listed = (file, key, prefix) => {
    const f = path.join(dir, file)
    return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8'))[key].map(id => [prefix + id, id]) : []
}
const MODELS = [...listed('props.json', 'props', 'prop-'), ...listed('models.json', 'models', 'model-')]
if (MODELS.length) {
    // one small entry file per model, written for this build (Vite's library mode takes entries as files)
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-generators-'))
    const rel = f => JSON.stringify(path.resolve(dir, f).replace(/\\/g, '/'))
    for (const [name, id] of MODELS) {
        const file = path.join(tmp, `${name}.ts`)
        fs.writeFileSync(file, `import {propById} from ${rel('../props/index.ts')}
import {propGenerator} from ${rel('propGenerator.ts')}
const def = propById(${JSON.stringify(id)})
if (!def) throw new Error('no model ${id}')
export const {generator, generate} = propGenerator(def)
`)
        entries[name] = file
    }
}
if (process.env.GEN_ONLY) {
    const only = new RegExp(process.env.GEN_ONLY)
    for (const k of Object.keys(entries)) if (!only.test(k)) delete entries[k]
    if (!Object.keys(entries).length) throw new Error('GEN_ONLY matches no entry')
}

// 'three' is threepipe's three.js (threepipe exports all of it): ported code that imports 'three' gets the same copy
const PROVIDED = {threepipe: 'threepipe', three: 'threepipe', '@threepipe/webgi-plugins': '@threepipe/webgi-plugins'}
// the export names of each provided package, read from its ES build (the version the generators are built against;
// prototype: THREEPIPE_DIST / WEBGI_DIST, final: the packages in node_modules)
await init
const exportsOf = file => file && fs.existsSync(file) ? parse(fs.readFileSync(file, 'utf8'))[1].map(e => e.n).filter(n => n && n !== 'default') : []
const NAMES = {threepipe: exportsOf(process.env.THREEPIPE_DIST), '@threepipe/webgi-plugins': exportsOf(process.env.WEBGI_DIST)}
if (!NAMES.threepipe.length) throw new Error('set THREEPIPE_DIST to threepipe\'s dist/index.mjs')
const provided = {
    name: 'threepipe-generators-provided',
    enforce: 'pre',
    resolveId(id) {
        if (id in PROVIDED) return '\0provided:' + id
        // three's addons: the BufferGeometryUtils functions are threepipe exports; other addons are bundled from this
        // repository's three (their own 'three' imports are the app's copy, above)
        if (id === 'three/examples/jsm/utils/BufferGeometryUtils.js') return '\0provided:three'
        if (id.startsWith('three/examples/jsm/')) return path.resolve(import.meta.dirname, '..', 'node_modules', id)
        return null
    },
    load(id) {
        if (!id.startsWith('\0provided:')) return null
        const pkg = id.slice('\0provided:'.length), key = PROVIDED[pkg]
        // every export of the package, read from the app's copy when the module is imported (unused ones are dropped)
        const names = NAMES[key]
        const missing = `This generator needs ${pkg} from the app: load it with threepipe GeneratorPlugin` + (key === 'threepipe' ? '' : ` and set GeneratorPlugin.provided['${key}']`)
        if (!names.length) throw new Error(`no export names for ${pkg}: set ${pkg === 'threepipe' ? 'THREEPIPE_DIST' : 'WEBGI_DIST'}`)
        return `const p = globalThis.__threepipeGenerators?.[${JSON.stringify(key)}]
if (!p) throw new Error(${JSON.stringify(missing)})
export const {${names.join(', ')}} = p
export default p`
    },
}

await build({
    configFile: false,
    logLevel: 'warn',
    plugins: [provided],
    build: {
        outDir: out,
        emptyOutDir: true,
        target: 'es2022',
        minify: true,
        sourcemap: true,
        lib: {entry: entries, formats: ['es'], fileName: (_f, name) => `${name}.js`},
        rollupOptions: {output: {chunkFileNames: 'chunks/[name]-[hash].js'}},
    },
})
// the list of modules, for pages that offer them all (examples/generator-models)
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(Object.keys(entries).sort(), null, 1))
const files = fs.readdirSync(out, {recursive: true}).filter(f => f.endsWith('.js'))
for (const f of files) console.log(f, fs.statSync(path.join(out, f)).size)
