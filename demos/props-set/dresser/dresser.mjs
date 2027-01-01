/** dresser: Chest of drawers (interior-set.spec.md 1.15; interior/chest.mjs). */
import {buildChest} from '../interior/chest.mjs'
export const meta = {id: 'dresser', label: 'Chest of drawers', originPart: 'bottom', poses: [{label: 'drawers open', params: {open: 1}}]}
export function build(b) {
    buildChest(b, 'dresser')
    b.budget([9000, 2500, 900][b.lod])
    return b
}
