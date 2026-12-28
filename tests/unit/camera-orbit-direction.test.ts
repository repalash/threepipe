// A camera moved by code while its orbit controls are in use: the viewer updates the controls after a frame is drawn, so the
// camera has to face its target already when setDirty returns, else that frame has the new position and the old direction.
import {describe, expect, test} from 'vitest'
import {Group, Quaternion, Vector3} from 'three'
import {OrbitControls3, OrthographicCamera2, PerspectiveCamera2} from 'threepipe'

/** a stand-in for the canvas: the controls only listen to it */
const element = () => ({
    style: {}, clientWidth: 100, clientHeight: 100, addEventListener: () => undefined, removeEventListener: () => undefined,
    getRootNode: () => ({addEventListener: () => undefined, removeEventListener: () => undefined}), ownerDocument: {},
}) as any

function orbit(Cam: any = PerspectiveCamera2) {
    const cam = new Cam('')
    cam.setControlsCtor('orbittest', (object: any) => new OrbitControls3(object, element()))
    cam.userData.__isMainCamera = true
    cam.position.set(0, 0, 10)
    cam.target.set(0, 0, 0)
    cam.controlsMode = 'orbittest'
    cam.setDirty()
    cam.controls.throttleUpdate = 0
    cam.controls.update()
    return cam
}
/** the angle between where the camera looks and its target */
const off = (cam: any) => {
    cam.updateWorldMatrix(true, false)
    return cam.getWorldDirection(new Vector3()).angleTo(cam.target.clone().sub(cam.getWorldPosition(new Vector3())).normalize())
}

describe('a camera moved by code with orbit controls in use', () => {
    test.each([['PerspectiveCamera2', PerspectiveCamera2], ['OrthographicCamera2', OrthographicCamera2]])('%s faces its target at once, after a cut', (_, Cam) => {
        const cam = orbit(Cam)
        expect(cam.controls).toBeInstanceOf(OrbitControls3)
        expect(cam.canUserInteract).toBe(true)
        cam.position.set(-3, 4, -10)
        cam.setDirty()
        expect(off(cam)).toBeLessThan(1e-6)
        cam.target.set(5, 0, 0)
        cam.setDirty()
        expect(off(cam)).toBeLessThan(1e-6)
    })

    test('the update of the controls after the frame changes nothing more', () => {
        const cam = orbit()
        cam.position.set(-3, 4, -10)
        cam.target.set(1, 1, 0)
        cam.setDirty()
        const position = cam.position.clone(), turned = cam.quaternion.clone()
        cam.controls.update()
        expect(cam.position.distanceTo(position)).toBeLessThan(1e-6)
        expect(cam.quaternion.angleTo(turned)).toBeLessThan(1e-6)
    })

    test('under a moved and turned parent', () => {
        const cam = orbit(), parent = new Group()
        parent.position.set(3, 1, 2)
        parent.rotation.y = 0.7
        parent.updateMatrixWorld(true)
        parent.add(cam)
        cam.position.set(-3, 4, -10)
        cam.setDirty()
        expect(off(cam)).toBeLessThan(1e-6)
    })

    test('what did not move the camera does not turn it', () => {
        const cam = orbit(), turned = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4)
        cam.quaternion.copy(turned) // (as controls that look beside their target do)
        cam.fov = 30
        cam.setDirty()
        cam.setDirty({change: 'controls'})
        expect(cam.quaternion.angleTo(turned)).toBeLessThan(1e-6)
    })
})
