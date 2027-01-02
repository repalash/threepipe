import {beforeEach, describe, expect, it, vi} from 'vitest'

vi.mock('../../examples/_age-of-internet/data', async(load) => (await import('./age-of-internet-small')).small(await load()))
import {FLOWS, NPCS, PEOPLE, PLACES, ResourceId, RESOURCES, TypeId, TYPES} from '../../examples/_age-of-internet/data'
import {isA, kinds, things, trait} from '../../examples/_age-of-internet/engine'

describe('Age of Internet: the tables', () => {
    it('resources are in a tree of types, and a thing is one of every type above it', () => {
        expect(kinds('book')).toEqual(['book', 'crafts', 'goods'])
        expect(kinds('metal')).toEqual(['metal', 'scrap', 'goods'])
        expect([isA('computer', 'goods'), isA('book', 'goods'), isA('metal', 'goods'), isA('apples', 'goods')]).toEqual([true, true, true, false])
        expect(things('crafts').slice(0, 3)).toEqual(['book', 'puzzles', 'map'])
        // no two of the same name, no type that is in itself
        expect(Object.keys(TYPES).filter(k => k in RESOURCES)).toEqual([])
        for (const k of [...Object.keys(TYPES), ...Object.keys(RESOURCES)]) expect(kinds(k as TypeId).length).toBeLessThan(6)
    })

    it('every person has a level of money, food and energy, and cash is an item as well', () => {
        expect(things('person')).toEqual(['cash', 'fed', 'energy'])
        expect([isA('cash', 'money'), isA('cash', 'person')]).toEqual([true, true])
        for (const k of things('person')) expect(trait(k, 'level'), k).toBeTruthy()
        // whoever comes into the game has all of them, or none of a thing: nobody lacks a body
        for (const p of Object.values(PEOPLE)) for (const k of ['fed', 'energy'] as const) expect(p.owns[k], `${p.name}: ${k}`).toBeGreaterThan(0)
    })

    it('what is said of a type is true for all in it, unless they say otherwise', () => {
        expect(trait('book', 'price')).toBe(TYPES.crafts.price)
        expect(trait('map', 'price')).toBe(RESOURCES.map.price)
        expect(trait('computer', 'speeds')).toBe(TYPES.computers.speeds)
        expect(trait('metal', 'price')).toBeUndefined()
        for (const k of Object.keys(RESOURCES) as ResourceId[]) expect(trait(k, 'color'), k).toMatch(/^#/)
    })

    it('every row names only what there is', () => {
        const known = (o: object) => Object.keys(o).forEach(k => expect(k in RESOURCES || k in TYPES, k).toBe(true))
        for (const f of Object.values(FLOWS)) {
            known(f.takes)
            Object.keys(f.gives).forEach(k => expect(k in RESOURCES, k).toBe(true))
        }
        for (const p of Object.values(PLACES)) expect(Object.values(p.start ?? {}).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(p.room)
        for (const n of NPCS) if (n.craft) expect(n.craft in FLOWS).toBe(true)
    })
})

/** Somebody without work, who gets some here */
const MAKER = NPCS.findIndex(n => !n.craft)

// Only rows are added here, no rules: the game has to do the rest
describe('Age of Internet: adding to the tables', () => {
    // the tables as they are, each time
    beforeEach(() => {
        vi.resetModules()
        vi.doMock('../../examples/_age-of-internet/data', async(load) => (await import('./age-of-internet-small')).small(await load()))
    })
    const load = async(change: (data: any) => void) => {
        change(await import('../../examples/_age-of-internet/data'))
        return await import('../../examples/_age-of-internet/sim')
    }
    const foodColor = (sim: any) => sim.TYPES.food.color
    const minutes = (sim: any, g: any, n: number, each?: () => void) => {
        for (let i = 0; i < n * 60 * sim.TICKS; i++) {
            sim.step(g)
            each?.()
        }
    }

    it('a new type of thing, and somebody who makes it: the neighbours buy it', async() => {
        const sim: any = await load(d => {
            d.TYPES.toys = {name: 'Toys', in: 'crafts', price: 9}
            d.RESOURCES.robot = {name: 'Robot', in: 'toys', one: 'a robot'}
            d.FLOWS.tinker = {does: 'Builds a toy robot', takes: {}, gives: {robot: 1}, steps: [{name: 'robot', ticks: 600}], most: 4}
            Object.assign(d.NPCS[MAKER], {kind: 'npc1', life: d.LIVES[1], craft: 'tinker', owns: {cash: 50, robot: 2}})
        }), g = sim.createGame(3), start = sim.total(g, 'robot')
        for (const n of g.npcs) n.has.computer = 1
        let sold = 0
        minutes(sim, g, 64, () => g.sales.forEach((o: any) => o.by === MAKER && sold++))
        expect(sold).toBeGreaterThan(1)
        expect(sim.total(g, 'robot')).toBe(start + g.net.robot)
        expect(g.npcs.some((n: any, i: number) => i !== MAKER && n.has.robot > 0)).toBe(true)
    })

    it('goods are made of other goods: somebody buys what they need from the others, and sells what they make of it', async() => {
        const sim: any = await load(d => {
            d.RESOURCES.atlas = {name: 'Atlas', in: 'crafts', one: 'an atlas', price: 29}
            d.FLOWS.bind = {does: 'Binds an atlas', takes: {map: 1, book: 1}, gives: {atlas: 1}, steps: [{name: 'atlas', ticks: 300}], most: 4}
            Object.assign(d.NPCS[MAKER], {kind: 'npc1', life: d.LIVES[1], craft: 'bind', owns: {cash: 90}})
        }), g = sim.createGame(2), bought = new Set<string>()
        minutes(sim, g, 24, () => {
            if (g.npcs[MAKER].holds) bought.add(g.npcs[MAKER].holds.what)
        })
        expect([bought.has('map'), bought.has('book')]).toEqual([true, true])
        // one of each went into every one of them
        expect(g.net.atlas).toBeGreaterThan(0)
        for (const k of ['atlas', 'map', 'book']) expect(sim.total(g, k), k).toBe(sim.total(sim.createGame(3), k) + (g.net[k] ?? 0))
    })

    it('one thing in several groups: apples are food, and go into a pie too', async() => {
        const sim: any = await load(d => {
            d.TYPES.ingredients = {name: 'Ingredients', in: 'goods', price: 1, color: '#123456'}
            d.RESOURCES.apples.in = ['food', 'ingredients']
            d.RESOURCES.pie = {name: 'Pie', in: ['crafts', 'food'], one: 'a pie', price: 9}
            d.FLOWS.pie = {does: 'Bakes a pie', takes: {ingredients: 2}, gives: {pie: 1}, steps: [{name: 'pie', ticks: 300}], most: 4}
            Object.assign(d.NPCS[MAKER], {kind: 'npc1', life: d.LIVES[1], craft: 'pie', owns: {cash: 60, apples: 6}})
        }), g = sim.createGame(3)
        expect(sim.kinds('apples')).toEqual(['apples', 'food', 'ingredients', 'goods'])
        expect([sim.isA('apples', 'food'), sim.isA('apples', 'goods'), sim.isA('pie', 'food')]).toEqual([true, true, true])
        // the main group comes first, and what only the other one says is true too
        expect([sim.trait('apples', 'color'), sim.trait('apples', 'price'), sim.trait('pie', 'pack')]).toEqual([foodColor(sim), 5, 3])
        minutes(sim, g, 16)
        expect(g.net.pie).toBeGreaterThan(1)
        for (const k of ['pie', 'apples']) expect(sim.total(g, k), k).toBe(sim.total(sim.createGame(3), k) + (g.net[k] ?? 0))
        // and people still eat
        for (const n of g.npcs) expect(sim.fedOf(n), n.name).toBeGreaterThan(20)
    })

    it('a type can be in several, and in a circle by mistake: every one counts once', async() => {
        const sim: any = await load(d => {
            d.TYPES.gear = {name: 'Gear', in: ['goods', 'computers']}
            d.TYPES.computers.in = ['goods', 'gear']
        })
        expect(sim.kinds('computer')).toEqual(['computer', 'computers', 'goods', 'gear'])
    })

    it('a builder too: they wait until all is there, and then the work begins', async() => {
        const sim: any = await load(d => {
            d.RESOURCES.keys = {name: 'Keyboard', in: 'scrap', one: 'a keyboard'}
            d.FLOWS.build.takes = {metal: 1, keys: 1}
            d.PLACES.metal.start = {metal: 1, keys: 1}
        }), g = sim.createGame(1)
        sim.step(g, [{type: 'role', role: 'builder'}])
        for (let i = 0; i < 3 * sim.HOUR && !sim.inStock(g); i++) sim.step(g)
        expect([sim.inStock(g), g.places.metal.filter(Boolean).length, g.net.metal, g.net.keys, g.net.computer]).toEqual([1, 0, -1, -1, 1])
        // no keyboard, no computer
        g.places.metal[0] = 'metal'
        minutes(sim, g, 0.5)
        expect([g.you.job, sim.inStock(g)]).toEqual(['stuck', 1])
    })

    it('another food: people eat whatever food they have', async() => {
        const sim: any = await load(d => {
            d.RESOURCES.bread = {name: 'Bread', in: 'food', one: 'bread', price: 4}
            for (const n of d.NPCS) n.owns = {...n.owns, apples: 0, bread: 6}
        }), g = sim.createGame(1)
        minutes(sim, g, 9)
        expect(g.net.bread).toBeLessThan(-5)
    })

    it('another thing about people: it goes down by the hour, and slows down their work', async() => {
        const sim: any = await load(d => {
            d.RESOURCES.rest = {name: 'Calm', in: 'person', one: 'rest', most: 100, perHour: -100 / 24, speedAt: [[0, 0.25], [50, 1]], low: 50}
            d.PEOPLE.npc1.owns.rest = 100
        }), g = sim.createGame(1), [n] = g.npcs
        expect([n.has.rest, sim.workSpeed(n)]).toEqual([100, 1])
        minutes(sim, g, 12)
        expect([sim.amount(n.has, 'rest'), sim.workSpeed(n)]).toEqual([0, 0.25])
    })

    it('another person: a house, a craft and a day of their own', async() => {
        const sim: any = await load(d => {
            d.NPCS.splice(8, 1, {kind: 'npc1', name: 'Lena', trade: 'writer', house: d.NPCS[8].house, building: 'house', floor: 0, family: 2, seat: 'sits', craft: 'write', life: {wakes: 7, out: [[10, 15]], dinner: 18, evening: 'rests', sleeps: 22, goes: ['garden', 'visit']}})
        }), g = sim.createGame(1), lena = g.npcs[8], did = new Set<string>()
        lena.has.apples = 1
        expect([lena.name, lena.has]).toEqual(['Lena', {cash: 60, apples: 1, fed: 100, energy: 90}])
        minutes(sim, g, 50, () => {
            did.add(lena.doing)
        })
        // one of the family goes shopping for all of them
        for (const o of ['home', 'eats', 'sleeps', 'strolls']) expect(did.has(o), o).toBe(true)
        expect(sim.fedOf(lena)).toBeGreaterThan(30)
    })

    it('something else to be, and something else to buy: a row each', async() => {
        let d_: any
        const sim: any = await load(d => {
            d_ = d
            d.ROLES.scrapper = {name: 'Scrapper', does: ['build', 'fetch'], says: 'Does both.'}
            d.RESOURCES.radio = {name: 'Radio', in: 'improvements', one: 'a radio', price: 30, team: {works: 2}, says: 'All work to music.'}
            d.PEOPLE.main.owns.cash = 30 + d.GOODS.stand.price
        }), g = sim.createGame(1)
        sim.step(g, [{type: 'role', role: 'scrapper'}, {type: 'buy', what: 'radio'}])
        expect([sim.teamHas(g, 'works'), g.you.has.cash]).toEqual([2, d_.GOODS.stand.price])
        for (const k of d_.STUFF) g.places[k].fill(undefined, 1)
        // one is made, and then another one is brought and made
        for (let i = 0; i < 6 * sim.HOUR && sim.inStock(g) < 2; i++) sim.step(g)
        expect(sim.inStock(g)).toBe(2)
    })
})
