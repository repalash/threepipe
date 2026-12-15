/**
 * `@threepipe/plugin-gaussian-splatting` (Spark 2.4): the PLY header check of the loader, the SparkRenderer the plugin
 * adds (flags, place in the scene, settings, enabled), the bounds of a splat object, the single-flight update, the export
 * warning, and the removal. No WebGL: Spark's classes are made with a fake renderer, the viewer is faked.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'

// a cold import of threepipe and Spark can take longer than the default 10 s hook timeout
const timeout = 60_000

let tp: typeof import('threepipe')
let spark: typeof import('@sparkjsdev/spark')
let gs: typeof import('../../plugins/gaussian-splatting/src')

beforeAll(async() => {
    tp = await import('threepipe')
    spark = await import('@sparkjsdev/spark')
    gs = await import('../../plugins/gaussian-splatting/src')
}, timeout)

// ---- PLY files

const enc = new TextEncoder()
const ply = (header: string, body = new Uint8Array(16)) => {
    const h = enc.encode(header)
    const b = new Uint8Array(h.length + body.length)
    b.set(h)
    b.set(body, h.length)
    return b
}
const props = (names: string[]) => names.map(n => 'property float ' + n).join('\n')
const splatPly = ply(`ply\nformat binary_little_endian 1.0\nelement vertex 2\n${props(['x', 'y', 'z', 'nx', 'ny', 'nz', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'f_rest_0', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'])}\nend_header\n`)
// SuperSplat compressed PLY
const compressedPly = ply(`ply\nformat binary_little_endian 1.0\nelement chunk 1\n${props(['min_x', 'min_y', 'min_z', 'max_x', 'max_y', 'max_z'])}\nelement vertex 256\nproperty uint packed_position\nproperty uint packed_rotation\nproperty uint packed_scale\nproperty uint packed_color\nend_header\n`)
const meshPly = ply('ply\r\nformat ascii 1.0\r\nelement vertex 3\r\nproperty float x\r\nproperty float y\r\nproperty float z\r\nelement face 1\r\nproperty list uchar int vertex_indices\r\nend_header\r\n0 0 0\r\n1 0 0\r\n0 1 0\r\n3 0 1 2\r\n', new Uint8Array(0))
const pointsPly = ply('ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n0 0 0 255 0 0\n', new Uint8Array(0))
// a PLY with opacity and scales but no rotation is not a 3DGS file
const partialPly = ply(`ply\nformat binary_little_endian 1.0\nelement vertex 1\n${props(['x', 'y', 'z', 'opacity', 'scale_0'])}\nend_header\n`)

describe('PLY header: splat or mesh', {timeout}, () => {
    test('reads the elements and property names', () => {
        const h = gs.readPlyHeader(compressedPly)!
        expect(h.format).toBe('binary_little_endian')
        expect(h.elements.map(e => [e.name, e.count])).toEqual([['chunk', 1], ['vertex', 256]])
        expect(h.elements[1].properties).toEqual(['packed_position', 'packed_rotation', 'packed_scale', 'packed_color'])
        // list property: the name is the last word; CRLF line ends
        expect(gs.readPlyHeader(meshPly)!.elements[1].properties).toEqual(['vertex_indices'])
    })
    test('3DGS and compressed PLY files are splats, meshes and point clouds are not', () => {
        expect(gs.isGaussianSplatPly(splatPly)).toBe(true)
        expect(gs.isGaussianSplatPly(splatPly.buffer)).toBe(true)
        expect(gs.isGaussianSplatPly(compressedPly)).toBe(true)
        expect(gs.isGaussianSplatPly(meshPly)).toBe(false)
        expect(gs.isGaussianSplatPly(pointsPly)).toBe(false)
        expect(gs.isGaussianSplatPly(partialPly)).toBe(false)
    })
    test('not a PLY file, or a header without its end', () => {
        expect(gs.readPlyHeader(enc.encode('glTF....'))).toBeUndefined()
        expect(gs.readPlyHeader(enc.encode('ply\nformat ascii 1.0\nelement vertex 1\n'))).toBeUndefined()
        expect(gs.isGaussianSplatPly(enc.encode('solid cube\n'))).toBe(false)
        expect(gs.isGaussianSplatPly(undefined)).toBe(false)
    })
    test('the loader makes a mesh of a PLY mesh, as PLYLoadPlugin', async() => {
        const loader = new gs.GaussianSplatLoader()
        const mesh = await loader.parseAsync(meshPly.buffer as ArrayBuffer, 'https://example.com/models/tri.ply') as any
        expect(mesh.isMesh).toBe(true)
        expect(mesh.name).toBe('tri.ply')
        expect(mesh.geometry.attributes.position.count).toBe(3)
        expect(mesh.geometry.attributes.normal).toBeDefined()
        expect(mesh.material.isMeshPhysicalMaterial).toBe(true)
        expect(mesh.material.vertexColors).toBe(false)
        const points = await loader.parseAsync(pointsPly.buffer as ArrayBuffer, 'blob:https://example.com/1234') as any
        expect(points.name).toBe('') // no file name in a blob URL: the importer names it
        expect(points.material.vertexColors).toBe(true)
    })
    test('a file that is not a splat file is an error', async() => {
        const loader = new gs.GaussianSplatLoader()
        await expect(loader.parseAsync(enc.encode('hello world, not splats').buffer as ArrayBuffer, 'file.bin')).rejects.toThrow(/unknown splat file type/)
    })
    test('file types and the default orientation of each', () => {
        const L = gs.GaussianSplatLoader
        expect(L.FileTypes).toEqual({ply: 'ply', spz: 'spz', splat: 'splat', ksplat: 'ksplat', sog: 'pcsogszip', rad: 'rad'})
        for (const t of Object.values(L.FileTypes)) expect(L.FlipYDefaults[t]).toBe(true)
        expect(new Set(gs.GaussianSplattingPlugin.FILE_EXTENSIONS)).toEqual(new Set(Object.keys(L.FileTypes)))
    })
})

// ---- splat objects

/** A SplatMesh with splats pushed in code (no file, no worker) */
function splatMesh(centers: number[][]) {
    const m = new spark.SplatMesh()
    for (const c of centers) m.pushSplat(new tp.Vector3(...c), new tp.Vector3(0.01, 0.01, 0.01), new tp.Quaternion(), 1, new tp.Color(1, 1, 1))
    m.numSplats = m.packedSplats!.numSplats
    return m
}

describe('splat object: picking, bounds, saving', {timeout}, () => {
    test('setupSplatObject upgrades the SplatMesh and sets the flags', () => {
        const o = gs.setupSplatObject(splatMesh([[0, 0, 0]]))
        expect(o.isGaussianSplatObject).toBe(true)
        expect(o.assetType).toBe('model')
        expect(o.userData.userSelectable).toBe(true)
        expect(o.userData.rootPathRefresh).toBe(true)
        expect(o._rootPathRefreshed).toBe(true)
        expect(o._sChildren).toEqual([])
        expect(o._loadingPromise).toBeInstanceOf(Promise)
        expect(gs.isSplatMesh(o)).toBe(true)
        expect(gs.isSplatMesh(new tp.Mesh())).toBe(false)
        // a second call changes nothing
        expect(gs.setupSplatObject(o)).toBe(o)
    })
    test('Box3B uses the box of the splat centers, cached until the splats change', () => {
        const o = gs.setupSplatObject(splatMesh([[-1, 0, 0], [1, 2, 3]]))
        // a SplatMesh made in code: no `splats` (set by Spark after loading a file), the centers of its packedSplats
        expect(o.splats).toBeUndefined()
        const spy = vi.spyOn(o.packedSplats!, 'forEachSplat')
        const b = new tp.Box3B().expandByObject(o, true, true)
        expect(b.min.toArray()).toEqual([-1, 0, 0])
        expect(b.max.toArray()).toEqual([1, 2, 3])
        // precise queries call computeBoundingBox every time: the box is computed once
        new tp.Box3B().expandByObject(o, true, true)
        new tp.Box3B().expandByObject(o, true, true)
        expect(spy).toHaveBeenCalledTimes(1)
        // more splats: computed again
        o.pushSplat(new tp.Vector3(5, 0, 0), new tp.Vector3(0.01, 0.01, 0.01), new tp.Quaternion(), 1, new tp.Color())
        o.numSplats = o.packedSplats!.numSplats
        const b2 = new tp.Box3B().expandByObject(o, true, true)
        expect(spy).toHaveBeenCalledTimes(2)
        expect(b2.max.x).toBe(5)
        // with the object transform (the default orientation turns it upside down)
        o.quaternion.set(1, 0, 0, 0)
        o.updateMatrixWorld(true)
        const b3 = new tp.Box3B().expandByObject(o, true, true)
        expect(b3.min.y).toBeCloseTo(-2)
        expect(b3.max.z).toBeCloseTo(0)
        expect(spy).toHaveBeenCalledTimes(2)
    })
    test('a loaded SplatMesh (with `splats`): the box of SplatMesh.getBoundingBox', () => {
        const m = splatMesh([[-1, -2, -3], [4, 5, 6]])
        m.splats = m.packedSplats // as after a file is loaded (SplatMesh.asyncInitialize)
        const o = gs.setupSplatObject(m)
        const spy = vi.spyOn(o, 'getBoundingBox')
        const b = new tp.Box3B().expandByObject(o, true, true)
        new tp.Box3B().expandByObject(o, true, true)
        expect(spy).toHaveBeenCalledTimes(1)
        expect(spy).toHaveBeenCalledWith(true) // centers only
        expect([b.min.toArray(), b.max.toArray()]).toEqual([[-1, -2, -3], [4, 5, 6]])
    })
    test('autoCenter and autoScale use the splat bounds', () => {
        const o = gs.setupSplatObject(splatMesh([[10, 10, 10], [12, 14, 14]]))
        o.autoCenter!(false)
        expect(o.position.toArray()).toEqual([-11, -12, -12])
        o.autoScale!(3, true, false)
        // radius of the box: half its diagonal, (2, 4, 4) / 2 = 3
        expect(o.scale.x).toBeCloseTo(1)
        const b = new tp.Box3B().expandByObject(o, true, true)
        expect(b.getCenter(new tp.Vector3()).length()).toBeCloseTo(0)
    })
    test('a SplatMesh made from a PackedSplats (like textSplats): the box before Spark renders it', async() => {
        const packed = new spark.PackedSplats()
        packed.pushSplat(new tp.Vector3(-2, 0, 0), new tp.Vector3(0.01, 0.01, 0.01), new tp.Quaternion(), 1, new tp.Color())
        packed.pushSplat(new tp.Vector3(2, 1, 0), new tp.Vector3(0.01, 0.01, 0.01), new tp.Quaternion(), 1, new tp.Color())
        const o = gs.setupSplatObject(new spark.SplatMesh({packedSplats: packed}))
        await o._loadingPromise
        // Spark sets SplatMesh.numSplats only when it renders the mesh: the box uses the count of the splats
        expect(o.numSplats).toBe(0)
        const b = new tp.Box3B().expandByObject(o, true, true)
        expect([b.min.toArray(), b.max.toArray()]).toEqual([[-2, 0, 0], [2, 1, 0]])
    })
    test('paged splats (.rad): the box of the first splats drawn, kept; not written to glTF', () => {
        const o = gs.setupSplatObject(splatMesh([]))
        // a stand-in for Spark's PagedSplats, which needs Spark's renderer to page splats in
        let centers: number[][] = []
        const paged: any = {
            get numSplats() {
                return centers.length
            },
            getNumSplats: () => centers.length,
            forEachSplat: vi.fn((cb: any) => centers.forEach((c, i) => cb(i, new tp.Vector3(...c)))),
        }
        o.paged = paged
        o.splats = paged
        expect(new tp.Box3B().expandByObject(o, true, true).isEmpty()).toBe(true) // nothing drawn yet: not cached
        centers = [[0, 0, 0], [1, 2, 3]]
        const b = new tp.Box3B().expandByObject(o, true, true)
        expect([b.min.toArray(), b.max.toArray()]).toEqual([[0, 0, 0], [1, 2, 3]])
        // other splats drawn for another view: the box is kept
        centers = [[0, 0, 0], [0.5, 0.5, 0.5], [0.2, 0.2, 0.2]]
        expect(new tp.Box3B().expandByObject(o, true, true).max.toArray()).toEqual([1, 2, 3])
        expect(paged.forEachSplat).toHaveBeenCalledTimes(1)
        // only the pages of the view are loaded: written as the URL, or not at all
        expect(gs.canReadSplats(o)).toBe(false)
        expect(gs.readSplatData(o)).toBeUndefined()
        expect(gs.splatGltfExportMode(o, 'always')).toBe('none')
        o.userData.rootPath = 'https://example.com/scene.rad'
        expect(gs.splatGltfExportMode(o, 'always')).toBe('url')
    })
    test('an object without splats has an empty box, not cached', () => {
        const o = gs.setupSplatObject(splatMesh([]))
        const b = new tp.Box3B().expandByObject(o, true, true)
        expect(b.isEmpty()).toBe(true)
        o.pushSplat(new tp.Vector3(1, 1, 1), new tp.Vector3(0.01, 0.01, 0.01), new tp.Quaternion(), 1, new tp.Color())
        o.numSplats = 1
        expect(new tp.Box3B().expandByObject(o, true, true).max.toArray()).toEqual([1, 1, 1])
    })
})

// ---- the plugin

/** The parts of a viewer that the plugin uses */
function fakeViewer() {
    const fakeRenderer = {getContext: () => ({getExtension: () => null})}
    const scene: any = new tp.Object3D()
    scene.addObject = vi.fn((o: any, opts: any) => {
        scene.add(o)
        scene.lastAddOptions = opts
        return o
    })
    const importers: any[] = []
    const exporterListeners: any[] = []
    const gltfExtensions: any[] = []
    const viewer: any = {
        scene,
        renderManager: {webglRenderer: fakeRenderer},
        assetManager: {
            importer: {
                importers,
                addImporter: (i: any) => importers.push(i),
                removeImporter: (i: any) => importers.splice(importers.indexOf(i), 1),
            },
            exporter: {
                listeners: exporterListeners,
                addEventListener: (_: string, l: any) => exporterListeners.push(l),
                removeEventListener: (_: string, l: any) => exporterListeners.splice(exporterListeners.indexOf(l), 1),
            },
            gltfExtensions,
            registerGltfExtension: (e: any) => gltfExtensions.push(e),
            unregisterGltfExtension: (name: string) => gltfExtensions.splice(gltfExtensions.findIndex(e => e.name === name), 1),
        },
        plugins: {} as Record<string, any>,
        getPlugin: (t: string) => viewer.plugins[t],
        console: {warn: vi.fn(), error: vi.fn(), log: vi.fn()},
        setDirty: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }
    scene.mainCamera = new tp.PerspectiveCamera()
    return viewer
}

describe('GaussianSplattingPlugin', {timeout}, () => {
    test('adds one SparkRenderer to the root of the scene, not pickable, not in the bounds, the GBuffer or the managers', () => {
        const v = fakeViewer()
        const p = new gs.GaussianSplattingPlugin()
        p.onAdded(v)
        const s = p.spark!
        expect(s).toBeInstanceOf(spark.SparkRenderer)
        expect(v.scene.addObject).toHaveBeenCalledTimes(1)
        expect(v.scene.lastAddOptions).toEqual({addToRoot: true})
        expect(s.parent).toBe(v.scene)
        expect(s.userData.userSelectable).toBe(false)
        expect(s.userData.bboxVisible).toBe(false)
        expect(s.userData.autoRegisterInManager).toBe(false)
        expect(s.material.userData).toMatchObject({renderToGBuffer: false, renderToDepth: false, renderToFlags: true, autoRegisterInManager: false})
        expect(s.material.userData.pluginsDisabled).toBeFalsy()
        expect(s.castShadow).toBe(false)
        // Spark updates in onBeforeRender when something changed, and asks for a render when a sort ends
        expect(s.autoUpdate).toBe(true)
        s.onDirty!()
        expect(v.setDirty).toHaveBeenCalledWith(p)
        expect(v.assetManager.importer.importers).toHaveLength(1)
        expect(v.assetManager.importer.importers[0].root).toBe(true)
        expect(v.assetManager.exporter.listeners).toHaveLength(1)
        // the importer is the first for its extensions: no warning without PLYLoadPlugin
        expect(v.console.warn).not.toHaveBeenCalled()
        p.onRemove(v)
    })
    test('tone mapping: splats write their GBuffer flags with the splat GBuffer material, not tone mapped by default', () => {
        expect(new gs.GaussianSplattingPlugin().dependencies).toContain(tp.GBufferPlugin)
        const v = fakeViewer()
        const p = new gs.GaussianSplattingPlugin()
        p.onAdded(v)
        const s = p.spark! as any
        const m = s.customGBufferMaterial
        expect(m).toBeInstanceOf(gs.SplatGBufferMaterial)
        expect(m).toBeInstanceOf(tp.GBufferMaterial)
        expect(m.spark).toBe(s)
        // Spark's own material: while the GBuffer pass draws the renderer with this one, `material` returns it
        expect(m.sparkMaterial).toBe(s.material)
        expect(m.alphaThreshold).toBe(0.5)
        // no depth and no normal, only the flags; SSAO leaves the splats out
        expect(s.material.userData).toMatchObject({renderToGBuffer: false, renderToDepth: false, renderToFlags: true, ssaoCastDisabled: true})
        // the tone mapping bit that TonemapPlugin writes for the splats
        expect(p.toneMapped).toBe(false)
        expect(tp.TonemapPlugin.MaterialTonemapEnabled(s.material)).toBe(false)
        p.toneMapped = true
        expect(tp.TonemapPlugin.MaterialTonemapEnabled(s.material)).toBe(true)
        expect(s.material.userData.renderToFlags).toBe(true)
        p.toneMapped = false
        expect(tp.TonemapPlugin.MaterialTonemapEnabled(s.material)).toBe(false)
        expect(p.toJSON().toneMapped).toBe(false)

        // the uniforms of Spark's material are shared (the same objects), Spark's vertex stage is used
        const shader: any = {uniforms: {...m.uniforms}, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, defines: {...m.defines}}
        m.onBeforeCompile(shader, {} as any)
        for (const k of ['minAlpha', 'falloff', 'maxStdDev', 'renderSize', 'ordering', 'extSplats', 'renderToViewQuat'])
            expect(shader.uniforms[k]).toBe(s.material.uniforms[k])
        expect(shader.uniforms.splatAlphaThreshold).toBe(m.uniforms.splatAlphaThreshold)
        expect(shader.vertexShader).toContain('vViewPosition = -viewCenter;')
        expect(shader.vertexShader).toContain(s.material.vertexShader.split('void main() {')[1].slice(0, 200))
        expect(shader.fragmentShader).toContain('if (splatAlpha < max(minAlpha, splatAlphaThreshold)) discard;')
        expect(shader.fragmentShader).toContain('gFlags')
        expect(shader.fragmentShader).not.toContain('#glMarker')
        expect(shader.vertexShader).not.toContain('#glMarker')
        // its own program, not the one of the other GBuffer materials
        expect(m.customProgramCacheKey()).not.toBe(new tp.GBufferMaterial().customProgramCacheKey())

        const dispose = vi.spyOn(m, 'dispose')
        p.onRemove(v)
        expect(dispose).toHaveBeenCalledTimes(1)
        expect(s.customGBufferMaterial).toBeUndefined()
    })
    test('the splat GBuffer shaders need these lines of Spark (its version is pinned): a new Spark fails here', () => {
        const vertex = gs.splatVertexShader(new spark.SparkRenderer({renderer: fakeViewer().renderManager.webglRenderer} as any).material.vertexShader)
        expect(vertex).toContain('out vec3 vViewPosition;')
        expect(() => gs.splatVertexShader('void main() {\n}')).toThrow(/viewCenter not found/)
        const fragment = gs.splatFragmentShader(new tp.GBufferMaterial().fragmentShader)
        expect(fragment).toContain('flat in float adjustedStdDev;')
    })
    test('warns when PLYLoadPlugin is already added', () => {
        const v = fakeViewer()
        v.plugins.PLYLoadPlugin = {}
        const p = new gs.GaussianSplattingPlugin()
        p.onAdded(v)
        expect(v.console.warn).toHaveBeenCalledTimes(1)
        expect(v.console.warn.mock.calls[0][0]).toMatch(/PLYLoadPlugin/)
        p.onRemove(v)
    })
    test('settings: Spark defaults, copied to the SparkRenderer, saved and loaded', () => {
        const v = fakeViewer()
        const p = new gs.GaussianSplattingPlugin()
        const fresh = new spark.SparkRenderer({renderer: v.renderManager.webglRenderer as any})
        const keys = ['maxStdDev', 'minAlpha', 'sortRadial', 'falloff', 'blurAmount', 'preBlurAmount', 'focalAdjustment', 'enableLod', 'lodSplatScale'] as const
        for (const k of keys) expect(p[k]).toBe(fresh[k])
        fresh.dispose()

        p.onAdded(v)
        const update = vi.spyOn(p.spark!, 'update').mockResolvedValue(undefined)
        v.setDirty.mockClear()
        p.maxStdDev = 2
        p.falloff = 0.5
        expect(p.spark!.maxStdDev).toBe(2)
        expect(p.spark!.falloff).toBe(0.5)
        expect(v.setDirty).toHaveBeenCalledTimes(2)
        expect(update).not.toHaveBeenCalled()
        // these change the generated splats or their order: generate and sort again
        p.sortRadial = false
        expect(p.spark!.sortRadial).toBe(false)
        expect(update).toHaveBeenCalledTimes(1)
        expect(update).toHaveBeenCalledWith({scene: v.scene, camera: v.scene.mainCamera})

        const json = p.toJSON()
        expect(json.type).toBe('GaussianSplattingPlugin')
        expect(json.maxStdDev).toBe(2)
        expect(json.sortRadial).toBe(false)
        const p2 = new gs.GaussianSplattingPlugin()
        expect(p2.fromJSON(json)).toBe(p2)
        expect([p2.maxStdDev, p2.falloff, p2.sortRadial]).toEqual([2, 0.5, false])
        // configs of the previous plugin of the package
        const p3 = new gs.GaussianSplattingPlugin()
        expect(p3.fromJSON({...json, type: 'ThreeGaussianSplatPlugin'})).toBe(p3)
        expect(p3.maxStdDev).toBe(2)
        expect(new gs.GaussianSplattingPlugin().fromJSON({...json, type: 'OtherPlugin'})).toBe(null)
        expect(gs.GaussianSplattingPlugin.OldPluginType).toBe('ThreeGaussianSplatPlugin')
        p.onRemove(v)
    })
    test('enabled false hides the SparkRenderer, true shows it again', () => {
        const v = fakeViewer()
        const p = new gs.GaussianSplattingPlugin(false)
        p.onAdded(v)
        expect(p.spark!.visible).toBe(false)
        p.enabled = true
        expect(p.spark!.visible).toBe(true)
        p.enabled = false
        expect(p.spark!.visible).toBe(false)
        p.enabled = true
        // disabled by another plugin or the app, with a key
        p.disable('test')
        expect(p.spark!.visible).toBe(false)
        p.enable('test')
        expect(p.spark!.visible).toBe(true)
        p.onRemove(v)
    })
    test('updateSplats: one at a time, one more after it when asked during it, none when disabled', async() => {
        const v = fakeViewer()
        const p = new gs.GaussianSplattingPlugin()
        p.onAdded(v)
        let resolve!: () => void
        const update = vi.spyOn(p.spark!, 'update').mockImplementation(() => new Promise<void>(r => resolve = r))
        const a = p.updateSplats()
        p.updateSplats()
        p.updateSplats()
        expect(update).toHaveBeenCalledTimes(1)
        resolve()
        await a
        await Promise.resolve()
        expect(update).toHaveBeenCalledTimes(2) // the calls during the first one: one more
        resolve()
        await new Promise(r => setTimeout(r, 0))
        expect(update).toHaveBeenCalledTimes(2)
        // errors are logged, the next call runs
        update.mockRejectedValueOnce(new Error('lost'))
        await p.updateSplats()
        expect(v.console.error).toHaveBeenCalledTimes(1)
        p.enabled = false
        await p.updateSplats()
        expect(update).toHaveBeenCalledTimes(3)
        p.onRemove(v)
    })
    test('warns once on export for a splat object that is not saved', () => {
        const v = fakeViewer()
        const p = new gs.GaussianSplattingPlugin()
        p.onAdded(v)
        const root = new tp.Object3D() as any
        const fromFile = gs.setupSplatObject(splatMesh([[0, 0, 0]]))
        fromFile.name = 'file.spz'
        const fromUrl = gs.setupSplatObject(splatMesh([[0, 0, 0]]))
        fromUrl.userData.rootPath = 'https://example.com/a.spz'
        // level of detail: Spark keeps only the tree (packedSplats.numSplats is 0)
        const lod = gs.setupSplatObject(new spark.SplatMesh())
        lod.name = 'lod.spz'
        root.add(fromFile, fromUrl, lod)
        const listener = v.assetManager.exporter.listeners[0]
        // auto: the file is saved with its splats, the URL as the URL, the lod one cannot be
        expect(p.gltfExport).toBe('auto')
        listener({type: 'exportFile', state: 'processing', obj: root})
        expect(v.console.warn).toHaveBeenCalledTimes(1)
        expect(v.console.warn.mock.calls[0][0]).toMatch(/"lod\.spz" are not saved.*level of detail/)
        // url: the one without a URL is not saved, once
        p.gltfExport = 'url'
        listener({type: 'exportFile', state: 'processing', obj: root})
        listener({type: 'exportFile', state: 'done', obj: root})
        listener({type: 'exportFile', state: 'processing', obj: root})
        expect(v.console.warn).toHaveBeenCalledTimes(2)
        expect(v.console.warn.mock.calls[1][0]).toMatch(/"file\.spz" are not saved.*gltfExport is 'url'/)
        // the lod one with a URL: saved as its URL
        const lod2 = gs.setupSplatObject(new spark.SplatMesh())
        lod2.userData.rootPath = 'https://example.com/lod.spz'
        p.gltfExport = 'always'
        listener({type: 'exportFile', state: 'processing', obj: lod2})
        expect(v.console.warn).toHaveBeenCalledTimes(2)
        p.onRemove(v)
    })
    test('glTF extension: registered while added, gltfExport saved, hooks inert once removed', () => {
        const v = fakeViewer()
        const p = new gs.GaussianSplattingPlugin()
        p.onAdded(v)
        const exts = v.assetManager.gltfExtensions
        expect(exts.map((e: any) => e.name)).toEqual(['KHR_gaussian_splatting'])
        const ext = exts[0]
        const imp = ext.import({json: {}})
        const exp = ext.export({json: {}})
        expect(imp).toBeInstanceOf(gs.GLTFGaussianSplattingImport)
        expect(exp).toBeInstanceOf(gs.GLTFGaussianSplattingExport)
        expect(exp._mode()).toBe('auto')
        p.gltfExport = 'always'
        expect(exp._mode()).toBe('always')
        const json = p.toJSON()
        expect(json.gltfExport).toBe('always')
        expect(new gs.GaussianSplattingPlugin().fromJSON(json)!.gltfExport).toBe('always')
        p.onRemove(v)
        expect(exts).toHaveLength(0)
        // a loader or an exporter made while the plugin was added keeps its hooks (the asset manager does not remove
        // them): they do nothing
        expect(imp._active()).toBe(false)
        expect(imp.createNodeMesh(0)).toBe(null)
        expect(exp._mode()).toBeUndefined()
        const nodeDef: any = {}
        exp.writeNode(gs.setupSplatObject(splatMesh([[0, 0, 0]])), nodeDef)
        expect(nodeDef).toEqual({})
    })
    test('remove: SparkRenderer disposed and out of the scene, importer and listener removed; added again: a new one', () => {
        const v = fakeViewer()
        const p = new gs.GaussianSplattingPlugin()
        p.onAdded(v)
        const s = p.spark!
        const dispose = vi.spyOn(s, 'dispose')
        p.onRemove(v)
        expect(dispose).toHaveBeenCalledTimes(1)
        expect((s as any).isDisposed).toBe(true)
        expect(s.parent).toBe(null)
        expect(p.spark).toBeUndefined()
        expect(v.scene.children).toHaveLength(0)
        expect(v.assetManager.importer.importers).toHaveLength(0)
        expect(v.assetManager.exporter.listeners).toHaveLength(0)
        // Spark drops the errors of its async work after dispose
        expect(() => (s as any).dropErrorIfDisposed(new Error('x'))).not.toThrow()

        p.maxStdDev = 1.5
        // paged splats (.rad) drawn by the removed renderer: they get the pager of the next one
        const p2 = new gs.GaussianSplattingPlugin()
        p2.onAdded(v)
        const pager: any = {dispose: vi.fn()}
        p2.spark!.pager = pager
        const pagedObj = gs.setupSplatObject(splatMesh([]))
        const otherPager = {}
        const paged: any = {pager, clear: vi.fn()}
        const paged2: any = {pager: otherPager, clear: vi.fn()}
        pagedObj.paged = paged
        const pagedObj2 = gs.setupSplatObject(splatMesh([]))
        pagedObj2.paged = paged2
        v.scene.add(pagedObj, pagedObj2)
        p2.onRemove(v)
        expect(pager.dispose).toHaveBeenCalledTimes(1)
        expect(paged.pager).toBeUndefined()
        expect(paged.clear).toHaveBeenCalledTimes(1)
        expect(paged2.pager).toBe(otherPager) // of another renderer
        v.scene.remove(pagedObj, pagedObj2)

        p.onAdded(v)
        expect(p.spark).toBeDefined()
        expect(p.spark).not.toBe(s)
        expect(p.spark!.maxStdDev).toBe(1.5)
        expect(v.scene.children).toEqual([p.spark])
        expect(v.assetManager.importer.importers).toHaveLength(1)
        p.onRemove(v)
    })
})

// ---- .rad files (Spark's paged level of detail format)

/** A .rad file header: `RAD0`, the length of the JSON meta (u32), the meta (Spark reads it, the pages later) */
function radFile(meta: Record<string, unknown>, extra = 64) {
    const json = enc.encode(JSON.stringify({version: 1, type: 'gsplat', count: 2, maxSh: 0, lodTree: true, chunkSize: 65536, ...meta}))
    const bytes = new Uint8Array(8 + json.length + extra)
    bytes.set(enc.encode('RAD0'))
    new DataView(bytes.buffer).setUint32(4, json.length, true)
    bytes.set(json, 8)
    return bytes
}

describe('.rad files', {timeout}, () => {
    test('a .rad URL is streamed: Spark reads the header with a range request, the loader does not download the file', async() => {
        const file = radFile({allChunkBytes: 64, chunks: [{offset: 0, bytes: 64}]})
        const requests: {url: string, range: string | null}[] = []
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async(input: any) => {
            const req = input as Request
            requests.push({url: req.url, range: req.headers.get('Range')})
            const m = /bytes=(\d+)-(\d+)/.exec(req.headers.get('Range') ?? '')
            const body = m ? file.slice(+m[1], +m[2] + 1) : file
            return new Response(body, {status: m ? 206 : 200})
        })
        try {
            const manager = new tp.LoadingManager()
            const events: string[] = []
            manager.itemStart = (u: string) => events.push('start ' + u)
            manager.itemEnd = (u: string) => events.push('end ' + u)
            const loader = new gs.GaussianSplatLoader(manager)
            loader.setRequestHeader({'x-test': '1'})
            loader.importOptions = {splat: {flipY: false}}
            const obj = await loader.loadAsync('https://example.com/scenes/ship.rad') as any
            expect(obj.isGaussianSplatObject).toBe(true)
            expect(obj.name).toBe('ship.rad')
            expect(obj.paged).toBeInstanceOf(spark.PagedSplats)
            expect(obj.splats).toBe(obj.paged)
            expect((await obj.paged.getRadMeta()).meta.count).toBe(2)
            expect(obj.quaternion.toArray()).toEqual([0, 0, 0, 1]) // flipY false
            // only the header: a range request to the URL, with the request headers
            expect(requests.length).toBeGreaterThan(0)
            for (const r of requests) {
                expect(r.url).toBe('https://example.com/scenes/ship.rad')
                expect(r.range).toMatch(/^bytes=0-/)
            }
            expect(events).toEqual(['start https://example.com/scenes/ship.rad', 'end https://example.com/scenes/ship.rad'])
            // the default orientation of .rad files: turned upright
            const obj2 = await new gs.GaussianSplatLoader(manager).loadAsync('https://example.com/scenes/ship.rad') as any
            expect(obj2.quaternion.toArray()).toEqual([1, 0, 0, 0])
            obj.dispose()
            obj2.dispose()
        } finally {
            fetchSpy.mockRestore()
        }
    })
    test('a .rad URL that is not a .rad file is an error of the load', async() => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async() => new Response('not found', {status: 404, statusText: 'Not Found'}))
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined) // Spark logs it too
        try {
            const manager = new tp.LoadingManager()
            const errors: string[] = []
            manager.itemError = (u: string) => errors.push(u)
            const loader = new gs.GaussianSplatLoader(manager)
            await expect(loader.loadAsync('https://example.com/missing.rad')).rejects.toThrow(/unable to read the \.rad file missing\.rad.*404/)
            expect(errors).toEqual(['https://example.com/missing.rad'])
        } finally {
            fetchSpy.mockRestore()
            consoleError.mockRestore()
        }
    })
    test('the bytes of a .rad file (a blob, a dropped file): paged from memory; chunks in other files are an error', async() => {
        const loader = new gs.GaussianSplatLoader()
        const file = radFile({allChunkBytes: 64, chunks: [{offset: 0, bytes: 64}]})
        const obj = await loader.parseAsync(file.buffer as ArrayBuffer, 'blob:https://example.com/1234') as any
        expect(obj.paged).toBeInstanceOf(spark.PagedSplats)
        expect(obj.name).toBe('')
        obj.dispose()
        // detected from its bytes without the extension
        const obj2 = await loader.parseAsync(file.buffer as ArrayBuffer, 'scene.bin') as any
        expect(obj2.paged).toBeInstanceOf(spark.PagedSplats)
        obj2.dispose()
        const chunked = radFile({allChunkBytes: 64, chunks: [{offset: 0, bytes: 64, filename: 'scene-lod-1.radc'}]})
        await expect(loader.parseAsync(chunked.buffer as ArrayBuffer, 'scene.rad')).rejects.toThrow(/chunks of the \.rad file scene\.rad are in other files/)
    })
})
