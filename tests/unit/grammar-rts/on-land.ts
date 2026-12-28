/** A match on a made land, begun as items/game.ts begins one: for the tests of a match (war.test.ts, big.test.ts). */
import {readFileSync} from 'node:fs'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'
import {type Place, PLACES, roundEach} from '../../../examples/grammar-rts/items/places.js'
import {type Gives, made, type MadeLike, sizeOf} from '../../../examples/grammar-rts/play/made.js'
import {Match, type Start, type What} from '../../../examples/grammar-rts/play/match.js'
import {createAi} from '../../../examples/grammar-rts/sim/ai.js'
import type {AiLevel} from '../../../examples/grammar-rts/sim/world.js'

export const t = new Table(JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')) as {items: Item[]})
const WIDE = {tree: 0.9, berry: 1.7, stone: 3.2, ore: 2.6, deer: 1}, WHAT: Record<Gives, What> = {tree: 'wood', berry: 'food', stone: 'stone', ore: 'ore', deer: 'food'}, MUCH: Record<Gives, [string, string]> = {tree: ['gathering-rule', 'tree'], berry: ['gathering-rule', 'bush'], stone: ['gathering-rule', 'outcrop'], ore: ['ore-outcrop', 'ore'], deer: ['deer', 'food']}
/** the fence of a town centre's plot, a gate in each side; its house (metres from its middle, as items/plot.ts lays it out) */
const FENCE = [[-12.5, -12, -0.9, -11.7], [0.9, -12, 12.5, -11.7], [-12.5, 11.7, -1.5, 12], [1.5, 11.7, 12.5, 12], [-12.5, -11.7, -12.2, -1.5], [-12.5, 1.5, -12.2, 11.7], [12.2, -11.7, 12.5, -1.5], [12.2, 1.5, 12.5, 11.7]], HOUSE = [-7.3, -5.7, 7.3, 8.5]
/** as items/game.ts begins one: every town on its fenced plot, with the same bushes, trees and rock round it */
export function war(kind: MadeLike['kind'], seed: number, level: AiLevel, me: AiLevel | null, n = 1) {
    const m = made({kind, seed, size: sizeOf(kind, 256), towns: 1 + n}), p = new Match((i, k) => t.number(i, k), (i, k) => t.choice(i, k), () => true, 256), [hx, hz] = m.starts[0], all = m.starts.map(([x, z]) => [Math.round(x), Math.round(z)] as Place)
    const at = ([x0, z0, x1, z1]: number[], [x, z]: Place) => ({x0: x0 + x, z0: z0 + z, x1: x1 + x, z1: z1 + z}), first = (id: string) => roundEach(PLACES[id], PLACES['town-centre'][0], all), near = [...all.map(([x, z]) => [x, z, 20]), ...['berry-bush', 'tree-grove', 'stone-outcrop'].flatMap(first).map(([x, z]) => [x, z, 5])]
    const source = (what: Gives, k: number, x: number, z: number) => ({item: what, index: -1, part: k, x, z, what: WHAT[what], kind: what, left: t.number(...MUCH[what]), wide: WIDE[what]})
    const sources = [...first('berry-bush').map(([x, z]) => ['berry', x, z] as const), ...first('stone-outcrop').map(([x, z]) => ['stone', x, z] as const), ...first('tree-grove').flatMap(([x, z]) => Array.from({length: 9}, (_, k) => ['tree', x + k % 3 * 3 - 3, z + Math.floor(k / 3) * 3 - 3] as const)),
        ...m.given.filter(g => near.every(([x, z, far]) => Math.hypot(g.x - x, g.z - z) > far)).map(g => [g.kind, g.x, g.z] as const)]
    const s: Start = {yard: {x: hx, z: hz - 13}, round: [[hx, hz - 20], [hx + 20, hz]], villagers: 4, scouts: 1, height: m.height, shut: m.steep, ...m.big ? {size: sizeOf(kind, 256), ground: m.big.ground, starts: m.starts} : {}, people: 'lowland', rivals: Array.from({length: n}, (_, k) => ({name: 'R' + k, people: k % 2 ? 'southern' : 'northern', level, colour: '#fff'})),
        sources: sources.map(([what, x, z], k) => source(what, k, x, z)), buildings: all.map((c, k) => ({owner: k, type: 'hall' as const, turn: 0, lot: at([-12.5, -12, 12.5, 12], c), house: at(HOUSE, c), solid: FENCE.map(f => at(f, c)), door: [c[0], c[1] - 6.6] as [number, number]}))}
    p.restart(s)
    // (oneself played by a computer player too)
    if (me) { p.world.players[0].ai = me; createAi(p.world, 0, me) }
    return {p, s}
}
export const go = (p: Match, seconds: number) => { for (let k = 0; k < seconds && !p.state.over; k++) { p.world.run(0.9); p.step(0.1) } }
