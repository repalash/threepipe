import {data} from './folk/data.js'
import type {Table} from '../grammar-rts/items/table.js'
import {PLACES} from '../grammar-rts/items/places.js'

// What the sandbox begins with: a flat land of the game's (../grammar-rts) with four people on it and nothing else, and without the game: nobody
// trains, nobody attacks, nobody is told by a rule what to do. They do what the player tells them (folk/). All else the player puts there.

/** those that are there: `played`: what the game has (items/play.json) */
export const inIt = (played: Iterable<string>) => { const all = new Set(played); for (const id of data.leftOut) all.delete(id); return (id: string) => all.has(id) }

/** the table's numbers for it (only of this copy of the table) */
export function setTable(t: Table) { for (const {item: id, key, value: v} of data.settings) { const s = t.get(id).settings?.[key]; if (!s) throw new Error(`grammar-sandbox: no ${id}.${key}`); s.value = v } }
/** the game puts a few plants and people round a town centre: here nothing (the land's own things stand where they stand) */
export const nothingPlaced = () => Object.fromEntries(Object.keys(PLACES).filter(id => !['town-centre', 'villager', 'scout', 'pond'].includes(id)).map(id => [id, [] as [number, number][]]))
