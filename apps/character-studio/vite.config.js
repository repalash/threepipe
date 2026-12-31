import path from 'node:path'
import {defineConfig} from 'vite'
import {glsl} from '../../scripts/vite-utils.mjs'

const root = path.resolve(import.meta.dirname, '../..'), plugin = (name, folder = name) => ({find: new RegExp(`^@threepipe/${name}$`), replacement: path.join(root, 'plugins', folder, 'src/index.ts')})

// threepipe and its plugins come from this checkout's sources, so a fix there is in the next build of the studio.
export default defineConfig({
    base: './',
    resolve: {
        alias: [
            {find: /^three\//, replacement: path.join(root, 'node_modules/three/')},
            {find: /^three$/, replacement: path.join(root, 'node_modules/three/build/three.module.js')},
            {find: /^threepipe$/, replacement: path.join(root, 'src/index.ts')},
            plugin('plugin-human', 'human'), plugin('plugin-character', 'character'), plugin('plugin-character-creator', 'character-creator'), plugin('webgi-plugins'),
        ],
        dedupe: ['three'],
    },
    plugins: [glsl({include: [path.join(root, 'src/**/*.glsl'), path.join(root, 'plugins/*/src/**/*.glsl')]})],
    optimizeDeps: {exclude: ['uiconfig.js', 'ts-browser-helpers']},
    server: {fs: {allow: [root]}},
    build: {target: 'es2022', chunkSizeWarningLimit: 5000},
})
