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
        watch: !isProd && process.argv.includes('--watch') ? {
            buildDelay: 1000,
        } : null,
        lib: {
            entry: 'src/index.ts',
            formats: isProd ? ['es', 'umd'] : ['es'],
            name: name,
            fileName: (format) => (format === 'umd' ? main : module).replace('dist/', ''),
        },
        outDir: 'dist',
        emptyOutDir: isProd,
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
        isProd ? declarations() : null,
        ...globalsReplacePlugin(globals, isProd),
        ...commonPlugins(packageJson, __dirname, isProd),
    ],
})
