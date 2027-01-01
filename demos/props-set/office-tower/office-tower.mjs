/** office-tower: a glass curtain-wall tower of 20 storeys, 30 x 30 m (town-set.spec.md 1.10; town/tower.mjs). */
import {buildTower} from '../town/tower.mjs'
export const meta = {id: 'office-tower', originPart: 'slab-0', label: 'Office tower (glass curtain wall)', colors: {'steel-dark': '#30353a', aluminium: '#b9bdbf'}}
export function build(b) {
    const lod = b.lod
    // the envelope: 30 m and the mullions' 50 mm out each side; to the plant screen's top; from the back mullions to the ramp
    buildTower(b, 'glass', {env: [lod < 2 ? 30.1 : 30.106, 6.0 + 19 * 3.9 + 4.5, (lod < 2 ? 15.05 : 15.053) + 15 + 3.0], budget: [150000, 60000, 20000]})
    return b
}
