/**
 * bike-rack: an inverted-U bike rack, surface mounted (street-set.spec.md 1.10): a bent 2 in pipe (2-3/8 in outside)
 * on two base flanges held by four anchor bolts each. The hoop's plane is x-y; racks stand in a row 36 in apart along z.
 */
import {MM, IN} from '../lib.mjs'

const OD = 2.375 * IN, HIGH = 36 * IN, WIDE = 18 * IN, SPACING = 36 * IN // a 2 in pipe's true outside size; APBP-style hoop
// (chosen) below
const BEND = 0.1, FLANGE = [5 * IN, 0.375 * IN], BOLT = [12 * MM, 8 * MM]

export const meta = {id: 'bike-rack', label: 'Bike rack (inverted U)', colors: {'steel-paint': '#2f3134'}, lods: [0, 1]}

export function build(b) {
    const lod = b.lod, R = OD / 2
    const xc = WIDE / 2 - R, yt = HIGH - R // the pipe's centre line
    const y0 = FLANGE[1]
    // the hoop: a 2 in pipe bent at the two top corners (structure/rail: true arcs of radius BEND)
    b.part('hoop', 'steel-paint', 'structure/rail', {points: [[-xc, y0, 0], [-xc, yt, 0], [xc, yt, 0], [xc, y0, 0]], d: OD, bendRadius: BEND,
        segments: [12, 8][lod], bendSteps: [4, 3][lod]})
    for (const [k, s] of [[0, -1], [1, 1]]) {
        b.cyl(`flange-${k}`, 'steel-paint', [s * xc, 0, 0], FLANGE[0] / 2, FLANGE[1], {segments: [16, 8][lod]})
        b.contact('hoop', `flange-${k}`)
        if (lod === 0) for (let i = 0; i < 4; i++) {
            const a = Math.PI / 4 + i * Math.PI / 2, rb = FLANGE[0] / 2 - 16 * MM
            b.lathe(`bolt-${k}-${i}`, 'steel-galv', [[0, 0], [BOLT[0], 0], [BOLT[0], BOLT[1]], [0, BOLT[1]]],
                {center: [s * xc + rb * Math.cos(a), FLANGE[1], rb * Math.sin(a)], segments: 6})
            b.contact(`bolt-${k}-${i}`, `flange-${k}`)
            b.touches(`bolt-${k}-${i}`, 'hoop', 'a hex head beside the pipe: the boxes overlap, the parts do not')
        }
    }
    if (lod > 0) b.dropSlot('steel-galv', 'the 24 mm bolt heads are under a pixel at the LOD 1 distance')
    b.tile = {step: [0, 0, SPACING]}
    b.envelope([2 * xc + FLANGE[0], HIGH, FLANGE[0]], 0.5 * MM)
    b.landmark('36 in high', 'hoop', 'max', 'y', HIGH, 0.5 * MM)
    b.landmark('18 in wide', 'hoop', 'size', 'x', WIDE, 0.5 * MM)
    b.budget([650, 250][lod])
    return b
}
