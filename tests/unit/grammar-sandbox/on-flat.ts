/** The sandbox's people on its flat land, without a page, and with things to do on it: a wood, berries, rocks, a camp, a wagon. */
import {readFileSync} from 'node:fs'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'
import {Rng} from '../../../examples/grammar-rts/sim/rng.js'
import {type Given, type Gives, made} from '../../../examples/grammar-rts/play/made.js'
import {Match, type What} from '../../../examples/grammar-rts/play/match.js'
import type {Placed} from '../../../examples/grammar-rts/things/things.js'
import {Village} from '../../../examples/grammar-sandbox/folk/village.js'
import {data, type Data, useData} from '../../../examples/grammar-sandbox/folk/data.js'
import {inIt, setTable} from '../../../examples/grammar-sandbox/start.js'

const read = (f: string) => JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/' + f, import.meta.url), 'utf8'))
// (every list filled: the page itself begins with empty ones)
useData(JSON.parse(readFileSync(new URL('./full-data.json', import.meta.url), 'utf8')) as Data)
const WHAT: Record<Gives, What> = {tree: 'wood', berry: 'food', stone: 'stone', ore: 'ore', deer: 'food'}, WIDE = {tree: 0.9, berry: 1.7, stone: 3.2, ore: 2.6, deer: 1}

/** how many of a kind, about where (a part of the way from the middle to the edge, and round it by), how far apart */
const HEAPS: [kind: Gives, many: number, far: number, round: number, wide: number, apart: number][] = [
    ['tree', 26, 0.62, 0.55, 15, 2.8], ['tree', 20, 0.6, 2.7, 13, 2.8], ['tree', 9, 0.36, 2.35, 7, 3.4], ['tree', 14, 0.78, 4.4, 14, 3],
    ['berry', 5, 0.28, 5.6, 4, 2.5], ['berry', 3, 0.6, 3.6, 4, 2.5], ['stone', 3, 0.32, 3.9, 4.5, 4], ['ore', 2, 0.7, 5.2, 4, 4], ['deer', 3, 0.68, 1.75, 6, 3],
]
/** nothing stands so near to the middle, or to the edge (metres) */
const OPEN = 13, EDGE = 6

function wood(seed: number, size: number): Given[] {
    const rng = new Rng(seed * 131 + 17), r = () => rng.next(), half = size / 2, given: Given[] = []
    for (const [kind, many, far, round, wide, apart] of HEAPS) {
        const x0 = Math.cos(round) * far * half, z0 = Math.sin(round) * far * half
        for (let tries = 0, n = 0; tries < many * 30 && n < many; tries++) {
            const a = r() * Math.PI * 2, d = wide * Math.sqrt(r()), x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d
            if (Math.hypot(x, z) < OPEN || Math.max(Math.abs(x), Math.abs(z)) > half - EDGE || given.some(g => Math.hypot(g.x - x, g.z - z) < apart)) continue
            given.push({kind, x: +x.toFixed(2), z: +z.toFixed(2), size: +(kind === 'tree' ? 0.85 + r() * 0.6 : 0.9 + r() * 0.25).toFixed(2), turn: +(r() * 6.28).toFixed(2), shape: Math.floor(r() * 3)})
            n++
        }
    }
    return given
}
/** the camp in the middle */
const CAMP: Omit<Placed, 'id'>[] = [
    {item: 'campfire', x: 0, z: 0, turn: 0, seed: 0}, {item: 'bench', x: -3.4, z: 2, turn: 2.1, seed: 0}, {item: 'bench', x: 3.2, z: 2.6, turn: -2.25, seed: 1}, {item: 'well', x: 9, z: 5, turn: -2, seed: 0},
    {item: 'stall', x: -10, z: 4, turn: 2.2, seed: 1}, {item: 'woodpile', x: 7.5, z: -6.5, turn: -0.8, seed: 0}, {item: 'signpost', x: -6, z: -8.5, turn: 0.4, seed: 0}, {item: 'barrels', x: -7.6, z: 7.6, turn: 2.6, seed: 1},
    {item: 'hay', x: 13, z: -2, turn: 0, seed: 0}, {item: 'garden', x: 1.5, z: 11, turn: 3.1, seed: 2}, {item: 'laundry', x: -13, z: -3, turn: 1.3, seed: 0},
]

export function begin(seed = 1) {
    const t = new Table(read('items.json') as {items: Item[]}), has = inIt(read('play.json') as string[])
    setTable(t)
    const size = t.number('map-shape', 'size'), land = made({kind: 'flat', seed, size, towns: 1}), play = new Match((a, b) => t.number(a, b), (a, b) => t.choice(a, b), r => has(r), size, has)
    play.restart({
        yard: {x: 0, z: -6}, round: [[8, -8], [-8, -8]], villagers: 4, scouts: 1, known: true, buildings: [], height: land.height, shut: land.steep,
        sources: wood(seed, size).map((g, part) => ({item: g.kind, index: -1, part, x: g.x, z: g.z, what: WHAT[g.kind], kind: g.kind, left: 40, wide: WIDE[g.kind]})),
    })
    Object.assign(play.world.players[0].res, data.stock)
    const things: Placed[] = CAMP.map((o, k) => ({...o, id: 5e6 + k})), page = {hour: 11, held: null as number | null, here: {x: 5, z: -10}}
    let n = seed
    const v = new Village(play, {things: () => things, look: part => part % 3 ? 'tree.oak-tree.1' : 'tree.pine-tree', here: () => page.here, hour: () => page.hour, carried: () => page.held}, () => { n = (n * 16807 + 11) % 2147483647; return n / 2147483647 })
    const said: string[] = []
    v.said = (who, text) => { said.push(`${who.name} says: ${text}`) }
    v.solid()
    v.step()
    const run = (seconds: number, until?: () => boolean) => { for (let k = 0; k < seconds * 10; k++) { play.step(0.1); v.step(); if (until?.()) return true } return !until }
    const who = (name: string) => [...v.souls.values()].find(s => s.name === name)!
    return {v, play, things, page, said, run, who, res: play.world.players[0].res}
}
