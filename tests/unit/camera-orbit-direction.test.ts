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

    test('a rotation that the app sets with the position is the one that is drawn, in every frame', () => {
        const cam = orbit(), player = new Vector3(4, 0, 0), look = (to: Vector3) => cam.getWorldDirection(new Vector3()).angleTo(to.clone().sub(cam.position).normalize())
        for (let i = 0; i < 5; i++) {
            cam.position.set(-3 + i, 4, -10)
            cam.lookAt(player) // the target stays where it is
            cam.setDirty()
            expect(look(player), 'frame ' + i).toBeLessThan(1e-6)
            cam.controls.update() // after the frame: back to the target, as always
            expect(off(cam)).toBeLessThan(1e-6)
        }
        // a pose, without a target
        const turned = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1.2)
        for (let i = 0; i < 3; i++) {
            cam.position.set(i, 2, 5)
            cam.quaternion.copy(turned)
            cam.setDirty()
            expect(cam.quaternion.angleTo(turned)).toBeLessThan(1e-6)
            cam.controls.update()
        }
    })

    test('the pose of a view (setView) is drawn as it is, also when its rotation is the one the camera has', () => {
        const cam = orbit(), view = cam.getView()
        view.position.set(5, 0, 10)
        cam.setView(view)
        expect(cam.position.toArray()).toEqual([5, 0, 10])
        expect(cam.quaternion.angleTo(view.quaternion)).toBeLessThan(1e-6)
        // moved by code after it, it faces its target again
        cam.controls.update()
        cam.position.set(-4, 1, 6)
        cam.setDirty()
        expect(off(cam)).toBeLessThan(1e-6)
    })

    test('a camera moved in every frame faces its target in each of them', () => {
        const cam = orbit()
        for (let i = 0; i < 300; i++) {
            cam.position.set(Math.cos(i * 0.013) * 7.3, 2 + Math.sin(i * 0.07), Math.sin(i * 0.013) * 7.3)
            if (i % 3 === 0) cam.target.set(Math.sin(i * 0.05), 0.4, 0.1)
            cam.setDirty()
            expect(off(cam), 'frame ' + i).toBeLessThan(1e-6)
            cam.controls.update()
        }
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
