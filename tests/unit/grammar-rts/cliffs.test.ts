/** Rocky ground: water at work on a relief, the blocks that stand in it (examples/grammar-rts/field/erosion.ts, block.ts, cliffs.ts). */
import {describe, expect, test} from 'vitest'
import {block} from '../../../examples/grammar-rts/field/block.js'
import {CLIFF, quarry, Relief} from '../../../examples/grammar-rts/field/cliffs.js'
import {erode} from '../../../examples/grammar-rts/field/erosion.js'

describe('erosion', () => {
    const n = 65, slope = () => Float32Array.from({length: n * n}, (_, k) => /* (level at its foot) */ 1.1 * Math.max(0, Math.floor(k / n) / n - 0.35) + 0.03 * Math.sin(k % n * 0.7) + 0.05)
    test('carries earth from where it is steep, makes none and loses only what drops still carry; the same each time', () => {
        const a = slope(), was = a.reduce((s, v) => s + v, 0), moved = erode(a, n, {drops: 4000}, 3), b = slope()
        erode(b, n, {drops: 4000}, 3)
        expect([...b]).toEqual([...a])
        expect(a.every(Number.isFinite)).toBe(true)
        const taken = moved.reduce((s, v) => s + Math.min(0, v), 0), left = moved.reduce((s, v) => s + Math.max(0, v), 0), now = a.reduce((s, v) => s + v, 0)
        expect(taken).toBeLessThan(-0.5)
        expect(left).toBeGreaterThan(0.1)
        expect(now).toBeLessThanOrEqual(was + 1e-3)
        expect(Math.min(...a)).toBeGreaterThanOrEqual(-1e-6)
    })
    test('what is hard withstands', () => { const a = slope(), was = slope(); erode(a, n, {drops: 1500, deposit: 0}, 3, () => 1); expect(Math.max(...a.map((v, k) => was[k] - v))).toBeLessThan(1e-6) })
})

describe('a block', () => {
    test('is one closed convex body, its faces looking out', () => {
        for (const seed of [17, 30, 43, 211]) {
            const g = block(seed), p = g.attributes.position, n = g.attributes.normal, count = p.count
            expect(count % 3).toBe(0)
            expect(count / 3).toBeLessThan(420)
            const edges = new Map<string, number>(), key = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 2e3)).join()
            for (let i = 0; i < count; i += 3) {
                const d = p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i)
                expect(d).toBeGreaterThan(0)
                // nothing of it lies before any of its faces
                for (let k = 0; k < count; k += 7) expect(p.getX(k) * n.getX(i) + p.getY(k) * n.getY(i) + p.getZ(k) * n.getZ(i)).toBeLessThan(d + 1e-4)
                for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const e = [key(i + a), key(i + b)].sort().join('|'); edges.set(e, (edges.get(e) ?? 0) + 1) }
            }
            expect([...edges.entries()].filter(([e, c]) => e.split('|')[0] !== e.split('|')[1] && c % 2).length / edges.size).toBeLessThan(0.02)
        }
    })
})

describe('a rocky coast', () => {
    const relief = new Relief(128, CLIFF, -30), all = quarry(relief, [-50, -44, 50, 14])
    test('goes from under the sea to as high as it says; grass only where it is level', () => {
        expect(relief.at(0, -56)).toBeLessThan(-2)
        expect(relief.at(0, 25)).toBeGreaterThan(CLIFF.high * 0.8)
        for (let x = -40; x <= 40; x += 4) for (let z = -40; z <= 40; z += 4) if (relief.cover(x, z) > 0.6) { expect(relief.slope(x, z, 1)[2]).toBeLessThan(0.62); expect(relief.at(x, z)).toBeGreaterThan(2.4) }
    })
    test('its blocks stand where it is steep, large and small, none in the place of another', () => {
        const big = all.filter(b => !b.loose)
        expect(big.length).toBeGreaterThan(150)
        expect(all.length).toBeGreaterThan(big.length)
        expect(big.some(b => b.wide > 4) && big.some(b => b.wide < 1.6)).toBe(true)
        let near = Infinity
        for (const b of big) for (const o of big) if (b !== o) near = Math.min(near, Math.hypot(b.x - o.x, b.z - o.z))
        expect(near).toBeGreaterThan(0.25)
        expect(quarry(relief, [-50, -44, 50, 14])).toEqual(all)
    })
})
