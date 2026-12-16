/**
 * traffic-cone: 750 mm one-piece road cone, props-set.spec.md section 1.2.
 * A hollow moulded cone through a square base; two retroreflective sleeves.
 */
import {MM, roundedRect} from '../lib.mjs'

// ---- truth (spec 1.2) ----
const H = 750 * MM, BASE = 380 * MM // SafeSite STS212100: H750 x W380 x D380
// (chosen) below
const BASE_T = 40 * MM, BASE_R = 40 * MM
const R_BOTTOM = 150 * MM, R_TOP = 25 * MM, WALL = 4 * MM
const BANDS = [[540 * MM, 690 * MM], [380 * MM, 480 * MM]] // 150 and 100 tall
const BAND_T = 0.5 * MM
const TOP_HOLE = 18 * MM

export const meta = {id: 'traffic-cone', label: 'Traffic cone (750 mm)', size: [BASE, H, BASE], colors: {'plastic-orange': '#e8501a', rubber: '#1c1c1c'}}

// the cone's outer radius at height y (straight taper from the base top to the rim)
const rOut = y => R_BOTTOM + (R_TOP - R_BOTTOM) * (y - BASE_T) / (H - BASE_T)

export function build(b) {
    const lod = b.lod
    const seg = [48, 24, 12][lod] // multiples of 4, so the x and z extents are the true diameter

    // base: a square slab with rounded corners and the cone's opening through it
    const corner = [8, 3, 0][lod]
    b.prismY('base', 'rubber', roundedRect(BASE, BASE, corner ? BASE_R : 0, corner), 0, BASE_T)
    if (lod < 2) {
        b.run({op: 'primitive', type: 'cylinder', name: 'base-hole', radius: R_BOTTOM - WALL, height: BASE_T + 2 * MM, axis: 'y', segments: seg, position: [0, BASE_T / 2, 0]})
        b.cut('base', ['base-hole'])
    }

    // the cone: a hollow shell, its wall running from the ground up to a rounded rim round a small top opening
    const rim = lod === 0
        ? [[R_TOP, H - 4 * MM], [R_TOP - 2 * MM, H - 0.6 * MM], [R_TOP - 5 * MM, H], [TOP_HOLE + 1 * MM, H], [TOP_HOLE, H - 1 * MM]]
        : [[R_TOP, H - 2 * MM], [R_TOP - 3 * MM, H], [TOP_HOLE, H]]
    const outer = [[R_BOTTOM, 0], [R_BOTTOM, BASE_T], ...rim]
    const inner = [[TOP_HOLE, H - 8 * MM], [rOut(H - 8 * MM) - WALL, H - 8 * MM], [R_BOTTOM - WALL, 0]]
    if (lod < 2) b.lathe('cone', 'plastic-orange', [...outer, ...inner], {segments: seg, closed: true})
    // LOD 2: a solid cone (the hollow and the top opening are under a pixel at the LOD 2 distance)
    else b.lathe('cone', 'plastic-orange', [[0, 0], [R_BOTTOM, 0], [R_BOTTOM, BASE_T], [R_TOP, H], [0, H]], {segments: seg})
    b.allowOverlap('cone', 'base', 'the cone wall passes through the base opening (one moulding)')

    // retroreflective sleeves: thin bands on the taper
    BANDS.forEach(([y0, y1], i) => {
        // a sleeve is a thin film: one surface standing BAND_T off the cone (its edges are under a pixel at any LOD)
        b.lathe(`band-${i}`, 'reflective', [[rOut(y0) + BAND_T, y0], [rOut(y1) + BAND_T, y1]], {segments: seg, closedMesh: false})
        b.allowOverlap(`band-${i}`, 'cone', 'a sleeve wraps the cone')
    })

    // ---- checks ----
    b.envelope([BASE, H, BASE])
    b.landmark('height 750', 'cone', 'max', 'y', H)
    b.landmark('base 380 (x)', 'base', 'size', 'x', BASE)
    b.landmark('base 380 (z)', 'base', 'size', 'z', BASE)
    b.landmark('cone Ø at the base 300', 'cone', 'size', 'x', 2 * R_BOTTOM, 1 * MM)
    b.landmark('upper band 150 tall', 'band-0', 'size', 'y', 150 * MM)
    b.landmark('lower band 100 tall', 'band-1', 'size', 'y', 100 * MM)
    b.landmark('upper band top at 690', 'band-0', 'max', 'y', 690 * MM)
    b.budget([2000, 700, 150][lod]) // spec said 600 at LOD 1; 640 measured (spec updated)
    return b
}
