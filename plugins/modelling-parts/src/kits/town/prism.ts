/**
 * Closed solids from a partition of a 2D outline into convex cells, each raised between a lower and an upper height
 * that are linear over the cell (a wall with an opening, a roof slab over its hips and valleys, a stair's steps).
 *
 * The cells must cover the outline without overlap and meet edge to edge; a vertex of one cell lying on another
 * cell's edge (a T-junction) is inserted into that edge, so the result is one welded, manifold shell: cell tops and
 * bottoms, and a vertical side quad on every edge that only one cell uses (the outline's boundary).
 */

import type {Vec3} from '../../types'
import {orient, Pt, Shell} from '../../std/geom'

/** How the 2D cells sit in part space: (a, b) is the outline plane, c the height axis. */
export type Axes = (a: number, b: number, c: number) => Vec3

/** Outline in the ground plane (a = x, b = z), raised up +y. */
export const PLAN: Axes = (a, b, c) => [a, c, b]
/** Outline in the x-y plane (a = x, b = y), thickness along z. */
export const ELEV: Axes = (a, b, c) => [a, b, c]
/** Outline in the z-y plane (a = z, b = y), width along x. */
export const SIDE: Axes = (a, b, c) => [c, b, a]

const EPS = 1e-9
const key = (p: Pt) => `${Math.round(p[0] * 1e7)},${Math.round(p[1] * 1e7)}`

function area(poly: Pt[]) {
    let s = 0
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length]
        s += a[0] * b[1] - b[0] * a[1]
    }
    return s / 2
}

/** Drop repeated consecutive points (a triangle given as a quad with a zero-length side). */
function clean(poly: Pt[]): Pt[] {
    const out: Pt[] = []
    for (const p of poly) if (!out.length || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > 1e-9) out.push(p)
    while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-9) out.pop()
    return out
}

/**
 * A prism over convex `cells`: from `lo(p)` to `hi(p)` along `axes`' c. `lo` and `hi` must be linear over each cell
 * (so every top and bottom face is planar) and `hi > lo` on the outline's boundary.
 */
export function prism(cells: Pt[][], axes: Axes, lo: (p: Pt) => number, hi: (p: Pt) => number, group?: string): Shell {
    const polys = cells.map(clean).filter(c => c.length >= 3 && Math.abs(area(c)) > 1e-12).map(c => area(c) < 0 ? [...c].reverse() : c)
    // the vertex set, then every cell edge with the vertices lying on it inserted (T-junctions)
    const verts = new Map<string, Pt>()
    for (const c of polys) for (const p of c) verts.set(key(p), p)
    const all = [...verts.values()]
    const rings: Pt[][] = polys.map(c => {
        const out: Pt[] = []
        for (let i = 0; i < c.length; i++) {
            const a = c[i], b = c[(i + 1) % c.length]
            out.push(a)
            const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy
            const on = all.filter(p => {
                const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2
                if (t <= EPS || t >= 1 - EPS) return false
                const cx = a[0] + t * dx - p[0], cy = a[1] + t * dy - p[1]
                return cx * cx + cy * cy < 1e-14
            }).map(p => ({p, t: ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2})).sort((u, v) => u.t - v.t)
            for (const o of on) out.push(o.p)
        }
        return out
    })
    const index = new Map<string, number>()
    const pts2: Pt[] = []
    for (const r of rings) for (const p of r) if (!index.has(key(p))) { index.set(key(p), pts2.length); pts2.push(p) }
    const n = pts2.length
    // heights are evaluated per cell (linear there); a shared vertex gets the same value from every cell it is on
    const top = new Array<number>(n), bot = new Array<number>(n)
    for (const r of rings) for (const p of r) { const i = index.get(key(p))!; top[i] = hi(p); bot[i] = lo(p) }
    const positions: number[] = []
    for (let i = 0; i < n; i++) positions.push(...axes(pts2[i][0], pts2[i][1], bot[i]))
    for (let i = 0; i < n; i++) positions.push(...axes(pts2[i][0], pts2[i][1], top[i]))
    const faces: number[][] = []
    const edges = new Map<string, number>()
    for (const r of rings) {
        const ids = r.map(p => index.get(key(p))!)
        faces.push(ids.map(i => i + n)) // top, counter-clockwise in (a, b)
        faces.push([...ids].reverse()) // bottom
        for (let i = 0; i < ids.length; i++) {
            const a = ids[i], b = ids[(i + 1) % ids.length]
            edges.set(`${a},${b}`, (edges.get(`${a},${b}`) ?? 0) + 1)
        }
    }
    for (const e of edges.keys()) {
        const [a, b] = e.split(',').map(Number)
        if (edges.has(`${b},${a}`)) continue // inner edge, shared by two cells
        faces.push([a, b, b + n, a + n])
    }
    return orient({positions, faces, group})
}

/** An axis-aligned box from `min` to `max`. */
export function box(min: Vec3, max: Vec3, group?: string): Shell {
    return prism([[[min[0], min[2]], [max[0], min[2]], [max[0], max[2]], [min[0], max[2]]]], PLAN, () => min[1], () => max[1], group)
}

/** Rectangles of a grid with breaks `xs` and `ys` (ascending), kept where `keep(i, j)`; their corners are shared. */
export function gridCells(xs: number[], ys: number[], keep: (i: number, j: number) => boolean): Pt[][] {
    const out: Pt[][] = []
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
        if (xs[i + 1] - xs[i] <= EPS || ys[j + 1] - ys[j] <= EPS || !keep(i, j)) continue
        out.push([[xs[i], ys[j]], [xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]]])
    }
    return out
}

export const uniqSorted = (v: number[]) => [...new Set(v.map(x => Math.round(x * 1e9) / 1e9))].sort((a, b) => a - b)
