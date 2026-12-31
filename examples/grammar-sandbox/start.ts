import type {Table} from '../grammar-rts/items/table.js'
import {PLACES} from '../grammar-rts/items/places.js'

// What the sandbox begins with: a flat land of the game's (../grammar-rts) with four people on it and nothing else, and without the game: nobody
// trains, nobody attacks, nobody is told by a rule what to do. They do what the player tells them (folk/). All else the player puts there.

/** items of the game that are left out */
const OUT = new Set(['town-centre', 'cottage-plot', 'cottage', 'pond', 'start-panel', 'saves-panel', 'saving-rule', 'raiding-rule', 'opponent-rule', 'winning-rule', 'sight-rule', 'training-rule', 'housing-rule', 'advancing-rule', 'research-rule', 'trading-rule',
    'sheltering-rule', 'fighting-rule', 'wandering-rule', 'patrol-rule', 'starting-stock-rule', 'guide-panel', 'ending-panel'])
/** those that are there: `played`: what the game has (items/play.json) */
export const inIt = (played: Iterable<string>) => { const all = new Set(played); for (const id of OUT) all.delete(id); return (id: string) => all.has(id) }

const NUMBERS: [string, string, number | string][] = [
    ['map-shape', 'size', 128], ['made-map', 'land', 'flat'], ['villager', 'count', 4], ['villager', 'women', 0.5], ['villager', 'speed', 2.1], ['scout', 'count', 0], ['scout', 'speed', 2.6],
    ['day-movement', 'hour', 10], ['day-movement', 'length', 10], ['gathering-rule', 'tree', 40],
    // (a plain meadow: no flowers, no bare patches, no longer tufts)
    ['field', 'flowers', 0], ['field', 'bare', 0], ['field', 'long', 0],
]
/** the table's numbers for it (only of this copy of the table) */
export function setTable(t: Table) { for (const [id, key, v] of NUMBERS) { const s = t.get(id).settings?.[key]; if (!s) throw new Error(`grammar-sandbox: no ${id}.${key}`); s.value = v } }
/** the game puts a few plants and people round a town centre: here nothing (the land's own things stand where they stand) */
export const nothingPlaced = () => Object.fromEntries(Object.keys(PLACES).filter(id => !['town-centre', 'villager', 'scout', 'pond'].includes(id)).map(id => [id, [] as [number, number][]]))
export const STOCK = {food: 20, wood: 60, stone: 30, ore: 20}
