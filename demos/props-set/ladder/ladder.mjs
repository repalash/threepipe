/**
 * ladder: a fixed steel ladder (kit-set.spec.md 1.9), to OSHA 1910.23: rungs evenly spaced at 12 in (10 to 14 in),
 * 16 in clear between the rails; brackets hold it off the wall. The wall is at -z; the footprint is centred.
 */
import {MM, IN} from '../lib.mjs'

const PITCH = 12 * IN, CLEAR = 16 * IN // OSHA 1910.23(b), (d)
// (chosen) below
const RAIL = [10 * MM, 64 * MM], RUNG_R = 9.5 * MM, STANDOFF = 7 * IN, BRACKET = [10 * MM, 50 * MM]

// two levels: under 1k triangles at LOD 0 (lod.md)
export const meta = {id: 'ladder', label: 'Fixed ladder (steel)', colors: {}, lods: [0, 1]}

export function build(b) {
    const lod = b.lod
    const H = b.params.height ?? 3.0
    const zw = -(STANDOFF + RAIL[1]) / 2 // the wall plane
    const z0 = zw + STANDOFF, z1 = z0 + RAIL[1] // the rails' back and front
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const xi = s * CLEAR / 2, xo = xi + s * RAIL[0]
        b.box(`rail-${k}`, 'steel-galv', [Math.min(xi, xo), 0, z0], [Math.max(xi, xo), H, z1], {round: lod === 0 ? 1.5 * MM : 0})
        // brackets from the wall to the rail's back, at the foot, the top and every 1.5 m between
        const ys = [0.3]
        for (let y = 1.5; y < H - 0.4; y += 1.5) ys.push(y)
        ys.push(H - 0.3)
        ys.forEach((y, i) => {
            const n = `bracket-${k}-${i}`
            b.box(n, 'steel-galv', [Math.min(xi, xo), y - BRACKET[1] / 2, zw], [Math.max(xi, xo), y + BRACKET[1] / 2, z0])
            b.contact(`rail-${k}`, n, 'z')
        })
    }
    const rungs = []
    for (let i = 1; i * PITCH <= H - 0.1; i++) {
        const n = `rung-${i}`
        b.cyl(n, 'steel-galv', [-CLEAR / 2, i * PITCH, (z0 + z1) / 2], RUNG_R, CLEAR, {axis: 'x', segments: [12, 4][lod]})
        b.contact(n, 'rail-0', 'x'); b.contact('rail-1', n, 'x')
        b.landmark(`rung ${i} at ${i} x 12 in`, n, 'centre', 'y', i * PITCH)
        rungs.push(n)
    }
    b.envelope([CLEAR + 2 * RAIL[0], H, STANDOFF + RAIL[1]], 1 * MM)
    b.landmark('16 in clear between the rails', 'rail-1', 'min', 'x', CLEAR / 2)
    if (lod === 0) b.landmark('rung 3/4 in', 'rung-1', 'size', 'z', 2 * RUNG_R, 0.5 * MM)
    b.budget([1500, 300][lod])
    return b
}
