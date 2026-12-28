import {configDefaults, defineConfig} from 'vitest/config'
import path from 'node:path'
import {glsl} from './scripts/vite-utils.mjs'

export default defineConfig({
    plugins: [
        // the core's shaders and the plugins' (their sources are tested from tests/unit too)
        glsl({include: ['src/**/*.glsl', 'plugins/*/src/**/*.glsl']}),
    ],
    resolve: {
        alias: {
            'threepipe': path.resolve(import.meta.dirname, './src/index.ts'),
            '@threepipe/plugin-character': path.resolve(import.meta.dirname, './plugins/character/src/index.ts'),
            '@threepipe/plugin-human': path.resolve(import.meta.dirname, './plugins/human/src/index.ts'),
            'three': path.resolve(import.meta.dirname, './node_modules/three/'),
        },
    },
    test: {
        environment: 'node',
        setupFiles: ['./tests/setup.ts'],
        include: [
            'src/**/*.test.ts',
            'tests/unit/**/*.test.ts',
        ],
        exclude: [
            ...configDefaults.exclude,
            'experiments/**',
            '.claude/**',
            '.repos/**',
            'three.js-modded/**',
            'three-ts-types/**',
            'website/**',
            'examples/**',
            'plugins/**',
        ],
        reporters: process.env.CI ? ['verbose', 'junit'] : ['default'],
        outputFile: {
            junit: './test-results/junit.xml',
        },
        testTimeout: 10000,
    },
})
