/**
 * threepipe re-exports every export of three.js (src/three/Threejs.ts lists them by hand), so code that imports from
 * 'three' works when 'three' is mapped to threepipe, as in the examples' import maps and the plugin builds. A three.js
 * upgrade that adds an export fails here until it is added there.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let three: any
let tp: any

// a cold import of the package entry can take longer than the default 10 s hook timeout
const timeout = 60_000

beforeAll(async() => {
    three = await import('three')
    tp = await import('threepipe')
}, timeout)

/** Left out on purpose, each with its reason */
const notReexported = new Set([
    'default', // the module namespace of the test runner, not a three.js export
    // Node 23+ adds it to every CommonJS module's namespace (v23.0.0, docs: CommonJS Namespaces); the test runner loads three's CommonJS build
    'module.exports',
    'WebGLMultipleRenderTargets', // deprecated since three.js r162, removed in r172; use WebGLRenderTarget with count
])

describe('three.js re-exports', {timeout}, () => {
    test('every three.js export is exported by threepipe', () => {
        const missing = Object.keys(three).filter(k => !notReexported.has(k) && !(k in tp))
        expect(missing).toEqual([])
    })
    test('and it is the same object, not a copy', () => {
        for (const k of ['Timer', 'Controls', 'TextureUtils', 'WebGLRenderer', 'Mesh'].filter(n => n in three))
            expect(tp[k]).toBe(three[k])
    })
})
