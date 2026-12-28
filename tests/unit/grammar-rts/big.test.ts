/** The Big land (examples/grammar-rts/play/big.ts): all lands on one map, fair starts, water and rock that stop one, fords that do not. */
import {describe, expect, test} from 'vitest'
import type {LandKind} from '../../../examples/grammar-rts/play/nature.js'
import {along, BIG_SIZE, fording} from '../../../examples/grammar-rts/play/big.js'
import {type Gives, made, type MadeLike} from '../../../examples/grammar-rts/play/made.js'
import {Match} from '../../../examples/grammar-rts/play/match.js'
import {Ground} from '../../../examples/grammar-rts/sim/map.js'
import type {AiState} from '../../../examples/grammar-rts/sim/ai.js'
import {go, t, war} from './on-land.js'

const KINDS: Gives[] = ['tree', 'berry', 'stone', 'ore', 'deer'], SEEDS = [1, 2, 3, 7, 11, 42]
const like = (seed: number, towns = 4): MadeLike => ({kind: 'big', seed, size: BIG_SIZE, towns}), blocked = (g: number) => g === Ground.Water || g === Ground.Rock
const every = (f: (x: number, z: number) => void, by = 6) => { for (let z = by / 2 - 300; z < 300; z += by) for (let x = by / 2 - 300; x < 300; x += by) f(x, z) }

describe('the Big land', () => {
    test.each(SEEDS)('%i: sea, beach, meadow, woods, mountains and desert are all on it', seed => {
        const {big} = made(like(seed, 2)), n: Partial<Record<LandKind | 'mountains', number>> = {}, all = (600 / 6) ** 2
        every((x, z) => { const k = big!.kind(x, z); n[k] = (n[k] ?? 0) + 1 / all; if (big!.cover(x, z) === 1) n.mountains = (n.mountains ?? 0) + 1 / all })
        for (const k of ['sea', 'meadow', 'wood', 'taiga', 'desert'] as const) expect(n[k], k).toBeGreaterThan(0.04)
        expect(n.beach).toBeGreaterThan(0.01)
        expect(n.mountains).toBeGreaterThan(0.09)
        expect(n.mountains).toBeLessThan(0.26)
        expect(big!.rivers.length).toBeGreaterThan(0)
    })
    test.each(SEEDS)('%i: four towns on level meadow, none by water or rock, each with as much round it', seed => {
        const m = made(like(seed)), big = m.big!, near = m.starts.map(([x, z]) => KINDS.map(k => m.given.filter(g => g.kind === k && Math.hypot(g.x - x, g.z - z) < 60).length))
        expect(m.starts.length).toBe(4)
        m.starts.forEach(([x, z], k) => {
            const at = m.height(x, z)
            for (const [a, b] of m.starts.slice(k + 1)) expect(Math.hypot(a - x, b - z)).toBeGreaterThan(110)
            for (let a = 0; a < 6.28; a += 0.4) {
                for (const d of [6, 14, 24, 31]) { const p = [x + Math.cos(a) * d, z + Math.sin(a) * d] as const; expect(Math.abs(m.height(...p) - at)).toBeLessThan(0.08); expect([big.kind(...p), big.cover(...p)]).toEqual(['meadow', 0]) }
                for (const d of [40, 50, 60]) expect(blocked(big.ground(x + Math.cos(a) * d, z + Math.sin(a) * d)), `${seed} town ${k}`).toBe(false)
            }
            const [tree, berry, stone, ore, deer] = near[k]
            expect(tree).toBeGreaterThan(40)
            for (const [n, least] of [[berry, 4], [stone, 2], [ore, 2], [deer, 3]]) expect(n).toBeGreaterThanOrEqual(least)
            // (as much as at the first town: here and there a tree has no room)
            near[0].forEach((n, i) => expect(Math.abs(n - near[k][i]), KINDS[i]).toBeLessThanOrEqual(i ? 1 : 5))
        })
    })
    test('all of it can be walked to but what stands behind rock; nothing to gather lies in water or on rock', () => {
        for (const seed of SEEDS) {
            const m = made(like(seed)), n = 300, open = (k: number) => !blocked(m.big!.ground(k % n * 2 - 299, Math.floor(k / n) * 2 - 299)), at = ([x, z]: [number, number]) => Math.floor((z + 300) / 2) * n + Math.floor((x + 300) / 2), seen = new Uint8Array(n * n), l = [at(m.starts[0])]
            seen[l[0]] = 1
            while (l.length) { const k = l.pop()!; for (const q of [k % n ? k - 1 : -1, k % n < n - 1 ? k + 1 : -1, k - n, k + n]) if (q >= 0 && q < n * n && !seen[q] && open(q)) { seen[q] = 1; l.push(q) } }
            for (const s of m.starts) expect(seen[at(s)]).toBe(1)
            for (const g of m.given) expect(seen[at([g.x, g.z])], JSON.stringify([seed, g])).toBe(1)
        }
    }, 60_000)
    test('a river stops one but at its fords', () => {
        const {big, height} = made(like(5)), r = big!.rivers.reduce((p, q) => p.long > q.long ? p : q)
        let deep = 0, shallow = 0
        for (let k = 6; k < r.at.length - 8; k += 2) { const q = along(r, r.at[k], r.at[k + 1], 3)!, g = big!.ground(r.at[k], r.at[k + 1]); if (fording(r, q.at) > 0.9) { expect(g).toBe(Ground.Ford); shallow++ } else if (fording(r, q.at) < 0.1) { expect(g).toBe(Ground.Water); deep++ } }
        expect(deep).toBeGreaterThan(10)
        expect(shallow).toBeGreaterThan(2)
        // (it runs down)
        const h = r.at.flatMap((_, k) => k % 8 ? [] : [height(r.at[k], r.at[k + 1])])
        expect(h[0]).toBeGreaterThan(h[h.length - 1])
    })
    test('any number gives a land for four; one is the same land however many play on it', () => {
        for (let seed = 8; seed < 60; seed += 7) expect(made(like(seed)).starts.length, String(seed)).toBe(4)
        const [one, four] = [made(like(8, 1)), made(like(8, 4))]
        expect(four.starts[0]).toEqual(one.starts[0])
        for (const [x, z] of [[0, 0], [100, -40], [-150, 130]]) expect(four.height(x, z)).toBe(one.height(x, z))
    }, 60_000)
    test('the same number the same land', () => { expect(made(like(5)).given).toEqual(made({...like(5)}).given); expect(made(like(5)).given).not.toEqual(made(like(6)).given) }, 30_000)
})

describe('played on the Big land', () => {
    test('nobody walks into the sea nor builds on it; over a river they go by a ford', () => {
        const {p} = war('big', 7, 'easy', null), big = made(like(7, 2)).big!, w = p.world, half = BIG_SIZE / 2
        expect(w.map.w).toBe(300)
        const r = big.rivers.find(o => o.wide[1] > 6)!, k = Math.floor(r.at.length / 4) * 2, [x, z, a, b] = [r.at[k], r.at[k + 1], r.at[k + 2], r.at[k + 3]], l = Math.hypot(a - x, b - z), side = (s: number): [number, number] => [x - (b - z) / l * s, z + (a - x) / l * s]
        const from = [-16, -20, -24, -28].map(side).find(q => !blocked(big.ground(...q)))!, to = [16, 20, 24, 28].map(side).find(q => !blocked(big.ground(...q)))!, one = w.spawnUnit(0, 'folk', from[0] + half, from[1] + half)
        p.step(0.1)
        p.pick([one.id])
        p.send(...to)
        let near = Infinity
        for (let s = 0; s < 1200 && near > 3; s++) { p.step(0.1); expect(blocked(big.ground(one.x - half, one.z - half))).toBe(false); near = Math.hypot(one.x - half - to[0], one.z - half - to[1]) }
        expect(near).toBeLessThan(3)
        // the sea: they stay on the shore
        let sea: [number, number] = [0, 0]
        every((q, s) => { if (big.kind(q, s) === 'sea' && Math.hypot(q - to[0], s - to[1]) < Math.hypot(sea[0] - to[0], sea[1] - to[1]) || !sea[0]) sea = [q, s] }, 12)
        p.send(...sea)
        for (let s = 0; s < 3000 && one.order; s++) p.step(0.1)
        expect(blocked(big.ground(one.x - half, one.z - half))).toBe(false)
        // (as near to it as one gets on foot, not where they stood)
        expect(Math.hypot(one.x - half - sea[0], one.z - half - sea[1])).toBeLessThan(24)
        w.players[0].explored.fill(1)
        w.players[0].res.wood = 999
        expect(p.fit('house', ...sea).no).toBeTruthy()
        expect(p.fit('house', x, z).no).toBeTruthy()
    }, 60_000)
    test('kept and gone on with: the same land, the same town', () => {
        const {p, s} = war('big', 3, 'normal', null)
        go(p, 200)
        const kept = JSON.parse(JSON.stringify(p.save())), q = new Match((i, k) => t.number(i, k), (i, k) => t.choice(i, k), () => true, 256)
        q.load(s, kept)
        expect([q.world.map.w, q.world.time, q.world.units.size, q.world.buildings.size, q.state.stock]).toEqual([300, p.world.time, p.world.units.size, p.world.buildings.size, p.state.stock])
        go(p, 30)
        go(q, 30)
        expect([...q.world.units.values()].map(u => [u.id, u.x, u.z])).toEqual([...p.world.units.values()].map(u => [u.id, u.x, u.z]))
    }, 60_000)
    test.each([3, 7])('%i: an opponent grows there and finds the way to one\'s town', seed => {
        const {p} = war('big', seed, 'normal', null), w = p.world, hall = [...w.buildings.values()].find(b => b.owner === 0)!, {state} = w.ais[0] as {state: AiState}
        let first = 0, near = Infinity
        for (let k = 1; k <= 24 * 60 && near > 30; k++) {
            w.run(0.9)
            p.step(0.1)
            hall.hp = hall.maxHp
            if (state.attacking && !first) first = w.time / 60
            if (first) for (const id of state.waveIds) { const u = w.units.get(id); if (u) near = Math.min(near, Math.hypot(u.x - hall.x, u.z - hall.z)) }
        }
        expect(first).toBeGreaterThan(6)
        expect(first).toBeLessThan(16)
        expect(near).toBeLessThan(30)
        expect([...w.units.values()].filter(u => u.owner === 1).length).toBeGreaterThan(9)
    }, 120_000)
})
