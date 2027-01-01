/** The eye stays out of things (examples/grammar-rts/board/clear.ts) */
import {expect, test} from 'vitest'
import {AIR, clearOf} from '../../../examples/grammar-rts/board/clear.js'

const house = {x0: -4, x1: 4, y0: -1, y1: 6, z0: -3, z1: 3}, way = (pitch: number): [number, number, number] => [0, Math.sin(pitch), -Math.cos(pitch)]
const inside = (b: typeof house, x: number, y: number, z: number) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && z > b.z0 && z < b.z1
test('where nothing stands it is as near as asked for', () => {
    expect(clearOf([], 0, 0, 0, way(0.6), 5)).toBe(5)
    expect(clearOf([house], 30, 0, 0, way(0.6), 5)).toBe(5)
    // (over a roof, or far enough off: nothing is changed)
    expect(clearOf([house], 0, 0, 0, way(0.6), 20)).toBe(20)
})
test('looking at the middle of a house it backs out of it, and out of the next one behind', () => {
    for (const pitch of [0.16, 0.4, 0.8, 1.4]) {
        const w = way(pitch), d = clearOf([house], 0, 0, 0, w, 5), next = {...house, z0: -12, z1: -5}, both = clearOf([next, house], 0, 0, 0, w, 5)
        expect(inside(house, 0, w[1] * d, w[2] * d)).toBe(false)
        expect(d).toBeLessThan(6 + AIR + 6)
        expect(both).toBeGreaterThanOrEqual(d)
        for (const b of [house, next]) expect(inside(b, 0, w[1] * both, w[2] * both)).toBe(false)
    }
})
test('under a crown it stays under it, if there is room', () => {
    const crown = {x0: -3, x1: 3, y0: 3.5, y1: 9, z0: -12, z1: 1}, w = way(0.66)
    expect(clearOf([crown], 0, 0, 0, w, 6.5, 5)).toBeGreaterThan(5)
    expect(clearOf([crown], 0, 0, 0, w, 6.5, 5)).toBeLessThan(6.5)
    // (no room there: out over it)
    expect(clearOf([crown], 0, 0, 0, w, 6.5, 6.2)).toBeGreaterThan(6.5)
})
