import {ICamera, OrbitControls3, Vector3} from 'threepipe'
import type {CameraViewPlugin, PickingPlugin, ThreeViewer} from 'threepipe'

/**
 * What a fly speed of 1 means ({@link EditorCameraFlyState.speedUnit}):
 * - `scene`: the distance from the camera to its target each second, kept between {@link EditorCameraFlyState.speedBounds}
 *   of the radius of the model (by default 2% and 100%): it slows near the target but does not stop, and it is never
 *   faster than the size of the model
 * - `distance`: the distance from the camera to its target, each second (for an orthographic camera, the height of the view)
 * - `world`: 60 world units each second (1 unit per frame at 60 fps, as in the blueprint editor)
 */
export type EditorCameraFlyUnit = 'distance' | 'scene' | 'world'

/** The keys of the fly, as `KeyboardEvent.code` (places on the keyboard, so W A S D are the same keys on AZERTY) */
export const FlyKeys = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE'] as const

/** The left mouse button in {@link EditorCameraFlyState.keys}: with a selection, the keys fly only while it is held */
export const FlyMouseButton = 'Mouse0'

export interface EditorCameraFlyState {
    viewer: ThreeViewer
    /** The editor camera that flies */
    camera: ICamera
    /** The held keys ({@link FlyKeys}, and {@link FlyMouseButton} for the left button) */
    keys: ReadonlySet<string>
    /** Shift held: 4 times faster */
    shift: boolean
    /** Alt (Option) held: 4 times slower */
    alt: boolean
    speed: number
    speedUnit: EditorCameraFlyUnit
    /** The target moves with the camera in a diagonal move, so the view does not turn. Off: as in the blueprint editor. */
    steady: boolean
    /** The time of this frame, in seconds */
    dt: number
    /** The radius of the bounds of the model, for the `scene` unit */
    sceneRadius?: () => number
    /** For the `scene` unit: the lowest and the highest speed, as parts of the radius of the model (default `[0.02, 1]`) */
    speedBounds?: readonly [number, number]
}

/**
 * Moves the editor camera with the held keys, once per frame: W / S forward and back, A / D to the sides, Q / E down
 * and up, in the frame of the camera. Shift is 4 times faster, Alt 4 times slower. With a selection, the keys fly only
 * while the left button is held (else W, E, R, Q are the keys of the gizmo). It does nothing while a camera view animates,
 * or when the orbit controls are off or cannot pan.
 *
 * A move forward brings the camera to its target; at the closest distance (`minDistance`), the target moves on with it
 * (`autoPushTarget`). An orthographic camera zooms on W / S (its distance does not change the view).
 *
 * From the camera controller of the blueprint editor (threepipe-blueprint-editor, `EditorCameraController.ts`).
 * @returns whether the camera moved
 */
export function editorCameraFly(s: EditorCameraFlyState): boolean {
    const {viewer, camera, keys} = s
    if (viewer.getPlugin<CameraViewPlugin>('CameraViews')?.animating) return false
    const selected = viewer.getPlugin<PickingPlugin>('PickingPlugin')?.getSelectedObject()
    if (selected && !keys.has(FlyMouseButton)) return false

    const controls = camera.controls as OrbitControls3 | undefined
    if (!controls || !controls.enablePan || !controls.enabled) return false

    const fwd = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0)
    const side = (keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0)
    const vert = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0)
    if (!fwd && !side && !vert) return false

    const ortho = !!(camera as any).isOrthographicCamera
    let movementSpeed = s.speed * s.dt
    if (s.shift) movementSpeed *= 4
    if (s.alt) movementSpeed *= 0.25
    if (s.speedUnit === 'world') movementSpeed *= 60
    else {
        const distance = ortho ? viewHeight(camera) : camera.position.distanceTo(camera.target)
        if (s.speedUnit === 'scene') {
            // an empty scene (an empty box has a radius of -1): 1
            const radius = Math.max(s.sceneRadius?.() ?? 0, 0) || 1
            const [low, high] = s.speedBounds ?? [0.02, 1]
            movementSpeed *= Math.min(Math.max(distance, low * radius), high * radius)
        } else movementSpeed *= Math.max(distance, controls.minDistance || 0)
    }
    if (!(movementSpeed > 0)) return false

    // the camera's local coordinate system. `right` is the camera's left (up × forward): A moves along it, D against it
    const forward = new Vector3()
    const right = new Vector3()
    const up = new Vector3(0, 1, 0)
    camera.getWorldDirection(forward)
    forward.normalize()
    right.crossVectors(up, forward)
    right.normalize()
    // up again, at right angles to the other two
    up.crossVectors(forward, right)
    up.normalize()

    // an orthographic camera zooms on W / S: its distance does not change the view
    if (ortho && fwd) {
        // the height of the view changes by about the move (exp: a long frame never makes it negative)
        const zoom = camera.zoom * Math.exp(fwd * movementSpeed / viewHeight(camera))
        camera.zoom = Math.min(Math.max(zoom, controls.minZoom ?? 0), controls.maxZoom ?? Infinity)
        camera.updateProjectionMatrix()
    }
    const ahead = ortho ? 0 : fwd

    const deltaPosition = new Vector3()
        .addScaledVector(forward, ahead)
        .addScaledVector(right, side)
        .addScaledVector(up, vert)
    const lateral = new Vector3()
        .addScaledVector(right, side)
        .addScaledVector(up, vert)
    // where the target goes when the camera pushes it (forward, and to the sides)
    const deltaTarget2 = new Vector3()
        .addScaledVector(forward, Math.max(ahead, 0))
        .add(lateral)

    deltaPosition.normalize().multiplyScalar(movementSpeed)
    let deltaTarget: Vector3
    if (s.steady) {
        // the sideways part of the camera's move: the camera and the target move the same, so the view does not turn
        deltaTarget = lateral.lengthSq() ? deltaPosition.clone().addScaledVector(forward, -deltaPosition.dot(forward)) : new Vector3()
        deltaTarget2.copy(deltaPosition).addScaledVector(forward, Math.min(deltaPosition.dot(forward), 0) * -1)
    } else {
        deltaTarget2.normalize().multiplyScalar(movementSpeed)
        deltaTarget = lateral.normalize().multiplyScalar(movementSpeed)
    }
    // move the camera and the target
    camera.position.add(deltaPosition)
    camera.target.add(deltaTarget)

    const dir = camera.position.clone().sub(camera.target)
    const neg = dir.dot(forward) > 0
    // minDistance
    if (neg || dir.length() - deltaTarget.length() < controls.minDistance) {
        if (controls.autoPushTarget) {
            camera.target.sub(deltaTarget).add(deltaTarget2)
        } else {
            // not too close when the target does not move
            camera.position.copy(camera.target.clone().add(dir.clone().normalize().multiplyScalar(controls.minDistance)))
        }
    }
    camera.setDirty({change: 'transform'})
    return true
}

/** The height of the view of an orthographic camera, in world units (`frustumSize` or its top and bottom, over its zoom) */
export function viewHeight(camera: ICamera): number {
    const c = camera as any
    const height = c.frustumSize || (c.top - c.bottom) || 1
    return height / (camera.zoom || 1)
}
