/**
 * awning: a fixed shop awning, 2 m (kit-set.spec.md 1.12): a steel frame on the wall, striped fabric with a little sag,
 * a scalloped valance. Mounted so its lowest point clears the walk by 7 ft (IBC chapter 32). Origin: the wall panel's.
 */
import {MM, IN} from '../lib.mjs'
import {PANEL, T} from '../kit/kit.mjs'

const CLEAR = 7 * IN * 12 // 7 ft, IBC chapter 32 (DC adopts 8 ft)
// (chosen) below
const W = PANEL - 40 * MM, PROJ = 1.0, MOUNT = 2.9, DROP = 0.35, VALANCE = 0.25, FABRIC_T = 3 * MM
const BAR = 30 * MM, STRIPE = 0.24, SCALLOP = 0.08

// two levels: under 1k triangles at LOD 0 (lod.md)
export const meta = {id: 'awning', label: 'Shop awning (2 m)', colors: {}, origin: 'wall', lods: [0, 1]}

export function build(b) {
    const lod = b.lod
    const zw = T / 2, zf = zw + PROJ, yb = MOUNT - DROP
    // frame: the wall bar, two arms, the front bar (square tube)
    b.box('wall-bar', 'steel-dark', [-W / 2, MOUNT - BAR, zw], [W / 2, MOUNT, zw + BAR])
    b.box('front-bar', 'steel-dark', [-W / 2, yb - BAR, zf - BAR], [W / 2, yb, zf])
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const x0 = s > 0 ? W / 2 - BAR : -W / 2, x1 = x0 + BAR
        b.prismX(`arm-${k}`, 'steel-dark', [[zw + BAR, MOUNT - BAR], [zw + BAR, MOUNT], [zf - BAR, yb], [zf - BAR, yb - BAR]], x0, x1)
        b.touches(`arm-${k}`, 'wall-bar', 'welded to the wall bar'); b.touches(`arm-${k}`, 'front-bar', 'and to the front bar')
    }
    // fabric over the frame: stripes, each a thin sheet sagging between the bars; the valance hangs off the front bar
    const nS = Math.round(W / STRIPE), sw = W / nS, steps = 1 // the cover is straight between its bends
    // the cover lies on the frame: over the wall bar, down the arms' top line, over the front bar (stretched tight:
    // a spec change from the sag, which would dip the cloth through the arms between them)
    const line = [[zw, MOUNT], [zw + BAR, MOUNT]]
    for (let i = 1; i < steps; i++) { const t = i / steps; line.push([zw + BAR + (zf - 2 * BAR - zw) * t, MOUNT + (yb - MOUNT) * t]) }
    line.push([zf - BAR, yb], [zf, yb])
    const sheet = [...line, ...line.slice().reverse().map(([z, y]) => [z, y + FABRIC_T])]
    for (let i = 0; i < nS; i++) {
        const n = `fabric-${i}`
        b.prismX(n, i % 2 ? 'fabric-b' : 'fabric-a', sheet, -W / 2 + i * sw, -W / 2 + (i + 1) * sw)
        b.touches(n, 'wall-bar', 'over the bars'); b.touches(n, 'front-bar', 'over the bars'); b.touches(n, 'arm-*', 'over the arms')
        // the valance: a scalloped flap down the front
        const v = `valance-${i}`, half = SCALLOP / 2
        const bottom = []
        // LOD 1: one point a stripe (a zigzag at the same depth, so the clearance and the bounds stay)
        const nSc = lod === 0 ? Math.max(1, Math.round(sw / SCALLOP)) : 1, scw = sw / nSc, qn = [6, 2][lod]
        for (let j = nSc - 1; j >= 0; j--) for (let q = qn; q >= 0; q--) {
            const a = Math.PI * q / qn
            bottom.push([-W / 2 + i * sw + j * scw + scw / 2 + Math.cos(a) * scw / 2, yb - VALANCE + half * 0.5 - Math.sin(a) * half * 0.5])
        }
        const x0 = -W / 2 + i * sw, x1 = x0 + sw
        b.prismZ(v, i % 2 ? 'fabric-b' : 'fabric-a', [[x0, yb + FABRIC_T], ...bottom.reverse(), [x1, yb + FABRIC_T]].reverse(), zf, zf + FABRIC_T)
        b.touches(v, 'front-bar', 'hangs off the front bar'); b.touches(v, n, 'sewn to the cover')
    }
    b.allowOverlap('fabric-*', 'valance-*', 'box overlap only at the seam'); b.allowOverlap('fabric-*', 'fabric-*', 'neighbouring stripes meet')
    b.allowOverlap('valance-*', 'valance-*', 'neighbouring stripes meet')
    b.landmark(`the lowest point clears 7 ft (${(CLEAR * 1000).toFixed(0)} mm)`, 'valance-0', 'min', 'y', yb - VALANCE, 1 * MM)
    b.envelope([W, MOUNT + FABRIC_T - (yb - VALANCE), PROJ + FABRIC_T], 2 * MM)
    b.budget([3000, 400][lod])
    if (yb - VALANCE < CLEAR) throw new Error('the awning is below the 7 ft clearance')
    return b
}
