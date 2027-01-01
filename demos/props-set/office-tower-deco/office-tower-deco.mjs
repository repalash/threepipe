/** office-tower-deco: an art-deco setback tower on a 36 m lot (town-set.spec.md 1.11; town/tower.mjs). */
import {buildTower} from '../town/tower.mjs'
export const meta = {id: 'office-tower-deco', originPart: 'slab-0', label: 'Office tower (art-deco setbacks)', colors: {stone: '#cdbfa6', 'steel-dark': '#3b3430', brass: '#8a6a38'}}
export function build(b) {
    // the envelope: the street wall's copings 50 mm out; to the finial; from the back coping to the ramp
    buildTower(b, 'deco', {env: [36.1, 6.0 + 21 * 3.9 + 8.25 + 3.4, 18.05 + 18 + 3.0], budget: [150000, 60000, 20000]})
    return b
}
