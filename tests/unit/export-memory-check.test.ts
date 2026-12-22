/**
 * The check before a large export: estimateExportMemory (unique geometry buffers and textures, times the export's
 * copies), isIOSBrowser, and AssetExporter asking confirmLargeExport over memoryBudget (iPhone and iPad reload the page
 * when they run out of memory, with no error to catch).
 */
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest'

let T: typeof import('threepipe')
beforeAll(async() => {
    T = await import('threepipe')
})
afterEach(() => vi.unstubAllGlobals())

/** a model root with two meshes sharing one geometry (1400 bytes) and one 4x4 RGBA texture (64 bytes) */
function model() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(300), 3)) // 1200 bytes
    geometry.setIndex(new T.BufferAttribute(new Uint16Array(100), 1)) // 200 bytes
    const map = new T.DataTexture(new Uint8Array(4 * 4 * 4), 4, 4) // 64 bytes
    const root: any = new T.Object3D()
    root.assetType = 'model'
    root.add(new T.Mesh(geometry, new T.MeshStandardMaterial({map})), new T.Mesh(geometry, new T.MeshStandardMaterial({map})))
    return root
}

describe('estimateExportMemory', () => {
    it('counts shared buffers and textures once, times the copies of the export', () => {
        expect(T.estimateExportMemory(model())).toBe(1464 * 3)
        expect(T.estimateExportMemory(model(), {compress: true})).toBe(1464 * 5)
        expect(T.estimateExportMemory(model(), {compress: true, encrypt: true})).toBe(1464 * 6)
    })
})

describe('isIOSBrowser', () => {
    const nav = (userAgent: string, platform: string, maxTouchPoints: number) => vi.stubGlobal('navigator', {userAgent, platform, maxTouchPoints})
    it('is true on an iPhone and an iPad, also an iPad that reports itself as a Mac', () => {
        nav('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15', 'iPhone', 5)
        expect(T.isIOSBrowser()).toBe(true)
        nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 'MacIntel', 5)
        expect(T.isIOSBrowser()).toBe(true)
    })
    it('is false on a Mac and elsewhere', () => {
        nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 'MacIntel', 0)
        expect(T.isIOSBrowser()).toBe(false)
        nav('Mozilla/5.0 (Linux; Android 15) Chrome/131.0', 'Linux armv8l', 5)
        expect(T.isIOSBrowser()).toBe(false)
    })
})

describe('AssetExporter memory check', () => {
    function exporter(answer: boolean) {
        const e = new T.AssetExporter()
        e.addExporter({ext: ['glb'], extensions: [], ctor: () => ({parseAsync: async() => new Blob(['glb'])}) as any})
        e.confirmLargeExport = vi.fn(async() => answer)
        return e
    }

    it('has no limit outside iOS', () => {
        expect(new T.AssetExporter().memoryBudget).toBe(Infinity)
    })

    it('asks over memoryBudget, and does not export when the answer is no', async() => {
        const e = exporter(false)
        e.memoryBudget = 1000
        expect(await e.exportObject(model(), {exportExt: 'glb'})).toBeUndefined()
        expect(e.confirmLargeExport).toHaveBeenCalledTimes(1)
        expect(vi.mocked(e.confirmLargeExport!).mock.calls[0][0]).toMatch(/^Large export: .*about 0\.0 GB.*Export anyway\?$/)
    })

    it('exports when the answer is yes', async() => {
        const e = exporter(true)
        e.memoryBudget = 1000
        expect((await e.exportObject(model(), {exportExt: 'glb'}))?.size).toBe(3)
    })

    it('does not ask under memoryBudget, or with memoryCheck false', async() => {
        const e = exporter(false)
        e.memoryBudget = 1_000_000
        expect(await e.exportObject(model(), {exportExt: 'glb'})).toBeDefined()
        e.memoryBudget = 1000
        expect(await e.exportObject(model(), {exportExt: 'glb', memoryCheck: false})).toBeDefined()
        expect(e.confirmLargeExport).not.toHaveBeenCalled()
    })
})
