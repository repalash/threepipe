import {defineConfig} from 'vite'
import packageJson from './package.json' with {type: 'json'};
import {commonPlugins, globalsReplacePlugin, declarations} from '../../scripts/vite-utils.mjs';

const isProd = process.env.NODE_ENV === 'production'

// cannon-es is never imported at runtime (the user passes their module in), only its types.
const external = ['three', 'threepipe', '@threepipe/cannon-es']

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
            entry: 'src/index.ts',
            formats: ['es'],
            fileName: () => 'index.mjs',
        },
        outDir: 'dist',
        emptyOutDir: isProd,
        rolldownOptions: {
            external,
        },
    },
    plugins: [
        isProd ? declarations() : null,
        ...globalsReplacePlugin({}, isProd),
        ...commonPlugins(packageJson, import.meta.dirname, isProd),
    ],
})
