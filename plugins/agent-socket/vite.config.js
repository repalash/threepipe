import {defineConfig} from 'vite'
import packageJson from './package.json' with {type: 'json'};
import {commonPlugins, declarations, globalsReplacePlugin, uiconfigAgent} from '../../scripts/vite-utils.mjs';

const isProd = process.env.NODE_ENV === 'production'
const { name } = packageJson
const {main, module} = packageJson

// threepipe stays external, uiconfig.js and ts-browser-helpers come from it (threepipe bundles and exports them);
// the plugin bundles uiconfig.js's agent entry only. agent-socket's runtime is loaded from the relay at connect().
const globals = {
    'three': 'threepipe', // just incase someone uses three
    'threepipe': 'threepipe',
    'uiconfig.js': 'threepipe',
    'ts-browser-helpers': 'threepipe',
}

// Two entry points, two builds (`npm run build` runs both), as in @threepipe/rapier:
// - `.`: AgentSocketPlugin, an agent that changes the app. It brings uiconfig.js's agent renderer along.
// - `./player` (`vite build --mode player`, ES modules only): an AI that plays along in a game, without any of that.
export default defineConfig(({mode}) => {
    const player = mode === 'player'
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
            watch: !isProd && process.argv.includes('--watch') ? {
                buildDelay: 1000,
            } : null,
            lib: {
                entry: player ? 'src/player/index.ts' : 'src/index.ts',
                formats: isProd && !player ? ['es', 'umd'] : ['es'],
                name: name,
                fileName: (format) => player ? 'player.mjs' : (format === 'umd' ? main : module).replace('dist/', ''),
            },
            outDir: 'dist',
            // the second build keeps the first one's files
            emptyOutDir: isProd && !player,
            commonjsOptions: {
                exclude: [/uiconfig.js/, /ts-browser-helpers/],
            },
            rollupOptions: {
                output: {
                    inlineDynamicImports: true,
                    globals,
                },
                external: Object.keys(globals),
            },
        },
        plugins: [
            uiconfigAgent({to: 'threepipe'}),
            // once, in the first build: they cover both entries
            isProd && !player ? declarations() : null,
            ...globalsReplacePlugin(globals, isProd),
            ...commonPlugins(packageJson, __dirname, isProd),
        ],
    }
})
