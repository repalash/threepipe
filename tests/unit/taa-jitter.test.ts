/**
 * TemporalAAPlugin moves the main camera by a part of a pixel in each frame it smooths. The motion vectors and the
 * reprojection must not see that as motion, and the camera must be as before after the render.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {clearCameraJitter, halton, jitterCamera, unjitteredProjection} from '../../plugins/webgi-plugins/src/utils/cameraJitter'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

const cameras = () => {
    const perspective = new tp.PerspectiveCamera(50, 2, 0.1, 100), orthographic = new tp.OrthographicCamera(-4, 4, 2, -2, 0.1, 100)
    for (const c of [perspective, orthographic]) c.updateProjectionMatrix()
    return {perspective, orthographic}
}

describe('camera jitter', () => {
    test('moves every point by the same part of a pixel, near and far, in both kinds of camera', () => {
        for (const [name, camera] of Object.entries(cameras())) {
            const points = [[0, 0, -1], [0.4, -0.2, -3], [-1.5, 1, -60]].map(p => new tp.Vector3(...p as [number, number, number]))
            const before = points.map(p => p.clone().applyMatrix4(camera.projectionMatrix))
            jitterCamera(camera, 0.25, -0.5, 800, 400)
            for (let i = 0; i < points.length; i++) {
                const p = points[i], moved = p.clone().applyMatrix4(camera.projectionMatrix)
                // from -1..1 to pixels; the sign is the same for every point, so the picture only shifts
                expect(Math.abs((moved.x - before[i].x) * 400), name).toBeCloseTo(0.25, 4)
                expect(Math.abs((moved.y - before[i].y) * 200), name).toBeCloseTo(0.5, 4)
                expect(moved.z, name).toBeCloseTo(before[i].z, 6)
                const back = moved.clone().applyMatrix4(camera.projectionMatrixInverse)
                expect(back.distanceTo(p), name + ': the inverse is the jittered one’s').toBeLessThan(1e-2)
            }
            clearCameraJitter(camera)
        }
    })

    test('the plain projection can be read while jittered, and is back afterwards', () => {
        const {perspective: camera} = cameras(), plain = camera.projectionMatrix.clone(), inverse = camera.projectionMatrixInverse.clone()
        expect(unjitteredProjection(camera).equals(plain)).toBe(true)
        jitterCamera(camera, 0.3, 0.1, 800, 400)
        expect(camera.projectionMatrix.equals(plain)).toBe(false)
        expect(unjitteredProjection(camera).equals(plain)).toBe(true)
        // twice in a row does not add up
        jitterCamera(camera, 0.3, 0.1, 800, 400)
        clearCameraJitter(camera)
        expect(camera.projectionMatrix.equals(plain)).toBe(true)
        expect(camera.projectionMatrixInverse.equals(inverse)).toBe(true)
    })

    test('a projection updated while jittered is kept', () => {
        const {perspective: camera} = cameras()
        jitterCamera(camera, 0.3, 0.1, 800, 400)
        camera.fov = 30
        camera.updateProjectionMatrix()
        const updated = camera.projectionMatrix.clone()
        expect(unjitteredProjection(camera).equals(updated)).toBe(true)
        clearCameraJitter(camera)
        expect(camera.projectionMatrix.equals(updated)).toBe(true)
    })

    test('does not tell the camera’s listeners about a new projection', () => {
        const camera = new tp.PerspectiveCamera2('', {clientWidth: 800, clientHeight: 400} as HTMLCanvasElement)
        const setDirty = vi.spyOn(camera, 'setDirty')
        jitterCamera(camera, 0.3, 0.1, 800, 400)
        clearCameraJitter(camera)
        expect(setDirty).not.toHaveBeenCalled()
    })

    test('the samples lie evenly around the middle of the pixel', () => {
        const n = 8, at = Array.from({length: n}, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5])
        for (const [x, y] of at) for (const v of [x, y]) { expect(v).toBeGreaterThanOrEqual(-0.5); expect(v).toBeLessThan(0.5) }
        expect(new Set(at.map(String)).size).toBe(n)
        expect(Math.abs(at.reduce((s, [x]) => s + x, 0) / n)).toBeLessThan(0.07)
        expect(Math.abs(at.reduce((s, [, y]) => s + y, 0) / n)).toBeLessThan(0.07)
    })
})
