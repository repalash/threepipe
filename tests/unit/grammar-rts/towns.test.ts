/** Another town on the same land (examples/grammar-rts: play/edit.ts, items/own-home.ts, items/town-names.ts). */
import {readFileSync} from 'node:fs'
import {describe, expect, test, vi} from 'vitest'
import type {Nature} from '../../../examples/grammar-rts/play/edit.js'
import type {Standing, Start} from '../../../examples/grammar-rts/play/match.js'

vi.stubGlobal('window', globalThis)
const {Match} = await import('../../../examples/grammar-rts/play/match.js')
const {Edit, TOWNS_APART} = await import('../../../examples/grammar-rts/play/edit.js')
const {homeSize, homeTable, HOUSE, isHome, isTown, lookOf, lotOf, PLOT, pulled, TOWN, townsWith} = await import('../../../examples/grammar-rts/items/own-home.js')
const {nameFor, townsOf} = await import('../../../examples/grammar-rts/items/town-names.js')
const {plotLike} = await import('../../../examples/grammar-rts/items/preview.js')
const {layout} = await import('../../../examples/grammar-rts/items/plot.js')
const {square} = await import('../../../examples/grammar-rts/field/roads.js')
const {GroundState} = await import('../../../examples/grammar-rts/field/state.js')
const {Things} = await import('../../../examples/grammar-rts/things/things.js')
const engine = await import('../../../generators/src/lib/grammar/index.js')
const {Table} = await import('../../../examples/grammar-rts/items/table.js')

const ITEMS = new Table(JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')))
const own = {look: {Home: TOWN, seed: 9}, name: 'Millbrook'}
type Place = [x: number, z: number, turn?: number]
const lotAt = ([x, z, turn = 0]: Place): Standing => ({type: 'hall', turn, lot: {x0: x - 12, z0: z - 12, x1: x + 12, z1: z + 12}, house: {x0: x - 7, z0: z - 6, x1: x + 7, z1: z + 6}, solid: [], door: [x, z - 7]})
const start = (): Start => ({yard: {x: 0, z: -16}, round: [[-20, -20], [20, -20]], villagers: 2, scouts: 1, sources: [], buildings: [lotAt([0, 0, 0])]})
function game() {
    const t = ITEMS, play = new Match((a, b) => t.number(a, b), (a, b) => t.choice(a, b), r => r !== 'raiding-rule', 256, id => !id.endsWith('-people'))
    let hall: Place = [0, 0, 0]
    play.restart(start())
    const nature = {stands: (x: number, z: number) => Math.hypot(hall[0] - x, hall[1] - z) < 6 ? {key: 'town-centre:0', place: hall} : null, lot: (_: string, place: Place) => lotAt(place), stand: (_: string, place: Place) => { hall = place }} as unknown as Nature
    return {t, play, nature, edit: new Edit(play, nature), size: homeSize(t, own.look)}
}
const halls = (p: InstanceType<typeof Match>) => p.state.houses.filter(h => h.type === 'hall')

describe('somebody in a garden', () => {
    test('stays where one put them, while the game runs; not in the house, and only there; sent elsewhere they go', () => {
        const {t, play, nature} = game(), sets = new Things({height: () => 0, water: () => null}), edit = new Edit(play, nature, sets), look = {Home: 1, seed: 7}
        const id = edit.build('house', 40, 30, 0, 0, 1, {look, size: homeSize(t, look)}) as number, h = play.state.houses.find(b => b.id === id)!, at = (who: number) => { const u = play.world.units.get(who)!, half = play.world.map.w; return [u.x - half, u.z - half] }
        sets.solid = (x, z) => Math.abs(x - h.x) < 4 && Math.abs(z - h.z) < 3
        expect(edit.person('villager', h.x, h.z)).toBe('Something stands there')
        // (a tree, a stone are for the land about it)
        expect(edit.room(h.x + 5, h.z - 5)).toBe('Something stands there')
        const who = edit.person('villager', h.x + 5, h.z - 5) as number
        expect(who).toBeTypeOf('number')
        for (let k = 0; k < 300; k++) play.step(0.1)
        expect(at(who)).toEqual([h.x + 5, h.z - 5])
        expect(play.state.people.find(p => p.id === who)).toMatchObject({why: 'garden-rule.6', idle: false, doing: 'stand'})
        edit.move(who, h.x + 20, h.z)
        for (let k = 0; k < 30; k++) play.step(0.1)
        expect(play.state.people.find(p => p.id === who)!.why).not.toBe('garden-rule.6')
        edit.undo()
        expect(at(who)).toEqual([h.x + 5, h.z - 5])
        for (let k = 0; k < 30; k++) play.step(0.1)
        expect(play.state.people.find(p => p.id === who)!.why).toBe('garden-rule.6')
    })
})

describe('another town', () => {
    test('is a home of its own kind: the town centre\'s plot, with the town hall on it', () => {
        const {t, size} = game(), o = homeTable(t, own.look)
        expect([isHome(own.look), isTown(own.look), isTown({Home: 1})]).toEqual([true, true, false])
        expect(o.number(PLOT, 'wide')).toBe(t.number('town-centre', 'wide'))
        expect(o.number(PLOT, 'seed')).toBe(9)
        expect(o.choice(PLOT, 'house')).toBe('town-hall')
        expect(o.number(HOUSE, 'width')).toBe(t.number('town-hall', 'width'))
        // (a cottage is as it was)
        expect(homeTable(t, {Home: 1}).choice(PLOT, 'house')).toBe(HOUSE)
        expect(size).toEqual([Math.ceil(t.number('town-centre', 'wide') / 2 - 0.05), Math.ceil(t.number('town-centre', 'deep') / 2 - 0.05)])
    })
    test('can be founded away from the first one, and taken back', () => {
        const {play, edit, size} = game(), [first] = halls(play)
        expect(edit.build('hall', first.x + 40, first.z, 0, 0, 1, {...own, size})).toBe('Too near to another town')
        const id = edit.build('hall', first.x - TOWNS_APART - 20, first.z, 0, 0, 1, {...own, size})
        expect(id).toBeTypeOf('number')
        expect(halls(play).map(h => h.name)).toEqual([undefined, 'Millbrook'])
        // (the first town stays the one the game goes by)
        expect(play.state.town!.x).toBeCloseTo(first.x, -1)
        edit.undo()
        expect(halls(play).length).toBe(1)
        edit.redo()
        expect(halls(play)[1].name).toBe('Millbrook')
    })
    test('keeps its name when it is moved and in a game that is kept; a copy is another town', () => {
        const {play, edit, size} = game(), [first] = halls(play), id = edit.build('hall', first.x - 90, first.z, 0, 0, 1, {...own, size}) as number
        const there = edit.move(id, first.x - 90, first.z + 20) as number
        edit.name(there, 'Upper Millbrook')
        expect(halls(play).find(h => h.id === there)!.name).toBe('Upper Millbrook')
        const kept = JSON.parse(JSON.stringify(play.save())), again = game()
        again.play.load(start(), kept)
        const two = halls(again.play)
        expect(two.map(h => h.name)).toEqual([undefined, 'Upper Millbrook'])
        expect(isTown(two[1].looks)).toBe(true)
        edit.undo()
        expect(halls(play).find(h => h.id === there)!.name).toBe('Millbrook')
    })
    test('the first can be moved, but not into the other', () => {
        const {play, edit, size} = game(), [first] = halls(play)
        edit.build('hall', first.x - 90, first.z, 0, 0, 1, {...own, size})
        const h = play.world.buildings.get(first.id)!
        expect(edit.first(h)).not.toBeNull()
        expect(edit.move(first.id, first.x - 50, first.z)).toBe('Too near to another town')
        expect(edit.move(first.id, first.x + 6, first.z)).toBeTypeOf('number')
        // (it was put there last, and is the first all the same)
        expect(play.state.town!.x).toBeGreaterThan(first.x - 20)
    })
})
const laid = (o: InstanceType<typeof Table>) => { const l = plotLike(o, PLOT); return layout(engine as never, l.wide, l.deep, l.seed, l.attrs) }
describe('the square of a town', () => {
    test('comes with it: outside the fence, before the gate, as wide as the plot; the yards keep their size', () => {
        const {t} = game(), [big, , small, none] = townsWith(t, 9), p = laid(homeTable(t, big)), was = laid(homeTable(t, none)), sq = p.find(q => q.name === 'Square')!
        expect([sq.wide, sq.deep]).toEqual([t.number('town-centre', 'wide'), expect.closeTo(12, 6)])
        expect(sq.z + sq.deep / 2).toBeCloseTo(Math.min(...p.filter(q => q.name === 'Fence').map(q => q.z - q.deep / 2)), 6)
        // (all else is as in a town without one, so much further back)
        expect(was.some(q => q.name === 'Square')).toBe(false)
        const at = (l: typeof p, by: number) => l.filter(q => q.name !== 'Square').map(q => [q.name, ...[q.x, q.z + by, q.wide, q.deep].map(v => +v.toFixed(4) + 0)])
        expect(at(p, -6)).toEqual(at(was, 0))
        expect(homeSize(t, big)[1]).toBe(18)
        expect(homeSize(t, small)[1]).toBe(15)
        // (a cottage has none, nor a town that was founded before there were any)
        expect(laid(homeTable(t, {Home: 1})).concat(laid(homeTable(t, own.look))).some(q => q.name === 'Square')).toBe(false)
    })
    test('is undone, moved, copied and kept with the town', () => {
        const {t, play, edit} = game(), [first] = halls(play), [look] = townsWith(t, 9), id = edit.build('hall', first.x - 90, first.z, 0, 0, 1, {look, size: homeSize(t, look), name: 'Millbrook'}) as number
        expect(halls(play).find(h => h.id === id)!.looks!.square).toBe(12)
        edit.undo()
        expect(halls(play).length).toBe(1)
        edit.redo()
        const there = edit.move(id, first.x - 90, first.z + 10, 1) as number, h = halls(play).find(o => o.id === there)!
        expect([h.looks!.square, h.wide, h.deep]).toEqual([12, 36, 26])
        const kept = JSON.parse(JSON.stringify(play.save())), again = game()
        again.play.load(start(), kept)
        expect(halls(again.play)[1].looks).toMatchObject({Home: TOWN, square: 12, deep: look.deep})
    })
    test('one can walk over it, and not through the fence behind it', () => {
        const {t, play, edit} = game(), [first] = halls(play), [look] = townsWith(t, 9)
        for (const [rot, x, z] of [[0, 0, -1], [1, 1, 0], [2, 0, 1], [3, -1, 0]]) {
            const id = edit.build('hall', first.x - 84, first.z, rot, 0, 1, {look, size: homeSize(t, look)}) as number, b = play.world.buildings.get(id)!, free = (far: number) => play.world.grid.passable(Math.floor(b.x + x * far), Math.floor(b.z + z * far), 0)
            expect([free(16), free(8), free(0), free(-16)], 'turned ' + rot).toEqual([true, true, false, false])
            edit.undo()
        }
    })
    test('stones all over it, none outside, none twice; its rose in the middle', () => {
        for (const [w, d] of [[25, 12], [25, 6], [17.5, 18.5], [30, 3]]) {
            const all = square(3, -7, w, d, () => 0), area = all.reduce((s, o) => { const p = o.faces[0].at; let a = 0; p.forEach((v, k) => { const q = p[(k + 1) % p.length]; a += v.x * q.z - q.x * v.z }); return s + Math.abs(a) / 2 }, 0)
            for (const o of all) for (const f of o.faces) for (const v of f.at) { expect(Math.abs(v.x - 3)).toBeLessThan(w / 2 + 1e-6); expect(Math.abs(v.z + 7)).toBeLessThan(d / 2 + 1e-6) }
            expect(area / w / d).toBeGreaterThan(0.68)
            expect(area / w / d).toBeLessThan(1)
        }
    })
    test('a road that was painted over its edge stays when the square goes', () => {
        const side = 161, land = {side, like: {size: 40}, sand: new Float32Array(side * side), samples: new Float32Array(side * side * 2)}, s = new GroundState(land as never), worn = (x: number, z: number) => s.data[(Math.round((z + 20) * 4) * side + Math.round((x + 20) * 4)) * 4 + 2]
        const rect = s.yard(0, 0, 10, 10, 215, true)
        for (let x = 0; x < 12; x++) s.dab('road', x, 0, 3)
        expect([worn(0, 4), worn(3, 0), worn(9, 0), worn(0, 9)]).toEqual([215, 215, 215, 0])
        s.unyard(rect)
        expect([worn(0, 4), worn(3, 0), worn(9, 0)]).toEqual([0, 215, 215])
    })
})
describe('a home that is pulled', () => {
    test('a town stays a town, and keeps only what is other than in the table', () => {
        const {t} = game(), [look] = townsWith(t, 9), o = homeTable(t, look)
        expect(lookOf(t, o)).toEqual(look)
        pulled(o, lotOf(o), 'town-hall', 'rise', 6)
        expect(lookOf(t, o)).toEqual({...look, 'h.rise': 6})
        expect(lookOf(t, homeTable(t, {Home: 1, wide: 20}))).toEqual({Home: 1, wide: 20})
    })
    test('the house has room on its plot at any size; the fence goes out with it and back again', () => {
        const {t} = game()
        for (const look of [{Home: 1}, townsWith(t, 9)[0]]) {
            const o = homeTable(t, look), from = lotOf(o), plot = o.get(PLOT).id, house = o.get(HOUSE).id, w = o.get(HOUSE).settings!.width as {value: number, max: number}, was = w.value
            pulled(o, from, house, 'width', w.max)
            expect(o.number(PLOT, 'wide')).toBeGreaterThanOrEqual(w.max + 3.5)
            expect(laid(o).filter(p => p.name === 'House').length).toBe(1)
            pulled(o, from, house, 'width', was)
            expect(lotOf(o)).toEqual(from)
            pulled(o, from, plot, 'wide', 6)
            pulled(o, lotOf(o), plot, 'deep', 6)
            expect(laid(o).filter(p => p.name === 'House').length).toBe(1)
        }
    })
    test('a larger square takes nothing from the yards', () => {
        const {t} = game(), o = homeTable(t, townsWith(t, 9)[0]), from = lotOf(o), yards = from.deep - from.square
        for (const v of [20, 3, 0, 12]) { pulled(o, from, 'town-centre', 'square', v); expect(o.number(PLOT, 'deep') - o.number(PLOT, 'square')).toBe(yards) }
        expect(lotOf(o)).toEqual(from)
    })
})
describe('names', () => {
    test('each town has one, none has another\'s', () => {
        expect(nameFor(3)).toBe(nameFor(3))
        expect(nameFor(3, [nameFor(3)])).not.toBe(nameFor(3))
        const hall = {type: 'hall' as const, owner: 0, x: 0, z: 0, done: true}, all = townsOf([{...hall, id: 1}, {...hall, id: 2, name: nameFor(5)}, {...hall, id: 3, owner: 1}], 5)
        expect(all.map(t => t.id)).toEqual([1, 2])
        expect(all[0].name).not.toBe(all[1].name)
    })
})
