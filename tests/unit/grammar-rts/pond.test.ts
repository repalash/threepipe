import {describe, expect, it} from 'vitest'
import {Land} from '../../../examples/grammar-rts/field/land.ts'
import {fill, hollow, pond} from '../../../examples/grammar-rts/field/pond.ts'
import {GroundState} from '../../../examples/grammar-rts/field/state.ts'
import {course} from '../../../examples/grammar-rts/field/stream.ts'

const flat = () => new Land({size: 64, cell: 2, rolling: 0, hill: 0, terrace: 0, hollow: 0, sand: 0, rocky: 0, coast: null, made: null, relief: null} as any)

describe('grammar-rts: ponds and streams', () => {
    it('on level ground a pond is dug as it was painted, and its water stands just under its rim', () => {
        const land = flat(), state = new GroundState(land), p = pond([0, 0, 8, 0], 6, land)!, rim = land.height(0, 12)
        expect(p.deep).toBeGreaterThan(0.5)
        fill(p, state)
        expect(p.level).toBeLessThan(rim)
        expect(p.level).toBeGreaterThan(rim - 0.4)
        for (const [x, z] of [[0, 0], [4, 0], [8, 0]]) { expect(state.waterAt(x, z)).toBeCloseTo(p.level, 1); expect(land.height(x, z)).toBeLessThan(p.level - 0.4) }
        for (const [x, z] of [[0, 9], [-9, 0], [18, 0]]) expect(state.waterAt(x, z)).toBe(null)
    })
    it('a hollow that is there is filled up to where it would run over, and nothing is dug', () => {
        const land = flat(), state = new GroundState(land), n = land.side, half = 32
        expect(hollow(0, 0, land)).toBe(null)
        // a bowl 2 m deep whose rim is lower on one side: a gully that leads away, down and out of the land
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / Land.FINE - half, z = j / Land.FINE - half, d = Math.hypot(x, z); if (d < 10) land.samples[(j * n + i) * 2] -= 2 * (1 - (d / 10) ** 2); if (Math.abs(z) < 2 && x > 6) land.samples[(j * n + i) * 2] -= Math.max(0, 0.8 - Math.max(0, 9 - x)) + Math.max(0, x - 9) * 0.05 }
        const p = pond([3, 2], 4, land)!, deepest = land.height(0, 0), was = land.samples.slice()
        expect(p.deep).toBe(0)
        expect(p.level - deepest).toBeGreaterThan(0.8)
        // (not over the low side)
        expect(p.level).toBeLessThan(Math.max(...Array.from({length: 20}, (_, k) => land.height(8 + k, 0))) + 0.01)
        fill(p, state)
        expect(land.samples).toEqual(was)
        expect(state.waterAt(0, 0)).toBeCloseTo(p.level, 1)
        expect(state.waterAt(25, 25)).toBe(null)
    })
    it('a stream does not run over itself, goes down, and ends in the water it meets', () => {
        const down = (x: number, _z: number) => -x * 0.05, there = (x: number) => x > 20 ? -1.4 : null
        const loop = [0, 0, 6, 0, 10, 4, 6, 8, 2, 4, 6, -1, 12, -6, 18, -6], c = course(loop, 3, down, () => null)!, plain = course(loop, 3, down)!
        expect(c.long).toBeLessThan(plain.long * 0.75)
        for (let a = 0; a < c.points.length; a++) for (let b = a + 16; b < c.points.length; b++) expect(Math.hypot(c.points[a].x - c.points[b].x, c.points[a].z - c.points[b].z)).toBeGreaterThan(2)
        for (let k = 1; k < c.points.length; k++) expect(c.points[k].level).toBeLessThanOrEqual(c.points[k - 1].level)
        const into = course([0, 0, 10, 1, 18, 0, 26, 2, 40, 0], 3, down, there)!
        expect(into.points.at(-1)!.x).toBeLessThan(23)
        // (without a line that crosses anything it is the one it always was)
        expect(course([0, 0, 8, 2, 16, 0, 30, 3], 3, down, () => null)).toEqual(course([0, 0, 8, 2, 16, 0, 30, 3], 3, down))
    })
})

describe('a hollow with an uneven bed', () => {
    it('is one water over two low places, and stands as high as its lowest rim', () => {
        const n = 401, half = 50, samples = new Float32Array(n * n * 2)
        // two bowls side by side with a low sill between, on a slope that falls to one side
        const high = (x: number, z: number) => { const bowl = (a: number, d: number) => -d * Math.exp(-((x - a) ** 2 + z * z) / 14); return 4 + z * 0.05 + bowl(-3.5, 4) + bowl(3.5, 3.4) }
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) samples[(j * n + i) * 2] = high(i / 4 - half, j / 4 - half)
        const land = {side: n, samples, like: {size: 100}, height: high} as any, p = hollow(-3.5, 0, land)!
        expect(p).not.toBeNull()
        expect(p.level).toBeGreaterThan(2.6)
        expect(p.level).toBeLessThan(3.56)
        const w = p.rect[2] - p.rect[0] + 1, at = (x: number) => p.off[(Math.round(half * 4) - p.rect[1]) * w + Math.round((x + half) * 4) - p.rect[0]]
        expect(at(-3.5)).toBeLessThan(0)
        expect(at(3.5)).toBeLessThan(0)
        // on an open slope nothing holds it
        const slope = {...land, height: (x: number, z: number) => z * 0.2, samples: samples.map((_, k) => k % 2 ? 0 : (Math.floor(k / 2 / n) / 4 - half) * 0.2)}
        expect(hollow(0, 0, slope)).toBeNull()
    })
})
