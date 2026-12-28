import {Camera, Matrix4} from 'threepipe'

/**
 * Moves what a camera sees by a part of a pixel, for temporal anti-aliasing: over a few frames every pixel gets samples
 * from all over its area. The projection matrix is changed in place, not with `setViewOffset`: that updates the camera,
 * which would tell its listeners about a new projection in every frame.
 *
 * What works with the motion between two frames (motion vectors, the reprojection of the last frame) must not see the
 * jitter as motion: it takes {@link unjitteredProjection}.
 */
const jittered = new WeakMap<Camera, {plain: Matrix4, plainInverse: Matrix4, moved: Matrix4, on: boolean}>()

/**
 * @param camera
 * @param x - pixels to the right, -0.5 to 0.5
 * @param y - pixels up
 * @param width - of the render, in pixels
 * @param height
 */
export function jitterCamera(camera: Camera, x: number, y: number, width: number, height: number): void {
    let j = jittered.get(camera)
    if (j?.on) clearCameraJitter(camera)
    if (!j) jittered.set(camera, j = {plain: new Matrix4(), plainInverse: new Matrix4(), moved: new Matrix4(), on: false})
    const p = camera.projectionMatrix
    j.plain.copy(p)
    j.plainInverse.copy(camera.projectionMatrixInverse)
    // clip x += w * dx: a translation after the projection, right for perspective and orthographic
    const e = p.elements, dx = 2 * x / width, dy = 2 * y / height
    for (let c = 0; c < 4; c++) {
        e[c * 4] += e[c * 4 + 3] * dx
        e[c * 4 + 1] += e[c * 4 + 3] * dy
    }
    camera.projectionMatrixInverse.copy(p).invert()
    j.moved.copy(p)
    j.on = true
}

export function clearCameraJitter(camera: Camera): void {
    const j = jittered.get(camera)
    if (!j?.on) return
    j.on = false
    // the projection was updated since (the camera's near, far or fov changed): that is without a jitter already
    if (!camera.projectionMatrix.equals(j.moved)) return
    camera.projectionMatrix.copy(j.plain)
    camera.projectionMatrixInverse.copy(j.plainInverse)
}

/** The camera's projection matrix as it is without {@link jitterCamera}. Not a copy: do not change it. */
export function unjitteredProjection(camera: Camera): Matrix4 {
    const j = jittered.get(camera)
    return j?.on && camera.projectionMatrix.equals(j.moved) ? j.plain : camera.projectionMatrix
}

/** The Halton sequence: numbers in 0 to 1 that fill it evenly, however many are taken. `index` from 1 */
export function halton(index: number, base: number): number {
    let f = 1, r = 0
    for (let i = index; i > 0; i = Math.floor(i / base)) {
        f /= base
        r += f * (i % base)
    }
    return r
}
