import {big} from '../big.js'
import {islands} from './islands.js'
import {delta} from './delta.js'
import {canyon} from './canyon.js'
import {lakes} from './lakes.js'
import {cliffs} from './cliffs.js'
import {pass} from './pass.js'
import {caldera} from './caldera.js'

// Save IDs are independent of the terrain names. Keep the two older, variable-size lands first.
export const MAPS = [
    {id: 'valley', name: 'Valley', kind: 'vale', build: null},
    {id: 'hills', name: 'Hills', kind: 'highlands', build: null},
    {id: 'big', name: 'Big land', kind: 'big', build: big},
    {id: 'islands', name: 'Islands', kind: 'islands', build: islands},
    {id: 'delta', name: 'River delta', kind: 'delta', build: delta},
    {id: 'canyon', name: 'Canyon', kind: 'canyon', build: canyon},
    {id: 'lakes', name: 'Lakes', kind: 'lakes', build: lakes},
    {id: 'cliffs', name: 'Coast of cliffs', kind: 'cliffs', build: cliffs},
    {id: 'pass', name: 'Mountain pass', kind: 'pass', build: pass},
    {id: 'caldera', name: 'Broken caldera', kind: 'caldera', build: caldera},
] as const
/** `flat`: level ground as large as one likes, to try things on (examples/grammar-sandbox); not one of a game's maps */
export type MapName = typeof MAPS[number]['kind'] | 'flat'
export const mapKind = (id: string): MapName => id === 'flat' ? 'flat' : MAPS.find(m => m.id === id)?.kind ?? 'vale'
export const largeLand = (kind?: MapName) => MAPS.find(m => m.kind === kind)?.build
