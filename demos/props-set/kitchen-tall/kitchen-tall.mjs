/**
 * kitchen-tall: a tall larder cabinet (interior-set.spec.md 1.4). A 2016 carcass on the 150 plinth (top 2166, the wall
 * cabinets' top), a fixed middle shelf centred on the door joint at 1446 (the wall cabinets' bottom line), two
 * adjustable shelves below and two above on pins; a lower door 150..1444.5 on three hinges and an upper door
 * 1447.5..2164.5 on two, 320 mm handles on the lower door's top and the upper door's bottom. The run frame.
 */
import {MM} from '../lib.mjs'
import {PLINTH, CD, T, FT, OFF, GAP, EDGE, FRONT_Z, PLINTH_SET, TALL_Y1, WALL_Y0} from '../interior/kitchen.mjs'
import {carcass, shelf, fixedShelf, door, finishPose} from '../interior/case.mjs'
import {HOLE} from '../interior/hardware.mjs'
import {legs, plinth} from '../interior/base.mjs'

export const meta = {id: 'kitchen-tall', label: 'Kitchen tall cabinet (larder)', origin: 'wall', colors: {'door-paint': '#d9dbd6'},
    poses: [{label: 'open', params: {open: 1}}]}

export function build(b) {
    const lod = b.lod, p = b.params
    const W = p.width ?? 0.6, hinge = p.hinge ?? 'left', hs = hinge === 'left' ? 'l' : 'r', open = p.open ?? 0
    const c = carcass(b, {W, D: CD, ys0: PLINTH, ys1: TALL_Y1, top: 'panel', lod, holes: lod === 0})
    legs(b, W, lod)
    plinth(b, W)
    // the fixed shelf centred on the joint line; two adjustable shelves in each half, on the hole grid
    if (lod === 0) {
        const fy = WALL_Y0 - T / 2
        fixedShelf(b, c, 'shelf-fixed', fy)
        c.skipHole = (side, y) => y > fy - 4 * MM && y < fy + T + 4 * MM // no empty holes behind the fixed shelf
        const near = y => c.holeK.reduce((a, k) => Math.abs(c.holeY(k) - y) < Math.abs(c.holeY(a) - y) ? k : a)
        const lo = [c.yb, fy], hi = [fy + T, c.yt]
        ;[[lo, 1 / 3, 'shelf-0'], [lo, 2 / 3, 'shelf-1'], [hi, 1 / 3, 'shelf-2'], [hi, 2 / 3, 'shelf-3']].forEach(([[a, z], f, n]) => shelf(b, c, n, near(a + (z - a) * f)))
        b.landmark('fixed shelf centred on 1446', 'shelf-fixed', 'centre', 'y', WALL_Y0, 0.5 * MM)
    } else b.dropSlot('steel-galv', 'hinges and pins are inside closed fronts')
    const zb = CD + OFF, x0 = -W / 2 + EDGE, x1 = W / 2 - EDGE
    const free = hs === 'l' ? x1 - 40 * MM : x0 + 40 * MM, HL = (320 + 48) * MM / 2
    const doors = [['door-lower', PLINTH, WALL_Y0 - GAP / 2, WALL_Y0 - GAP / 2 - 40 * MM - HL], ['door-upper', WALL_Y0 + GAP / 2, TALL_Y1 - EDGE, WALL_Y0 + GAP / 2 + 40 * MM + HL]]
    for (const [n, y0, y1, hy] of doors) {
        door(b, n, {x0, x1, y0, y1, zb, hinge: hs, lod, inner: hs === 'l' ? c.xi0 : c.xi1, innerPart: hs === 'l' ? 'side-l' : 'side-r',
            plateZ: CD - HOLE.front, handle: lod < 2 ? {x: free, y: hy, vertical: true, centres: 320 * MM} : null, open: open ? 90 : 0})
        if (lod === 2) {
            b.box(`${n}-handle`, 'stainless', [free - 6 * MM, hy - HL, zb + FT], [free + 6 * MM, hy + HL, zb + FT + 35 * MM])
            b.contact(`${n}-handle`, n, 'z'); b.attach(`${n}-handle`, n)
        }
    }
    if (lod === 0) b.landmark('lower door: 3 hinges, upper: 2', 'door-lower-hinge2-cup', 'centre', 'x', hs === 'l' ? x0 + 22.5 * MM : x1 - 22.5 * MM, 0.2 * MM)
    c.finish()
    b.envelope([W, TALL_Y1, FRONT_Z + 35 * MM])
    b.landmark('top at 2166', 'side-l', 'max', 'y', TALL_Y1)
    b.landmark('door joint centred on 1446 (the wall cabinets\' bottom)', 'door-lower', 'max', 'y', WALL_Y0 - GAP / 2)
    b.landmark('upper door from 1447.5', 'door-upper', 'min', 'y', WALL_Y0 + GAP / 2)
    b.gapsOver('door joint 3 mm (> 2.8)', ['door-lower', 'door-upper'], 'y', 2.8 * MM)
    b.gapsUnder('door joint 3 mm (< 3.2)', ['door-lower', 'door-upper'], 'y', 3.2 * MM)
    b.landmark('upper door 717 high', 'door-upper', 'size', 'y', 717 * MM, 0.3 * MM)
    b.landmark('fronts\' front face at 581', 'door-lower', 'max', 'z', FRONT_Z)
    b.landmark('plinth front face 50 behind the fronts (531)', 'plinth', 'max', 'z', FRONT_Z - PLINTH_SET)
    b.landmark('feet on the floor (min y 0)', 'leg-0', 'min', 'y', 0, 0.1 * MM)
    b.tile = {step: [W, 0, 0]}
    if (open) finishPose(b)
    b.budget([10000, 2000, 800][lod])
    return b
}
