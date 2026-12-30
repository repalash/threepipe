import {defineConfig, mergeConfig} from 'vitest/config'
import viteConfig from './vite.config.js'

export default mergeConfig(viteConfig, defineConfig({
    test: {environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['../../tests/setup.ts']},
}))
