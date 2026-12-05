/**
 * PointsMaterial2 next to the other materials: its settings in glTF (WEBGI_material_extras), the picking radius of
 * threepipe Points objects, the placeholder material of PickingPlugin, and the material preview of a points material.
 */
import {beforeAll, describe, expect, it} from 'vitest'

let tp: any
let pointsRaycastThreshold: (points: any, raycaster: any) => number | undefined
beforeAll(async() => {
    tp = await import('threepipe')
    pointsRaycastThreshold = (await import('../../src/utils/points-material')).pointsRaycastThreshold
}, 60_000)

const EXT = 'WEBGI_material_extras'
/** The parts of a GLTFWriter that the extension uses */
const writer = () => ({extensionsUsed: {}, options: {exporterOptions: {}}} as any)

describe('PointsMaterial2 in glTF (WEBGI_material_extras)', () => {
    it('writes all its point settings, defaults too (the loader makes points materials in pixels, size 1)', () => {
        const exporter = tp.GLTFMaterialExtrasExtension.Export(writer())
        const matDef: any = {}
        exporter.writeMaterial(new tp.PointsMaterial2(), matDef)
        expect(matDef.extensions[EXT]).toMatchObject({
            pointsSizeMode: 'world', pointsSize: 1, pointsShape: 'circle', pointsMinPixelSize: 2, pointsMaxPixelSize: 50,
        })
        const unlitDef: any = {}
        exporter.writeMaterial(new tp.UnlitMaterial(), unlitDef)
        expect(unlitDef.extensions?.[EXT]?.pointsSize).toBeUndefined()
    })

    it('reads them back onto the PointsMaterial2 that GLTFLoader2 made (sizeAttenuation false: pixels)', async() => {
        const source = new tp.PointsMaterial2({size: 0.05, sizeMode: 'attenuated', shape: 'square', minPixelSize: 3, maxPixelSize: 20})
        const matDef: any = {}
        tp.GLTFMaterialExtrasExtension.Export(writer()).writeMaterial(source, matDef)

        // what GLTFLoader does for a points primitive: a PointsMaterial (PointsMaterial2 in GLTFLoader2), sizeAttenuation
        // false, with the userData (and the extension data in it) of the glTF material
        const loaded = new tp.PointsMaterial2()
        loaded.sizeAttenuation = false
        loaded.userData.gltfExtensions = {[EXT]: matDef.extensions[EXT]}
        expect(loaded.sizeMode).toBe('pixels')
        const scene = new tp.Scene()
        scene.add(new tp.Points(new tp.BufferGeometry(), loaded))
        const plugin = tp.GLTFMaterialExtrasExtension.Import(async() => ({}))({} as any)
        await plugin.afterRoot!({scene, scenes: [scene]} as any)
        expect([loaded.size, loaded.sizeMode, loaded.shape, loaded.minPixelSize, loaded.maxPixelSize]).toEqual([0.05, 'attenuated', 'square', 3, 20])
    })
})

describe('pointsRaycastThreshold', () => {
    const cloud = (material: any) => {
        const g = new tp.BufferGeometry()
        g.setAttribute('position', new tp.Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3))
        const points = new tp.Points(g, material)
        points.position.set(0, 0, -10)
        points.updateMatrixWorld(true)
        return points
    }
    const raycaster = (camera?: any) => Object.assign(new tp.Raycaster(), {camera})

    it('world mode without a camera or a render: half the size, with the object scale', () => {
        const points = cloud(new tp.PointsMaterial2({size: 0.2}))
        points.scale.setScalar(3)
        points.updateMatrixWorld(true)
        expect(pointsRaycastThreshold(points, raycaster())).toBeCloseTo(0.3)
        expect(pointsRaycastThreshold(cloud(new tp.PointsMaterial2({sizeMode: 'pixels'})), raycaster())).toBeUndefined()
        expect(pointsRaycastThreshold(cloud(new tp.PointsMaterial()), raycaster())).toBeUndefined()
    })

    it('pixel sizes become world units at the distance of the cloud, within the pixel limits', () => {
        const camera = new tp.PerspectiveCamera(90, 1, 0.1, 100) // projection[1][1] = 1
        camera.updateMatrixWorld(true)
        const height = 1000 // 2 * 10 / (1 * 1000) = 0.02 world units a pixel at that depth
        const depth = 10 // the depth of the bounding sphere's centre (0.5, 0, -10) in front of the camera
        const perPixel = 2 * depth / height
        const pixels = cloud(new tp.PointsMaterial2({sizeMode: 'pixels', size: 10}))
        pixels.material.lastViewHeight = height
        expect(pointsRaycastThreshold(pixels, raycaster(camera))).toBeCloseTo(5 * perPixel, 6)
        const world = cloud(new tp.PointsMaterial2({size: 0.2})) // 0.2 / perPixel = about 10 px, between 2 and 50
        world.material.lastViewHeight = height
        expect(pointsRaycastThreshold(world, raycaster(camera))).toBeCloseTo(0.1, 6)
        const tiny = cloud(new tp.PointsMaterial2({size: 0.0001, minPixelSize: 4})) // clamped up to 4 px
        tiny.material.lastViewHeight = height
        expect(pointsRaycastThreshold(tiny, raycaster(camera))).toBeCloseTo(2 * perPixel, 6)
    })

    it('a threepipe Points object picks with the size of its points, and puts three.js\' threshold back', () => {
        const points = cloud(new tp.PointsMaterial2({size: 0.2}))
        tp.iObjectCommons.upgradeObject3D.call(points)
        const r = raycaster()
        r.ray.origin.set(1.08, 0, 0) // 0.08 from the point at x = 1: within its radius of 0.1
        r.ray.direction.set(0, 0, -1)
        expect(r.intersectObject(points).length).toBe(1)
        expect(r.params.Points.threshold).toBe(1)
        r.ray.origin.set(1.15, 0, 0) // 0.15 away: outside (three.js' default threshold of 1 would hit both points)
        expect(r.intersectObject(points).length).toBe(0)
    })
})

describe('PickingPlugin and points', () => {
    it('the placeholder of points is a points material, and New Points Material is offered for points', () => {
        const plugin = new tp.PickingPlugin()
        const points = new tp.Points(new tp.BufferGeometry(), new tp.PointsMaterial2())
        tp.iObjectCommons.upgradeObject3D.call(points)
        expect(plugin.getPlaceholderMaterial(points)).toBe(tp.AssetImporter.DummyPointsMaterial)
        points.material = tp.AssetImporter.DummyPointsMaterial
        const buttons = plugin.objectMaterialManageUiConfig(points)
        const shown = buttons.filter((b: any) => !(typeof b.hidden === 'function' ? b.hidden() : b.hidden)).map((b: any) => b.label)
        expect(shown).toEqual(['New Points Material'])
    })
})

describe('Codex review fixes', () => {
    it('a converted three.js PointsMaterial has no pixel limits (three.js has none)', () => {
        const m = new tp.PointsMaterial2().setValues(new tp.PointsMaterial({size: 0.01}))
        expect([m.minPixelSize, m.maxPixelSize]).toEqual([0, tp.PointsMaterial2.NoMaxPixelSize])
        expect(new tp.PointsMaterial2({size: 0.01}).minPixelSize).toBe(2) // its own default stays
    })

    it('picking uses the depth in front of the camera, not the distance (a cloud off the axis of the view)', () => {
        const camera = new tp.PerspectiveCamera(90, 1, 0.1, 100)
        camera.updateMatrixWorld(true)
        const g = new tp.BufferGeometry()
        g.setAttribute('position', new tp.Float32BufferAttribute([0, 0, 0], 3))
        const points = new tp.Points(g, new tp.PointsMaterial2({sizeMode: 'pixels', size: 10}))
        points.position.set(10, 0, -10) // 10 deep, 14.1 away
        points.updateMatrixWorld(true)
        points.material.lastViewHeight = 1000
        const r = Object.assign(new tp.Raycaster(), {camera})
        expect(pointsRaycastThreshold(points, r)).toBeCloseTo(5 * 2 * 10 / 1000, 6)
    })

    it('a customGBufferMaterial set before the upgrade is kept', () => {
        const points = new tp.Points(new tp.BufferGeometry(), new tp.PointsMaterial2())
        const mine = new tp.MeshBasicMaterial()
        ;(points as any).customGBufferMaterial = mine
        tp.iObjectCommons.upgradeObject3D.call(points)
        expect((points as any).customGBufferMaterial).toBe(mine)
    })

    it('a custom GBuffer material is in the GBuffer as its object\'s own material would be (transparency)', () => {
        const pass = new tp.GBufferRenderPass('gbuffer', () => undefined, new tp.MeshBasicMaterial(), new tp.Color(), 1)
        const custom = new tp.MeshBasicMaterial()
        const half = new tp.PointsMaterial2({transparent: true, opacity: 0.5})
        pass.setMaterialSource(custom, half)
        pass.preprocessMaterial(custom)
        expect(custom.transparent).toBe(true) // left out, as a half transparent mesh is
        const full = new tp.PointsMaterial2({transparent: true, opacity: 1})
        const custom2 = new tp.MeshBasicMaterial()
        pass.setMaterialSource(custom2, full)
        pass.preprocessMaterial(custom2)
        expect(custom2.transparent).toBe(false) // drawn as opaque, as a fully opaque transparent mesh is
    })

    it('the GBuffer material a Points object made is disposed with it; one set from outside is not', () => {
        const points = new tp.Points(new tp.BufferGeometry(), new tp.PointsMaterial2())
        tp.iObjectCommons.upgradeObject3D.call(points)
        const made = (points as any).customGBufferMaterial
        let disposed = 0
        made.addEventListener('dispose', () => disposed++)
        points.dispose()
        expect(disposed).toBe(1)
        expect((points as any).customGBufferMaterial).not.toBe(made) // made again if it's used after

        const other = new tp.Points(new tp.BufferGeometry(), new tp.PointsMaterial2())
        tp.iObjectCommons.upgradeObject3D.call(other)
        const mine = new tp.MeshBasicMaterial()
        let mineDisposed = 0
        mine.addEventListener('dispose', () => mineDisposed++)
        ;(other as any).customGBufferMaterial = mine
        other.dispose()
        expect(mineDisposed).toBe(0)
    })

    it('a custom material shared by two objects keeps the decision made for the first (once a render)', () => {
        const pass = new tp.GBufferRenderPass('gbuffer', () => undefined, new tp.MeshBasicMaterial(), new tp.Color(), 1)
        const shared = new tp.MeshBasicMaterial()
        const opaqueOut = new tp.PointsMaterial2()
        opaqueOut.userData.renderToGBuffer = false
        shared.userData.renderToGBuffer = false // GBufferPlugin copies it from the object's material
        pass.setMaterialSource(shared, opaqueOut)
        pass.preprocessMaterial(shared)
        expect(shared.transparent).toBe(true) // left out
        pass.setMaterialSource(shared, new tp.PointsMaterial2()) // the second object: no reset
        expect(shared.transparent).toBe(true)
    })
})
