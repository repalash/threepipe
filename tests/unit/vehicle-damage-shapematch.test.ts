/**
 * @threepipe/vehicle-damage core: matchShape, the rigid motion that best fits moved points to their rest positions (a rigid
 * part's pose in a crushed body; ported from the wreck-arena game's tests). The rest shape gives exactly no motion; a
 * rigid rotation and move are recovered; a crushed shape (one side pushed in) turns the fit toward the push; flat point
 * sets stay finite.
 */
import {describe, expect, test} from 'vitest'
import {matchShape, Quat} from '../../plugins/vehicle-damage/src'

// an engine-like block of points, 0.6 x 0.5 x 0.7 m, its centre at (0, 0.5, 1.4) in the car's frame
const rest: number[] = []
for (let x = -0.3; x <= 0.3001; x += 0.1) for (let y = 0.25; y <= 0.7501; y += 0.125) for (let z = 1.05; z <= 1.7501; z += 0.1) rest.push(x, y, z)
const R = Float32Array.from(rest)
const angleOf = (q: Quat) => 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI
const rotate = (q: Quat, v: [number, number, number]): [number, number, number] => {
    const {x, y, z, w} = q, [vx, vy, vz] = v
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx)
    return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)]
}

describe('vehicle-damage matchShape', () => {
    const c0 = {x: 0, y: 0, z: 0}, c = {x: 0, y: 0, z: 0}

    test('the rest shape gives no motion', () => {
        const q = {x: 0, y: 0, z: 0, w: 1}
        matchShape(R, R, q, c0, c)
        expect([q.x, q.y, q.z, q.w]).toEqual([0, 0, 0, 1])
        expect([c.x, c.y, c.z]).toEqual([c0.x, c0.y, c0.z])
    })

    test('a rigid motion is recovered', () => {
        // turned 25 degrees about an oblique axis and moved 0.2 m back
        const ax = [0.3, 0.9, -0.3], al = Math.hypot(...ax), a = 25 * Math.PI / 180
        const truth = {x: ax[0] / al * Math.sin(a / 2), y: ax[1] / al * Math.sin(a / 2), z: ax[2] / al * Math.sin(a / 2), w: Math.cos(a / 2)}
        const P = new Float32Array(R.length)
        const cx = 0, cy = 0.5, cz = 1.4
        for (let i = 0; i < R.length; i += 3) {
            const [x, y, z] = rotate(truth, [R[i] - cx, R[i + 1] - cy, R[i + 2] - cz])
            P[i] = x + cx; P[i + 1] = y + cy; P[i + 2] = z + cz - 0.2
        }
        const q = {x: 0, y: 0, z: 0, w: 1}
        matchShape(R, P, q, c0, c)
        const dot = Math.abs(q.x * truth.x + q.y * truth.y + q.z * truth.z + q.w * truth.w), err = 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI
        expect(err).toBeLessThan(0.01)
        expect(Math.abs(c.z - c0.z + 0.2)).toBeLessThan(1e-5)
    })

    test('a one-sided crush turns it toward the push', () => {
        // the +x side pushed back (toward -z) up to 0.075 m more than the -x side: the fit turns about +y by a positive
        // angle (a positive yaw takes +x points toward -z: x' = x cos + z sin, z' = -x sin + z cos)
        const P = Float32Array.from(R)
        for (let i = 0; i < P.length; i += 3) P[i + 2] -= 0.05 + 0.25 * Math.max(0, R[i])
        const q = {x: 0, y: 0, z: 0, w: 1}
        matchShape(R, P, q, c0, c)
        const yawDeg = 2 * Math.asin(q.y) * 180 / Math.PI
        expect(yawDeg).toBeGreaterThan(1)
        expect(Math.abs(q.x)).toBeLessThan(0.02)
        expect(Math.abs(q.z)).toBeLessThan(0.02)
        expect(c.z).toBeLessThan(c0.z)
    })

    test('a flat point set stays finite', () => {
        // all y equal, moved: finite, a unit quaternion
        const F = Float32Array.from(rest.map((v, i) => i % 3 === 1 ? 0.5 : v)), P = Float32Array.from(F)
        for (let i = 0; i < P.length; i += 3) P[i] += 0.1 * P[i + 2]
        const q = {x: 0, y: 0, z: 0, w: 1}
        matchShape(F, P, q, c0, c)
        expect(Number.isFinite(angleOf(q))).toBe(true)
        expect(Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1)).toBeLessThan(1e-9)
    })
})
