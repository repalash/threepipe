/**
 * wardrobe: a two-door wardrobe, 1000 x 2010 x 600 with its doors (interior-set.spec.md 1.14; maker frame size only).
 * An 18 mm case on a 60 mm kick set back 30, an HDF back in a groove, a fixed top shelf at 1750, an oval hanging rail
 * (30 x 15 steel tube) on two sockets 60 under it, two 19 mm full overlay doors on four cup hinges each with 320 mm
 * handles at the meeting edges. Origin: the centre of the carcass footprint (the bottom panel), front +z.
 * Params: `width` (0.5, 0.75, 1.0: one door below 0.6), `height` (2.01, 2.36), `open` (poses the doors at 90°).
 */
import {MM} from '../lib.mjs'
import {T, FT, OFF, GAP, EDGE} from '../interior/kitchen.mjs'
import {carcass, fixedShelf, door} from '../interior/case.mjs'
import {HOLE} from '../interior/hardware.mjs'
import {probe, finishProbes} from '../castle/kit.mjs'

export const meta = {id: 'wardrobe', label: 'Wardrobe (two doors)', originPart: 'bottom', colors: {'door-paint': '#e6e3dc'},
    poses: [{label: 'doors open', params: {open: 1}}]}

export function build(b) {
    const lod = b.lod, p = b.params, open = p.open ? 90 : 0
    const W = p.width ?? 1.0, H = p.height ?? 2.01, D = 0.6, Dc = D - OFF - FT, KICK = 0.06
    const c = carcass(b, {W, D: Dc, ys0: 0, ys1: H, yBottom: KICK, top: 'panel', lod})
    b.box('kick', 'melamine', [c.xi0, 0, Dc - 0.03 - T], [c.xi1, KICK, Dc - 0.03])
    b.contact('kick', 'side-l', 'x'); b.contact('side-r', 'kick', 'x'); b.contact('bottom', 'kick')
    const sy = 1.75
    fixedShelf(b, c, 'shelf', sy)
    // the rail on two sockets, 60 under the shelf, centred in the depth
    const ry = sy - 0.06, rz = (c.zb + Dc) / 2, sw = 12 * MM
    for (const [s, x0, x1] of [['l', c.xi0, c.xi0 + sw], ['r', c.xi1 - sw, c.xi1]]) {
        const n = `rail-socket-${s}`
        b.box(n, 'steel-galv', [x0, ry - 20 * MM, rz - 20 * MM], [x1, ry + 20 * MM, rz + 20 * MM])
        if (s === 'l') b.contact(n, 'side-l', 'x'); else b.contact('side-r', n, 'x')
    }
    const oval = [...Array(lod === 2 ? 8 : 16).keys()].map(i => { const a = i / (lod === 2 ? 8 : 16) * 2 * Math.PI; return [rz + 7.5 * MM * Math.cos(a), ry + 15 * MM * Math.sin(a)] })
    b.prismX('rail', 'steel-galv', oval, c.xi0 + sw, c.xi1 - sw)
    b.smooth.set('rail', 40)
    b.contact('rail', 'rail-socket-l', 'x'); b.contact('rail-socket-r', 'rail', 'x')
    // the doors
    const zb = Dc + OFF, y0 = KICK, y1 = H - EDGE, HL = (320 + 48) * MM / 2, hy = 1.05
    const nD = W < 0.6 ? 1 : 2
    const xs = nD === 1 ? [[-W / 2 + EDGE, W / 2 - EDGE, 'l']] : [[-W / 2 + EDGE, -GAP / 2, 'l'], [GAP / 2, W / 2 - EDGE, 'r']]
    const fronts = []
    xs.forEach(([x0, x1, hs], i) => {
        const n = nD === 1 ? 'door' : `door-${hs}`, hx = hs === 'l' ? x1 - 40 * MM : x0 + 40 * MM
        door(b, n, {x0, x1, y0, y1, zb, hinge: hs, lod, inner: hs === 'l' ? c.xi0 : c.xi1, innerPart: hs === 'l' ? 'side-l' : 'side-r',
            plateZ: Dc - HOLE.front, handle: lod < 2 ? {x: hx, y: hy, vertical: true, centres: 320 * MM} : null, open})
        if (lod === 2) { b.box(`${n}-handle`, 'stainless', [hx - 6 * MM, hy - HL, zb + FT], [hx + 6 * MM, hy + HL, zb + FT + 35 * MM]); b.contact(`${n}-handle`, n, 'z'); b.attach(`${n}-handle`, n) }
        fronts.push(n)
    })
    if (nD === 2 && !open) { b.gapsOver('doors 3 mm apart (> 2.8)', fronts, 'x', 2.8 * MM); b.gapsUnder('doors 3 mm apart (< 3.2)', fronts, 'x', 3.2 * MM) }
    c.finish()
    b.shift([0, 0, -Dc / 2])
    // a coat hangs under the rail: a 900 x 1000 x 500 probe clear (doors shut)
    const zr = rz - Dc / 2
    probe(b, 'hanging space under the rail: 900 x 1000 x 500 clear', [-0.45, ry - 15 * MM - 1.0 - 1 * MM, zr - 0.25], [0.45, ry - 15 * MM - 1 * MM, zr + 0.25])
    finishProbes(b)
    if (!open) {
        b.envelope([W, H, D + 35 * MM])
        b.landmark('doors\' face 600 from the back', fronts[0], 'max', 'z', D - Dc / 2)
    }
    b.landmark('2010 high', 'side-l', 'max', 'y', H)
    b.landmark('1000 wide', 'side-l', 'min', 'x', -W / 2)
    b.landmark('top shelf at 1750', 'shelf', 'min', 'y', sy)
    b.budget([4000, 1000, 500][lod])
    return b
}
