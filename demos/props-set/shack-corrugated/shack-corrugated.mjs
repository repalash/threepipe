/** shack-corrugated: the movable shed sided and roofed with galvanized corrugated sheet (farm-set.spec.md 1.4; farm/shack.mjs). */
import {buildShack} from '../farm/shack.mjs'
export const meta = {id: 'shack-corrugated', label: 'Shack (corrugated, 12 x 12 ft)', colors: {}, originPart: 'floor'}
export function build(b) {
    buildShack(b, {corrugated: true})
    b.budget([14000, 6500, 700][b.lod])
    return b
}
