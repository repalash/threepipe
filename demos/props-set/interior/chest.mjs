/**
 * Chests (interior-set.spec.md 1.15): the dresser (three drawers on a kick), the nightstand (a drawer over an open
 * shelf, knobs) and the TV stand (an open compartment over two drawers, on legs). One case (0.4): 18 mm sides, a
 * bottom, a back in a groove, a 22 mm top laid on the sides overhanging the sides and the fronts by 10; overlay drawer
 * fronts 2 mm proud with 3 mm gaps on full-extension slides. Built back at z = 0, then centred on the carcass (the
 * origin part is the bottom panel, so an open pose keeps its origin); front +z. `open: 1` poses the drawers out.
 */
import {MM} from '../lib.mjs'
import {T, FT, OFF, GAP, EDGE} from './kitchen.mjs'
import {carcass, fixedShelf, drawer, finishMoves} from './case.mjs'

export const KINDS = {
    dresser: {W: 0.8, H: 0.78, D: 0.48, kick: 0.06, rows: 3, len: 0.4, handle: 'bar'},
    nightstand: {W: 0.4, H: 0.55, D: 0.4, kick: 0.06, drawerH: 0.15, len: 0.3, handle: 'knob'},
    'tv-stand': {W: 1.5, H: 0.5, D: 0.4, legs: 0.1, open: 0.2, cols: 2, len: 0.3, handle: 'bar'},
}

export function buildChest(b, kind) {
    const k = KINDS[kind], lod = b.lod, p = b.params, out = p.open ? 1 : 0
    const TOP = 22 * MM, OV = 10 * MM, slot = 'wood-finish'
    const Wc = k.W - 2 * OV, Dc = k.D - OV - OFF - FT, yTop = k.H - TOP
    const base = k.legs ?? 0, yBottom = k.kick ?? base
    const c = carcass(b, {W: Wc, D: Dc, ys0: base, ys1: yTop, yBottom, top: 'none', lod, slot, backSlot: slot})
    b.box('top', slot, [-k.W / 2, yTop, 0], [k.W / 2, k.H, Dc + OFF + FT + OV], {round: lod === 0 ? 3 * MM : 0})
    b.contact('top', 'side-l'); b.contact('top', 'side-r'); b.contact('top', 'back')
    if (k.kick) {
        b.box('kick', slot, [c.xi0, 0, Dc - 0.03 - T], [c.xi1, k.kick, Dc - 0.03])
        b.contact('kick', 'side-l', 'x'); b.contact('side-r', 'kick', 'x'); b.contact('bottom', 'kick')
    }
    if (k.legs) {
        for (const [i, [lx, lz]] of [[-Wc / 2 + 0.05, 0.05], [Wc / 2 - 0.05, 0.05], [-Wc / 2 + 0.05, Dc - 0.05], [Wc / 2 - 0.05, Dc - 0.05]].entries()) {
            const n = `leg-${i}`
            if (lod < 2) b.part(n, slot, 'furniture/leg', {shape: 'round-taper', length: k.legs, top: 50 * MM, bottom: 35 * MM}, {position: [lx, 0, lz]})
            else b.cyl(n, slot, [lx, 0, lz], 25 * MM, k.legs, {radiusTop: 25 * MM, radiusBottom: 17.5 * MM, segments: 6})
            b.contact('bottom', n)
        }
    }
    const zb = Dc + OFF, x0 = -Wc / 2 + EDGE, x1 = Wc / 2 - EDGE, fy1 = yTop - GAP, fronts = []
    const make = (n, fx0, fx1, fy0, fy1b, xiL, xiR, sideL, sideR) => {
        const h = fy1b - fy0, boxH = Math.min(0.152, h - 0.05), boxY0 = Math.max(fy0 + 14 * MM, c.yb + 10 * MM)
        const hd = k.handle === 'knob' ? {x: (fx0 + fx1) / 2, y: (fy0 + fy1b) / 2, knob: true, d: 30 * MM} : {x: (fx0 + fx1) / 2, y: (fy0 + fy1b) / 2}
        drawer(b, n, {x0: fx0, x1: fx1, y0: fy0, y1: fy1b, zb, xiL, xiR, lod, boxH, boxY0, len: k.len, sideL, sideR, slot, handle: lod < 2 ? hd : null, out: out ? k.len : 0})
        if (lod === 2) {
            const [hx, hy] = k.handle === 'knob' ? [12 * MM, 12 * MM] : [88 * MM, 6 * MM]
            b.box(`${n}-handle`, k.handle === 'knob' ? 'brass' : 'stainless', [hd.x - hx, hd.y - hy, zb + FT], [hd.x + hx, hd.y + hy, zb + FT + (k.handle === 'knob' ? 27 * MM : 35 * MM)])
            b.contact(`${n}-handle`, n, 'z'); b.attach(`${n}-handle`, n)
        }
        fronts.push(n)
    }
    if (kind === 'dresser') {
        const h = (fy1 - yBottom - (k.rows - 1) * GAP) / k.rows
        for (let i = 0; i < k.rows; i++) { const t = fy1 - i * (h + GAP); make(`drawer-${i}`, x0, x1, t - h, t, c.xi0, c.xi1, 'side-l', 'side-r') }
        b.gapsOver('drawer fronts 3 mm apart (> 2.8)', fronts, 'y', 2.8 * MM); b.gapsUnder('drawer fronts 3 mm apart (< 3.2)', fronts, 'y', 3.2 * MM)
    } else if (kind === 'nightstand') {
        const fy0 = fy1 - k.drawerH
        fixedShelf(b, c, 'shelf', fy0 - T, {slot})
        make('drawer-0', x0, x1, fy0, fy1, c.xi0, c.xi1, 'side-l', 'side-r')
        b.landmark('drawer front 150 high', 'drawer-0', 'size', 'y', k.drawerH, 0.3 * MM)
    } else { // tv-stand: the open compartment under the top, a fixed shelf, two drawers either side of a divider
        const sy = yTop - k.open - T
        fixedShelf(b, c, 'shelf', sy, {slot})
        b.box('divider', slot, [-T / 2, c.yb, c.zb], [T / 2, sy, Dc], {round: lod === 0 ? 1 * MM : 0})
        b.contact('divider', 'bottom'); b.contact('shelf', 'divider')
        const fy = sy - GAP
        make('drawer-0', x0, -GAP / 2, yBottom, fy, c.xi0, -T / 2, 'side-l', 'divider')
        make('drawer-1', GAP / 2, x1, yBottom, fy, T / 2, c.xi1, 'divider', 'side-r')
        b.gapsOver('drawer fronts 3 mm apart (> 2.8)', fronts, 'x', 2.8 * MM); b.gapsUnder('drawer fronts 3 mm apart (< 3.2)', fronts, 'x', 3.2 * MM)
        b.landmark('open compartment 200 high', 'top', 'min', 'y', sy + T + k.open, 0.5 * MM)
    }
    c.finish()
    if (lod > 0) { b.dropSlot('steel-galv', 'the slides are inside the closed drawers'); b.dropSlot('wood-raw', 'the drawer boxes are inside the closed drawers') }
    finishMoves(b)
    // centre the carcass on the origin (the bottom panel is the origin part)
    b.shift([0, 0, -Dc / 2])
    const proj = k.handle === 'knob' ? 27 * MM : 35 * MM
    if (!out) b.envelope([k.W, k.H, Math.max(Dc + OFF + FT + proj, k.D)])
    b.landmark(`top ${(k.W / MM).toFixed(0)} wide`, 'top', 'size', 'x', k.W)
    b.landmark(`top ${(k.D / MM).toFixed(0)} deep`, 'top', 'size', 'z', k.D)
    b.landmark(`${(k.H / MM).toFixed(0)} high`, 'top', 'max', 'y', k.H)
    if (!out) b.landmark('fronts 10 behind the top\'s front edge', fronts[0], 'max', 'z', Dc / 2 + OFF + FT)
    return {c, fronts}
}
