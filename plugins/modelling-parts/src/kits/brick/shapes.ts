/**
 * Geometry of the brick kit: cups (a prism with a cavity open underneath), planar regions with holes extruded into
 * solids, studs, under-side tubes and posts, and the cross section of the axle. Every shell comes out closed and
 * wound outwards.
 *
 * A region with holes is built from cells: each cell is the band between a star-shaped outline (a square, a
 * rounded end) and a hole inside it (a circle, a cross), split by rays from the hole's centre at a shared set of
 * angles, so neighbouring cells meet on the same points and weld into one surface (the polar sweep used to mesh an
 * annulus between two star-shaped curves). Edges of the welded surface used once are its boundary; the solid is the
 * surface at both ends of the extrusion plus a wall on every boundary edge.
 */

import type {Vec3} from '../../types'
import {circle, Frame, loft, place, Pt, revolved, Shell, SECTION_X, signedVolume, translate} from '../../std/geom'
import {pick} from '../../std/geom'
import {AXLE_ARM, AXLE_D, PITCH, POST_D, STUD_D, STUD_H, TOP, TUBE_ID, TUBE_OD, WALL} from './dims'

// ---- winding

/**
 * Make every face of a shell wind the same way as its neighbours (breadth-first over shared edges), then turn each
 * connected piece outwards by its signed volume. Lets a builder list faces without tracking their winding.
 */
export function consistent(s: Shell): Shell {
    const faces = s.faces.map(f => [...f])
    const key = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`
    const byEdge = new Map<string, number[]>()
    faces.forEach((f, fi) => f.forEach((v, k) => {
        const k2 = key(v, f[(k + 1) % f.length])
        const l = byEdge.get(k2); if (l) l.push(fi); else byEdge.set(k2, [fi])
    }))
    const dirOf = (f: number[], a: number, b: number) => {
        for (let k = 0; k < f.length; k++) {
            if (f[k] === a && f[(k + 1) % f.length] === b) return 1
            if (f[k] === b && f[(k + 1) % f.length] === a) return -1
        }
        return 0
    }
    const seen = new Int32Array(faces.length).fill(-1)
    let comp = 0
    for (let start = 0; start < faces.length; start++) {
        if (seen[start] >= 0) continue
        const queue = [start]; seen[start] = comp
        const members: number[] = []
        while (queue.length) {
            const fi = queue.pop()!
            members.push(fi)
            const f = faces[fi]
            for (let k = 0; k < f.length; k++) {
                const a = f[k], b = f[(k + 1) % f.length]
                for (const g of byEdge.get(key(a, b))!) {
                    if (g === fi || seen[g] >= 0) continue
                    // a neighbour must run the shared edge the other way round
                    if (dirOf(faces[g], a, b) === 1) faces[g].reverse()
                    seen[g] = comp
                    queue.push(g)
                }
            }
        }
        const part: Shell = {positions: s.positions, faces: members.map(i => faces[i])}
        if (signedVolume(part) < 0) for (const i of members) faces[i].reverse()
        comp++
    }
    return {...s, faces}
}

// ---- 2D outlines

/** Ray from the origin at angle `a` against a closed polygon star-shaped about the origin: the nearest hit. */
export function rayPolygon(poly: Pt[], a: number): Pt {
    const dx = Math.cos(a), dy = Math.sin(a)
    let best = Infinity
    for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length]
        const ex = q[0] - p[0], ey = q[1] - p[1]
        const den = dx * ey - dy * ex
        if (Math.abs(den) < 1e-15) continue
        const t = (p[0] * ey - p[1] * ex) / den
        const s = (p[0] * dy - p[1] * dx) / den
        if (t > 1e-12 && s > -1e-9 && s < 1 + 1e-9 && t < best) best = t
    }
    if (!Number.isFinite(best)) throw new Error('rayPolygon: the outline is not star-shaped about its centre')
    return [best * dx, best * dy]
}

/** The cross section of an axle (or the hole for it): arms of width `arm` along u and v, their ends arcs of radius r. */
export function crossOutline(r: number, arm: number, arcSteps: number): Pt[] {
    const h = arm / 2, x = Math.sqrt(r * r - h * h), a0 = Math.asin(h / r)
    const out: Pt[] = []
    for (let q = 0; q < 4; q++) {
        const rot = q * Math.PI / 2, c = Math.cos(rot), s = Math.sin(rot)
        const arm: Pt[] = []
        if (arcSteps === 0) arm.push([x, -h], [x, h])
        else for (let k = 0; k <= arcSteps; k++) {
            const a = -a0 + 2 * a0 * k / arcSteps
            arm.push([r * Math.cos(a), r * Math.sin(a)])
        }
        arm.push([h, h]) // the inner corner before the next arm
        for (const p of arm) out.push([p[0] * c - p[1] * s, p[0] * s + p[1] * c])
    }
    return out
}

const angleOf = (p: Pt) => { const a = Math.atan2(p[1], p[0]); return a < 0 ? a + 2 * Math.PI : a }

/** Sorted unique angles in [0, 2pi), with their mirror images across both axes (so neighbouring cells match). */
export function symmetricAngles(list: number[]): number[] {
    const all: number[] = []
    for (const a of list) for (const b of [a, -a, Math.PI - a, Math.PI + a]) all.push(((b % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI))
    all.sort((x, y) => x - y)
    const out: number[] = []
    for (const a of all) if (!out.length || a - out[out.length - 1] > 1e-9) out.push(a)
    if (out.length > 1 && out[0] + 2 * Math.PI - out[out.length - 1] < 1e-9) out.pop()
    return out
}

/** Angles of an outline's corners, seen from the origin. */
export const cornerAngles = (pts: Pt[]) => pts.map(angleOf)

/**
 * The band between an outer outline and a hole, both star-shaped about `centre`, split by rays at `angles`: quads in
 * absolute coordinates. `outer` and `hole` map an angle to a point relative to the centre.
 */
export function annulusCell(centre: Pt, angles: number[], outer: (a: number) => Pt, hole: (a: number) => Pt): Pt[][] {
    const o = angles.map(a => outer(a)), h = angles.map(a => hole(a))
    const abs = (p: Pt): Pt => [centre[0] + p[0], centre[1] + p[1]]
    return angles.map((_, k) => {
        const k2 = (k + 1) % angles.length
        return [abs(o[k]), abs(o[k2]), abs(h[k2]), abs(h[k])]
    })
}

/** Rectangle [x0, x1] x [y0, y1] relative to a centre, as a ray function. */
export const rectRay = (x0: number, x1: number, y0: number, y1: number) => {
    const poly: Pt[] = [[x1, y0], [x1, y1], [x0, y1], [x0, y0]]
    return (a: number) => rayPolygon(poly, a)
}

// ---- extruded regions

const area = (p: Pt[]) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1] } return s / 2 }

/**
 * Extrude a planar region, given as polygons that tile it (any winding; shared corners may land in the middle of a
 * neighbour's edge, they are inserted there), from `c0` to `c1` along the frame's C axis: one closed solid.
 */
export function extrudeRegion(polys: Pt[][], f: Frame, c0: number, c1: number, group?: string): Shell {
    const pts: Pt[] = []
    const index = new Map<string, number>()
    const id = (p: Pt) => {
        const k = `${Math.round(p[0] * 1e8)},${Math.round(p[1] * 1e8)}`
        let i = index.get(k)
        if (i === undefined) { i = pts.length; pts.push(p); index.set(k, i) }
        return i
    }
    let faces: number[][] = []
    for (const poly of polys) {
        let f2 = poly.map(id).filter((v, i, a) => v !== a[(i + 1) % a.length])
        if (f2.length < 3) continue
        if (area(f2.map(i => pts[i])) < 0) f2 = f2.reverse()
        if (Math.abs(area(f2.map(i => pts[i]))) < 1e-16) continue
        faces.push(f2)
    }
    // T-junctions: a corner of one polygon lying inside an edge of another becomes a corner of that one too
    faces = faces.map(f2 => {
        const out: number[] = []
        for (let k = 0; k < f2.length; k++) {
            const a = pts[f2[k]], b = pts[f2[(k + 1) % f2.length]]
            out.push(f2[k])
            const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
            const on: [number, number][] = []
            for (let i = 0; i < pts.length; i++) {
                if (i === f2[k] || i === f2[(k + 1) % f2.length]) continue
                const p = pts[i], t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2
                if (t <= 1e-9 || t >= 1 - 1e-9) continue
                const cx = a[0] + t * dx - p[0], cy = a[1] + t * dy - p[1]
                if (cx * cx + cy * cy < 1e-18) on.push([t, i])
            }
            on.sort((x, y) => x[0] - y[0])
            for (const [, i] of on) out.push(i)
        }
        return out
    })
    const n = pts.length
    const positions: number[] = []
    for (const c of [c0, c1]) for (const p of place(pts, f, c)) positions.push(...p)
    const out: number[][] = []
    const directed = new Set<string>()
    for (const f2 of faces) for (let k = 0; k < f2.length; k++) directed.add(`${f2[k]},${f2[(k + 1) % f2.length]}`)
    for (const f2 of faces) {
        out.push(f2.map(i => i + n)) // the far face, wound as the outline
        out.push([...f2].reverse()) // the near face
        for (let k = 0; k < f2.length; k++) {
            const a = f2[k], b = f2[(k + 1) % f2.length]
            if (!directed.has(`${b},${a}`)) out.push([a, b, b + n, a + n]) // a boundary edge: a wall
        }
    }
    return consistent({positions, faces: out, group})
}

// ---- cups

/**
 * A prism with a cavity open underneath: outer profile `P` in the (z, y) plane from x0 to x1, the cavity's profile
 * `Q` from xi0 to xi1. Both profiles start with their bottom edge on y = 0 (P[0] -> P[1], Q[0] -> Q[1]); the ring
 * between the two bottom rectangles is the underside rim.
 */
export function cup(P: Pt[], Q: Pt[], x: [number, number], xi: [number, number], group?: string): Shell {
    const positions: number[] = []
    const ring = (pr: Pt[], xx: number) => { const s = positions.length / 3; for (const p of place(pr, SECTION_X, xx)) positions.push(...p); return pr.map((_, i) => s + i) }
    const O0 = ring(P, x[0]), O1 = ring(P, x[1]), I0 = ring(Q, xi[0]), I1 = ring(Q, xi[1])
    const faces: number[][] = [O0, O1, I0, I1]
    for (const [A, B] of [[O0, O1], [I0, I1]]) {
        for (let k = 1; k < A.length; k++) {
            const k2 = (k + 1) % A.length
            faces.push([A[k], A[k2], B[k2], B[k]])
        }
    }
    faces.push([O0[0], O0[1], I0[1], I0[0]], [O0[1], O1[1], I1[1], I0[1]], [O1[1], O1[0], I1[0], I1[1]], [O1[0], O0[0], I0[0], I1[0]])
    return consistent({positions, faces, group})
}

/** A solid prism of the profile `P` ((z, y) plane) from x0 to x1. */
export function prism(P: Pt[], x: [number, number], group?: string): Shell {
    return loft([place(P, SECTION_X, x[0]), place(P, SECTION_X, x[1])], {group})
}

/**
 * The cavity's profile: `P` moved inwards by WALL on its vertical edges and TOP on the others, its bottom edge kept
 * on y = 0. `P` must be convex and start with its bottom edge.
 */
export function cavityProfile(P: Pt[]): Pt[] {
    const n = P.length
    const ccw = area(P) > 0 ? 1 : -1
    const lines = P.map((p, k) => {
        const q = P[(k + 1) % n], ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey)
        const nx = -ey / l * ccw, ny = ex / l * ccw // inward
        const d = k === 0 ? 0 : Math.abs(ex) < 1e-12 ? WALL : TOP
        return {p: [p[0] + nx * d, p[1] + ny * d] as Pt, e: [ex / l, ey / l] as Pt}
    })
    const Q = P.map((_, k) => {
        const A = lines[(k + n - 1) % n], B = lines[k]
        const den = A.e[0] * B.e[1] - A.e[1] * B.e[0]
        const t = ((B.p[0] - A.p[0]) * B.e[1] - (B.p[1] - A.p[1]) * B.e[0]) / den
        return [A.p[0] + A.e[0] * t, A.p[1] + A.e[1] * t] as Pt
    })
    // every edge keeps its direction, or the part is too small for its walls
    for (let k = 0; k < n; k++) {
        const a = Q[k], b = Q[(k + 1) % n], e = lines[k].e
        if ((b[0] - a[0]) * e[0] + (b[1] - a[1]) * e[1] <= 1e-6) throw new Error('the part is too small for its walls and top')
    }
    return Q
}

/** The highest y of a convex profile's top boundary at z (the cavity's ceiling over a point). */
export function ceilingAt(Q: Pt[], z: number): number {
    let best = -Infinity
    for (let k = 0; k < Q.length; k++) {
        const a = Q[k], b = Q[(k + 1) % Q.length]
        if ((z - a[0]) * (z - b[0]) > 0 || Math.abs(b[0] - a[0]) < 1e-12) continue
        best = Math.max(best, a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]))
    }
    return best
}

// ---- studs, tubes, posts

/** A stud standing on y = `y` at (x, z): a cylinder with a small chamfer at LOD 0. */
export function stud(x: number, y: number, z: number, lod: number | undefined): Shell {
    const r = STUD_D / 2, c = 0.2e-3
    const prof: Pt[] = (lod ?? 0) === 0 ? [[0, 0], [r, 0], [r, STUD_H - c], [r - c, STUD_H], [0, STUD_H]] : [[0, 0], [r, 0], [r, STUD_H], [0, STUD_H]]
    return translate(revolved(prof, pick(lod, [24, 12, 8]), 'studs'), [x, y, z])
}

/** An under-side tube from y = 0 up to `h` at (x, z). */
export function tube(x: number, z: number, h: number, lod: number | undefined): Shell {
    const n = pick(lod, [24, 12, 8])
    const o = circle(TUBE_OD / 2, n), i = circle(TUBE_ID / 2, n)
    const ring = (pts: Pt[], y: number) => place(pts, {A: [1, 0, 0], B: [0, 0, -1], C: [0, 1, 0]}, y).map(p => [p[0] + x, p[1], p[2] + z] as Vec3)
    return hollow([ring(o, 0), ring(o, h)], [ring(i, 0), ring(i, h)], 'tubes')
}

/** A solid post (under a one-stud-wide part) from y = 0 up to `h` at (x, z). */
export function post(x: number, z: number, h: number, lod: number | undefined): Shell {
    const r = POST_D / 2
    return translate(revolved([[0, 0], [r, 0], [r, h], [0, h]], pick(lod, [16, 10, 6]), 'tubes'), [x, 0, z])
}

function hollow(outer: Vec3[][], inner: Vec3[][], group: string): Shell {
    const n = outer[0].length, positions: number[] = []
    for (const r of [...outer, ...inner]) for (const p of r) positions.push(...p)
    const faces: number[][] = []
    const O = (k: number, i: number) => k * n + i, I = (k: number, i: number) => (outer.length + k) * n + i
    for (let i = 0; i < n; i++) {
        const i2 = (i + 1) % n
        faces.push([O(0, i), O(0, i2), O(1, i2), O(1, i)], [I(0, i2), I(0, i), I(1, i), I(1, i2)])
        faces.push([O(0, i2), O(0, i), I(0, i), I(0, i2)], [O(1, i), O(1, i2), I(1, i2), I(1, i)])
    }
    return consistent({positions, faces, group})
}

/**
 * Under-side supports of a W x L footprint centred on the origin: tubes at the inner grid points of a part two or
 * more studs both ways, posts between the studs of a part one stud wide; each as tall as the cavity's ceiling over
 * it (`ceiling(x, z, radius)`), left out where that is under 0.5 mm.
 */
export function supports(W: number, L: number, ceiling: (x: number, z: number, r: number) => number, lod: number | undefined): Shell[] {
    const out: Shell[] = []
    const xs = Array.from({length: W - 1}, (_, i) => (i + 1 - W / 2) * PITCH)
    const zs = Array.from({length: L - 1}, (_, j) => (j + 1 - L / 2) * PITCH)
    if (W >= 2 && L >= 2) {
        for (const x of xs) for (const z of zs) { const h = ceiling(x, z, TUBE_OD / 2); if (h > 0.5e-3) out.push(tube(x, z, h, lod)) }
    } else if (W === 1 && L >= 2) {
        for (const z of zs) { const h = ceiling(0, z, POST_D / 2); if (h > 0.5e-3) out.push(post(0, z, h, lod)) }
    } else if (L === 1 && W >= 2) {
        for (const x of xs) { const h = ceiling(x, 0, POST_D / 2); if (h > 0.5e-3) out.push(post(x, 0, h, lod)) }
    }
    return out
}

/** Centre of stud i of n along an axis, the footprint centred on the origin. */
export const gridAt = (i: number, n: number) => (i - (n - 1) / 2) * PITCH

/** The axle's cross section at its LOD (the arcs at the arm ends get fewer points further away). */
export const axleSection = (lod: number | undefined, clear = 0) => crossOutline(AXLE_D / 2 + clear, AXLE_ARM + 2 * clear, pick(lod, [3, 1, 0]))
