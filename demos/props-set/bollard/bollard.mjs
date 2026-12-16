/**
 * bollard: steel bollard, Ø114.3 tube, 1000 above ground, dome cap, two reflective bands. Spec section 1.3.
 */
import {MM} from '../lib.mjs'

// ---- truth (spec 1.3) ----
const D = 114.3 * MM, H = 1000 * MM // ASF 013 / BSFG / Wrekin data sheets
// (chosen)
const LIP = 5 * MM, LIP_H = 6 * MM, DOME_H = 28 * MM
const BAND_H = 75 * MM, BAND_T = 0.3 * MM, BAND_TOPS = [100 * MM, 200 * MM] // below the top of the tube

export const meta = {id: 'bollard', label: 'Steel bollard', size: [D + 2 * LIP, H, D + 2 * LIP], colors: {'steel-paint': '#1f2022'}}

export function build(b) {
    const lod = b.lod
    const seg = [32, 16, 8][lod] // multiples of 4, so the x and z extents are the true diameter
    const R = D / 2, tubeTop = H - LIP_H - DOME_H

    b.cyl('tube', 'steel-paint', [0, 0, 0], R, tubeTop, {segments: seg})

    // cap: a lip ring welded on the tube, then a dome
    const dome = []
    const n = [6, 3, 2][lod]
    for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI / 2
        dome.push([(R + LIP - 3 * MM) * Math.cos(a), tubeTop + LIP_H + DOME_H * Math.sin(a)])
    }
    dome[dome.length - 1][0] = 0
    b.lathe('cap', 'steel-paint', [[0, tubeTop], [R + LIP, tubeTop], [R + LIP, tubeTop + LIP_H - 1 * MM], [R + LIP - 2 * MM, tubeTop + LIP_H], ...dome], {segments: seg})
    b.contact('cap', 'tube')

    BAND_TOPS.forEach((t, i) => {
        const y1 = tubeTop - t + BAND_H, y0 = tubeTop - t
        b.lathe(`band-${i}`, 'reflective', [[R + BAND_T, y0], [R + BAND_T, y1]], {segments: seg, closedMesh: false}) // a film
        b.allowOverlap(`band-${i}`, 'tube', 'reflective tape wraps the tube')
    })

    b.envelope([D + 2 * LIP, H, D + 2 * LIP])
    b.landmark('tube Ø114.3', 'tube', 'size', 'x', D)
    b.landmark('height above ground 1000', 'cap', 'max', 'y', H)
    b.landmark('band 75 tall', 'band-0', 'size', 'y', BAND_H)
    b.budget([1000, 400, 150][lod]) // spec said 120 at LOD 2; 140 measured (spec updated)
    return b
}
