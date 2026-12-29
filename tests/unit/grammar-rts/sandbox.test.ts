/** The sandbox's hand (examples/grammar-rts/play/edit.ts): put, moved, changed and taken away at no cost, and all of it back again. */
import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'
import {Edit, type Nature} from '../../../examples/grammar-rts/play/edit.js'
import type {Given} from '../../../examples/grammar-rts/play/made.js'
import {Match, type Standing} from '../../../examples/grammar-rts/play/match.js'

const ITEMS = new Table(JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')) as {items: Item[]})
type Place = [x: number, z: number, turn?: number]
const lotAt = ([x, z, turn = 0]: Place): Standing => {
    const across = Math.abs(Math.sin(turn)) > 0.7, [a, b] = across ? [7, 10] : [10, 7], box = {x0: x - a, z0: z - b, x1: x + a, z1: z + b}
    return {type: 'hall', turn, lot: box, house: {x0: x - 5, z0: z - 4, x1: x + 5, z1: z + 4}, solid: [], door: [x, z - 5]}
}
const game = () => {
    const p = new Match((a, b) => ITEMS.number(a, b), (a, b) => ITEMS.choice(a, b), r => r !== 'raiding-rule', 128, id => !id.endsWith('-people'))
    const given: Given[] = [{kind: 'tree', x: 30, z: 30, size: 1, turn: 0, shape: 0}], stands = [0]
    let hall: Place = [0, 0, 0]
    p.gives = kind => ({item: kind === 'tree' ? 'small-tree' : 'stone-outcrop', what: kind === 'tree' ? 'wood' : 'stone', left: 100, wide: 1})
    p.restart({yard: {x: 0, z: -14}, round: [[-20, -20], [20, -20]], villagers: 2, scouts: 1, sources: [{item: 'small-tree', index: -1, part: 0, x: 30, z: 30, what: 'wood', kind: 'tree', left: 100, wide: 1}], buildings: [lotAt(hall)]})
    const nature: Nature = {
        put: g => { given.push(g); stands.push(given.length - 1); return given.length - 1 }, take: k => { stands.splice(stands.indexOf(k), 1) }, back: k => { stands.push(k) }, of: k => given[k],
        stands: (x, z) => Math.hypot(hall[0] - x, hall[1] - z) < 6 ? {key: 'town-centre:0', place: hall} : null, lot: (_, place) => lotAt(place), stand: (_, place) => { hall = place },
    }
    return {p, e: new Edit(p, nature), stands, given, hall: () => hall}
}
/** all that counts of the world, without the numbers things go by */
const all = (p: Match) => ({
    houses: [...p.state.houses].sort((a, b) => a.id - b.id).map(h => [h.type, h.x, h.z, h.rot, h.owner, h.health, h.looks, h.seed]), people: p.state.people.map(u => [u.kind, u.x, u.z, u.angle]).sort(), sources: p.state.sources.map(s => [s.kind, s.x, s.z, s.left]).sort(), stock: {...p.state.stock},
    taken: [...p.world.occupied].map((v, k) => v ? k : 0).filter(Boolean), nodes: [...p.world.nodeAt].map((v, k) => v ? k : 0).filter(Boolean), room: p.state.room,
})
const id = (r: number | string) => { expect(typeof r).toBe('number'); return r as number }

describe('the sandbox', () => {
    test('a building put, moved, turned, copied, changed and removed; it costs nothing; every step comes back', () => {
        const {p, e} = game(), was = all(p), stock = JSON.stringify(p.state.stock), steps = [was]
        const then = <T>(v: T) => { steps.push(all(p)); return v }
        let h = then(id(e.build('house', 30, -20)))
        expect(p.state.houses.at(-1)).toMatchObject({type: 'house', done: true, health: 1})
        expect(e.build('house', 30, -20)).toBe('Something is in the way')
        h = then(id(e.move(h, 33, -20)))
        h = then(id(e.move(h, 33, -20, 1)))
        expect(p.state.houses.find(o => o.id === h)).toMatchObject({rot: 1})
        then(id(e.copy(h)))
        then(e.look(h, 'Age', 3))
        expect(p.state.houses.find(o => o.id === h)!.looks!.Age).toBe(3)
        then(e.health(h, 0.5))
        then(e.another(h))
        then(e.stock('wood', 900))
        expect(p.state.stock.wood).toBe(900)
        then(e.remove(h))
        for (steps.pop(); steps.length; ) { expect(e.undo()).toBe(true); expect(all(p)).toEqual(steps.pop()) }
        expect(e.undo()).toBe(false)
        expect(JSON.stringify(p.state.stock)).toBe(stock)
    })
    test('what was taken back is done again, step for step, the very same things; something new ends that', () => {
        const {p, e} = game(), steps = [all(p)], then = <T>(v: T) => { steps.push(all(p)); return v }
        p.source({kind: 'tree', x: 36, z: -20, size: 1, turn: 0, shape: 0}, 5)
        steps[0] = all(p)
        const h = then(id(e.build('house', 36, -20))), m = then(id(e.move(h, 40, -24, 1)))
        then(e.look(m, 'Age', 2))
        then(e.another(m))
        const u = then(id(e.person('archer', 20, -10)))
        then(id(e.move(u, 24, -12)))
        const t = then(e.grow('tree', -30, 20)), t2 = then(id(e.move(t, -34, 20)))
        then(id(e.copy(t2)))
        then(e.remove(t2))
        then(e.remove(u))
        then(id(e.move(p.state.houses[0].id, 30, 34, 1)))
        e.begin(); e.grow('berry', -20, -30); e.grow('berry', -24, -30); e.end(); e.refresh(); steps.push(all(p))
        const n = steps.length - 1
        for (let round = 0; round < 2; round++) {
            for (let k = n - 1; k >= 0; k--) { expect(e.undo()).toBe(true); expect(all(p)).toEqual(steps[k]) }
            for (let k = 1; k <= n; k++) { expect(e.redo()).toBe(true); expect(all(p)).toEqual(steps[k]) }
            expect(e.redo()).toBe(false)
        }
        e.undo()
        e.stock('wood', 700)
        expect(e.redo()).toBe(false)
    })
    test('people and trees: added, moved, removed, and back', () => {
        const {p, e, stands} = game(), was = all(p)
        const u = e.person('rider', 20, -10), tree = e.grow('tree', -30, 20)
        expect(p.state.people.at(-1)!.kind).toBe('rider')
        id(e.move(u, 24, -12))
        const t = id(e.move(tree, -34, 20))
        id(e.copy(t))
        expect(p.state.sources.length).toBe(3)
        expect(stands.length).toBe(3)
        e.remove(t)
        e.remove(u)
        while (e.undo());
        expect(all(p)).toEqual(was)
        expect(stands.length).toBe(1)
    })
    test('the town centre goes elsewhere with its lot, and turns; what was its ground is free; and back', () => {
        const {p, e, hall} = game(), was = all(p), b = p.state.houses[0]
        const n = id(e.move(b.id, 30, -30))
        expect(hall()).toEqual([30, -30, 0])
        expect(p.state.houses[0]).toMatchObject({type: 'hall', looks: null, x: 30, z: -30})
        expect(p.state.town).toMatchObject({x: 30, z: -30})
        expect(id(e.build('house', 0, 0))).toBeGreaterThan(0)
        e.undo()
        const m = id(e.move(n, 30, -30, 1)), h = p.state.houses.find(o => o.id === m)!
        expect([h.wide, h.deep]).toEqual([16, 20])
        expect(typeof e.move(m, 63, 63)).toBe('string')
        while (e.undo());
        expect(all(p)).toEqual(was)
        expect(hall()).toEqual([0, 0, 0])
    })
    test('trees give way to a building, and come back with it; one that stood by the town from the start too', () => {
        const {p, e, stands} = game()
        const first = p.source({kind: 'tree', x: 36, z: -20, size: 1, turn: 0, shape: 0}, 5)
        Object.assign(first, {index: 0, item: 'small-tree'})
        p.step(0)
        const was = all(p), left = () => p.state.sources.filter(s => s.left > 0).length
        id(e.build('house', 30, 30))
        id(e.build('house', 36, -20))
        expect([left(), stands.length]).toEqual([0, 0])
        e.undo()
        const t = p.state.sources.find(s => s.index === 0)!
        expect(t.left).toBeGreaterThan(0)
        id(e.move(t.id, 44, -20))
        expect(stands.length).toBe(1)
        while (e.undo());
        expect(all(p)).toEqual(was)
    })
    test('a home pulled to another size keeps its middle, whatever the sizes, turned or not', () => {
        for (const rot of [0, 1]) {
            const {p, e} = game(), at = (n: number) => { const h = p.state.houses.find(o => o.id === n)!; return [h.x, h.z] }
            let h = id(e.build('house', 34, -28, rot, 0, 5, {look: {Home: 1}, size: [5, 5]}))
            const was = at(h)
            for (const size of [[8, 6], [9, 7], [12, 9], [7, 10], [5, 5]] as [number, number][]) {
                h = id(e.reshape(h, {Home: 1, wide: size[0] * 2}, size))
                expect(at(h), `${size} turned ${rot}`).toEqual(was)
            }
        }
    })
    test('all is seen while one edits; what is kept, and what is known after, is only what was known', () => {
        const {p} = game(), knew = () => p.world.players[0].explored.reduce((a, b) => a + b, 0), was = knew(), world = () => { const w = p.save().world; return JSON.stringify({...w, savedAt: 0, options: {...w.options, revealMap: false}}) }, kept = world()
        expect(was).toBeLessThan(64 * 64)
        p.reveal(true)
        expect(knew()).toBe(64 * 64)
        expect(world()).toBe(kept)
        p.reveal(false)
        expect(knew()).toBe(was)
    })
    test('the game goes on from there, and a building\'s own looks are kept with it', () => {
        const {p, e} = game(), h = id(e.build('house', 30, -20))
        e.look(h, 'Culture', 2)
        for (let k = 0; k < 200; k++) p.step(0.05)
        const kept = JSON.parse(JSON.stringify(p.save()))
        const q = game().p
        q.load({yard: {x: 0, z: -14}, round: [[-20, -20], [20, -20]], villagers: 2, scouts: 1, sources: [{item: 'small-tree', index: -1, part: 0, x: 30, z: 30, what: 'wood', kind: 'tree', left: 100, wide: 1}], buildings: [lotAt([0, 0, 0])]}, kept)
        expect(q.state.houses.find(o => o.type === 'house')!.looks!.Culture).toBe(2)
    })
})
