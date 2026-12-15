/**
 * ShadowMapBaker (AdvancedGroundPlugin's baked shadows) leaves the other lights out of its bake and puts back exactly the
 * lights it changed, also the ones at the scene root (CascadedShadowsPlugin's cascades, ViewOverridesPlugin's lights).
 */
import {beforeAll, describe, expect, it} from 'vitest'

let tp: typeof import('threepipe'), hideLightsExcept: (root: any, keep: any) => () => void
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index') as any
    hideLightsExcept = (await import('../../plugins/webgi-plugins/src/utils/ShadowMapBaker')).hideLightsExcept
}, 60_000)

describe('ShadowMapBaker hideLightsExcept', () => {
    function scene() {
        const root = new tp.Object3D()
        const modelRoot = new tp.Object3D()
        root.add(modelRoot)
        const modelLight = new tp.PointLight(0xffffff, 1) // a light of the model
        modelRoot.add(modelLight)
        const cascades = new tp.Group() // like CascadedShadowsPlugin: added with addToRoot, before the model root
        const cascade = new tp.DirectionalLight(0xffffff, 1)
        cascade.layers.set(3) // a light on another layer keeps it
        cascades.add(cascade)
        root.add(cascades)
        const bakeLight = new tp.DirectionalLight(0xffffff, 1) // the baker's own light, at the root too
        bakeLight.layers.set(5)
        root.add(bakeLight)
        const mesh = new tp.Mesh() // not a light: untouched
        modelRoot.add(mesh)
        return {root, modelLight, cascade, bakeLight, mesh}
    }

    it('hides every other light during the bake, wherever it is, and keeps the baker\'s light', () => {
        const {root, modelLight, cascade, bakeLight, mesh} = scene()
        const meshLayers = mesh.layers
        hideLightsExcept(root, bakeLight)
        expect(modelLight.layers.mask).toBe(0)
        expect(cascade.layers.mask).toBe(0)
        expect(bakeLight.layers.mask).toBe(1 << 5)
        expect(mesh.layers).toBe(meshLayers)
    })

    it('puts back the layers of the root-level lights too, the same objects, over several bake frames', () => {
        const {root, modelLight, cascade, bakeLight} = scene()
        const modelLayers = modelLight.layers, cascadeLayers = cascade.layers
        for (let frame = 0; frame < 3; frame++) {
            const restore = hideLightsExcept(root, bakeLight)
            restore()
            expect(modelLight.layers).toBe(modelLayers)
            expect(cascade.layers).toBe(cascadeLayers) // under the root, not the model: the old restore missed it
            expect(cascade.layers.mask).toBe(1 << 3)
            expect(modelLight.layers.mask).toBe(1)
        }
        expect(Object.keys(cascade.userData)).not.toContain('__gp_layers')
    })
})
