import type {ICamera} from '../ICamera'

/**
 * Whether the controls of the camera are in use: enabled, or a turntable (`autoRotate`) that the user cannot move
 * (`controls.enabled = false`), which keeps turning. The viewer updates such controls after each frame, and the camera
 * and the controls share their target. Not while interactions are off (`setInteractions(false)`, a camera animation).
 */
export function cameraControlsActive(camera: ICamera): boolean {
    const controls = camera.controls
    return !!controls && (controls.enabled !== false || !!controls.autoRotate && camera.canUserInteract)
}

/**
 * Whether {@link ICamera.setDirty} turns the camera to its target: with `autoLookAtTarget`, unless the camera's controls
 * take the target instead (controls with a target) or turn the camera themselves while the user can use them (controls
 * without a target: first person, pointer lock, device orientation). Code that moves the target and needs the camera
 * to face it calls `lookAt` itself when this is false.
 */
export function cameraLooksAtTargetOnDirty(camera: ICamera): boolean {
    const controls = camera.controls
    if (controls && cameraControlsActive(camera)) {
        if (controls.target) {
            if (camera.target !== controls.target) return false // setDirty gives the target to the controls
        } else if (camera.canUserInteract) return false // the controls turn the camera
    }
    return !!camera.userData.autoLookAtTarget
}
