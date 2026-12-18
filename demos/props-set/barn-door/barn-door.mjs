/**
 * barn-door: a sliding door pair on a box track, 12 x 9 ft opening (farm-set.spec.md 1.11; farm/slider.mjs).
 * Origin: centred on the opening, on the floor, z = 0 the host wall's outermost face; the door is in +z.
 * Params: width, height (m), material (wood | steel).
 */
import {MM, IN} from '../lib.mjs'
import {FT} from '../farm/farm.mjs'
import {buildSlider} from '../farm/slider.mjs'

export const meta = {id: 'barn-door', label: 'Sliding barn door pair (12 x 9 ft)', colors: {}, origin: 'wall'}

export function build(b) {
    const p = {width: 12 * FT, height: 9 * FT, material: 'wood', ...b.params}
    const d = buildSlider(b, {...p, slot: p.material === 'steel' ? 'steel-paint' : 'barn-paint'})
    if (b.params.place) return b
    b.landmark('the leaf overlaps the jamb by 3 in', 'leaf-r', 'max', 'x', p.width / 2 + d.O)
    b.landmark('the leaf overlaps the head by 3 in', 'leaf-r', 'max', 'y', p.height + 3 * IN)
    b.landmark('the rail is over twice the opening (2 x 3658 + 2 x 186)', 'header', 'size', 'x', 2 * d.LR + 0.1)
    b.budget([4000, 1200, 300][b.lod])
    return b
}
