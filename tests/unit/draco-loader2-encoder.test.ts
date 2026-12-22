/**
 * DRACOLoader2.initEncoder: the WebAssembly encoder by default (its own wrapper, draco_encoder_wrapper.js, given the
 * .wasm), the JS encoder when it cannot be created, and resetEncoder for a new module after a failure.
 * The library files are stubs in DRACOLoader2.LibraryValueMap (what an app does to bundle them).
 */
import {afterEach, beforeAll, describe, expect, it} from 'vitest'

let DRACOLoader2: typeof import('threepipe').DRACOLoader2
beforeAll(async() => {
    ({DRACOLoader2} = await import('threepipe'))
})
afterEach(() => {
    DRACOLoader2.LibraryValueMap = {}
})

const wasmBinary = new ArrayBuffer(4)
/** a stub of an Emscripten module factory: calls onModuleLoaded, or returns a rejected promise like an aborted module */
const factory = (name: string, fail = false) => `function DracoEncoderModule(config) {
    if (${fail}) return Promise.reject(new Error('aborted'))
    const m = {name: '${name}', wasmBinary: config.wasmBinary}
    config.onModuleLoaded(m)
    return Promise.resolve(m)
}`

describe('DRACOLoader2.initEncoder', () => {
    it('uses the WebAssembly encoder with its own wrapper and the .wasm', async() => {
        DRACOLoader2.LibraryValueMap = {
            ['draco_encoder_wrapper.js']: factory('wasm'),
            ['draco_wasm_wrapper.js']: factory('decoder wrapper'), // the decoder's: must not be used for the encoder
            ['draco_encoder.wasm']: wasmBinary,
            ['draco_encoder.js']: factory('js'),
        }
        const m = await new DRACOLoader2().initEncoder()
        expect(m.name).toBe('wasm')
        expect(m.wasmBinary).toBe(wasmBinary)
    })

    it('falls back to the JS encoder when the WebAssembly one cannot be created', async() => {
        DRACOLoader2.LibraryValueMap = {
            ['draco_encoder_wrapper.js']: factory('wasm', true),
            ['draco_encoder.wasm']: wasmBinary,
            ['draco_encoder.js']: factory('js'),
        }
        expect((await new DRACOLoader2().initEncoder()).name).toBe('js')
    })

    it('uses only the JS encoder with encoderConfig.type js', async() => {
        DRACOLoader2.LibraryValueMap = {['draco_encoder.js']: factory('js')}
        const loader = new DRACOLoader2()
        loader.encoderConfig = {type: 'js'}
        expect((await loader.initEncoder()).name).toBe('js')
    })

    it('creates a new module after resetEncoder', async() => {
        DRACOLoader2.LibraryValueMap = {['draco_encoder.js']: factory('js')}
        const loader = new DRACOLoader2()
        loader.encoderConfig = {type: 'js'}
        const first = await loader.initEncoder()
        expect(await loader.initEncoder()).toBe(first)
        loader.resetEncoder()
        expect(await loader.initEncoder()).not.toBe(first)
    })
})
