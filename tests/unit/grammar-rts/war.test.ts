/** A match against others on a made land, by the table's own numbers: from its start to its end, won and lost, kept and gone on with. */
import {describe, expect, test} from 'vitest'
import {Match} from '../../../examples/grammar-rts/play/match.js'
import type {AiState} from '../../../examples/grammar-rts/sim/ai.js'
import type {AiLevel} from '../../../examples/grammar-rts/sim/world.js'
import {go, t, war} from './on-land.js'

describe('a match against others', () => {
    test('won: the stronger one beats an easy one; the easy one is no match for the hard one', () => {
        const {p} = war('vale', 7, 'easy', 'hard')
        go(p, 3600)
        expect(p.state.over).toMatchObject({won: true, how: 'conquest'})
        expect(p.state.rivals[0]).toMatchObject({alive: false, people: 'northern'})
        expect(p.state.theirs).toEqual([])
        expect(p.world.time).toBeGreaterThan(600)
    }, 60_000)
    test('lost: who does nothing is beaten, in the end by the easy one too', () => {
        const {p} = war('vale', 9, 'normal', null)
        go(p, 3600)
        expect(p.state.over).toMatchObject({won: false, how: 'conquest'})
        expect(p.state.said).toBe('Your town has fallen.')
    }, 60_000)
    test('four towns on one land, each of a people, none on another, and all of them get on', () => {
        const {p} = war('highlands', 5, 'normal', 'normal', 3)
        expect(p.state.rivals.map(r => r.people)).toEqual(['northern', 'southern', 'northern'])
        expect(p.world.units.size).toBe(20)
        go(p, 420)
        for (const o of p.world.players) if (!o.neutral) expect([...p.world.units.values()].filter(u => u.owner === o.id).length, o.name).toBeGreaterThan(9)
    }, 60_000)
    test('what is seen of theirs stays as it was when it was last seen', () => {
        const {p} = war('vale', 3, 'normal', null), foe = [...p.world.buildings.values()].find(b => b.owner === 1)!
        go(p, 1)
        expect([p.state.theirs, p.state.foes]).toEqual([[], []])
        const eye = p.world.spawnUnit(0, 'pathfinder', foe.x, foe.z - 18)
        go(p, 2)
        const [seen] = p.state.theirs
        expect(seen).toMatchObject({type: 'hall', owner: 1, colour: '#fff', health: 1, looks: null})
        expect(p.state.foes.length).toBeGreaterThan(3)
        p.world.units.delete(eye.id)
        foe.hp = foe.maxHp / 2
        go(p, 2)
        expect(p.state.theirs[0].health).toBe(1)
        expect(p.state.foes.filter(f => f.kind === 'villager').length).toBe(0)
    })
    test('without a town centre: two minutes to build another; built, the game goes on; given up, it is lost', () => {
        const {p, s} = war('vale', 3, 'easy', null), hall = [...p.world.buildings.values()].find(b => b.owner === 0)!
        expect(p.kinds).not.toContain('hall')
        ;(p.world as any)._removeBuilding(hall, true)
        go(p, 2)
        expect(p.state.homeless).toBeGreaterThan(110)
        expect(p.kinds[0]).toBe('hall')
        Object.assign(p.world.players[0].res, {wood: 500, stone: 500})
        p.pick(p.state.people.filter(q => q.kind === 'villager').map(q => q.id))
        expect(p.build('hall', s.yard.x, s.yard.z + 14)).toBe(true)
        go(p, 119)
        expect([p.state.homeless, p.state.over]).toEqual([null, null])
        p.resign()
        expect(p.state.over).toMatchObject({won: false, how: 'resigned'})
    }, 30_000)
    test('kept and gone on with: exactly as it would have been', () => {
        const {p, s} = war('vale', 3, 'normal', null)
        p.pick(p.state.people.filter(q => q.kind === 'villager').map(q => q.id))
        p.gather(p.state.sources.filter(o => o.kind === 'tree').sort((a, b) => Math.hypot(a.x - s.yard.x, a.z - s.yard.z) - Math.hypot(b.x - s.yard.x, b.z - s.yard.z))[0].id)
        go(p, 300)
        const kept = JSON.parse(JSON.stringify(p.save())), q = new Match((i, k) => t.number(i, k), (i, k) => t.choice(i, k), () => true, 256), what = (m: Match) => JSON.stringify([[...m.world.units.values()].map(u => [u.id, u.x, u.z, u.hp, u.order?.kind]), m.world.players.map(o => [o.res, o.stats.gathered]), m.world.buildings.size, m.world.rng.state])
        // (an empty land, but for what there is)
        q.load({...s, people: 'southern'}, kept)
        expect(what(q)).toBe(what(p))
        expect(q.state.rivals[0].name).toBe('R0')
        expect(q.state.sources.filter(o => o.left > 0).length).toBe(p.state.sources.filter(o => o.left > 0).length)
        p.world.run(240)
        q.world.run(240)
        expect(what(q)).toBe(what(p))
    }, 60_000)
})

describe('the opponent plays (opponent-rule)', () => {
    /** played on against one who does nothing, and whose town centre cannot fall: when it reached its second age, when its waves went, how many they were */
    const watch = (kind: 'vale' | 'highlands', seed: number, level: AiLevel, minutes: number) => {
        const {p} = war(kind, seed, level, null), w = p.world, hall = [...w.buildings.values()].find(b => b.owner === 0)!, waves: [number, number][] = [], state = (w.ais[0] as {state: AiState}).state, many = () => [...w.units.values()].filter(u => u.owner === 1).length
        let age = 99, was = false, half = 0, peak = 0
        for (let k = 1; k <= minutes * 60; k++) {
            w.run(0.9)
            p.step(0.1)
            hall.hp = hall.maxHp
            if (age === 99 && w.players[1].age) age = w.time / 60
            if (state.attacking && !was) waves.push([w.time / 60, state.waveIds.length])
            was = state.attacking
            if (k === minutes * 30) half = many()
            peak = Math.max(peak, many())
        }
        return {age, waves, half, peak, end: many()}
    }
    // (on one land the outlaws can take most of it: how it stands in the end counts over several)
    test('eight lands: after twenty minutes it has more than 25 people, on the average', () => {
        const ends = (['vale', 'highlands'] as const).flatMap(k => [1, 2, 3, 4].map(n => watch(k, n, 'normal', 20).end))
        expect(ends.reduce((a, b) => a + b, 0) / ends.length, ends.join(' ')).toBeGreaterThan(25)
    }, 90_000)
    test.each([['vale', 3], ['vale', 7], ['highlands', 3], ['highlands', 11]] as const)('%s %i: it grows, comes when its level says, the hard one first and with the most', (kind, seed) => {
        const easy = watch(kind, seed, 'easy', 20), normal = watch(kind, seed, 'normal', 20), hard = watch(kind, seed, 'hard', 20)
        for (const o of [easy, normal, hard]) { expect(o.age).toBeLessThan(20); expect(o.peak).toBeGreaterThan(17) }
        expect(normal.waves[0][0]).toBeGreaterThan(8)
        expect(normal.waves[0][0]).toBeLessThan(14)
        // (the easy one may be too poor to come at all: PLAYTEST.md, 2.10)
        expect(easy.waves[0]?.[0] ?? 99).toBeGreaterThan(normal.waves[0][0] + 2)
        expect(easy.waves[0]?.[1] ?? 0).toBeLessThan(normal.waves[0][1] + 1)
        expect(hard.waves[0][0]).toBeLessThan(normal.waves[0][0])
        expect(hard.waves[0][1]).toBeGreaterThan(normal.waves[0][1])
    }, 60_000)
})
