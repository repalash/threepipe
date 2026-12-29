import fs from 'node:fs'
import path from 'node:path'
import {defineConfig} from 'vite'
import {glsl} from '../../scripts/vite-utils.mjs'
import {APP_NAME} from './src/name.js'

const root = path.resolve(import.meta.dirname, '../..')

// The Draco and Basis decoders the loaders fetch by name (src/loaders.js), from the installed three: no CDN.
const libs = path.join(root, 'node_modules/three/examples/jsm/libs')
const DECODERS = ['draco/draco_decoder.js', 'draco/draco_decoder.wasm', 'draco/draco_wasm_wrapper.js', 'basis/basis_transcoder.js', 'basis/basis_transcoder.wasm']
const decoders = {
    name: 'decoders',
    configureServer(server) {
        server.middlewares.use('/decoders/', (req, res, next) => {
            const file = req.url.split('?')[0].slice(1)
            if (!DECODERS.includes(file)) return next()
            res.setHeader('content-type', file.endsWith('.wasm') ? 'application/wasm' : 'text/javascript')
            fs.createReadStream(path.join(libs, file)).pipe(res)
        })
    },
    generateBundle() {
        for (const file of DECODERS) this.emitFile({type: 'asset', fileName: 'decoders/' + file, source: fs.readFileSync(path.join(libs, file))})
    },
}

// threepipe and its plugins come from this checkout's sources, so a fix there is in the next build of the studio.
export default defineConfig({
    base: './',
    resolve: {
        alias: [
            {find: /^three\//, replacement: path.join(root, 'node_modules/three/')},
            {find: /^three$/, replacement: path.join(root, 'node_modules/three/build/three.module.js')},
            {find: /^threepipe$/, replacement: path.join(root, 'src/index.ts')},
            // its files one by one: its index has the viewer plugin, and with it all of threepipe, before the first page
            {find: /^@threepipe\/plugin-cloud\//, replacement: path.join(root, 'plugins/cloud/src/')},
            {find: /^@threepipe\/plugin-path-tracing\//, replacement: path.join(root, 'plugins/path-tracing/src/')},
        ],
        dedupe: ['three'],
    },
    plugins: [{name: 'app-name', transformIndexHtml: html => html.replaceAll('%APP_NAME%', APP_NAME)}, decoders, glsl({include: [path.join(root, 'src/**/*.glsl'), path.join(root, 'plugins/*/src/**/*.glsl')]})],
    optimizeDeps: {exclude: ['uiconfig.js', 'ts-browser-helpers']},
    server: {fs: {allow: [root]}},
    build: {
        target: 'es2022', chunkSizeWarningLimit: 5000,
        // signed-in.html: where the sign-in window comes back to (src/cloud/session.ts)
        rollupOptions: {input: ['index.html', 'signed-in.html'].map(file => path.join(import.meta.dirname, file))},
    },
})
