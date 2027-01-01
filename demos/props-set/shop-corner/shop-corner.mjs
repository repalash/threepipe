/**
 * shop-corner: the terraced shop on a corner (town-set.spec.md 1.2): the corner cut by a 1.5 m splay through all
 * storeys with the shop door in it, shopfronts on the front and the side street, the fascia, cornices and gutter
 * running round both angles, a hipped slate roof round the corner (town/corner.mjs). `corner`: 'left' (default) or
 * 'right'. The origin is the plot's centre (checked on the ground slab).
 */
import {buildCorner} from '../town/corner.mjs'
import {finishTerrace} from '../town/terrace-checks.mjs'

export const meta = {id: 'shop-corner', label: 'Corner shop with two flats over', originPart: 'slab',
    colors: {'door-paint': '#24402f', brick: '#8a4632', stone: '#c9c0ae'}, // (general: dark green joinery, spec 1.1)
    variants: {
        general: {params: {}},
        bakery: {params: {stallriser: 'tile', bars: 2, slotColors: {'door-paint': '#e6dcc2', brick: '#7a3b2a'}}},
        pharmacy: {params: {slotColors: {'door-paint': '#1d2f55'}}},
        right: {params: {corner: 'right'}},
    }}

export function build(b) {
    const t = buildCorner(b, {...b.params, corner: b.params.corner === 'right' ? 1 : -1})
    finishTerrace(b, t, {budget: [70000, 26000, 9000]})
    return b
}
