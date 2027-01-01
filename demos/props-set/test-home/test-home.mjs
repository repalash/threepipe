/**
 * test-home: the home interior set assembled with `b.place` at LOD 0 inside building-kit walls (interior-set.spec.md
 * section 2), to check that the pieces fit and the rooms work: an L-shaped kitchen (a blind corner, a filler, a return
 * run, two worktops butting at the corner, a cooker slot, a fridge slot beside a tall cabinet, wall cabinets), a dining
 * table with four chairs, a living corner (sofa, armchair, coffee table, TV stand, bookcase) and a bedroom (bed, two
 * nightstands, a wardrobe, a chest of drawers) through a kit door. Every door, drawer and appliance door keeps its
 * motion check against the whole room; probes check the work aisle, the walkways, the bed-making and dressing spaces
 * and a 1.8 m figure seated and lying. A check, not a catalog model (like the castle).
 *
 * Plan (metres, walls on 2 m kit panels, 0.2 thick): the back wall along x on z = 0 (inside face 0.1), the front wall on
 * z = 4.2, the side walls between them: left on x = 0.1, the partition on x = 8.0 (door), right on x = 11.9. Open plan
 * inside x 0.2..7.9, bedroom 8.1..11.8, both 4.0 deep. The origin is the dining table's centre (plan x 2.6, z 2.47).
 * Variants `fault-*` plant one fault each, to show the checks fail (review.md).
 */
import {MM} from '../lib.mjs'
import {probe, finishProbes, restsOn, turnQ} from '../castle/kit.mjs'
import * as wallPanel from '../wall-panel/wall-panel.mjs'
import * as wallDoor from '../wall-panel-door/wall-panel-door.mjs'
import * as kitDoor from '../door/door.mjs'
import * as kBase from '../kitchen-base/kitchen-base.mjs'
import * as kCorner from '../kitchen-corner/kitchen-corner.mjs'
import * as kWall from '../kitchen-wall/kitchen-wall.mjs'
import * as kTall from '../kitchen-tall/kitchen-tall.mjs'
import * as kTop from '../kitchen-worktop/kitchen-worktop.mjs'
import * as fridge from '../fridge/fridge.mjs'
import * as stove from '../stove/stove.mjs'
import * as table from '../dining-table/dining-table.mjs'
import * as chair from '../dining-chair/dining-chair.mjs'
import * as sofa from '../sofa/sofa.mjs'
import * as armchair from '../armchair/armchair.mjs'
import * as coffee from '../coffee-table/coffee-table.mjs'
import * as bookshelf from '../bookshelf/bookshelf.mjs'
import * as tvStand from '../tv-stand/tv-stand.mjs'
import * as bed from '../bed/bed.mjs'
import * as nightstand from '../nightstand/nightstand.mjs'
import * as wardrobe from '../wardrobe/wardrobe.mjs'
import * as dresser from '../dresser/dresser.mjs'
import {seatedBoxes as sofaSeats} from '../interior/sofa.mjs'
import {seatedBoxes as chairSeat} from '../dining-chair/dining-chair.mjs'
import {TOP_Y, FRONT_Z, WALL_Y0} from '../interior/kitchen.mjs'

const OX = -2.6, OZ = -2.47 // the origin: the dining table's centre (the wall panels' parts are not symmetric in z)
export const meta = {id: 'test-home', label: 'Test home (the interior set assembled)', lods: [0], originPart: 'table/top',
    poses: [{label: 'chairs pulled out 300, a figure seated on each', params: {chairs: 'out'}}],
    variants: {'fault-chair': {params: {fault: 'chair'}}, 'fault-wall': {params: {fault: 'wall'}}, 'fault-wardrobe': {params: {fault: 'wardrobe'}}, 'fault-fridge': {params: {fault: 'fridge'}}}}

export function build(b) {
    const fault = b.params.fault, out = b.params.chairs === 'out'
    const P = (mod, name, x, z, rotY = 0, params = {}, y = 0) => { b.place(mod, name, {rotY, move: [x + OX, y, z + OZ], params}); return name }
    const X = x => x + OX, Z = z => z + OZ
    const box = (q, mx, mn) => { const [a, c] = [mn, mx].map(v => turnQ(v, q)); return [a.map((v, i) => Math.min(v, c[i])), a.map((v, i) => Math.max(v, c[i]))] }
    const placedProbe = (label, q, at, [mn, mx], opts) => { const [a, c] = box(q, mx, mn); probe(b, label, a.map((v, i) => v + at[i]), c.map((v, i) => v + at[i]), opts) }
    // ---- walls: back and front run past the side walls; the side walls stand between them
    for (let k = 0; k < 6; k++) { P(wallPanel, `wall-b${k}`, 1 + 2 * k, 0, 2); P(wallPanel, `wall-f${k}`, 1 + 2 * k, 4.2, 0) }
    for (const [k, z] of [[0, 1.1], [1, 3.1]]) { P(wallPanel, `wall-l${k}`, 0.1, z, 3); P(wallPanel, `wall-r${k}`, 11.9, z, 1) }
    P(wallPanel, 'wall-p0', 8.0, 1.1, 3); P(wallDoor, 'wall-p1', 8.0, 3.1, 3); P(kitDoor, 'door', 8.0, 3.1, 3)
    // ---- the kitchen: run A along the back wall from the left wall, run B along the left wall from z 0.7
    const zw = 0.1 // the back wall's inside face
    P(kCorner, 'A0', 0.8, zw, 0, {side: 'left'})
    P(kBase, 'A1', 1.7, zw, 0, {layout: 'sink'})
    P(kBase, 'A2', 2.3, zw, 0, {layout: 'drawers'})
    P(stove, 'cooker', 2.9, zw + (stove.D + 40 * MM) / 2)
    P(kBase, 'A3', 3.5, zw, 0, {layout: 'drawers'}) // drawers: a door here would hit the cooker's or the fridge's handle at 110°
    // the fridge against A3 and 20 from the tall cabinet on its hinge side (maker's installation sheet: min. 20 there for 125°)
    P(fridge, 'fridge', 4.1 + (fault === 'fridge' ? 0.03 : 0), zw + fridge.D / 2)
    P(kTall, 'tall', 4.72, zw, 0, {hinge: 'right'}) // hinged away from the fridge
    P(kTop, 'top-a', 1.4, zw, 0, {length: 2.4, sink: 0.3})
    P(kTop, 'top-a2', 3.5, zw, 0, {length: 0.6, sink: null})
    for (const [n, x] of [['W1', 1.7], ['W2', 2.3], ['W3', 3.5]]) P(kWall, n, x, zw, 0, {}, n === 'W1' && fault === 'wall' ? -0.05 : 0)
    P(kBase, 'B1', 0.2, 1.0, 1); P(kBase, 'B2', 0.2, 1.6, 1)
    P(kTop, 'top-b', 0.2, 1.3, 1, {length: 1.2, sink: null})
    // ---- dining: the table's long axis across the room, two chairs a side tucked 100 under its edges
    P(table, 'table', 2.6, 2.47, 1) // its near end 1067 from the fridge's handles (0.801)
    const cz = [2.22, 2.72], seatF = 0.2366, tuck = 0.1, pull = out ? 0.3 : 0
    const chairs = [['chair-l0', 2.2 + tuck - seatF - pull, cz[0], 1], ['chair-l1', 2.2 + tuck - seatF - pull, cz[1], 1], ['chair-r0', 3.0 - tuck + seatF + pull, cz[0], 3], ['chair-r1', 3.0 - tuck + seatF + pull, cz[1], 3]]
    for (const [n, x, z, q] of chairs) P(chair, n, x, n === 'chair-l0' && fault === 'chair' ? z - 0.3 : z, q)
    // ---- living: the sofa against the partition, the coffee table 450 in front, the TV stand facing it (its drawers clear
    // the coffee table, its back clear of the tall cabinet's door), an armchair in the back corner, the bookcase on the front wall
    P(sofa, 'sofa', 7.45, 1.55, 3)
    P(coffee, 'coffee-table', 6.3, 1.55, 1)
    P(tvStand, 'tv-stand', 5.47, 1.55, 1)
    P(armchair, 'armchair', 6.45, zw + 0.45)
    P(bookshelf, 'bookshelf', 6.4, 4.1 - 0.14, 2)
    // ---- the bedroom
    const bedZ = zw + 2.125 / 2
    P(bed, 'bed', 9.95, bedZ)
    P(nightstand, 'nightstand-l', 8.88, zw + 0.369 / 2); P(nightstand, 'nightstand-r', 11.02, zw + 0.369 / 2)
    P(wardrobe, 'wardrobe', 11.8 - 0.579 / 2, fault === 'wardrobe' ? 2.7 : 3.0, 3)
    P(dresser, 'dresser', 9.3, 4.1 - 0.449 / 2, 2)

    // ---- fit: the kit door in its panel's rough opening; sections of turned pieces are their own runs' checks
    b.touches('wall-p1/*', 'door/*', 'the door\'s frame in the panel\'s rough opening')
    b.checks.sections = (b.checks.sections ?? []).filter(c => !/^(B1|B2|top-b|table|chair|sofa|coffee|tv-stand|armchair|bookshelf|wardrobe|dresser)\//.test(c.object))
    // ---- fit: the run's joins
    const runA = ['A0/door', 'A1/door', 'A2/drawer-0']
    b.gapsOver('run A: fronts 3 mm apart (> 2.9)', runA, 'x', 2.9 * MM); b.gapsUnder('run A: fronts 3 mm apart (< 3.1)', runA, 'x', 3.1 * MM)
    for (const n of ['A0/rail-f', 'A1/rail-f', 'A2/rail-f']) b.contact('top-a/top', n)
    b.contact('top-a2/top', 'A3/rail-f')
    b.contact('top-b/top', 'B1/rail-f'); b.contact('top-b/top', 'B2/rail-f')
    b.contact('top-b/top', 'top-a/top', 'z') // the worktops' corner butt joint
    b.landmark('worktop overhangs the fronts by 19 (front edge at 700)', 'top-a/top', 'max', 'z', Z(zw + 0.6))
    b.landmark('fronts at 681', 'A1/door', 'max', 'z', Z(zw + FRONT_Z))
    b.landmark('cooker hob flush with the worktop (908)', 'cooker/hob', 'max', 'y', TOP_Y)
    b.landmark('W1: 538 over the worktop (bottom at 1446)', 'W1/bottom', 'min', 'y', WALL_Y0)
    b.landmark('W1: back on the drywall face', 'W1/rail', 'min', 'z', Z(zw), 0.1 * MM)
    b.landmark('tall cabinet: door joint on the wall cabinets\' line', 'tall/door-lower', 'max', 'y', WALL_Y0 - 1.5 * MM)
    // ---- clearances (probes 2.0 m high that must be clear)
    const y0 = 0.001, y1 = 2.0, pr = (label, mn, mx, opts) => probe(b, label, [X(mn[0]), mn[1], Z(mn[2])], [X(mx[0]), mx[1], Z(mx[2])], opts)
    const noChairs = {names: b.checks.closed.filter(n => !n.startsWith('chair-'))}
    pr('kitchen work aisle >= 1067 (NKBA 6): counter fronts to the table', [0.817, y0, 0.801], [5.02, y1, 0.801 + 1.067])
    if (!out) { // the walkways with the chairs tucked in
        pr('walkway >= 914 from the bedroom door along the front (NKBA 7)', [3.45, y0, 2.64], [7.85, y1, 2.64 + 0.914])
        pr('walkway >= 914 down to the kitchen (NKBA 7)', [3.45, y0, 0.801], [3.45 + 0.914, y1, 3.554])
    }
    pr('edge past a seated diner, right: 914 from the table edge (NKBA 8a)', [3.0, y0, 1.87], [3.914, y1, 3.07], noChairs)
    pr('edge past a seated diner, left: 914 from the table edge (NKBA 8a)', [2.2 - 0.914, y0, 1.87], [2.2, y1, 3.07], noChairs)
    pr('bed-making space 400, left of the bed (LHDG)', [9.105 - 0.4, y0, 0.52], [9.104, y1, 0.1 + 2.125])
    pr('bed-making space 400, right of the bed (LHDG)', [10.796, y0, 0.52], [10.795 + 0.4, y1, 0.1 + 2.125])
    const wz = fault === 'wardrobe' ? 2.7 : 3.0
    pr('dressing space 700 x 1100 in front of the wardrobe (LHDG)', [11.8 - 0.6 - 0.036 - 0.7, y0, wz - 0.55], [11.8 - 0.6 - 0.036, y1, wz + 0.55])
    // ---- the 1.8 m figure: seated on each sofa seat and the armchair, lying on the bed; on the chairs when pulled out
    sofaSeats(3).forEach((seat, i) => seat.forEach(([l, mn, mx]) => placedProbe(`sofa seat ${i}: seated figure ${l}`, 3, [X(7.45), 0, Z(1.55)], [mn, mx])))
    sofaSeats(1)[0].forEach(([l, mn, mx]) => placedProbe(`armchair: seated figure ${l}`, 0, [X(6.45), 0, Z(zw + 0.45)], [mn, mx]))
    if (out) for (const [n, x, z, q] of chairs) chairSeat().forEach(([l, mn, mx]) => placedProbe(`${n} pulled out: seated figure ${l}`, q, [X(x), 0, Z(z)], [mn, mx]))
    const pillows = b.checks.closed.filter(n => n.startsWith('bed/pillow'))
    pr('a 1.8 m figure lying on the bed, its head 50 from the headboard (pillows allowed)', [9.95 - 0.265, 0.513, 0.1 + 0.06 + 0.05], [9.95 + 0.265, 0.763, 0.1 + 0.06 + 1.85],
        {names: b.checks.closed.filter(n => !pillows.includes(n))})
    finishProbes(b)
    return b
}
