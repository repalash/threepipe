import {defineConfig} from 'vite'
import packageJson from './package.json' with {type: 'json'};
import {commonPlugins, globalsReplacePlugin, declarations} from '../../scripts/vite-utils.mjs';

const isProd = process.env.NODE_ENV === 'production'

// Two entry points, two builds (`npm run build` runs both):
// - `.` (`vite build`): plain three.js, imports `three`; it must not pull in threepipe.
// - `./plugin` (`vite build --mode plugin`): threepipe, with every `three` import rewritten to `threepipe`.
//   threepipe's bundle contains its own three.js, so a `three` import here would load a second copy next to it (its
//   classes would not be the scene's). Its own build so the plain code it shares with `.` is rewritten too; the plugin
//   entry re-exports that code (a threepipe project imports everything from `@threepipe/rapier/plugin`).
// Rapier is never imported at runtime (the user passes their module in), only its types.
// ES modules only: a UMD build has one entry.
export default defineConfig(({mode}) => {
    const plugin = mode === 'plugin'
    return {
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
                entry: plugin ? {plugin: 'src/plugin/index.ts'} : {index: 'src/index.ts'},
                formats: ['es'],
                fileName: (_format, entryName) => `${entryName}.mjs`,
            },
            outDir: 'dist',
            // the plugin build runs second and keeps the first build's files
            emptyOutDir: isProd && !plugin,
            rolldownOptions: {
                external: plugin ? ['threepipe', /^@dimforge\//] : ['three', /^@dimforge\//],
            },
        },
        plugins: [
            // the declarations once, in the first build (they cover both entries)
            isProd && !plugin ? declarations() : null,
            ...globalsReplacePlugin(plugin ? {three: 'threepipe'} : {}, isProd),
            ...commonPlugins(packageJson, import.meta.dirname, isProd),
        ],
    }
})
