/** garage: a detached one-car garage of building-kit pieces, 4.4 x 6.0 m, a 9 x 7 ft sectional door (farm-set.spec.md 1.3; farm/garage.mjs). */
import {buildGarage} from '../farm/garage.mjs'
import {checkGarage} from '../farm/garage-checks.mjs'
export const meta = {id: 'garage', label: 'Garage (one car, 4.4 x 6.0 m)', colors: {}, originPart: 'slab', poses: [0.3, 0.6, 1].map(o => ({label: `door open ${o}`, params: {open: o}}))}
export function build(b) {
    const g = buildGarage(b, {double: false})
    checkGarage(b, g)
    b.budget([12000, 4000, 2000][b.lod])
    return b
}
