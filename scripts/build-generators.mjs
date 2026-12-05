// PROTOTYPE (2026-12-05): builds generator modules (threepipe-webgi's worlds/generators/*.ts) into ES modules that
// GeneratorPlugin loads. Final home: threepipe-webgi (`npm run build:generators`). Plan:
// issues/open/catalog-generators-plan-2026-12-05.md.
//
//   node scripts/build-generators.mjs <generators dir> <out dir>
//
// threepipe is not bundled: `import {...} from 'threepipe'` in a generator becomes a read of the app's threepipe,
// which GeneratorPlugin hands over before it imports the module (globalThis.__threepipeGenerators.threepipe). So a
// generator works in any app, bundled or with an import map, with one copy of three.js. Shared code (the props, the
// kit) is split into chunks that every generator of a build shares.
import fs from 'node:fs'
import path from 'node:path'
import {build} from 'vite'
import {init, parse} from 'es-module-lexer'

const [dir, out] = process.argv.slice(2)
if (!dir || !out) throw new Error('usage: build-generators.mjs <generators dir> <out dir>')
const entries = Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith('.ts') && !/Generator\.ts$|\.d\.ts$/.test(f))
    .map(f => [f.replace(/\.ts$/, ''), path.resolve(dir, f)]))

const PROVIDED = {threepipe: 'threepipe', '@threepipe/webgi-plugins': '@threepipe/webgi-plugins'}
// the export names of each provided package, read from its ES build (the version the generators are built against;
// prototype: THREEPIPE_DIST / WEBGI_DIST, final: the packages in node_modules)
await init
const exportsOf = file => file && fs.existsSync(file) ? parse(fs.readFileSync(file, 'utf8'))[1].map(e => e.n).filter(n => n && n !== 'default') : []
const NAMES = {threepipe: exportsOf(process.env.THREEPIPE_DIST), '@threepipe/webgi-plugins': exportsOf(process.env.WEBGI_DIST)}
if (!NAMES.threepipe.length) throw new Error('set THREEPIPE_DIST to threepipe\'s dist/index.mjs')
const provided = {
    name: 'threepipe-generators-provided',
    enforce: 'pre',
    resolveId: id => id in PROVIDED ? '\0provided:' + id : null,
    load(id) {
        if (!id.startsWith('\0provided:')) return null
        const pkg = id.slice('\0provided:'.length), key = PROVIDED[pkg]
        // every export of the package, read from the app's copy when the module is imported (unused ones are dropped)
        const names = NAMES[key]
        if (!names.length) throw new Error(`no export names for ${pkg}: set ${pkg === 'threepipe' ? 'THREEPIPE_DIST' : 'WEBGI_DIST'}`)
        return `const p = globalThis.__threepipeGenerators?.[${JSON.stringify(key)}]
if (!p) throw new Error('This generator needs threepipe GeneratorPlugin (it provides ${pkg})')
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
const files = fs.readdirSync(out, {recursive: true}).filter(f => f.endsWith('.js'))
for (const f of files) console.log(f, fs.statSync(path.join(out, f)).size)
