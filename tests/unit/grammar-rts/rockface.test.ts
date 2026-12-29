/** The rock carved about a wall one makes (examples/grammar-rts/field/rockmake.ts). */
import {describe, expect, it} from 'vitest'
import {type Ask, type Carve, type Face, PIECE, rockFace, ROUND, WINDOW} from '../../../examples/grammar-rts/field/rockmake.ts'

const HALF = 200, V = 0.25
/** a picture of beds: thick ones that stand out, thin ones between them */
const carve: Carve = {n: 32, at: Float32Array.from({length: 1024}, (_, k) => Math.floor(k / 32) % 8 < 5 ? 0.9 : 0.35)}
/** a piece of a land where `high` says how high it is, all of it moved by hand (or none) */
const ask = (i0: number, j0: number, high: (x: number, z: number) => number, by = 1): Ask => {
    const h = new Float32Array(WINDOW * WINDOW)
    for (let j = 0; j < WINDOW; j++) for (let i = 0; i < WINDOW; i++) h[j * WINDOW + i] = high((i0 - ROUND + i - HALF) * V, (j0 - ROUND + j - HALF) * V)
    return {h, by: new Uint8Array(WINDOW * WINDOW).fill(by), i0, j0, half: HALF, sea: -1e9}
}
/** a plateau 9 m high whose edge is at x = 1.2, sheer */
const cliff = (x: number) => Math.min(9, Math.max(0, (x - 1.2) * 14))
const at = (f: Face, k: number) => [f.p[k * 3], f.p[k * 3 + 1], f.p[k * 3 + 2]]

describe('the rock of a wall', () => {
    const f = rockFace(ask(HALF - 16, HALF - 16, cliff), [], carve)!
    it('stands before all of a sheer wall, as high as it is, never over the turf, and looks outward', () => {
        expect(f.p.length).toBeGreaterThan(9000)
        let low = 9, high = 0, out = 9, n = 0
        for (let k = 0; k < f.p.length / 3; k++) {
            const [x, y] = at(f, k)
            low = Math.min(low, y); high = Math.max(high, y)
            // (under the ground it goes back in)
            if (y > 0.5) out = Math.min(out, x)
            if (y > 1.5 && y < 7.5 && x < 1.1) { n += f.n[k * 3] < 0.3 ? 1 : 0 }
            if (x > 3.2) expect(y).toBeLessThan(9.01)
        }
        expect(low).toBeLessThan(0.6)
        expect(high).toBeGreaterThan(8.4)
        expect(high).toBeLessThan(9.2)
        // (it comes out as far as a thick bed does, no farther than it has room)
        expect(out).toBeLessThan(0.7)
        expect(out).toBeGreaterThan(-1.2)
        expect(n).toBeGreaterThan(1000)
        // (all along it and all the way up: nothing of the slope is left bare)
        const seen = new Set<number>()
        for (let k = 0; k < f.p.length / 3; k++) { const [, y, z] = at(f, k); if (y > 1 && y < 8 && z > -3.5 && z < 3.5) seen.add(Math.floor(y - 1) * 10 + Math.floor(z + 3.5)) }
        expect(seen.size).toBe(49)
    })
    it('has beds: thick ones stand farther out than thin ones', () => {
        const far = new Map<number, number>()
        for (let k = 0; k < f.p.length / 3; k++) { const [x, y, z] = at(f, k); if (Math.abs(z) < 2 && y > 1.5 && y < 7.5) { const b = Math.round(y * 4); far.set(b, Math.min(far.get(b) ?? 9, x)) } }
        const l = [...far.values()]
        expect(Math.max(...l) - Math.min(...l)).toBeGreaterThan(0.3)
    })
    it('is the same each time; there is none on gentle ground, nor where no hand was', () => {
        expect(rockFace(ask(HALF - 16, HALF - 16, cliff), [], carve)).toEqual(f)
        expect(rockFace(ask(HALF - 16, HALF - 16, x => x * 0.3), [], carve)).toBeNull()
        expect(rockFace(ask(HALF - 16, HALF - 16, cliff, 0), [], carve)).toBeNull()
    })
    it('pieces side by side meet without a gap', () => {
        const g = rockFace(ask(HALF - 16, HALF - 16 + PIECE, cliff), [], carve)!, edge = (q: Face) => { const s = new Set<string>(); for (let k = 0; k < q.p.length / 3; k++) { const [x, y, z] = at(q, k); if (Math.abs(z - 4) < 0.26) s.add([x, y, z].map(v => v.toFixed(3)).join()) } return s }
        const a = edge(f), b = edge(g), shared = [...a].filter(v => b.has(v)).length
        expect(shared).toBeGreaterThan(30)
    })
})
