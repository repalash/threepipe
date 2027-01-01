/** tv-stand: TV stand (interior-set.spec.md 1.15; interior/chest.mjs). */
import {buildChest} from '../interior/chest.mjs'
export const meta = {id: 'tv-stand', label: 'TV stand', originPart: 'bottom', poses: [{label: 'drawers open', params: {open: 1}}]}
export function build(b) {
    buildChest(b, 'tv-stand')
    b.budget([7000, 2000, 800][b.lod])
    return b
}
