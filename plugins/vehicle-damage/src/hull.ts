/**
 * A damage body's hull cells (the grid of the lattice's outer nodes), and the convex hull planes and the eroded hull of
 * a point set: the Rapier adapter's rounded hull cells (see RapierDamageBody's `_rebuildHull`) and the crush's pair
 * hulls (crush.ts). Pure TypeScript, no imports.
 *
 * The hull is the incremental algorithm of de Berg, Cheong, van Kreveld, Overmars, "Computational Geometry: Algorithms
 * and Applications" (3rd ed., 2008), section 11.2 (each point outside the hull so far removes the faces it sees and joins
 * the horizon), with the points in their given order (deterministic). The erosion clips a box with the hull's planes
 * moved in, as a convex polyhedron is clipped by a plane (Sutherland and Hodgman 1974, per face, plus the cap).
 */

/**
 * A damage body's hull cells: the outer lattice nodes in a grid of `slices` cells along the body (z) and `across` (x),
 * overlapping by `overlap` (m), picked by their rest positions (so a cell follows its own nodes as they are crushed),
 * each cell's points (xyz) at `positions`. By cell, along then across (`j * across + k`); a cell may be empty.
 */
export function hullCells(lattice: {restPos: ArrayLike<number>, numOuter: number}, positions: ArrayLike<number>, slices: number, across: number, overlap: number): number[][] {
    const rp = lattice.restPos, n = lattice.numOuter
    let zMin = Infinity, zMax = -Infinity, xMin = Infinity, xMax = -Infinity
    for (let i = 0; i < n; i++) {
        zMin = Math.min(zMin, rp[3 * i + 2]); zMax = Math.max(zMax, rp[3 * i + 2])
        xMin = Math.min(xMin, rp[3 * i]); xMax = Math.max(xMax, rp[3 * i])
    }
    const kz = slices, kx = across
    const wz = (zMax - zMin) / kz, wx = (xMax - xMin) / kx, ov = overlap
    const cells: number[][] = Array.from({length: kz * kx}, () => [])
    for (let i = 0; i < n; i++) {
        const z = rp[3 * i + 2], x = rp[3 * i]
        for (let j = 0; j < kz; j++) {
            if (z < zMin + j * wz - ov || z > zMin + (j + 1) * wz + ov) continue
            for (let k = 0; k < kx; k++) {
                if (x < xMin + k * wx - ov || x > xMin + (k + 1) * wx + ov) continue
                cells[j * kx + k].push(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2])
            }
        }
    }
    return cells
}

/** A plane `n . x = d` (n a unit vector): the half-space `n . x <= d`. */
export interface Plane {nx: number, ny: number, nz: number, d: number}

interface Face {a: number, b: number, c: number, nx: number, ny: number, nz: number, d: number, alive: boolean}

/**
 * The outward planes of the convex hull of `points` (xyz), one per hull triangle; null when the points span no volume.
 * Each plane is moved out to the farthest point along its normal, so it supports the point set exactly, whatever the
 * precision of a sliver triangle's normal.
 */
export function hullPlanes(points: ArrayLike<number>): Plane[] | null {
    const n = Math.floor(points.length / 3)
    if (n < 4) return null
    const P = (i: number, k: number) => points[3 * i + k]
    let lo = Infinity, hi = -Infinity
    for (let i = 0; i < 3 * n; i++) { lo = Math.min(lo, points[i]); hi = Math.max(hi, points[i]) }
    const eps = 1e-9 * Math.max(1, hi - lo)

    // the first tetrahedron: the extreme points along x, the farthest from their line, the farthest from their plane
    // (vector arithmetic written out: temporary arrays and spread hypot calls were most of a hull's cost)
    let i0 = 0, i1 = 0
    for (let i = 1; i < n; i++) { if (P(i, 0) < P(i0, 0)) i0 = i; if (P(i, 0) > P(i1, 0)) i1 = i }
    if (i0 === i1) return null
    const ex = P(i1, 0) - P(i0, 0), ey = P(i1, 1) - P(i0, 1), ez = P(i1, 2) - P(i0, 2)
    let i2 = -1, best = eps * Math.hypot(ex, ey, ez)
    for (let i = 0; i < n; i++) {
        const sx = P(i, 0) - P(i0, 0), sy = P(i, 1) - P(i0, 1), sz = P(i, 2) - P(i0, 2)
        const a = Math.hypot(ey * sz - ez * sy, ez * sx - ex * sz, ex * sy - ey * sx)
        if (a > best) { best = a; i2 = i }
    }
    if (i2 < 0) return null
    const fx = P(i2, 0) - P(i0, 0), fy = P(i2, 1) - P(i0, 1), fz = P(i2, 2) - P(i0, 2)
    const mx = ey * fz - ez * fy, my = ez * fx - ex * fz, mz = ex * fy - ey * fx
    let i3 = -1
    best = eps * Math.hypot(mx, my, mz)
    for (let i = 0; i < n; i++) {
        const v = Math.abs(mx * (P(i, 0) - P(i0, 0)) + my * (P(i, 1) - P(i0, 1)) + mz * (P(i, 2) - P(i0, 2)))
        if (v > best) { best = v; i3 = i }
    }
    if (i3 < 0) return null

    const faces: Face[] = []
    // directed edge (u -> v) of a live face: the face's index
    const edges = new Map<number, number>()
    const key = (u: number, v: number) => u * n + v
    const addFace = (a: number, b: number, c: number) => {
        const ux = P(b, 0) - P(a, 0), uy = P(b, 1) - P(a, 1), uz = P(b, 2) - P(a, 2)
        const vx = P(c, 0) - P(a, 0), vy = P(c, 1) - P(a, 1), vz = P(c, 2) - P(a, 2)
        const m0 = uy * vz - uz * vy, m1 = uz * vx - ux * vz, m2 = ux * vy - uy * vx, l = Math.hypot(m0, m1, m2) || 1
        const f: Face = {a, b, c, nx: m0 / l, ny: m1 / l, nz: m2 / l, d: 0, alive: true}
        f.d = f.nx * P(a, 0) + f.ny * P(a, 1) + f.nz * P(a, 2)
        edges.set(key(a, b), faces.length); edges.set(key(b, c), faces.length); edges.set(key(c, a), faces.length)
        faces.push(f)
    }
    // wound so the normals point away from the fourth vertex
    if (mx * (P(i3, 0) - P(i0, 0)) + my * (P(i3, 1) - P(i0, 1)) + mz * (P(i3, 2) - P(i0, 2)) > 0) {
        addFace(i0, i2, i1); addFace(i0, i1, i3); addFace(i1, i2, i3); addFace(i2, i0, i3)
    } else {
        addFace(i0, i1, i2); addFace(i0, i3, i1); addFace(i1, i3, i2); addFace(i2, i3, i0)
    }

    const visible: number[] = [], horizon: number[] = []
    for (let p = 0; p < n; p++) {
        if (p === i0 || p === i1 || p === i2 || p === i3) continue
        const px = P(p, 0), py = P(p, 1), pz = P(p, 2)
        visible.length = 0
        for (let f = 0; f < faces.length; f++) {
            const F = faces[f]
            if (F.alive && F.nx * px + F.ny * py + F.nz * pz - F.d > eps) visible.push(f)
        }
        if (!visible.length) continue
        // the horizon: edges of the visible faces whose other face is not visible (flat: u0 v0 u1 v1 ...)
        horizon.length = 0
        for (const f of visible) faces[f].alive = false
        const side = (u: number, v: number) => {
            const g = edges.get(key(v, u))
            if (g !== undefined && faces[g].alive) horizon.push(u, v)
        }
        for (const f of visible) { const F = faces[f]; side(F.a, F.b); side(F.b, F.c); side(F.c, F.a) }
        for (const f of visible) {
            const F = faces[f]
            edges.delete(key(F.a, F.b)); edges.delete(key(F.b, F.c)); edges.delete(key(F.c, F.a))
        }
        // the new faces keep the winding of the visible faces they replace
        for (let h = 0; h < horizon.length; h += 2) addFace(horizon[h], horizon[h + 1], p)
    }

    // one plane per facet: the coplanar triangles of a facet (a flat panel's grid of points) give the same plane
    const planes: Plane[] = []
    for (const F of faces) {
        if (!F.alive) continue
        let d = -Infinity
        for (let i = 0; i < n; i++) d = Math.max(d, F.nx * P(i, 0) + F.ny * P(i, 1) + F.nz * P(i, 2))
        if (planes.some(q => Math.abs(q.nx - F.nx) + Math.abs(q.ny - F.ny) + Math.abs(q.nz - F.nz) < 1e-9 && Math.abs(q.d - d) <= eps)) continue
        planes.push({nx: F.nx, ny: F.ny, nz: F.nz, d})
    }
    return planes
}

type Pt = [number, number, number]

/** A convex polyhedron (its faces as vertex loops) clipped to the half-space `n . x <= d`, with the cap face added. */
function clip(faces: Pt[][], nx: number, ny: number, nz: number, d: number, eps: number): Pt[][] {
    const out: Pt[][] = [], cap: Pt[] = []
    const s = (p: Pt) => nx * p[0] + ny * p[1] + nz * p[2] - d
    for (const f of faces) {
        const poly: Pt[] = []
        for (let i = 0; i < f.length; i++) {
            const a = f[i], b = f[(i + 1) % f.length], sa = s(a), sb = s(b)
            if (sa <= eps) {
                poly.push(a)
                if (sa >= -eps) cap.push(a)
            }
            if (sa < -eps && sb > eps || sa > eps && sb < -eps) {
                const t = sa / (sa - sb)
                const q: Pt = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]
                poly.push(q); cap.push(q)
            }
        }
        if (poly.length >= 3) out.push(poly)
    }
    if (cap.length >= 3) {
        // the cap's points in order around their centre, on the plane (duplicates dropped)
        const c: Pt = [0, 0, 0]
        for (const p of cap) { c[0] += p[0] / cap.length; c[1] += p[1] / cap.length; c[2] += p[2] / cap.length }
        // a basis of the plane
        const ax: Pt = Math.abs(nx) < 0.9 ? [0, nz, -ny] : [-nz, 0, nx]
        const la = Math.hypot(...ax)
        const u: Pt = [ax[0] / la, ax[1] / la, ax[2] / la]
        const w: Pt = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]]
        const ang = (p: Pt) => {
            const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2]
            return Math.atan2(x * w[0] + y * w[1] + z * w[2], x * u[0] + y * u[1] + z * u[2])
        }
        const sorted = cap.map(p => ({p, a: ang(p)})).sort((A, B) => A.a - B.a).map(e => e.p)
        const loop: Pt[] = []
        for (const p of sorted) {
            const q = loop[loop.length - 1]
            if (!q || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > eps) loop.push(p)
        }
        while (loop.length > 1 && Math.hypot(loop[0][0] - loop[loop.length - 1][0], loop[0][1] - loop[loop.length - 1][1], loop[0][2] - loop[loop.length - 1][2]) <= eps) loop.pop()
        if (loop.length >= 3) out.push(loop)
    }
    return out
}

/**
 * The vertices (xyz) of the convex hull of `points` eroded by `r`: the points at least `r` inside each of its faces, whose
 * Minkowski sum with a ball of radius `r` (a rounded convex hull of radius `r`) is the hull with its edges and corners
 * rounded. Vertices closer than `merge` to one kept before are dropped (nearly parallel faces cut corners into clusters
 * of vertices fractions of a millimetre apart). Null when the points span no volume or the hull is too thin for `r`
 * (nothing, or no volume, is left).
 */
export function erodedHull(points: ArrayLike<number>, r: number, merge = 0): Float64Array | null {
    const clipped = clippedHull(points, r)
    if (!clipped) return null
    const {faces, eps} = clipped
    const out: number[] = [], tol = Math.max(merge, eps)
    for (const f of faces) for (const p of f) {
        let dup = false
        for (let i = 0; i < out.length && !dup; i += 3) {
            const dx = out[i] - p[0], dy = out[i + 1] - p[1], dz = out[i + 2] - p[2]
            // farther than tol along an axis is farther than tol (hypot is at least each component): no hypot call, which
            // made this merge most of a hull cell's cost
            if (dx > tol || dx < -tol || dy > tol || dy < -tol || dz > tol || dz < -tol) continue
            dup = Math.hypot(dx, dy, dz) <= tol
        }
        if (!dup) out.push(p[0], p[1], p[2])
    }
    return Float64Array.from(out)
}

/**
 * The convex hull of `points` eroded by `r` (0: the hull itself) as faces (vertex loops, counter-clockwise seen from
 * outside), with its planes (the hull's, moved in by `r`) and the tolerance used; null when nothing, or no volume, is
 * left. A box around the points (moved in by `r`) clipped by each plane.
 */
function clippedHull(points: ArrayLike<number>, r: number): {faces: Pt[][], planes: Plane[], eps: number} | null {
    const planes = hullPlanes(points)
    if (!planes) return null
    const n = Math.floor(points.length / 3)
    const lo: Pt = [Infinity, Infinity, Infinity], hi: Pt = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], points[3 * i + k]); hi[k] = Math.max(hi[k], points[3 * i + k])
    }
    const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])
    const eps = 1e-9 * Math.max(1, size)
    // the bounding box moved in by r (its planes support the points too)
    const [x0, y0, z0] = [lo[0] + r, lo[1] + r, lo[2] + r], [x1, y1, z1] = [hi[0] - r, hi[1] - r, hi[2] - r]
    if (!(x0 < x1 && y0 < y1 && z0 < z1)) return null
    let faces: Pt[][] = [
        [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]],
        [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]],
        [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    ]
    for (const p of planes) {
        faces = clip(faces, p.nx, p.ny, p.nz, p.d - r, eps)
        if (faces.length < 4) return null
    }
    // a volume left (a flat remainder has none): the faces' signed volumes from the first vertex (divergence theorem)
    const o = faces[0][0]
    let volume = 0
    for (const f of faces) for (let i = 1; i + 1 < f.length; i++) {
        const a = f[0], b = f[i], c = f[i + 1]
        const ax = a[0] - o[0], ay = a[1] - o[1], az = a[2] - o[2], bx = b[0] - o[0], by = b[1] - o[1], bz = b[2] - o[2]
        const cx = c[0] - o[0], cy = c[1] - o[1], cz = c[2] - o[2]
        volume += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)
    }
    if (!(Math.abs(volume) / 6 > eps * size * size)) return null
    return {faces, planes, eps}
}

/**
 * The convex hull of `points` (xyz) as a polyhedron: its corner vertices (xyz; points closer than `merge` m merged), and
 * one face per facet, a loop of vertex indices counter-clockwise seen from outside, with its outward unit normal (xyz per
 * face). The form cannon-es's ConvexPolyhedron takes. Null when the points span no volume.
 */
export function hullPolyhedron(points: ArrayLike<number>, merge = 1e-6): {vertices: number[], faces: number[][], normals: number[]} | null {
    const clipped = clippedHull(points, 0)
    if (!clipped) return null
    const {faces: loops, planes, eps} = clipped, tol = Math.max(merge, eps)
    // the corners, merged
    const vertices: number[] = []
    for (const f of loops) for (const p of f) {
        let dup = false
        for (let i = 0; i < vertices.length && !dup; i += 3) dup = Math.hypot(vertices[i] - p[0], vertices[i + 1] - p[1], vertices[i + 2] - p[2]) <= tol
        if (!dup) vertices.push(p[0], p[1], p[2])
    }
    // a face per plane: the corners on it in order around their centre (the clipped loops can hold a facet twice, a box
    // face that is also a hull plane's cap)
    const faces: number[][] = [], normals: number[] = [], nv = vertices.length / 3
    for (const pl of planes) {
        const on: number[] = []
        for (let i = 0; i < nv; i++) if (Math.abs(pl.nx * vertices[3 * i] + pl.ny * vertices[3 * i + 1] + pl.nz * vertices[3 * i + 2] - pl.d) <= tol) on.push(i)
        if (on.length < 3) continue
        let cx = 0, cy = 0, cz = 0
        for (const i of on) { cx += vertices[3 * i] / on.length; cy += vertices[3 * i + 1] / on.length; cz += vertices[3 * i + 2] / on.length }
        // a basis of the plane (as clip's cap): the angle about the normal grows counter-clockwise seen from outside
        const ax: Pt = Math.abs(pl.nx) < 0.9 ? [0, pl.nz, -pl.ny] : [-pl.nz, 0, pl.nx]
        const la = Math.hypot(...ax), u: Pt = [ax[0] / la, ax[1] / la, ax[2] / la]
        const w: Pt = [pl.ny * u[2] - pl.nz * u[1], pl.nz * u[0] - pl.nx * u[2], pl.nx * u[1] - pl.ny * u[0]]
        const ang = (i: number) => {
            const x = vertices[3 * i] - cx, y = vertices[3 * i + 1] - cy, z = vertices[3 * i + 2] - cz
            return Math.atan2(x * w[0] + y * w[1] + z * w[2], x * u[0] + y * u[1] + z * u[2])
        }
        faces.push(on.map(i => ({i, a: ang(i)})).sort((A, B) => A.a - B.a).map(e => e.i))
        normals.push(pl.nx, pl.ny, pl.nz)
    }
    if (faces.length < 4) return null
    // the vertices on a face (a corner left only on a merged duplicate is dropped)
    const used = new Map<number, number>(), out: number[] = []
    for (const f of faces) for (let k = 0; k < f.length; k++) {
        let j = used.get(f[k])
        if (j === undefined) { used.set(f[k], j = out.length / 3); out.push(vertices[3 * f[k]], vertices[3 * f[k] + 1], vertices[3 * f[k] + 2]) }
        f[k] = j
    }
    return {vertices: out, faces, normals}
}
