/**
 * stone-cottage: the single-storey Highland rubble cottage whole (dwellings-set.spec.md 1.8). Built by
 * dwellings/cottage.mjs, which also builds the ruin (ruined-house) from the same parts.
 */
import {buildCottage} from '../dwellings/cottage.mjs'

export const meta = {id: 'stone-cottage', label: 'Stone cottage (rubble walls, roped heather thatch)', originPart: 'floor', colors: {thatch: '#5e4a35', 'wood-raw': '#6f5d48', plaster: '#ece6d6'},
    poses: [{label: 'door open', params: {door: 95}}]}

export function build(b) { return buildCottage(b) }
