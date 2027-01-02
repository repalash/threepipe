import path from 'node:path'
import {defineConfig} from 'vite'

const root = path.resolve(import.meta.dirname, '../..')

// public/ (agents.md and graph.mjs, what agents read and run) is served as it is, beside the page.
export default defineConfig({
    base: './',
    resolve: {alias: [{find: /^@threepipe\/plugin-cloud\//, replacement: path.join(root, 'plugins/cloud/src/')}]},
    server: {fs: {allow: [root]}},
    build: {
        target: 'es2022',
        // no preload script: the page runs only its own files (the CSP in services/cloud/src/studio.ts)
        modulePreload: {polyfill: false},
        // signed-in.html: where the sign-in window comes back to (src/cloud.ts)
        rollupOptions: {input: ['index.html', 'signed-in.html'].map(file => path.join(import.meta.dirname, file))},
    },
})
