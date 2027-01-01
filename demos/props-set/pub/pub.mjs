/**
 * pub: a Victorian corner pub (town-set.spec.md 1.3) on an 8 x 12 m plot: three storeys over the shop step, the corner
 * cut by a 1.5 m splay with the corner door (a pair) in a lobby and a lantern either side, a pub front round the
 * corner (polished stone pilasters, obscured glass to eye level, a side-street door pair), a hanging sign at the
 * corner, stucco surrounds (pediments on the first floor), a parapet with a blank name panel over the corner and a
 * hipped slate roof behind it (town/corner.mjs). Variant `tavern`: two storeys, render, 6-over-6 sashes, an eaves
 * cornice and a 45° clay-tile roof, the door pair on the front.
 */
import {buildCorner} from '../town/corner.mjs'
import {finishTerrace} from '../town/terrace-checks.mjs'

export const meta = {id: 'pub', label: 'Victorian corner pub', originPart: 'slab',
    colors: {'door-paint': '#3b2418', brick: '#7d3b2b', stone: '#262b2f', plaster: '#ece6d8', led: '#ffe6b0'},
    variants: {
        pub: {params: {}},
        tavern: {params: {tavern: true, render: true, pitch: 45 * Math.PI / 180, roofSlot: 'clay-tile', gauge: 0.1, frontTypes: ['window', 'door', 'window', 'window'], sideTypes: ['window', 'window', 'window'], slotColors: {'door-paint': '#2e3b2c'}}},
    }}

export function build(b) {
    const c = b.params.corner === 'left' ? -1 : 1
    const o = {kind: 'pub', W: 8.0, D: 12.0, corner: c, sideRun: 4.839, sideBays: [3.72, 2.0, 0.4], frontTypes: ['window', 'window', 'window', 'window'], sideTypes: ['window', 'door', 'window'], ...b.params}
    o.frontBays = [1.0, 2.6, 4.2, 5.75].map(v => c * (-4 + v))
    const t = buildCorner(b, o)
    finishTerrace(b, t, {budget: [90000, 34000, 12000]})
    return b
}
