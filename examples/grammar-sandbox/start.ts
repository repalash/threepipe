import type {Table} from '../grammar-rts/items/table.js'
import type {Placed} from '../grammar-rts/things/things.js'
import {PLACES} from '../grammar-rts/items/places.js'

// What the sandbox begins with: the game's own land, things and people (../grammar-rts), without the game: nobody trains, nobody attacks,
// nobody is told by a rule what to do. Those have minds of their own here (folk/).

/** items of the game that are left out */
const OUT = new Set(['town-centre', 'cottage-plot', 'cottage', 'pond', 'start-panel', 'saves-panel', 'saving-rule', 'raiding-rule', 'opponent-rule', 'winning-rule', 'sight-rule', 'training-rule', 'housing-rule', 'advancing-rule', 'research-rule', 'trading-rule',
    'sheltering-rule', 'fighting-rule', 'wandering-rule', 'patrol-rule', 'starting-stock-rule', 'guide-panel', 'ending-panel'])
/** those that are there: `played`: what the game has (items/play.json) */
export const inIt = (played: Iterable<string>) => { const all = new Set(played); for (const id of OUT) all.delete(id); return (id: string) => all.has(id) }

const NUMBERS: [string, string, number | string][] = [
    ['map-shape', 'size', 128], ['made-map', 'land', 'flat'], ['villager', 'count', 4], ['villager', 'women', 0.5], ['villager', 'speed', 2.1], ['scout', 'count', 1], ['scout', 'speed', 2.6],
    ['day-movement', 'hour', 10], ['day-movement', 'length', 10], ['gathering-rule', 'tree', 40],
]
/** the table's numbers for it (only of this copy of the table) */
export function setTable(t: Table) { for (const [id, key, v] of NUMBERS) { const s = t.get(id).settings?.[key]; if (!s) throw new Error(`grammar-sandbox: no ${id}.${key}`); s.value = v } }
/** the game puts a few plants and people round a town centre: here nothing (the land's own things stand where they stand) */
export const nothingPlaced = () => Object.fromEntries(Object.keys(PLACES).filter(id => !['town-centre', 'villager', 'scout', 'pond'].includes(id)).map(id => [id, [] as [number, number][]]))
export const STOCK = {food: 60, wood: 240, stone: 160, ore: 40}
/** the camp in the middle */
export const CAMP: Omit<Placed, 'id'>[] = [
    {item: 'campfire', x: 0, z: 0, turn: 0, seed: 0}, {item: 'bench', x: -3.4, z: 2, turn: 2.1, seed: 0}, {item: 'bench', x: 3.2, z: 2.6, turn: -2.25, seed: 1}, {item: 'well', x: 9, z: 5, turn: -2, seed: 0},
    {item: 'stall', x: -10, z: 4, turn: 2.2, seed: 1}, {item: 'woodpile', x: 7.5, z: -6.5, turn: -0.8, seed: 0}, {item: 'signpost', x: -6, z: -8.5, turn: 0.4, seed: 0}, {item: 'barrels', x: -7.6, z: 7.6, turn: 2.6, seed: 1},
    {item: 'hay', x: 13, z: -2, turn: 0, seed: 0}, {item: 'garden', x: 1.5, z: 11, turn: 3.1, seed: 2}, {item: 'laundry', x: -13, z: -3, turn: 1.3, seed: 0},
]
/** the first cottage: its middle (metres), its quarter turn */
export const HOUSE = {x: 13, z: 15, rot: 0}
