/** nightstand: Nightstand (interior-set.spec.md 1.15; interior/chest.mjs). */
import {buildChest} from '../interior/chest.mjs'
export const meta = {id: 'nightstand', label: 'Nightstand', originPart: 'bottom', poses: [{label: 'drawers open', params: {open: 1}}]}
export function build(b) {
    buildChest(b, 'nightstand')
    b.budget([4000, 1200, 500][b.lod])
    return b
}
