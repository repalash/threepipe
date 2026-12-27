/** The rules with a page's own numbers, map and shapes of buildings (examples/grammar-rts/sim/world.ts: `Own`). */
import {describe, expect, test} from 'vitest'
import {NUMBERS, type Numbers} from '../../../examples/grammar-rts/sim/defs.js'
import {type GameMap, Ground} from '../../../examples/grammar-rts/sim/map.js'
import {loadWorld, saveWorld} from '../../../examples/grammar-rts/sim/save.js'
import {type Box, type Building, type Own, World} from '../../../examples/grammar-rts/sim/world.js'

const N = 48
/** a flat meadow, one start in its middle, a tree and a bush */
const meadow = (): GameMap => ({
    w: N, h: N, seed: 1, kind: 'vale', heights: new Float32Array((N + 1) ** 2), ground: new Uint8Array(N * N).fill(Ground.Meadow), waterLevel: -5, starts: [{tx: 24, tz: 24}],
    nodes: [{type: 'tree', tx: 24, tz: 12, x: 49, z: 25, variant: 0, amount: 30}, {type: 'berry', tx: 10, tz: 24, x: 21, z: 49, variant: 0, amount: 50}],
})
/** a house of 8 m in the middle of its lot, a fence round the lot, a gate of 2 m in the middle of its front (−z) */
const house = (b: Building): Box => ({x0: b.x - 4, z0: b.z - 4, x1: b.x + 4, z1: b.z + 4})
const solid = (b: Building): Box[] => {
    const x0 = b.tx * 2, z0 = b.tz * 2, x1 = x0 + b.w * 2, z1 = z0 + b.h * 2
    return [house(b), {x0, z0, x1: b.x - 1, z1: z0 + 0.3}, {x0: b.x + 1, z0, x1, z1: z0 + 0.3}, {x0, z0: z1 - 0.3, x1, z1}, {x0, z0, x1: x0 + 0.3, z1}, {x0: x1 - 0.3, z0, x1, z1}]
}
const own = (numbers?: Numbers): Own => ({map: meadow(), numbers, shapes: {house, solid, door: b => [b.x, b.z - 4.6]}})
const make = (o = own()) => new World({seed: 1, size: N, walk: 2, outlaws: false, players: [{name: 'A', folk: 'meadow'}]}, false, o)
const folk = (w: World) => [...w.units.values()].filter(u => u.type === 'folk')
const hallOf = (w: World) => [...w.buildings.values()].find(b => b.type === 'hall')!
const within = (o: Box, x: number, z: number, by = 0) => x > o.x0 + by && x < o.x1 - by && z > o.z0 + by && z < o.z1 - by

describe('the rules with a page\'s own things', () => {
    test('one walks into a fenced yard by its gate, never through the fence or the house', () => {
        const w = make(), hall = hallOf(w), u = folk(w)[0], [, ...fence] = solid(hall), [x, z] = [hall.x + 6, hall.z + 6]
        w.command({c: 'move', p: 0, ids: [u.id], x, z})
        let gate = false
        for (let k = 0; k < 600; k++) {
            w.step()
            for (const o of [house(hall), ...fence]) expect(within(o, u.x, u.z, 0.05), `through it at ${u.x}, ${u.z}`).toBe(false)
            if (Math.abs(u.z - hall.tz * 2) < 0.5 && Math.abs(u.x - hall.x) < 1.2) gate = true
        }
        expect(gate).toBe(true)
        expect(Math.hypot(u.x - x, u.z - z)).toBeLessThan(0.5)
    })
    test('with the whole lot closed, as in the older game, one stays out', () => {
        const w = make({map: meadow()}), hall = hallOf(w), u = folk(w)[0]
        w.command({c: 'move', p: 0, ids: [u.id], x: hall.x + 6, z: hall.z + 6})
        for (let k = 0; k < 600; k++) { w.step(); expect(within({x0: hall.tx * 2, z0: hall.tz * 2, x1: hall.tx * 2 + hall.w * 2, z1: hall.tz * 2 + hall.h * 2}, u.x, u.z, 0.05)).toBe(false) }
    })
    test('what is gathered is brought to the house, through the gate; the new ones come out at its door', () => {
        const w = make(), hall = hallOf(w), u = folk(w)[0], tree = [...w.nodes.values()].find(n => n.type === 'tree')!, before = w.players[0].res.wood
        w.command({c: 'gather', p: 0, ids: [u.id], target: tree.id})
        let near = Infinity
        while (w.players[0].res.wood === before && w.time < 120) { w.step(); near = Math.min(near, w.gap(u, hall)) }
        expect(w.players[0].res.wood).toBeCloseTo(before + 10, 0)
        expect(near).toBeLessThan(0.81)
        w.command({c: 'train', p: 0, building: hall.id, unit: 'folk'})
        const ids = new Set(w.units.keys())
        let born: [number, number] | null = null
        for (let k = 0; k < 400 && !born; k++) { w.step(); for (const o of w.units.values()) if (!ids.has(o.id)) born = [o.x, o.z] }
        expect(Math.hypot(born![0] - hall.x, born![1] - (hall.z - 4.6))).toBeLessThan(1)
    })
    test('its own numbers count, and leave the older game\'s alone', () => {
        const mine: Numbers = {...NUMBERS, CARRY: 4, START_RESOURCES: {food: 7, wood: 90, stone: 5, ore: 0}, BUILDINGS: {...NUMBERS.BUILDINGS, house: {...NUMBERS.BUILDINGS.house, cost: {wood: 77}}}}
        const w = make(own(mine))
        expect(w.players[0].res).toEqual({food: 7, wood: 90, stone: 5, ore: 0})
        expect(w.carryCap(0)).toBe(4)
        expect(w.costOf(0, 'house').wood).toBe(Math.round(77 * NUMBERS.FOLK.meadow.houseWood))
        expect(make().carryCap(0)).toBe(10)
    })
    test('a house is built inside its fence, taken down it opens its ground again', () => {
        const w = make(), ids = folk(w).map(u => u.id)
        const open = w.grid.block.reduce((s, b) => s + (b ? 1 : 0), 0)
        w.command({c: 'build', p: 0, ids, type: 'house', tx: 14, tz: 28})
        w.run(120)
        const b = [...w.buildings.values()].find(o => o.type === 'house')!
        expect(b.done).toBe(true)
        w.command({c: 'delete', p: 0, ids: [b.id]})
        w.run(1)
        expect(w.grid.block.reduce((s, v) => s + (v ? 1 : 0), 0)).toBe(open)
    })
    test('a saved game goes on exactly as the original', () => {
        const w = make(), tree = [...w.nodes.values()].find(n => n.type === 'tree')!
        w.command({c: 'gather', p: 0, ids: folk(w).map(u => u.id), target: tree.id})
        w.run(20)
        const again = loadWorld(JSON.parse(JSON.stringify(saveWorld(w))), own())
        expect([...again.grid.block]).toEqual([...w.grid.block])
        for (const o of [w, again]) o.run(60)
        expect([...again.units.values()].map(u => [u.x, u.z, u.carryN])).toEqual([...w.units.values()].map(u => [u.x, u.z, u.carryN]))
        expect(again.players[0].res).toEqual(w.players[0].res)
    })
})
