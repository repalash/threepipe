/**
 * dumpster: 4 yard front-load container, props-set.spec.md section 1.10. Generic: no hauler's marks.
 * Width along x; the front (+z) is low with a sloped lower face, the back high; two plastic lids hinged at the back;
 * fork pockets on the sides (front-load trucks lift by them).
 */
import {MM} from '../lib.mjs'

// ---- truth (spec 1.10): Recology CleanScapes container sheet ----
const W = 1981 * MM, D = 1295 * MM, H_FRONT = 1168 * MM, H_REAR = 1422 * MM
// (chosen) below
const SKID_H = 100 * MM, SKID_W = 100 * MM
const T = 3 * MM // sheet
const SLOPE_BACK = 250 * MM, SLOPE_TOP = 550 * MM // the lower front face slopes back by 250 from 550 down
const LID_T = 30 * MM, RIM = [40 * MM, 30 * MM] // rim channel: width, height
const POCKET = [230 * MM, 110 * MM, 80 * MM] // fork pocket: length (z), height, reach (x)
const POCKET_Y = 620 * MM

// two levels: under 1k triangles at LOD 0 a third level gains nothing (lod.md)
export const meta = {id: 'dumpster', label: 'Dumpster (4 yd front-load)', colors: {'steel-paint': '#2d5a3c', 'plastic-hdpe': '#222426'}, lods: [0, 1]}

/** the side profile [z, y] of the body, front at +z; top runs from the front at yF to the back at yR */
const profile = (yF, yR, inset = 0) => [
    [-D / 2 + inset, SKID_H + inset], [D / 2 - SLOPE_BACK - inset * 0.6, SKID_H + inset], [D / 2 - inset, SLOPE_TOP],
    [D / 2 - inset, yF], [-D / 2 + inset, yR],
]

export function build(b) {
    const lod = b.lod
    // the lid reaches 20 behind the body to its hinge: the published rear height is the lid's back edge
    const topF = H_FRONT - LID_T
    const slope = (H_REAR - LID_T - topF) / (D + 20 * MM) // rise per metre towards the back
    const topR = topF + D * slope
    const topAt = z => topF + (D / 2 - z) * slope

    // body: the side profile extruded across, hollowed from above
    b.prismX('body', 'steel-paint', profile(topF, topR), -W / 2, W / 2)
    if (lod === 0) b.run({op: 'bevel', object: 'body', offset: 6 * MM, segments: 2}) // rolled sheet edges
    b.prismX('body-in', null, profile(topF + 500 * MM, topR + 500 * MM, T), -W / 2 + T, W / 2 - T)
    b.cut('body', ['body-in'])

    // rim channel round the opening, its top on the slope plane y = topAt(z), so the lids lie flat on it
    const band = (z0, z1, dy0, dy1) => [[z0, topAt(z0) + dy0], [z1, topAt(z1) + dy0], [z1, topAt(z1) + dy1], [z0, topAt(z0) + dy1]]
    b.prismX('rim-front', 'steel-paint', band(D / 2 - RIM[0], D / 2 + 5 * MM, -RIM[1], 0), -W / 2, W / 2)
    b.prismX('rim-back', 'steel-paint', band(-D / 2 - 5 * MM, -D / 2 + RIM[0], -RIM[1], 0), -W / 2, W / 2)
    if (lod < 2) for (const s of [-1, 1]) { // (LOD 2: the 40 mm side bars are about 1 px at 28 m)
        const n = `rim-${s > 0 ? 'r' : 'l'}`
        const x0 = s > 0 ? W / 2 - RIM[0] : -W / 2 - 5 * MM, x1 = s > 0 ? W / 2 + 5 * MM : -W / 2 + RIM[0]
        b.prismX(n, 'steel-paint', band(-D / 2 + RIM[0], D / 2 - RIM[0], -RIM[1], 0), x0, x1)
        b.allowOverlap(n, 'body', 'welded on the top edge'); b.allowOverlap(n, 'rim-*', 'mitred corners'); b.touches(n, 'rib-*', 'box overlap only: the rib stops under the rim')
    }
    for (const r of ['rim-front', 'rim-back']) { b.allowOverlap(r, 'body', 'welded on the top edge'); b.allowOverlap(r, 'rim-*', 'mitred corners') }

    // lids: two moulded panels lying on the rim plane, a lip over the front, three ribs, hinged at the back
    const hinge = [0, H_REAR - 15 * MM, -D / 2 - 20 * MM]
    // LOD 0 has knuckles behind the lid; LOD 1 runs the lid back over them, so the outline keeps its depth
    const zF = D / 2 + 35 * MM, zB = lod === 0 ? -D / 2 - 20 * MM : hinge[2] - 15 * MM
    for (const s of [-1, 1]) {
        const n = `lid-${s > 0 ? 'r' : 'l'}`
        const x0 = s > 0 ? 5 * MM : -W / 2, x1 = s > 0 ? W / 2 : -5 * MM
        b.prismX(n, 'plastic-hdpe', [[zB, topAt(zB)], [zF, topAt(zF)], [zF, topAt(zF) + LID_T - 10 * MM], [zF - 10 * MM, topAt(zF - 10 * MM) + LID_T], [zB, Math.min(topAt(zB) + LID_T, H_REAR)]], x0, x1)
        const extra = []
        if (lod < 2) {
            // the lip hangs in front of the front rim
            b.prismX(`${n}-lip`, null, [[D / 2 + 10 * MM, topAt(D / 2 + 10 * MM) - 25 * MM], [zF, topAt(zF) - 25 * MM], [zF, topAt(zF) + 1 * MM], [D / 2 + 10 * MM, topAt(D / 2 + 10 * MM) + 1 * MM]], x0 + 150 * MM, x1 - 150 * MM)
            // hinge knuckles on the axis (LOD 0: Ø30 at the back top is about 3 px at the LOD 1 distance)
            if (lod === 0) for (const f of [0.15, 0.85]) {
                const k = `${n}-knuckle${f}`
                b.run({op: 'primitive', type: 'cylinder', name: k, radius: 15 * MM, height: 120 * MM, axis: 'x', segments: 16, position: [x0 + (x1 - x0) * f, hinge[1], hinge[2]]})
                extra.push(k)
            }
            extra.push(`${n}-lip`)
        }
        if (lod === 0) for (const [i, f] of [0.2, 0.5, 0.8].entries()) {
            const xr = x0 + (x1 - x0) * f, r = `${n}-rib${i}`
            b.prismX(r, null, band(-D / 2 + 80 * MM, D / 2 - 80 * MM, LID_T - 1 * MM, LID_T + 12 * MM), xr - 20 * MM, xr + 20 * MM)
            extra.push(r)
        }
        if (extra.length) b.run({op: 'boolean', object: n, with: extra, operation: 'UNION'})
        b.touches(n, 'rim-*', 'the lid lies on the rim'); b.touches(n, 'body', 'box overlap only'); b.allowOverlap(n, 'lid-*', 'box overlap only')
        b.moves(n, hinge, 'x', [-20, -45, -90])
    }

    // fork pockets on the sides; skids under; pressed ribs on the sides
    for (const s of [-1, 1]) {
        const n = `pocket-${s > 0 ? 'r' : 'l'}`
        const xo = s * (W / 2 + POCKET[2] / 2)
        b.box(n, 'steel-paint', [xo - POCKET[2] / 2, POCKET_Y, -POCKET[0] / 2], [xo + POCKET[2] / 2, POCKET_Y + POCKET[1], POCKET[0] / 2])
        if (lod < 2) {
            b.run({op: 'primitive', type: 'cube', name: `${n}-hole`, width: POCKET[2] + 2 * MM, height: POCKET[1] - 16 * MM, depth: POCKET[0] - 16 * MM, position: [xo, POCKET_Y + POCKET[1] / 2, 0]})
            b.cut(n, [`${n}-hole`])
        }
        b.contact(n, 'body', 'x')
        if (s < 0) { b.checks.contacts.pop(); b.contact('body', n, 'x') }
        const k = `skid-${s > 0 ? 'r' : 'l'}`
        b.box(k, 'steel-dark', [s * (W / 2 - 250 * MM) - SKID_W / 2, 0, -D / 2 + 30 * MM], [s * (W / 2 - 250 * MM) + SKID_W / 2, SKID_H, D / 2 - SLOPE_BACK - 30 * MM])
        b.contact('body', k)
        if (lod < 2) for (const z of [-D / 4, D / 8]) {
            const r = `rib-${s > 0 ? 'r' : 'l'}${z > 0 ? 'f' : 'b'}`
            const xr = s > 0 ? [W / 2, W / 2 + 15 * MM] : [-W / 2 - 15 * MM, -W / 2]
            b.box(r, 'steel-paint', [xr[0], SKID_H + 40 * MM, z - 25 * MM], [xr[1], topAt(z + 25 * MM) - 60 * MM, z + 25 * MM])
            b.contact(s > 0 ? r : 'body', s > 0 ? 'body' : r, 'x')
        }
    }

    // centre the footprint: the lid lip reaches 35 forward, the knuckles 27 back
    const back = hinge[2] - 15 * MM, front = zF
    b.shift([0, 0, -(back + front) / 2])
    b.envelope([W + 2 * POCKET[2], H_REAR, front - back], 2 * MM)
    b.landmark('front height 1168 (46 in): rim top 1138 + 30 lid', 'rim-front', 'min', 'y', topF - RIM[1] + 0 * MM, 10 * MM)
    b.landmark('rear height 1422 (56 in)', 'lid-l', 'max', 'y', H_REAR, 3 * MM)
    b.landmark('body width 1981 (78 in)', 'body', 'size', 'x', W)
    b.landmark('body depth 1295 (51 in)', 'body', 'size', 'z', D)
    b.budget([4000, 1200][lod])
    return b
}
