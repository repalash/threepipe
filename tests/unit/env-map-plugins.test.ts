/**
 * Unit tests for @threepipe/plugin-env-map (Node): the compact copy of an EXR, its loader, and the shader of GGXEnvMapPlugin.
 */
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest'
import {DataTexture, DataUtils, Loader, ShaderChunk, ShaderLib} from 'three'

// Deferred import — threepipe core has circular static-init dependencies that only resolve once the graph is fully loaded.
let tp: typeof import('threepipe')
let em: typeof import('../../plugins/env-map/src/index')
let shaders: typeof import('../../plugins/env-map/src/shaders')
beforeAll(async() => {
    tp = await import('threepipe')
    em = await import('../../plugins/env-map/src/index')
    shaders = await import('../../plugins/env-map/src/shaders')
})
afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

const bytes = (s: string) => [...new TextEncoder().encode(s)]
const uint32 = (n: number) => [n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24]
const attribute = (name: string, type: string, value: number[]) => [...bytes(name), 0, ...bytes(type), 0, ...uint32(value.length), ...value]
const header = {v: 1, w: 2, h: 2, mime: 'image/avif', base: 3, gain: 2, lo: -4, hi: 12}
function compactCopy(h: object = header) {
    const json = bytes(JSON.stringify(h))
    return [...bytes('IJHD'), ...uint32(json.length), ...json, 1, 2, 3, 4, 5]
}
const exr = (...attributes: number[][]) => new Uint8Array([...uint32(20000630), ...uint32(2), ...attributes.flat(), 0, 9, 9, 9]).buffer

describe('compact env map', () => {
    it('takes the byte count from the ijhdr parameter of an http or relative URL', () => {
        expect(em.compactEnvMapHint('https://a.b/map_2k.exr?ijhdr=69555')).toBe(69555)
        expect(em.compactEnvMapHint('/map.exr?v=2&ijhdr=12#x')).toBe(12)
        for (const url of ['https://a.b/map.exr', 'https://a.b/map.exr?ijhdr=', 'https://a.b/map.exr?ijhdr=1e9', 'https://a.b/map.exr?noijhdr=5', 'blob:https://a.b/c?ijhdr=5'])
            expect(em.compactEnvMapHint(url), url).toBe(0)
    })

    it('finds the copy in the EXR header, and only a whole one', () => {
        const before = attribute('channels', 'chlist', [1, 0, 3])
        const file = exr(before, attribute('compact', 'ijhdr', compactCopy()))
        expect([...new Uint8Array(em.findCompactEnvMap(file)!)]).toEqual(compactCopy())
        expect(em.findCompactEnvMap(exr(before))).toBeNull()
        expect(em.findCompactEnvMap(file.slice(0, file.byteLength - 8))).toBeNull()
        expect(em.findCompactEnvMap(new Uint8Array(100).buffer)).toBeNull()
        expect(em.findCompactEnvMap(new ArrayBuffer(3))).toBeNull()
    })

    it('reads the two images, and refuses a damaged copy', async() => {
        const buffer = new Uint8Array(compactCopy()).buffer
        const read = em.readCompactEnvMap(buffer)
        expect(read.header).toEqual(header)
        expect([...new Uint8Array(await read.base.arrayBuffer())]).toEqual([1, 2, 3])
        expect([...new Uint8Array(await read.gain.arrayBuffer())]).toEqual([4, 5])
        expect(() => em.readCompactEnvMap(buffer.slice(0, -1))).toThrow('images cut short')
        expect(() => em.readCompactEnvMap(buffer.slice(0, 20))).toThrow('header cut short')
        expect(() => em.readCompactEnvMap(new Uint8Array(compactCopy({...header, v: 2})).buffer)).toThrow('version 2')
        expect(() => em.readCompactEnvMap(new ArrayBuffer(20))).toThrow('not one')
    })

    it('gives base * 2^gain with the bottom row first, cut to the largest half', () => {
        const px = (v: number) => [v, v, v, 255]
        const base = [...px(255), ...px(0), ...px(128), ...px(255)]
        const gain = [...px(0), ...px(255), ...px(64), ...px(255)]
        const floats = em.combineCompactEnvMap(header, base, gain, false)
        const linear = ((128 / 255 + 0.055) / 1.055) ** 2.4
        expect(floats[0]).toBeCloseTo(linear * 2 ** (-4 + 64 / 255 * 16), 5)
        expect([floats[3], floats[4], floats[8], floats[12]]).toEqual([1, 4096, 2 ** -4, 0])
        const halves = em.combineCompactEnvMap({...header, hi: 20}, base, gain, true)
        expect(DataUtils.fromHalfFloat(halves[4])).toBe(65504)
        expect(DataUtils.fromHalfFloat(halves[8])).toBe(2 ** -4)
    })
})

describe('CompactEnvMapLoadPlugin', () => {
    const whole = new DataTexture()
    class EXR extends Loader {
        async loadAsync() { return whole as any }
    }
    function setup() {
        const importer = new tp.AssetImporter()
        const exrImporter = new tp.Importer(EXR as any, ['exr'], ['image/x-exr'], false)
        importer.addImporter(exrImporter)
        vi.spyOn(tp.AViewerPluginSync.prototype, 'onAdded').mockImplementation(() => {})
        vi.spyOn(tp.AViewerPluginSync.prototype, 'onRemove').mockImplementation(() => {})
        const viewer = {assetManager: {importer}, renderManager: {renderer: {capabilities: {isWebGL2: true}, extensions: {get: () => true, has: () => true}}}} as any
        const plugin = new em.CompactEnvMapLoadPlugin()
        plugin.onAdded(viewer)
        return {importer, exrImporter, viewer, plugin}
    }

    it('loads an EXR without the hint, and one whose copy fails, with the EXR loader of the viewer', async() => {
        const {importer, plugin} = setup()
        const fetched = vi.fn(async(_url: string, _init: any) => new Response(exr(), {status: 206}))
        vi.stubGlobal('fetch', fetched)
        const fallback = plugin.onFallback = vi.fn()
        expect(await importer.registerFile('https://a.b/c.exr')!.loadAsync('https://a.b/c.exr')).toBe(whole)
        expect(fetched).not.toHaveBeenCalled()

        const url = 'https://a.b/c.exr?ijhdr=500'
        expect(await importer.registerFile(url, undefined, 'exr')!.loadAsync(url)).toBe(whole)
        expect(fetched.mock.calls[0][1].headers.Range).toBe('bytes=0-499')
        expect(String(fallback.mock.calls[0][1])).toContain('no compact copy')
    })

    it('puts the EXR importer back when it is removed', () => {
        const {importer, exrImporter, viewer, plugin} = setup()
        expect(importer.importers).not.toContain(exrImporter)
        plugin.onRemove(viewer)
        expect(importer.importers.filter((i: any) => i.ext.includes?.('exr'))).toEqual([exrImporter])
    })
})

describe('GGXEnvMapPlugin shader', () => {
    it('replaces the lookup of three.js in the physical shader', () => {
        const error = vi.spyOn(console, 'error')
        const shader = shaders.patchEnvMapShader(ShaderLib.physical.fragmentShader)
        expect(error).not.toHaveBeenCalled() // shaderReplaceString logs a string that is not found
        expect(shader).toContain('uniform samplerCube ggxEnvMap')
        expect(shader).not.toContain('#include <cube_uv_reflection_fragment>')
        expect(shader).toContain('pow4( roughness )')
        // the calls are the ones the macro takes over: if three.js renames the function, the plugin does nothing
        expect(ShaderChunk.envmap_physical_pars_fragment.match(/textureCubeUV\( envMap,/g)).toHaveLength(2)
    })

    it('maps roughness to the level that is filtered for it', () => {
        for (const lod of [0, 1, 2.5, 6]) {
            const r = shaders.lodToRoughness(lod, 6)
            expect(6 * r * (2 - r)).toBeCloseTo(lod, 6)
        }
    })

    it('gives a face size of a quarter of the map, a power of two, at least 256', () => {
        const size = (width: number) => em.GGXEnvMapGenerator.Size({image: {width}} as any)
        expect([512, 1024, 2048, 3000, 4096].map(size)).toEqual([256, 256, 512, 512, 1024])
        expect(em.GGXEnvMapGenerator.MaxLod(512)).toBe(6)
    })
})
