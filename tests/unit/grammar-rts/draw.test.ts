/**
 * Gablecrown's drawn placement (the grammar-draw tool in the game): a field drawn as an island takes its own tiles and
 * costs by its area, a house lot becomes the largest rectangle in it, a wall drawn along a stroke takes a tile a
 * metre-pair and costs a tile at a time; none goes over a building, a resource, water, unexplored ground or out of the
 * player's territory; sizes have a minimum and a maximum; a foundation taken down before any work is refunded.
 */
import {describe, expect, test, vi} from 'vitest'
vi.mock('../../../examples/grammar-rts/sim/defs.js', () => import('../../../examples/grammar-rts/sim/defs.ts'))
vi.mock('../../../examples/grammar-rts/sim/rng.js', () => import('../../../examples/grammar-rts/sim/rng.ts'))
vi.mock('../../../examples/grammar-rts/sim/map.js', () => import('../../../examples/grammar-rts/sim/map.ts'))
vi.mock('../../../examples/grammar-rts/sim/path.js', () => import('../../../examples/grammar-rts/sim/path.ts'))
vi.mock('../../../examples/grammar-rts/sim/world.js', () => import('../../../examples/grammar-rts/sim/world.ts'))
vi.mock('../../../examples/grammar-rts/sim/save.js', () => import('../../../examples/grammar-rts/sim/save.ts'))
import {BUILDINGS} from '../../../examples/grammar-rts/sim/defs.js'
import {Ground} from '../../../examples/grammar-rts/sim/map.js'
import {loadWorld, saveWorld} from '../../../examples/grammar-rts/sim/save.js'
import {DRAWN, largestRect, World} from '../../../examples/grammar-rts/sim/world.js'

const make = () => {
    const w = new World({seed: 3, size: 96, players: [{name: 'A', folk: 'meadow'}, {name: 'B', folk: 'fell'}]})
    w.players[0].res = {food: 5000, wood: 5000, stone: 5000, ore: 5000}
    w.players[0].explored.fill(1)
    return w
}
const hallOf = (w: World) => [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')!
/** A rectangle of tiles at (x, z), w × h */
const rect = (w: World, x: number, z: number, cw: number, ch: number) => Array.from({length: cw * ch}, (_, k) => (z + Math.floor(k / cw)) * w.map.w + x + k % cw)
/** A free, dry, flat rectangle in the player's territory near the hall, w × h tiles */
function spot(w: World, cw: number, ch: number) {
    const h = hallOf(w)
    for (let r = 6; r < 16; r++) for (const [dx, dz] of [[r, 0], [-r - cw, 0], [0, r], [0, -r - ch], [r, r], [-r - cw, -r - ch]]) {
        const x = h.tx + dx, z = h.tz + dz
        const cells = rect(w, x, z, cw, ch)
        if (w.checkLot(0, 'farm', cells).ok || (cw * ch < DRAWN.farm.min && cells.every(i => w.map.ground[i] <= Ground.Meadow && !w.occupied[i] && !w.nodeAt[i]))) return {x, z, cells}
    }
    throw new Error('no spot')
}
const ids = (w: World) => [...w.units.values()].filter(u => u.owner === 0 && u.type === 'folk').map(u => u.id)

describe('drawn fields', () => {
    test('a field on its own tiles (an L), its cost by its area, its food and farmers by its area', () => {
        const w = make()
        const {x, z} = spot(w, 9, 9)
        // an L: the 9 × 9 square less its 4 × 4 corner
        const cells = rect(w, x, z, 9, 9).filter(i => !(i % w.map.w >= x + 5 && Math.floor(i / w.map.w) >= z + 5))
        const check = w.checkLot(0, 'farm', cells)
        expect(check.ok).toBe(true)
        const [sw, sh] = BUILDINGS.farm.size, base = BUILDINGS.farm.cost.wood!
        expect(check.cost.wood).toBe(Math.ceil(base * cells.length / (sw * sh) - 1e-9))
        const wood = w.players[0].res.wood
        w.command({c: 'lot', p: 0, ids: ids(w), type: 'farm', cells, outline: [[x * 2, z * 2], [(x + 9) * 2, z * 2], [(x + 9) * 2, (z + 5) * 2], [(x + 5) * 2, (z + 5) * 2], [(x + 5) * 2, (z + 9) * 2], [x * 2, (z + 9) * 2]]})
        w.run(0.2)
        const f = [...w.buildings.values()].find(b => b.type === 'farm' && b.owner === 0)!
        expect(f).toBeDefined()
        expect(w.players[0].res.wood).toBe(wood - check.cost.wood!)
        expect(f.cells).toHaveLength(cells.length)
        // its notch is free: another field fits there
        const notch = (5 + z + 1) * w.map.w + x + 6
        expect(w.occupied[notch]).toBe(0)
        expect(w.occupied[cells[0]]).toBe(f.id)
        // food and farmers by area (65 tiles against the standard 36)
        expect(w.fieldShare(f)).toBeCloseTo(cells.length / (sw * sh))
        expect(w.farmWorkers(f)).toBe(Math.round(2 * cells.length / (sw * sh)))
        expect(f.food).toBe(w.farmFood(0, f))
        // saved and loaded: the same tiles
        const back = loadWorld(saveWorld(w))
        const g = back.buildings.get(f.id)!
        expect(g.cells).toEqual(f.cells)
        expect(back.occupied[notch]).toBe(0)
    })

    test('sizes: too small, too narrow, too large are refused', () => {
        const w = make()
        const {x, z} = spot(w, 9, 9)
        expect(w.checkLot(0, 'farm', rect(w, x, z, 3, 3)).reason).toMatch(/Too small/)
        expect(w.checkLot(0, 'farm', rect(w, x, z, 4, 8)).reason).toMatch(/Too narrow/)
        expect(w.checkLot(0, 'farm', rect(w, x, z, 5, 13)).reason).toMatch(/Too long/)
        expect(w.checkLot(0, 'farm', rect(w, x, z, 11, 11)).reason).toMatch(/Too large/)
    })

    test('rules: not over a building or a resource, not on water, not unexplored, not out of territory, not unaffordable', () => {
        const w = make()
        const h = hallOf(w)
        // over the hall
        expect(w.checkLot(0, 'farm', rect(w, h.tx - 1, h.tz - 1, 6, 6)).reason).toMatch(/building/)
        // water: a field drawn over a water tile
        const water = [...w.map.ground.keys()].find(i => w.map.ground[i] === Ground.Water)!
        const wx = water % w.map.w, wz = Math.floor(water / w.map.w)
        const near = w.checkLot(0, 'farm', rect(w, wx - 2, wz - 2, 5, 5))
        expect(near.ok).toBe(false)
        // out of territory: far from every building of the player
        const b = [...w.buildings.values()].find(o => o.owner === 1)!
        expect(w.checkLot(0, 'farm', rect(w, b.tx - 12, b.tz, 5, 5)).reason).toMatch(/territory|building|Water|steep|resource/)
        // unexplored
        const {x, z, cells} = spot(w, 6, 6)
        w.players[0].explored[cells[3]] = 0
        expect(w.checkLot(0, 'farm', cells).reason).toBe('Unexplored')
        w.players[0].explored[cells[3]] = 1
        // unaffordable
        w.players[0].res.wood = 1
        expect(w.checkLot(0, 'farm', rect(w, x, z, 6, 6)).reason).toBe('Not enough resources')
    })

    test('a foundation taken down before any work is refunded; after work it is not', () => {
        const w = make()
        const {cells} = spot(w, 6, 6)
        const wood = w.players[0].res.wood
        w.command({c: 'lot', p: 0, ids: [], type: 'farm', cells})
        w.run(0.2)
        const f = [...w.buildings.values()].find(b => b.type === 'farm' && b.owner === 0)!
        expect(w.players[0].res.wood).toBeLessThan(wood)
        w.command({c: 'delete', p: 0, ids: [f.id]})
        w.run(0.2)
        expect(w.players[0].res.wood).toBe(wood)
        // worked on: no refund
        w.command({c: 'lot', p: 0, ids: [], type: 'farm', cells})
        w.run(0.2)
        const g = [...w.buildings.values()].find(b => b.type === 'farm' && b.owner === 0)!
        g.progress = 0.3
        const left = w.players[0].res.wood
        w.command({c: 'delete', p: 0, ids: [g.id]})
        w.run(0.2)
        expect(w.players[0].res.wood).toBe(left)
    })
})

describe('drawn house lots', () => {
    test('the largest rectangle in the drawn tiles (no longer than twice its width) is the lot, its cost by its area', () => {
        const w = make()
        // an L of 10 × 4 and 4 × 10 in a 20-wide map: its largest rectangle 8 × 4 (the long arm, capped at twice its width)
        const L = [...rect(w, 0, 0, 10, 4), ...rect(w, 0, 4, 4, 6)]
        expect(largestRect(L, w.map.w)).toEqual([1, 0, 8, 4])
        const {x, z} = spot(w, 9, 9)
        const cells = [...rect(w, x, z, 7, 6), ...rect(w, x, z + 6, 3, 3)]
        const check = w.checkLot(0, 'house', cells)
        expect(check.ok).toBe(true)
        expect(check.rect).toEqual([x, z, 7, 6])
        const [sw, sh] = BUILDINGS.house.size
        expect(check.cost.wood).toBe(Math.ceil(BUILDINGS.house.cost.wood! * 0.8 * 42 / (sw * sh) - 1e-9))
        w.command({c: 'lot', p: 0, ids: [], type: 'house', cells})
        w.run(0.2)
        const hs = [...w.buildings.values()].filter(b => b.type === 'house' && b.owner === 0)
        expect(hs.map(b => [b.tx, b.tz, b.w, b.h])).toContainEqual([x, z, 7, 6])
        // too narrow a lot
        expect(w.checkLot(0, 'house', rect(w, x, z, 3, 9)).ok).toBe(false)
    })
})

describe('drawn walls', () => {
    test('a wall along a path: a tile a piece, a piece\'s cost each, the tiles in the way skipped, at most 60', () => {
        const w = make()
        const h = hallOf(w)
        const z = h.tz + h.h + 3
        const path: [number, number][] = Array.from({length: 12}, (_, k) => [h.tx - 3 + k, z])
        const check = w.checkWall(0, path)
        expect(check.ok).toBe(true)
        expect(check.cost.wood).toBe(BUILDINGS.wall.cost.wood! * check.tiles)
        const wood = w.players[0].res.wood
        w.command({c: 'wall', p: 0, ids: [], from: path[0], to: path[path.length - 1], path})
        w.run(0.2)
        const walls = [...w.buildings.values()].filter(b => b.type === 'wall' && b.owner === 0)
        expect(walls).toHaveLength(check.tiles)
        expect(w.players[0].res.wood).toBe(wood - check.cost.wood!)
        // through the hall: its tiles skipped (the reason told)
        const through: [number, number][] = Array.from({length: 14}, (_, k) => [h.tx - 3 + k, h.tz + 1])
        const c2 = w.checkWall(0, through)
        expect(c2.tiles).toBeLessThan(14)
        expect(c2.reason).toMatch(/building/)
        // the most at once
        const long: [number, number][] = []
        for (let k = 0; k < 90; k++) long.push([h.tx - 20 + (k % 45), h.tz - 4 - Math.floor(k / 45) * 2])
        expect(w.checkWall(0, long).tiles).toBeLessThanOrEqual(DRAWN.wall.max)
        // the cost of a piece refunded when it is taken down before work
        const left = w.players[0].res.wood
        w.command({c: 'delete', p: 0, ids: [walls[0].id]})
        w.run(0.2)
        expect(w.players[0].res.wood).toBe(left + BUILDINGS.wall.cost.wood!)
    })
})
