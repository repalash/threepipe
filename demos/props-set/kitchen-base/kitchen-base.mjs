/**
 * kitchen-base: a base cabinet of the kitchen kit (interior-set.spec.md 1.1). A 720 carcass 560 deep on four levelling
 * legs behind a 13 mm plinth set 50 back from the fronts, two top rails under the worktop, an HDF back in a groove, a
 * shelf on four pins, a full overlay door (two from 800 wide) on cup hinges; variants `drawers` (three drawers on
 * full-extension slides) and `sink` (no shelf, narrower rails, the back cut away for the trap). The run frame: x
 * centred, z = 0 the wall, y = 0 the floor; `top: true` adds its own 600 deep worktop for a standalone counter.
 */
import {MM} from '../lib.mjs'
import {PLINTH, CH, CD, T, FT, OFF, GAP, EDGE, TOP_T, TOP_D, CARCASS_TOP, FRONT_Z, PLINTH_SET, PLINTH_T, RAIL, DOOR_H, DRAWERS_H} from '../interior/kitchen.mjs'
import {carcass, shelf, door, drawer, finishMoves, finishPose} from '../interior/case.mjs'
import {kitchenLeg, HOLE} from '../interior/hardware.mjs'
import {legs, plinth} from '../interior/base.mjs'

export const meta = {id: 'kitchen-base', label: 'Kitchen base cabinet', origin: 'wall', colors: {'door-paint': '#d9dbd6'},
    // posed open: doors at 90°, drawers at full extension (run.mjs no longer checks centring in a pose)
    poses: [{label: 'open', params: {open: 1}}],
    variants: {drawers: {params: {layout: 'drawers'}}, sink: {params: {layout: 'sink'}}, shaker: {params: {front: 'shaker'}}}}

export function build(b) {
    const lod = b.lod, p = b.params
    const W = p.width ?? 0.6, layout = p.layout ?? 'door', open = p.open ?? 0
    const nDoors = p.doors ?? (W >= 0.8 ? 2 : 1), hinge = p.hinge ?? 'left'
    const c = carcass(b, {W, D: CD, ys0: PLINTH, ys1: CARCASS_TOP, top: 'rails', lod,
        rails: layout === 'sink' ? [50 * MM, 90 * MM] : [RAIL, RAIL], holes: layout === 'door'})
    legs(b, W, lod)
    plinth(b, W)
    const zb = CD + OFF, y0 = PLINTH, y1 = CARCASS_TOP - GAP
    const fronts = []
    if (layout === 'drawers') {
        let top = y1
        DRAWERS_H.forEach((h, i) => {
            const fy0 = top - h, n = `drawer-${i}`
            const boxH = i === 0 ? 102 * MM : 203 * MM, boxY0 = Math.max(fy0 + 14 * MM, c.yb + 10 * MM)
            drawer(b, n, {x0: -W / 2 + EDGE, x1: W / 2 - EDGE, y0: fy0, y1: top, zb, xiL: c.xi0, xiR: c.xi1, lod, boxH, boxY0,
                sideL: 'side-l', sideR: 'side-r', handle: lod < 2 ? {x: 0, y: top - DRAWERS_H[0] / 2} : null, out: open ? 0.5 : 0})
            if (lod === 2) handleBox(b, `${n}-handle`, 0, top - DRAWERS_H[0] / 2, false, n)
            b.landmark(`${n}: front ${(h / MM).toFixed(0)} high`, n, 'size', 'y', h, 0.3 * MM)
            fronts.push(n)
            top = fy0 - GAP
        })
        b.gapsOver('drawer fronts 3 mm apart (> 2.8)', fronts, 'y', 2.8 * MM)
        b.gapsUnder('drawer fronts 3 mm apart (< 3.2)', fronts, 'y', 3.2 * MM)
    } else {
        const xs = nDoors === 1 ? [[-W / 2 + EDGE, W / 2 - EDGE, hinge === 'left' ? 'l' : 'r']]
            : [[-W / 2 + EDGE, -GAP / 2, 'l'], [GAP / 2, W / 2 - EDGE, 'r']]
        xs.forEach(([x0, x1, hs], i) => {
            const n = nDoors === 1 ? 'door' : `door-${i}`
            const free = hs === 'l' ? x1 - 40 * MM : x0 + 40 * MM, hy = y1 - 40 * MM - 88 * MM
            door(b, n, {x0, x1, y0, y1, zb, hinge: hs, lod, inner: hs === 'l' ? c.xi0 : c.xi1, innerPart: hs === 'l' ? 'side-l' : 'side-r',
                plateZ: CD - HOLE.front, handle: lod < 2 ? {x: free, y: hy, vertical: true} : null, open: open ? 90 : 0, shaker: p.front === 'shaker'})
            if (lod === 2) handleBox(b, `${n}-handle`, free, hy, true, n)
            b.landmark(`${n}: front ${((x1 - x0) / MM).toFixed(1)} wide`, n, 'size', 'x', x1 - x0, 0.3 * MM)
            b.landmark(`${n}: front 717 high`, n, 'size', 'y', DOOR_H, 0.3 * MM)
            if (lod === 0 && i === 0) {
                b.landmark(`${n}: hinge cup centre 22.5 from the door edge`, `${n}-hinge0-cup`, 'centre', 'x', hs === 'l' ? x0 + 22.5 * MM : x1 - 22.5 * MM, 0.2 * MM)
                b.sectionWidth(`${n}: hinge bore Ø35 in the door`, n, y0 + 0.1, 'x', 35 * MM, 0.2 * MM)
            }
            fronts.push(n)
        })
        if (nDoors === 2) { b.gapsOver('doors 3 mm apart (> 2.8)', fronts, 'x', 2.8 * MM); b.gapsUnder('doors 3 mm apart (< 3.2)', fronts, 'x', 3.2 * MM) }
        if (layout === 'door') {
            const mid = c.holeK.reduce((a, k) => Math.abs(c.holeY(k) - (c.yb + c.yt) / 2) < Math.abs(c.holeY(a) - (c.yb + c.yt) / 2) ? k : a)
            if (lod === 0) {
                shelf(b, c, 'shelf', mid)
                b.landmark('shelf pin in the front hole row, 37 from the front', 'shelf-pin-l0', 'centre', 'z', CD - 37 * MM, 0.2 * MM)
                b.landmark('back pin row on the 32 mm grid', 'shelf-pin-l1', 'centre', 'z', CD - 37 * MM - 15 * 32 * MM, 0.2 * MM)
            }
        }
    }
    if (layout === 'sink') { // the back cut away for the trap and the supply pipes (chosen 350 high)
        const cx0 = -W / 2 + 0.1, cx1 = W / 2 - 0.1, cy0 = c.yb + 0.1, cy1 = cy0 + 0.35
        b.box('back-cut', null, [cx0, cy0, -0.01], [cx1, cy1, 0.04])
        c.cut('back', 'back-cut')
        b.opening('back cut away for the trap', 'back', [cx0, cy0, 0.016], [cx1, cy1, 0.019], 'z')
    }
    c.finish()
    if (lod > 0) {
        b.dropSlot('steel-galv', 'hinges, slides and pins are inside closed fronts')
        if (layout === 'drawers') b.dropSlot('wood-raw', 'the drawer boxes are inside closed fronts')
    }
    if (p.top) { // a standalone counter's own worktop (question 3)
        b.box('worktop', 'worktop', [-W / 2, CARCASS_TOP, 0], [W / 2, CARCASS_TOP + TOP_T, TOP_D], {round: 2 * MM})
        for (const r of ['rail-f', 'rail-b', 'side-l', 'side-r']) b.contact('worktop', r)
    }
    // checks (spec 3.2)
    b.envelope([W, p.top ? CARCASS_TOP + TOP_T : CARCASS_TOP, (p.top ? Math.max(TOP_D, FRONT_Z + 35 * MM) : FRONT_Z + 35 * MM)])
    b.landmark('carcass top (rail-f) at 870', 'rail-f', 'max', 'y', CARCASS_TOP)
    b.landmark('carcass depth 560', 'side-l', 'size', 'z', CD)
    b.landmark('fronts stand 2 mm proud (front min z 562)', fronts[0], 'min', 'z', CD + OFF)
    b.landmark('fronts\' front face at 581', fronts[0], 'max', 'z', FRONT_Z)
    b.landmark('plinth front face 50 behind the fronts (531)', 'plinth', 'max', 'z', FRONT_Z - PLINTH_SET)
    b.landmark('feet on the floor (min y 0)', 'leg-0', 'min', 'y', 0, 0.1 * MM)
    finishMoves(b)
    b.tile = {step: [W, 0, 0]}
    if (open) finishPose(b)
    b.budget([layout === 'door' ? 6000 : 5000, 2000, 800][lod])
    return b
}

/** LOD 2: a handle as one box (bar and standoffs), 35 mm off the front */
export function handleBox(b, name, x, y, vertical, front) {
    const L = 0.176, d = 12 * MM, z0 = FRONT_Z, z1 = FRONT_Z + 35 * MM
    const [hx, hy] = vertical ? [d / 2, L / 2] : [L / 2, d / 2]
    b.box(name, 'stainless', [x - hx, y - hy, z0], [x + hx, y + hy, z1])
    b.contact(name, front, 'z')
    b.attach(name, front)
}
