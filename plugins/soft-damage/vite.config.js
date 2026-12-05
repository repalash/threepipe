import {defineConfig} from 'vite'
import packageJson from './package.json' with {type: 'json'};
import {commonPlugins, globalsReplacePlugin, declarations} from '../../scripts/vite-utils.mjs';

const isProd = process.env.NODE_ENV === 'production'

// Four entry points: `.` (the core, no imports), `./rapier` (no runtime imports: the RapierPhysics passed in carries
// the Rapier module), `./three` (plain three.js) and `./plugin` (threepipe). None of the imports is rewritten: the
// core and the Rapier adapter must not pull in three.js, the three.js entry must not pull in threepipe, and
// threepipe's own build keeps `three` external, so in a threepipe project both resolve to the same three.js.
// `@threepipe/rapier` is only imported for types. ES modules only: a UMD build has one entry.
const external = ['three', /^three\//, 'threepipe', /^@dimforge\//, /^@threepipe\/rapier/]

export default defineConfig({
    optimizeDeps: {
        exclude: ['uiconfig.js', 'ts-browser-helpers'],
    },
    base: '',
    build: {
        sourcemap: true,
        minify: false,
        cssMinify: isProd,
        cssCodeSplit: false,
        watch: !isProd ? {
            buildDelay: 1000,
        } : null,
        lib: {
            entry: {index: 'src/index.ts', rapier: 'src/rapier/index.ts', three: 'src/three/index.ts', plugin: 'src/plugin/index.ts'},
            formats: ['es'],
            fileName: (_format, entryName) => `${entryName}.mjs`,
        },
        outDir: 'dist',
        emptyOutDir: isProd,
        rolldownOptions: {
            external,
            output: {
                // the code the entries share: the core (core.mjs), the Rapier adapter and the three.js part the plugin
                // reuses (rapier-shared.mjs, three-shared.mjs). DamageXray (three/examples' lines) stays in three.mjs:
                // the plugin must not import three/examples, which threepipe's import maps don't map
                manualChunks: id => {
                    const m = id.replace(/\\/g, '/').match(/\/src\/(?:(rapier|three)\/)?([^/]+)\.ts$/)
                    // the entries' own modules and DamageXray stay in their entry
                    if (!m || m[2] === 'index' || m[2] === 'DamageXray' || m[2] === 'global.d') return undefined
                    return m[1] ? `${m[1]}-shared` : 'core'
                },
                chunkFileNames: '[name].mjs',
            },
        },
    },
    plugins: [
        isProd ? declarations() : null,
        ...globalsReplacePlugin({}, isProd),
        ...commonPlugins(packageJson, import.meta.dirname, isProd),
    ],
})
