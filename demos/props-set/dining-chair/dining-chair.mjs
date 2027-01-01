/**
 * dining-chair: a wooden side chair (interior-set.spec.md 1.9; LHDG plan, ANSUR II seat sizes), variant `upholstered`.
 * Seat top 450, 420 deep, 430 wide at the front and 400 at the back. Back legs continuous from the floor to the top
 * rail, straight to the seat and raked 8° above it (their rake is a section); front legs 40 square tapering to 32 on
 * their inner faces below the rails; 22 x 70 seat rails, corner blocks (LOD 0), an H stretcher, a 20 mm seat notched
 * round the back legs (or a 12 mm ply base with a crowned, piped 38 mm pad); a top rail, a lower back rail and three
 * slats; plastic glides. Origin: the floor at the centre of the footprint; front +z.
 */
import {MM} from '../lib.mjs'
import {hexa, cornerLeg, lerp} from '../interior/wood.mjs'
import {cushion, piping} from '../interior/upholstery.mjs'
import {probe, finishProbes} from '../castle/kit.mjs'

export const meta = {id: 'dining-chair', label: 'Dining chair', colors: {}, variants: {upholstered: {params: {upholstered: true}}}}

export const SEAT = {y: 0.45, d: 0.42, wf: 0.43, wb: 0.4, top: 0.88, rake: 8}

/** the seated 1.8 m figure's boxes (spec 2.5) in the chair's frame (centred footprint): [[label, min, max], ...] */
export function seatedBoxes() {
    const t = Math.tan(SEAT.rake * Math.PI / 180), zF = SEAT.d / 2, ZB = -SEAT.d / 2 + 0.01, LW = 40 * MM, yK = 0.43
    const zf = y => (ZB + LW) - t * Math.max(0, y - yK), dz = -((zf(SEAT.top) - LW) + zF) / 2, Z = z => z + dz, yS = SEAT.y
    return [['thighs (400 x 633 x 185) on the seat', [-0.2, yS + 1 * MM, Z(zf(yS) + 1 * MM)], [0.2, yS + 0.186, Z(zf(yS) + 0.634)]],
        ['torso (400 x 250 x 757) against the back', [-0.2, yS + 0.186, Z(zf(yS + 0.186) + 1 * MM)], [0.2, yS + 0.943, Z(zf(yS + 0.186) + 0.251)]],
        ['lower legs in front of the seat', [-0.2, 0.001, Z(zF + 1 * MM)], [0.2, yS - 1 * MM, Z(zF + 0.15)]]]
}

export function build(b) {
    const lod = b.lod, up = !!b.params.upholstered, nSl = b.params.slats ?? 3
    const t = Math.tan(SEAT.rake * Math.PI / 180), GL = 9 * MM // glide d 30: 9 high
    const zF = SEAT.d / 2, zB = -SEAT.d / 2
    const XF = SEAT.wf / 2 - 0.01, XB = SEAT.wb / 2 - 0.01, ZF = zF - 0.01, ZB = zB + 0.01 // legs' outer faces (10 under the seat's edge)
    const LW = 40 * MM, yR1 = up ? 0.39 : 0.43, yR0 = yR1 - 0.07, yK = 0.43 // rails' top and bottom, the rake's start
    const zf = y => (ZB + LW) - t * Math.max(0, y - yK) // the back legs' front face
    const legs = {}
    for (const sx of [-1, 1]) {
        const s = sx > 0 ? 'r' : 'l'
        const fl = cornerLeg(b, `leg-f${s}`, 'wood-finish', {X: XF, Z: ZF, sx, sz: 1, y0: GL, yb: yR0, y1: yR1, w0: LW, w1: 32 * MM})
        legs[`f${s}`] = fl
        const sec = [[ZB, GL], [ZB + LW, GL], [ZB + LW, yK], [zf(SEAT.top), SEAT.top], [zf(SEAT.top) - LW, SEAT.top], [ZB, yK]]
        b.prismX(`leg-b${s}`, 'wood-finish', sec, sx > 0 ? XB - LW : -XB, sx > 0 ? XB : -XB + LW)
        for (const [n, c] of [[`f${s}`, [sx * (XF - 16 * MM), 0, ZF - 16 * MM]], [`b${s}`, [sx * (XB - LW / 2), 0, ZB + LW / 2]]]) {
            if (lod < 2) b.part(`glide-${n}`, 'plastic-hdpe', 'furniture/foot', {type: 'glide', d: 30 * MM}, {position: c})
            else b.box(`glide-${n}`, 'plastic-hdpe', [c[0] - 13 * MM, 0, c[2] - 13 * MM], [c[0] + 13 * MM, GL, c[2] + 13 * MM])
            b.contact(`leg-${n}`, `glide-${n}`)
        }
    }
    // seat rails: front and back between the legs, the sides slanted (the seat narrows to the back), 5 in from the legs' faces
    const RT = 22 * MM, ri = 5 * MM
    b.box('rail-f', 'wood-finish', [-(XF - LW), yR0, ZF - ri - RT], [XF - LW, yR1, ZF - ri])
    b.box('rail-b', 'wood-finish', [-(XB - LW), yR0, ZB + ri], [XB - LW, yR1, ZB + ri + RT])
    b.contact('rail-f', 'leg-fl', 'x'); b.contact('leg-fr', 'rail-f', 'x'); b.contact('rail-b', 'leg-bl', 'x'); b.contact('leg-br', 'rail-b', 'x')
    const zr0 = ZB + LW, zr1 = ZF - LW // the side rails run from the back legs' front faces to the front legs' back faces
    const xo = z => lerp(XB - ri, XF - ri, (z - zr0) / (zr1 - zr0)) // the side rails' outer face
    for (const sx of [-1, 1]) {
        const s = sx > 0 ? 'r' : 'l', n = `rail-${s}`
        hexa(b, n, 'wood-finish', (bx, by, bz) => { const z = bz ? zr1 : zr0, o = xo(z), i = o - RT; return [sx > 0 ? (bx ? o : i) : (bx ? -i : -o), by ? yR1 : yR0, z] })
        b.contact(`leg-f${s}`, n, 'z'); b.contact(n, `leg-b${s}`, 'z')
    }
    // corner blocks under the seat (LOD 0): a quad glued to the end rail and the side rail, clear of the leg
    if (lod === 0) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const zr = sz > 0 ? ZF - ri - RT : ZB + ri + RT, xl = sz > 0 ? XF - LW : XB - LW, xi = z => xo(z) - RT
        const zg = zr - sz * 0.05, zq = zr - sz * 0.095
        const P = [[xl - 0.065, zr], [xl - 0.01, zr], [xi(zg), zg], [xi(zq), zq]].map(([x, z]) => [sx * x, z])
        const n = `block-${sx > 0 ? 'r' : 'l'}${sz > 0 ? 'f' : 'b'}`
        b.prismY(n, 'wood-finish', P, yR0 + 0.01, yR1)
        b.touches(n, `leg-${sz > 0 ? 'f' : 'b'}${sx > 0 ? 'r' : 'l'}`, 'in the corner, clear of the leg');
        b.touches(n, sz > 0 ? 'rail-f' : 'rail-b', 'glued to the end rail'); b.touches(n, `rail-${sx > 0 ? 'r' : 'l'}`, 'glued to the side rail')
    }
    // the H stretcher: side stretchers from the front legs' (tapered) back faces to the back legs, a cross stretcher between
    const sy = [0.12, 0.15], fw = y => legs.fr.inner(y), cF = sx => sx * (XF - fw((sy[0] + sy[1]) / 2) / 2), cB = sx => sx * (XB - LW / 2)
    for (const sx of [-1, 1]) {
        const s = sx > 0 ? 'r' : 'l', n = `stretcher-${s}`
        hexa(b, n, 'wood-finish', (bx, by, bz) => { const y = sy[by], z = bz ? ZF - fw(y) : zr0, c = lerp(cB(sx), cF(sx), (z - zr0) / (ZF - fw(y) - zr0)); return [c + (bx ? 10 : -10) * MM, y, z] })
        b.contact(n, `leg-b${s}`, 'z')
        b.touches(n, `leg-f${s}`, 'tenoned into the tapered back face')
    }
    const xsi = (sx, z) => { const zf0 = ZF - fw((sy[0] + sy[1]) / 2); return lerp(cB(sx), cF(sx), (z - zr0) / (zf0 - zr0)) - sx * 10 * MM }
    hexa(b, 'stretcher-x', 'wood-finish', (bx, by, bz) => { const z = bz ? 10 * MM : -10 * MM; return [bx ? xsi(1, z) : xsi(-1, z), by ? 0.145 : 0.125, z] })
    b.touches('stretcher-x', 'stretcher-l', 'tenoned into its inner face'); b.touches('stretcher-x', 'stretcher-r', 'tenoned into its inner face')
    // the back: a lower rail, a top rail and slats between them, all on the rake
    const rk = (y0, y1, za, zb2) => [[zf(y0) - za, y0], [zf(y1) - za, y1], [zf(y1) - zb2, y1], [zf(y0) - zb2, y0]]
    b.prismX('back-rail', 'wood-finish', rk(0.47, 0.51, 9 * MM, 31 * MM), -(XB - LW), XB - LW)
    b.prismX('top-rail', 'wood-finish', rk(0.8, 0.86, 9 * MM, 31 * MM), -(XB - LW), XB - LW)
    for (const n of ['back-rail', 'top-rail']) { b.contact(n, 'leg-bl', 'x'); b.contact('leg-br', n, 'x') }
    for (let k = 0; k < nSl; k++) {
        const xc = (k - (nSl - 1) / 2) * 0.09, n = `slat-${k}`
        b.prismX(n, 'wood-finish', rk(0.51, 0.8, 14 * MM, 26 * MM), xc - 0.025, xc + 0.025)
        b.contact(n, 'back-rail'); b.contact('top-rail', n)
    }
    // the seat
    const trap = (z0, z1, y0, y1, n, slot) => {
        const w = z => lerp(SEAT.wb, SEAT.wf, (z - zB) / SEAT.d) / 2
        b.prismY(n, slot, [[-w(z1), z1], [w(z1), z1], [w(z0), z0], [-w(z0), z0]], y0, y1)
        if (lod === 0) b.run({op: 'bevel', object: n, offset: 3 * MM, segments: 2})
    }
    if (!up) {
        trap(zB, zF, yR1, SEAT.y, 'seat', 'wood-finish')
        b.run({op: 'duplicate', object: 'leg-bl', name: 'seat-notch-l'}); b.run({op: 'duplicate', object: 'leg-br', name: 'seat-notch-r'})
        b.cut('seat', ['seat-notch-l', 'seat-notch-r'])
        for (const n of ['rail-f', 'rail-b', 'rail-l', 'rail-r']) b.contact('seat', n)
        b.touches('seat', 'leg-bl', 'notched round the back leg'); b.touches('seat', 'leg-br', 'notched round the back leg')
        b.landmark('seat top at 450', 'seat', 'max', 'y', SEAT.y, 1 * MM)
        b.landmark('seat 420 deep', 'seat', 'size', 'z', SEAT.d, 1 * MM)
        b.landmark('seat 430 wide at the front', 'seat', 'size', 'x', SEAT.wf, 1 * MM)
    } else { // a 12 mm ply base in front of the back legs, a 38 mm pad crowned 10 on it, piped round the top seam
        const z0 = ZB + LW + 2 * MM, ply = yR1 + 12 * MM
        trap(z0, zF, yR1, ply, 'seat-base', 'wood-raw')
        for (const n of ['rail-f', 'rail-l', 'rail-r']) b.contact('seat-base', n)
        // the pad inside the seat's outline by the piping's radius (3 mm), so the cord's outside is the outline
        const e = 3 * MM, pz0 = z0 + e, pz1 = zF - e, d = pz1 - pz0, wf = lerp(SEAT.wb, SEAT.wf, (pz1 - zB) / SEAT.d) - 2 * e, wb = lerp(SEAT.wb, SEAT.wf, (pz0 - zB) / SEAT.d) - 2 * e
        const cg = cushion(b, 'pad', 'fabric-a', {w: wf, t: 38 * MM, d, crown: 10 * MM, crownBottom: 0, p: 3, taper: wb, c: [0, ply + 19 * MM, (pz0 + pz1) / 2]}, {levels: lod === 0 ? 2 : lod === 1 ? 1 : 0})
        b.contact('pad', 'seat-base')
        if (lod === 0) piping(b, 'pad-piping', 'fabric-a', 'pad', cg.V, cg.seams[0])
        b.landmark('pad crown at 450', 'pad', 'max', 'y', SEAT.y, 3 * MM)
    }
    const zMin = zf(SEAT.top) - LW, dz = -(zMin + zF) / 2
    b.shift([0, 0, dz])
    for (const [label, mn, mx] of seatedBoxes()) probe(b, `seated figure: ${label}`, mn, mx)
    finishProbes(b)
    b.envelope([SEAT.wf, SEAT.top, zF - zMin])
    b.landmark('back top at 880', 'leg-bl', 'max', 'y', SEAT.top)
    b.budget(up ? [6500, 1600, 500][lod] : [3000, 1000, 400][lod])
    return b
}
