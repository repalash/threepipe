/**
 * EXT_meshopt_compression: `GLTFMeshOptDecodePlugin` loads the decoder from a CDN, so a file loaded right after the
 * viewer is created can be parsed before `window.MeshoptDecoder` is there. GLTFLoader2 waits for the plugin (or starts
 * it, when it was not initialized) before three.js reads the buffer views. The plugin's `initialize` rejects when the
 * decoder could not be loaded, so the wait does not hang, and the next call tries again.
 */
import {afterEach, beforeAll, describe, expect, test, vi} from 'vitest'
import {LoadingManager} from 'three'
import {Document, NodeIO} from '@gltf-transform/core'
import {EXTMeshoptCompression} from '@gltf-transform/extensions'
import {MeshoptDecoder, MeshoptEncoder} from 'meshoptimizer'

let tp: typeof import('threepipe')
const timeout = 60_000 // a cold import of the package entry

const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0])
let glb: ArrayBuffer

beforeAll(async() => {
    tp = await import('threepipe')
    await MeshoptEncoder.ready
    // a quad whose buffer views are meshopt-compressed, EXT_meshopt_compression required
    const doc = new Document()
    const buffer = doc.createBuffer()
    const prim = doc.createPrimitive()
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2, 2, 1, 3])).setBuffer(buffer))
    doc.createScene().addChild(doc.createNode('quad').setMesh(doc.createMesh().addPrimitive(prim)))
    doc.createExtension(EXTMeshoptCompression).setRequired(true)
        .setEncoderOptions({method: EXTMeshoptCompression.EncoderMethod.QUANTIZE})
    const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({'meshopt.encoder': MeshoptEncoder})
    const bytes = await io.writeBinary(doc)
    glb = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}, timeout)

afterEach(() => {
    delete (globalThis as any).MeshoptDecoder
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

/** The parts of a viewer the loader plugin uses, with GLTFMeshOptDecodePlugin as `plugin` */
function fakeViewer(plugin?: {initialize(): Promise<void>}) {
    return {
        assetManager: {importer: {
            addURLModifier: () => {}, removeURLModifier: () => {},
            registerFile: () => undefined, unregisterFile: () => {},
        }},
        getPlugin: (t: string) => t === 'GLTFMeshOptDecodePlugin' ? plugin : undefined,
    } as any
}

function load(viewer: any) {
    const loader = new tp.GLTFLoader2(new LoadingManager())
    loader.register(loader.gltfViewerParser(viewer))
    return loader.parseAsync(glb, '')
}

const quadPositions = (gltf: any) => Array.from(gltf.scene.getObjectByName('quad').geometry.attributes.position.array)

describe('GLTFLoader2 waits for the meshopt decoder', {timeout}, () => {
    test('the file is made with the extension (a load without a decoder fails)', async() => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        await expect(load(fakeViewer())).rejects.toThrow(/setMeshoptDecoder/)
    })

    test('a file loaded before the plugin has its decoder waits for it', async() => {
        // the plugin is initializing: the decoder module arrives later, as from a CDN
        let calls = 0
        const plugin = {initialize: () => {
            calls++
            return new Promise<void>(res => setTimeout(() => {
                (globalThis as any).MeshoptDecoder = MeshoptDecoder
                res()
            }, 50))
        }}
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const gltf = await load(fakeViewer(plugin))
        expect(calls).toBe(1)
        expect(quadPositions(gltf)).toEqual(Array.from(positions))
        expect(error).not.toHaveBeenCalled()
    })

    test('with the decoder already there, the plugin is not called', async() => {
        (globalThis as any).MeshoptDecoder = MeshoptDecoder
        const plugin = {initialize: vi.fn(async() => undefined)}
        const gltf = await load(fakeViewer(plugin))
        expect(plugin.initialize).not.toHaveBeenCalled()
        expect(quadPositions(gltf)).toEqual(Array.from(positions))
    })

    test('a decoder that cannot be loaded fails the load, with the message', async() => {
        const plugin = {initialize: () => Promise.reject(new Error('could not load the decoder'))}
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        await expect(load(fakeViewer(plugin))).rejects.toThrow(/setMeshoptDecoder/)
        expect(error.mock.calls.map(c => String(c[0]))).toEqual(expect.arrayContaining([
            expect.stringContaining('could not load the decoder'),
            expect.stringContaining('Add GLTFMeshOptDecodePlugin'),
        ]))
    })
})

describe('GLTFMeshOptDecodePlugin.initialize', {timeout}, () => {
    /** a page: `window` with events, and a head that keeps the module script the plugin appends */
    function page() {
        const win = new EventTarget() as any
        vi.stubGlobal('window', win)
        const scripts: any[] = []
        const createElement = () => Object.assign(new EventTarget(), {type: '', innerHTML: '', remove: vi.fn()})
        vi.spyOn(document, 'createElement').mockImplementation(createElement as any)
        const head = {appendChild: (s: any) => scripts.push(s)} as any
        // what the inline module script does once the decoder module has run
        const run = (s: any) => {
            win.MeshoptDecoder = MeshoptDecoder
            win.dispatchEvent(new Event(/new CustomEvent\('([^']+)'\)/.exec(s.innerHTML)![1]))
        }
        return {win, head, scripts, run}
    }

    test('resolves when the decoder module has run', async() => {
        const {win, head, scripts, run} = page()
        const plugin = new tp.GLTFMeshOptDecodePlugin(false, head)
        const a = plugin.initialize(), b = plugin.initialize()
        expect(scripts.length).toBe(1) // one script for both
        run(scripts[0])
        await Promise.all([a, b])
        expect(plugin.initialized).toBe(true)
        expect(win.MeshoptDecoder).toBe(MeshoptDecoder)
    })

    test('rejects when the script fails, and the next call tries again', async() => {
        const {head, scripts, run} = page()
        const plugin = new tp.GLTFMeshOptDecodePlugin(false, head)
        const a = plugin.initialize()
        scripts[0].dispatchEvent(new Event('error')) // the decoder module could not be fetched
        await expect(a).rejects.toThrow(/could not load the meshopt decoder/)
        expect(scripts[0].remove).toHaveBeenCalled()

        const b = plugin.initialize()
        expect(scripts.length).toBe(2)
        run(scripts[1])
        await b
        expect(plugin.initialized).toBe(true)
    })

    test('rejects when the page\'s Content-Security-Policy blocks the script', async() => {
        const {head, scripts} = page()
        const plugin = new tp.GLTFMeshOptDecodePlugin(false, head)
        const a = plugin.initialize()
        scripts[0].dispatchEvent(Object.assign(new Event('securitypolicyviolation'), {disposition: 'enforce'}))
        await expect(a).rejects.toThrow(/could not load the meshopt decoder/)
    })

    test('rejects when the WebAssembly of the decoder cannot start, and the next call tries again', async() => {
        const {win, head, scripts, run} = page()
        const plugin = new tp.GLTFMeshOptDecodePlugin(false, head)
        const a = plugin.initialize()
        // the module script itself, with a decoder whose `ready` rejects (a Content-Security-Policy without wasm-unsafe-eval)
        const body = scripts[0].innerHTML.replace(/^\s*import .*$/m, '')
        new Function('window', 'CustomEvent', 'MeshoptDecoder', body)(win, CustomEvent, {ready: Promise.reject(new Error('wasm blocked'))})
        await expect(a).rejects.toThrow(/could not load the meshopt decoder/)
        expect(plugin.initialized).toBe(false)

        const b = plugin.initialize()
        run(scripts[1])
        await b
        expect(plugin.initialized).toBe(true)
    })

    test('rejects in a browser without WebAssembly', async() => {
        const {win, head, scripts} = page()
        const plugin = new tp.GLTFMeshOptDecodePlugin(false, head)
        const a = plugin.initialize()
        // the module script itself, with what meshopt_decoder.module.js exports then: no `ready`
        const body = scripts[0].innerHTML.replace(/^\s*import .*$/m, '')
        new Function('window', 'CustomEvent', 'MeshoptDecoder', body)(win, CustomEvent, {supported: false})
        await expect(a).rejects.toThrow(/could not load the meshopt decoder/)
        expect(plugin.initialized).toBe(false)
    })

    test('a report-only Content-Security-Policy runs the script: it waits for the decoder', async() => {
        const {head, scripts, run} = page()
        const plugin = new tp.GLTFMeshOptDecodePlugin(false, head)
        const a = plugin.initialize()
        scripts[0].dispatchEvent(Object.assign(new Event('securitypolicyviolation'), {disposition: 'report'}))
        expect(scripts[0].remove).not.toHaveBeenCalled()
        run(scripts[0])
        await a
        expect(plugin.initialized).toBe(true)
    })
})
