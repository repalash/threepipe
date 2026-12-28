import {afterAll, beforeAll, describe, expect, onTestFinished, test, vi} from 'vitest'
import {BoxGeometry, EventDispatcher, Group, Mesh, Quaternion, Vector3} from 'three'
import {animateCameraToViewSpherical, cameraControlsActive, CameraView, CameraViewPlugin, FirstPersonControls2, OrthographicCamera2, PerspectiveCamera2, PointerLockControls2} from 'threepipe'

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

    test('the target follows a turn: turning interactions off keeps the view (no snap back)', () => {
        const cam = camera()
        ;(cam.controls as TurnControls).turn(new Vector3(5, 0, 5))
        const look = cam.getWorldDirection(new Vector3())
        const toTarget = cam.target.clone().sub(cam.position)
        expect(toTarget.length()).toBeCloseTo(5, 6) // a turn keeps its distance
        expect(toTarget.angleTo(look)).toBeLessThan(1e-6)
        cam.setInteractions(false, 'drag') // as TransformControlsPlugin does while dragging, or an animation at its start
        expect(cam.canUserInteract).toBe(false)
        cam.setDirty()
        expect(cam.getWorldDirection(new Vector3()).angleTo(look)).toBeLessThan(1e-6)
    })

    test('a target set from outside (setView, fitObject, an animation) gives the distance kept from then on', () => {
        const cam = camera()
        const controls = cam.controls as TurnControls
        controls.turn(new Vector3(5, 0, 5))
        expect(cam.target.distanceTo(cam.position)).toBeCloseTo(5, 6)
        cam.target.set(0, 0, 3) // 2 in front of the camera, set from outside
        controls.turn(new Vector3(-5, 0, 5))
        expect(cam.target.distanceTo(cam.position)).toBeCloseTo(2, 6)
        expect(cam.target.clone().sub(cam.position).angleTo(cam.getWorldDirection(new Vector3()))).toBeLessThan(1e-6)
    })

    test('while interactions are off (an animation), a change of the controls does not move the target', () => {
        const cam = camera()
        cam.setInteractions(false, 'animation')
        const target = cam.target.clone()
        ;(cam.controls as TurnControls).turn(new Vector3(5, 0, 5)) // as an app calling moveForward, or input applied late
        expect(cam.target.distanceTo(target)).toBeLessThan(1e-9)
        cam.setDirty()
        expect(cam.getWorldDirection(new Vector3()).angleTo(target.clone().sub(cam.position).normalize())).toBeLessThan(1e-6)
    })

    test('with the controls disabled, a change of them does not move the target', () => {
        const cam = camera()
        const controls = cam.controls as TurnControls
        controls.enabled = false
        const target = cam.target.clone()
        controls.turn(new Vector3(5, 0, 5))
        expect(cam.target.distanceTo(target)).toBeLessThan(1e-9)
        cam.setDirty()
        expect(cam.getWorldDirection(new Vector3()).angleTo(target.clone().sub(cam.position).normalize())).toBeLessThan(1e-6)
    })

    test('while the user cannot use the controls (an animation), setDirty looks at a target set from outside', () => {
        const cam = camera()
        ;(cam.controls as TurnControls).turn(new Vector3(5, 0, 5))
        cam.setInteractions(false, 'animation')
        cam.target.set(-5, 0, 5)
        cam.setDirty()
        const toTarget = new Vector3(-5, 0, 0).normalize()
        expect(cam.getWorldDirection(new Vector3()).angleTo(toTarget)).toBeLessThan(1e-6)
    })

    test('with the controls disabled, setDirty looks at a target set from outside', () => {
        const cam = camera()
        const controls = cam.controls as TurnControls
        controls.turn(new Vector3(5, 0, 5))
        controls.enabled = false
        cam.target.set(-5, 0, 5)
        cam.setDirty()
        expect(cam.getWorldDirection(new Vector3()).angleTo(new Vector3(-5, 0, 0).normalize())).toBeLessThan(1e-6)
    })

    test('controls with a target that is the camera target: setDirty still looks at it (as before)', () => {
        const cam = camera()
        const controls = cam.controls as any
        controls.target = cam.target
        controls.turn(new Vector3(5, 0, 5))
        cam.setDirty()
        expect(cam.getWorldDirection(new Vector3()).angleTo(new Vector3(0, 0, -1))).toBeLessThan(1e-6)
    })

    test('fitObject faces the object for a camera under a rotated parent, also while target-less controls are in use', () => {
        const parent = new Group()
        parent.rotation.y = Math.PI / 2
        const cam = camera()
        parent.add(cam)
        cam.position.set(0, 0, 0)
        cam.updateMatrixWorld(true)
        const box = new Mesh(new BoxGeometry(1, 1, 1))
        box.position.set(0, 0, -5)
        box.updateMatrixWorld()
        cam.fitObject(box, 1.5, {min: 5, max: 5})
        cam.updateMatrixWorld(true)
        const toBox = new Vector3(0, 0, -5).sub(cam.getWorldPosition(new Vector3())).normalize()
        expect(cam.getWorldDirection(new Vector3()).angleTo(toBox)).toBeLessThan(1e-6)
        expect(cam.getWorldPosition(new Vector3()).distanceTo(new Vector3(0, 0, -5))).toBeCloseTo(5, 6)
    })

    test('setView of a world space view (getView(true)) keeps the world pose of a camera under a moved parent', () => {
        const parent = new Group()
        parent.position.set(2, 1, 0)
        parent.rotation.set(0.3, 1.1, 0)
        parent.updateMatrixWorld(true)
        const cam = new PerspectiveCamera2('') as any
        parent.add(cam)
        cam.position.set(1, 2, 3)
        cam.lookAt(0, 0, 0)
        cam.updateMatrixWorld(true)
        const view = cam.getView(true)
        const position = cam.getWorldPosition(new Vector3())
        const quaternion = cam.getWorldQuaternion(new Quaternion())
        cam.position.set(0, 0, 0)
        cam.quaternion.identity()
        cam.setView(view)
        cam.updateMatrixWorld(true)
        expect(cam.getWorldPosition(new Vector3()).distanceTo(position)).toBeLessThan(1e-6)
        expect(cam.getWorldQuaternion(new Quaternion()).angleTo(quaternion)).toBeLessThan(1e-6)
    })

    test('CameraViewPlugin.animateToTarget with no duration turns the camera to the center, also while target-less controls are in use', async() => {
        const cam = camera()
        ;(cam.controls as TurnControls).turn(new Vector3(-5, 0, 5)) // looking away from the center
        const plugin = new CameraViewPlugin()
        ;(plugin as any)._viewer = {scene: {mainCamera: cam}, setDirty() {}}
        const center = new Vector3(3, 0, 0)
        await plugin.animateToTarget(4, center, 0)
        cam.updateMatrixWorld()
        const toCenter = center.clone().sub(cam.getWorldPosition(new Vector3())).normalize()
        expect(cam.getWorldDirection(new Vector3()).angleTo(toCenter)).toBeLessThan(1e-6)
    })

    test('a spherical camera animation run directly (interactions on) faces the moving target, also with target-less controls', () => {
        const cam = camera()
        ;(cam.controls as TurnControls).turn(new Vector3(-5, 0, 5)) // looking away
        const view = new CameraView()
        view.position.set(0, 4, -3) // the offset from the target changes along the way
        view.target.set(1, 0, 0)
        view.quaternion.copy(cam.quaternion)
        view.zoom = 1
        const anim = animateCameraToViewSpherical(cam, view) // as PopmotionPlugin.animateCamera, without CameraViewPlugin
        anim.onUpdate!(0.5)
        cam.updateMatrixWorld()
        const toTarget = cam.target.clone().sub(cam.getWorldPosition(new Vector3())).normalize()
        expect(cam.getWorldDirection(new Vector3()).angleTo(toTarget)).toBeLessThan(1e-4)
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

    test('a turn from outside before the first update stays too', () => {
        const cam = new PerspectiveCamera2('') as any
        cam.position.set(0, 0, 5)
        cam.lookAt(0, 0, 0)
        const controls = new FirstPersonControls2(cam, element())
        cam.lookAt(5, 0, 5) // fitObject or setView right after the controls are made
        const turned = cam.quaternion.clone()
        controls.update()
        expect(cam.quaternion.angleTo(turned)).toBeLessThan(1e-3)
    })

    test('sends change only when the camera moved or turned, so the viewer can settle', () => {
        const cam = new PerspectiveCamera2('') as any
        cam.position.set(0, 0, 5)
        cam.lookAt(0, 0, 0)
        // a clock that moves 16 ms each time it is read: each update moves by the same time, also within one millisecond
        let time = 0
        const clock = vi.spyOn(performance, 'now').mockImplementation(() => time += 16)
        onTestFinished(() => clock.mockRestore())
        const controls = new FirstPersonControls2(cam, element())
        let changes = 0
        controls.addEventListener('change', () => changes++)
        controls.update() // can settle the rotation once (from the camera's to the controls' angles)
        changes = 0
        for (let i = 0; i < 5; i++) controls.update() // the pointer is in the middle, no keys
        expect(changes).toBe(0)
        controls.moveForward = true
        controls.update()
        expect(changes).toBe(1)
        controls.moveForward = false
        changes = 0
        controls.pointerX = 200 // the pointer right of the middle: the camera turns
        controls.update()
        expect(changes).toBe(1)
    })
})

describe('PointerLockControls2', () => {
    test('mouse moves while disabled are dropped, also when the viewer does not update the controls meanwhile', () => {
        const doc = {addEventListener() {}, removeEventListener() {}}
        const cam = new PerspectiveCamera2('') as any
        const controls = new PointerLockControls2(cam, {ownerDocument: doc, addEventListener() {}, removeEventListener() {}} as any)
        controls.isLocked = true
        controls.enabled = false // as setInteractions(false) does; the viewer then skips update()
        controls.onMouseMove({movementX: 100, movementY: 0} as any)
        controls.enabled = true
        controls.update()
        expect(cam.quaternion.angleTo(new Quaternion())).toBe(0)
    })

    test('disabled controls do not apply mouse moves, also not later when enabled again', () => {
        const doc = {addEventListener() {}, removeEventListener() {}}
        const cam = new PerspectiveCamera2('') as any
        const controls = new PointerLockControls2(cam, {ownerDocument: doc, addEventListener() {}, removeEventListener() {}} as any)
        controls.isLocked = true
        controls.enabled = false
        controls.onMouseMove({movementX: 100, movementY: 0} as any)
        controls.update()
        expect(cam.quaternion.angleTo(new Quaternion())).toBe(0)
        controls.enabled = true
        controls.update()
        expect(cam.quaternion.angleTo(new Quaternion())).toBe(0)
    })

    test('walking (moveForward, moveRight) keeps the target straight ahead at the same distance: turning interactions off keeps the view', () => {
        const doc = {addEventListener() {}, removeEventListener() {}}
        const cam = new PerspectiveCamera2('') as any
        cam.setControlsCtor('lock', (object: any) => new PointerLockControls2(object, {ownerDocument: doc, addEventListener() {}, removeEventListener() {}} as any))
        cam.userData.autoLookAtTarget = true
        cam.userData.__isMainCamera = true
        cam.position.set(0, 0, 5)
        cam.target.set(0, 0, 0)
        cam.lookAt(cam.target)
        cam.controlsMode = 'lock'
        const controls = cam.controls as PointerLockControls2
        cam.updateMatrix()
        controls.moveForward(2)
        controls.moveRight(1)
        expect(cam.position.toArray().map((x: number) => +x.toFixed(6))).toEqual([1, 0, 3])
        expect(cam.target.toArray().map((x: number) => +x.toFixed(6))).toEqual([1, 0, -2]) // still 5 ahead of the camera
        const look = cam.getWorldDirection(new Vector3())
        cam.setInteractions(false, 'drag')
        cam.setDirty()
        expect(cam.getWorldDirection(new Vector3()).angleTo(look)).toBeLessThan(1e-6)
    })
    test('a view set from outside with the same target (setView, fitObject) gives the distance that walking keeps', () => {
        const doc = {addEventListener() {}, removeEventListener() {}}
        const cam = new PerspectiveCamera2('') as any
        cam.setControlsCtor('lock', (object: any) => new PointerLockControls2(object, {ownerDocument: doc, addEventListener() {}, removeEventListener() {}} as any))
        cam.userData.autoLookAtTarget = true
        cam.userData.__isMainCamera = true
        cam.position.set(0, 0, 5)
        cam.target.set(0, 0, 0)
        cam.lookAt(cam.target)
        cam.controlsMode = 'lock'
        const controls = cam.controls as PointerLockControls2
        controls.moveForward(1) // 5 ahead
        expect(cam.target.toArray().map((x: number) => +x.toFixed(6))).toEqual([0, 0, -1])
        // framed again at 10 from the same center (the target does not change)
        cam.setView(new CameraView('', new Vector3(0, 0, 9), new Vector3(0, 0, -1), new Quaternion()))
        cam.updateMatrixWorld()
        controls.moveForward(1)
        expect(cam.position.toArray().map((x: number) => +x.toFixed(6))).toEqual([0, 0, 8])
        expect(cam.target.toArray().map((x: number) => +x.toFixed(6))).toEqual([0, 0, -2]) // still 10 ahead
    })
})

describe('a turntable with locked controls (enabled = false, autoRotate) shares its target with the camera', () => {
    /** Controls with a target that turn the camera around it, as OrbitControls3 does */
    class OrbitLike extends EventDispatcher<any> {
        enabled = true
        autoRotate = false
        target = new Vector3()
        constructor(readonly object: PerspectiveCamera2) {
            super()
        }
        update() {
            if (this.autoRotate) this.object.position.sub(this.target).applyAxisAngle(new Vector3(0, 1, 0), 0.3).add(this.target)
            this.object.lookAt(this.target)
            this.dispatchEvent({type: 'change'})
        }
        dispose() {}
    }
    const turntable = (Cam: any) => {
        const cam = new Cam('')
        cam.setControlsCtor('orbitlike', (object: any) => new OrbitLike(object))
        cam.userData.autoLookAtTarget = true
        cam.userData.__isMainCamera = true
        cam.position.set(0, 0, 10)
        cam.target.set(1, 0, 0)
        cam.controlsMode = 'orbitlike'
        cam.setDirty()
        cam.controls.enabled = false
        return cam
    }

    test.each([['PerspectiveCamera2', PerspectiveCamera2], ['OrthographicCamera2', OrthographicCamera2]])('%s: turning keeps the target, and it is the pivot when unlocked', (_, Cam) => {
        const cam = turntable(Cam)
        cam.controls.autoRotate = true
        expect(cameraControlsActive(cam)).toBe(true)
        for (let i = 0; i < 4; i++) cam.controls.update()
        expect(cam.target.toArray()).toEqual([1, 0, 0])
        expect(cam.position.distanceTo(cam.target)).toBeCloseTo(Math.sqrt(101), 6)
        cam.controls.enabled = true
        cam.setDirty()
        expect(cam.controls.target.toArray()).toEqual([1, 0, 0])
    })

    test('a target set while it is locked (fitToView, another model) becomes the pivot', () => {
        const cam = turntable(PerspectiveCamera2)
        cam.controls.autoRotate = true
        cam.target.set(0, 2, 0)
        cam.setDirty()
        expect(cam.controls.target.toArray()).toEqual([0, 2, 0])
        cam.controls.update()
        expect(cam.target.toArray()).toEqual([0, 2, 0])
    })

    test('a target set while it is locked and still is the pivot when it starts to turn, or is unlocked', () => {
        for (const start of ['autoRotate', 'enabled']) {
            const cam = turntable(PerspectiveCamera2)
            cam.target.set(0, 2, 0)
            cam.setDirty()
            cam.controls[start] = true
            cam.controls.update()
            expect(cam.target.toArray(), start).toEqual([0, 2, 0])
            expect(cam.getWorldDirection(new Vector3()).angleTo(cam.target.clone().sub(cam.position)), start).toBeLessThan(1e-6)
        }
    })

    test('a target set on the locked controls themselves stays, also when the camera changes otherwise', () => {
        const cam = turntable(PerspectiveCamera2)
        cam.controls.target.set(0, 3, 0)
        cam.setDirty()
        expect(cam.controls.target.toArray()).toEqual([0, 3, 0])
        cam.controls.update() // called by the app: the camera's target is then ahead of it, not the pivot
        cam.setDirty()
        expect(cam.controls.target.toArray()).toEqual([0, 3, 0])
        cam.controls.autoRotate = true
        cam.controls.update()
        expect(cam.target.toArray()).toEqual([0, 3, 0])
    })

    test('without autoRotate, or while interactions are off, the camera looks at its target itself', () => {
        const cam = turntable(PerspectiveCamera2)
        const looks = (x: number) => {
            cam.target.set(x, 0, 0)
            cam.setDirty()
            expect(cam.controls.target.toArray()).toEqual([x, 0, 0]) // kept for when the controls are used again
            expect(cam.getWorldDirection(new Vector3()).angleTo(cam.target.clone().sub(cam.position))).toBeLessThan(1e-6)
        }
        expect(cameraControlsActive(cam)).toBe(false)
        looks(3)
        cam.controls.autoRotate = true
        cam.setInteractions(false, 'animation') // a camera animation of a page with a turntable
        expect(cameraControlsActive(cam)).toBe(false)
        looks(-4)
    })
})
