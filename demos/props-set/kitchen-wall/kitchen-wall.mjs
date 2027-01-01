/**
 * kitchen-wall: a wall cabinet of the kitchen kit (interior-set.spec.md 1.3). A carcass 350 deep from 1446 to 2166
 * (538 over the 908 worktop), hung on a 4 x 60 mm steel rail on the wall by two hangers in its top back corners (in
 * the 16 mm space behind the HDF back), two shelves on pins, one door (two from 800) pulled from below. Variant
 * `glass`: a 60 mm frame door with a 4 mm pane in a rebate, the shelves seen through it. The run frame (z = 0 the wall).
 */
import {MM} from '../lib.mjs'
import {T, FT, OFF, GAP, EDGE, WALL_D, WALL_Y0, WALL_Y1, BACK} from '../interior/kitchen.mjs'
import {carcass, shelf, door, finishPose} from '../interior/case.mjs'
import {HOLE, CUP} from '../interior/hardware.mjs'

export const meta = {id: 'kitchen-wall', label: 'Kitchen wall cabinet', origin: 'wall', ground: false, colors: {'door-paint': '#d9dbd6'},
    poses: [{label: 'open', params: {open: 1}}], variants: {glass: {params: {glass: true}}}}

export function build(b) {
    const lod = b.lod, p = b.params
    const W = p.width ?? 0.6, glass = !!p.glass, open = p.open ?? 0
    const H = p.height ?? 0.72, y0 = H === 0.864 ? 1.302 : WALL_Y0, y1 = y0 + H
    const nDoors = p.doors ?? (W >= 0.8 ? 2 : 1), hinge = p.hinge ?? 'left'
    const inside = lod === 0 || glass // shelves and pins: behind a solid door they go at LOD 1
    const c = carcass(b, {W, D: WALL_D, ys0: y0, ys1: y1, top: 'panel', lod, holes: inside && lod === 0})
    // the hanging rail on the wall and the two hangers hooking it from the top back corners
    const yt = y1 - T // the top panel's underside
    const rail = [yt - 12 * MM - 60 * MM, yt - 12 * MM]
    b.box('rail', 'steel-dark', [-W / 2, rail[0], 0], [W / 2, rail[1], 4 * MM])
    // the sides are notched where the rail runs through behind them (a continuous rail under a run of cabinets)
    for (const [s, x0, x1] of [['l', -W / 2 - 2 * MM, c.xi0 + 2 * MM], ['r', c.xi1 - 2 * MM, W / 2 + 2 * MM]]) {
        b.box(`notch-${s}`, null, [x0, rail[0], -2 * MM], [x1, rail[1], 4 * MM]); c.cut(`side-${s}`, `notch-${s}`)
        b.touches('rail', `side-${s}`, 'in the side\'s notch')
    }
    for (const [s, x0, x1, side] of [['l', c.xi0, c.xi0 + 30 * MM, 'side-l'], ['r', c.xi1 - 30 * MM, c.xi1, 'side-r']]) {
        const h = `hanger-${s}`, k = `hanger-${s}-hook`
        b.box(h, 'steel-galv', [x0, yt - 90 * MM, 4 * MM], [x1, yt, BACK.set])
        b.box(k, 'steel-galv', [x0, rail[1], 0], [x1, yt, 4 * MM])
        b.contact(h, 'rail', 'z'); b.contact(k, 'rail'); b.contact('top', h); b.contact('top', k)
        b.contact('back', h, 'z')
        if (s === 'l') { b.contact(h, side, 'x'); b.contact(k, side, 'x') } else { b.contact(side, h, 'x'); b.contact(side, k, 'x') }
        b.contact(h, k, 'z')
    }
    // two shelves at the thirds, on the hole grid
    if (inside) {
        const near = y => c.holeK.reduce((a, k) => Math.abs(c.holeY(k) - y) < Math.abs(c.holeY(a) - y) ? k : a)
        const span = c.yt - c.yb
        shelf(b, c, 'shelf-0', near(c.yb + span / 3))
        shelf(b, c, 'shelf-1', near(c.yb + 2 * span / 3))
        if (lod === 0) b.landmark('shelf pin in the front hole row, 37 from the front', 'shelf-0-pin-l0', 'centre', 'z', WALL_D - HOLE.front, 0.2 * MM)
    }
    // the door(s): 1.5 mm in from every outer edge, the handle near the bottom of the free edge
    const zb = WALL_D + OFF, fy0 = y0 + EDGE, fy1 = y1 - EDGE
    const xs = nDoors === 1 ? [[-W / 2 + EDGE, W / 2 - EDGE, hinge === 'left' ? 'l' : 'r']] : [[-W / 2 + EDGE, -GAP / 2, 'l'], [GAP / 2, W / 2 - EDGE, 'r']]
    const fronts = []
    xs.forEach(([x0, x1, hs], i) => {
        const n = nDoors === 1 ? 'door' : `door-${i}`
        const free = hs === 'l' ? x1 - 40 * MM : x0 + 40 * MM, hy = fy0 + 40 * MM + 88 * MM
        const d = door(b, n, {x0, x1, y0: fy0, y1: fy1, zb, hinge: hs, lod, inner: hs === 'l' ? c.xi0 : c.xi1, innerPart: hs === 'l' ? 'side-l' : 'side-r',
            plateZ: WALL_D - HOLE.front, handle: lod < 2 ? {x: free, y: hy, vertical: true} : null, open: open ? 90 : 0})
        if (lod === 2) {
            b.box(`${n}-handle`, 'stainless', [free - 6 * MM, hy - 88 * MM, zb + FT], [free + 6 * MM, hy + 88 * MM, zb + FT + 35 * MM])
            b.contact(`${n}-handle`, n, 'z'); b.attach(`${n}-handle`, n)
        }
        if (glass) { // the frame: an opening through it and a rebate behind for the pane
            const fw = 60 * MM, rb = 10 * MM, rd = 6 * MM
            const o = [x0 + fw, fy0 + fw, x1 - fw, fy1 - fw]
            b.box(`${n}-open`, null, [o[0], o[1], zb - 2 * MM], [o[2], o[3], zb + FT + 2 * MM])
            b.box(`${n}-rebate`, null, [o[0] - rb, o[1] - rb, zb - 2 * MM], [o[2] + rb, o[3] + rb, zb + rd])
            b.cut(n, [`${n}-open`, `${n}-rebate`])
            b.opening(`${n}: glazed opening through the frame`, n, [o[0], o[1], zb], [o[2], o[3], zb + FT], 'z')
            const g = `${n}-glass`, gt = 4 * MM
            b.part(g, 'glass', 'glazing/pane', {width: o[2] - o[0] + 2 * rb, height: o[3] - o[1] + 2 * rb, thickness: 4},
                {position: [(o[0] + o[2]) / 2, o[1] - rb, zb + rd - gt / 2]})
            b.touches(g, n, 'the pane in the frame\'s rebate')
            b.attach(g, n)
            b.landmark(`${n}: pane 4 mm thick`, g, 'size', 'z', gt, 0.05 * MM)
        }
        b.landmark(`${n}: front ${((x1 - x0) / MM).toFixed(1)} x 717`, n, 'size', 'y', 717 * MM, 0.3 * MM)
        fronts.push(n)
    })
    if (nDoors === 2) { b.gapsOver('doors 3 mm apart (> 2.8)', fronts, 'x', 2.8 * MM); b.gapsUnder('doors 3 mm apart (< 3.2)', fronts, 'x', 3.2 * MM) }
    c.finish()
    if (lod > 0 && !glass) b.dropSlot('steel-galv', 'hinges, pins and hangers are inside the closed cabinet')
    if (lod > 0 && glass) b.dropSlot('steel-galv', 'hinges and hangers are inside; the pins are 5 mm behind glass')
    // checks (spec 3.2)
    b.envelope([W, H, WALL_D + OFF + FT + 35 * MM])
    b.landmark('bottom at 1446 (538 over the worktop)', 'bottom', 'min', 'y', y0)
    b.landmark('top at 2166', 'side-l', 'max', 'y', y1)
    b.landmark('carcass 350 deep', 'side-l', 'size', 'z', WALL_D)
    b.landmark('fronts\' face at 350 + 21', fronts[0], 'max', 'z', WALL_D + OFF + FT)
    b.landmark('rail on the wall plane (min z 0)', 'rail', 'min', 'z', 0, 0.1 * MM)
    b.tile = {step: [W, 0, 0]}
    if (open) finishPose(b)
    b.budget([glass ? 7000 : 6000, 1500, 600][lod])
    return b
}
