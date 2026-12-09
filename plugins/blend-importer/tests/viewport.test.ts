/**
 * The view Blender opens a file with (blendViewport).
 *
 * `viewport-{persp,ortho,camera}-5.3.blend` (Blender 5.3, `bpy`, from the factory startup): the Layout
 * workspace's 3D viewport set to lens 28 mm, view centre (1, -2, 0.5), view rotation Euler XYZ (60°, 0, 30°),
 * distance 9, and perspective, orthographic or camera view; the scene camera renamed "ShotCam".
 * `test.400.blend` (js.blend's test file, saved from Blender 4.0's interface): an orthographic viewport whose view
 * matrix Blender computed when it drew it; read back with `bpy` (`region_3d.view_matrix`): forward
 * (-0.49254, 0.81578, -0.30315), up (-0.15669, 0.25952, 0.95294), centre (0.26537, -0.40846, 0.74439).
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {fixturePath, loadBlend} from './fixtures'
import {blendViewport} from '../src/loader/viewport'

const viewportFile = (kind: string) => fixturePath(`viewport-${kind}-5.3.blend`)
const TEST400 = fixturePath('test.400.blend')

// Y-up (the importer's space) back to Blender's Z-up: (x, y, z) → (x, -z, y)
const toZup = (v: THREE.Vector3) => new THREE.Vector3(v.x, -v.z, v.y)

function axes(view: {quaternion: number[]}) {
    const q = new THREE.Quaternion().fromArray(view.quaternion)
    return {
        forward: toZup(new THREE.Vector3(0, 0, -1).applyQuaternion(q)),
        up: toZup(new THREE.Vector3(0, 1, 0).applyQuaternion(q)),
    }
}

function expectVec(v: THREE.Vector3 | number[], expected: number[], digits = 4) {
    const a = Array.isArray(v) ? v : v.toArray()
    a.forEach((c, i) => expect(c).toBeCloseTo(expected[i], digits))
}

// What the viewport set in the fixtures shows, from Blender's own definitions (RegionView3D.view_rotation is the
// view's rotation in the world, view_location its centre, view_distance how far back it is)
// Blender's Euler 'XYZ' applies X, then Y, then Z: three.js order 'ZYX'
const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 3, 0, Math.PI / 6, 'ZYX'))
const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(rotation)
const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation)
const centre = new THREE.Vector3(1, -2, 0.5)
const fov28 = 2 * Math.atan(36 * 2 / (2 * 28)) * 180 / Math.PI // 36 mm sensor, zoom 2 (BKE_camera_params_from_view3d)

describe.skipIf(!viewportFile('persp'))('blendViewport', () => {
    it('perspective view: place, direction and lens', async() => {
        const view = blendViewport(await loadBlend(viewportFile('persp')!))!
        expect(view.type).toBe('perspective')
        const {forward: f, up: u} = axes(view)
        expectVec(f, forward.toArray())
        expectVec(u, up.toArray())
        expectVec(toZup(new THREE.Vector3(...view.target)), centre.toArray())
        expectVec(toZup(new THREE.Vector3(...view.position)), centre.clone().addScaledVector(forward, -9).toArray())
        expect(view.fov).toBeCloseTo(fov28, 4)
        expect(view.orthoSize).toBeUndefined()
    })

    it('orthographic view: the width it shows', async() => {
        const view = blendViewport(await loadBlend(viewportFile('ortho')!))!
        expect(view.type).toBe('orthographic')
        expectVec(axes(view).forward, forward.toArray())
        // ortho_scale = dist * sensor / lens, times the zoom of 2, across the larger side
        expect(view.orthoSize).toBeCloseTo(9 * 36 / 28 * 2, 4)
        // a perspective view at the view distance with fov shows the same width
        expect(2 * 9 * Math.tan(view.fov / 2 * Math.PI / 180)).toBeCloseTo(view.orthoSize!, 4)
    })

    it('camera view: the scene camera, by its object name', async() => {
        const view = blendViewport(await loadBlend(viewportFile('camera')!))!
        expect(view.type).toBe('camera')
        expect(view.camera).toBe('ShotCam')
    })
})

describe.skipIf(!TEST400)('blendViewport against a view Blender drew', () => {
    it('matches the view matrix Blender computed', async() => {
        const view = blendViewport(await loadBlend(TEST400!))!
        expect(view.type).toBe('orthographic')
        const {forward: f, up: u} = axes(view)
        expectVec(f, [-0.49254, 0.81578, -0.30315])
        expectVec(u, [-0.15669, 0.25952, 0.95294])
        expectVec(toZup(new THREE.Vector3(...view.target)), [0.26537, -0.40846, 0.74439])
    })
})

// The README's recipe for a threepipe camera (position, target, and up from the view's rotation, then lookAt as the
// camera does) gives back the view's rotation, roll included; without the up it keeps the camera's own (+Y).
describe('applying a viewport to a camera, as the README does', () => {
    const view = {
        position: [3, 2, 5],
        target: [0.5, 0.25, -1],
        quaternion: [0, 0, 0, 1],
    }
    // a view down position → target, rolled 25° about its forward axis
    const look = new THREE.Matrix4().lookAt(new THREE.Vector3().fromArray(view.position), new THREE.Vector3().fromArray(view.target), new THREE.Vector3(0, 1, 0))
    const rolled = new THREE.Quaternion().setFromRotationMatrix(look).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 25 * Math.PI / 180))
    view.quaternion = rolled.toArray() as number[]
    const model = new THREE.Object3D()
    model.position.set(1, -2, 0.5); model.scale.setScalar(2); model.rotation.set(0.3, 0.6, 0)
    model.updateMatrixWorld()

    function apply(withUp: boolean) {
        const camera = new THREE.PerspectiveCamera()
        const target = new THREE.Vector3()
        camera.position.fromArray(view.position).applyMatrix4(model.matrixWorld)
        target.fromArray(view.target).applyMatrix4(model.matrixWorld)
        if (withUp) camera.up.set(0, 1, 0).applyQuaternion(new THREE.Quaternion().fromArray(view.quaternion)).transformDirection(model.matrixWorld)
        camera.lookAt(target)
        return camera.quaternion
    }
    const expected = new THREE.Quaternion().setFromRotationMatrix(model.matrixWorld.clone().extractRotation(model.matrixWorld)).multiply(rolled)

    it('keeps the roll with the up from the view', () => {
        expect(apply(true).angleTo(expected)).toBeLessThan(1e-5)
    })
    it('loses it without', () => {
        expect(apply(false).angleTo(expected)).toBeGreaterThan(0.4)
    })
})
