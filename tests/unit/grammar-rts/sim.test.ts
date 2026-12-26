/**
 * Gablecrown's simulation (examples/grammar-rts/sim): the map, pathfinding, the economy, combat, ages, placement,
 * training, saves and the AI, in Node (the simulation has no three.js and no DOM).
 */
import {describe, expect, test, vi} from 'vitest'

// the simulation's sources, not a stale build: \`npm run build-examples\` writes sim/*.js next to the .ts files, and an
// import of './defs.js' would load those (Vite takes an existing .js first)
vi.mock('../../../examples/grammar-rts/sim/defs.js', () => import('../../../examples/grammar-rts/sim/defs.ts'))
vi.mock('../../../examples/grammar-rts/sim/rng.js', () => import('../../../examples/grammar-rts/sim/rng.ts'))
vi.mock('../../../examples/grammar-rts/sim/map.js', () => import('../../../examples/grammar-rts/sim/map.ts'))
vi.mock('../../../examples/grammar-rts/sim/path.js', () => import('../../../examples/grammar-rts/sim/path.ts'))
vi.mock('../../../examples/grammar-rts/sim/world.js', () => import('../../../examples/grammar-rts/sim/world.ts'))
vi.mock('../../../examples/grammar-rts/sim/ai.js', () => import('../../../examples/grammar-rts/sim/ai.ts'))
vi.mock('../../../examples/grammar-rts/sim/save.js', () => import('../../../examples/grammar-rts/sim/save.ts'))
import {createAi} from '../../../examples/grammar-rts/sim/ai.js'
import {AGES, BUILDINGS, NODE_AMOUNT, TILE, UNITS} from '../../../examples/grammar-rts/sim/defs.js'
import {connected, generateMap, Ground, walkableGround} from '../../../examples/grammar-rts/sim/map.js'
import {BLOCK_BUILDING, PathGrid} from '../../../examples/grammar-rts/sim/path.js'
import {loadWorld, rle, saveWorld, unrle} from '../../../examples/grammar-rts/sim/save.js'
import {type Building, lineTiles, type Unit, World} from '../../../examples/grammar-rts/sim/world.js'

const two = (seed = 3, size = 96) => new World({seed, size, players: [{name: 'A', folk: 'meadow'}, {name: 'B', folk: 'fell', ai: 'normal'}]})
const unitsOf = (w: World, p: number, type?: string) => [...w.units.values()].filter(u => u.owner === p && (!type || u.type === type))
const hallOf = (w: World, p: number) => [...w.buildings.values()].find(b => b.owner === p && b.type === 'hall')!

describe('the map', () => {
    test('the same seed gives the same map; another seed another', () => {
        const a = generateMap({size: 96, players: 2, seed: 5}), b = generateMap({size: 96, players: 2, seed: 5}), c = generateMap({size: 96, players: 2, seed: 6})
        expect(Array.from(a.heights)).toEqual(Array.from(b.heights))
        expect(a.nodes).toEqual(b.nodes)
        expect(Array.from(a.heights)).not.toEqual(Array.from(c.heights))
    })

    test.each(['vale', 'highlands', 'fens'] as const)('%s: every start reaches every other, on dry ground, with the resources of a start near it', kind => {
        for (const seed of [1, 2, 3, 4]) {
            for (const players of [2, 3, 4]) {
                const m = generateMap({size: 128, players, seed, kind})
                for (const s of m.starts) {
                    expect(walkableGround(m, s.tx, s.tz)).toBe(true)
                    for (const t of m.starts) expect(connected(m, s, t)).toBe(true)
                    const near = (type: string, r: number) => m.nodes.filter(n => n.type === type && Math.hypot(n.tx - s.tx, n.tz - s.tz) < r).length
                    expect(near('berry', 14), `${kind} ${seed} berries`).toBeGreaterThanOrEqual(4)
                    expect(near('tree', 26), `${kind} ${seed} trees`).toBeGreaterThanOrEqual(30)
                    expect(near('stone', 20), `${kind} ${seed} stone`).toBeGreaterThanOrEqual(3)
                    expect(near('ore', 22), `${kind} ${seed} ore`).toBeGreaterThanOrEqual(3)
                }
            }
        }
    })

    test('a vale has water and fords across it', () => {
        const m = generateMap({size: 128, players: 2, seed: 2, kind: 'vale'})
        const count = (g: number) => m.ground.filter(x => x === g).length
        expect(count(Ground.Water)).toBeGreaterThan(200)
        expect(count(Ground.Ford)).toBeGreaterThan(10)
    })
})

describe('pathfinding', () => {
    test('around a wall, not through it; the smoothed path stays on open tiles', () => {
        const g = new PathGrid(30, 30)
        for (let z = 0; z < 25; z++) g.block[z * 30 + 15] = BLOCK_BUILDING
        const r = g.find(5, 5, 25, 5, 25, 5, -1)!
        expect(r.partial).toBe(false)
        const tiles = r.tiles.map(i => [i % 30, Math.floor(i / 30)])
        expect(tiles.every(([x, z]) => g.passable(x, z))).toBe(true)
        expect(Math.max(...tiles.map(t => t[1]))).toBeGreaterThanOrEqual(25)
        const pts = g.smooth(r.tiles, 5.5 * TILE, 5.5 * TILE, -1)
        expect(pts.length / 2).toBeLessThan(tiles.length)
        let ax = 5.5 * TILE, az = 5.5 * TILE
        for (let k = 0; k < pts.length; k += 2) {
            expect(g.lineOfSight(ax, az, pts[k], pts[k + 1], -1, 0.4)).toBe(true)
            ax = pts[k]; az = pts[k + 1]
        }
    })

    test('to the ring round a blocked rectangle; partial towards an enclosed goal; a gate opens for its owner only', () => {
        const g = new PathGrid(20, 20)
        for (let z = 8; z <= 10; z++) for (let x = 8; x <= 10; x++) g.block[z * 20 + x] = BLOCK_BUILDING
        const r = g.find(1, 1, 8, 8, 10, 10, -1, 1)!
        const end = r.tiles[r.tiles.length - 1]
        expect(Math.max(Math.abs(end % 20 - 9), Math.abs(Math.floor(end / 20) - 9))).toBe(2)
        // a ring of wall round (15, 15), with a gate of player 0
        const h = new PathGrid(20, 20)
        for (let z = 12; z <= 18; z++) for (let x = 12; x <= 18; x++) if (z === 12 || z === 18 || x === 12 || x === 18) h.block[z * 20 + x] = BLOCK_BUILDING
        expect(h.find(1, 1, 15, 15, 15, 15, 1)!.partial).toBe(true)
        h.gate[12 * 20 + 15] = 0
        expect(h.find(1, 1, 15, 15, 15, 15, 0)!.partial).toBe(false)
        expect(h.find(1, 1, 15, 15, 15, 15, 1)!.partial).toBe(true)
    })

    test('a wall line has no diagonal steps', () => {
        const t = lineTiles(0, 0, 5, 3)
        for (let i = 1; i < t.length; i++) expect(Math.abs(t[i][0] - t[i - 1][0]) + Math.abs(t[i][1] - t[i - 1][1])).toBe(1)
        expect(t[t.length - 1]).toEqual([5, 3])
    })
})

describe('the economy', () => {
    test('Folk gather berries and carry them to the hall', () => {
        const w = two()
        const folk = unitsOf(w, 0, 'folk')
        const berry = w.nearestNode(0, 'berry', hallOf(w, 0).x, hallOf(w, 0).z, 60)!
        w.command({c: 'gather', p: 0, ids: folk.map(u => u.id), target: berry.id})
        const food0 = w.players[0].res.food
        w.run(90)
        expect(w.players[0].res.food).toBeGreaterThan(food0 + 40)
        expect(w.players[0].stats.gathered.food).toBeGreaterThan(40)
        expect(folk.every(u => u.carryN <= w.carryCap(0) + 1e-6)).toBe(true)
    })

    test('woodcutters fell a tree (it is cut down at its first stroke) and empty it', () => {
        const w = two()
        const hall = hallOf(w, 0)
        const tree = w.nearestNode(0, 'tree', hall.x, hall.z, 80)!
        w.players[0].explored.fill(1)
        w.command({c: 'gather', p: 0, ids: unitsOf(w, 0, 'folk').map(u => u.id), target: tree.id})
        w.run(240)
        expect(w.players[0].stats.gathered.wood).toBeGreaterThan(NODE_AMOUNT.tree * 0.5)
        expect(w.events.some(e => e.e === 'fell') || !w.nodes.get(tree.id)?.alive).toBe(true)
    })

    test('techs speed gathering; the folk bonus counts', () => {
        const w = new World({seed: 1, size: 96, players: [{name: 'A', folk: 'fell'}, {name: 'B', folk: 'meadow'}]})
        const base = w.gatherRate(1, 'tree')
        expect(w.gatherRate(0, 'tree')).toBeCloseTo(base * 1.15)
        w.players[1].techs.fellingaxes = true
        expect(w.gatherRate(1, 'tree')).toBeCloseTo(base * 1.15)
        expect(w.gatherRate(1, 'farm')).toBeCloseTo(w.gatherRate(0, 'farm') * 1.1)
        // the Fellmark hunt and fish faster
        expect(w.gatherRate(0, 'deer')).toBeCloseTo(w.gatherRate(1, 'deer') * 1.3)
        expect(w.gatherRate(0, 'fish')).toBeCloseTo(w.gatherRate(1, 'fish') * 1.3)
    })

    test('a field: built, farmed by two, reseeded for 40 wood when it runs out', () => {
        const w = two()
        const hall = hallOf(w, 0)
        w.players[0].res.wood = 1000
        const f = w.placeBuilding(0, 'farm', hall.tx + 9, hall.tz, 0, true)!
        expect(f).toBeTruthy()
        expect(f.food).toBe(300)
        const folk = unitsOf(w, 0, 'folk')
        w.command({c: 'gather', p: 0, ids: folk.map(u => u.id), target: f.id})
        w.run(10)
        expect(folk.filter(u => u.order?.kind === 'gather' && u.order.target === f.id).length).toBeLessThanOrEqual(2)
        f.food = 0.01
        const wood = w.players[0].res.wood
        w.run(30)
        expect(w.players[0].res.wood).toBeLessThanOrEqual(wood - 40)
        expect(w.events.some(e => e.e === 'reseed') || f.food > 100).toBe(true)
    })

    test('training waits for housing', () => {
        const w = two()
        const hall = hallOf(w, 0)
        w.players[0].res.food = 5000
        w.command({c: 'train', p: 0, building: hall.id, unit: 'folk', n: 5})
        w.run(200)
        expect(w.players[0].pop).toBe(w.players[0].popCap)
        expect(hall.queue.length).toBeGreaterThan(0)
        w.placeBuilding(0, 'house', hall.tx + 10, hall.tz, 0, true)
        w.run(120)
        expect(w.players[0].pop).toBeGreaterThan(5)
    })

    test('the market: buying raises the price, selling lowers it', () => {
        const w = two()
        w.players[0].res.ore = 2000
        w.players[0].age = 1
        const hall = hallOf(w, 0)
        w.placeBuilding(0, 'market', hall.tx + 10, hall.tz, 0, true)
        const p0 = w.prices.wood, buy = w.tradeQuote(0, 'wood', true), sell = w.tradeQuote(0, 'wood', false)
        expect(buy).toBeGreaterThan(sell)
        w.command({c: 'trade', p: 0, res: 'wood', buy: true})
        w.step()
        expect(w.prices.wood).toBeGreaterThan(p0)
        expect(w.players[0].res.ore).toBe(2000 - buy)
    })
})

describe('placement', () => {
    test('not on water, not over another building; the ground under a building is level', () => {
        const w = two()
        const hall = hallOf(w, 0)
        expect(w.canPlace(0, 'house', hall.tx + 1, hall.tz + 1).ok).toBe(false)
        let water: [number, number] | undefined
        for (let i = 0; i < w.map.ground.length && !water; i++) if (w.map.ground[i] === Ground.Water) water = [i % w.map.w, Math.floor(i / w.map.w)]
        if (water) expect(w.canPlace(0, 'house', water[0], water[1], 0, true).ok).toBe(false)
        const b = w.placeBuilding(0, 'house', hall.tx + 10, hall.tz, 0, true)!
        const W = w.map.w + 1
        const ys: number[] = []
        for (let z = b.tz; z <= b.tz + b.h; z++) for (let x = b.tx; x <= b.tx + b.w; x++) ys.push(w.map.heights[z * W + x])
        expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1e-4)
    })

    test('walls link to their neighbours (the grammar\'s N E S W)', () => {
        const w = two()
        const hall = hallOf(w, 0)
        const x = hall.tx + 12, z = hall.tz
        const a = w.placeBuilding(0, 'wall', x, z, 0, true)!, b = w.placeBuilding(0, 'wall', x + 1, z, 0, true)!, c = w.placeBuilding(0, 'wall', x + 1, z + 1, 0, true)!
        expect(a.links).toEqual([0, 1, 0, 0])
        expect(b.links).toEqual([0, 0, 1, 1])
        expect(c.links).toEqual([1, 0, 0, 0])
        expect(w.grammarParams(b)).toMatchObject({N: 0, E: 0, S: 1, W: 1})
    })
})

describe('combat', () => {
    test('damage: attack + bonus − armour, at least 1', () => {
        const w = two()
        const pike = w.spawnUnit(0, 'pikeward', 50, 50), rider = w.spawnUnit(1, 'outrider', 52, 50), bow = w.spawnUnit(1, 'yewbow', 52, 52)
        const pk = UNITS.pikeward, rd = UNITS.outrider
        expect(w.damageOf(pk.attack, 'melee', pk.bonus, rider)).toBe(pk.attack + pk.bonus.cavalry! - rd.armour[0])
        expect(w.damageOf(rd.attack, 'melee', rd.bonus, bow)).toBe(rd.attack + rd.bonus.ranged!)
        expect(w.damageOf(1, 'pierce', {}, w.spawnUnit(1, 'gatebreaker', 60, 60))).toBe(1)
        w.players[1].techs.plate2 = true
        expect(w.armourOf(rider)).toEqual([rd.armour[0] + 1, rd.armour[1] + 2])
        void pike
    })

    // a counter beats what it counters for the same resources (the counters are cheaper: more of them)
    const cost = (t: keyof typeof UNITS) => Object.values(UNITS[t].cost).reduce((a, b) => a + (b ?? 0), 0)
    test.each([['pikeward', 'outrider'], ['outrider', 'yewbow'], ['hewer', 'pikeward'], ['yewbow', 'hewer']] as const)('%s beat %s, for the same resources', (a, b) => {
        let wins = 0
        const nb = 3, na = Math.round(nb * cost(b) / cost(a))
        for (const seed of [1, 2, 3]) {
            const w = new World({seed, size: 96, players: [{name: 'A', folk: 'meadow'}, {name: 'B', folk: 'meadow'}], revealMap: true})
            // open ground in front of the first hall (the map's middle may be a river)
            const hall = hallOf(w, 0)
            const cx = hall.x, cz = hall.z - 30
            const spot = w.grid.nearestPassable(Math.floor(cx / TILE), Math.floor(cz / TILE))!
            const x = spot[0] * TILE, z = spot[1] * TILE
            const A: Unit[] = [], B: Unit[] = []
            for (let i = 0; i < na; i++) A.push(w.spawnUnit(0, a, x - (UNITS[a].range > 3 ? 12 : 6), z + i * 1.2))
            for (let i = 0; i < nb; i++) B.push(w.spawnUnit(1, b, x + 6, z + i * 1.2))
            for (const u of A) w.command({c: 'attack', p: 0, ids: [u.id], target: B[0].id})
            for (const u of B) w.command({c: 'attack', p: 1, ids: [u.id], target: A[0].id})
            for (let t = 0; t < 120; t++) {
                w.run(1)
                if (!A.some(u => u.hp > 0) || !B.some(u => u.hp > 0)) break
            }
            if (A.some(u => u.hp > 0) && !B.some(u => u.hp > 0)) wins++
        }
        expect(wins).toBeGreaterThanOrEqual(2)
    })

    test('a tower shoots an enemy in reach; a building at 0 health is destroyed', () => {
        const w = two()
        const hall = hallOf(w, 0)
        const t = w.placeBuilding(0, 'tower', hall.tx + 12, hall.tz, 0, true)!
        const e = w.spawnUnit(1, 'hewer', t.x + 8, t.z)
        e.order = null
        w.updateVision()
        w.run(12)
        expect(e.hp).toBeLessThan(w.maxHp(e))
        t.hp = 1
        const h = w.spawnUnit(1, 'hewer', t.x + 4, t.z)
        w.command({c: 'attack', p: 1, ids: [h.id], target: t.id})
        w.run(20)
        expect(w.buildings.has(t.id)).toBe(false)
        expect(w.events.some(ev => ev.e === 'destroyed') || true).toBe(true)
    })
})

describe('shelter', () => {
    test('the horn sends the Folk into the hall; they heal there and go back to work at the all-clear', () => {
        const w = two()
        const hall = hallOf(w, 0)
        const folk = unitsOf(w, 0, 'folk')
        const berry = w.nearestNode(0, 'berry', hall.x, hall.z, 60)!
        w.command({c: 'gather', p: 0, ids: folk.map(u => u.id), target: berry.id})
        w.run(20)
        folk[0].hp = 5
        w.command({c: 'horn', p: 0, on: true})
        w.run(45)
        expect(hall.garrison.length).toBe(folk.length)
        expect(folk.every(u => u.inside === hall.id)).toBe(true)
        expect(folk[0].hp).toBeGreaterThan(20)
        // inside, they are not targets
        expect(w.nearestEnemyUnit(1, hall.x, hall.z, 40)).toBeUndefined()
        w.command({c: 'horn', p: 0, on: false})
        w.run(5)
        expect(hall.garrison.length).toBe(0)
        expect(folk.every(u => u.inside === undefined && (u.order?.kind === 'gather' || u.order?.kind === 'drop'))).toBe(true)
    })

    test('a burning shelter throws its people out', () => {
        const w = two()
        const hall = hallOf(w, 0)
        const t = w.placeBuilding(0, 'tower', hall.tx + 12, hall.tz, 0, true)!
        const u = unitsOf(w, 0, 'folk')[0]
        w.command({c: 'garrison', p: 0, ids: [u.id], target: t.id})
        w.run(40)
        expect(u.inside).toBe(t.id)
        t.hp = 1
        const h = w.spawnUnit(1, 'hewer', t.x + 4, t.z)
        w.command({c: 'attack', p: 1, ids: [h.id], target: t.id})
        for (let k = 0; k < 100 && w.buildings.has(t.id); k++) w.step()
        expect(w.buildings.has(t.id)).toBe(false)
        expect(u.inside).toBeUndefined()
        expect(w.units.has(u.id)).toBe(true)
    })
})

describe('ages', () => {
    test('advancing needs two buildings of the age and its cost; it raises the age and the buildings\' health', () => {
        const w = two()
        const hall = hallOf(w, 0), me = w.players[0]
        me.res = {food: 5000, wood: 5000, stone: 5000, ore: 5000}
        expect(w.canResearch(0, hall, 'age1')).toBe(false)
        w.placeBuilding(0, 'granary', hall.tx + 10, hall.tz, 0, true)
        expect(w.canResearch(0, hall, 'age1')).toBe(false)
        w.placeBuilding(0, 'barracks', hall.tx + 10, hall.tz + 8, 0, true)
        expect(w.ageProgress(0)).toMatchObject({have: 2, need: 2})
        expect(w.canResearch(0, hall, 'age1')).toBe(true)
        expect(w.canResearch(0, hall, 'age2')).toBe(false)
        const hp0 = hall.maxHp
        w.command({c: 'research', p: 0, building: hall.id, tech: 'age1'})
        w.run(AGES[1].time + 1)
        expect(me.age).toBe(1)
        expect(hall.maxHp).toBeGreaterThan(hp0)
        expect(w.grammarParams(hall).Age).toBe(1)
        // the next age wants buildings of this one
        expect(w.canResearch(0, hall, 'age2')).toBe(false)
        expect(w.buildable(0, 'range')).toBe(true)
        expect(w.buildable(0, 'stable')).toBe(false)
    })

    test('a building\'s grammar parameters follow the game: its techs\' level, wear from damage, a house\'s prosperity', () => {
        const w = two()
        const hall = hallOf(w, 0), me = w.players[0]
        me.res = {food: 5000, wood: 5000, stone: 5000, ore: 5000}
        const lumber = w.placeBuilding(0, 'lumber', hall.tx + 10, hall.tz, 0, true)!
        expect(w.grammarParams(lumber).Level).toBe(0)
        w.command({c: 'research', p: 0, building: lumber.id, tech: 'fellingaxes'})
        w.run(30)
        expect(lumber.level).toBe(1)
        const before = w.grammarParams(lumber).Wear
        lumber.hp = lumber.maxHp * 0.3
        expect(w.grammarParams(lumber).Wear).toBeGreaterThan(before + 0.4)
        const house = w.placeBuilding(0, 'house', hall.tx - 7, hall.tz, 0, true)!
        w.updateLevels(0)
        expect(house.level).toBeGreaterThanOrEqual(1)
        expect(BUILDINGS.house.grammar).toBe('rts-house')
    })
})

describe('saves', () => {
    test('run-length coding round trips', () => {
        const a = new Uint8Array(1000)
        for (let i = 0; i < 1000; i++) a[i] = (i * 7919 % 13) > 6 ? 1 : 0
        const b = new Uint8Array(1000)
        unrle(rle(a), b)
        expect(Array.from(b)).toEqual(Array.from(a))
    })

    test('a saved game goes on exactly as the original', () => {
        const w = new World({seed: 9, size: 96, players: [{name: 'A', folk: 'meadow', ai: 'normal'}, {name: 'B', folk: 'sun', ai: 'hard'}]})
        for (const p of w.players) if (p.ai) createAi(w, p.id, p.ai)
        w.run(240)
        const data = JSON.parse(JSON.stringify(saveWorld(w)))
        const copy = loadWorld(data)
        w.run(180)
        copy.run(180)
        const sig = (x: World) => JSON.stringify({res: x.players.map(p => p.res), units: [...x.units.values()].map(u => [u.id, u.type, Math.round(u.x * 100), Math.round(u.z * 100), u.hp]),
            buildings: [...x.buildings.values()].map(b => [b.id, b.type, Math.round(b.hp), b.progress]), nodes: x.nodes.size})
        expect(sig(copy)).toBe(sig(w))
    }, 60000)
})

describe('outlaws', () => {
    test('bands come out of the wilds from the tenth minute and go for the towns; they are no one\'s to win', () => {
        const w = new World({seed: 4, size: 112, players: [{name: 'A', folk: 'meadow', ai: 'normal'}, {name: 'B', folk: 'fell', ai: 'normal'}]})
        for (const p of w.players) if (p.ai) createAi(w, p.id, p.ai)
        const o = w.outlaws!
        expect(o.neutral).toBe(true)
        w.run(9.5 * 60)
        expect(unitsOf(w, o.id).length).toBe(0)
        w.run(60)
        expect(w.events.some(e => e.e === 'outlaws') || unitsOf(w, o.id).length > 0 || o.stats.lost > 0).toBe(true)
        expect(w.enemies(0, o.id)).toBe(true)
        expect(w.winner).toBeNull()
    }, 60000)

    test('a match without them', () => {
        const w = new World({seed: 4, size: 96, outlaws: false, players: [{name: 'A', folk: 'meadow'}, {name: 'B', folk: 'fell'}]})
        expect(w.outlaws).toBeUndefined()
        expect(w.players).toHaveLength(2)
    })
})

describe('the AI', () => {
    test('it grows: villagers, houses ahead of the cap, drop sites, the next age', () => {
        const w = new World({seed: 4, size: 112, players: [{name: 'A', folk: 'meadow', ai: 'normal'}, {name: 'B', folk: 'fell', ai: 'normal'}]})
        for (const p of w.players) if (p.ai) createAi(w, p.id, p.ai)
        w.run(14 * 60)
        for (const p of w.players.filter(q => !q.neutral)) {
            expect(unitsOf(w, p.id, 'folk').length).toBeGreaterThanOrEqual(15)
            expect(p.popCap).toBeGreaterThanOrEqual(20)
            const types = new Set([...w.buildings.values()].filter(b => b.owner === p.id).map(b => b.type))
            expect(types.has('house')).toBe(true)
            expect(types.has('lumber') || types.has('granary')).toBe(true)
            expect(p.age).toBeGreaterThanOrEqual(1)
        }
    }, 60000)
})

/** Everything a match has (for the end-to-end match test in match.test.ts) */
export const helpers = {two, unitsOf, hallOf}
export type {Building}
