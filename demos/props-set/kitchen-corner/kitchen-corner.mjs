/**
 * kitchen-corner: a blind corner base cabinet (interior-set.spec.md 1.2, 0.3.1). A 1200 carcass (two modules) whose
 * blind end goes into the corner behind the return run: a fixed blind panel closes the blind part, a 50 mm filler on
 * its own batten stands on run A's front plane at 581..631 from the blind end (so the return run's door and handle
 * clear this door), then one 566 door hinged at the open end. One shelf behind the blind panel's line. The plinth runs
 * along the open part and returns to the return run's plinth line. The run frame; `side` says which end is blind.
 */
import {MM, Builder} from '../lib.mjs'
import {PLINTH, CD, T, FT, OFF, GAP, EDGE, CARCASS_TOP, FRONT_Z, PLINTH_SET, PLINTH_T, RAIL} from '../interior/kitchen.mjs'
import {carcass, shelf, door, touchesNeighbour, finishNeighbours, finishPose} from '../interior/case.mjs'
import {HOLE, kitchenLeg} from '../interior/hardware.mjs'
import {legXZ} from '../interior/base.mjs'
import * as base from '../kitchen-base/kitchen-base.mjs'

export const meta = {id: 'kitchen-corner', label: 'Kitchen blind corner base cabinet', origin: 'wall', colors: {'door-paint': '#d9dbd6'},
    poses: [{label: 'open', params: {open: 1}}]}

export function build(b) {
    const lod = b.lod, p = b.params
    const W = 1.2, side = p.side ?? 'left', sg = side === 'left' ? 1 : -1, open = p.open ?? 0
    const filler = p.filler ?? 50 * MM, depthB = FRONT_Z // the return run's depth with its fronts
    const X = a => sg * (a - W / 2) // from the blind end along the run to the local x
    const xr = (a, c) => [Math.min(X(a), X(c)), Math.max(X(a), X(c))]
    const box = (n, slot, [a, c], y, z, o) => { const [x0, x1] = xr(a, c); return b.box(n, slot, [x0, y[0], z[0]], [x1, y[1], z[1]], o) }
    const c = carcass(b, {W, D: CD, ys0: PLINTH, ys1: CARCASS_TOP, top: 'rails', lod, holes: true})
    // six legs: the four corners and two under the middle
    const legs = [...legXZ(W), [0, 0.05], [0, legXZ(W)[2][1]]]
    legs.forEach(([x, z], i) => {
        const n = `leg-${i}`
        if (lod < 2) kitchenLeg(b, n, [x, z], PLINTH, lod)
        else b.box(n, 'plastic-hdpe', [x - 12.5 * MM, 0, z - 12.5 * MM], [x + 12.5 * MM, PLINTH, z + 12.5 * MM])
        b.contact('bottom', n)
    })
    // the plinth along the open part from the return run's plinth line, and its return to that run
    const pz1 = FRONT_Z - PLINTH_SET, pa = depthB - PLINTH_SET - PLINTH_T
    box('plinth', 'plastic-hdpe', [pa, W], [0, PLINTH - 2 * MM], [pz1 - PLINTH_T, pz1])
    box('plinth-return', 'plastic-hdpe', [pa, pa + PLINTH_T], [0, PLINTH - 2 * MM], [pz1, 0.6])
    b.contact('plinth-return', 'plinth', 'z')
    for (const i of [sg > 0 ? 3 : 2, 5]) if (lod < 2) b.contact('plinth', `leg-${i}`, 'z')
    // the blind panel closing the blind part, the filler on its batten
    const blind = depthB + filler, zbp = [CD - 33 * MM, CD - 15 * MM]
    box('blind-panel', 'melamine', [T, blind], [c.yb, c.yt], zbp, {round: lod === 0 ? 1 * MM : 0})
    b.contact('blind-panel', 'bottom'); b.contact('rail-f', 'blind-panel')
    if (sg > 0) b.contact('blind-panel', 'side-l', 'x'); else b.contact('side-r', 'blind-panel', 'x')
    const fx = [depthB, depthB + filler], y0 = PLINTH, y1 = CARCASS_TOP - GAP
    box('batten', 'wood-raw', [fx[0] + 10 * MM, fx[1] - 10 * MM], [c.yb + 0.05, c.yt - 0.05], [zbp[1], CD + OFF])
    box('filler', 'door-paint', fx, [y0, y1], [CD + OFF, FRONT_Z], {round: lod === 0 ? 1.5 * MM : 0})
    b.contact('batten', 'blind-panel', 'z'); b.contact('filler', 'batten', 'z')
    // the door: 1.5 mm from the filler and from the open end, hinged at the open end
    const [dx0, dx1] = xr(blind + EDGE, W - EDGE), hs = sg > 0 ? 'r' : 'l'
    const free = hs === 'r' ? dx0 + 40 * MM : dx1 - 40 * MM, hy = y1 - 40 * MM - 88 * MM
    door(b, 'door', {x0: dx0, x1: dx1, y0, y1, zb: CD + OFF, hinge: hs, lod, inner: hs === 'l' ? c.xi0 : c.xi1, innerPart: hs === 'l' ? 'side-l' : 'side-r',
        plateZ: CD - HOLE.front, handle: lod < 2 ? {x: free, y: hy, vertical: true} : null, open: open ? 90 : 0})
    if (lod === 2) { b.box('door-handle', 'stainless', [free - 6 * MM, hy - 88 * MM, FRONT_Z], [free + 6 * MM, hy + 88 * MM, FRONT_Z + 35 * MM]); b.contact('door-handle', 'door', 'z'); b.attach('door-handle', 'door') }
    if (lod === 0) {
        const mid = c.holeK.reduce((a, k) => Math.abs(c.holeY(k) - (c.yb + c.yt) / 2) < Math.abs(c.holeY(a) - (c.yb + c.yt) / 2) ? k : a)
        shelf(b, c, 'shelf', mid, {z1: zbp[0] - 1 * MM})
    } else b.dropSlot('steel-galv', 'hinges and pins are inside the closed cabinet')
    c.finish()
    // checks (spec 3.2)
    b.envelope([W, CARCASS_TOP, FRONT_Z + 35 * MM])
    const fl = xr(...fx)
    b.landmark('filler from 581 off the blind end', 'filler', sg > 0 ? 'min' : 'max', 'x', sg > 0 ? fl[0] : fl[1])
    b.landmark('filler to 631 off the blind end', 'filler', sg > 0 ? 'max' : 'min', 'x', sg > 0 ? fl[1] : fl[0])
    b.landmark('door 566 wide', 'door', 'size', 'x', 566 * MM, 0.5 * MM)
    b.landmark('carcass top (rail-f) at 870', 'rail-f', 'max', 'y', CARCASS_TOP)
    b.landmark('fronts\' front face at 581', 'door', 'max', 'z', FRONT_Z)
    b.landmark('feet on the floor (min y 0)', 'leg-0', 'min', 'y', 0, 0.1 * MM)
    b.gapsOver('filler and door 1.5 mm apart (> 1.3)', ['filler', 'door'], 'x', 1.3 * MM)
    b.gapsUnder('filler and door 1.5 mm apart (< 1.7)', ['filler', 'door'], 'x', 1.7 * MM)
    // a 600 base on the open side only touches it (the run continues there)
    touchesNeighbour(b, Builder, 'tiles with a 600 base on its open end (only touches)', base, [sg * (W / 2 + 0.3), 0, 0])
    finishNeighbours(b)
    if (open) finishPose(b)
    b.budget([7000, 2000, 800][lod])
    return b
}
