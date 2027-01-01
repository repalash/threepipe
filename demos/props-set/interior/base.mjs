/**
 * The kitchen kit's base: four levelling legs (Ø50, 150 high) and the 13 mm plinth board clipped to the front legs,
 * its front face 50 behind the fronts and its top 2 mm under the bottom panel (interior-set.spec.md 0.3, 1.1).
 */
import {MM} from '../lib.mjs'
import {PLINTH, FRONT_Z, PLINTH_SET, PLINTH_T, CD} from './kitchen.mjs'
import {kitchenLeg} from './hardware.mjs'

/** the legs' centres: 50 in from the sides, the front pair against the plinth's back face, the rear pair 50 off the wall */
export const legXZ = W => {
    const zf = FRONT_Z - PLINTH_SET - PLINTH_T - 25 * MM
    return [[-W / 2 + 0.05, 0.05], [W / 2 - 0.05, 0.05], [-W / 2 + 0.05, zf], [W / 2 - 0.05, zf]]
}

export function legs(b, W, lod, {bottom = 'bottom'} = {}) {
    legXZ(W).forEach(([x, z], i) => {
        const n = `leg-${i}`
        if (lod < 2) kitchenLeg(b, n, [x, z], PLINTH, lod)
        else b.box(n, 'plastic-hdpe', [x - 12.5 * MM, 0, z - 12.5 * MM], [x + 12.5 * MM, PLINTH, z + 12.5 * MM])
        b.contact(bottom, n)
    })
}

export function plinth(b, W, {x0 = -W / 2, x1 = W / 2} = {}) {
    const z1 = FRONT_Z - PLINTH_SET
    b.box('plinth', 'plastic-hdpe', [x0, 0, z1 - PLINTH_T], [x1, PLINTH - 2 * MM, z1])
    if (b.lod < 2) { b.contact('plinth', 'leg-2', 'z'); b.contact('plinth', 'leg-3', 'z') }
    return 'plinth'
}
