// Brush strokes on the ground → clean outlines. Pure TypeScript (no three.js), deterministic, unit-tested
// (tests/unit/grammar-draw/outline.test.ts).
//
// The pipeline, each step a published method:
// - paint: a coverage grid (0..1 per cell) stamped by round brushes along each stroke (capsules), erased the same way;
//   a pull warps it (each cell takes the coverage from where the drag came from, with a smooth falloff);
// - islands: the covered cells (> 0.5) in 4-connected components (a flood fill), each one object;
// - a signed distance field per island from the exact Euclidean distance transform of its mask (Felzenszwalb &
//   Huttenlocher, "Distance Transforms of Sampled Functions", 2012: the 1-D lower envelope of parabolas per row, then
//   per column), outside minus inside;
// - its zero contour by marching squares (Lorensen & Cline's cube cases in 2-D), the crossing on each edge by linear
//   interpolation, the saddle cells resolved by the cell's mean;
// - the contour snapped to a few ideal directions (8: every 45°) by a Viterbi pass over its points (a hidden Markov
//   model: each point's cost is how far its tangent is from a direction, each change of direction costs a fixed
//   penalty, so the cheapest path has few, long straight runs), the closed loop solved by trying each start state;
//   each run becomes a straight line (its points' mean offset along the direction's normal), consecutive lines meet at
//   corners (parallel opposite runs get a short perpendicular joint);
// - each corner filleted with a circular arc whose tangent length fits the shorter of its edges.
// Islands are found again after each stroke, but each keeps its outline while its cells are unchanged (a cache by the
// mask's hash), so a stroke on one island leaves the others exactly as they were.

export type P2 = [number, number]

export interface OutlineOptions {
    /** ideal directions (8: every 45°; 4: every 90°) */
    directions: number
    /** the Viterbi penalty for a change of direction (larger: fewer, longer runs) */
    turnCost: number
    /** the fillet radius at the corners, metres */
    fillet: number
    /** islands smaller than this (m²) are not objects */
    minArea: number
    /** the contour's resampling step before snapping, metres */
    step: number
}

export const DEFAULT_OUTLINE: OutlineOptions = {directions: 8, turnCost: 4.5, fillet: 0.6, minArea: 1.5, step: 0.25}

export interface Island {
    /** a stable key: the hash of its cells (an unchanged island keeps it) */
    key: string
    /** its cells' count × cell area, m² */
    area: number
    /** the raw contour (marching squares), counter-clockwise, world XZ */
    contour: P2[]
    /** the snapped and filleted outline, counter-clockwise, world XZ */
    outline: P2[]
    /** the corner polygon before the fillets, counter-clockwise */
    corners: P2[]
    /** the island's cells (indices into the grid), sorted */
    cells: number[]
    bounds: {x0: number, z0: number, x1: number, z1: number}
}

/** The painted ground: coverage per cell over a square area centred on the origin */
export class PaintGrid {
    readonly a: Float32Array
    constructor(readonly w: number, readonly h: number, readonly cell: number, readonly x0 = -w * cell / 2, readonly z0 = -h * cell / 2) {
        this.a = new Float32Array(w * h)
    }

    clone(): PaintGrid {
        const g = new PaintGrid(this.w, this.h, this.cell, this.x0, this.z0)
        g.a.set(this.a)
        return g
    }

    restore(from: PaintGrid) {
        this.a.set(from.a)
    }

    clear() {
        this.a.fill(0)
    }

    /** The cell's centre in world XZ */
    centre(i: number): P2 {
        return [this.x0 + (i % this.w + 0.5) * this.cell, this.z0 + (Math.floor(i / this.w) + 0.5) * this.cell]
    }

    /**
     * A capsule from a to b of radius r: paint (value 1) or erase (value 0); a soft edge one cell wide so a slow brush
     * and a fast one paint the same. Returns the touched cell range (for redraws).
     */
    stamp(a: P2, b: P2, r: number, erase = false) {
        const c = this.cell
        const minX = Math.max(0, Math.floor((Math.min(a[0], b[0]) - r - this.x0) / c) - 1), maxX = Math.min(this.w - 1, Math.ceil((Math.max(a[0], b[0]) + r - this.x0) / c) + 1)
        const minZ = Math.max(0, Math.floor((Math.min(a[1], b[1]) - r - this.z0) / c) - 1), maxZ = Math.min(this.h - 1, Math.ceil((Math.max(a[1], b[1]) + r - this.z0) / c) + 1)
        const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz
        for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
            const px = this.x0 + (x + 0.5) * c, pz = this.z0 + (z + 0.5) * c
            const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / len2)) : 0
            const d = Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t))
            // coverage of the cell by the brush: 1 inside r - c/2, 0 beyond r + c/2
            const k = Math.max(0, Math.min(1, (r + c / 2 - d) / c))
            if (k <= 0) continue
            const i = z * this.w + x
            this.a[i] = erase ? Math.min(this.a[i], 1 - k) : Math.max(this.a[i], k)
        }
        return {minX, maxX, minZ, maxZ}
    }

    /**
     * A pull: within radius r of `at`, the coverage moves by `by` (each cell takes what was `by` × falloff behind it,
     * bilinearly), the falloff smooth (1 at the centre, 0 at r)
     */
    pull(at: P2, by: P2, r: number) {
        const c = this.cell, src = this.a.slice()
        const minX = Math.max(0, Math.floor((at[0] - r - Math.abs(by[0]) - this.x0) / c)), maxX = Math.min(this.w - 1, Math.ceil((at[0] + r + Math.abs(by[0]) - this.x0) / c))
        const minZ = Math.max(0, Math.floor((at[1] - r - Math.abs(by[1]) - this.z0) / c)), maxZ = Math.min(this.h - 1, Math.ceil((at[1] + r + Math.abs(by[1]) - this.z0) / c))
        const sample = (fx: number, fz: number) => {
            const gx = Math.max(0, Math.min(this.w - 1.001, fx)), gz = Math.max(0, Math.min(this.h - 1.001, fz))
            const ix = Math.floor(gx), iz = Math.floor(gz), tx = gx - ix, tz = gz - iz
            const i = iz * this.w + ix
            return (src[i] * (1 - tx) + src[i + 1] * tx) * (1 - tz) + (src[i + this.w] * (1 - tx) + src[i + this.w + 1] * tx) * tz
        }
        for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
            const px = this.x0 + (x + 0.5) * c, pz = this.z0 + (z + 0.5) * c
            const d = Math.hypot(px - at[0], pz - at[1]) / r
            if (d >= 1) continue
            const f = (1 - d * d) * (1 - d * d)
            this.a[z * this.w + x] = sample(x - by[0] * f / c, z - by[1] * f / c)
        }
    }
}

// ── Islands

/** The 4-connected components of the covered cells (> 0.5), each sorted, in the order of their first cell */
export function components(g: PaintGrid): number[][] {
    const seen = new Uint8Array(g.w * g.h), out: number[][] = []
    const stack: number[] = []
    for (let i = 0; i < g.a.length; i++) {
        if (seen[i] || g.a[i] <= 0.5) continue
        const comp: number[] = []
        seen[i] = 1
        stack.push(i)
        while (stack.length) {
            const j = stack.pop()!
            comp.push(j)
            const x = j % g.w, z = (j - x) / g.w
            const next = [x > 0 ? j - 1 : -1, x < g.w - 1 ? j + 1 : -1, z > 0 ? j - g.w : -1, z < g.h - 1 ? j + g.w : -1]
            for (const k of next) if (k >= 0 && !seen[k] && g.a[k] > 0.5) { seen[k] = 1; stack.push(k) }
        }
        comp.sort((p, q) => p - q)
        out.push(comp)
    }
    return out
}

/** FNV-1a over the cells and their coverage (rounded): equal masks, equal keys */
function hashCells(g: PaintGrid, cells: number[]): string {
    let h = 0x811c9dc5
    for (const i of cells) {
        h ^= i; h = Math.imul(h, 0x01000193)
        h ^= Math.round(g.a[i] * 255); h = Math.imul(h, 0x01000193)
    }
    return (h >>> 0).toString(36) + ':' + cells.length
}

// ── The distance transform (Felzenszwalb & Huttenlocher 2012): squared distances, 1-D then 2-D

const INF = 1e20
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, zz: Float64Array) {
    let k = 0
    v[0] = 0
    zz[0] = -INF
    zz[1] = INF
    for (let q = 1; q < n; q++) {
        let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        while (s <= zz[k]) {
            k--
            s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        }
        k++
        v[k] = q
        zz[k] = s
        zz[k + 1] = INF
    }
    k = 0
    for (let q = 0; q < n; q++) {
        while (zz[k + 1] < q) k++
        d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]
    }
}

/** Squared Euclidean distance (in cells) from each cell to the nearest cell where `seed` is true */
export function distanceTransform(w: number, h: number, seed: (i: number) => boolean): Float64Array {
    const out = new Float64Array(w * h)
    for (let i = 0; i < w * h; i++) out[i] = seed(i) ? 0 : INF
    const n = Math.max(w, h)
    const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), zz = new Float64Array(n + 1)
    for (let x = 0; x < w; x++) {
        for (let z = 0; z < h; z++) f[z] = out[z * w + x]
        edt1d(f, h, d, v, zz)
        for (let z = 0; z < h; z++) out[z * w + x] = d[z]
    }
    for (let z = 0; z < h; z++) {
        for (let x = 0; x < w; x++) f[x] = out[z * w + x]
        edt1d(f, w, d, v, zz)
        for (let x = 0; x < w; x++) out[z * w + x] = d[x]
    }
    return out
}

/**
 * The signed distance (metres) over a window round an island: negative inside its cells, positive outside, from the
 * cell centres; the window has a margin of 3 cells (the contour lies inside it)
 */
function islandSdf(g: PaintGrid, cells: number[]) {
    let mx = Infinity, Mx = -Infinity, mz = Infinity, Mz = -Infinity
    for (const i of cells) {
        const x = i % g.w, z = (i - x) / g.w
        mx = Math.min(mx, x); Mx = Math.max(Mx, x); mz = Math.min(mz, z); Mz = Math.max(Mz, z)
    }
    const pad = 3, ox = mx - pad, oz = mz - pad, w = Mx - mx + 1 + 2 * pad, h = Mz - mz + 1 + 2 * pad
    const inside = new Uint8Array(w * h)
    for (const i of cells) {
        const x = i % g.w, z = (i - x) / g.w
        inside[(z - oz) * w + (x - ox)] = 1
    }
    const dOut = distanceTransform(w, h, i => inside[i] === 1)
    const dIn = distanceTransform(w, h, i => inside[i] === 0)
    const sdf = new Float64Array(w * h)
    // (half a cell: the edge between a covered and an empty cell lies half way between their centres)
    for (let i = 0; i < w * h; i++) sdf[i] = (inside[i] ? -(Math.sqrt(dIn[i]) - 0.5) : Math.sqrt(dOut[i]) - 0.5) * g.cell
    return {sdf, w, h, ox, oz}
}

// ── Marching squares: the zero contour of a field sampled at cell centres, as closed loops

/** The closed zero-level loops of `f` (w × h samples, value < 0 inside), in sample coordinates, each counter-clockwise */
export function marchingSquares(f: Float64Array, w: number, h: number): P2[][] {
    // each cell (between 4 samples) gives 0, 1 or 2 segments; segments are linked end to end by their edge keys
    const edgeKey = (x: number, z: number, horizontal: boolean) => (z * (w + 1) + x) * 2 + (horizontal ? 0 : 1)
    const pt = new Map<number, P2>()
    const next = new Map<number, number>()
    const at = (x: number, z: number) => f[z * w + x]
    const cross = (x0: number, z0: number, x1: number, z1: number): P2 => {
        const a = at(x0, z0), b = at(x1, z1), t = a / (a - b)
        return [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]
    }
    for (let z = 0; z < h - 1; z++) for (let x = 0; x < w - 1; x++) {
        // corners: 0 (x, z), 1 (x+1, z), 2 (x+1, z+1), 3 (x, z+1); inside when < 0
        const v0 = at(x, z), v1 = at(x + 1, z), v2 = at(x + 1, z + 1), v3 = at(x, z + 1)
        const c = (v0 < 0 ? 1 : 0) | (v1 < 0 ? 2 : 0) | (v2 < 0 ? 4 : 0) | (v3 < 0 ? 8 : 0)
        if (c === 0 || c === 15) continue
        // edges: top (0–1), right (1–2), bottom (3–2), left (0–3)
        const E = {
            t: [edgeKey(x, z, true), () => cross(x, z, x + 1, z)] as const,
            r: [edgeKey(x + 1, z, false), () => cross(x + 1, z, x + 1, z + 1)] as const,
            b: [edgeKey(x, z + 1, true), () => cross(x, z + 1, x + 1, z + 1)] as const,
            l: [edgeKey(x, z, false), () => cross(x, z, x, z + 1)] as const,
        }
        // segments oriented with the inside on their left (counter-clockwise loops in a z-down frame read as
        // clockwise on screen; the loops are made counter-clockwise in XZ afterwards by their signed area)
        const segs: [keyof typeof E, keyof typeof E][] = []
        const mean = (v0 + v1 + v2 + v3) / 4
        switch (c) {
        case 1: segs.push(['l', 't']); break
        case 2: segs.push(['t', 'r']); break
        case 3: segs.push(['l', 'r']); break
        case 4: segs.push(['r', 'b']); break
        case 5: if (mean < 0) segs.push(['l', 'b'], ['r', 't']); else segs.push(['l', 't'], ['r', 'b']); break
        case 6: segs.push(['t', 'b']); break
        case 7: segs.push(['l', 'b']); break
        case 8: segs.push(['b', 'l']); break
        case 9: segs.push(['b', 't']); break
        case 10: if (mean < 0) segs.push(['t', 'l'], ['b', 'r']); else segs.push(['t', 'r'], ['b', 'l']); break
        case 11: segs.push(['b', 'r']); break
        case 12: segs.push(['r', 'l']); break
        case 13: segs.push(['r', 't']); break
        case 14: segs.push(['t', 'l']); break
        }
        for (const [p, q] of segs) {
            const [kp, fp] = E[p], [kq, fq] = E[q]
            if (!pt.has(kp)) pt.set(kp, fp())
            if (!pt.has(kq)) pt.set(kq, fq())
            next.set(kp, kq)
        }
    }
    const loops: P2[][] = []
    const used = new Set<number>()
    for (const start of [...next.keys()].sort((a, b) => a - b)) {
        if (used.has(start)) continue
        const loop: P2[] = []
        let k: number | undefined = start
        while (k !== undefined && !used.has(k)) {
            used.add(k)
            loop.push(pt.get(k)!)
            k = next.get(k)
        }
        if (loop.length >= 3) loops.push(signedArea(loop) < 0 ? loop.reverse() : loop)
    }
    return loops
}

export function signedArea(p: P2[]): number {
    let s = 0
    for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length]
        s += a[0] * b[1] - b[0] * a[1]
    }
    return s / 2
}

/** Points along a closed loop every `step` (by arc length), from its first point */
export function resampleLoop(p: P2[], step: number): P2[] {
    const out: P2[] = []
    let total = 0
    const seg: number[] = []
    for (let i = 0; i < p.length; i++) { const d = Math.hypot(p[(i + 1) % p.length][0] - p[i][0], p[(i + 1) % p.length][1] - p[i][1]); seg.push(d); total += d }
    const n = Math.max(8, Math.round(total / step))
    let i = 0, acc = 0
    for (let k = 0; k < n; k++) {
        const s = k * total / n
        while (acc + seg[i] < s && i < p.length - 1) { acc += seg[i]; i++ }
        const t = seg[i] > 0 ? (s - acc) / seg[i] : 0
        const a = p[i], b = p[(i + 1) % p.length]
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
    return out
}

// ── Snapping to the ideal directions (Viterbi over the loop's points)

/**
 * The direction label of each point of a closed loop: states are the `n` directions, a point's cost is
 * 4 (1 − cos(its tangent − the direction)), a change of state costs `turnCost` whatever its angle (so a brush's
 * rounded corner stays one corner rather than a 45° chamfer, while a drawn 45° cut of a metre or more pays for its
 * two turns); the loop is closed by solving once per start state with the return transition added
 */
export function snapDirections(p: P2[], n: number, turnCost: number): number[] {
    const N = p.length
    const tang: number[] = []
    for (let i = 0; i < N; i++) {
        const a = p[(i - 2 + N) % N], b = p[(i + 2) % N]
        tang.push(Math.atan2(b[1] - a[1], b[0] - a[0]))
    }
    const dirs = Array.from({length: n}, (_, k) => k * Math.PI * 2 / n)
    const emit = (i: number, k: number) => (1 - Math.cos(tang[i] - dirs[k])) * 4
    const trans = (a: number, b: number) => a === b ? 0 : turnCost
    let best = Infinity, bestPath: number[] = []
    const cost = new Float64Array(n), prev = new Int32Array(N * n)
    for (let s = 0; s < n; s++) {
        for (let k = 0; k < n; k++) cost[k] = k === s ? emit(0, k) : Infinity
        for (let i = 1; i < N; i++) {
            const nc = new Float64Array(n)
            for (let k = 0; k < n; k++) {
                let m = Infinity, arg = 0
                for (let j = 0; j < n; j++) {
                    const c = cost[j] + trans(j, k)
                    if (c < m) { m = c; arg = j }
                }
                nc[k] = m + emit(i, k)
                prev[i * n + k] = arg
            }
            cost.set(nc)
        }
        let m = Infinity, arg = 0
        for (let k = 0; k < n; k++) {
            const c = cost[k] + trans(k, s)
            if (c < m) { m = c; arg = k }
        }
        if (m < best - 1e-12) {
            best = m
            const path = new Array<number>(N)
            path[N - 1] = arg
            for (let i = N - 1; i > 0; i--) path[i - 1] = prev[i * n + path[i]]
            bestPath = path
        }
    }
    return bestPath
}

/** The corner polygon of a snapped loop: a line per run of one direction, consecutive lines intersected */
export function cornersOf(p: P2[], labels: number[], n: number): P2[] {
    const N = p.length
    // the runs, starting at a change of label (a loop of one label is a degenerate shape: none)
    const start = labels.findIndex((l, i) => l !== labels[(i - 1 + N) % N])
    if (start < 0) return []
    const runs: {k: number, pts: P2[]}[] = []
    for (let c = 0; c < N; c++) {
        const i = (start + c) % N
        if (!runs.length || runs[runs.length - 1].k !== labels[i]) runs.push({k: labels[i], pts: []})
        runs[runs.length - 1].pts.push(p[i])
    }
    // a line per run: its direction, its points' mean offset along the normal
    const lines = runs.map(r => {
        const a = r.k * Math.PI * 2 / n, d: P2 = [Math.cos(a), Math.sin(a)], nr: P2 = [-d[1], d[0]]
        const off = r.pts.reduce((s, q) => s + q[0] * nr[0] + q[1] * nr[1], 0) / r.pts.length
        return {d, nr, off, k: r.k, first: r.pts[0], last: r.pts[r.pts.length - 1]}
    })
    const out: P2[] = []
    for (let i = 0; i < lines.length; i++) {
        const A = lines[i], B = lines[(i + 1) % lines.length]
        const det = A.nr[0] * B.nr[1] - A.nr[1] * B.nr[0]
        if (Math.abs(det) < 1e-6) {
            // parallel (a U-turn): a perpendicular joint through the runs' meeting point
            const m: P2 = [(A.last[0] + B.first[0]) / 2, (A.last[1] + B.first[1]) / 2]
            const ta = m[0] * A.d[0] + m[1] * A.d[1], tb = m[0] * B.d[0] + m[1] * B.d[1]
            out.push([A.nr[0] * A.off + A.d[0] * ta, A.nr[1] * A.off + A.d[1] * ta])
            out.push([B.nr[0] * B.off + B.d[0] * tb, B.nr[1] * B.off + B.d[1] * tb])
            continue
        }
        // the intersection of nr_A · x = off_A and nr_B · x = off_B
        const x = (A.off * B.nr[1] - B.off * A.nr[1]) / det, z = (A.nr[0] * B.off - B.nr[0] * A.off) / det
        // (far from where the runs meet: a near-parallel pair; the meeting point instead)
        const m: P2 = [(A.last[0] + B.first[0]) / 2, (A.last[1] + B.first[1]) / 2]
        out.push(Math.hypot(x - m[0], z - m[1]) > 4 ? m : [x, z])
    }
    return dedupe(out, 1e-4)
}

function dedupe(p: P2[], eps: number): P2[] {
    const out: P2[] = []
    for (const q of p) if (!out.length || Math.hypot(q[0] - out[out.length - 1][0], q[1] - out[out.length - 1][1]) > eps) out.push(q)
    while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= eps) out.pop()
    return out
}

/** Whether a closed polygon's edges cross (O(n²): outlines have tens of points) */
export function selfIntersects(p: P2[]): boolean {
    const n = p.length
    const crossSeg = (a: P2, b: P2, c: P2, d: P2) => {
        const o = (p1: P2, p2: P2, p3: P2) => (p2[0] - p1[0]) * (p3[1] - p1[1]) - (p2[1] - p1[1]) * (p3[0] - p1[0])
        const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d)
        return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
    }
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue
        if (crossSeg(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return true
    }
    return false
}

/**
 * The corner b (between a and c) rounded by a circular arc of radius r, its tangent length at most 0.45 of the shorter
 * edge beside it: the arc's points from the a side to the c side ([b] when the edges are straight on)
 */
export function filletCorner(a: P2, b: P2, c: P2, r: number, arcStep = Math.PI / 8): P2[] {
    const la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1])
    if (la < 1e-9 || lc < 1e-9 || r <= 0) return [b]
    const u: P2 = [(a[0] - b[0]) / la, (a[1] - b[1]) / la], v: P2 = [(c[0] - b[0]) / lc, (c[1] - b[1]) / lc]
    const inner = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])))
    if (Math.PI - inner < 1e-3) return [b]
    const t = Math.min(r / Math.tan(inner / 2), 0.45 * la, 0.45 * lc)
    const rr = t * Math.tan(inner / 2)
    const p0: P2 = [b[0] + u[0] * t, b[1] + u[1] * t], p1: P2 = [b[0] + v[0] * t, b[1] + v[1] * t]
    // the arc's centre: along the bisector, at rr / sin(inner / 2)
    const bis: P2 = [u[0] + v[0], u[1] + v[1]], bl = Math.hypot(bis[0], bis[1])
    const dc = rr / Math.sin(inner / 2)
    const cx = b[0] + bis[0] / bl * dc, cz = b[1] + bis[1] / bl * dc
    const a0 = Math.atan2(p0[1] - cz, p0[0] - cx), a1 = Math.atan2(p1[1] - cz, p1[0] - cx)
    let da = a1 - a0
    while (da > Math.PI) da -= Math.PI * 2
    while (da < -Math.PI) da += Math.PI * 2
    const k = Math.max(1, Math.ceil(Math.abs(da) / arcStep))
    const out: P2[] = []
    for (let j = 0; j <= k; j++) out.push([cx + Math.cos(a0 + da * j / k) * rr, cz + Math.sin(a0 + da * j / k) * rr])
    return out
}

/** Each corner of a closed polygon rounded (filletCorner) */
export function fillet(p: P2[], r: number, arcStep = Math.PI / 8): P2[] {
    if (r <= 0 || p.length < 3) return p.slice()
    const n = p.length, out: P2[] = []
    for (let i = 0; i < n; i++) out.push(...filletCorner(p[(i - 1 + n) % n], p[i], p[(i + 1) % n], r, arcStep))
    return dedupe(out, 1e-4)
}

/** The contour → the snapped corners → the filleted outline (the raw contour when the snapping fails) */
export function cleanOutline(contour: P2[], o: OutlineOptions = DEFAULT_OUTLINE): {corners: P2[], outline: P2[]} {
    const pts = resampleLoop(contour, o.step)
    const labels = snapDirections(pts, o.directions, o.turnCost)
    let corners = cornersOf(pts, labels, o.directions)
    if (corners.length < 3 || selfIntersects(corners) || signedArea(corners) <= 0) corners = simplify(contour, o.step)
    const outline = fillet(corners, o.fillet)
    return {corners, outline: selfIntersects(outline) ? corners : outline}
}

/** Ramer–Douglas–Peucker on a closed loop (the fallback outline) */
export function simplify(p: P2[], eps: number): P2[] {
    if (p.length < 4) return p.slice()
    const rdp = (pts: P2[]): P2[] => {
        if (pts.length < 3) return pts
        const a = pts[0], b = pts[pts.length - 1]
        let md = -1, mi = 0
        for (let i = 1; i < pts.length - 1; i++) {
            const d = distToSeg(pts[i], a, b)
            if (d > md) { md = d; mi = i }
        }
        if (md <= eps) return [a, b]
        return [...rdp(pts.slice(0, mi + 1)).slice(0, -1), ...rdp(pts.slice(mi))]
    }
    // split the loop at its two farthest points
    let far = 0, fd = -1
    for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > fd) { fd = d; far = i } }
    const one = rdp(p.slice(0, far + 1)), two = rdp([...p.slice(far), p[0]])
    return dedupe([...one.slice(0, -1), ...two.slice(0, -1)], 1e-6)
}

function distToSeg(p: P2, a: P2, b: P2) {
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0
    return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t)
}

// ── Thin parts: a morphological opening (an erosion by a disc, then a dilation by it)

/**
 * The island's cells in two: its body (the cells the disc of radius r fits round: an opening by the disc, from the
 * exact distance transform: those at least r inside, then those within r of them) and the thin parts (arms, spikes,
 * a comb's teeth narrower than 2r), each part's 4-connected components. What the opening takes off a convex corner
 * (a square's corner lies r(√2 − 1) past the disc's arc) stays in the body: a thin part reaching no further than r / 2
 * past the body's discs is a corner, not an arm
 */
export function openCells(g: PaintGrid, cells: number[], r: number): {body: number[][], thin: number[][]} {
    if (!cells.length) return {body: [], thin: []}
    let mx = Infinity, Mx = -Infinity, mz = Infinity, Mz = -Infinity
    for (const i of cells) { const x = i % g.w, z = (i - x) / g.w; mx = Math.min(mx, x); Mx = Math.max(Mx, x); mz = Math.min(mz, z); Mz = Math.max(Mz, z) }
    const pad = Math.ceil(r / g.cell) + 2, ox = mx - pad, oz = mz - pad, w = Mx - mx + 1 + 2 * pad, h = Mz - mz + 1 + 2 * pad
    const inside = new Uint8Array(w * h)
    for (const i of cells) { const x = i % g.w, z = (i - x) / g.w; inside[(z - oz) * w + (x - ox)] = 1 }
    const rc = r / g.cell
    // eroded: at least r from the outside (the distance to the nearest outside cell, from cell centres, less half a cell)
    const dOut = distanceTransform(w, h, i => inside[i] === 0)
    const seed = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) seed[i] = inside[i] && Math.sqrt(dOut[i]) - 0.5 >= rc ? 1 : 0
    // dilated back: within r of an eroded cell (and in the island)
    const dSeed = distanceTransform(w, h, i => seed[i] === 1)
    const bodySet = new Set<number>(), thinSet = new Set<number>(), past = new Map<number, number>()
    for (const i of cells) {
        const x = i % g.w, z = (i - x) / g.w, j = (z - oz) * w + (x - ox)
        const e = Math.sqrt(dSeed[j]) - rc
        if (e <= 0.5) bodySet.add(i)
        else { thinSet.add(i); past.set(i, e) }
    }
    const comps = (set: Set<number>) => {
        const out: number[][] = [], seen = new Set<number>()
        for (const start of [...set].sort((p, q) => p - q)) {
            if (seen.has(start)) continue
            const comp: number[] = [], stack = [start]
            seen.add(start)
            while (stack.length) {
                const j = stack.pop()!
                comp.push(j)
                const x = j % g.w
                for (const k of [x > 0 ? j - 1 : -1, x < g.w - 1 ? j + 1 : -1, j - g.w, j + g.w]) if (k >= 0 && set.has(k) && !seen.has(k)) { seen.add(k); stack.push(k) }
            }
            out.push(comp.sort((p, q) => p - q))
        }
        return out
    }
    // the corners back into the body (only if there is one: a strip has no corners to keep)
    if (bodySet.size) {
        for (const t of comps(thinSet)) {
            let far = 0
            for (const i of t) far = Math.max(far, past.get(i)!)
            if (far <= rc / 2 + 0.5) for (const i of t) { thinSet.delete(i); bodySet.add(i) }
        }
    }
    return {body: comps(bodySet), thin: comps(thinSet)}
}

// ── The islands of a grid, each with its outline (a cache keeps unchanged ones)

export class Outliner {
    private _cache = new Map<string, Island>()
    constructor(public options: OutlineOptions = DEFAULT_OUTLINE) {}

    islands(g: PaintGrid): Island[] {
        const out: Island[] = []
        const live = new Set<string>()
        for (const cells of components(g)) {
            const area = cells.length * g.cell * g.cell
            if (area < this.options.minArea) continue
            const key = hashCells(g, cells)
            live.add(key)
            let is = this._cache.get(key)
            if (!is) {
                is = outlineIsland(g, cells, key, this.options)
                if (!is) continue
                this._cache.set(key, is)
            }
            out.push(is)
        }
        for (const k of [...this._cache.keys()]) if (!live.has(k)) this._cache.delete(k)
        return out
    }
}

/** One island's contour and outline (undefined when it has none: a degenerate mask) */
export function outlineIsland(g: PaintGrid, cells: number[], key: string, o: OutlineOptions = DEFAULT_OUTLINE): Island | undefined {
    const {sdf, w, h, ox, oz} = islandSdf(g, cells)
    const loops = marchingSquares(sdf, w, h)
    if (!loops.length) return undefined
    // the outer loop: the largest (holes are not objects of their own: an island is filled)
    const loop = loops.reduce((a, b) => Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a)
    const contour = loop.map(([x, z]) => [g.x0 + (ox + x + 0.5) * g.cell, g.z0 + (oz + z + 0.5) * g.cell] as P2)
    if (signedArea(contour) < 0) contour.reverse()
    const {corners, outline} = cleanOutline(contour, o)
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (const [x, z] of outline) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z) }
    return {key, area: cells.length * g.cell * g.cell, contour, outline, corners, cells, bounds: {x0, z0, x1, z1}}
}
