/** garage-double: the two-car garage, 6.4 x 6.0 m, a 16 x 7 ft sectional door (farm-set.spec.md 1.3; farm/garage.mjs). */
import {buildGarage} from '../farm/garage.mjs'
import {checkGarage} from '../farm/garage-checks.mjs'
export const meta = {id: 'garage-double', label: 'Garage (two cars, 6.4 x 6.0 m)', colors: {}, originPart: 'slab', poses: [0.3, 0.6, 1].map(o => ({label: `door open ${o}`, params: {open: o}}))}
export function build(b) {
    const g = buildGarage(b, {double: true})
    checkGarage(b, g)
    b.budget([13000, 4500, 2200][b.lod])
    return b
}
