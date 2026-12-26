import {defineConfig} from 'vitest/config'
import glsl from 'rollup-plugin-glsl'
import path from 'node:path'
import {uiconfigAgent} from '../../scripts/vite-utils.mjs'

// The helpers and the agent's tools run in Node against plain three.js objects; the viewer in a real page (render,
// load, the link door, app mode) is the `agent-socket-plugin` Playwright test.
export default defineConfig({
    // threepipe's source imports `.glsl`; the pattern is absolute because createFilter resolves it against this package.
    plugins: [glsl({include: path.resolve(__dirname, '../../src') + '/**/*.glsl'}), uiconfigAgent({to: 'uiconfig.js'})],
    resolve: {
        alias: {
            'threepipe': path.resolve(__dirname, '../../src/index.ts'),
            'three': path.resolve(__dirname, '../../node_modules/three/'),
        },
    },
    test: {
        environment: 'node',
        setupFiles: [path.resolve(__dirname, '../../tests/setup.ts')],
        include: ['tests/**/*.test.ts'],
        testTimeout: 10000,
    },
})
