// Builds TreeGen Studio's presets (threejs-tree-gen, pinned in package.json) as RuntimeGeneratorPlugin modules, into
// generators/treegen/dist: model-<slug>.js per preset (it calls treegen(name) of src/treegen.js), the library and the
// wrapper in chunks/, and index.json (the modules' names), the shape the catalog scripts stage as an a/ folder
// (scripts/sample-assets, patch-generators --build).
//
// three.js is not bundled: the library's `three` (and its one addon import) is a module that reads the app's threepipe
// from globalThis.__threepipeGenerators, which RuntimeGeneratorPlugin fills before it imports a module. Its exports are
// three's own names (threepipe's three), so a name the library uses and threepipe's three doesn't have fails the build.
//   npm run build:generators:treegen
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'vite'

const here = path.dirname(fileURLToPath(import.meta.url))
const lib = path.join(here, 'node_modules/threejs-tree-gen/src')
if (!fs.existsSync(lib)) throw new Error('threejs-tree-gen is not installed: npm ci in generators/treegen (the script does)')
const out = path.join(here, 'dist')

// three's names, as threepipe has them (its three, resolved from the repository's root)
const threeNames = Object.keys(await import('three')).filter(n => /^[A-Za-z_$][\w$]*$/.test(n) && n !== 'default')
const PROVIDED = 'globalThis.__threepipeGenerators?.threepipe'
const fromThreepipe = names => `const T = ${PROVIDED};\nif (!T) throw new Error('treegen: load it with RuntimeGeneratorPlugin, which gives it threepipe');\nexport const {${names.join(', ')}} = T;\n`

// the presets, read with the library in Node (its catalog is plain data)
const {assetCatalog} = await import(path.join(lib, 'catalog.js'))
const {slugOf} = await import('./src/slug.mjs')
const entries = fs.mkdtempSync(path.join(os.tmpdir(), 'treegen-entries-'))
const input = {}
for (const {name} of assetCatalog) {
    const file = path.join(entries, `model-${slugOf(name)}.js`)
    fs.writeFileSync(file, `import {treegen} from ${JSON.stringify(path.join(here, 'src/treegen.js'))}\nexport const {generator, generate} = treegen(${JSON.stringify(name)})\n`)
    input[`model-${slugOf(name)}`] = file
}

fs.rmSync(out, {recursive: true, force: true})
try {
    await build({
        configFile: false,
        logLevel: 'warn',
        resolve: {alias: [{find: /^treegen-src\//, replacement: lib + '/'}]},
        plugins: [{
            name: 'treegen-three-from-threepipe',
            enforce: 'pre',
            resolveId: id => id === 'three' || id.startsWith('three/') ? '\0threepipe:' + id : null,
            load(id) {
                if (!id.startsWith('\0threepipe:')) return null
                const spec = id.slice('\0threepipe:'.length)
                if (spec === 'three') return fromThreepipe(threeNames)
                if (spec === 'three/addons/utils/BufferGeometryUtils.js') return fromThreepipe(['mergeGeometries'])
                throw new Error(`treegen: ${spec} is not given by threepipe`)
            },
        }],
        build: {
            outDir: out,
            emptyOutDir: true,
            minify: true,
            sourcemap: false,
            target: 'es2022',
            modulePreload: false,
            rollupOptions: {
                input,
                preserveEntrySignatures: 'exports-only',
                output: {format: 'es', entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js'},
            },
        },
    })
} finally {
    fs.rmSync(entries, {recursive: true, force: true})
}
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(Object.keys(input).sort(), null, 1) + '\n')
const size = dir => fs.readdirSync(dir, {recursive: true, withFileTypes: true}).filter(f => f.isFile()).reduce((s, f) => s + fs.statSync(path.join(f.parentPath, f.name)).size, 0)
console.log(`${Object.keys(input).length} modules in ${path.relative(process.cwd(), out)} (${(size(out) / 1e6).toFixed(1)} MB)`)
