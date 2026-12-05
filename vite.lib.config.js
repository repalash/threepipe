import {defineConfig} from 'vite'
import {declarations, glsl, threeUrlsToCdn} from './scripts/vite-utils.mjs';
import packageJson from './package.json' with {type: 'json'};
import license from 'rollup-plugin-license';
import path from 'node:path';

const isProd = process.env.NODE_ENV === 'production'
const { name, version, author } = packageJson

const dist = 'lib'
const globals = {
    'three': 'THREE',
    'three/webgpu': 'THREE_WEBGPU',
    'three/tsl': 'THREE_TSL',
    'ts-browser-helpers': 'ts-browser-helpers',
    'uiconfig.js': 'uiconfig.js',
    '@repalash/popmotion': 'popmotion',
    'popmotion': 'popmotion',
    'stats.js': 'stats.js',
};

export default defineConfig({
    optimizeDeps: {
        exclude: Object.keys(globals),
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
            formats: ['es'],
            name: name,
            fileName: 'index',
            // fileName: (format) => (format === 'umd' ? browser : module).replace(dist + '/', ''),
        },
        outDir: dist,
        emptyOutDir: isProd,
        rolldownOptions: {
            output: {
                comments: {legal: false}, // strip bundled legal comments, the license() banner is added after
                // inlineDynamicImports: false,
                globals,
            },
            external: Object.keys(globals),
        },
    },
    plugins: [
        isProd ? declarations({tsconfig: 'src/tsconfig.json'}) : null,
        // ...globalsReplacePlugin(globals, isProd),
        glsl({ // todo: minify glsl.
            include: 'src/**/*.glsl',
        }),
        threeUrlsToCdn(),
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
