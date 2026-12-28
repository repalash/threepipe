import {describe, expect, test} from 'vitest'
import {BIG_SIZE} from '../../../examples/grammar-rts/play/big.js'
import {type Made, type MadeLike, made, sizeOf} from '../../../examples/grammar-rts/play/made.js'
import {mapKind} from '../../../examples/grammar-rts/play/maps/index.js'
import {TILE} from '../../../examples/grammar-rts/sim/defs.js'
import {Ground} from '../../../examples/grammar-rts/sim/map.js'

const n = BIG_SIZE / TILE, half = BIG_SIZE / 2
const tile = (x: number, z: number) => Math.floor((z + half) / TILE) * n + Math.floor((x + half) / TILE)
const centre = (i: number) => (i + 0.5) * TILE - half
/** Independent four-neighbour walk on the final tiles, optionally without wading. */
export function walk(m: Made, dry = false) {
    const seen = new Uint8Array(n * n), stack = [tile(...m.starts[0])]
    while (stack.length) {
        const k = stack.pop()!
        if (k < 0 || k >= seen.length || seen[k]) continue
        const g = m.big!.ground(centre(k % n), centre(Math.floor(k / n)))
        if (g === Ground.Water || g === Ground.Rock || dry && g === Ground.Ford) continue
        seen[k] = 1
        if (k % n) stack.push(k - 1)
        if (k % n < n - 1) stack.push(k + 1)
        stack.push(k - n, k + n)
    }
    return (x: number, z: number) => !!seen[tile(x, z)]
}

export function checkLand(kind: MadeLike['kind'], build: (like: MadeLike) => Made, shape: (m: Made) => void) {
    const like = (seed: number, towns = 4) => ({kind, size: sizeOf(kind, 256), seed, towns})
    const sample = (m: Made) => Array.from({length: 2500}, (_, k) => {
        const x = k % 50 * 12 - 294, z = Math.floor(k / 50) * 12 - 294
        return [m.height(x, z), m.big!.kind(x, z), m.big!.ground(x, z)]
    })
    describe(kind, () => {
        test('same land through the menu and a fresh build, different with another seed', () => {
            expect(mapKind(kind)).toBe(kind)
            expect(sizeOf(kind, 256)).toBe(BIG_SIZE)
            const a = made(like(7)), b = build(like(7))
            expect([a.starts, a.given, a.big!.rivers, sample(a)]).toEqual([b.starts, b.given, b.big!.rivers, sample(b)])
            expect(sample(a)).not.toEqual(sample(build(like(8))))
        })
        test.each([1, 7, 42])('seed %i, one to four towns', seed => {
            const all = made(like(seed))
            shape(all)
            for (const towns of [1, 2, 3, 4]) {
                const m = made(like(seed, towns)), reached = walk(m)
                expect(m.starts).toEqual(all.starts.slice(0, towns))
                expect(m.starts).toHaveLength(towns)
                expect(m.given.every(g => reached(g.x, g.z))).toBe(true)
                const stock = m.starts.map(([x, z]) => {
                    expect(reached(x, z)).toBe(true)
                    for (let a = 0; a < 6.28; a += 0.4) for (const d of [0, 15, 31]) {
                        const p = [x + Math.cos(a) * d, z + Math.sin(a) * d] as const
                        expect(Math.abs(m.height(...p) - m.height(x, z))).toBeLessThan(0.08)
                        expect([m.big!.kind(...p), m.big!.cover(...p), m.big!.ground(...p)]).toEqual(['meadow', 0, Ground.Meadow])
                    }
                    return ['tree', 'berry', 'stone', 'ore', 'deer'].map(k => m.given.filter(g => g.kind === k && Math.hypot(g.x - x, g.z - z) < 60).length)
                })
                for (const s of stock) {
                    expect(s).toEqual(stock[0])
                    s.forEach((count, i) => expect(count).toBeGreaterThanOrEqual([41, 4, 2, 2, 3][i]))
                }
            }
        }, 30_000)
    })
}
