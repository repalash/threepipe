/**
 * downspout: a 2 x 3 in downspout (kit-set.spec.md 1.7, the 5 in K-style gutter's pairing): from the gutter's drop
 * outlet out at the eaves, two elbows back to the wall, down the wall on straps, a kick-out at the foot. Origin: the
 * wall panel's (z = 0 the wall's centre line, its outside face at +0.1), on the ground.
 */
import {MM, IN} from '../lib.mjs'
import {T} from '../kit/kit.mjs'

const W = 3 * IN, D = 2 * IN // across the wall, out from it
// (chosen) below: where the gutter is (the kit house's eaves), the elbows' run, the straps
const TOP = 2.95, OUT = 0.39, STRAP = [100 * MM, 25 * MM, 2 * MM]

// one level: about 200 triangles (lod.md)
export const meta = {id: 'downspout', label: 'Downspout (2 x 3 in)', colors: {}, origin: 'wall', lods: [0]}

export function build(b) {
    const lod = b.lod
    const top = b.params.top ?? TOP, out = b.params.out ?? OUT
    // the pipe's axis 1 mm off the wall (the straps take it), and under the gutter
    const zw = T / 2 + D / 2 + 1 * MM, zg = T / 2 + out
    // the elbows as short bends (a sharp corner's miter would push the pipe into the wall)
    const bend = (p, q, r, n = 4) => { const pts = []; for (let i = 1; i < n; i++) { const t = i / n; pts.push([0, (1 - t) ** 2 * p[1] + 2 * (1 - t) * t * q[1] + t * t * r[1], (1 - t) ** 2 * p[2] + 2 * (1 - t) * t * q[2] + t * t * r[2]]) } return pts }
    const a = [0, top, zg], b1 = [0, top - 0.12, zg], c = [0, top - 0.12 - (zg - zw) * 0.8, zw], d = [0, 0.35, zw], e = [0, 0.12, zw + 0.24]
    const mid = (p, q, f) => [0, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]
    const path = [a, mid(a, b1, 0.5), ...bend(mid(a, b1, 0.5), b1, mid(b1, c, 0.3)), mid(b1, c, 0.3), mid(b1, c, 0.7), ...bend(mid(b1, c, 0.7), c, mid(c, d, 0.1)),
        mid(c, d, 0.1), mid(c, d, 0.9), ...bend(mid(c, d, 0.9), d, mid(d, e, 0.4)), mid(d, e, 0.4), e]
    b.run({op: 'sweep', name: 'pipe', path, profile: [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2]], capEnds: true})
    b.add('pipe', 'aluminium')
    if (lod === 0) for (const [i, y] of [[0, 1.0], [1, 2.0]]) {
        const zf = T / 2 + D + 1 * MM
        b.box(`strap-${i}`, 'aluminium', [-STRAP[0] / 2, y, zf], [STRAP[0] / 2, y + STRAP[1], zf + STRAP[2]])
        b.touches(`strap-${i}`, 'pipe', 'the strap holds the pipe to the wall')
        for (const s of [-1, 1]) {
            const n = `strap-${i}-${s > 0 ? 'r' : 'l'}`
            b.box(n, 'aluminium', s > 0 ? [W / 2, y, T / 2] : [-STRAP[0] / 2, y, T / 2], s > 0 ? [STRAP[0] / 2, y + STRAP[1], zf] : [-W / 2, y + STRAP[1], zf])
            b.touches(n, 'pipe', 'beside the pipe'); b.contact(`strap-${i}`, n, 'z')
        }
    }
    b.landmark('1 mm off the wall face', 'pipe', 'min', 'z', T / 2 + 1 * MM, 0.6 * MM)
    b.landmark('the top under the gutter', 'pipe', 'max', 'y', top, 2 * MM)
    b.budget(400)
    return b
}
