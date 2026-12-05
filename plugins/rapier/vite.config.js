import {defineConfig} from 'vite'
import packageJson from './package.json' with {type: 'json'};
import {commonPlugins, globalsReplacePlugin, declarations} from '../../scripts/vite-utils.mjs';

const isProd = process.env.NODE_ENV === 'production'

// Two entry points: `.` (plain three.js, imports `three`) and `./plugin` (threepipe). Neither import is rewritten:
// the plain entry must not pull in threepipe, and threepipe's own build keeps `three` external, so in a threepipe
// project both resolve to the same three.js (in the examples' import maps `three` is threepipe's bundle).
// Rapier is never imported at runtime (the user passes their module in), only its types.
// ES modules only: a UMD build has one entry.
const external = ['three', 'threepipe', /^@dimforge\//]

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
            entry: {index: 'src/index.ts', plugin: 'src/plugin/index.ts'},
            formats: ['es'],
            fileName: (_format, entryName) => `${entryName}.mjs`,
        },
        outDir: 'dist',
        emptyOutDir: isProd,
        rolldownOptions: {
            external,
            output: {
                // the code both entries share (the plain three.js core)
                chunkFileNames: 'core.mjs',
            },
        },
    },
    plugins: [
        isProd ? declarations() : null,
        ...globalsReplacePlugin({}, isProd),
        ...commonPlugins(packageJson, import.meta.dirname, isProd),
    ],
})
