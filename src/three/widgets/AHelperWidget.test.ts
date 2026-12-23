import {describe, expect, it} from 'vitest'
import {DirectionalLight, DirectionalLightHelper2, Group, type Object3D, Scene, SpotLight, SpotLightHelper2, Vector3} from 'threepipe'

// The widget's matrix is the light's matrixWorld. Since three.js r185 updateWorldMatrix (used by lookAt) recomputes a
// world matrix only when matrixWorldNeedsUpdate is set, so a helper updated after its light moved (on the light's
// objectUpdate, before the next update of the whole scene) aimed with the light's previous matrix.
describe('AHelperWidget', () => {
    function scene() {
        const s = new Scene()
        const parent = new Group() // a moved parent, so the world and local matrices of the light differ
        parent.position.set(1, 2, 3)
        s.add(parent)
        return {s, parent}
    }

    it('DirectionalLightHelper2 points at the target after the light moves', () => {
        const {s, parent} = scene()
        const light = new DirectionalLight()
        light.position.set(0, 5, 0)
        parent.add(light, light.target)
        const helper = new DirectionalLightHelper2(light)
        s.add(helper as Object3D)
        s.updateMatrixWorld()
        helper.update()

        light.position.set(5, 0, 0)
        light.updateMatrixWorld()
        helper.update()

        const dir = helper.targetLine.getWorldDirection(new Vector3())
        expect(dir.distanceTo(new Vector3(-1, 0, 0))).toBeLessThan(1e-6)
        const start = helper.targetLine.getWorldPosition(new Vector3())
        expect(start.distanceTo(new Vector3(6, 2, 3))).toBeLessThan(1e-6)
    })

    it('SpotLightHelper2 aims the cone at the target after the light moves', () => {
        const {s, parent} = scene()
        const light = new SpotLight()
        light.position.set(0, 5, 0)
        parent.add(light, light.target)
        const helper = new SpotLightHelper2(light)
        s.add(helper as Object3D)
        s.updateMatrixWorld()
        helper.update()

        light.position.set(0, 0, 5)
        light.updateMatrixWorld()
        helper.update()

        const dir = helper.cone.getWorldDirection(new Vector3())
        expect(dir.distanceTo(new Vector3(0, 0, -1))).toBeLessThan(1e-6)
    })
})
