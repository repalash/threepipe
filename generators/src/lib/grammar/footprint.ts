// Polygon footprints (threepipe's own, not in symbios-shape): the plane geometry of a scope that carries a horizontal
// polygon (`Scope.footprint`, a prism's cross-section) instead of its full box. What the interpreter's ops do with it
// is in interpreter.ts, the roofs in roof-footprint.ts, the meshes in mesh.ts (`buildFootprintMesh`).
//
// Points here are `[x, z]` pairs in a scope's local metres (X right, Z the scope's depth), counter-clockwise seen from
// above (local +Y, the right-hand rule): their shoelace sum in (x, z) is negative. An edge from `a` to `b` has its
// outward normal `(−dz, dx)` and its inward normal `(dz, −dx)`, for its unit direction `(dx, dz)`.
//
// - `clipHalfPlane`: a simple polygon cut by a line, as Sutherland–Hodgman's half-plane pass but for concave polygons
//   too: the crossings with the line are paired along it, so the pieces come out separate (no zero-width bridges).
// - `offsetOutward`: the miter offset (each edge moved out, neighbours meeting at the moved lines' intersection, as
//   Clipper's `jtMiter` without its limit); checked to be a simple polygon.
// - `insetBySkeleton`: an inset as the straight skeleton's wavefront at that distance (skeleton.ts): exact where a
//   miter inset loses edges or splits, the border as each edge's strip of its skeleton face.

import {sliceScope} from './comp.js'
import {ShapeError} from './error.js'
import {type Quat, QUAT_IDENTITY, quatFromAxisAngle, quatMul, quatMulVec3, type Vec3, VEC3_X, VEC3_Y, vec3Add} from './math.js'
import type {Axis, FaceSelector} from './ops.js'
import {footprintScope, type Scope, scopeFootprintLocal} from './scope.js'
import {straightSkeleton} from './skeleton.js'

/** A point `[x, z]` in a scope's local metres */
export type P2 = [number, number]

/** The tolerance of "on a line" and "the same point", metres */
export const FOOTPRINT_EPS = 1e-9

/** Twice the signed area in (x, z) (negative: counter-clockwise seen from above) */
export function signedArea2(poly: readonly (readonly [number, number])[]): number {
    let a = 0
    for (let i = 0, n = poly.length; i < n; i++) {
        const p = poly[i], q = poly[(i + 1) % n]
        a += p[0] * q[1] - q[0] * p[1]
    }
    return a
}

/** The area (not signed) */
export function polygonAreaXZ(poly: readonly (readonly [number, number])[]): number {
    return Math.abs(signedArea2(poly)) / 2
}

/** The bounds `[minX, minZ, maxX, maxZ]` */
export function polygonBounds(poly: readonly (readonly [number, number])[]): [number, number, number, number] {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (const [x, z] of poly) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (z < z0) z0 = z
        if (z > z1) z1 = z
    }
    return [x0, z0, x1, z1]
}

/**
 * The polygon without repeated points (a closing copy of the first too) and without vertices on the line of their
 * neighbours (within `eps` of it), counter-clockwise seen from above. Its first point is the first one kept: a
 * clockwise polygon is reversed as `[p0, pn−1, …, p1]`, so edge 0 still starts at the first point.
 */
export function cleanPolygon(input: readonly (readonly [number, number])[], eps = FOOTPRINT_EPS): P2[] {
    let pts: P2[] = []
    for (const p of input) {
        const last = pts[pts.length - 1]
        if (!last || Math.abs(last[0] - p[0]) > eps || Math.abs(last[1] - p[1]) > eps) pts.push([p[0], p[1]])
    }
    while (pts.length > 1 && Math.abs(pts[0][0] - pts[pts.length - 1][0]) <= eps && Math.abs(pts[0][1] - pts[pts.length - 1][1]) <= eps) pts.pop()
    // drop collinear vertices until none is left (a removal can make its neighbour collinear)
    for (let changed = true; changed && pts.length >= 3;) {
        changed = false
        for (let i = 0; i < pts.length && pts.length >= 3; i++) {
            const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length]
            const abx = b[0] - a[0], abz = b[1] - a[1], acx = c[0] - a[0], acz = c[1] - a[1]
            const len = Math.hypot(acx, acz)
            // b's distance from the line a–c, and b not beyond the ends (a spike back is not collinear)
            const off = len > 0 ? Math.abs(abx * acz - abz * acx) / len : Math.hypot(abx, abz)
            const along = abx * acx + abz * acz
            if (off <= eps && along >= 0 && along <= len * len) {
                pts.splice(i, 1)
                changed = true
                i--
            }
        }
    }
    if (pts.length >= 3 && signedArea2(pts) > 0) pts = [pts[0], ...pts.slice(1).reverse()]
    return pts
}

/** Whether two segments touch or cross (closed segments) */
function segmentsIntersect(a: P2, b: P2, c: P2, d: P2): boolean {
    const o = (p: P2, q: P2, r: P2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d)
    if ((d1 > 0 && d2 < 0 || d1 < 0 && d2 > 0) && (d3 > 0 && d4 < 0 || d3 < 0 && d4 > 0)) return true
    const on = (p: P2, q: P2, r: P2) => Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) &&
        Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1])
    return d1 === 0 && on(c, d, a) || d2 === 0 && on(c, d, b) || d3 === 0 && on(a, b, c) || d4 === 0 && on(a, b, d)
}

/** Whether the polygon is simple: no two edges but neighbours touch, at least 3 points, an area (O(n²)) */
export function isSimplePolygon(poly: readonly P2[]): boolean {
    const n = poly.length
    if (n < 3 || Math.abs(signedArea2(poly)) <= FOOTPRINT_EPS) return false
    for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n]
        for (let j = i + 1; j < n; j++) {
            // neighbouring edges share a point
            if (j === i + 1 || (i === 0 && j === n - 1)) continue
            if (segmentsIntersect(a, b, poly[j], poly[(j + 1) % n])) return false
        }
    }
    return true
}

/** Whether a point is inside the polygon (even-odd; points on the boundary either way) */
export function pointInPolygon(x: number, z: number, poly: readonly (readonly [number, number])[]): boolean {
    let inside = false
    for (let i = 0, n = poly.length, j = n - 1; i < n; j = i++) {
        const [xi, zi] = poly[i], [xj, zj] = poly[j]
        if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside
    }
    return inside
}

/**
 * The parts of a simple polygon where `nx·x + nz·z ≥ c`, each a simple polygon with the input's orientation; none
 * when nothing of it is there. Vertices within `eps` of the line count as on the kept side. The polygon's crossings
 * of the line, sorted along it, pair up into the chords inside it (an exit, then the entry it leads to), which is
 * what Sutherland–Hodgman leaves as zero-width bridges between the parts of a concave polygon.
 */
export function clipHalfPlane(poly: readonly P2[], nx: number, nz: number, c: number, eps = FOOTPRINT_EPS): P2[][] {
    const n = poly.length
    if (n < 3) return []
    const f = poly.map(([x, z]) => {
        const v = nx * x + nz * z - c
        return Math.abs(v) <= eps ? 0 : v
    })
    if (f.every(v => v >= 0)) return [poly.map(p => [p[0], p[1]] as P2)]
    if (!f.some(v => v > 0)) return []
    // the ring of kept vertices and crossings
    interface Node {p: P2, cross: 0 | 1 | -1, s: number, pair?: number}
    const nodes: Node[] = []
    const along = (p: P2) => -nz * p[0] + nx * p[1]
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        if (f[i] >= 0) nodes.push({p: poly[i], cross: 0, s: 0})
        const inI = f[i] >= 0, inJ = f[j] >= 0
        if (inI === inJ) continue
        // the crossing (at an end on the line: that end)
        let p: P2
        if (f[i] === 0) p = [poly[i][0], poly[i][1]]
        else if (f[j] === 0) p = [poly[j][0], poly[j][1]]
        else {
            const t = f[i] / (f[i] - f[j])
            p = [poly[i][0] + (poly[j][0] - poly[i][0]) * t, poly[i][1] + (poly[j][1] - poly[i][1]) * t]
        }
        // 1: an entry (outside → kept), −1: an exit
        nodes.push({p, cross: inJ ? 1 : -1, s: along(p)})
    }
    const crossings = nodes.map((_, i) => i).filter(i => nodes[i].cross !== 0)
    if (crossings.length % 2 !== 0) throw new Error('footprint clip: an odd number of crossings')
    // along the line the crossings alternate, entry first for a polygon of positive area (in the (x, z) frame with
    // the line along (−nz, nx)), exit first for a negative one; ties (a vertex touching the line) follow the pattern
    const entryFirst = signedArea2(poly) > 0
    crossings.sort((a, b) => {
        const ds = nodes[a].s - nodes[b].s
        if (Math.abs(ds) > eps) return ds
        const ka = nodes[a].cross === 1 ? 0 : 1, kb = nodes[b].cross === 1 ? 0 : 1
        return entryFirst ? ka - kb : kb - ka
    })
    for (let k = 0; k < crossings.length; k += 2) {
        const a = crossings[k], b = crossings[k + 1]
        if (nodes[a].cross === nodes[b].cross) throw new Error('footprint clip: crossings do not alternate')
        nodes[a].pair = b
        nodes[b].pair = a
    }
    // walk: from an entry along the ring to the next exit, then along the line to that exit's entry, until back
    const used = new Set<number>()
    const pieces: P2[][] = []
    for (const start of crossings) {
        if (nodes[start].cross !== 1 || used.has(start)) continue
        const piece: P2[] = []
        let i = start
        for (let guard = 0; guard <= nodes.length * 2; guard++) {
            used.add(i)
            piece.push(nodes[i].p)
            let j = (i + 1) % nodes.length
            while (nodes[j].cross === 0) {
                piece.push(nodes[j].p)
                j = (j + 1) % nodes.length
            }
            // an exit: its point, then its pair (an entry)
            piece.push(nodes[j].p)
            i = nodes[j].pair!
            if (i === start) break
        }
        const cleaned = dedupe(piece, eps)
        if (cleaned.length >= 3 && Math.abs(signedArea2(cleaned)) > eps) pieces.push(cleaned)
    }
    return pieces
}

/** Without consecutive repeated points (within eps), the closing one too */
function dedupe(pts: P2[], eps: number): P2[] {
    const out: P2[] = []
    for (const p of pts) {
        const l = out[out.length - 1]
        if (!l || Math.abs(l[0] - p[0]) > eps || Math.abs(l[1] - p[1]) > eps) out.push(p)
    }
    while (out.length > 1 && Math.abs(out[0][0] - out[out.length - 1][0]) <= eps && Math.abs(out[0][1] - out[out.length - 1][1]) <= eps) out.pop()
    return out
}

/** The parts of a polygon inside the box `[x0, x1] × [z0, z1]` (two passes of `clipHalfPlane` per axis) */
export function clipToBox(poly: readonly P2[], x0: number, z0: number, x1: number, z1: number): P2[][] {
    let parts: P2[][] = [poly as P2[]]
    const pass = (nx: number, nz: number, c: number) => {
        parts = parts.flatMap(p => clipHalfPlane(p, nx, nz, c))
    }
    pass(1, 0, x0)
    pass(-1, 0, -x1)
    pass(0, 1, z0)
    pass(0, -1, -z1)
    return parts
}

/** An edge's unit direction and its inward normal (counter-clockwise seen from above) */
export function edgeFrame(a: readonly [number, number], b: readonly [number, number]): {dx: number, dz: number, len: number, mx: number, mz: number} {
    const ex = b[0] - a[0], ez = b[1] - a[1]
    const len = Math.hypot(ex, ez)
    const dx = len > 0 ? ex / len : 1, dz = len > 0 ? ez / len : 0
    return {dx, dz, len, mx: dz, mz: -dx}
}

/**
 * The polygon moved outward by `d` (> 0): each edge's line moved along its outward normal, each vertex where its two
 * moved lines meet (the miter; parallel neighbours: the vertex moved along the normal). Undefined when the result is
 * not a simple polygon (a deep concave corner folds over).
 */
export function offsetOutward(poly: readonly P2[], d: number): P2[] | undefined {
    const n = poly.length
    const out: P2[] = []
    for (let i = 0; i < n; i++) {
        const p = poly[i]
        const e1 = edgeFrame(poly[(i + n - 1) % n], p)
        const e2 = edgeFrame(p, poly[(i + 1) % n])
        // outward normals
        const n1x = -e1.mx, n1z = -e1.mz, n2x = -e2.mx, n2z = -e2.mz
        // the miter: p + d·(n1 + n2) / (1 + n1·n2)
        const k = 1 + n1x * n2x + n1z * n2z
        if (k < 1e-9) return undefined
        out.push([p[0] + d * (n1x + n2x) / k, p[1] + d * (n1z + n2z) / k])
    }
    return isSimplePolygon(out) ? out : undefined
}

/** One input edge's face of the straight skeleton, in (x, z) */
export interface FootprintFace {
    edge: number
    points: P2[]
}

/**
 * The straight skeleton of a footprint (skeleton.ts, run in the plan frame (x, −z), where counter-clockwise seen from
 * above is a positive area): each edge's face, counter-clockwise seen from above, containing its edge.
 */
export function footprintSkeleton(poly: readonly P2[]): FootprintFace[] {
    return straightSkeleton(poly.map(([x, z]) => [x, -z])).map(f => ({
        edge: f.edge,
        points: dedupe(f.points.map(([x, y]) => [x, -y]), FOOTPRINT_EPS),
    }))
}

/** The distance of a point inward from an edge's line */
export function inwardDistance(p: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number {
    const {mx, mz} = edgeFrame(a, b)
    return (p[0] - a[0]) * mx + (p[1] - a[1]) * mz
}

/** An inset: the polygons left at the distance (none when it collapses) and each edge's strip around them */
export interface Inset {
    inside: P2[][]
    border: {edge: number, polygon: P2[]}[]
}

/**
 * The inset of a footprint by `t` (> 0) as the wavefront of its straight skeleton at time `t`: each edge's skeleton
 * face is cut by the edge's line moved in by `t`; the inner parts' cut segments, chained, are the inside polygons
 * (several when the footprint pinches, none when it collapses), the outer parts are the border, one per edge (an
 * edge's whole face once `t` passes it). `faces` is the skeleton when known.
 */
export function insetBySkeleton(poly: readonly P2[], t: number, faces: FootprintFace[] = footprintSkeleton(poly)): Inset {
    const n = poly.length
    const segments: [P2, P2][] = []
    const border: Inset['border'] = []
    for (const face of faces) {
        const a = poly[face.edge], b = poly[(face.edge + 1) % n]
        const {dx, dz, mx, mz} = edgeFrame(a, b)
        const c = a[0] * mx + a[1] * mz + t
        for (const piece of clipHalfPlane(face.points, -mx, -mz, -c)) border.push({edge: face.edge, polygon: piece})
        for (const piece of clipHalfPlane(face.points, mx, mz, c)) {
            for (let i = 0; i < piece.length; i++) {
                const p = piece[i], q = piece[(i + 1) % piece.length]
                const fp = p[0] * mx + p[1] * mz - c, fq = q[0] * mx + q[1] * mz - c
                if (Math.abs(fp) > 1e-7 || Math.abs(fq) > 1e-7) continue
                // the wavefront runs the way its edge does
                if ((q[0] - p[0]) * dx + (q[1] - p[1]) * dz > FOOTPRINT_EPS) segments.push([p, q])
            }
        }
    }
    border.sort((x, y) => x.edge - y.edge)
    // chain the segments: each next one starts nearest where the last ended
    const inside: P2[][] = []
    const left = segments.slice()
    const tol = 1e-6
    while (left.length > 0) {
        const loop: P2[] = [left[0][0]]
        let end = left[0][1]
        const first = left[0][0]
        left.splice(0, 1)
        for (let guard = segments.length; guard > 0; guard--) {
            if (Math.hypot(end[0] - first[0], end[1] - first[1]) <= tol) break
            let best = -1, bestD = Infinity
            for (let k = 0; k < left.length; k++) {
                const dd = Math.hypot(left[k][0][0] - end[0], left[k][0][1] - end[1])
                if (dd < bestD) {
                    bestD = dd
                    best = k
                }
            }
            if (best < 0 || bestD > tol) break
            loop.push(left[best][0])
            end = left[best][1]
            left.splice(best, 1)
        }
        const cleaned = cleanPolygon(loop, 1e-7)
        if (cleaned.length >= 3 && polygonAreaXZ(cleaned) > 1e-9) inside.push(cleaned)
    }
    return {inside, border}
}

// ── Scopes with footprints: what the ops make of them

/**
 * The scope of a lot drawn as a polygon: `points` `[x, z]` in the lot's metres (either winding; repeated and
 * collinear points are dropped), a footprint (`size.y` 0, or `height`) at the polygon's bounds, no rotation. Throws
 * `InvalidNumericValue` for fewer than 3 points, a non-finite one, or a polygon that is not simple.
 */
export function scopeFromFootprint(points: readonly (readonly [number, number])[], height = 0): Scope {
    for (const p of points) if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) throw new ShapeError('InvalidNumericValue')
    const poly = cleanPolygon(points)
    if (!isSimplePolygon(poly)) throw new ShapeError('InvalidNumericValue')
    const s = footprintScope({position: [0, 0, 0], rotation: QUAT_IDENTITY, size: [1, 0, 1]}, poly, 0, height)
    if (!s) throw new ShapeError('InvalidNumericValue')
    return s
}

/**
 * The children of `parent` sliced along `axis` at `[offset, offset + size]` (`sliceScope`): a box's slice; for a
 * footprint along X or Z, its polygon clipped to the slab, a scope per piece (none when the slab misses it), each
 * tightened to its piece's bounds; along Y the slice keeps the footprint.
 */
export function slicePieces(parent: Scope, axis: Axis, offset: number, size: number): Scope[] {
    const s = sliceScope(parent, axis, offset, size)
    if (!parent.footprint) return [s]
    if (axis === 'Y') return [{...s, footprint: parent.footprint}]
    const local = scopeFootprintLocal(parent)!
    const [nx, nz] = axis === 'X' ? [1, 0] : [0, 1]
    const pieces = clipHalfPlane(local, nx, nz, offset).flatMap(p => clipHalfPlane(p, -nx, -nz, -(offset + size)))
    return pieces.flatMap(p => footprintScope(parent, cleanPolygon(p), 0, parent.size[1]) ?? [])
}

/**
 * The children of `parent` in the sub-box at `offset` of `size` (local, as `ShapeL`'s parts): the box, or for a
 * footprint its polygon clipped to the box's XZ, a scope per piece tightened to it (at the box's height and Y offset).
 */
export function subBoxPieces(parent: Scope, offset: Vec3, size: Vec3): Scope[] {
    if (!parent.footprint) return [{position: vec3Add(parent.position, quatMulVec3(parent.rotation, offset)), rotation: parent.rotation, size}]
    const local = scopeFootprintLocal(parent)!
    return clipToBox(local, offset[0], offset[2], offset[0] + size[0], offset[2] + size[2])
        .flatMap(p => footprintScope(parent, cleanPolygon(p), offset[1], size[1]) ?? [])
}

/** The rotation about local Y that turns local X to the horizontal direction (dx, dz): local Z is then (−dz, dx) */
export function yawToward(dx: number, dz: number): Quat {
    let a = Math.atan2(-dz, dx)
    // as the faces of a box: the front's turn is +π, the back's none
    if (Math.abs(Math.abs(a) - Math.PI) < 1e-12) a = Math.PI
    if (a === 0) return QUAT_IDENTITY
    return quatFromAxisAngle(VEC3_Y, a)
}

/** Which of a box's four sides an outward normal (nx, nz) is nearest: Front (−Z) and Back (+Z) win ties */
export function sideSelector(nx: number, nz: number): FaceSelector {
    const c: [FaceSelector, number][] = [['Front', -nz], ['Back', nz], ['Left', -nx], ['Right', nx]]
    let best = c[0]
    for (const k of c) if (k[1] > best[1] + 1e-9) best = k
    return best[0]
}

/** One face of `Comp(Faces)` on a footprint: its selector, its scope, and for a side its edge index and count */
export interface FootprintFaceScope {
    selector: FaceSelector
    scope: Scope
    side?: number
    sides?: number
}

/**
 * The faces of a footprint prism (`Comp(Faces)`): `Bottom` and `Top`, footprints (`size.y` 0) carrying the polygon
 * with local Y along their outward normal (the bottom turned over about X: its polygon mirrored in Z), so `Extrude`,
 * `Offset`, `Split(X|Z)` and `Roof` work on them as on the lot; then one side per edge, a face scope as a box's sides
 * (local X along the edge, left to right seen from outside, Y up, Z outward, `size.z` 0), selected by the box side its
 * normal is nearest (`sideSelector`), with its edge's index and the edge count (`split.i`, `split.n`).
 */
export function footprintFaces(scope: Scope): FootprintFaceScope[] {
    const fp = scope.footprint!
    const [sx, sy, sz] = scope.size
    const faces: FootprintFaceScope[] = []
    // the bottom: turned π about X at the far corner, so its Y points down; its polygon (u, 1 − w), wound back
    const flipped = [fp[0], ...fp.slice(1).reverse()].map(([u, w]) => [u, 1 - w] as const)
    faces.push({selector: 'Bottom', scope: {
        position: vec3Add(scope.position, quatMulVec3(scope.rotation, [0, 0, sz])),
        rotation: quatMul(scope.rotation, quatFromAxisAngle(VEC3_X, Math.PI)), size: [sx, 0, sz], footprint: flipped,
    }})
    faces.push({selector: 'Top', scope: {
        position: vec3Add(scope.position, quatMulVec3(scope.rotation, [0, sy, 0])), rotation: scope.rotation, size: [sx, 0, sz], footprint: fp,
    }})
    const local = scopeFootprintLocal(scope)!
    const n = local.length
    for (let i = 0; i < n; i++) {
        const a = local[i], b = local[(i + 1) % n]
        const {dx, dz, len} = edgeFrame(a, b)
        if (len <= 1e-9) continue
        faces.push({
            selector: sideSelector(-dz, dx), side: i, sides: n,
            scope: {position: vec3Add(scope.position, quatMulVec3(scope.rotation, [a[0], 0, a[1]])), rotation: quatMul(scope.rotation, yawToward(dx, dz)), size: [len, sy, 0]},
        })
    }
    return faces
}

/**
 * The edges of a footprint prism (`Comp(Edges)`), as `edgeDescs` gives a box's: `[class, origin, direction,
 * length]` in local coordinates, a vertical post at each vertex, then the bottom ring and the top ring, an edge each.
 */
export function footprintEdges(scope: Scope): ['Vertical' | 'Top' | 'Bottom', Vec3, Vec3, number][] {
    const local = scopeFootprintLocal(scope)!
    const sy = scope.size[1]
    const n = local.length
    const v: ['Vertical' | 'Top' | 'Bottom', Vec3, Vec3, number][] = []
    for (const [x, z] of local) v.push(['Vertical', [x, 0, z], VEC3_Y, sy])
    for (const [cls, y] of [['Bottom', 0], ['Top', sy]] as const) {
        for (let i = 0; i < n; i++) {
            const a = local[i], b = local[(i + 1) % n]
            const {dx, dz, len} = edgeFrame(a, b)
            v.push([cls, [a[0], y, a[1]], [dx, 0, dz], len])
        }
    }
    return v
}

/** The children of `Offset` on a footprint: the inside polygons and the border pieces, each with its edge */
export interface FootprintOffset {
    inside: Scope[]
    border: {scope: Scope, edge: number}[]
    edges: number
}

/**
 * `Offset(distance)` on a footprint, in its plane (XZ; the children keep the scope's height): a negative distance
 * insets by the straight skeleton's wavefront (`insetBySkeleton`: inside, zero or more polygons; border, each edge's
 * strip up to the inside, mitred where neighbours meet, an edge's whole skeleton face where the inset passed it); a
 * positive one outsets by the miter offset (`offsetOutward`: inside, the larger polygon; border, each edge's
 * quadrilateral between the two outlines), `OffsetTooLarge` when it folds over.
 */
export function offsetFootprint(scope: Scope, distance: number): FootprintOffset {
    const local = scopeFootprintLocal(scope)!
    const sy = scope.size[1]
    const n = local.length
    const toScope = (p: P2[]) => footprintScope(scope, cleanPolygon(p), 0, sy)
    if (distance < 0) {
        const {inside, border} = insetBySkeleton(local, -distance)
        return {
            inside: inside.flatMap(p => toScope(p) ?? []),
            border: border.flatMap(b => {
                const s = toScope(b.polygon)
                return s ? [{scope: s, edge: b.edge}] : []
            }),
            edges: n,
        }
    }
    const out = offsetOutward(local, distance)
    if (!out) throw new ShapeError('OffsetTooLarge')
    const border: FootprintOffset['border'] = []
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        const s = toScope([local[i], out[i], out[j], local[j]])
        if (s) border.push({scope: s, edge: i})
    }
    const inside = toScope(out)
    return {inside: inside ? [inside] : [], border, edges: n}
}
