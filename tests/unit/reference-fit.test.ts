import {describe, expect, test} from 'vitest'
import {PerspectiveCamera, Vector3, Vector3Tuple} from 'threepipe'
import {fitParameters} from '../../examples/reference-fit/optimize'
import {fitCamera, Landmark, Pose} from '../../examples/reference-fit/camera-fit'

const size = {width: 600, height: 450}
const seed: Pose = {position: [0, 0, 6], rotation: [0, 0, 0], fov: 34}
const camera = new PerspectiveCamera(26, 4 / 3)
camera.position.set(2.2, 1, 5.6)
camera.lookAt(0.1, 0.1, 0)
camera.rotateZ(0.14)
camera.updateMatrixWorld()
const points: Landmark[] = Array.from({length: 20}, (_, i) => {
    const world: Vector3Tuple = [i % 5 / 2 - 1, Math.floor(i / 5) / 2 - 0.75, Math.sin(i) * 0.5]
    const p = new Vector3(...world).project(camera)
    return {world, pixel: [(1 + p.x) * 300, (1 - p.y) * 225]}
})

describe('reference fit', () => {
    test('recovers translation, roll and unknown FOV against independent Three projections', () => {
        const fit = fitCamera(points, seed, size, {fitFov: true})
        expect(fit.rms).toBeLessThan(1e-5)
        expect(fit.pose.fov).toBeCloseTo(26, 5)
        expect(new Vector3(...fit.pose.position).distanceTo(camera.position)).toBeLessThan(1e-5)
    })
    test('limits influence of a bad click with a known lens', () => {
        const bad: Landmark = {...points[0], pixel: [0, 0]}
        const fit = fitCamera([bad, ...points.slice(1)], {...seed, fov: 26}, size, {huber: 1})
        expect(fit.pose.fov).toBe(26)
        expect(fit.errors[0]).toBeGreaterThan(100)
        expect(Math.max(...fit.errors.slice(1))).toBeLessThan(1)
    })
    test('refuses degenerate and behind-camera inputs', () => {
        expect(() => fitCamera([], seed, size)).toThrow(/six/)
        expect(() => fitCamera(Array(8).fill(points[0]), seed, size)).toThrow(/Spread/)
        expect(() => fitCamera(points, {...seed, position: [0, 0, -5]}, size)).toThrow(/behind/)
        expect(() => fitCamera(points.map(p => ({...p, world: [p.world[0], p.world[1], 0]})), seed, size, {fitFov: true})).toThrow(/Lock/)
    })
})

test('model search improves two parameters while respecting bounds and preserving the starting recipe', async() => {
    const start = {a: 0, b: 1}
    const result = await fitParameters(start, {a: [-1, 1], b: [0, 2]}, async({a, b}) => (a + 0.34) ** 2 + (b - 1.72) ** 2)
    expect(result.loss).toBeLessThan(0.001)
    expect(result.history.every(({candidate: {a, b}}) => Math.abs(a) <= 1 && b >= 0 && b <= 2)).toBe(true)
    expect(start).toEqual({a: 0, b: 1})
    await expect(fitParameters(start, {a: [1, 2], b: [0, 2]}, async() => 0)).rejects.toThrow(/range/)
})

test('bounded search can reach the opposite endpoint from a boundary', async() => {
    for (const a of [0, 1]) {
        const fit = await fitParameters({a}, {a: [0, 1]}, async p => (p.a - (1 - a)) ** 2)
        expect(fit.best.a).toBe(1 - a)
        expect(fit.loss).toBe(0)
    }
})

test('a constant shift in loss cannot stop either search loop', async() => {
    for (const offset of [-2, -1, -0.6, 0]) {
        const result = await fitParameters({a: 0}, {a: [0, 1]}, async({a}) => (a - 1) ** 2 + offset, 1)
        expect(result.best.a).toBe(1)
        expect(result.loss).toBe(offset)
    }
})
