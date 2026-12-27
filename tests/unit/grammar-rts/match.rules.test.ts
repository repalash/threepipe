/** The new game (examples/grammar-rts/play/match.ts): the one set of rules by the table's own numbers, each rule switched on by itself. */
import {readFileSync} from 'node:fs'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'
import {describe, expect, test} from 'vitest'
import {AGE_ITEMS, BUILT, ITEM_OF, Match, TECH_OF, type RuleId, type Source, type Standing} from '../../../examples/grammar-rts/play/match.js'

const NUM: Record<string, number> = {
    'villager.speed': 2, 'scout.speed': 3.4, 'villager.sight': 14, 'scout.sight': 24, 'sight-rule.town': 26, 'wandering-rule.stands': 2, 'wandering-rule.strolls': 0.5, 'wandering-rule.wide': 8, 'patrol-rule.rests': 0.3, 'sending-rule.apart': 1, 'sending-rule.stay': 20,
    'gathering-rule.carry': 5, 'gathering-rule.wood': 0.5, 'gathering-rule.food': 0.5, 'gathering-rule.stone': 1, 'gathering-rule.looks': 20, 'training-rule.villager': 50, 'training-rule.scout': 80, 'training-rule.villagerTime': 3, 'training-rule.scoutTime': 4, 'training-rule.queue': 2,
    'housing-rule.room': 6, 'starting-stock-rule.food': 200, 'starting-stock-rule.wood': 100, 'starting-stock-rule.stone': 0, 'starting-stock-rule.ore': 0, 'ore-outcrop.seconds': 0.8, 'deer.seconds': 0.5, 'farming-rule.seconds': 0.6, 'farming-rule.food': 30, 'farming-rule.seed': 40,
}
// (the buildings as the table has them)
const ITEMS = new Table(JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')) as {items: Item[]})
for (const id of new Set([...Object.values(ITEM_OF), ...Object.values(TECH_OF), ...AGE_ITEMS])) for (const [k, v] of Object.entries(ITEMS.get(id).settings ?? {})) if (typeof v.value === 'number') NUM[id + '.' + k] ??= v.value
const num = (a: string, b: string) => { const v = NUM[a + '.' + b]; if (v === undefined) throw new Error(`no number ${a}.${b}`); return v }
const tree = (x: number, z: number, left = 12): Omit<Source, 'id'> => ({item: 'small-tree', index: 0, part: 0, x, z, what: 'wood', kind: 'tree', left, wide: 1})
const HOUSE = {x0: -5, z0: 6, x1: 5, z1: 14}
const town = (solid: Standing['solid'] = [], lot = HOUSE): Standing => ({type: 'hall', turn: 0, lot, house: HOUSE, solid, door: [0, 5.1]})
const game = (off: RuleId[] = [], villagers = 2, sources = [tree(8, -4), tree(11, -4)], stands = [town()]) => {
    const p = new Match(num, (a, b) => ITEMS.choice(a, b), r => !off.includes(r), 128)
    p.restart({yard: {x: 0, z: 0}, round: [[-20, -20], [20, -20], [20, 30]], villagers, scouts: 1, sources, buildings: stands})
    return p
}
const run = (p: Match, seconds: number, each?: () => void) => { for (let t = 0; t < seconds; t += 0.05) { p.step(0.05); each?.() } }
const men = (p: Match) => p.state.people.filter(q => q.kind === 'villager')
const one = (p: Match, id: number) => p.state.people.find(q => q.id === id)!

describe('the rules of the new game', () => {
    test('wandering: they stand, stroll and act out work, and say which step it is; without the rule they stand', () => {
        const p = game(), seen = new Set<string>()
        run(p, 60, () => p.state.people.forEach(q => { seen.add(q.why); expect(q.doing === 'mime').toBe(q.why === 'wandering-rule.3') }))
        for (const w of ['wandering-rule.1', 'wandering-rule.2', 'wandering-rule.3', 'patrol-rule.1', 'patrol-rule.2']) expect([...seen]).toContain(w)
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
        expect(one(p, 1).why).toMatch(/^wandering-rule/)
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
        expect(p.state.said).toMatch(/no more wood/)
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
        const q = new Match(num, (a, b) => ITEMS.choice(a, b), () => true, 128, i => i !== 'family-house')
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
        expect(p.state.next).toEqual({id: 'age1', item: 'tile-age', needs: 2, have: 0, missing: ['granary', 'sawmill', 'quarry']})
        expect(on().no).toBe('Needs 2 of: granary, sawmill, quarry')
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
        const p = game()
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
