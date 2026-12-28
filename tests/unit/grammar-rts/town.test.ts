/** Half an hour of a town on a made land by the table's own numbers, played by a simple script: it feeds itself and grows. */
import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'
import {type Gives, made} from '../../../examples/grammar-rts/play/made.js'
import {isSoldier, Match, type Source, type What} from '../../../examples/grammar-rts/play/match.js'
import type {BuildingType} from '../../../examples/grammar-rts/sim/defs.js'

const table = new Table(JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')) as {items: Item[]})
const LAND: Record<Gives, [item: string, what: What, wide: number, amount: number]> = {
    tree: ['small-tree', 'wood', 0.9, table.number('gathering-rule', 'tree')], berry: ['berry-bush', 'food', 1.7, table.number('gathering-rule', 'bush')], stone: ['stone-outcrop', 'stone', 3.2, table.number('gathering-rule', 'outcrop')],
    ore: ['ore-outcrop', 'ore', 2.6, table.number('ore-outcrop', 'ore')], deer: ['deer', 'food', 1, table.number('deer', 'food')],
}
function town(kind: 'vale' | 'highlands', seed: number, raids: boolean) {
    const land = made({kind, seed, size: 256, towns: 1}), [x, z] = land.starts[0], p = new Match((a, b) => table.number(a, b), (a, b) => table.choice(a, b), r => raids || r !== 'raiding-rule', 256)
    const sources: Omit<Source, 'id'>[] = land.given.filter(g => Math.hypot(g.x - x, g.z - z) > 18).map((g, part) => ({item: LAND[g.kind][0], what: LAND[g.kind][1], wide: LAND[g.kind][2], left: LAND[g.kind][3], index: -1, part, kind: g.kind, x: g.x, z: g.z}))
    const house = {x0: x - 7.3, z0: z - 5.7, x1: x + 7.3, z1: z + 8.4}
    p.restart({
        yard: {x, z: z - 13}, round: [[x - 15, z - 16], [x + 18, z + 16]], villagers: 4, scouts: 1, sources, height: land.height, shut: land.steep,
        buildings: [{type: 'hall', turn: 0, lot: {x0: x - 12.5, z0: z - 12, x1: x + 12.5, z1: z + 12}, house, solid: [], door: [x, z - 6.6]}],
    })
    return p
}
/** what a careful player does every few seconds; `hard`: what somebody could not get to */
function play(p: Match, hard: Set<number>, soldiers = true) {
    if (/no way/.test(p.state.said)) { p.state.said = ''; for (const n of p.world.nodes.values()) if (n.noWay) hard.add(n.id) }
    const s = p.state, t = s.town!, folk = s.people.filter(q => q.kind === 'villager'), count = (k: BuildingType) => s.houses.filter(h => h.type === k).length, open = s.houses.filter(h => !h.done)
    const place = (k: BuildingType, x: number, z: number, from: number) => {
        // (the training yard first, from minute six on: the wood is kept for it)
        if (open.length || p.cannotBuild(k) || soldiers && k !== 'barracks' && s.time > 360 && !count('barracks')) return false
        if (!soldiers && ['barracks', 'range', 'stable', 'workshop', 'tower'].includes(k)) return false
        for (let r = from; r < 60; r += 2) for (let a = 0; a < 6.28; a += 0.3) if (!p.fit(k, x + Math.cos(a) * r, z + Math.sin(a) * r).no) { p.pick([]); return p.build(k, x + Math.cos(a) * r, z + Math.sin(a) * r) }
        return false
    }
    const nearest = (what: What) => s.sources.filter(o => o.what === what && o.left > 0 && p.seen(o.x, o.z) && !hard.has(o.id)).sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))[0]
    const saving = s.next && s.next.have >= s.next.needs && folk.length > 18 + s.age * 14
    // soldiers: a few for each ten people, before more villagers once the first outlaws are near
    const army = s.people.filter(q => isSoldier(q.kind)).length, foes = s.foes.length, need = 5 + folk.length / 5, guard = army < need && count('barracks') > 0 && s.time > 420
    if (!guard && !p.cannot('villager') && t.queue.length < 2 && folk.length < 60 && !saving) p.train('villager')
    if (s.room !== null && s.room - s.people.length < 5) place('house', t.x, t.z, 18)
    const fields = s.houses.filter(h => h.type === 'farm'), berries = nearest('food')
    if (fields.length < folk.length / 3.6 && folk.length > 7 && s.stock.food < 1500) place('farm', t.x, t.z, 18)
    for (const [k, what, from] of [['lumber', 'wood', 10], ['granary', 'food', 8], ['quarry', 'stone', 12]] as const) { const o = nearest(what); if (!count(k) && folk.length > from && o) place(k, o.x, o.z, 6) }
    if (!count('market') && folk.length > 24) place('market', t.x, t.z, 18)
    if (!count('smithy') && folk.length > 20) place('smithy', t.x, t.z, 18)
    // where they are trained; a watchtower; and the horn when it comes to it
    if (!count('barracks') && folk.length > 14) place('barracks', t.x, t.z, 18)
    for (const [k, from] of [['range', 24], ['stable', 30], ['workshop', 40]] as const) if (count('barracks') && !count(k) && folk.length > from) place(k, t.x, t.z, 18)
    if (count('tower') < 1 + s.age && folk.length > 20) place('tower', t.x, t.z, 16)
    if (army < need && (!saving || army < 5)) for (const h of s.houses) for (const r of p.recruits(h.id)) if (isSoldier(r.kind) && !r.no && r.kind !== 'battering-ram' && s.stock.food > 200) { p.train(r.kind, h.id); break }
    // (in for the worst of it, not for as long as one of them stands somewhere)
    const near = s.foes.some(f => Math.hypot(f.x - t.x, f.z - t.z) < 45)
    if (s.horn ? !near || army >= foes || s.time % 60 > 40 : near && army < foes && s.time % 60 < 10) p.sound()
    // (together, or not at all: else they stay by the tower and the town hall)
    if (foes > 0 && s.time % 6 < 3.1) { const f = s.foes[0], go = army >= foes; p.pick(s.people.filter(q => isSoldier(q.kind) && q.doing !== 'fight').map(q => q.id)); p.send(go ? f.x : t.x, go ? f.z : t.z - 11) }
    // on to the next age first; what is left over goes into learning
    for (const h of s.houses) for (const l of p.lessons(h.id)) if (!l.no && (l.id.startsWith('age') || s.stock.food > 500 && s.stock.wood > 250)) p.learn(h.id, l.id)
    for (const q of p.idle) {
        p.pick([q.id])
        const f = fields.find(h => h.done && h.workers < 2 && s.people.filter(o => o.at === h.id).length < 2), at = (w: What) => s.people.filter(o => o.job && o.job !== 'stay' && o.job.what === w).length
        if (open[0] && s.people.filter(o => o.at === open[0].id).length < 2) p.help(open[0].id)
        // (the stores full of food: wood instead)
        else if (f && s.stock.food < 1500) p.help(f.id)
        else { const w: What = berries && at('food') < 3 + folk.length * 0.12 ? 'food' : at('stone') < folk.length * 0.1 ? 'stone' : at('ore') < folk.length * 0.1 ? 'ore' : 'wood', o = nearest(w) ?? nearest('wood'); if (o) p.gather(o.id) }
    }
    p.pick([])
}

describe('a town by itself', () => {
    test.each([['vale', 7, false], ['vale', 3, false], ['highlands', 12, false], ['vale', 7, true], ['vale', 3, true], ['highlands', 12, true]] as const)('%s %i, raids: %s: half an hour: it feeds itself, grows, builds and has something of all in store', (kind, seed, raids) => {
        const p = town(kind, seed, raids), still = new Map<number, {x: number, z: number, since: number}>(), hard = new Set<number>()
        let longest = 0, waited = 0
        const bare = new Map<number, number>()
        for (let k = 0; k < 18000; k++) {
            p.step(0.1)
            if (k % 30 === 0) play(p, hard)
            // (a site nobody has laid a hand on yet: for how long)
            for (const h of p.state.houses) if (h.done || h.progress > 0) bare.delete(h.id); else { if (!bare.has(h.id)) bare.set(h.id, p.state.time); waited = Math.max(waited, p.state.time - bare.get(h.id)!) }
            if (k % 50 === 0) for (const q of p.state.people) {
                // (someone on the way who does not get anywhere)
                const w = still.get(q.id)
                if (q.doing !== 'walk' || !w || Math.hypot(q.x - w.x, q.z - w.z) > 0.8) still.set(q.id, {x: q.x, z: q.z, since: p.state.time})
                else longest = Math.max(longest, p.state.time - w.since)
            }
        }
        const s = p.state, g = p.world.players[0].stats.gathered
        expect(s.people.length).toBeGreaterThan(35)
        expect(s.age).toBeGreaterThan(0)
        // (with outlaws about, soldiers take a part of what would be learned)
        expect(Object.keys(p.world.players[0].techs).length).toBeGreaterThan(raids ? 3 : 5)
        expect(s.houses.filter(h => h.type === 'farm' && h.done && h.workers > 0).length).toBeGreaterThan(5)
        for (const r of ['food', 'wood', 'stone', 'ore'] as const) expect(g[r], r).toBeGreaterThan(200)
        // fields and herds bring in more than all it needs
        expect(s.stock.food).toBeGreaterThan(300)
        expect(longest).toBeLessThan(20)
        // the outlaws came and were beaten
        if (raids) expect([p.world.players[0].stats.killed > 8, s.foes.length]).toEqual([true, 0])
        // (with outlaws about, nobody goes to one beside them)
        expect(waited).toBeLessThan(raids ? 90 : 60)
    }, 60_000)
    test.each([['vale', 3], ['highlands', 12]] as const)('%s %i: who never trains a soldier is raided, not stuck: the outlaws go home, and the town grows on', (kind, seed) => {
        const p = town(kind, seed, true), hard = new Set<number>(), at: number[] = []
        for (let k = 0; k < 18000; k++) {
            p.step(0.1)
            if (k % 30 === 0) play(p, hard, false)
            if (k === 5900 || k === 17990) at.push(p.state.people.length, p.state.houses.length)
        }
        expect(p.state.town).not.toBe(null)
        expect(at[2]).toBeGreaterThan(at[0])
        expect(at[3]).toBeGreaterThan(at[1])
    }, 60_000)
})
