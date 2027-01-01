/** The sandbox's things (examples/grammar-rts/things/things.ts): what they are made of, and how a bridge finds its banks. */
import {describe, expect, test} from 'vitest'
import {deckAt} from '../../../examples/grammar-rts/things/bridges.js'
import {across, type Land, LOOKS, spanAt, Things, THINGS} from '../../../examples/grammar-rts/things/things.js'

/** a river along x, `wide` across, its water at 1, the land at 2 beside it */
const river = (wide: number): Land => ({height: (_x, z) => Math.abs(z) < wide / 2 ? -1 : 2, water: (_x, z) => Math.abs(z) < wide / 2 ? 1 : null})
const meadow: Land = {height: (x, z) => x * 0.05 + z * 0.02, water: () => null}
describe('things of the sandbox', () => {
    test('each is made of something in each of its looks, stands on the ground and about as wide and high as it says', () => {
        const all = new Things({height: () => 0, water: () => null})
        for (const [item, s] of Object.entries(THINGS)) for (let seed = 0; seed < LOOKS; seed++) {
            if (s.of === 'way' && item !== 'boat') continue
            const {parts} = all.of(item, seed, 0, 0, 0)
            expect(parts.length, item).toBeGreaterThan(0)
            let up = 0, low = 9, wide = 0
            for (const {geometry: g} of parts) { const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k); expect(Number.isFinite(y)).toBe(true); up = Math.max(up, y); low = Math.min(low, y); wide = Math.max(wide, Math.hypot(p.getX(k), p.getZ(k))) } }
            expect(low, item + ' floats').toBeLessThan(0.06)
            expect(up, item + ' is high').toBeLessThan(s.up + 0.5)
            expect(wide, item + ' is wide').toBeLessThan(s.wide * 1.6 + 0.3)
        }
    // (every thing in every look is made: 8 s on a free machine, over the usual 10 s on a busy one)
    }, 40_000)
    test('a bridge lies across the water by itself, its ends on dry land, its floor over the water', () => {
        for (const wide of [3, 7, 12]) {
            const land = river(wide), turn = across(land, 0, 0)!, s = spanAt(land, 0, 0, turn)
            expect(Math.abs(Math.sin(turn))).toBeLessThan(0.05)
            expect(s.length).toBeGreaterThan(wide + 1)
            expect(s.length).toBeLessThan(wide + 5)
            for (const z of [-s.length / 2, s.length / 2]) expect(land.water(0, z)).toBe(null)
            for (let z = -s.length / 2; z <= s.length / 2; z += 0.5) expect(deckAt(s, z)).toBeGreaterThan(s.water + 0.5)
            expect(s.water).toBe(1)
        }
        expect(across(meadow, 5, 5)).toBe(null)
        const dry = spanAt(meadow, 5, 5, 0.4)
        expect([dry.length, dry.rise].every(v => Number.isFinite(v) && v > 0)).toBe(true)
    })
    test('put, taken and put back with its number; one knows where its floor is', () => {
        const all = new Things(river(6)), a = all.put({item: 'timber-bridge', x: 0, z: 0, turn: 0, seed: 1}), b = all.put({item: 'well', x: 9, z: 9, turn: 1, seed: 0})
        expect(all.deck(0, 0)).toBeGreaterThan(1.5)
        expect(all.deck(5, 0)).toBe(null)
        all.take(a.id)
        expect([all.all.length, all.deck(0, 0)]).toEqual([1, null])
        expect(all.put(a, a.id).id).toBe(a.id)
        expect(all.put({item: 'hay', x: 0, z: 20, turn: 0, seed: 0}).id).toBeGreaterThan(Math.max(a.id, b.id))
        const kept = all.all.map(o => ({...o}))
        all.set([])
        expect(all.root.children.length).toBe(0)
        all.set(kept)
        expect(all.all).toEqual(kept)
    })
})
