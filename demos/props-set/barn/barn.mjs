/**
 * barn: a gambrel hay barn, 36 x 60 ft, braced rafters after USDA/CES plan 6411 (farm-set.spec.md 1.1; farm/barn.mjs):
 * 10 ft stud walls with painted vertical boards and battens, a loft floor, an ag-panel roof, a sliding door pair in each
 * gable, a hay door and hood with a hay track in the front gable, a walk door, four-light windows.
 */
import {MM, IN} from '../lib.mjs'
import {FT} from '../farm/farm.mjs'
import {buildBarn, barnProducts, LOWER, UPPER, SPAN, LEN} from '../farm/barn.mjs'

export const meta = {id: 'barn', label: 'Barn (gambrel, 36 x 60 ft)', colors: {'steel-galv': '#9ea3a6'}, originPart: 'slab'}

export function build(b) {
    const g = buildBarn(b)
    barnProducts(b, g)
    b.landmark('span 36 ft: the foundation\'s outer faces', 'found-r', 'max', 'x', SPAN / 2)
    b.landmark('the break 9\'10" over the loft floor (plan 6411)', 'rafters-lo', 'max', 'y', g.Yf + LOWER.rise)
    b.landmark('the break 6\'10 1/2" in from the wall line', 'rafters-up', 'max', 'x', SPAN / 2 - LOWER.run)
    b.landmark('the ridge 14\'4 1/4" over the loft floor', 'rafters-up', 'max', 'y', g.Yf + LOWER.rise + UPPER.rise)
    b.landmark('31 frames, 2 ft o.c.: the first to the last, gable to gable', 'rafters-lo', 'size', 'z', LEN)
    b.landmark('the hood 4 ft past the gable', 'hood-r', 'max', 'z', LEN / 2 + 4 * FT)
    b.landmark('walls 10 ft over the foundation: the loft floor\'s top', 'loft-floor', 'min', 'y', 8 * IN + 10 * FT + 9.25 * IN)
    b.budget([36000, 15000, 4000][b.lod])
    return b
}
