/** office-tower-brutalist: a precast concrete tower on pilotis, 30 x 30 m (town-set.spec.md 1.12; town/tower.mjs). */
import {buildTower} from '../town/tower.mjs'
export const meta = {id: 'office-tower-brutalist', originPart: 'slab-0', label: 'Office tower (brutalist precast)', colors: {concrete: '#a9a59c'}}
export function build(b) {
    buildTower(b, 'brut', {env: [30.0, 6.0 + 19 * 3.9 + 3.0, 30 + 3.0], budget: [150000, 60000, 20000]})
    return b
}
