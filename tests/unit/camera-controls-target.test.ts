import {afterAll, beforeAll, describe, expect, test} from 'vitest'
import {BoxGeometry, EventDispatcher, Mesh, Quaternion, Vector3} from 'three'
import {FirstPersonControls2, PerspectiveCamera2} from 'threepipe'

/** Controls without a target that turn the camera, as FirstPersonControls2 and PointerLockControls2 do */
class TurnControls extends EventDispatcher<any> {
    enabled = true
    constructor(readonly object: PerspectiveCamera2) {
        super()
    }
    turn(to: Vector3) {
        this.object.lookAt(to)
        this.dispatchEvent({type: 'change'})
    }
    update() {}
    dispose() {}
}

/** A main camera with autoLookAtTarget (as the viewer sets it), in the controls mode 'turn' */
function camera() {
    const cam = new PerspectiveCamera2('') as any
    cam.setControlsCtor('turn', (object: any) => new TurnControls(object))
    cam.userData.autoLookAtTarget = true
    cam.userData.__isMainCamera = true
    cam.position.set(0, 0, 5)
    cam.target.set(0, 0, 0)
    cam.controlsMode = 'turn'
    return cam
}

describe('controls without a target turn the camera, with autoLookAtTarget', () => {
    test('a turn of the controls stays (the camera does not look back at its target)', () => {
        const cam = camera()
        const controls = cam.controls as TurnControls
        expect(controls).toBeInstanceOf(TurnControls)
        expect(cam.canUserInteract).toBe(true)
        controls.turn(new Vector3(5, 0, 5))
        const turned = cam.quaternion.clone()
        expect(turned.angleTo(new Quaternion())).toBeGreaterThan(1)
        cam.setDirty() // as the viewer does when the camera moved in the last frame
        expect(cam.quaternion.angleTo(turned)).toBeLessThan(1e-6)
    })

    test('while the user cannot use the controls (an animation), setDirty still looks at the target', () => {
        const cam = camera()
        ;(cam.controls as TurnControls).turn(new Vector3(5, 0, 5))
        cam.setInteractions(false, 'animation')
        expect(cam.canUserInteract).toBe(false)
        cam.setDirty()
        const look = cam.getWorldDirection(new Vector3())
        expect(look.angleTo(new Vector3(0, 0, -1))).toBeLessThan(1e-6)
    })

    test('with the controls disabled, setDirty looks at the target', () => {
        const cam = camera()
        const controls = cam.controls as TurnControls
        controls.turn(new Vector3(5, 0, 5))
        controls.enabled = false
        cam.setDirty()
        expect(cam.getWorldDirection(new Vector3()).angleTo(new Vector3(0, 0, -1))).toBeLessThan(1e-6)
    })

    test('controls with a target that is the camera target: setDirty still looks at it (as before)', () => {
        const cam = camera()
        const controls = cam.controls as any
        controls.target = cam.target
        controls.turn(new Vector3(5, 0, 5))
        cam.setDirty()
        expect(cam.getWorldDirection(new Vector3()).angleTo(new Vector3(0, 0, -1))).toBeLessThan(1e-6)
    })

    test('fitObject turns the camera to the object, also while target-less controls are in use', () => {
        const cam = camera()
        ;(cam.controls as TurnControls).turn(new Vector3(-5, 0, 5)) // looking away from the object
        const box = new Mesh(new BoxGeometry(1, 1, 1))
        box.position.set(3, 0, 0)
        box.updateMatrixWorld()
        cam.fitObject(box)
        cam.updateMatrixWorld()
        const toBox = new Vector3(3, 0, 0).sub(cam.getWorldPosition(new Vector3())).normalize()
        expect(cam.getWorldDirection(new Vector3()).angleTo(toBox)).toBeLessThan(1e-6)
    })
})

describe('FirstPersonControls2', () => {
    // an element with what the controls use: listeners and its size
    const element = () => ({addEventListener() {}, removeEventListener() {}, offsetWidth: 800, offsetHeight: 600, offsetLeft: 0, offsetTop: 0}) as any
    // the controls listen to the keys on the window: Node's window has no listeners
    const w = globalThis.window as any
    const had = typeof w.addEventListener === 'function'
    beforeAll(() => {
        if (!had) Object.assign(w, {addEventListener() {}, removeEventListener() {}})
    })
    afterAll(() => {
        if (!had) {
            delete w.addEventListener
            delete w.removeEventListener
        }
    })

    test('a turn of the camera from outside (setView, fitObject) stays: the controls look from there', () => {
        const cam = new PerspectiveCamera2('') as any
        cam.position.set(0, 0, 5)
        cam.lookAt(0, 0, 0)
        const controls = new FirstPersonControls2(cam, element())
        controls.update() // the pointer is in the middle: no turn
        cam.lookAt(5, 0, 5) // from outside
        const turned = cam.quaternion.clone()
        controls.update()
        expect(cam.quaternion.angleTo(turned)).toBeLessThan(1e-3)
    })

    test('the default look speed is 0.2 (three.js has 0.005, its examples set 0.2)', () => {
        expect(new FirstPersonControls2(new PerspectiveCamera2('') as any, element()).lookSpeed).toBe(0.2)
    })
})
