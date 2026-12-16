/**
 * bus-shelter: a glass bus shelter (street-set.spec.md 1.11), 4.2 x 1.6 x 2.5 m, on a concrete pad. Four square posts
 * carry a roof frame (two rafters, a front and a back beam) sloped to the back, a glass roof on it with an aluminium
 * drip edge at the back; a glass back wall of three panels between the back posts and two mullions, 100 mm clear of
 * the pad; a full glass end panel at -x with a timetable frame inside; a bench clear of the back wall. Open front at +z.
 */
import {MM} from '../lib.mjs'

const L = 4.2, D = 1.6, H = 2.5
// (chosen) below
const PAD = 0.10, POST = 0.08, MULL = 0.04, BEAM = 0.10, FALL = 0.10, GLASS = 10 * MM, ROOF_T = 10 * MM, CLEAR = 0.10
const YF = H - ROOF_T, YB = YF - FALL // the frame's top at the front and back edges
const yr = z => YB + (YF - YB) * (z + D / 2) / D

export const meta = {id: 'bus-shelter', label: 'Bus shelter (glass)', colors: {'steel-paint': '#3a3f44'}, lods: [0]} // ~400 triangles: one level

export function build(b) {
    const xo = L / 2, xi = xo - POST, zb = -D / 2 + 0.02, zf = D / 2 // the frame runs from zb (inside the drip edge) to the front
    b.box('pad', 'concrete', [-xo, 0, -D / 2], [xo, PAD, D / 2])
    // an upright from the pad to the sloped underside of the roof frame: a prism along x, its top following the slope
    const upright = (n, slot, x0, x1, z0, z1) => b.prismX(n, slot, [[z0, PAD], [z1, PAD], [z1, yr(z1) - BEAM], [z0, yr(z0) - BEAM]], x0, x1)
    const zbp = [zb, zb + POST], zfp = [zf - POST, zf]
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const xs = [s * xi, s * xo].sort((p, q) => p - q)
        upright(`post-back-${k}`, 'steel-paint', ...xs, ...zbp)
        upright(`post-front-${k}`, 'steel-paint', ...xs, ...zfp)
        b.prismX(`rafter-${k}`, 'steel-paint', [[zb, yr(zb) - BEAM], [zf, yr(zf) - BEAM], [zf, yr(zf)], [zb, yr(zb)]], ...xs)
        for (const p of ['back', 'front']) { b.contact(`post-${p}-${k}`, 'pad'); b.touches(`post-${p}-${k}`, `rafter-${k}`, 'under the rafter') }
    }
    for (const [n, z] of [['beam-back', zbp], ['beam-front', zfp]]) {
        b.prismX(n, 'steel-paint', [[z[0], yr(z[0]) - BEAM], [z[1], yr(z[1]) - BEAM], [z[1], yr(z[1])], [z[0], yr(z[0])]], -xi, xi)
        for (const k of [0, 1]) b.touches(n, `rafter-${k}`, 'welded between the rafters')
    }
    // the glass roof on the frame, the drip edge over its back edge and the frame's back
    b.prismX('roof', 'glass', [[zb, yr(zb)], [zf, yr(zf)], [zf, yr(zf) + ROOF_T], [zb, yr(zb) + ROOF_T]], -xo, xo)
    for (const p of ['rafter-0', 'rafter-1', 'beam-back', 'beam-front']) b.touches('roof', p, 'lies on the frame')
    b.box('drip', 'aluminium', [-xo, yr(zb) - BEAM - 30 * MM, -D / 2], [xo, yr(zb) + ROOF_T, zb])
    for (const p of ['roof', 'rafter-0', 'rafter-1', 'beam-back']) b.touches('drip', p, 'fixed over the back edge')
    // the back wall: two mullions, three glass panels between the uprights, 100 mm clear of the pad
    const yg = [PAD + CLEAR, 2.1], zg = [zb + POST / 2 - GLASS / 2, zb + POST / 2 + GLASS / 2]
    for (const [k, c] of [[0, -0.70], [1, 0.70]]) {
        upright(`mullion-${k}`, 'steel-paint', c - MULL / 2, c + MULL / 2, ...zbp)
        b.contact(`mullion-${k}`, 'pad'); b.touches(`mullion-${k}`, 'beam-back', 'under the beam')
    }
    const xs = [-xi, -0.70 - MULL / 2, -0.70 + MULL / 2, 0.70 - MULL / 2, 0.70 + MULL / 2, xi]
    for (let i = 0; i < 3; i++) {
        b.box(`glass-back-${i}`, 'glass', [xs[2 * i], yg[0], zg[0]], [xs[2 * i + 1], yg[1], zg[1]])
        for (const p of [i === 0 ? 'post-back-0' : `mullion-${i - 1}`, i === 2 ? 'post-back-1' : `mullion-${i}`]) b.touches(`glass-back-${i}`, p, 'held in the upright\'s channel')
    }
    // the end panel at -x, between the back and front posts, and the timetable frame on its inside
    const xe = [-xo + POST / 2 - GLASS / 2, -xo + POST / 2 + GLASS / 2]
    b.box('glass-end', 'glass', [xe[0], yg[0], zbp[1]], [xe[1], yg[1], zfp[0]])
    for (const p of ['post-back-0', 'post-front-0']) b.touches('glass-end', p, 'held in the post\'s channel')
    b.box('timetable', 'aluminium', [xe[1], 1.0, -0.35], [xe[1] + 25 * MM, 1.6, 0.15])
    b.contact('timetable', 'glass-end', 'x')
    b.box('timetable-sheet', 'paint-white', [xe[1] + 25 * MM, 1.03, -0.32], [xe[1] + 27 * MM, 1.57, 0.12])
    b.contact('timetable-sheet', 'timetable', 'x')
    // the bench: a seat on two legs, clear of the back glass
    const seat = [[-1.0, PAD + 0.42, -0.68], [1.0, PAD + 0.45, -0.36]]
    b.box('bench-seat', 'steel-galv', ...seat)
    for (const [k, c] of [[0, -0.8], [1, 0.8]]) {
        b.box(`bench-leg-${k}`, 'steel-galv', [c - 0.02, PAD, -0.62], [c + 0.02, seat[0][1], -0.42])
        b.contact(`bench-leg-${k}`, 'pad'); b.contact('bench-seat', `bench-leg-${k}`)
    }
    b.gapsOver('the bench clear of the back glass', ['glass-back-1', 'bench-seat'], 'z', 0.03)
    b.envelope([L, H, D], 0.5 * MM)
    b.landmark('the roof glass\'s top at the front edge: 2.5 m', 'roof', 'max', 'y', H)
    b.landmark('the roof glass\'s underside at the back edge: it falls to the back (drains outward)', 'roof', 'min', 'y', yr(zb))
    b.landmark('back glass 100 mm clear of the pad', 'glass-back-1', 'min', 'y', PAD + CLEAR)
    b.budget(3000)
    return b
}
