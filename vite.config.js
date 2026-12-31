import {defineConfig} from 'vite'
import packageJson from './package.json' with {type: 'json'};
import license from 'rollup-plugin-license';
import path from 'node:path';
import {declarations, globalsReplacePlugin, glsl} from './scripts/vite-utils.mjs';

const isProd = process.env.NODE_ENV === 'production'
const { name, version, author } = packageJson
const {main, module, browser} = packageJson

const dist = 'dist'
const globals = {}

export default defineConfig({
    optimizeDeps: {
        exclude: ['uiconfig.js', 'ts-browser-helpers'],
    },
    // define: {
    //     'process.env': process.env
    // },
    build: {
        sourcemap: true,
        minify: isProd,
        cssMinify: isProd,
        cssCodeSplit: false,
        watch: !isProd ? {
            buildDelay: 1000,
        } : null,
        lib: {
            entry: 'src/index.ts',
            formats: isProd ? ['es', 'umd'] : ['es'],
            name: name,
            fileName: (format) => (format === 'umd' ? browser : module).replace(dist + '/', ''),
        },
        outDir: dist,
        emptyOutDir: isProd,
        rolldownOptions: {
            output: {
                // inlineDynamicImports: false,
                chunkFileNames: '[name]-[hash].mjs', // ES modules, also for Node.js
                globals,
            },
            external: Object.keys(globals),
        },
    },
    plugins: [
        isProd ? declarations({tsconfig: 'src/tsconfig.json'}) : null,
        ...globalsReplacePlugin(globals, isProd),
        glsl({ // todo: minify glsl.
            include: 'src/**/*.glsl',
        }),
        // postcss({
        //     modules: false,
        //     autoModules: true,  // todo; issues with typescript import css, because inject is false
        //     inject: false,
        //     minimize: isProduction,
        //     // Or with custom options for `postcss-modules`
        // }),
        license({
            banner: `
        @license
        ${name} v${version}
        Copyright 2022<%= moment().format('YYYY') > 2022 ? '-' + moment().format('YYYY') : null %> ${author}
        ${packageJson.license} License
        See ./dependencies.txt for bundled third-party dependencies and licenses.
      `,
            thirdParty: {
                output: path.join(import.meta.dirname, dist, 'dependencies.txt'),
                includePrivate: true, // Default is false.
            },
        }),
    ],
})
