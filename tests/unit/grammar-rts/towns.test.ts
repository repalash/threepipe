/** Another town on the same land (examples/grammar-rts: play/edit.ts, items/own-home.ts, items/town-names.ts). */
import {readFileSync} from 'node:fs'
import {describe, expect, test, vi} from 'vitest'
import type {Nature} from '../../../examples/grammar-rts/play/edit.js'
import type {Standing, Start} from '../../../examples/grammar-rts/play/match.js'

vi.stubGlobal('window', globalThis)
const {Match} = await import('../../../examples/grammar-rts/play/match.js')
const {Edit, TOWNS_APART} = await import('../../../examples/grammar-rts/play/edit.js')
const {homeSize, homeTable, HOUSE, isHome, isTown, PLOT, TOWN} = await import('../../../examples/grammar-rts/items/own-home.js')
const {nameFor, townsOf} = await import('../../../examples/grammar-rts/items/town-names.js')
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
    return {t, play, edit: new Edit(play, nature), size: homeSize(t, own.look)}
}
const halls = (p: InstanceType<typeof Match>) => p.state.houses.filter(h => h.type === 'hall')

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
describe('names', () => {
    test('each town has one, none has another\'s', () => {
        expect(nameFor(3)).toBe(nameFor(3))
        expect(nameFor(3, [nameFor(3)])).not.toBe(nameFor(3))
        const hall = {type: 'hall' as const, owner: 0, x: 0, z: 0, done: true}, all = townsOf([{...hall, id: 1}, {...hall, id: 2, name: nameFor(5)}, {...hall, id: 3, owner: 1}], 5)
        expect(all.map(t => t.id)).toEqual([1, 2])
        expect(all[0].name).not.toBe(all[1].name)
    })
})
