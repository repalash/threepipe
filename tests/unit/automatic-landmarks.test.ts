import {describe, expect, test} from 'vitest'
import {Vector3Tuple} from 'threepipe'
import {Pose, project} from '../../examples/reference-fit/camera-fit'
import {findLandmarks, Match} from '../../examples/automatic-landmarks/match'
import {robustCamera} from '../../examples/automatic-landmarks/consensus'

const size = {width: 240, height: 180}
const initial: Pose = {position: [0, 0, 6], rotation: [0, 0, 0], fov: 40}
const truth: Pose = {position: [0.2, 0.1, 5.8], rotation: [-0.02, 0.03, 0.01], fov: 40}

function observations() {
    const points = Array.from({length: 50}, (_, i): Vector3Tuple => [i % 10 * 0.4 - 1.8, Math.floor(i / 10) * 0.65 - 1.3, Math.sin(i)])
    const pixels = project(points, truth, size)
    const sources = project(points, initial, size)
    return points.map((world, i): Match => ({world, source: sources[i], pixel: pixels[i], weight: 0.9}))
}

describe('automatic landmarks', () => {
    test('finds translations without target depth or labels and backprojects to the model', () => {
        const n = size.width * size.height
        const data = new Uint8Array(n * 4)
        let seed = 76
        for (let i = 0; i < n; i++) {
            seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
            data.fill(seed >>> 24, 4 * i, 4 * i + 3)
            data[4 * i + 3] = 255
        }
        const model = {...size, data, mask: new Uint8Array(n).fill(1), depth: new Float32Array(n).fill(0.25)}
        const target = {...size, data: new Uint8Array(n * 4)}
        expect(findLandmarks(model, target, initial, 1, 21)).toEqual([])
        const shift = (4 * size.width + 8) * 4
        target.data.set(data.subarray(0, data.length - shift), shift)
        const pairs = findLandmarks(model, target, initial, 1, 21)
        expect(pairs.length).toBeGreaterThan(12)
        for (const p of pairs) {
            expect(p.world[2]).toBeCloseTo(0)
            const [uv] = project([p.world], initial, size)
            expect(uv[0]).toBeCloseTo(p.source[0])
            expect(uv[1]).toBeCloseTo(p.source[1])
            expect(p.weight).toBeGreaterThan(0)
            expect(p.weight).toBeLessThanOrEqual(1)
        }
        const correct = pairs.filter(p => Math.hypot(p.pixel[0] - p.source[0] - 8, p.pixel[1] - p.source[1] - 4) < 0.5)
        expect(correct.length / pairs.length).toBeGreaterThan(0.95)
        expect(() => findLandmarks({...model, depth: undefined}, target, initial, 1, 21)).toThrow(/depth/)
    })

    test('discards confident wrong pairs before returning the camera', () => {
        const pairs = observations()
        for (let i = 0; i < 15; i++) pairs[i].pixel = pairs[i].pixel.map(p => p + 30) as [number, number]
        const fit = robustCamera(pairs, initial, size)
        if (fit.status !== 'matched') throw new Error(fit.reason)
        expect(fit.landmarks).toHaveLength(35)
        expect(fit.landmarks.every(p => !pairs.slice(0, 15).includes(p))).toBe(true)
        expect(fit.rms).toBeLessThan(0.01)
        for (let i = 0; i < 3; i++) {
            expect(fit.pose.position[i]).toBeCloseTo(truth.position[i], 3)
            expect(fit.pose.rotation[i]).toBeCloseTo(truth.rotation[i], 3)
        }
    })

    test('refuses insufficient, duplicate, weak, inconsistent and concentrated support without exposing a pose', () => {
        const pairs = observations()
        for (const set of [
            pairs.slice(0, 11), Array(30).fill(pairs[0]),
            pairs.map(p => ({...p, weight: 0.4})),
            pairs.map((p, i) => ({...p, pixel: pairs[(i * 17) % pairs.length].pixel})),
            pairs.map((p, i): Match => ({...p, pixel: [5 + 4 * i, 100]})),
        ]) {
            const result = robustCamera(set, initial, size)
            expect(result.status).toBe('not enough to go on')
            expect(result).not.toHaveProperty('pose')
        }
    })
})
