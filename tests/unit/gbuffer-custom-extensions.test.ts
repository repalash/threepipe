/**
 * A GBuffer material set on an object (customGBufferMaterial, as the isosurface of a volume) takes the material
 * extensions of the object's own material for its draw, and gives them back after it, as for other objects: an
 * extension removed from the material is not drawn into the GBuffer later. No WebGL.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: any
const timeout = 60_000

beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

describe('GBufferMaterial: the extensions of a customGBufferMaterial\'s object', {timeout}, () => {
    const renderer = {
        getContext: () => ({NONE: 0, COLOR_ATTACHMENT0: 0x8CE0, COLOR_ATTACHMENT1: 0x8CE1, drawBuffers: () => undefined}),
        getRenderTarget: () => ({textures: [{}, {}]}),
        materials: {refreshTransformUniform: () => undefined},
    }
    const camera = {updateShaderProperties: () => undefined}
    const extension = (uuid: string) => ({uuid, parsFragmentSnippet: '', isCompatible: () => true, computeCacheKey: () => uuid})

    test('registered for the draw, unregistered after it; one removed from the material is not drawn again', () => {
        const mat = new tp.GBufferMaterial(true)
        const src = new tp.PhysicalMaterial()
        const ext = extension('volume-sample-hook')
        src.registerMaterialExtensions([ext])
        const mesh = new tp.Mesh(new tp.BoxGeometry(), src)
        tp.iObjectCommons.upgradeObject3D.call(mesh)
        mesh.forcedOverrideMaterial = mat // as GBufferRenderPass.forceObjectMaterial
        expect(mesh.material).toBe(mat)
        const draw = () => {
            mat.onBeforeRender(renderer, null, camera, mesh.geometry, mesh, null)
            const during = [...(mat.materialExtensions ?? [])]
            mat.onAfterRender(renderer, null, camera, mesh.geometry, mesh, null)
            return during
        }
        expect(draw()).toContain(ext)
        expect(mat.materialExtensions ?? []).not.toContain(ext)
        // removed from the object's material: gone from the GBuffer draw too
        src.unregisterMaterialExtensions([ext])
        expect(draw()).not.toContain(ext)
    })

    test('a stable variant keeps the extensions it was made with', () => {
        const mat = new tp.GBufferMaterial(true)
        mat.stableSource = true
        const own = extension('variant-own')
        mat.registerMaterialExtensions([own])
        const src = new tp.PhysicalMaterial()
        const mesh = new tp.Mesh(new tp.BoxGeometry(), src)
        tp.iObjectCommons.upgradeObject3D.call(mesh)
        mesh.forcedOverrideMaterial = mat
        mat.onBeforeRender(renderer, null, camera, mesh.geometry, mesh, null)
        mat.onAfterRender(renderer, null, camera, mesh.geometry, mesh, null)
        expect(mat.materialExtensions).toContain(own)
    })
})
