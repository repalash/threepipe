import type {ICamera} from '../ICamera'

/**
 * Whether {@link ICamera.setDirty} turns the camera to its target: with `autoLookAtTarget`, unless the camera's controls
 * take the target instead (controls with a target) or turn the camera themselves while the user can use them (controls
 * without a target: first person, pointer lock, device orientation). Code that moves the target and needs the camera
 * to face it calls `lookAt` itself when this is false.
 */
export function cameraLooksAtTargetOnDirty(camera: ICamera): boolean {
    const controls = camera.controls
    if (controls && controls.enabled !== false) {
        if (controls.target) {
            if (camera.target !== controls.target) return false // setDirty gives the target to the controls
        } else if (camera.canUserInteract) return false // the controls turn the camera
    }
    return !!camera.userData.autoLookAtTarget
}
