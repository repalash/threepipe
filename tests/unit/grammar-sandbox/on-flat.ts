/** The sandbox's village on its flat land, without a page: as script.ts begins it. */
import {readFileSync} from 'node:fs'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'
import {type Gives, made} from '../../../examples/grammar-rts/play/made.js'
import {Match, type What} from '../../../examples/grammar-rts/play/match.js'
import type {Placed} from '../../../examples/grammar-rts/things/things.js'
import {Village} from '../../../examples/grammar-sandbox/folk/village.js'
import {CAMP, inIt, setTable, STOCK} from '../../../examples/grammar-sandbox/start.js'

const read = (f: string) => JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/' + f, import.meta.url), 'utf8'))
const WHAT: Record<Gives, What> = {tree: 'wood', berry: 'food', stone: 'stone', ore: 'ore', deer: 'food'}, WIDE = {tree: 0.9, berry: 1.7, stone: 3.2, ore: 2.6, deer: 1}

export function begin(seed = 1) {
    const t = new Table(read('items.json') as {items: Item[]}), has = inIt(read('play.json') as string[])
    setTable(t)
    const size = t.number('map-shape', 'size'), land = made({kind: 'flat', seed, size, towns: 1}), play = new Match((a, b) => t.number(a, b), (a, b) => t.choice(a, b), r => has(r), size, has)
    play.restart({
        yard: {x: 0, z: -6}, round: [[8, -8], [-8, -8]], villagers: 4, scouts: 1, known: true, buildings: [], height: land.height, shut: land.steep,
        sources: land.given.map((g, part) => ({item: g.kind, index: -1, part, x: g.x, z: g.z, what: WHAT[g.kind], kind: g.kind, left: 40, wide: WIDE[g.kind]})),
    })
    Object.assign(play.world.players[0].res, STOCK)
    const things: Placed[] = CAMP.map((o, k) => ({...o, id: 5e6 + k})), page = {hour: 11, held: null as number | null, here: {x: 5, z: -10}}
    let n = seed
    const v = new Village(play, {things: () => things, look: part => part % 3 ? 'tree.oak-tree.1' : 'tree.pine-tree', here: () => page.here, hour: () => page.hour, carried: () => page.held}, () => { n = (n * 16807 + 11) % 2147483647; return n / 2147483647 })
    const said: string[] = []
    v.said = (who, text, how) => { said.push(`${who.name} ${how}s: ${text}`) }
    v.solid()
    v.step()
    const run = (seconds: number, until?: () => boolean) => { for (let k = 0; k < seconds * 10; k++) { play.step(0.1); v.step(); if (until?.()) return true } return !until }
    const who = (name: string) => [...v.souls.values()].find(s => s.name === name)!
    return {v, play, things, page, said, run, who, res: play.world.players[0].res}
}
