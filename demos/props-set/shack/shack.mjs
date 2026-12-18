/** shack: a movable shed on skids, plywood sides, roll roofing (farm-set.spec.md 1.4; USDA/CES plan 6099; farm/shack.mjs). */
import {buildShack} from '../farm/shack.mjs'
export const meta = {id: 'shack', label: 'Shack (movable shed, 12 x 12 ft)', colors: {}, originPart: 'floor'}
export function build(b) {
    buildShack(b, {corrugated: false})
    b.budget([4000, 1200, 600][b.lod])
    return b
}
