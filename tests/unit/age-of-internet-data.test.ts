import {beforeEach, describe, expect, it, vi} from 'vitest'
import {ATTRIBUTES, FLOWS, NPCS, PLACES, ResourceId, RESOURCES, TypeId, TYPES} from '../../examples/_age-of-internet/data'
import {isA, kinds, things, trait} from '../../examples/_age-of-internet/engine'

describe('Age of Internet: the tables', () => {
    it('resources are in a tree of types, and a thing is one of every type above it', () => {
        expect(kinds('book')).toEqual(['book', 'crafts', 'goods'])
        expect(kinds('tv')).toEqual(['tv', 'computerParts', 'parts'])
        expect([isA('computer', 'goods'), isA('book', 'goods'), isA('apples', 'goods')]).toEqual([true, true, false])
        expect(things('crafts')).toEqual(['book', 'puzzles', 'map'])
        // no two of the same name, no type that is in itself
        expect(Object.keys(TYPES).filter(k => k in RESOURCES)).toEqual([])
        for (const k of [...Object.keys(TYPES), ...Object.keys(RESOURCES)]) expect(kinds(k as TypeId).length).toBeLessThan(6)
    })

    it('what is said of a type is true for all in it, unless they say otherwise', () => {
        expect(trait('book', 'price')).toBe(TYPES.crafts.price)
        expect(trait('map', 'price')).toBe(RESOURCES.map.price)
        expect(trait('computer', 'speeds')).toBe(TYPES.computers.speeds)
        expect(trait('tv', 'price')).toBeUndefined()
        for (const k of Object.keys(RESOURCES) as ResourceId[]) expect(trait(k, 'color'), k).toMatch(/^#/)
    })

    it('every row names only what there is', () => {
        const known = (o: object) => Object.keys(o).forEach(k => expect(k in RESOURCES || k in TYPES, k).toBe(true))
        for (const f of Object.values(FLOWS)) {
            if (f.kind === 'move') expect([f.what in TYPES || f.what in RESOURCES, f.from in PLACES, f.to in PLACES]).toEqual([true, true, true])
            else known(f.takes)
            if (f.kind === 'make') Object.keys(f.gives).forEach(k => expect(k in RESOURCES, k).toBe(true))
            if (f.kind === 'use') Object.keys(f.adds).forEach(k => expect(k in ATTRIBUTES, k).toBe(true))
        }
        for (const p of Object.values(PLACES)) expect(Object.values(p.start ?? {}).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(p.room)
        for (const n of NPCS) expect(FLOWS[n.craft].kind).toBe('make')
    })
})

// Only rows are added here, no rules: the game has to do the rest
describe('Age of Internet: adding to the tables', () => {
    beforeEach(() => vi.resetModules())
    const load = async(change: (data: any) => void) => {
        change(await import('../../examples/_age-of-internet/data'))
        return await import('../../examples/_age-of-internet/sim')
    }
    const minutes = (sim: any, g: any, n: number, each?: () => void) => {
        for (let i = 0; i < n * 60 * sim.TICKS; i++) {
            sim.step(g)
            each?.()
        }
    }

    it('a new type of thing, and somebody who makes it: visitors and neighbours buy it', async() => {
        const sim: any = await load(d => {
            d.TYPES.toys = {name: 'Toys', in: 'crafts', price: 9}
            d.RESOURCES.robot = {name: 'Robot', in: 'toys', one: 'a robot'}
            d.FLOWS.tinker = {kind: 'make', does: 'Builds a toy robot', takes: {}, gives: {robot: 1}, steps: [{name: 'robot', ticks: 600}], most: 4}
            Object.assign(d.NPCS[2], {craft: 'tinker', owns: {cash: 50, robot: 2}})
        }), g = sim.createGame(3), start = sim.total(g, 'robot')
        for (const n of g.npcs) n.has.computer = 1
        let sold = 0
        minutes(sim, g, 16, () => g.sales.forEach((o: any) => o.by === 2 && sold++))
        expect(sold).toBeGreaterThan(4)
        expect(sim.total(g, 'robot')).toBe(start + g.net.robot)
        expect(g.npcs.some((n: any, i: number) => i !== 2 && n.has.robot > 0)).toBe(true)
    })

    it('another food: people eat whatever food they have', async() => {
        const sim: any = await load(d => {
            d.RESOURCES.bread = {name: 'Bread', in: 'food', one: 'bread', price: 4}
            for (const n of d.NPCS) n.owns = {...n.owns, apples: 0, bread: 6}
        }), g = sim.createGame(1)
        minutes(sim, g, 4)
        expect(g.net.bread).toBeLessThan(-5)
    })

    it('another attribute: it goes down by the hour, and slows down work together with energy', async() => {
        const sim: any = await load(d => {
            d.ATTRIBUTES.rest = {name: 'Rest', least: 0, most: 100, start: 100, perHour: -100 / 48, speed: [[0, 0.25], [50, 1]], low: 50}
        }), g = sim.createGame(1), you = g.you
        expect([you.is.rest, sim.workSpeed(you)]).toEqual([100, 1])
        minutes(sim, g, 9)
        expect([you.is.rest, you.is.energy, sim.workSpeed(you)]).toEqual([0, 0, 0.25 * 0.5])
    })

    it('one more person: a house, a craft and a day of their own', async() => {
        const sim: any = await load(d => {
            d.NPCS.push({kind: 'npc1', name: 'Lena', house: [8, 8], seat: 'sits', craft: 'write', sure: 1, life: {wakes: 7, out: [[12, 15]], dinner: 18, evening: 'rests', sleeps: 22, goes: ['garden', 'visit']}})
        }), g = sim.createGame(1), lena = g.npcs[4], did = new Set<string>()
        expect([lena.name, lena.has]).toEqual(['Lena', {cash: 60, apples: 3}])
        minutes(sim, g, 12, () => did.add(lena.doing))
        for (const o of ['home', 'eats', 'sleeps', 'strolls', 'shops']) expect(did.has(o), o).toBe(true)
        expect(lena.is.energy).toBeGreaterThan(30)
    })
})
