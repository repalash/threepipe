import {describe, expect, test} from 'vitest'
import {EventDispatcher, Quaternion, Vector3} from 'three'
import {PerspectiveCamera2} from 'threepipe'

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
})
