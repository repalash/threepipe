/** The new game (examples/grammar-rts/play/match.ts): the one set of rules by the table's own numbers, each rule switched on by itself. */
import {readFileSync} from 'node:fs'
import type {UnitType} from '../../../examples/grammar-rts/sim/defs.js'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'
import {describe, expect, test} from 'vitest'
import {AGE_ITEMS, BUILT, ITEM_OF, type Kind, Match, type Soldier, TECH_OF, type RuleId, type Source, type Standing} from '../../../examples/grammar-rts/play/match.js'

const NUM: Record<string, number> = {
    'villager.speed': 2, 'scout.speed': 3.4, 'villager.sight': 14, 'scout.sight': 24, 'sight-rule.town': 26, 'sight-rule.known': 26, 'wandering-rule.stands': 2, 'wandering-rule.reach': 30, 'wandering-rule.wide': 8, 'patrol-rule.rests': 0.3, 'sending-rule.apart': 1, 'sending-rule.stay': 20,
    'gathering-rule.carry': 5, 'gathering-rule.wood': 0.5, 'gathering-rule.food': 0.5, 'gathering-rule.stone': 1, 'gathering-rule.looks': 20, 'training-rule.villager': 50, 'training-rule.scout': 80, 'training-rule.villagerTime': 3, 'training-rule.scoutTime': 4, 'training-rule.queue': 2,
    'housing-rule.room': 6, 'starting-stock-rule.food': 200, 'starting-stock-rule.wood': 100, 'starting-stock-rule.stone': 0, 'starting-stock-rule.ore': 0, 'ore-outcrop.seconds': 0.8, 'deer.seconds': 0.5, 'farming-rule.seconds': 0.6, 'farming-rule.food': 30, 'farming-rule.seed': 40,
}
// (the buildings as the table has them)
const ITEMS = new Table(JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')) as {items: Item[]})
for (const id of new Set([...Object.values(ITEM_OF), ...Object.values(TECH_OF), ...AGE_ITEMS, ...ITEMS.variants('soldier').map(i => i.id), ...ITEMS.variants('siege-engine').map(i => i.id), 'raiding-rule', 'winning-rule', 'fighting-rule'])) for (const [k, v] of Object.entries(ITEMS.get(id).settings ?? {})) if (typeof v.value === 'number') NUM[id + '.' + k] ??= v.value
const num = (a: string, b: string) => { const v = NUM[a + '.' + b]; if (v === undefined) throw new Error(`no number ${a}.${b}`); return v }
const tree = (x: number, z: number, left = 12): Omit<Source, 'id'> => ({item: 'small-tree', index: 0, part: 0, x, z, what: 'wood', kind: 'tree', left, wide: 1})
const HOUSE = {x0: -5, z0: 6, x1: 5, z1: 14}
const town = (solid: Standing['solid'] = [], lot = HOUSE): Standing => ({type: 'hall', turn: 0, lot, house: HOUSE, solid, door: [0, 5.1]})
const game = (off: RuleId[] = [], villagers = 2, sources = [tree(8, -4), tree(11, -4)], stands = [town()]) => {
    const p = new Match(num, (a, b) => ITEMS.choice(a, b), r => !off.includes(r), 128, id => !id.endsWith('-people'))
    p.restart({yard: {x: 0, z: 0}, round: [[-20, -20], [20, -20], [20, 30]], villagers, scouts: 1, sources, buildings: stands})
    return p
}
const run = (p: Match, seconds: number, each?: () => void) => { for (let t = 0; t < seconds; t += 0.05) { p.step(0.05); each?.() } }
const men = (p: Match) => p.state.people.filter(q => q.kind === 'villager')
const one = (p: Match, id: number) => p.state.people.find(q => q.id === id)!

describe('the rules of the new game', () => {
    test('wandering: with nothing to do they look round, find work, and wait with a mark where there is none; without the rule they stand', () => {
        const p = game(), seen = new Set<string>()
        run(p, 60, () => p.state.people.forEach(q => { seen.add(q.why) }))
        for (const w of ['wandering-rule.1', 'gathering-rule.2', 'delivery-rule.1', 'patrol-rule.1', 'patrol-rule.2']) expect([...seen]).toContain(w)
        expect(p.world.players[0].stats.gathered.wood).toBeGreaterThan(0)
        const none = game([], 2, [])
        run(none, 30)
        for (const q of men(none)) { expect(q.why).toBe('wandering-rule.3'); expect(q.idle).toBe(true); expect(Math.hypot(q.x, q.z)).toBeLessThan(20) }
        const still = game(['wandering-rule', 'patrol-rule']), at = still.state.people.map(q => [q.x, q.z])
        run(still, 20)
        expect(still.state.people.map(q => [q.x, q.z])).toEqual(at)
        expect(still.state.people.map(q => q.why)).toEqual(['', '', ''])
    })
    test('sent: they go there round the town centre, never through it, each to a spot of their own, and stay; then the other rules have them again', () => {
        const p = game(), ids = men(p).map(q => q.id)
        expect(ids).toEqual([1, 2])
        p.pick(ids)
        p.send(0, 20)
        run(p, 24, () => { for (const id of ids) { const q = one(p, id); expect(Math.abs(q.x) < 4.8 && Math.abs(q.z - 10) < 3.8, `in the wall at ${q.x}, ${q.z}`).toBe(false) } })
        const [a, b] = ids.map(id => one(p, id))
        for (const q of [a, b]) expect(Math.hypot(q.x, q.z - 20)).toBeLessThan(2)
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.6)
        expect(a.why).toBe('sending-rule.2')
        run(p, 25)
        expect(one(p, 1).why).not.toMatch(/^sending-rule/)
    })
    test('told to stop, they stand where they are', () => {
        const p = game()
        p.pick([1])
        p.send(-20, -20)
        run(p, 3)
        p.stop()
        const {x, z} = one(p, 1)
        run(p, 5)
        expect(Math.hypot(one(p, 1).x - x, one(p, 1).z - z)).toBeLessThan(0.3)
    })
    test('gathering: the wood of a tree ends up in the stock, then of the next tree; nothing is made or lost', () => {
        const p = game(), all = () => p.world.players[0].res.wood + [...p.world.nodes.values()].reduce((s, o) => s + o.amount, 0) + [...p.world.units.values()].reduce((s, q) => s + q.carryN, 0), whys = new Set<string>()
        p.pick([1])
        p.gather(p.state.sources[0].id)
        run(p, 120, () => { expect(all()).toBeCloseTo(124, 6); whys.add(one(p, 1).why) })
        expect(p.state.sources.map(s => s.left)).toEqual([0, 0])
        expect(p.state.stock.wood).toBe(124)
        for (const w of ['gathering-rule.1', 'gathering-rule.2', 'gathering-rule.4', 'delivery-rule.1', 'delivery-rule.3']) expect([...whys]).toContain(w)
        // (who finds work by himself does not report it; without that rule he does)
        expect(p.state.said).not.toMatch(/no more wood/)
        const q = game(['wandering-rule']), told: string[] = []
        q.told = n => { told.push(n.text) }
        q.pick([1])
        q.gather(q.state.sources[0].id)
        run(q, 120)
        expect(told.join()).toMatch(/no more wood/)
    })
    test('bushes side by side on one square: each gives its own, and opens its ground when it is gone', () => {
        const p = game([], 3, [{...tree(8, -4, 4), what: 'food', kind: 'berry', wide: 1.7}, {...tree(8.9, -4.6, 4), what: 'food', kind: 'berry', wide: 1.7}])
        p.pick([1, 2, 3])
        p.gather(p.state.sources[1].id)
        run(p, 60)
        expect(p.state.stock.food).toBe(208)
        expect(p.world.grid.block.some(b => b & 4)).toBe(false)
    })
    test('a rule in scratch does nothing, and says so', () => {
        const p = game(['gathering-rule'])
        p.pick([1])
        p.gather(p.state.sources[0].id)
        expect(p.state.said).toMatch(/Gathering rule is in scratch/)
        const q = game(['delivery-rule'])
        q.pick([1])
        q.gather(q.state.sources[0].id)
        run(q, 40)
        expect(q.state.stock.wood).toBe(100)
        expect(one(q, 1).carrying).toEqual({what: 'wood', amount: 5})
        expect(q.state.said).toMatch(/Delivery rule is in scratch/)
        const none = game([], 1, undefined, [])
        none.pick([1])
        none.gather(none.state.sources[0].id)
        run(none, 40)
        expect(none.state.said).toMatch(/no town centre/)
        const s = game(['sending-rule', 'picking-rule', 'starting-stock-rule'])
        s.pick([1])
        expect(s.state.picked).toEqual([])
        expect(s.state.stock).toEqual({food: 0, wood: 0, stone: 0, ore: 0})
        expect(game(['training-rule']).cannot('villager')).toMatch(/Training rule/)
    })
    test('with no way rule they walk straight on, through the house', () => {
        const p = game(['path-rule', 'wandering-rule'])
        p.pick([1])
        p.send(0, 20)
        let inside = false
        run(p, 24, () => { const q = one(p, 1); if (Math.abs(q.x) < 4 && Math.abs(q.z - 10) < 3) inside = true })
        expect(inside).toBe(true)
        expect(Math.hypot(one(p, 1).x, one(p, 1).z - 20)).toBeLessThan(1)
    })
    test('training: paid, waited for, out at the door; not without food, nor room', () => {
        const p = game()
        p.train('villager')
        p.train('villager')
        expect(p.state.stock.food).toBe(100)
        expect(p.cannot('villager')).toMatch(/waiting/)
        run(p, 3.2)
        expect(p.state.people.length).toBe(4)
        const born = p.state.people.at(-1)!
        expect(Math.hypot(born.x, born.z - 5.1)).toBeLessThan(1)
        expect(born.why).toBe('training-rule.3')
        run(p, 3.2)
        expect(p.state.people.length).toBe(5)
        p.train('scout')
        expect(p.state.stock.food).toBe(20)
        expect(p.cannot('villager')).toMatch(/food/)
        p.world.players[0].res.food = 500
        p.step(0.05)
        expect(p.cannot('villager')).toMatch(/No room/)
    })
    test('a fence is walked round to its gate, a yard walked into', () => {
        const fence = [{x0: -12, z0: 2, x1: -1.5, z1: 2.3}, {x0: 1.5, z0: 2, x1: 12, z1: 2.3}, {x0: -12, z0: 2, x1: -11.7, z1: 20}, {x0: 11.7, z0: 2, x1: 12, z1: 20}, {x0: -12, z0: 19.7, x1: 12, z1: 20}]
        const p = game([], 1, undefined, [town(fence, {x0: -12, z0: 2, x1: 12, z1: 20})])
        p.pick([1])
        p.send(9, 17)
        run(p, 30, () => { const q = one(p, 1); for (const f of fence) expect(q.x > f.x0 + 0.05 && q.x < f.x1 - 0.05 && q.z > f.z0 + 0.05 && q.z < f.z1 - 0.05).toBe(false) })
        expect(Math.hypot(one(p, 1).x - 9, one(p, 1).z - 17)).toBeLessThan(0.5)
    })
    test('two who meet in a gate pass each other', () => {
        const p = game(['wandering-rule'], 2, [], [town([{x0: -30, z0: -10, x1: -1.5, z1: -9.7}, {x0: 1.5, z0: -10, x1: 30, z1: -9.7}], {x0: -30, z0: -10, x1: 30, z1: 14})])
        const [a, b] = [...p.world.units.values()], h = 64
        Object.assign(a, {x: h, z: h - 20, px: h, pz: h - 20})
        Object.assign(b, {x: h, z: h, px: h, pz: h})
        p.pick([a.id])
        p.send(0, 0)
        p.pick([b.id])
        p.send(0, -20)
        run(p, 14)
        expect(Math.hypot(a.x - h, a.z - h)).toBeLessThan(0.5)
        expect(Math.hypot(b.x - h, b.z - h + 20)).toBeLessThan(0.5)
    })
    test('building: paid, raised by those picked, faster by more of them; a house makes room; what is in the way is said', () => {
        const took = [1, 3].map(many => {
            const p = game(['wandering-rule'], 3)
            p.world.players[0].res.wood = 300
            expect(p.kinds).toEqual(BUILT)
            expect(p.fit('house', 0, 10).no).toBe('The town centre is in the way')
            expect(p.fit('house', 8, -4).no).toBe('A tree is in the way')
            expect(p.fit('house', 55, 55).no).toBe('Nobody has seen this place yet')
            expect(p.build('house', 8, -4)).toBe(false)
            p.pick([1, 2, 3].slice(0, many))
            expect(p.build('house', -14, 4)).toBe(true)
            expect(p.state.stock.wood).toBe(270)
            const h = p.state.houses.at(-1)!, room = p.state.room!
            expect([h.done, h.item, h.wide]).toEqual([false, 'family-house', 10])
            let t = 0, last = 0
            while (!p.state.houses.at(-1)!.done && t < 90) { p.step(0.05); t += 0.05; const g = p.state.houses.at(-1)!.progress; expect(g).toBeGreaterThanOrEqual(last); last = g; if (g > 0 && g < 1) expect(one(p, 1).why).toBe('building-rule.2') }
            expect(p.state.said).toBe('The family house is finished.')
            run(p, 1.2)
            expect(p.state.room).toBe(room + NUM['family-house.room'])
            return t
        })
        expect(took[1]).toBeLessThan(took[0] - 5)
    })
    test('not without the rule, nor the wood, nor what is in scratch; given up, its cost comes back', () => {
        expect(game(['building-rule']).cannotBuild('house')).toMatch(/Building rule/)
        const p = game(['wandering-rule', 'advancing-rule'])
        expect(p.cannotBuild('market')).toBe('Not enough wood')
        expect(p.build('market', -14, 4)).toBe(false)
        p.build('house', -14, 4)
        const id = p.state.houses.at(-1)!.id
        expect(p.state.people.filter(q => q.at === id).length).toBe(1)
        p.giveUp(id)
        expect([p.state.stock.wood, p.state.houses.length]).toEqual([100, 1])
        const q = new Match(num, (a, b) => ITEMS.choice(a, b), () => true, 128, i => i !== 'family-house' && !i.endsWith('-people'))
        expect(q.kinds).not.toContain('house')
    })
    test('repairing: mended by those sent, for a part of its cost', () => {
        const p = game(['wandering-rule'])
        p.pick([1, 2])
        p.build('house', -14, 4)
        run(p, 40)
        const b = [...p.world.buildings.values()].find(o => o.type === 'house')!, wood = p.world.players[0].res.wood
        expect(p.help(b.id)).toBe(false)
        b.hp = b.maxHp * 0.8
        expect(p.help(b.id)).toBe(true)
        run(p, 5)
        expect(one(p, 1).why).toBe('repairing-rule.1')
        run(p, 40)
        expect(b.hp).toBe(b.maxHp)
        expect(wood - p.world.players[0].res.wood).toBeCloseTo(30 * 0.2 / 4, 1)
    })
    test('a field: built, worked by two, sown again for wood, empty without it', () => {
        const p = game(['wandering-rule'], 3)
        p.world.players[0].res.wood = 95
        p.pick([1])
        p.build('farm', -16, 0)
        run(p, 26)
        const f = p.state.houses.at(-1)!
        expect(f.done).toBe(true)
        p.pick([1, 2, 3])
        p.help(f.id)
        const at = new Set<number>()
        run(p, 110, () => { at.add(p.state.houses.at(-1)!.workers); expect(p.state.people.filter(q => q.why === 'farming-rule.2').length).toBeLessThanOrEqual(2) })
        expect(at.has(2)).toBe(true)
        expect(p.state.stock.wood).toBe(5)
        expect(p.state.stock.food).toBe(260)
        expect(p.state.said).toMatch(/not enough wood to sow/)
    })
    test('hunting: the deer is shot, then its meat brought home; ore from its rock', () => {
        const p = game(['wandering-rule'], 2, [{...tree(12, -6, 15), kind: 'deer', what: 'food', item: 'deer'}, {...tree(-9, -6, 5), kind: 'ore', what: 'ore', item: 'ore-outcrop', wide: 2.6}]), whys = new Set<string>()
        p.pick([1])
        p.gather(p.state.sources[0].id)
        p.pick([2])
        p.gather(p.state.sources[1].id)
        run(p, 60, () => whys.add(one(p, 1).why))
        expect([p.state.stock.food, p.state.stock.ore]).toEqual([215, 5])
        for (const w of ['hunting-rule.1', 'hunting-rule.2', 'delivery-rule.1']) expect([...whys]).toContain(w)
        expect(p.state.sources[0].alive).toBe(false)
        const no = game(['hunting-rule'], 1, [{...tree(12, -6, 15), kind: 'deer', what: 'food', item: 'deer'}])
        no.pick([1])
        no.gather(no.state.sources[0].id)
        expect(no.state.said).toMatch(/Hunting rule is in scratch/)
    })
    test('to the nearest place that takes it', () => {
        const p = game(['wandering-rule'], 1, [tree(-30, -30, 20)])
        p.world.players[0].res.wood = 300
        p.world.options.revealMap = true
        p.pick([1])
        p.send(-30, -24)
        run(p, 30)
        p.build('lumber', -40, -22)
        // (built, whoever built it goes to work beside it)
        let near = Infinity
        run(p, 90, () => { const q = one(p, 1); near = Math.min(near, Math.hypot(q.x, q.z - 10)) })
        expect(p.state.houses.at(-1)!.done).toBe(true)
        expect(p.state.stock.wood).toBe(300 - 100 + 20)
        expect(near).toBeGreaterThan(20)
    })
    test('the market: bought dearer each time, sold cheaper; not without the rule', () => {
        expect(game().cannotBuild('market')).toBe('It comes with the tile age')
        const p = game(['wandering-rule', 'advancing-rule'], 3)
        Object.assign(p.world.players[0].res, {wood: 400, ore: 300})
        p.trade('food', true)
        expect(p.state.stock.food).toBe(200)
        p.pick([1, 2, 3])
        expect(p.fit('market', -16, 0).no).toBe(null)
        p.build('market', -16, 0)
        run(p, 80)
        const {buy, sell} = p.state.prices.food
        expect(buy).toBeGreaterThan(sell)
        p.trade('food', true)
        expect([p.state.stock.food, p.state.stock.ore]).toEqual([300, 300 - buy])
        expect(p.state.prices.food.buy).toBeGreaterThan(buy)
    })
    test('from age to age: two kinds of buildings, paid, waited for; then what comes with it, and the town changes from its centre outwards', () => {
        const p = game(['wandering-rule'], 3)
        Object.assign(p.world.players[0].res, {food: 1000, wood: 1000})
        const hall = p.state.houses[0].id, on = () => p.lessons(hall).find(l => l.id === 'age1')!
        expect(p.state.next).toEqual({id: 'age1', item: 'tile-age', needs: 2, have: 0, missing: ['granary', 'sawmill', 'quarry', 'training yard']})
        expect(on().no).toBe('Needs 2 of: granary, sawmill, quarry, training yard')
        p.pick([1, 2, 3])
        p.build('granary', -14, 2)
        run(p, 40)
        p.pick([1, 2, 3])
        p.build('lumber', 14, 26)
        run(p, 50)
        expect(on().no).toBe(null)
        const food = p.state.stock.food
        p.learn(hall, 'age1')
        expect(p.state.stock.food).toBe(food - NUM['tile-age.food'])
        run(p, 10)
        expect(on().going).toBeGreaterThan(0.1)
        expect(p.cannotBuild('market')).toBe('It comes with the tile age')
        p.forget('age1')
        expect(p.state.stock.food).toBe(food)
        p.learn(hall, 'age1')
        run(p, NUM['tile-age.time'] + 0.4)
        expect([p.state.age, p.state.said]).toEqual([1, 'The tile age has begun.'])
        const looks = () => p.state.houses.filter(h => h.looks).map(h => h.looks!.Age)
        expect(looks()).toEqual([0, 0])
        run(p, 2.4)
        expect(looks()).toEqual([1, 0])
        run(p, 2)
        expect(looks()).toEqual([1, 1])
        expect(p.cannotBuild('market')).toBe(null)
        expect(p.state.next!.id).toBe('age2')
    })
    test('learning: at its building, paid, one after another; learned, it counts; not without the rule, nor in scratch', () => {
        const p = game(['wandering-rule'], 3)
        Object.assign(p.world.players[0].res, {food: 1000, wood: 1000})
        p.pick([1, 2, 3])
        p.build('lumber', -14, 2)
        run(p, 40)
        const id = p.state.houses.at(-1)!.id, by = p.world.gatherRate(0, 'tree')
        expect(p.lessons(id).map(l => [l.item, l.no])).toEqual([['felling-axe-technology', null], ['two-man-saw-technology', 'It comes with the glass age']])
        p.learn(id, 'fellingaxes')
        run(p, NUM['felling-axe-technology.time'] + 0.4)
        expect(p.state.said).toBe('Learned: felling axe.')
        expect(p.world.gatherRate(0, 'tree')).toBeCloseTo(by * 1.15, 6)
        expect(p.lessons(id).map(l => l.id)).toEqual(['twomansaw'])
        const q = game(['wandering-rule', 'research-rule', 'advancing-rule'])
        expect([q.lessons(q.state.houses[0].id), q.state.next]).toEqual([[], null])
    })
    test('farmers go about among the grain', () => {
        const p = game(['wandering-rule'], 2), at: [number, number][] = []
        p.world.players[0].res.wood = 300
        p.pick([1, 2])
        p.build('farm', -16, 0)
        run(p, 20)
        const f = p.state.houses.at(-1)!
        run(p, 60, () => { for (const q of p.state.people) if (q.doing === 'gather') at.push([q.x - f.x, q.z - f.z]) })
        expect(at.length).toBeGreaterThan(300)
        for (const [x, z] of at) expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(f.wide / 2)
        expect(new Set(at.map(([x, z]) => Math.round(x / 2) + ',' + Math.round(z / 2))).size).toBeGreaterThan(5)
    })
    test('who has nothing to do is known', () => {
        const p = game(['wandering-rule'])
        run(p, 10)
        expect(p.idle.length).toBe(2)
        p.pick([1])
        p.gather(p.state.sources[0].id)
        expect(p.idle.map(q => q.id)).toEqual([2])
    })
    test('sight: known where someone has been; with no rule of it, all is known; a town without an end is never beaten', () => {
        const p = game()
        expect([p.seen(0, 10), p.seen(-60, 60)]).toEqual([true, false])
        expect(game(['sight-rule']).seen(-60, 60)).toBe(true)
        const none = game([], 1, [], [])
        none.world.run(200)
        expect(none.world.units.size).toBe(2)
    })
    test('the steps in words are those that run', () => {
        const items = JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')).items as {id: string, steps?: string[]}[], code = readFileSync(new URL('../../../examples/grammar-rts/sim/world.ts', import.meta.url), 'utf8')
        const said = [...code.matchAll(/'([a-z-]+-rule)\.(\d)'/g)]
        expect(said.length).toBeGreaterThan(10)
        for (const [, id, n] of said) expect(items.find(i => i.id === id)?.steps?.[Number(n) - 1], `${id} step ${n}`).toBeTruthy()
    })
})

/** a field of battle: no town, all rules but those of the ages; so many of a kind for each side, face to face */
const UNIT: Record<Soldier, UnitType> = {'axe-fighter': 'hewer', 'spear-fighter': 'pikeward', 'archer': 'yewbow', 'rider': 'outrider', 'battering-ram': 'gatebreaker', 'stone-thrower': 'stonecaster'}
const field = (off: RuleId[] = []) => game(['wandering-rule', 'patrol-rule', 'advancing-rule', ...off], 0, [], [])
const put = (p: Match, owner: number, kind: Soldier, x: number, z: number) => { const u = p.world.spawnUnit(owner, UNIT[kind], x + 64, z + 64); return u.id }
const battle = (a: Soldier, na: number, b: Soldier, nb: number) => {
    let won = 0
    for (const seed of [1, 2, 3]) {
        const p = field()
        for (let k = 0; k < seed * 7; k++) p.world.rng.next()
        for (let k = 0; k < na; k++) put(p, 0, a, -10, k * 1.3)
        for (let k = 0; k < nb; k++) put(p, 1, b, 6, k * 1.3)
        run(p, 90)
        const left = (o: number) => [...p.world.units.values()].filter(u => u.owner === o && u.type !== 'pathfinder').reduce((n, u) => n + u.hp / p.world.maxHp(u), 0) / (o ? nb : na)
        won += left(0) - left(1)
    }
    return won / 3
}

describe('fighting', () => {
    const cost = (k: Soldier) => ['food', 'wood', 'ore', 'stone'].reduce((n, r) => n + NUM[k + '.' + r], 0), many = (k: Soldier) => Math.round(900 / cost(k))
    test.each([['spear-fighter', 'rider'], ['rider', 'archer'], ['archer', 'axe-fighter'], ['axe-fighter', 'spear-fighter']] as const)('for the same cost %s beats %s', (a, b) => {
        expect(battle(a, many(a), b, many(b))).toBeGreaterThan(0.1)
    })
    test('idle soldiers go for whom they see; hit, they hit back; the fallen are seen a while; not without the rule', () => {
        const p = field()
        put(p, 0, 'axe-fighter', 0, 0)
        put(p, 1, 'archer', 9, 0)
        let why = '', fell = 0, arrows = 0
        run(p, 40, () => { why ||= p.state.people.find(q => q.doing === 'fight')?.why ?? ''; fell = Math.max(fell, p.state.fallen.length); arrows = Math.max(arrows, p.state.flying.length) })
        expect([why, fell]).toEqual(['fighting-rule.1', 1])
        expect(arrows).toBeGreaterThan(0)
        expect(p.state.alarm).not.toBe(null)
        const still = field(['fighting-rule'])
        put(still, 0, 'axe-fighter', 0, 0)
        const foe = put(still, 1, 'battering-ram', 5, 0)
        run(still, 5)
        still.pick(still.state.people.filter(q => q.kind === 'axe-fighter').map(q => q.id))
        still.attack(foe)
        expect(still.state.said).toMatch(/Fighting rule is in scratch/)
        run(still, 5)
        expect(still.world.units.get(foe)!.hp).toBe(NUM['battering-ram.health'])
    })
    test('idle soldiers come when something of theirs is attacked near them, though they do not see it; not from too far', () => {
        const helps = NUM['fighting-rule.help'], comes = (help: number) => {
            NUM['fighting-rule.help'] = help
            const p = game(['wandering-rule', 'patrol-rule', 'advancing-rule'], 0, [], [town([], {x0: -5, z0: 6, x1: 5, z1: 14})])
            put(p, 0, 'axe-fighter', -28, -18)
            const ram = put(p, 1, 'battering-ram', 3, 17)
            p.world.obey({c: 'attack', p: 1, ids: [ram], target: p.state.houses[0].id})
            run(p, 45)
            const u = p.world.units.get(ram)!, me = p.state.people.find(q => q.kind === 'axe-fighter')!
            return Math.hypot(u.x - 64 - me.x, u.z - 64 - me.z) < 4 ? 'comes' : 'stays'
        }
        expect([comes(60), comes(10)]).toEqual(['comes', 'stays'])
        NUM['fighting-rule.help'] = helps
    })
    test('foes are seen only where one looks', () => {
        const p = field()
        put(p, 0, 'axe-fighter', 0, 0)
        put(p, 1, 'battering-ram', 50, 50)
        put(p, 1, 'battering-ram', 8, 8)
        run(p, 1)
        expect(p.state.foes.map(f => [f.kind, f.foe])).toEqual([['battering-ram', true]])
    })
    test('trained at their buildings, for what their pages say; with room, and in their age', () => {
        const p = game(['wandering-rule', 'advancing-rule'], 4)
        Object.assign(p.world.players[0].res, {food: 500, wood: 500, ore: 500})
        p.pick([1, 2, 3, 4])
        p.build('barracks', -16, 0)
        run(p, 40)
        const id = p.state.houses.at(-1)!.id
        expect(p.recruits(id).map(r => [r.kind, r.no])).toEqual([['axe-fighter', null], ['spear-fighter', null]])
        const {ore} = p.state.stock
        p.pickHouse(id)
        p.train('axe-fighter', id)
        expect(ore - p.state.stock.ore).toBe(NUM['axe-fighter.ore'])
        expect(p.state.queue.map(q => q.kind)).toEqual(['axe-fighter'])
        expect(p.recruits(id)[0].no).toMatch(/No room/)
        run(p, NUM['axe-fighter.time'] + 1)
        expect(p.state.people.at(-1)!.kind).toBe('axe-fighter')
        expect(p.state.said).toBe('A new axe fighter has come out.')
        const young = game(['wandering-rule'], 4)
        Object.assign(young.world.players[0].res, {food: 500, wood: 500, ore: 500})
        young.pick([1, 2, 3, 4])
        young.build('barracks', -16, 0)
        run(young, 40)
        expect(young.recruits(young.state.houses.at(-1)!.id)[1].no).toBe('It comes with the tile age')
    })
    test('a wall drawn round a corner is closed; its gate lets one\'s own people through and no others', () => {
        const p = game(['wandering-rule', 'patrol-rule', 'advancing-rule', 'sight-rule'], 4, [])
        Object.assign(p.world.players[0].res, {wood: 900, stone: 900})
        run(p, 1)
        const line: [number, number][] = [[-15, -17], [15, -17], [15, -5]], w = p.wall(line)
        expect([w.no, w.steps.every(s => s.ok), w.cost.wood]).toEqual([null, true, w.steps.length * NUM['town-wall.wood']])
        for (const [k, s] of w.steps.entries()) if (k) expect(Math.abs(s.x - w.steps[k - 1].x) + Math.abs(s.z - w.steps[k - 1].z)).toBe(2)
        expect(p.wall([[-60, -60], [-50, -60]]).no).toBe('Too far from the town')
        p.pick([1, 2, 3, 4])
        expect(p.buildWall(line)).toBe(true)
        run(p, 120)
        const walls = () => p.state.houses.filter(h => h.type === 'wall')
        expect(walls().length).toBe(w.steps.length)
        expect(walls().every(h => h.done)).toBe(true)
        expect(p.fit('house', 0, -17).no).toBe('The town wall is in the way')
        expect(p.fit('gate', 0, -17).no).toBe(null)
        expect(p.build('gate', 0, -17)).toBe(true)
        expect(walls().length).toBe(w.steps.length - 3)
        run(p, 60)
        expect(p.state.houses.at(-1)!.done).toBe(true)
        p.pick([1])
        p.send(0, -24)
        const through: number[] = []
        run(p, 30, () => { const q = one(p, 1); if (Math.abs(q.z + 17) < 0.8) through.push(q.x) })
        expect(one(p, 1).z).toBeLessThan(-22)
        for (const x of through) expect(Math.abs(x)).toBeLessThan(4)
        const g = p.world.grid, at = [Math.floor(64), Math.floor(64 - 17)] as const
        expect([g.passable(...at, 0), g.passable(...at, 1)]).toEqual([true, false])
    })
    test('a watchtower shoots; the horn: in, healed, and out again to work', () => {
        const p = game(['wandering-rule', 'patrol-rule', 'advancing-rule'], 3)
        Object.assign(p.world.players[0].res, {wood: 900, stone: 900})
        p.pick([1, 2, 3])
        p.build('tower', -14, -2)
        run(p, 60)
        expect(p.state.houses.at(-1)!.done).toBe(true)
        const foe = put(p, 1, 'axe-fighter', -25, -2)
        p.pick([2])
        p.gather(p.state.sources[0].id)
        p.world.units.get(2)!.hp = 10
        p.sound()
        expect(p.state.horn).toBe(true)
        run(p, 34)
        expect(p.state.houses.reduce((n, h) => n + h.inside, 0)).toBe(3)
        expect(one(p, 2).why).toBe('sheltering-rule.2')
        expect(one(p, 2).health).toBeGreaterThan(0.6)
        expect(p.world.units.has(foe)).toBe(false)
        p.sound()
        run(p, 3)
        expect(p.state.houses.reduce((n, h) => n + h.inside, 0)).toBe(0)
        expect(one(p, 2).job).not.toBe(null)
    })
    test('engines break buildings and leave people alone; what falls is said', () => {
        const p = game(['wandering-rule', 'patrol-rule', 'advancing-rule'], 1)
        p.build('house', -14, 4)
        run(p, 40)
        const ram = put(p, 1, 'battering-ram', -26, 4)
        p.world.obey({c: 'attack', p: 1, ids: [ram], target: p.state.houses.at(-1)!.id})
        const {health} = p.state.houses.at(-1)!
        run(p, 24)
        expect(p.state.houses.at(-1)!.health).toBeLessThan(health)
        run(p, 80)
        expect(p.state.houses.map(h => h.type)).toEqual(['hall'])
        expect(p.state.people.length).toBe(2)
    })
    test('raiders come out of the wilds when the rule says, and not without it', () => {
        NUM['raiding-rule.first'] = 1
        const p = game(['wandering-rule', 'patrol-rule'], 2), q = game(['raiding-rule'], 2)
        const foes = (m: Match) => [...m.world.units.values()].filter(u => u.owner !== 0).length
        p.world.run(50)
        expect(foes(p)).toBe(0)
        p.world.run(20)
        expect(foes(p)).toBeGreaterThan(0)
        q.world.run(70)
        expect(foes(q)).toBe(0)
        // they go home again
        NUM['raiding-rule.stay'] = 1
        p.world.run(140)
        expect(foes(p)).toBe(0)
        NUM['raiding-rule.stay'] = 4
        NUM['raiding-rule.first'] = 10
    })
    test('a plain order goes there, an attack fights on its way, a queued one comes after', () => {
        const p = game(['wandering-rule', 'patrol-rule'], 2), id = put(p, 0, 'axe-fighter', 10, -14), order = () => p.world.units.get(id)!.order as {kind: string, attackMove?: boolean}
        p.step(0)
        p.pick([id])
        p.send(20, -20)
        expect([order().kind, !!order().attackMove]).toEqual(['move', false])
        p.send(20, -20, true)
        expect(order().attackMove).toBe(true)
        const [v] = men(p)
        p.pick([v.id])
        p.gather(p.state.sources[0].id)
        p.send(-20, -20, false, true)
        expect(p.world.units.get(v.id)!.order!.kind).toBe('gather')
        expect(p.world.units.get(v.id)!.queue.length).toBeGreaterThan(0)
    })
    test('several buildings are picked at once; what waits is seen and taken back; where they go first', () => {
        const p = game(['wandering-rule', 'patrol-rule'], 2), hall = () => p.state.houses.find(h => h.type === 'hall')!, {food} = p.state.stock
        p.pickHouse(hall().id, [hall().id])
        expect([p.state.pickedHouses.length, p.state.townPicked]).toEqual([1, true])
        p.train('villager', hall().id)
        expect(p.jobs(hall().id).map(j => j.kind)).toEqual(['villager'])
        p.takeBack(hall().id, 0)
        expect([p.jobs(hall().id).length, p.state.stock.food]).toEqual([0, food])
        p.rally(20, -20)
        p.step(0.05)
        expect(Math.hypot(hall().rally!.x - 20, hall().rally!.z + 20)).toBeLessThan(1.5)
        p.pick([])
        expect([p.state.pickedHouses, p.state.pickedHouse, p.state.townPicked]).toEqual([[], null, false])
    })
    test('what is only looked at is nobody to tell anything; a card says what someone can do', () => {
        const p = game(), [v] = men(p)
        p.pick([v.id])
        p.look({source: p.state.sources[0].id})
        expect([p.chosen.length, p.state.looked]).toEqual([0, {source: p.state.sources[0].id}])
        p.pick([v.id])
        expect(p.state.looked).toBe(null)
        const c = p.card(v.id)!
        expect(c.hp).toBe(c.most)
        expect(c.attack).toBeGreaterThan(0)
    })
    test('those picked go into shelter and come out again; dismissed they are gone', () => {
        const p = game(['wandering-rule', 'patrol-rule'], 2), hall = p.state.houses[0].id, [a, b] = men(p)
        p.pick([a.id])
        p.shelter()
        run(p, 20)
        expect(p.state.houses[0].inside).toBe(1)
        p.letOut(hall)
        run(p, 1)
        expect(p.state.houses[0].inside).toBe(0)
        p.pick([b.id])
        p.dismiss()
        run(p, 0.2)
        expect(men(p).map(q => q.id)).toEqual([a.id])
    })
    test('a message says how much it matters and where', () => {
        const p = game(['wandering-rule', 'patrol-rule'], 2), all: {text: string, kind: string, x?: number}[] = []
        p.told = n => all.push(n)
        p.state.stock.wood = 500
        p.world.players[0].res.wood = 500
        p.build('house', -14, 4)
        run(p, 60)
        const done = all.find(n => /finished/.test(n.text))!
        expect(done.kind).toBe('good')
        expect(Math.abs(done.x! + 14)).toBeLessThan(3)
    })
    test('each who is in the game is an item', () => { for (const k of ['villager', 'scout', ...Object.keys(UNIT)] as Kind[]) expect(ITEMS.items.has(k), k).toBe(true) })
})

describe('after the play test', () => {
    test('a hole of a few unseen tiles in known land is known; where the mist lies nothing can be built', () => {
        const p = game(), w = p.world, e = w.players[0].explored, at = (x: number, z: number) => Math.floor((z + 64) / 2) * w.map.w + Math.floor((x + 64) / 2)
        e.fill(1)
        const free = p.fit('house', 30, -30)
        expect(free.no).toBeNull()
        e[at(30, -30)] = 0
        e[at(32, -30)] = 0
        expect(p.fit('house', 30, -30).no).toBeNull()
        for (let z = -44; z < -16; z += 2) for (let x = 16; x < 44; x += 2) e[at(x, z)] = 0
        expect(p.fit('house', 30, -30).no).toBe('Nobody has seen this place yet')
    })
    test('a peaceful town has no end: a lit spire is a feast; a war that is won goes on in peace, a lost one stands still', () => {
        const p = game(), w = p.world
        const b = w.placeBuilding(0, 'monument', 40, 12, 0, true, undefined, undefined, undefined, true)!
        b.litAt = w.time
        w.events.push({e: 'lit', id: b.id, owner: 0})
        run(p, 1)
        expect(p.state.feast).toMatchObject({x: b.x - 64, z: b.z - 64})
        for (let k = 0; k < 60 * 12; k++) { w.run(1); p.step(0.05) }
        expect(p.state.over).toBeNull()
        p.state.over = {won: true, how: 'lantern', at: w.time}
        const t = p.state.time
        run(p, 2)
        expect(p.state.time).toBeCloseTo(t, 1)
        p.playOn()
        run(p, 2)
        expect(p.state.over).toBeNull()
        expect(p.state.time).toBeGreaterThan(t + 1.5)
    })
    test('who has nothing to do goes to a site left alone first, then to what there is least of; an order of the player comes first', () => {
        const p = game(['advancing-rule'], 3, [tree(9, -6, 900), {...tree(-9, -6, 900), kind: 'stone', what: 'stone', item: 'stone-outcrop'}]), w = p.world
        Object.assign(w.players[0].res, {food: 5000, wood: 5000, stone: 0, ore: 5000})
        const b = w.placeBuilding(0, 'house', 19, 19, 0, false)!
        run(p, 12)
        const order = (id: number) => w.units.get(id)!.order
        expect(men(p).filter(q => order(q.id)?.kind === 'build' && order(q.id)!.target === b.id)).toHaveLength(2)
        expect(men(p).filter(q => q.job && q.job !== 'stay' && q.job.what === 'stone')).toHaveLength(1)
        p.pick([1])
        p.send(-20, -20)
        run(p, 12)
        expect(one(p, 1).why).toMatch(/^sending-rule/)
    })
    test('soldiers at the hall go where the town is attacked, far away too', () => {
        const p = game(['wandering-rule', 'patrol-rule'], 1), w = p.world, h = w.placeBuilding(0, 'house', 50, 50, 0, true)!, u = w.spawnUnit(0, 'pikeward', 64, 60)
        w.players[0].lastAttackAt = [h.x, h.z]
        w.players[0].lastAttacked = w.time
        const d = () => Math.hypot(u.x - h.x, u.z - h.z), was = d()
        run(p, 1)
        expect(p.attacked).toMatchObject({x: h.x - 64, z: h.z - 64})
        run(p, 8)
        expect(was).toBeGreaterThan(40)
        expect(d()).toBeLessThan(was - 8)
    })
    test('no house stands on the lane or in the stream', () => {
        const p = game()
        p.world.players[0].explored.fill(1)
        expect(p.fit('house', 30, -30).no).toBeNull()
        p.ways = x => x > 28 && x < 32 ? 'lane' : null
        expect(p.fit('house', 30, -30).no).toBe('The lane is in the way')
        expect(p.build('house', 30, -30)).toBe(false)
        expect(p.fit('house', 44, -30).no).toBeNull()
    })
})
