import {big} from '../big.js'
import {caldera} from './caldera.js'

// Save IDs are independent of the terrain names. Keep the two older, variable-size lands first.
export const MAPS = [
    {id: 'valley', name: 'Valley', kind: 'vale', build: null},
    {id: 'hills', name: 'Hills', kind: 'highlands', build: null},
    {id: 'big', name: 'Big land', kind: 'big', build: big},
    {id: 'caldera', name: 'Broken caldera', kind: 'caldera', build: caldera},
] as const
export type MapName = typeof MAPS[number]['kind']
export const mapKind = (id: string) => MAPS.find(m => m.id === id)?.kind ?? 'vale'
export const largeLand = (kind?: MapName) => MAPS.find(m => m.kind === kind)?.build
