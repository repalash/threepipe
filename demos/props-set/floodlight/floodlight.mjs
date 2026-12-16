/**
 * floodlight: an area light mast, 30 ft (street-set.spec.md 1.1): a 5 in square steel pole on an anchor-bolted base
 * plate and a concrete footing, a tenon and a crossarm carrying two LED floods aimed 30° down (+z is where they aim).
 */
import {MM, IN} from '../lib.mjs'

const POLE = 5 * IN, H = 30 * 12 * IN, WALL = 3 * MM, PLATE = [11.5 * IN, 25 * MM], TENON = [2.375 * IN, 0.1]
// (chosen) below
const FOOT = [0.3, 0.15], BOLT = [12.5 * MM, 75 * MM, 0.115], ARM = [1.2, 60 * MM], FLOOD = [0.45, 0.35, 0.1], AIM = 30 * Math.PI / 180

// two levels: under 1k triangles at LOD 0 (lod.md)
export const meta = {id: 'floodlight', label: 'Floodlight mast (30 ft)', colors: {'steel-paint': '#5b5f63'}, lods: [0, 1]}

export function build(b) {
    const lod = b.lod, seg = [32, 8][lod]
    b.cyl('footing', 'concrete', [0, 0, 0], FOOT[0], FOOT[1], {segments: seg})
    const y0 = FOOT[1]
    b.box('plate', 'steel-paint', [-PLATE[0] / 2, y0, -PLATE[0] / 2], [PLATE[0] / 2, y0 + PLATE[1], PLATE[0] / 2])
    b.contact('plate', 'footing')
    if (lod === 0) for (const [i, [sx, sz]] of [[1, 1], [1, -1], [-1, 1], [-1, -1]].entries()) {
        b.cyl(`bolt-${i}`, 'steel-galv', [sx * BOLT[2], y0 + PLATE[1], sz * BOLT[2]], BOLT[0], BOLT[1], {segments: 12})
        b.contact(`bolt-${i}`, 'plate')
        b.cyl(`nut-${i}`, 'steel-galv', [sx * BOLT[2], y0 + PLATE[1], sz * BOLT[2]], BOLT[0] * 1.6, 20 * MM, {segments: 6})
        b.contact(`nut-${i}`, 'plate'); b.allowOverlap(`nut-${i}`, `bolt-${i}`, 'the nut is on the bolt')
    }
    if (lod > 0) b.dropSlot('steel-galv', 'the anchor bolts are about a pixel where LOD 1 takes over (28 m)')
    // the pole: a square tube from the plate to 30 ft above the footing
    const top = y0 + H
    b.box('pole', 'steel-paint', [-POLE / 2, y0 + PLATE[1], -POLE / 2], [POLE / 2, top, POLE / 2], {round: lod === 0 ? 4 * MM : 0})
    b.contact('pole', 'plate')
    b.cyl('tenon', 'steel-paint', [0, top, 0], TENON[0] / 2, TENON[1], {segments: [16, 8][lod]})
    b.contact('tenon', 'pole')
    const ya = top + TENON[1]
    b.box('arm', 'steel-paint', [-ARM[0] / 2, ya, -ARM[1] / 2], [ARM[0] / 2, ya + ARM[1], ARM[1] / 2])
    b.contact('arm', 'tenon')
    // two floods hung under the arm's ends on yokes, turned AIM down about x
    for (const [k, x] of [[0, -0.45], [1, 0.45]]) {
        const hy = ya - 0.08 - FLOOD[1] / 2 * Math.cos(AIM) - FLOOD[2] / 2 * Math.sin(AIM)
        const parts = [`flood-${k}`, `lens-${k}`]
        b.box(parts[0], 'steel-paint', [x - FLOOD[0] / 2, -FLOOD[1] / 2, -FLOOD[2] / 2], [x + FLOOD[0] / 2, FLOOD[1] / 2, FLOOD[2] / 2], {round: lod === 0 ? 8 * MM : 0})
        b.box(parts[1], 'led', [x - FLOOD[0] / 2 + 20 * MM, -FLOOD[1] / 2 + 20 * MM, FLOOD[2] / 2], [x + FLOOD[0] / 2 - 20 * MM, FLOOD[1] / 2 - 20 * MM, FLOOD[2] / 2 + 6 * MM])
        b.run({op: 'transform', object: parts, angle: AIM, axis: 'x', pivot: [0, 0, 0]})
        b.run({op: 'transform', object: parts, move: [0, hy, 0]})
        b.touches(parts[1], parts[0], 'the lens is set in the housing face')
        const yoke = `yoke-${k}`
        b.box(yoke, 'steel-paint', [x - 15 * MM, hy + 0.12, -10 * MM], [x + 15 * MM, ya, 10 * MM])
        b.contact('arm', yoke); b.touches(yoke, parts[0], 'the yoke holds the housing')
    }
    b.envelope([Math.max(ARM[0], 0.9 + FLOOD[0]), top + TENON[1] + ARM[1], 2 * FOOT[0]], 2 * MM)
    b.landmark('the pole top 30 ft above the footing', 'pole', 'max', 'y', top)
    b.landmark('pole 5 in square', 'pole', 'size', 'x', POLE)
    b.budget([2000, 300][lod])
    return b
}
