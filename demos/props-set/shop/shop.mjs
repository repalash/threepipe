/**
 * shop: a terraced shop with two flats over (town-set.spec.md 1.1), on a 6 x 10 m plot: half party walls, a Victorian
 * shopfront between pilasters (stallriser, glazing, fascia, cornice on consoles), a recessed lobby, a side door to the
 * flats, box sashes in brick, an eaves cornice, a slate roof and half stacks on the party walls. The origin is the
 * plot's centre (checked on the ground slab); the building line is z = +5.
 *
 * Variants: general (dark green joinery, panelled stallriser, the blind in), bakery (cream joinery, a tiled stallriser,
 * a striped blind out, 2-over-2 sashes), pharmacy (dark blue joinery, arched display lights, a box sign).
 */
import {buildTerrace} from '../town/terrace.mjs'
import {finishTerrace} from '../town/terrace-checks.mjs'

export const meta = {id: 'shop', label: 'Terraced shop with two flats over', originPart: 'slab',
    colors: {'door-paint': '#1f4a35', brick: '#8a4632', stone: '#c9c0ae', 'fabric-a': '#2c6a4e'},
    variants: {
        general: {params: {}},
        bakery: {params: {stallriser: 'tile', blind: 1, stripes: true, bars: 2, slotColors: {'door-paint': '#e6dcc2', brick: '#7a3b2a', 'fabric-a': '#9b2f2a', 'fabric-b': '#efe9dc'}}},
        pharmacy: {params: {arched: true, sign: 'box', slotColors: {'door-paint': '#1d2f55'}}},
    },
    poses: [{label: 'blind out', params: {blind: 1}}]}

export function build(b) {
    const t = buildTerrace(b, b.params)
    finishTerrace(b, t, {budget: [60000, 22000, 8000]})
    return b
}
