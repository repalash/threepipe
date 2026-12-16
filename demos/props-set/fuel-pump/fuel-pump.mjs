/**
 * fuel-pump: a two-hose fuel dispenser on its island (street-set.spec.md 1.3). The dispenser's size is a maker's sheet's
 * (2387 x 940 x 820 mm); its look is generic: blank displays and panels, no brand. Long along x; the faces at ±z.
 */
import {MM, spline} from '../lib.mjs'

const H = 2387 * MM, L = 940 * MM, D = 820 * MM
// (chosen) below
const ISLAND = [3.0, 0.15, 1.2], BOLLARD = [57 * MM, 1.0], LOWER = 0.95, HOSE_R = 12 * MM

export const meta = {id: 'fuel-pump', label: 'Fuel dispenser on its island', colors: {'steel-paint': '#d9dadc', 'paint-white': '#f1f1ee'}}

export function build(b) {
    const lod = b.lod
    const yi = ISLAND[1]
    b.box('island', 'concrete', [-ISLAND[0] / 2, 0, -ISLAND[2] / 2], [ISLAND[0] / 2, yi, ISLAND[2] / 2], {round: lod === 0 ? 40 * MM : 0, roundSegments: 3})
    // the dispenser: a plinth, the lower hydraulic cabinet, the upper electronics head with its displays, a canopy cap
    const yc = lod < 2 ? yi + 0.08 : yi // at LOD 2 the cabinet stands on the island: the recessed 80 mm plinth is a pixel or two
    if (lod < 2) {
        b.box('plinth', 'steel-dark', [-L / 2 + 20 * MM, yi, -D / 2 + 40 * MM], [L / 2 - 20 * MM, yc, D / 2 - 40 * MM])
        b.contact('plinth', 'island')
    }
    b.box('cabinet', 'steel-paint', [-L / 2, yc, -D / 2 + 60 * MM], [L / 2, yi + LOWER, D / 2 - 60 * MM], {round: lod === 0 ? 10 * MM : 0})
    b.contact('cabinet', lod < 2 ? 'plinth' : 'island')
    b.box('head', 'paint-white', [-L / 2, yi + LOWER, -D / 2], [L / 2, yi + H - 0.12, D / 2], {round: lod === 0 ? 15 * MM : 0})
    b.contact('head', 'cabinet')
    b.box('cap', 'steel-dark', [-L / 2 - 20 * MM, yi + H - 0.12, -D / 2 - 20 * MM], [L / 2 + 20 * MM, yi + H, D / 2 + 20 * MM], {round: lod === 0 ? 10 * MM : 0})
    b.contact('cap', 'head')
    // each face: a display screen, three price windows, a keypad panel (blank)
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const zf = s * D / 2, t = 6 * MM
        const face = (n, slot, x0, y0, x1, y1) => { b.box(n, slot, [x0, yi + y0, s > 0 ? zf : zf - t], [x1, yi + y1, s > 0 ? zf + t : zf]); b.contact(s > 0 ? n : 'head', s > 0 ? 'head' : n, 'z') }
        face(`screen-${k}`, 'glass', -0.35, 1.45, 0.05, 1.75)
        if (lod < 2) {
            for (let i = 0; i < 3; i++) face(`price-${k}-${i}`, 'led', 0.12, 1.15 + i * 0.12, 0.38, 1.24 + i * 0.12)
            face(`keypad-${k}`, 'steel-dark', -0.35, 1.05, -0.05, 1.35)
        }
        else if (k === 0) b.dropSlot('led', 'the price windows are 90 mm tall: about 2 px at the LOD 2 distance')
    }
    // a nozzle boot on each end, a nozzle in it, a hose from the head's side down in a loop to the nozzle
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const xb = s * L / 2
        b.box(`boot-${k}`, 'steel-dark', s > 0 ? [xb, yi + 1.05, -0.08] : [xb - 0.09, yi + 1.05, -0.08], s > 0 ? [xb + 0.09, yi + 1.3, 0.08] : [xb, yi + 1.3, 0.08])
        b.contact(s > 0 ? `boot-${k}` : 'head', s > 0 ? 'head' : `boot-${k}`, 'x')
        const xn = xb + s * 0.045
        b.box(`nozzle-${k}`, 'steel-dark', [xn - 0.025, yi + 1.12, -0.04], [xn + 0.025, yi + 1.42, 0.04], {round: lod === 0 ? 8 * MM : 0})
        b.allowOverlap(`nozzle-${k}`, `boot-${k}`, 'the nozzle sits in its boot')
        // the hose: out of the head high up, down past the cabinet, a loop near the island, up to the nozzle's grip
        const yo = yi + H - 0.35, xs = xb + s * HOSE_R
        // it comes up outside the boot and enters the nozzle's top from above
        const end = [[xn + s * 0.1, yi + 1.0, 0], [xn + s * 0.09, yi + 1.5, 0], [xn + s * 0.03, yi + 1.55, 0], [xn, yi + 1.40, 0]]
        const path = lod === 2 ? [[xs, yo, -0.2], [xs + s * 0.12, yi + 0.45, -0.25], ...end.slice(1)]
            : [[xs, yo, -0.2], [xs + s * 0.05, yo - 0.4, -0.26], [xs + s * 0.12, yi + 0.9, -0.3], [xs + s * 0.16, yi + 0.4, -0.25], [xs + s * 0.14, yi + 0.35, -0.1], ...end]
        b.run({op: 'sweep', name: `hose-${k}`, path: spline(path, [4, 2, 1][lod]), radius: HOSE_R, steps: [10, 6, 3][lod], capEnds: true})
        b.add(`hose-${k}`, 'rubber')
        b.allowOverlap(`hose-${k}`, `nozzle-${k}`, 'the hose runs into the nozzle'); b.allowOverlap(`hose-${k}`, 'head', 'out of the head')
        b.touches(`hose-${k}`, `boot-${k}`, 'box overlap only'); b.touches(`hose-${k}`, 'cabinet', 'hangs clear of the cabinet'); b.touches(`hose-${k}`, 'island', 'loops above the island')
    }
    // bollards guarding the dispenser at the island's ends
    for (const [k, s] of [[0, -1], [1, 1]]) {
        b.cyl(`bollard-${k}`, 'reflective-yellow', [s * (ISLAND[0] / 2 - 0.2), yi, 0], BOLLARD[0], BOLLARD[1], {segments: [24, 12, 6][lod]})
        b.contact(`bollard-${k}`, 'island')
    }
    b.envelope([ISLAND[0], yi + H, ISLAND[2]], 2 * MM)
    b.landmark('dispenser 2387 tall', 'cap', 'max', 'y', yi + H)
    b.landmark('dispenser 940 long', 'head', 'size', 'x', L)
    b.landmark('dispenser 820 deep', 'head', 'size', 'z', D)
    b.budget([5000, 1500, 300][lod])
    return b
}
