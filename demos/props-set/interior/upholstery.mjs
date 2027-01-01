/**
 * Upholstery (interior-set.spec.md 0.5): loose cushions, mattresses and pillows as subdivision cages, a box cage of the
 * cushion's size with its top and bottom panels crowned, the boxing seams creased (they stay sharp feature lines, the
 * panels between them tensioned and smooth), a slight waist on the boxing, then Catmull-Clark (the kernel's `subsurf`,
 * applied). Piping: a round cord along each seam, on the seam's limit curve, half sunk in it.
 *
 * The seam is a fully creased closed edge loop, so its limit curve is the uniform cubic B-spline of its cage points
 * (Catmull-Clark's crease rule): `seamCurve` samples that curve, so the piping sits on the seam the subdivision makes.
 */
import {MM} from '../lib.mjs'
import {cage} from './cage.mjs'

/** stations from -h to h: the ends, a support line `r` in from each, `n` equal spans between */
function stations(h, r, n) {
    const s = [-h, -h + r]
    for (let i = 1; i < n; i++) s.push(-h + r + (2 * h - 2 * r) * i / n)
    s.push(h - r, h)
    return s
}

/**
 * The cage of a cushion w (x) by t (y) by d (z), centred on `c`: crown on the top (and `crownBottom` on the bottom)
 * with a falloff of power `p` (2 a pillow, 4 a firm seat), the boxing's waist `waist` in at mid-height, plan support
 * lines `r` in from the edges. Returns V, F, the two seam loops (vertex indices, in order) and the crease pairs.
 */
export function cushionCage({w, t, d, crown = 0, crownBottom = 0, p = 4, waist = 3 * MM, r = 25 * MM, n = 4, m, c = [0, 0, 0], taper, rotate}) {
    const xs = stations(w / 2, r, n), zs = stations(d / 2, r, m ?? Math.max(2, Math.round(n * d / w)))
    const NX = xs.length, NZ = zs.length
    const V = [], F = []
    const g = (x, z) => Math.max(0, 1 - Math.abs(2 * x / w) ** p) * Math.max(0, 1 - Math.abs(2 * z / d) ** p)
    const grid = (sign, cr) => {
        const base = V.length
        for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) V.push([xs[i], sign * (t / 2 + cr * g(xs[i], zs[k])), zs[k]])
        return (i, k) => base + i * NZ + k
    }
    const top = grid(1, crown), bot = grid(-1, crownBottom)
    for (let i = 0; i < NX - 1; i++) for (let k = 0; k < NZ - 1; k++) {
        F.push([top(i, k), top(i, k + 1), top(i + 1, k + 1), top(i + 1, k)])
        F.push([bot(i, k), bot(i + 1, k), bot(i + 1, k + 1), bot(i, k + 1)])
    }
    // the boundary ring of a grid, in order round the panel
    const ring = []
    for (let i = 0; i < NX - 1; i++) ring.push([i, 0])
    for (let k = 0; k < NZ - 1; k++) ring.push([NX - 1, k])
    for (let i = NX - 1; i > 0; i--) ring.push([i, NZ - 1])
    for (let k = NZ - 1; k > 0; k--) ring.push([0, k])
    const seamTop = ring.map(([i, k]) => top(i, k)), seamBot = ring.map(([i, k]) => bot(i, k))
    // the waist ring at mid-height, each point pulled in along its outward direction
    const mid = ring.map(([i, k]) => {
        const x = xs[i], z = zs[k]
        const ox = i === 0 ? -1 : i === NX - 1 ? 1 : 0, oz = k === 0 ? -1 : k === NZ - 1 ? 1 : 0
        V.push([x - ox * waist, 0, z - oz * waist])
        return V.length - 1
    })
    const L = ring.length
    for (let j = 0; j < L; j++) {
        const j1 = (j + 1) % L
        F.push([seamTop[j], seamTop[j1], mid[j1], mid[j]])
        F.push([mid[j], mid[j1], seamBot[j1], seamBot[j]])
    }
    // wind every face outward (the cage is convex enough: face normal against centre-to-face)
    for (let f = 0; f < F.length; f++) {
        const P = F[f].map(i => V[i]), ctr = [0, 1, 2].map(k => P.reduce((s, q) => s + q[k], 0) / P.length)
        const a = P[0], bb = P[1], cc = P[2]
        const u = [0, 1, 2].map(k => bb[k] - a[k]), v = [0, 1, 2].map(k => cc[k] - a[k])
        const nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        if (nrm[0] * ctr[0] + nrm[1] * ctr[1] + nrm[2] * ctr[2] < 0) F[f] = [...F[f]].reverse()
    }
    // a plan taper (a seat narrower at the back): x scaled by the width at that z, wBack at -d/2 to w at +d/2
    if (taper) for (const v of V) v[0] *= (taper + (w - taper) * (v[2] + d / 2) / d) / w
    // a turn: `rotate` is a 3 x 3 matrix (rows), applied about the cushion's centre before it is moved to c
    if (rotate) for (const v of V) { const [a, bb, cc] = v; for (let k = 0; k < 3; k++) v[k] = rotate[k][0] * a + rotate[k][1] * bb + rotate[k][2] * cc }
    for (const v of V) for (let k = 0; k < 3; k++) v[k] += c[k]
    const pairs = loop => loop.map((a, j) => [a, loop[(j + 1) % loop.length]])
    return {V, F, seams: [seamTop, seamBot], crease: [...pairs(seamTop), ...pairs(seamBot)], top: {at: top, NX, NZ}}
}

/** the limit curve of a fully creased closed loop: the uniform cubic B-spline of its points, `s` samples per span */
export function seamCurve(V, loop, s = 4) {
    const P = loop.map(i => V[i]), L = P.length, out = []
    for (let j = 0; j < L; j++) {
        const p0 = P[(j - 1 + L) % L], p1 = P[j], p2 = P[(j + 1) % L], p3 = P[(j + 2) % L]
        for (let q = 0; q < s; q++) {
            const u = q / s, b0 = (1 - u) ** 3 / 6, b1 = (3 * u ** 3 - 6 * u ** 2 + 4) / 6, b2 = (-3 * u ** 3 + 3 * u ** 2 + 3 * u + 1) / 6, b3 = u ** 3 / 6
            out.push([0, 1, 2].map(k => b0 * p0[k] + b1 * p1[k] + b2 * p2[k] + b3 * p3[k]))
        }
    }
    return out
}

/** a cushion part: the cage subdivided `levels` times (applied) */
export function cushion(b, name, slot, o, {levels = 2} = {}) {
    const cg = cushionCage(o)
    cage(b, name, cg.V, cg.F, {crease: cg.crease, levels})
    b.add(name, slot)
    b.smooth.set(name, 60) // a soft surface: smooth across the subdivided faces; the creased seam is a real fold
    return cg
}

/**
 * Piping: a round cord of radius r on a seam's limit curve, its centre on the seam edge, so it is sunk at most r in the
 * cushion (allowOverlap with the depth); a measured check holds the part inside to a quarter (a square edge) to a half.
 */
export function piping(b, name, slot, cushionName, V, loop, {r = 3 * MM, steps = 8, samples = 3} = {}) {
    const path = seamCurve(V, loop, samples)
    b.run({op: 'sweep', name, path, radius: r, steps, closed: true})
    b.add(name, slot)
    b.smooth.set(name, 50)
    b.allowOverlap(name, cushionName, `piping half sunk in the seam (${(r / MM).toFixed(0)} mm)`)
    b.verify(`${name}: centred on the seam, sunk at most its ${(r / MM).toFixed(0)} mm radius in ${cushionName} (20-55% of the cord inside)`, [
        {op: 'duplicate', object: name, name: `__pp-${name}`},
        {op: 'boolean', object: `__pp-${name}`, with: cushionName, operation: 'INTERSECT', cutters: 'keep'},
        {op: 'measure', mode: 'topology', object: [`__pp-${name}`, name]},
        {op: 'delete', object: `__pp-${name}`},
    ], res => {
        const d = Object.fromEntries((res[2]?.data ?? []).map(o => [o.name, o.volume]))
        const f = (d[`__pp-${name}`] ?? 0) / (d[name] || 1)
        return {got: `${(f * 100).toFixed(0)}% of the cord inside`, want: '20-55%', ok: f <= 0.55 && f > 0.2}
    })
    return name
}

/**
 * The highest point of a cushion's top panel on its limit surface: Catmull-Clark's limit of each regular interior
 * vertex of the top grid, (16 v + 4 x its edge neighbours + its diagonal neighbours) / 36, the largest y. Used to lay
 * a pillow on a crowned mattress without guessing.
 */
export function topLimitMax(cg) {
    const {V, top} = cg
    let best = -Infinity
    for (let i = 1; i < top.NX - 1; i++) for (let k = 1; k < top.NZ - 1; k++) {
        const y = (16 * V[top.at(i, k)][1] + 4 * (V[top.at(i - 1, k)][1] + V[top.at(i + 1, k)][1] + V[top.at(i, k - 1)][1] + V[top.at(i, k + 1)][1])
            + V[top.at(i - 1, k - 1)][1] + V[top.at(i + 1, k - 1)][1] + V[top.at(i - 1, k + 1)][1] + V[top.at(i + 1, k + 1)][1]) / 36
        best = Math.max(best, y)
    }
    return best
}
