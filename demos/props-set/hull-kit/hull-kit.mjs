/**
 * hull-kit: the boats set's hull loft (boats-set.spec.md 0.2), shared by every craft. No model lives here.
 *
 * A hull is lofted from a table of offsets, never sculpted:
 * 1. each table station gives a half-section: the rabbet (or keel) point, the buttocks' heights, the waterlines' half-
 *    breadths, the chine, the sheer; ordered from the keel to the sheer by their angle seen from the centreline at sheer
 *    height (a crossing polyline throws);
 * 2. a centripetal Catmull-Rom through the ordered points (lib `spline`), resampled to N points by girth; the feature
 *    points (rabbet, chine, sheer) stay exact vertex rows, so every station has the same N and the rows line up;
 * 3. ahead of the first station (and abaft the last on a double-ender) the sections run from the stem's rabbet line up
 *    to the sheer, both digitised from the lines sheet's sheer plan at its scale (offsets.mjs); their shape is the
 *    nearest table station's, mapped onto those end points (chosen: no table gives sections there);
 * 4. each girth row runs through the stations as monotone cubics x(z), y(z) (Fritsch-Carlson, no overshoot), sampled
 *    `per` times a span, so every table station is a column of the grid and the loft passes through every offset;
 * 5. the shell: the outer skin, an inner skin offset by the plank, the rim at the sheer, the edges on the keel's and
 *    stem's sides (x = the rabbet's half-breadth) and the transom's face: one closed solid a side.
 *
 * Units: offsets in feet as the tables give them, converted at the end; the model frame is metres, y up, bow +z,
 * port +x, y = 0 the design waterline, z = 0 the middle of the shell's length.
 */
import {spline} from '../lib.mjs'
import {Mesh, grid, outward, add, sub, mul, norm, cross, dot, len} from './mesh.mjs'

export const FT = 0.3048, INCH = 0.0254

/** "1-8-4+" (feet-inches-eighths, + adds a sixteenth, a leading - is below the datum) to feet */
export function fi(s) {
    if (s === null || s === undefined || s === '' || s === '-') return null
    let t = String(s).trim(), neg = false
    if (t.startsWith('-')) { neg = true; t = t.slice(1) }
    const plus = t.endsWith('+'); if (plus) t = t.slice(0, -1)
    const [f, i, e] = t.split('-').map(Number)
    const v = f + (i + (e + (plus ? 0.5 : 0)) / 8) / 12
    return neg ? -v : v
}
/** Steel's "11-2¾" (feet-inches with ¼ ½ ¾ ⅛ fractions) to feet */
export function steel(s) {
    if (s === null || s === undefined || s === '') return null
    const fr = {'¼': 0.25, '½': 0.5, '¾': 0.75, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875}
    let t = String(s).trim(), add = 0
    for (const [k, v] of Object.entries(fr)) if (t.endsWith(k)) { add = v; t = t.slice(0, -1) }
    const [f, i] = t.split('-').map(Number)
    return f + (i + add) / 12
}

// ---------------------------------------------------------------- 1D curves
/** Fritsch-Carlson monotone cubic through (xs, ys), xs increasing: a function of x (clamped at the ends) */
export function pchip(xs, ys) {
    const n = xs.length, h = [], d = [], m = new Array(n).fill(0)
    for (let i = 0; i + 1 < n; i++) { h.push(xs[i + 1] - xs[i]); d.push((ys[i + 1] - ys[i]) / h[i]) }
    if (n === 2) { m[0] = m[1] = d[0] } else {
        for (let i = 1; i + 1 < n; i++) {
            if (d[i - 1] * d[i] <= 0) m[i] = 0
            else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]) }
        }
        m[0] = ((2 * h[0] + h[1]) * d[0] - h[0] * d[1]) / (h[0] + h[1]); if (Math.sign(m[0]) !== Math.sign(d[0])) m[0] = 0
        else if (Math.sign(d[0]) !== Math.sign(d[1]) && Math.abs(m[0]) > Math.abs(3 * d[0])) m[0] = 3 * d[0]
        const k = n - 1
        m[k] = ((2 * h[k - 1] + h[k - 2]) * d[k - 1] - h[k - 1] * d[k - 2]) / (h[k - 1] + h[k - 2]); if (Math.sign(m[k]) !== Math.sign(d[k - 1])) m[k] = 0
        else if (Math.sign(d[k - 1]) !== Math.sign(d[k - 2]) && Math.abs(m[k]) > Math.abs(3 * d[k - 1])) m[k] = 3 * d[k - 1]
    }
    return x => {
        if (x <= xs[0]) return ys[0] + m[0] * (x - xs[0]) * 0
        if (x >= xs[n - 1]) return ys[n - 1]
        let i = 0; while (i + 2 < n && x > xs[i + 1]) i++
        const t = (x - xs[i]) / h[i], t2 = t * t, t3 = t2 * t
        return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1]
    }
}
/** Drop the outliers of a digitised curve ([a, b] points sorted on a): a point off the line through its neighbours by more than tol */
export function clean(pts, tol = 0.03) {
    let p = [...pts]
    for (let pass = 0; pass < 3; pass++) {
        p = p.filter((q, i) => {
            if (i === 0 || i === p.length - 1) return true
            const a = p[i - 1], c = p[i + 1], t = (q[1] - a[1]) / ((c[1] - a[1]) || 1e-9)
            const mid = a[0] + (c[0] - a[0]) * t
            return Math.abs(q[0] - mid) <= tol
        })
    }
    return p
}
/** Linear interpolation of a polyline [[t, v]] (sorted on t) at t */
export function lin(pts, t) {
    if (t <= pts[0][0]) return pts[0][1]
    for (let i = 0; i + 1 < pts.length; i++) if (t <= pts[i + 1][0]) { const k = (t - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k }
    return pts.at(-1)[1]
}

// ---------------------------------------------------------------- sections
/**
 * Order a station's half-section points from the keel to the sheer: by the angle seen from the centreline point at
 * sheer height (0 straight down, 90° out at the sheer). `pts`: [{x, y, tag}] with exactly one tag 'sheer'.
 */
export function orderSection(pts) {
    const sh = pts.find(p => p.tag === 'sheer')
    const ang = p => Math.atan2(p.x, sh.y - p.y + 1e-9)
    const out = [...pts].sort((a, b) => ang(a) - ang(b))
    // drop near-duplicates (a waterline and a buttock reading the same spot within 1/16 in)
    return out.filter((p, i) => i === 0 || Math.hypot(p.x - out[i - 1].x, p.y - out[i - 1].y) > 1 / 16 / 12 || p.tag)
}

/** A polyline's cumulative lengths */
const cum = P => { const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(...P[i].map((v, k) => v - P[i - 1][k]))); return s }
/** Resample a dense polyline to n points evenly by length (ends kept) */
export function resample(P, n) {
    const s = cum(P), L = s.at(-1), out = []
    for (let k = 0; k < n; k++) {
        const t = L * k / (n - 1)
        let i = 0; while (i + 2 < s.length && s[i + 1] < t) i++
        const f = (t - s[i]) / ((s[i + 1] - s[i]) || 1e-12)
        out.push(P[i].map((v, c) => v + (P[i + 1][c] - v) * f))
    }
    return out
}

/**
 * Fit a section: ordered points [{x, y, tag}] → [[x, y]] of exactly sum(counts) points, a centripetal Catmull-Rom through
 * the points, split at the feature points named in `breaks` (e.g. ['chine']): each piece is resampled by girth to its
 * count (+1 shared), so a chine stays a crease and a vertex row.
 */
export function fitSection(ordered, counts, breaks = [], {snapAll = false, insert = false, nearEnd: nearK = 1.0} = {}) {
    const pieces = [[]]
    for (const p of ordered) { pieces.at(-1).push([p.x, p.y]); if (breaks.includes(p.tag)) pieces.push([[p.x, p.y]]) }
    if (pieces.length !== counts.length) throw new Error(`fitSection: ${pieces.length} pieces for ${counts.length} counts`)
    const out = []
    pieces.forEach((pc, i) => {
        const dense = pc.length >= 3 ? spline(pc.map(([x, y]) => [x, y, 0]), 16).map(([x, y]) => [x, y]) : pc
        if (insert && pc.length > 2) { // (insert: every table point a vertex, the piece's count shared between the spans
            // between them by girth, each span resampled evenly: table points too close for snapAll's even spacing)
            const cum = [0]; for (let k = 1; k < dense.length; k++) cum.push(cum[k - 1] + Math.hypot(dense[k][0] - dense[k - 1][0], dense[k][1] - dense[k - 1][1]))
            const at = pc.map(q => { let best = 0, bd = Infinity; dense.forEach((d, k) => { const e = Math.hypot(d[0] - q[0], d[1] - q[1]); if (e < bd) { bd = e; best = k } }); return cum[best] })
            at[0] = 0; at[at.length - 1] = cum.at(-1)
            const spans = at.length - 1; if (counts[i] < spans) throw new Error(`fitSection: ${spans} spans for ${counts[i]} segments: more points in its piece`)
            const n = at.slice(1).map((g, k) => Math.max(1, Math.round(counts[i] * (g - at[k]) / cum.at(-1))))
            while (n.reduce((a, c) => a + c, 0) > counts[i]) { let k = n.indexOf(Math.max(...n)); n[k]-- }
            while (n.reduce((a, c) => a + c, 0) < counts[i]) { const per = n.map((c, k) => (at[k + 1] - at[k]) / c); n[per.indexOf(Math.max(...per))]++ }
            const lin_ = g => { let k = 1; while (k + 1 < cum.length && cum[k] < g) k++; const f = (g - cum[k - 1]) / ((cum[k] - cum[k - 1]) || 1e-12); return [dense[k - 1][0] + (dense[k][0] - dense[k - 1][0]) * f, dense[k - 1][1] + (dense[k][1] - dense[k - 1][1]) * f] }
            const r = [[pc[0][0], pc[0][1]]]
            n.forEach((c, k) => { for (let j = 1; j <= c; j++) r.push(j === c ? [pc[k + 1][0], pc[k + 1][1]] : lin_(at[k] + (at[k + 1] - at[k]) * j / c)) })
            out.push(...(i === 0 ? r : r.slice(1))); return
        }
        const r = resample(dense, counts[i] + 1)
        // an offset next to a piece's end (a chine's hook just inside it) takes the vertex next to that end, so the chord
        // from the end does not cut across it; elsewhere the girth spacing keeps the chord's sag under a millimetre
        const taken = new Set([0, r.length - 1]), sp = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1])
        // (snapAll: every table point takes its nearest vertex, where the girth spacing's chords would sag more than
        // the table's tolerance: a big ship's long pieces)
        const nearEnd = q => snapAll || [pc[0], pc.at(-1)].some(e => Math.hypot(q[0] - e[0], q[1] - e[1]) < nearK * sp)
        for (const q of pc.slice(1, -1).filter(nearEnd)) {
            let best = -1, bd = Infinity
            for (let k = 1; k < r.length - 1; k++) { if (taken.has(k)) continue; const d = Math.hypot(r[k][0] - q[0], r[k][1] - q[1]); if (d < bd) { bd = d; best = k } }
            if (best > 0 && bd < 0.5 * Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]) * 1.5) { r[best] = [q[0], q[1]]; taken.add(best) }
            else if (snapAll) throw new Error(`fitSection: a table point (${q[0].toFixed(2)}, ${q[1].toFixed(2)}) has no free vertex near it: more points in its piece`)
        }
        out.push(...(i === 0 ? r : r.slice(1)))
    })
    return out
}

/** Map a section shape onto new end points: an affine map taking the shape's first and last points to a and b (2D) */
export function mapSection(shape, a, b) {
    const s0 = shape[0], s1 = shape.at(-1)
    const sx = (b[0] - a[0]) / ((s1[0] - s0[0]) || 1e-9), sy = (b[1] - a[1]) / ((s1[1] - s0[1]) || 1e-9)
    return shape.map(([x, y]) => [a[0] + (x - s0[0]) * sx, a[1] + (y - s0[1]) * sy])
}

// ---------------------------------------------------------------- the loft
/**
 * Loft the outer skin: `cols` is [{z, sec: [[x, y]] (N points, keel to sheer), table: bool}] sorted by z (any order of
 * bow/stern); each girth row is a centripetal Catmull-Rom through the columns in (x, y, z) sampled `per` times a span
 * (the table columns are kept exactly). Returns rows[i][k] = [x, y, z] (feet), i along the girth, k along the length.
 */
export function loftRows(cols, per) {
    const N = cols[0].sec.length, zs = cols.map(c => c.z)
    // z sampled `per` times a span; x and y each a monotone cubic of z (Fritsch-Carlson: no overshoot between the
    // columns, so the loft adds no hump or hollow of its own; craft.md)
    const zq = [zs[0]]
    for (let k = 0; k + 1 < zs.length; k++) for (let j = 1; j <= per; j++) zq.push(zs[k] + (zs[k + 1] - zs[k]) * j / per)
    const rows = []
    for (let i = 0; i < N; i++) {
        const fx = pchip(zs, cols.map(c => c.sec[i][0])), fy = pchip(zs, cols.map(c => c.sec[i][1]))
        rows.push(zq.map(z => [fx(z), fy(z), z]))
    }
    return rows
}

/**
 * A half shell (one side, +x) as a closed solid: the outer grid rows[i][k] (girth i, length k), an inner skin offset
 * inward by `t` (along each section's 2D normal), the edge at the keel (i = 0) on the keel's side (x = the rabbet's
 * half-breadth at that column, or a fixed xEdge), the rim at the sheer, the ends closed flat. Mirror with `side` -1.
 * Returns the mesh, the inner skin, and edgeTop[k]: the highest point of the plank's edge on the keel's side.
 */
export function halfShell(rows, t, xEdge, side = 1, outerRows = null) {
    const N = rows.length, K = rows[0].length
    const inner = rows.map(r => r.map(p => [...p]))
    const edgeTop = []
    for (let k = 0; k < K; k++) {
        // the keel's (or stem's) side at this column: the outer skin's first point (the rabbet), or a given plane
        const xe = xEdge === null || xEdge === undefined ? rows[0][k][0] : xEdge
        for (let i = 0; i < N; i++) {
            const a = rows[Math.max(0, i - 1)][k], c = rows[Math.min(N - 1, i + 1)][k]
            const tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1
            const nx = -ty / l, ny = tx / l // the tangent (keel to sheer) turned +90°: up at the bottom, in at the sides
            // the inner skin never passes inside the keel's side (where a narrow section's offset would cross it, the
            // plank's inner face is cut to the keel or stem: it lies on that face)
            inner[i][k] = [Math.max(xe, rows[i][k][0] + nx * t), rows[i][k][1] + ny * t, rows[i][k][2]]
        }
        // the keel edge: the inner point slid along the inner skin's first span onto x = xe
        const p0 = inner[0][k], p1 = inner[1][k]
        if (Math.abs(p1[0] - p0[0]) > 1e-9 && p0[0] > xe + 1e-9) { const f = (xe - p0[0]) / (p1[0] - p0[0]); inner[0][k] = [xe, p0[1] + (p1[1] - p0[1]) * f, p0[2]] }
        else inner[0][k] = [xe, p0[1], p0[2]]
        // the rim at the sheer is cut level: the inner top point slid down its skin to the outer top's height
        { const q1 = inner[N - 1][k], q0 = inner[N - 2][k], yT = rows[N - 1][k][1]
          if (q1[1] > yT && q0[1] < yT) { const f = (yT - q0[1]) / (q1[1] - q0[1]); inner[N - 1][k] = [q0[0] + (q1[0] - q0[0]) * f, yT, q1[2]] }
          else if (q1[1] > yT && q0[1] >= yT) {
              // (a flared top: the inner skin's offset rises over the outer top for several rows; the highest row under it is
              // slid to the top's height and the rows over it laid along the level rim toward the outer top, in order)
              let i0 = N - 2; while (i0 > 0 && inner[i0][k][1] >= yT) i0--
              const a = inner[i0][k], c = inner[i0 + 1][k], f = (yT - a[1]) / ((c[1] - a[1]) || 1e-12), S = [a[0] + (c[0] - a[0]) * f, yT, c[2]], po = rows[N - 1][k]
              inner[i0 + 1][k] = S
              for (let j = i0 + 2; j < N; j++) { const e = 0.02 * (j - i0 - 1); inner[j][k] = [S[0] + (po[0] - S[0]) * e, yT, S[2]] } } }
        let top = inner[0][k][1]
        for (let i = 0; i < N; i++) if (inner[i][k][0] <= xe + 1e-9) top = Math.max(top, inner[i][k][1])
        edgeTop.push(top)
    }
    // the loop round the section at each k: outer from the keel to the sheer (outerRows: the same skin with seams'
    // grooves in it, the inner skin from the plain one), inner back down
    const rings = [], outer = outerRows ?? rows
    for (let k = 0; k < K; k++) {
        const ring = []
        for (let i = 0; i < outer.length; i++) ring.push(outer[i][k])
        for (let i = N - 1; i >= 0; i--) ring.push(inner[i][k])
        rings.push(ring.map(([x, y, z]) => [side * x, y, z]))
    }
    return {mesh: outward(grid(rings, {closed: true, capStart: true, capEnd: true})), inner, edgeTop}
}

/**
 * Carvel seams as grooves in the outer skin: the girth from row iFrom to row iTo lined off in nStr equal strakes at every
 * column (the boatbuilder's lining-off), each of the nStr - 1 seams a groove w wide and d deep (its walls along the
 * section's normal). Returns {rows: the outer rows with the grooves' rows put in, frames: [seam][column] {p, t, n} (the
 * seam's point, the girth direction up the skin and the outward normal, in the section's x, y)}.
 */
export function grooveRows(rows, iFrom, iTo, nStr, w, d, kRef = null) {
    const K = rows[0].length, frames = Array.from({length: nStr - 1}, () => [])
    const girthOf = k => { const g = [0]; for (let i = iFrom + 1; i <= iTo; i++) g.push(g.at(-1) + Math.hypot(rows[i][k][0] - rows[i - 1][k][0], rows[i][k][1] - rows[i - 1][k][1])); return g }
    // each seam takes the place of one row, the same row at every column (the one nearest it at column kRef), so the
    // grooves run along the grid; a neighbouring row nearer the groove than 0.5 mm is slid along the skin clear of it
    const gR = girthOf(kRef ?? Math.floor(K / 2)), take = []
    for (let j = 1; j < nStr; j++) { const f = gR.at(-1) * j / nStr; let best = 1; for (let i = 1; i < gR.length - 1; i++) if (Math.abs(gR[i] - f) < Math.abs(gR[best] - f)) best = i; take.push(iFrom + best) }
    if (new Set(take).size !== take.length) throw new Error('grooveRows: two seams on one row (more rows needed)')
    const cols = []
    for (let k = 0; k < K; k++) {
        const sec = rows.map(r => r[k]), g = girthOf(k)
        const at = f => { let i = 1; while (i < g.length - 1 && g[i] < f) i++
            const a = sec[iFrom + i - 1], c = sec[iFrom + i], u = Math.max(0, Math.min(1, (f - g[i - 1]) / ((g[i] - g[i - 1]) || 1))), tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1
            return {p: [a[0] + tx * u, a[1] + ty * u, a[2] + (c[2] - a[2]) * u], t: [tx / l, ty / l], n: [ty / l, -tx / l]} }
        const out = sec.map(p => [p])
        take.forEach((i, j) => { const f = g.at(-1) * (j + 1) / nStr, fr = at(f); frames[j].push(fr)
            const q = (u, v) => [fr.p[0] + fr.t[0] * u + fr.n[0] * v, fr.p[1] + fr.t[1] * u + fr.n[1] * v, fr.p[2]]
            out[i] = [q(-w / 2, 0), q(-w / 2, -d), q(w / 2, -d), q(w / 2, 0)]
            const lo = f - w / 2 - 0.5e-3, hi = f + w / 2 + 0.5e-3
            if (g[i - 1 - iFrom] > lo) out[i - 1] = [at(lo).p]
            if (g[i + 1 - iFrom] < hi) out[i + 1] = [at(hi).p]
        })
        cols.push(out.flat())
    }
    const n = cols[0].length
    return {rows: Array.from({length: n}, (_, i) => cols.map(c => c[i])), frames}
}

/** The outer volume of the hull (both sides, capped flat across the sheer and across the keel at the rabbet): a closed mesh */
export function outerSolid(rows) {
    const N = rows.length, K = rows[0].length
    const rings = []
    for (let k = 0; k < K; k++) {
        const ring = []
        for (let i = 0; i < N; i++) ring.push(rows[i][k])
        for (let i = N - 1; i >= 0; i--) ring.push([-rows[i][k][0], rows[i][k][1], rows[i][k][2]])
        rings.push(ring)
    }
    return outward(grid(rings, {closed: true, capStart: true, capEnd: true}))
}

/** The volume of a closed mesh below the plane y = 0 (clip each triangle; the cap on the plane adds nothing about the origin) */
export function volumeBelow(m, y0 = 0) {
    let v = 0
    const tet = (a, b, c) => dot(a, cross(b, c)) / 6
    for (const f of m.F) for (let j = 1; j + 1 < f.length; j++) {
        const T = [m.V[f[0]], m.V[f[j]], m.V[f[j + 1]]].map(p => [p[0], p[1] - y0, p[2]])
        const poly = clipBelow(T)
        for (let q = 1; q + 1 < poly.length; q++) v += tet(poly[0], poly[q], poly[q + 1])
    }
    return v
}
function clipBelow(T) {
    const out = []
    for (let i = 0; i < T.length; i++) {
        const a = T[i], b = T[(i + 1) % T.length]
        if (a[1] <= 0) out.push(a)
        if ((a[1] < 0) !== (b[1] < 0) && a[1] !== b[1]) { const t = a[1] / (a[1] - b[1]); out.push([a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t]) }
    }
    return out
}

/** The waterplane at y: its length and breadth from the outer skin rows (feet or metres, as given) */
export function waterplane(rows, y) {
    let zmin = Infinity, zmax = -Infinity, bmax = 0
    const K = rows[0].length, N = rows.length
    for (let k = 0; k < K; k++) for (let i = 0; i + 1 < N; i++) {
        const a = rows[i][k], c = rows[i + 1][k]
        if ((a[1] - y) * (c[1] - y) <= 0 && a[1] !== c[1]) {
            const f = (y - a[1]) / (c[1] - a[1]), x = a[0] + (c[0] - a[0]) * f
            zmin = Math.min(zmin, a[2]); zmax = Math.max(zmax, a[2]); bmax = Math.max(bmax, 2 * x)
        }
    }
    return {L: zmax - zmin, B: bmax}
}

/**
 * Count the inflections of a sampled curve v(t) in the middle body, t from lo to hi (fairness: 0 there). The middle's
 * dominant curvature sign is the reference; a run of the other sign counts when the curve departs from the chord across
 * that run by more than `minSag` (the table's own resolution, 1/16 in: a reversal finer than the data is not in it).
 */
export function inflections(ts, vs, lo, hi, minSag = 1 / 16 / 12, normals = null) {
    const n = ts.length
    const c = ts.map((_, i) => i === 0 || i === n - 1 ? 0 : (vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i]) - (vs[i] - vs[i - 1]) / (ts[i] - ts[i - 1]))
    const mid = ts.map((t, i) => t >= lo && t <= hi && i > 0 && i < n - 1)
    const dom = Math.sign(c.reduce((s, v, i) => s + (mid[i] ? v : 0), 0)) || -1
    let count = 0
    const runs = []
    for (let i = 0; i < n; i++) {
        if (!mid[i] || Math.sign(c[i]) !== -dom) continue
        let j = i; while (j + 1 < n && mid[j + 1] && Math.sign(c[j + 1]) === -dom) j++
        const a = Math.max(0, i - 1), b = Math.min(n - 1, j + 1)
        let sag = 0
        for (let k = a; k <= b; k++) { const ch = vs[a] + (vs[b] - vs[a]) * (ts[k] - ts[a]) / ((ts[b] - ts[a]) || 1e-9); sag = Math.max(sag, Math.abs(vs[k] - ch) * (normals ? normals[k] : 1)) }
        if (sag > minSag) { count++; runs.push([ts[i], ts[j], sag]) }
        i = j
    }
    inflections.last = runs
    return count
}

/**
 * Fair a table row (a waterline's half-breadths or a buttock's heights along the stations): where a station's second
 * difference has the other sign from the middle body's, nudge it and its neighbours, each by at most `tol` from the
 * table. Returns the faired values and the changes [{s, from, to}] (feet).
 */
export function fairRow(zs, vs, tol, lo, hi) {
    const v = [...vs], idx = vs.map((x, i) => (x !== null && x !== undefined) ? i : -1).filter(i => i >= 0)
    if (idx.length < 5) return {v, changes: []}
    const d2 = k => { const [a, b, c] = [idx[k - 1], idx[k], idx[k + 1]]; return ((v[c] - v[b]) / (zs[c] - zs[b]) - (v[b] - v[a]) / (zs[b] - zs[a])) / ((zs[c] - zs[a]) / 2) }
    const inMid = k => zs[idx[k]] >= lo && zs[idx[k]] <= hi
    const ks = idx.map((_, k) => k).filter(k => k > 0 && k < idx.length - 1 && inMid(k))
    const dom = Math.sign(ks.reduce((s, k) => s + d2(k), 0)) || -1
    for (let pass = 0; pass < 60; pass++) {
        let any = false
        for (const k of ks) {
            const e = d2(k)
            if (Math.sign(e) !== -dom || Math.abs(e) < 1e-12) continue
            any = true
            const [a, b, c] = [idx[k - 1], idx[k], idx[k + 1]], q = e * (zs[b] - zs[a]) * (zs[c] - zs[b]) / 4
            const clampSet = (i, dv) => { v[i] = Math.max(vs[i] - tol, Math.min(vs[i] + tol, v[i] + dv)) }
            // the middle against the wrong curvature, its neighbours the other way, each within tol of the table
            clampSet(b, q); clampSet(a, -q); clampSet(c, -q)
        }
        if (!any) break
    }
    const changes = idx.filter(i => Math.abs(v[i] - vs[i]) > 1e-9).map(i => ({s: i, from: vs[i], to: v[i]}))
    return {v, changes}
}

/**
 * The middle body of a table hull: the stations where the rabbet (the keel line) lies within 1 in of its lowest, from the
 * first such station to the last (the flat of the keel; the ends rise into the stem and the run), and within the quarter
 * points of the stations' span. Returns [zlo, zhi].
 */
export function middleBody(zs, rabbetYs) {
    const m = Math.min(...rabbetYs), ok = zs.filter((_, i) => rabbetYs[i] <= m + 1 / 12 + 1e-9)
    // and within the quarter points of the stations' span (spec 3: a keel flat to the stems leaves the ends free too)
    const z0 = Math.min(...zs), z1 = Math.max(...zs)
    return [Math.max(Math.min(...ok), z0 + 0.25 * (z1 - z0)), Math.min(Math.max(...ok), z0 + 0.75 * (z1 - z0))]
}

/** Scale a set of feet-rows to metres in the model frame: z' = (zRef - z) FT (bow at +z), y' = (y - yDWL) FT */
export function toModel(rows, zRef, yDWL, flip = true) {
    return rows.map(r => r.map(([x, y, z]) => [x * FT, (y - yDWL) * FT, (flip ? zRef - z : z - zRef) * FT]))
}

/** The probe commands for one offset: a bar 1 mm square along `axis` through (a, b) intersected with `object`; its bounds */
export function probe(name, object, axis, at, from, to) {
    const c = [0, 0, 0], size = [0.001, 0.001, 0.001], ai = {x: 0, y: 1, z: 2}[axis]
    const others = [0, 1, 2].filter(i => i !== ai)
    c[others[0]] = at[0]; c[others[1]] = at[1]; c[ai] = (from + to) / 2; size[ai] = Math.abs(to - from)
    return [{op: 'primitive', type: 'cube', name, width: size[0], height: size[1], depth: size[2], position: c},
        {op: 'boolean', object: name, with: object, operation: 'INTERSECT', cutters: 'keep'},
        {op: 'measure', mode: 'bounds', object: name},
        {op: 'delete', object: name}]
}

export {Mesh, grid, outward, add, sub, mul, norm, cross, dot, len}

// ---------------------------------------------------------------- a HAER table hull (shared by the five HAER craft)
/**
 * The half-sections of a HAER table: per station, the rabbet (or keel) point, the buttocks' heights, the waterlines'
 * half-breadths, the chine and the sheer, ordered and fitted to `counts` points (feet). `t`: the parsed table
 * {z: [], rabbet: [{x, y}], buttocks: [[b, [h | null | [h1, h2]]]], waterlines: [[w, [hb | null]]], chine?: [{x, y}], sheer: [{x, y}]}
 */
export function haerSections(t, counts, breaks = []) {
    return t.z.map((z, s) => {
        const xR = t.rabbet[s].x, pts = [{x: xR, y: t.rabbet[s].y, tag: 'rabbet'}]
        // (a buttock beyond the section's widest half-breadth crosses a rail outside the shell, not the shell: left out)
        const maxHB = Math.max(t.sheer[s].x, ...t.waterlines.map(([, hbs]) => hbs[s] ?? 0), t.chine ? t.chine[s].x : 0)
        for (const [bx, hs] of t.buttocks) { const h = hs[s]; for (const v of (Array.isArray(h) ? h : [h])) if (v !== null && v !== undefined && bx > xR + 1e-6 && bx < maxHB - 1e-6) pts.push({x: bx, y: v}) }
        for (const [w, hbs] of t.waterlines) { const hb = hbs[s]; if (hb !== null && hb !== undefined && hb > xR + 1e-6 && w > t.rabbet[s].y) pts.push({x: hb, y: w}) }
        if (t.chine) pts.push({x: t.chine[s].x, y: t.chine[s].y, tag: 'chine'})
        pts.push({x: t.sheer[s].x, y: t.sheer[s].y, tag: 'sheer'})
        // keep only points below the sheer and above the rabbet (a waterline over the sheer is the next station's)
        const ok = pts.filter(p => p.tag || (p.y < t.sheer[s].y - 1e-6 && p.y > t.rabbet[s].y - 1e-6))
        const ordered = orderSection(ok)
        return {z, table: true, pts: ordered, sec: fitSection(ordered, counts, breaks)}
    })
}

/**
 * The bow's columns ahead of the first table station: at each z (feet, between the stem head and station 1), the section
 * from the stem's rabbet (x = xR, y = rabbetY(z)) to the sheer (sheerHB(z), sheerY(z)), shaped as `shape` (the first
 * station's fitted section).
 */
export function endColumns(zs, shape, xR, rabbetY, sheerY, sheerHB) {
    return zs.map(z => ({z, table: false, sec: mapSection(shape, [xR, rabbetY(z)], [sheerHB(z), sheerY(z)])}))
}

/**
 * Densify a parsed table: between consecutive stations, `per - 1` stations whose every entry (rabbet, sheer, chine, each
 * waterline's half-breadth, each buttock's height) is read off that row's own fair curve along the length (a monotone
 * cubic through the row's offsets: the batten a loftsman bends through them). Rows with a blank either side of a span
 * are left blank in it. The result is lofted station by station, so its waterlines and buttocks are the battens'.
 */
export function densify(t, per) {
    if (per <= 1) return t
    const zq = [t.z[0]]
    for (let k = 0; k + 1 < t.z.length; k++) for (let j = 1; j <= per; j++) zq.push(t.z[k] + (t.z[k + 1] - t.z[k]) * j / per)
    const row = vals => { // a row along the stations (nulls allowed): pchip over each defined run
        const out = zq.map(() => null)
        let i = 0
        while (i < vals.length) {
            if (vals[i] === null || vals[i] === undefined || Array.isArray(vals[i])) { i++; continue }
            let j = i; while (j + 1 < vals.length && vals[j + 1] !== null && vals[j + 1] !== undefined && !Array.isArray(vals[j + 1])) j++
            const zs = t.z.slice(i, j + 1), vs = vals.slice(i, j + 1)
            const f = zs.length >= 2 ? pchip(zs, vs) : () => vs[0]
            zq.forEach((z, q) => { if (z >= zs[0] - 1e-9 && z <= zs.at(-1) + 1e-9) out[q] = zs.length >= 2 ? f(z) : (Math.abs(z - zs[0]) < 1e-9 ? vs[0] : null) })
            i = j + 1
        }
        // a two-valued cell (a buttock crossing a tumbled-home transom twice) stays at its own station only
        vals.forEach((v, s) => { if (Array.isArray(v)) out[s * per] = v })
        return out
    }
    const pt = arr => { const xs = row(arr.map(p => p.x)), ys = row(arr.map(p => p.y)); return zq.map((_, q) => ({x: xs[q], y: ys[q]})) }
    return {...t, z: zq, rabbet: pt(t.rabbet), sheer: pt(t.sheer), ...(t.chine ? {chine: pt(t.chine)} : {}), ...(t.keel ? {keel: pt(t.keel)} : {}),
        buttocks: t.buttocks.map(([b, hs]) => [b, row(hs)]), waterlines: t.waterlines.map(([w, hbs]) => [w, row(hbs)]),
        tableAt: zq.map((_, q) => q % per === 0)}
}

// ---------------------------------------------------------------- parts on a lofted hull (metres, model frame)
/** The section of a grid (rows[i][k] = [x, y, z], k along z, z monotone either way) at any z: [[x, y]] per row */
export function sectionAt(rows, z) {
    const r0 = rows[0], K = r0.length, inc = r0[K - 1][2] > r0[0][2]
    let k = 0
    while (k + 2 < K && (inc ? r0[k + 1][2] < z : r0[k + 1][2] > z)) k++
    return rows.map(r => { const a = r[k], c = r[k + 1], f = (z - a[2]) / ((c[2] - a[2]) || 1e-12); return [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f] })
}
/** The outermost crossing of a section polyline [[x, y]] with height y: {x, nx, ny} (the outward normal there), or null */
export function atHeight(sec, y) {
    let best = null
    for (let i = 0; i + 1 < sec.length; i++) {
        const a = sec[i], c = sec[i + 1]
        if ((a[1] - y) * (c[1] - y) <= 0 && a[1] !== c[1]) {
            const f = (y - a[1]) / (c[1] - a[1]), x = a[0] + (c[0] - a[0]) * f
            const tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty)
            if (!best || x > best.x) best = {x, nx: ty / l, ny: -tx / l} // outward: the tangent (keel to sheer) turned -90°
        }
    }
    return best
}
/**
 * A strip along the outside of the planking (a rub rail, a lifting strake): at each z of `zs`, the skin's point at
 * height yOf(z); a w (along the skin) x h (proud) rectangle, `gap` off the skin; one side (`side` +1 port, -1 starboard).
 */
export function skinStrip(rows, zs, yOf, w, h, gap, side = 1, round = false) {
    const rings = []
    for (const z of zs) {
        const sec = sectionAt(rows, z), p = atHeight(sec, yOf(z))
        if (!p) continue
        const tx = -p.ny, ty = p.nx // along the skin (upward)
        const base = (u, v) => [side * (p.x + p.nx * (gap + v) + tx * u), yOf(z) + p.ny * (gap + v) + ty * u, z]
        const prof = round ? [[-w / 2, 0], [w / 2, 0], [w * 0.35, h * 0.75], [0, h], [-w * 0.35, h * 0.75]] : [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]]
        rings.push(prof.map(([u, v]) => base(u, v)))
    }
    return outward(grid(rings, {closed: true, capStart: true, capEnd: true}))
}
/**
 * A rib (a frame) inside the planking at z: the inner skin's section from the keel edge up to girth row `iTop`, as a band
 * `depth` deep (inward) and `width` along z, `gap` clear of the skin; one side.
 */
export function ribAt(innerRows, z, iTop, width, depth, gap, side = 1, stride = 1) {
    const ring = zz => {
        const full = sectionAt(innerRows, zz).slice(0, iTop + 1)
        const pick = []; for (let i = 0; i < full.length; i += stride) pick.push(i); if (pick.at(-1) !== full.length - 1) pick.push(full.length - 1)
        // where the skin is hollow between two kept points, their chord would cut into the planking: those points are
        // set in by the hollow's depth as well as the gap
        const extra = pick.map(() => 0)
        for (let q = 0; q + 1 < pick.length; q++) {
            const a = full[pick[q]], c = full[pick[q + 1]], tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1
            let sag = 0
            for (let i = pick[q] + 1; i < pick[q + 1]; i++) { const d = ((full[i][0] - a[0]) * ty - (full[i][1] - a[1]) * tx) / l; sag = Math.max(sag, -d) } // > 0: the skin is inside the chord
            extra[q] = Math.max(extra[q], sag); extra[q + 1] = Math.max(extra[q + 1], sag)
        }
        const out = [], inn = []
        pick.forEach((i, q) => {
            const a = full[Math.max(0, i - 1)], c = full[Math.min(full.length - 1, i + 1)], tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1
            const nx = -ty / l, ny = tx / l // inward
            const g = gap + extra[q]
            out.push([side * (full[i][0] + nx * g), full[i][1] + ny * g, zz])
            inn.push([side * (full[i][0] + nx * (g + depth)), full[i][1] + ny * (g + depth), zz])
        })
        return [...out, ...inn.reverse()]
    }
    return outward(grid([ring(z - width / 2), ring(z + width / 2)], {closed: true, capStart: true, capEnd: true}))
}
/** The closed volume inside the inner skins (both sides; capped across the sheer and across the keel), for deck fits */
export function innerSolid(innerRows) { return outerSolid(innerRows) }
