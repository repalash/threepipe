/**
 * amphora: a Roman transport amphora (medieval-set.spec.md 1.11). Default Dressel 1B: a wine amphora 1.10 m tall, the
 * body cylindrical (0.29 m across) with an angular shoulder, a long neck, a collared rim 0.17 m across, a solid spike
 * toe, and two long straight handles of oval section from under the rim to the shoulder; 24 L (Tyers 1996). Variant
 * `dressel-20`: the globular olive-oil amphora, 0.75 m tall and 0.56 m across, a short neck, a thick rim concave inside,
 * a clay plug in the base, two thick handles; 61 to 70 L. One lathe each: up the outside, over the rim, down the
 * inside to the cavity's floor (a hollow pot with 15 mm walls). Param `rest: 'side'`: lying on its belly and toe.
 * The origin: the toe's tip on the ground (upright), or under the belly (lying).
 */
import {MM, spline} from '../lib.mjs'
import {probe, finishProbes} from '../castle/kit.mjs'

const WALL = 0.015 // (chosen: "thick-walled")
/** [r, y] outside, from the toe up to the rim's top; the inside from the rim down; capacity target (L) */
const TYPES = {
    'dressel-1b': { // the outline follows Gaba's Dressel 1B drawing (Commons, CC BY-SA 3.0) scaled to 1.10 m, radii x 1.08 to the
        // 0.29 m belly: a long tapering lower body, nearly cylindrical from 0.45 to 0.66 m, an angular shoulder at 0.67 m
        // turning in flat to a narrow neck (0.094 m), the collared rim 0.17 m (p3mf/photo/amph-d1b-*, 2027-01-01)
        out: [[0.016, 0], [0.034, 0.08], [0.050, 0.15], [0.083, 0.25], [0.122, 0.35], [0.142, 0.45], [0.145, 0.50], [0.142, 0.62], [0.136, 0.67],
            [0.100, 0.688], [0.065, 0.71], [0.052, 0.76], [0.047, 0.83], [0.054, 0.96], [0.060, 1.025], [0.085, 1.030], [0.085, 1.100]],
        inner: [[0.040, 1.100], [0.040, 0.98], [0.032, 0.83], [0.040, 0.74], [0.062, 0.697], [0.108, 0.668], [0.126, 0.64], [0.130, 0.50],
            [0.121, 0.40], [0.091, 0.30], [0.056, 0.23], [0.0, 0.185]],
        capacity: [24 * 0.85, 24 * 1.15], height: 1.10, belly: 0.29, rim: 0.17, bellyY: 0.50, rimY: 1.10,
        handle: {d: [0.045, 0.030], pts: [[0.046, 0.985], [0.085, 1.005], [0.112, 0.990], [0.125, 0.93], [0.122, 0.80], [0.108, 0.678]]},
    },
    'dressel-20': { // globular (Tyers), a little wider than its body is tall: widest at 0.245 m, the shoulder rounding in to a short
        // neck, thick walls (about 22 mm); the 12-18 build's upper body was a straight cone (it read as a pear); the handles
        // land on the round shoulder
        out: [[0.040, 0], [0.070, 0.012], [0.130, 0.030], [0.235, 0.095], [0.277, 0.195], [0.280, 0.245], [0.258, 0.345], [0.188, 0.435],
            [0.112, 0.497], [0.084, 0.570], [0.082, 0.660], [0.100, 0.675], [0.102, 0.720], [0.090, 0.750]],
        inner: [[0.062, 0.750], [0.066, 0.700], [0.068, 0.570], [0.094, 0.495], [0.168, 0.423], [0.235, 0.338], [0.258, 0.245], [0.240, 0.147],
            [0.170, 0.075], [0.0, 0.042]],
        capacity: [61, 70], height: 0.75, belly: 0.56, rim: 0.204, bellyY: 0.245, rimY: 0.72,
        handle: {d: [0.042, 0.042], pts: [[0.076, 0.650], [0.135, 0.662], [0.190, 0.620], [0.208, 0.540], [0.183, 0.434]]},
    },
}

export const meta = {id: 'amphora', label: 'Amphora (Dressel 1B)', colors: {brick: '#b8734f'},
    variants: {'dressel-20': {params: {type: 'dressel-20'}}, lying: {params: {rest: 'side'}}}}

/** the capacity (L) to the brim: the inside profile turned, summed as frusta */
export function capacity(inner) {
    let v = 0
    for (let i = 0; i < inner.length - 1; i++) {
        const [r1, y1] = inner[i], [r2, y2] = inner[i + 1], h = Math.abs(y1 - y2)
        v += Math.PI * h * (r1 * r1 + r1 * r2 + r2 * r2) / 3
    }
    return v * 1000
}

/** a smooth profile through the points (Catmull-Rom, lib `spline`), each sample clamped to its span's box: no
 *  overshoot past the control points (craft.md: a plain spline ripples the surface) */
function smooth(pts, n) {
    if (n < 2) return pts
    const s = spline(pts, n), out = [s[0]]
    for (let k = 0; k < pts.length - 1; k++) for (let j = 1; j <= n; j++) {
        const p = s[1 + k * n + j - 1], a = pts[k], c = pts[k + 1]
        out.push(p.map((v, i) => Math.min(Math.max(v, Math.min(a[i], c[i])), Math.max(a[i], c[i]))))
    }
    return out
}

export function build(b) {
    const lod = b.lod, T = TYPES[b.params.type ?? 'dressel-1b'], side = b.params.rest === 'side'
    const n = [2, 1, 1][lod], seg = [24, 12, 8][lod] // multiples of 4: the extremes on the axes
    const out = smooth(T.out, n), inner = smooth(T.inner, n)
    // from the axis at the toe, up the outside, over the rim, down the inside to the axis at the cavity's floor
    b.lathe('body', 'brick', [[0, 0], ...out, ...inner], {segments: seg, smooth: 40})
    const parts = ['body']
    // the handles: oval sections swept along their bend, each end set 5 mm into the body
    const [hw, ht] = T.handle.d, hp = smooth(T.handle.pts, [3, 2, 1][lod])
    const ring = []
    const k = [12, 8, 6][lod]
    for (let i = 0; i < k; i++) { const a = 2 * Math.PI * i / k; ring.push([hw / 2 * Math.cos(a), ht / 2 * Math.sin(a)]) }
    for (const [s, name] of [[1, 'handle-r'], [-1, 'handle-l']]) {
        b.run({op: 'sweep', name, path: hp.map(([r, y]) => [s * r, y, 0]), profile: ring, capEnds: true})
        b.add(name, 'brick')
        b.allowOverlap(name, 'body', 'luted on: each end set into the wall by about 5 mm')
        parts.push(name)
    }
    const cap = capacity(T.inner)
    // both ends of each handle are set into the wall: the handle's intersection with the body reaches the neck and the shoulder
    const [yTop, yLow] = [T.handle.pts[0][1], T.handle.pts.at(-1)[1]]
    b.verify('the handles are luted on at both ends (into the neck and the shoulder)', parts.slice(1).flatMap((h, i) => [
        {op: 'duplicate', object: h, name: `__h${i}`}, {op: 'boolean', object: `__h${i}`, with: 'body', operation: 'INTERSECT', cutters: 'keep'},
        {op: 'measure', mode: 'topology', object: `__h${i}`}, {op: 'delete', object: `__h${i}`}]), r => parts.slice(1).map((h, i) => {
        const t = r[i * 4 + 2]?.data?.[0], bb = t?.bounds
        const ok = !!bb && t.volume > 0 && (side || (bb.min[1] < yLow + 0.02 && bb.max[1] > yTop - 0.02))
        return {label: h, got: bb ? `set in from y ${bb.min[1].toFixed(3)} to ${bb.max[1].toFixed(3)} m` : 'not touching', want: `reaches ${yLow.toFixed(3)} and ${yTop.toFixed(3)}`, ok}
    }))
    if (side) {
        // lying: on the belly's lowest line and the toe; turn about x so that line is level, then down to the ground
        const ys = T.out.map(([r, y]) => [r, y]), belly = ys.reduce((m, p) => p[0] > m[0] ? p : m), toe = ys[0]
        const tilt = Math.atan2(belly[0] - toe[0], belly[1] - toe[1]) // the line's angle from the axis
        const ang = Math.PI / 2 - tilt // the axis' turn from upright, toe down
        b.run({op: 'transform', object: parts, angle: -ang, axis: 'x', pivot: [0, 0, 0]})
        b.run({op: 'applyTransform', object: parts}) // bake the turn: a turned object's bounds are its turned local box until then
        // the contact line's height after the turn: a point (r on the low side, y) goes to height y cos(ang) - r sin(ang)
        const h = Math.min(...out.map(([r, y]) => y * Math.cos(ang) - r * Math.sin(ang))) // the profile as built (a vertex on -z: seg is a multiple of 4)
        // and centred along the ground: the body's z range after the turn is -y sin + or - r cos
        const zs = out.flatMap(([r, y]) => [-y * Math.sin(ang) - r * Math.cos(ang), -y * Math.sin(ang) + r * Math.cos(ang)])
        const zc = (Math.min(...zs) + Math.max(...zs)) / 2
        b.run({op: 'transform', object: parts, move: [0, -h, -zc]})
        probe(b, 'lying: nothing under the ground', [-0.5, -0.2, -1.5], [0.5, -0.0005, 1.5])
        probe(b, 'lying: it rests on the ground', [-0.5, -0.0005, -1.5], [0.5, 0.002, 1.5], {clear: false})
        finishProbes(b)
    } else {
        b.envelope([Math.max(T.belly, 2 * Math.max(...hp.map(([r]) => r)) + ht), T.height, T.belly], 2 * MM)
        b.sectionWidth(`belly ${T.belly} m across`, 'body', T.bellyY, 'z', T.belly, 2 * MM)
        b.sectionWidth(`rim ${T.rim} m across`, 'body', T.rimY, 'z', T.rim, 2 * MM)
        b.landmark(`height ${T.height} m`, 'body', 'max', 'y', T.height)
    }
    b.verify(`capacity to the brim ${T.capacity.map(v => v.toFixed(1)).join(' to ')} L (from the inside profile)`, [], () => ({got: `${cap.toFixed(1)} L`, want: T.capacity.map(v => v.toFixed(1)).join(' to '), ok: cap >= T.capacity[0] && cap <= T.capacity[1]}))
    b.budget([3500, 1100, 650][lod])
    return b
}
