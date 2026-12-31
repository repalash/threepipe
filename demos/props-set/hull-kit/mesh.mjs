/**
 * hull-kit/mesh.mjs: small JS mesh tools for the boats set (boats-set.spec.md 0.2, 0.3). Meshes are built here and
 * brought in with the `import` command (OBJ), as sack and rock-kit do: lofted hulls, rope groups, sails, rings.
 *
 * A mesh is {V: [[x, y, z]], F: [[i, j, k, ...]]}. Faces are written counter-clockwise seen from outside; `outward`
 * flips a closed mesh whose signed volume comes out negative, so no builder has to think about winding.
 */

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = a => Math.hypot(a[0], a[1], a[2])
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
/** Rotate v about a unit axis by an angle (Rodrigues). */
export function rotate(v, axis, angle) {
    const c = Math.cos(angle), s = Math.sin(angle), k = axis
    return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)))
}

export class Mesh {
    constructor() { this.V = []; this.F = [] }
    v(p) { this.V.push([...p]); return this.V.length - 1 }
    f(...idx) { this.F.push(idx); return this }
    append(m) { const o = this.V.length; for (const p of m.V) this.V.push([...p]); for (const f of m.F) this.F.push(f.map(i => i + o)); return this }
    map(fn) { this.V = this.V.map(fn); return this }
    get tris() { return this.F.reduce((s, f) => s + f.length - 2, 0) }
}

/** The signed volume of a closed mesh (divergence theorem over its fanned faces). */
export function volume(m) {
    let v = 0
    for (const f of m.F) for (let i = 1; i + 1 < f.length; i++) {
        const a = m.V[f[0]], b = m.V[f[i]], c = m.V[f[i + 1]]
        v += dot(a, cross(b, c)) / 6
    }
    return v
}
export function bounds(m) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (const p of m.V) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]) }
    return {min, max, size: max.map((v, i) => v - min[i])}
}
/** Flip every face of a closed mesh whose volume is negative (so it faces outward). */
export function outward(m) { if (volume(m) < 0) m.F = m.F.map(f => [...f].reverse()); return m }
export function toOBJ(m) {
    return m.V.map(v => `v ${v.map(x => x.toFixed(7)).join(' ')}`).join('\n') + '\n' + m.F.map(f => `f ${f.map(k => k + 1).join(' ')}`).join('\n') + '\n'
}

/**
 * A grid of rings: `rings[i][j]`, every ring the same length. `closed`: each ring is a loop (a tube's section).
 * `capStart`/`capEnd`: close the first/last ring with one n-gon (a loop ring) . Quads from ring i to i + 1.
 */
export function grid(rings, {closed = true, capStart = false, capEnd = false} = {}) {
    const m = new Mesh(), n = rings[0].length
    const idx = rings.map(r => { if (r.length !== n) throw new Error(`grid: ring of ${r.length}, want ${n}`); return r.map(p => m.v(p)) })
    const nj = closed ? n : n - 1
    // each quad as two triangles split on its shorter diagonal: a rule of the geometry, not of the winding, so two meshes
    // that share a surface (a shell's inner skin and the solid inside it) triangulate it the same way
    const d2 = (a, b) => { const p = m.V[a], q = m.V[b]; return (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 }
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < nj; j++) {
        const j1 = (j + 1) % n, a = idx[i][j], b = idx[i][j1], c = idx[i + 1][j1], d = idx[i + 1][j]
        if (a === d || b === c) { m.f(...[a, b, c, d].filter((v, k, arr) => arr.indexOf(v) === k)); continue }
        if (d2(a, c) <= d2(b, d) + 1e-15) { m.f(a, b, c); m.f(a, c, d) } else { m.f(a, b, d); m.f(b, c, d) }
    }
    if (capStart) m.f(...[...idx[0]].reverse())
    if (capEnd) m.f(...idx.at(-1))
    return m
}

/** Rotation-minimising frames along a polyline (double reflection, Wang et al. 2008): [{t, n, b}] per point. */
export function frames(path, up = [0, 1, 0]) {
    const T = path.map((p, i) => norm(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)])))
    let n0 = cross(T[0], up); if (len(n0) < 1e-6) n0 = cross(T[0], [1, 0, 0])
    n0 = norm(n0)
    const out = [{t: T[0], n: n0, b: cross(T[0], n0)}]
    for (let i = 0; i + 1 < path.length; i++) {
        const v1 = sub(path[i + 1], path[i]), c1 = dot(v1, v1)
        if (c1 < 1e-18) { out.push({...out[i], t: T[i + 1]}); continue }
        const rL = sub(out[i].n, mul(v1, 2 * dot(v1, out[i].n) / c1)), tL = sub(out[i].t, mul(v1, 2 * dot(v1, out[i].t) / c1))
        const v2 = sub(T[i + 1], tL), c2 = dot(v2, v2)
        const n = c2 < 1e-18 ? rL : sub(rL, mul(v2, 2 * dot(v2, rL) / c2))
        const nn = norm(sub(n, mul(T[i + 1], dot(n, T[i + 1]))))
        out.push({t: T[i + 1], n: nn, b: cross(T[i + 1], nn)})
    }
    return out
}

/** A round tube of `sides` along a polyline, radius r (or radii per point), capped ends (or a closed loop). */
export function tube(path, r, sides, {radii = null, closed = false, caps = true, up, phase = 0} = {}) {
    const P = closed ? [...path, path[0]] : path
    const fr = frames(P, up)
    const rings = P.map((p, i) => {
        const rr = (radii ? radii[i % path.length] : 1) * r, {n, b} = fr[i]
        return Array.from({length: sides}, (_, j) => { const a = 2 * Math.PI * (j + phase) / sides; return add(p, add(mul(n, rr * Math.cos(a)), mul(b, rr * Math.sin(a)))) })
    })
    if (closed) {
        // close the loop: the last ring is the first one (a rotation-minimising frame can drift; match by nearest phase)
        rings.pop()
        const m = grid(rings, {closed: true}), n = sides, last = rings.length - 1
        const first = rings[0], lr = rings[last]
        let best = 0, bd = Infinity
        for (let s = 0; s < n; s++) { const d = lr.reduce((acc, p, j) => acc + len(sub(p, first[(j + s) % n])), 0); if (d < bd) { bd = d; best = s } }
        for (let j = 0; j < n; j++) m.f(last * n + j, last * n + (j + 1) % n, (j + 1 + best) % n, (j + best) % n)
        return outward(m)
    }
    return outward(grid(rings, {closed: true, capStart: caps, capEnd: caps}))
}

/**
 * Revolve a [radial, axial] profile about the y axis (or `axis` x / z), `segs` round, from angle a0 to a1 (radians;
 * default a full turn). Points at radius 0 become one apex vertex. A partial turn is closed with flat end faces when
 * the profile is a closed loop (`loop`).
 */
export function revolve(profile, segs, {axis = 'y', a0 = 0, a1 = 2 * Math.PI, loop = false, center = [0, 0, 0]} = {}) {
    const full = Math.abs(a1 - a0 - 2 * Math.PI) < 1e-9
    const ns = full ? segs : segs + 1
    const place = (r, h, a) => {
        const c = Math.cos(a) * r, s = Math.sin(a) * r
        const p = axis === 'y' ? [c, h, -s] : axis === 'x' ? [h, c, s] : [c, s, h] // right-handed about +axis
        return add(p, center)
    }
    const m = new Mesh(), n = profile.length
    const id = profile.map(([r, h]) => r < 1e-12 ? [m.v(place(0, h, 0))] : Array.from({length: ns}, (_, k) => m.v(place(r, h, a0 + (a1 - a0) * k / segs))))
    const at = (i, k) => id[i].length === 1 ? id[i][0] : id[i][k % ns]
    const ni = loop ? n : n - 1
    for (let i = 0; i < ni; i++) {
        const i1 = (i + 1) % n
        for (let k = 0; k < segs; k++) {
            const k1 = full ? (k + 1) % ns : k + 1
            const q = [at(i, k), at(i, k1), at(i1, k1), at(i1, k)].filter((v, j, a) => a.indexOf(v) === j)
            if (q.length >= 3) m.f(...q)
        }
    }
    if (!full && loop) {
        m.f(...profile.map((_, i) => at(i, 0)))
        m.f(...profile.map((_, i) => at(i, segs)).reverse())
    }
    return outward(m)
}

/** A box mesh from min and max corners. */
export function boxMesh(min, max) {
    const [x0, y0, z0] = min, [x1, y1, z1] = max
    const m = new Mesh()
    const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]].map(p => m.v(p))
    m.f(P[0], P[3], P[2], P[1]); m.f(P[4], P[5], P[6], P[7]); m.f(P[0], P[1], P[5], P[4])
    m.f(P[3], P[7], P[6], P[2]); m.f(P[0], P[4], P[7], P[3]); m.f(P[1], P[2], P[6], P[5])
    return m
}

/** A prism: a closed 2D polygon `poly` ([u, v] points) in the plane spanned by unit vectors U, W at origin O, extruded by D. */
export function prism(poly, O, U, W, D) {
    const ring0 = poly.map(([u, v]) => add(O, add(mul(U, u), mul(W, v))))
    const ring1 = ring0.map(p => add(p, D))
    return outward(grid([ring0, ring1], {closed: true, capStart: true, capEnd: true}))
}

/** Apply a 3x3 rotation (rows) and a move to a mesh's points. */
export function transform(m, R, t = [0, 0, 0]) {
    m.V = m.V.map(p => [dot(R[0], p) + t[0], dot(R[1], p) + t[1], dot(R[2], p) + t[2]])
    return m
}
/** A rotation matrix (rows) about a unit axis by an angle. */
export function rotMat(axis, a) {
    const ex = rotate([1, 0, 0], axis, a), ey = rotate([0, 1, 0], axis, a), ez = rotate([0, 0, 1], axis, a)
    return [[ex[0], ey[0], ez[0]], [ex[1], ey[1], ez[1]], [ex[2], ey[2], ez[2]]]
}

/**
 * Bring a mesh in as a part: `import` (OBJ, no welding beyond 1e-7 m), named, in a slot (null: a helper, not a part).
 * `smooth`: the shading angle (degrees) run.mjs's finish uses for it.
 */
export function importMesh(b, name, slot, m, {smooth = 40, closed = true} = {}) {
    b.run({op: 'import', format: 'obj', data: Buffer.from(toOBJ(m)).toString('base64'), name, weld: 1e-7})
    if (slot !== null) { b.add(name, slot, closed); b.smooth.set(name, smooth) }
    return name
}
/** The commands of importMesh, for b.verify helpers (a solid made, measured and deleted inside a check). */
export const importCmd = (name, m) => ({op: 'import', format: 'obj', data: Buffer.from(toOBJ(m)).toString('base64'), name, weld: 1e-7})
