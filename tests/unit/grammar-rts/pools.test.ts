/** Water that comes where one digs (examples/grammar-rts/field/pools.ts): how high it stands, what becomes of it, and the ground without it. */
import {describe, expect, it} from 'vitest'
import {Land} from '../../../examples/grammar-rts/field/land.ts'
import {Pools} from '../../../examples/grammar-rts/field/pools.ts'
import {GroundState} from '../../../examples/grammar-rts/field/state.ts'
import {waterUniforms} from '../../../examples/grammar-rts/field/water.ts'

const land = () => new Land({size: 64, cell: 2, rolling: 0, hill: 0, terrace: 0, hollow: 0, sand: 0, rocky: 0, coast: null, made: null, relief: null} as any)
const dig = (l: Land, x: number, z: number, deep: number, r: number) => { const n = l.side; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const d = Math.hypot(i / Land.FINE - 32 - x, j / Land.FINE - 32 - z); if (d < r) l.samples[(j * n + i) * 2] -= deep * (1 - (d / r) ** 2) } }
const all = (s: GroundState, l: Land) => [s.data.slice(), s.highs.slice(), l.sand.slice()]

describe('water where one digs', () => {
    it('stands under the rim, on sand; none in a shallow dip; and gone again the ground is just as it was', () => {
        const l = land(), s = new GroundState(l), p = new Pools(waterUniforms())
        dig(l, 0, 0, 3, 7)
        dig(l, 20, 0, 0.8, 5)
        const was = all(s, l), rim = l.height(0, 12)
        expect(p.set([[0, 0], [20, 0]], s)).not.toBeNull()
        expect(p.root.children.length).toBe(1)
        const high = s.waterAt(0, 0)!
        expect(high).toBeLessThan(rim - 0.25)
        expect(high).toBeGreaterThan(rim - 1.6)
        expect(s.waterAt(20, 0)).toBeNull()
        expect(l.sand[(32 * 4) * l.side + 32 * 4]).toBeGreaterThan(0.5)
        // (drained and set again it is the same one, not a new one)
        const mesh = p.root.children[0]
        p.drain(s)
        expect(all(s, l)).toEqual(was)
        p.set([[0, 0]], s)
        expect(p.root.children).toEqual([mesh])
        expect(s.waterAt(0, 0)).toBeCloseTo(high, 2)
        p.set([], s)
        expect(p.root.children.length).toBe(0)
        expect(all(s, l)).toEqual(was)
    })
    it('the ground under it may be made another while it is off, and its marks lie on that', () => {
        const l = land(), s = new GroundState(l), p = new Pools(waterUniforms())
        dig(l, 0, 0, 3, 7)
        p.set([[0, 0]], s)
        const k = (x: number) => 128 * l.side + 128 + x * 4, wet = [s.waterAt(0, 0), l.sand[k(0)]]
        p.drain(s)
        l.sand[k(0)] = -7; l.sand[k(20)] = 0.7
        p.lay(s)
        expect([s.waterAt(0, 0), l.sand[k(0)]]).toEqual(wet)
        p.set([], s)
        expect(l.sand[k(0)]).toBe(-7)
        expect(l.sand[k(20)]).toBeCloseTo(0.7)
    })
    it('two that meet are one, and it goes when it is filled in', () => {
        const l = land(), s = new GroundState(l), p = new Pools(waterUniforms())
        dig(l, -4, 0, 3, 6)
        dig(l, 4, 0, 3, 6)
        p.set([[-4, 0], [4, 0]], s)
        expect(p.root.children.length).toBe(1)
        expect(s.waterAt(-4, 0)).toBeCloseTo(s.waterAt(4, 0)!, 2)
        dig(l, -4, 0, -3, 6)
        dig(l, 4, 0, -3, 6)
        p.set([[-4, 0], [4, 0]], s)
        expect(p.some).toBe(false)
        expect(s.waterAt(0, 0)).toBeNull()
    })
    it('it rises to where it stands, softly', () => {
        const l = land(), s = new GroundState(l), p = new Pools(waterUniforms())
        dig(l, 0, 0, 3, 7)
        p.set([[0, 0]], s)
        const y = () => p.root.children[0].position.y, from = y()
        let last = from, n = 0
        while (p.step(1 / 60) && n++ < 600) { expect(y()).toBeGreaterThanOrEqual(last); last = y() }
        expect(from).toBeLessThan(-1)
        expect(n).toBeGreaterThan(30)
        expect(y()).toBeLessThan(0.1)
    })
})
