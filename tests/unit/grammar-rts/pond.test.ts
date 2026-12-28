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
        // a bowl 2 m deep whose rim is lower on one side
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / Land.FINE - half, z = j / Land.FINE - half, d = Math.hypot(x, z); if (d < 10) land.samples[(j * n + i) * 2] -= 2 * (1 - (d / 10) ** 2); if (Math.abs(z) < 2 && x > 6 && x < 20) land.samples[(j * n + i) * 2] -= Math.max(0, 0.8 - Math.max(0, 9 - x)) }
        const p = pond([3, 2], 4, land)!, deepest = land.height(0, 0), was = land.samples.slice()
        expect(p.deep).toBe(0)
        expect(p.level - deepest).toBeGreaterThan(0.8)
        // (not over the low side)
        expect(p.level).toBeLessThan(land.height(12, 0) + 0.01)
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
