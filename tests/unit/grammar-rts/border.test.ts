/** The border of two ground materials (examples/grammar-rts/field/border.ts): a clean line through cells of any size. */
import {describe, expect, test} from 'vitest'
import {both, box, circle, Shares, way, without} from '../../../examples/grammar-rts/field/border.js'

const N = 12, C = 2, of = (f: (x: number, z: number) => number) => new Shares(Array.from({length: N * N}, (_, k) => f(k % N, Math.floor(k / N))), N, C)
/** where the border crosses, going along x at z */
const cross = (s: Shares, z: number) => { let a = 0, b = N * C; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (s.at(m, z)[0] > 0.5) a = m; else b = m } return a }

describe('the border', () => {
    test('a row of cells: a straight line between them, and metres to it', () => {
        const s = of(x => x < 6 ? 1 : 0)
        for (const z of [3, 8.7, 15]) expect(cross(s, z)).toBeCloseTo(12, 5)
        expect(s.at(12.5, 9)[1]).toBeCloseTo(-0.5, 1)
        expect(s.at(11, 9)[1]).toBeCloseTo(1, 0)
    })
    test('a diagonal of cells is a diagonal line, not a staircase', () => {
        const s = of((x, z) => x + z < 11 ? 1 : 0), at = [8, 9, 10, 11, 12, 13, 14].map(z => cross(s, z) + z), middle = at.reduce((a, b) => a + b) / at.length
        for (const v of at) expect(Math.abs(v - middle)).toBeLessThan(0.1)
    })
    test('exact shapes: metres to their outline, joined and cut by those', () => {
        const c = circle(10, 10, 4)
        for (let a = 0; a < 6; a += 0.7) expect(c(10 + 4 * Math.cos(a), 10 + 4 * Math.sin(a))).toBeCloseTo(0, 9)
        expect(c(10, 13)).toBeCloseTo(1, 9)
        expect(box(0, 0, 4, 2)(0, 0)).toBe(1)
        expect(box(0, 0, 4, 2)(5, 5)).toBeCloseTo(-5, 9)
        expect(way([[0, 0], [10, 0]], 2)(5, 0.25)).toBeCloseTo(0.75, 9)
        const ring = without(circle(0, 0, 5), circle(0, 0, 3)), two = both(circle(0, 0, 1), circle(5, 0, 1))
        expect([ring(4, 0), ring(0, 0), ring(6, 0)].map(Math.sign)).toEqual([1, -1, -1])
        expect([two(0, 0), two(5, 0), two(2.5, 0)].map(Math.sign)).toEqual([1, 1, -1])
    })
    test('a cell with half of each moves the line within it', () => {
        const at = [0, 0.5, 1].map(v => cross(of(x => x < 6 ? 1 : x === 6 ? v : 0), 12))
        expect(at[1]).toBeGreaterThan(at[0] + 0.5)
        expect(at[2]).toBeGreaterThan(at[1] + 0.5)
        expect(at[2]).toBeCloseTo(14, 5)
    })
})
