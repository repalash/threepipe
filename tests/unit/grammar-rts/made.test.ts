/** Lands made from a seed (examples/grammar-rts/play/made.ts): no water, a good start, the same for every town. */
import {describe, expect, test} from 'vitest'
import {type Gives, made, type MadeLike} from '../../../examples/grammar-rts/play/made.js'
import {generateMap, Ground} from '../../../examples/grammar-rts/sim/map.js'

const KINDS: Gives[] = ['tree', 'berry', 'stone', 'ore', 'deer']
const like = (kind: MadeLike['kind'], seed: number, towns = 2, size = 256): MadeLike => ({kind, seed, size, towns})
const all = (['vale', 'highlands'] as const).flatMap(kind => [3, 7, 12].map(seed => [kind, seed] as const))
const round = (m: ReturnType<typeof made>, k: number, far: number) => { const [x, z] = m.starts[k]; return Object.fromEntries(KINDS.map(g => [g, m.given.filter(o => o.kind === g && Math.hypot(o.x - x, o.z - z) < far).length])) as Record<Gives, number> }

describe('a land made from a seed', () => {
    test.each(all)('%s %i: every town has all there is to gather near it, and the others have as much', (kind, seed) => {
        const m = made(like(kind, seed)), of = m.starts.map((_, k) => round(m, k, 60))
        for (const n of of) {
            expect(n.tree).toBeGreaterThan(40)
            expect(n.berry).toBeGreaterThanOrEqual(4)
            expect(n.stone).toBeGreaterThanOrEqual(2)
            expect(n.ore).toBeGreaterThanOrEqual(2)
            expect(n.deer).toBeGreaterThanOrEqual(3)
        }
        for (const g of KINDS) expect(Math.abs(of[0][g] - of[1][g]), g).toBeLessThanOrEqual(1)
    })
    test.each(all)('%s %i: dry, level where a town stands, and one can walk nearly everywhere', (kind, seed) => {
        const m = made(like(kind, seed)), [sx, sz] = m.starts[0], at = m.height(sx, sz)
        for (let a = 0; a < 6.28; a += 0.4) for (const d of [6, 14, 24, 30]) expect(Math.abs(m.height(sx + Math.cos(a) * d, sz + Math.sin(a) * d) - at)).toBeLessThan(0.05)
        let steep = 0, n = 0, lo = Infinity, hi = -Infinity
        for (let x = -120; x < 120; x += 2) for (let z = -120; z < 120; z += 2) { n++; if (m.steep(x, z)) steep++; const h = m.height(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h) }
        expect(steep / n).toBeLessThan(0.04)
        expect(lo).toBeGreaterThan(-1)
        expect(hi - lo).toBeGreaterThan(2)
    })
    test('nothing stands in another thing, nor off the land', () => {
        for (const [kind, seed] of all) {
            const {given} = made(like(kind, seed))
            for (const [k, a] of given.entries()) {
                expect(Math.max(Math.abs(a.x), Math.abs(a.z))).toBeLessThan(126)
                for (let j = k + 1; j < given.length; j++) if (Math.hypot(a.x - given[j].x, a.z - given[j].z) < 1.45) throw new Error(`${kind} ${seed}: ${JSON.stringify([a, given[j]])}`)
            }
        }
    })
    test('the same seed the same land, another another; a smaller one, and one for a town alone', () => {
        expect(made(like('vale', 5))).toEqual(made({...like('vale', 5)}))
        expect(made(like('vale', 5)).given).not.toEqual(made(like('vale', 6)).given)
        const small = made(like('vale', 5, 1, 192))
        expect(small.starts.length).toBe(1)
        expect(round(small, 0, 60).tree).toBeGreaterThan(40)
    })
    test('the older game\'s maps are as they were; dry ones have neither water nor fish', () => {
        const dry = generateMap({size: 128, players: 2, seed: 7, kind: 'vale', dry: true}), wet = generateMap({size: 128, players: 2, seed: 7, kind: 'vale'})
        expect([dry.ground.includes(Ground.Water), dry.nodes.some(n => n.type === 'fish')]).toEqual([false, false])
        expect([wet.ground.includes(Ground.Water), wet.nodes.some(n => n.type === 'fish')]).toEqual([true, true])
    })
})
