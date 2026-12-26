// A stroke as a spine: the long things drawn along a line (a wall, a road, a train of carts). Pure TypeScript,
// deterministic, unit-tested with the outlines (tests/unit/grammar-draw/outline.test.ts).
//
// The stroke's points → resampled every `step` → (snapped: a wall, a road) each point's tangent labelled with one of
// the ideal directions by the same Viterbi pass as the outlines (an open path, its ends free), each run a straight
// line, the lines intersected at the corners and the corners filleted; (smooth: a train) a Chaikin corner-cutting of
// the resampled points instead. Then the path is cut into modules of a length that divides each straight stretch
// evenly (between corners for a snapped path), each module a frame: its centre, its direction (yaw), its length, its
// index and count, and whether it ends at a corner (where a wall's post or a cart's coupling goes).

import {filletCorner, type P2} from './outline.js'

export interface Module {
    /** the module's centre, world XZ */
    x: number
    z: number
    /** its direction: atan2(dz, dx) of its tangent */
    yaw: number
    /** its length along the path, metres */
    length: number
    /** its place: 0 … count − 1 */
    index: number
    count: number
    /** it starts the path, ends it, or meets a corner at its end */
    first: boolean
    last: boolean
    corner: boolean
}

export interface SpineOptions {
    /** snapped to the ideal directions (walls, roads) or smooth (a train) */
    snap: boolean
    directions: number
    turnCost: number
    fillet: number
    /** the module's length, metres (each stretch's modules are stretched to divide it evenly) */
    module: number
    step: number
}

export const WALL_SPINE: SpineOptions = {snap: true, directions: 8, turnCost: 4.5, fillet: 0, module: 2, step: 0.35}
export const ROAD_SPINE: SpineOptions = {snap: true, directions: 8, turnCost: 4, fillet: 2.5, module: 2, step: 0.35}
export const TRAIN_SPINE: SpineOptions = {snap: false, directions: 8, turnCost: 2, fillet: 0, module: 5, step: 0.5}

/** Points along an open polyline every `step` (its ends kept) */
export function resampleOpen(p: P2[], step: number): P2[] {
    if (p.length < 2) return p.slice()
    let total = 0
    for (let i = 0; i < p.length - 1; i++) total += Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1])
    const n = Math.max(2, Math.round(total / step) + 1)
    const out: P2[] = []
    let i = 0, acc = 0
    for (let k = 0; k < n; k++) {
        const s = k * total / (n - 1)
        while (i < p.length - 2 && acc + Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) < s) { acc += Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); i++ }
        const L = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1])
        const t = L > 0 ? Math.min(1, (s - acc) / L) : 0
        out.push([p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t])
    }
    return out
}

/** The direction labels along an open path (Viterbi, its ends free) */
export function snapOpen(p: P2[], n: number, turnCost: number): number[] {
    const N = p.length
    const tang = p.map((_, i) => {
        const a = p[Math.max(0, i - 2)], b = p[Math.min(N - 1, i + 2)]
        return Math.atan2(b[1] - a[1], b[0] - a[0])
    })
    const dirs = Array.from({length: n}, (_, k) => k * Math.PI * 2 / n)
    const emit = (i: number, k: number) => (1 - Math.cos(tang[i] - dirs[k])) * 4
    const trans = (a: number, b: number) => a === b ? 0 : turnCost
    let cost = dirs.map((_, k) => emit(0, k))
    const prev: Int32Array[] = []
    for (let i = 1; i < N; i++) {
        const nc: number[] = [], pv = new Int32Array(n)
        for (let k = 0; k < n; k++) {
            let m = Infinity, arg = 0
            for (let j = 0; j < n; j++) { const c = cost[j] + trans(j, k); if (c < m) { m = c; arg = j } }
            nc.push(m + emit(i, k))
            pv[k] = arg
        }
        prev.push(pv)
        cost = nc
    }
    let last = 0
    for (let k = 1; k < n; k++) if (cost[k] < cost[last]) last = k
    const path = new Array<number>(N)
    path[N - 1] = last
    for (let i = N - 1; i > 0; i--) path[i - 1] = prev[i - 1][path[i]]
    return path
}

/** The corners of a snapped open path: its two ends and the intersections of consecutive runs' lines */
export function snappedPath(p: P2[], labels: number[], n: number): P2[] {
    const runs: {k: number, pts: P2[]}[] = []
    p.forEach((q, i) => {
        if (!runs.length || runs[runs.length - 1].k !== labels[i]) runs.push({k: labels[i], pts: []})
        runs[runs.length - 1].pts.push(q)
    })
    const lines = runs.map(r => {
        const a = r.k * Math.PI * 2 / n, d: P2 = [Math.cos(a), Math.sin(a)], nr: P2 = [-d[1], d[0]]
        const off = r.pts.reduce((s, q) => s + q[0] * nr[0] + q[1] * nr[1], 0) / r.pts.length
        return {d, nr, off, first: r.pts[0], last: r.pts[r.pts.length - 1]}
    })
    const onLine = (L: typeof lines[number], q: P2): P2 => {
        const t = q[0] * L.d[0] + q[1] * L.d[1]
        return [L.nr[0] * L.off + L.d[0] * t, L.nr[1] * L.off + L.d[1] * t]
    }
    const out: P2[] = [onLine(lines[0], p[0])]
    for (let i = 0; i < lines.length - 1; i++) {
        const A = lines[i], B = lines[i + 1]
        const det = A.nr[0] * B.nr[1] - A.nr[1] * B.nr[0]
        const m: P2 = [(A.last[0] + B.first[0]) / 2, (A.last[1] + B.first[1]) / 2]
        if (Math.abs(det) < 1e-6) { out.push(onLine(A, m), onLine(B, m)); continue }
        const x = (A.off * B.nr[1] - B.off * A.nr[1]) / det, z = (A.nr[0] * B.off - B.nr[0] * A.off) / det
        out.push(Math.hypot(x - m[0], z - m[1]) > 4 ? m : [x, z])
    }
    out.push(onLine(lines[lines.length - 1], p[p.length - 1]))
    return out.filter((q, i) => i === 0 || Math.hypot(q[0] - out[i - 1][0], q[1] - out[i - 1][1]) > 1e-4)
}

/** Chaikin's corner cutting (an open path: its ends kept), `iterations` times */
export function chaikin(p: P2[], iterations = 2): P2[] {
    let q = p
    for (let it = 0; it < iterations; it++) {
        const out: P2[] = [q[0]]
        for (let i = 0; i < q.length - 1; i++) {
            const a = q[i], b = q[i + 1]
            out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
        }
        out.push(q[q.length - 1])
        q = out
    }
    return q
}

/** An open path's inner corners rounded (its ends kept) */
function filletOpen(p: P2[], r: number): P2[] {
    if (p.length < 3 || r <= 0) return p
    const out: P2[] = [p[0]]
    for (let i = 1; i < p.length - 1; i++) out.push(...filletCorner(p[i - 1], p[i], p[i + 1], r))
    out.push(p[p.length - 1])
    return out
}

/** The stroke's path, cleaned (snapped and filleted, or smoothed) */
export function spinePath(stroke: P2[], o: SpineOptions): {path: P2[], corners: number[]} {
    const pts = resampleOpen(stroke, o.step)
    if (pts.length < 2) return {path: pts, corners: []}
    if (!o.snap) return {path: chaikin(pts, 2), corners: []}
    const labels = snapOpen(pts, o.directions, o.turnCost)
    const sharp = snappedPath(pts, labels, o.directions)
    // the corners: the inner points of the sharp path (their indices in the result, for posts)
    const path = o.fillet > 0 ? filletOpen(sharp, o.fillet) : sharp
    const corners = o.fillet > 0 ? [] : sharp.map((_, i) => i).slice(1, -1)
    return {path, corners}
}

/** The path cut into modules: each straight stretch between corners divided evenly into modules near `length` long */
export function modules(path: P2[], corners: number[], length: number): Module[] {
    const out: Omit<Module, 'count'>[] = []
    // stretches between corner indices (a smooth path: one stretch, its modules following the curve)
    const cuts = [0, ...corners, path.length - 1]
    for (let s = 0; s < cuts.length - 1; s++) {
        const seg = path.slice(cuts[s], cuts[s + 1] + 1)
        let total = 0
        const lens: number[] = []
        for (let i = 0; i < seg.length - 1; i++) { const l = Math.hypot(seg[i + 1][0] - seg[i][0], seg[i + 1][1] - seg[i][1]); lens.push(l); total += l }
        if (total < 1e-6) continue
        const n = Math.max(1, Math.round(total / length)), L = total / n
        const pointAt = (d: number): {p: P2, yaw: number} => {
            let acc = 0
            for (let i = 0; i < lens.length; i++) {
                if (acc + lens[i] >= d || i === lens.length - 1) {
                    const t = lens[i] > 0 ? Math.min(1, (d - acc) / lens[i]) : 0
                    const a = seg[i], b = seg[i + 1]
                    return {p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], yaw: Math.atan2(b[1] - a[1], b[0] - a[0])}
                }
                acc += lens[i]
            }
            return {p: seg[seg.length - 1], yaw: 0}
        }
        for (let k = 0; k < n; k++) {
            const a = pointAt(k * L), b = pointAt((k + 1) * L), c = pointAt((k + 0.5) * L)
            out.push({x: (a.p[0] + b.p[0]) / 2, z: (a.p[1] + b.p[1]) / 2, yaw: Math.atan2(b.p[1] - a.p[1], b.p[0] - a.p[0]) || c.yaw,
                length: Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]), index: out.length, first: out.length === 0, last: false,
                corner: k === n - 1 && s < cuts.length - 2})
        }
    }
    if (out.length) out[out.length - 1].last = true
    return out.map(m => ({...m, count: out.length}))
}
