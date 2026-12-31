/**
 * dwellings/mesh.mjs: computed meshes for the rustic dwellings set (dwellings-set.spec.md 0.4). Not a prop.
 *
 * Soft and irregular parts (felt, canvas, hide, tarp, boughs, logs with their notches, snow blocks, rubble) are
 * computed here in world space, as closed meshes with their real thickness, and brought in with the `import` command
 * (OBJ), then checked like any part (closed, outward, volume). The sack (set 5) showed the way.
 *
 * A mesh is {V: [[x, y, z]...], F: [[i, j, k, ...]...]} (0-based). Every builder here returns a closed mesh wound
 * outward (checked by its signed volume and flipped if not), so meshes can be merged into one part when their
 * pieces do not intersect.
 *
 * Kernel bugs planned around (the brief): no sweep along a helix (every curved path is a computed tube, its frame
 * rotation-minimising, made here), nothing is joined after a rotation (everything is written in world space).
 */

/** a seeded generator in [0, 1) (mulberry32, as the sack) */
export const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
/** a value in [a, b) from a generator */
export const range = (r, a, b) => a + (b - a) * r()

export const add = (a, c) => a.map((v, i) => v + c[i])
export const sub = (a, c) => a.map((v, i) => v - c[i])
export const mul = (a, s) => a.map(v => v * s)
export const dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2]
export const cross = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]]
export const len = a => Math.hypot(...a)
export const norm = a => { const l = len(a) || 1; return a.map(v => v / l) }
export const lerp = (a, c, t) => a.map((v, i) => v + (c[i] - v) * t)

/** signed volume of a closed mesh (divergence theorem over its faces, fanned) */
export function meshVolume({V, F}) {
    let v = 0
    for (const f of F) for (let i = 1; i + 1 < f.length; i++) v += dot(V[f[0]], cross(V[f[i]], V[f[i + 1]])) / 6
    return v
}

/** a closed mesh wound outward: flipped when its signed volume is negative */
export function outward(m) {
    if (meshVolume(m) < 0) for (const f of m.F) f.reverse()
    return m
}

/** world bounds of a mesh */
export function bounds({V}) {
    const min = [0, 1, 2].map(i => Math.min(...V.map(v => v[i]))), max = [0, 1, 2].map(i => Math.max(...V.map(v => v[i])))
    return {min, max, size: max.map((v, i) => v - min[i])}
}

/** several meshes as one (their pieces must not intersect each other: a closed part of separate shells) */
export function merge(list) {
    const V = [], F = []
    for (const m of list) { const o = V.length; V.push(...m.V); for (const f of m.F) F.push(f.map(k => k + o)) }
    return {V, F}
}

export const toObj = ({V, F}) => V.map(v => `v ${v.map(x => x.toFixed(6)).join(' ')}`).join('\n') + '\n' + F.map(f => `f ${f.map(k => k + 1).join(' ')}`).join('\n') + '\n'

/**
 * Bring a computed mesh in as a part: `import` (OBJ, base64) under `name`, added in `slot`, shaded smooth below
 * `smooth` degrees. `closed: false` for an open sheet (the khana's ribbons at LOD 2). Returns the name.
 * The import welds vertices closer than 0.1 mm: builders keep distinct vertices further apart than that.
 */
export function importMesh(b, name, slot, m, {smooth = 40, closed = true} = {}) {
    if (closed) outward(m)
    b.run({op: 'import', data: Buffer.from(toObj(m)).toString('base64'), format: 'obj', name})
    b.add(name, slot, closed)
    b.smooth.set(name, smooth)
    ;(b._meshes ??= new Map()).set(name, m) // kept for the builder's own measured checks (vertices, volume)
    return name
}

/**
 * A closed mesh from rings of points: R[i] is the i-th ring (N points each, in order round it). The ends are capped:
 * 'ngon' (one face: a flat, convex end), 'fan' (a centre point: a domed or uneven end), a point [x, y, z] (fan to that
 * point: a pointed tip), or null (open: only with `closed: false`).
 */
export function ringsMesh(R, {start = 'ngon', end = 'ngon'} = {}) {
    const N = R[0].length, V = [], F = []
    for (const ring of R) V.push(...ring)
    const at = (i, j) => i * N + ((j % N) + N) % N
    for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < N; j++) F.push([at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)])
    const cap = (i, how, rev) => {
        if (!how) return
        if (how === 'ngon') { const f = Array.from({length: N}, (_, j) => at(i, j)); F.push(rev ? f.reverse() : f); return }
        const c = how === 'fan' ? mul(R[i].reduce((s, p) => add(s, p), [0, 0, 0]), 1 / N) : how
        V.push(c); const ci = V.length - 1
        for (let j = 0; j < N; j++) F.push(rev ? [ci, at(i, j + 1), at(i, j)] : [ci, at(i, j), at(i, j + 1)])
    }
    cap(0, start, true); cap(R.length - 1, end, false)
    return outward({V, F})
}

/**
 * Rotation-minimising frames along a polyline (double reflection, Wang et al. 2008): [{p, t, u, v}] with t the
 * tangent and u, v the section's axes. `up` seeds the first frame's v (projected off the tangent). No helix twist.
 */
export function frames(path, up = [0, 1, 0]) {
    const n = path.length
    const T = path.map((p, i) => norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])))
    let v = sub(up, mul(T[0], dot(up, T[0])))
    if (len(v) < 1e-6) v = Math.abs(T[0][0]) < 0.9 ? cross(T[0], [1, 0, 0]) : cross(T[0], [0, 0, 1])
    v = norm(v)
    const out = [{p: path[0], t: T[0], u: norm(cross(v, T[0])), v}]
    for (let i = 0; i + 1 < n; i++) {
        const v1 = sub(path[i + 1], path[i]), c1 = dot(v1, v1)
        if (c1 < 1e-18) { out.push({...out[i], p: path[i + 1]}); continue }
        const rL = sub(out[i].v, mul(v1, 2 / c1 * dot(v1, out[i].v))), tL = sub(out[i].t, mul(v1, 2 / c1 * dot(v1, out[i].t)))
        const v2 = sub(T[i + 1], tL), c2 = dot(v2, v2)
        const vn = c2 < 1e-18 ? rL : sub(rL, mul(v2, 2 / c2 * dot(v2, rL)))
        const vv = norm(vn)
        out.push({p: path[i + 1], t: T[i + 1], u: norm(cross(vv, T[i + 1])), v: vv})
    }
    return out
}

/**
 * A tube along a path: `sides` points round each frame at radius `r` (a number, or (i, s) => r or [ru, rv] with s the
 * fraction along the path: a taper, an oval). `phase` turns the section. Ends: as ringsMesh ('ngon' default).
 */
export function tube(path, r, sides, {start = 'ngon', end = 'ngon', phase = 0, up, shape, startY, endY} = {}) {
    const fr = frames(path, up)
    let L = 0
    const S = [0]
    for (let i = 1; i < path.length; i++) S.push(L += len(sub(path[i], path[i - 1])))
    const R = fr.map((f, i) => {
        const s = L > 0 ? S[i] / L : 0
        const rr = typeof r === 'function' ? r(i, s) : r
        const [ru, rv] = Array.isArray(rr) ? rr : [rr, rr]
        return Array.from({length: sides}, (_, j) => {
            const a = phase + 2 * Math.PI * j / sides
            const k = shape ? shape(i, s, a) : 1
            return add(f.p, add(mul(f.u, ru * k * Math.cos(a)), mul(f.v, rv * k * Math.sin(a))))
        })
    })
    // an end cut level (a pole's butt standing on the ground): its ring slid along the tangent onto the plane y = c
    const level = (ring, t, c) => ring.map(p => add(p, mul(t, (c - p[1]) / t[1])))
    if (startY !== undefined) R[0] = level(R[0], fr[0].t, startY)
    if (endY !== undefined) R[R.length - 1] = level(R.at(-1), fr.at(-1).t, endY)
    return ringsMesh(R, {start, end})
}

/**
 * A closed loop of rope (a lashing turn) round the convex hull of `pts` ([x, z] points in a horizontal plane at
 * height y), `gap` clear of them, tube radius `r`, `n` points round, `sides` round the tube.
 */
export function lashLoop(pts, y, r, gap, n, sides) {
    // the hull (gift wrapping), then offset by r + gap with rounded corners: sample directions round the circle and
    // take the support point in each, so the path is convex and smooth
    const path = []
    for (let k = 0; k < n; k++) {
        const a = 2 * Math.PI * k / n, d = [Math.cos(a), Math.sin(a)]
        let best = pts[0], bd = -Infinity
        for (const p of pts) { const s = p[0] * d[0] + p[1] * d[1]; if (s > bd) { bd = s; best = p } }
        path.push([best[0] + d[0] * (r + gap), y, best[1] + d[1] * (r + gap)])
    }
    // a closed tube: rings round each path point, joined back to the first
    const fr = frames([...path, path[0], path[1]], [0, 1, 0]).slice(0, n)
    const R = fr.map(f => Array.from({length: sides}, (_, j) => { const a = 2 * Math.PI * j / sides; return add(f.p, add(mul(f.u, r * Math.cos(a)), mul(f.v, r * Math.sin(a)))) }))
    const V = R.flat(), F = []
    for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) {
        const a = i * sides + j, c = i * sides + (j + 1) % sides, i1 = (i + 1) % n
        F.push([a, c, i1 * sides + (j + 1) % sides, i1 * sides + j])
    }
    return outward({V, F})
}

/** the outline points of an ellipse's section [x, z]: a tilted round pole cut by a horizontal plane */
export const ellipsePts = (cx, cz, ax, az, n = 16) => Array.from({length: n}, (_, k) => [cx + ax * Math.cos(2 * Math.PI * k / n), cz + az * Math.sin(2 * Math.PI * k / n)])

/**
 * A closed sheet of thickness `t` from a parametric surface S(u, v) (u, v in [0, 1]): the outer face is S, the inner
 * face is S moved by t against its normal (∂S/∂u × ∂S/∂v, flipped by `flip`), and the rim closes the edges. With
 * `closedU` the sheet wraps round in u (a drum, a cone's skirt): only the v edges have a rim.
 * Grid nu x nv cells. `inner(u, v, p, n)` may give the inner point instead (a sheet whose thickness varies).
 */
export function sheet(S, nu, nv, t, {closedU = false, flip = false, inner, tri = false} = {}) {
    const cu = closedU ? nu : nu + 1
    // the grid first; normals from the grid's own differences (central inside, one-sided at an open edge), so a
    // surface that is not smooth at its edge (a ragged hem) still gets a sound normal
    const G = []
    for (let i = 0; i < cu; i++) { const row = []; for (let j = 0; j <= nv; j++) row.push(S(i / nu, j / nv)); G.push(row) }
    const g = (i, j) => G[closedU ? ((i % cu) + cu) % cu : Math.max(0, Math.min(cu - 1, i))][Math.max(0, Math.min(nv, j))]
    const outer = [], inn = []
    for (let i = 0; i < cu; i++) for (let j = 0; j <= nv; j++) {
        const p = G[i][j], du = sub(g(i + 1, j), g(i - 1, j)), dv = sub(g(i, j + 1), g(i, j - 1))
        let n = norm(cross(du, dv)); if (flip) n = mul(n, -1)
        outer.push(p); inn.push(inner ? inner(i / nu, j / nv, p, n) : sub(p, mul(n, t)))
    }
    const V = [...outer, ...inn], F = [], M = cu * (nv + 1)
    const id = (i, j) => (((i % cu) + cu) % cu) * (nv + 1) + j
    const ni = closedU ? nu : nu
    for (let i = 0; i < ni; i++) for (let j = 0; j < nv; j++) {
        const a = id(i, j), c = id(i + 1, j), d = id(i + 1, j + 1), e = id(i, j + 1)
        // tri(A, C, D, E): each face cell split here, on A-D when it returns true, else on C-E, so a builder can follow
        // the faces as built (cellPt with the same rule)
        if (tri) {
            if (tri(V[a], V[c], V[d], V[e])) F.push([a, c, d], [a, d, e]); else F.push([a, c, e], [c, d, e])
            if (tri(V[M + a], V[M + c], V[M + d], V[M + e])) F.push([M + a, M + e, M + d], [M + a, M + d, M + c]); else F.push([M + a, M + e, M + c], [M + c, M + e, M + d])
        } else { F.push([a, c, d, e]); F.push([M + a, M + e, M + d, M + c]) }
    }
    // the rim: along the v = 0 and v = 1 edges, and (open in u) the u = 0 and u = 1 edges
    for (let i = 0; i < ni; i++) {
        F.push([id(i, 0), M + id(i, 0), M + id(i + 1, 0), id(i + 1, 0)])
        F.push([id(i + 1, nv), M + id(i + 1, nv), M + id(i, nv), id(i, nv)])
    }
    if (!closedU) for (let j = 0; j < nv; j++) {
        F.push([id(0, j + 1), M + id(0, j + 1), M + id(0, j), id(0, j)])
        F.push([id(nu, j), M + id(nu, j), M + id(nu, j + 1), id(nu, j + 1)])
    }
    return outward({V, F})
}

/** an axis-aligned box */
export function boxMesh(min, max) {
    const [a, c] = [min, max]
    const V = [[a[0], a[1], a[2]], [c[0], a[1], a[2]], [c[0], c[1], a[2]], [a[0], c[1], a[2]], [a[0], a[1], c[2]], [c[0], a[1], c[2]], [c[0], c[1], c[2]], [a[0], c[1], c[2]]]
    return outward({V, F: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]]})
}

/** a closed mesh from a bottom and a top polygon of the same count (a frustum, a wedge, a tilted block) */
export function loft(bottom, top) { return ringsMesh([bottom, top]) }

/**
 * A rubble stone: a rounded block of about `size` [x, y, z] centred on the origin, its faces gently uneven, its
 * corners knocked off (a superellipsoid, exponent ~3.5, with a seeded low-frequency wobble ±6%, flattened bed faces
 * top and bottom so it lies on a course). `seg` sets the grid (8 at LOD 0, 6, 4).
 */
export function stone(seed, size, {seg = 8, bed = true, p = 3.5} = {}) {
    const r = rng(seed), w = Array.from({length: 4}, () => [range(r, 0, 2 * Math.PI), range(r, 0, 2 * Math.PI), range(r, -0.06, 0.06)])
    const [a, bb, c] = size.map(s => s / 2), e = 2 / p
    const sg = (x, k) => Math.sign(x) * Math.abs(x) ** k
    const R = []
    for (let i = 1; i < seg; i++) {
        const th = -Math.PI / 2 + Math.PI * i / seg, ring = []
        for (let j = 0; j < 2 * seg; j++) {
            const ph = 2 * Math.PI * j / (2 * seg)
            const wob = 1 + w.reduce((s, [p1, p2, amp], k) => s + amp * Math.sin((k + 1) * ph + p1) * Math.cos((k % 2 + 1) * th + p2), 0)
            let y = bb * sg(Math.sin(th), e)
            if (bed) y = Math.max(-bb * 0.97, Math.min(bb * 0.97, y * 1.08)) // flattened beds
            ring.push([a * wob * sg(Math.cos(th), e) * sg(Math.cos(ph), e), y, c * wob * sg(Math.cos(th), e) * sg(Math.sin(ph), e)])
        }
        R.push(ring)
    }
    const pole = bed ? 0.97 * bb : bb // (on the flat beds: the poles too, so a stone lies flat on another)
    return ringsMesh(R, {start: [0, -pole, 0], end: [0, pole, 0]})
}

/** move / scale / turn about y a mesh's vertices (in place; returns it) */
export function xform(m, {move = [0, 0, 0], scale = 1, rotY = 0, rotX = 0, rotZ = 0} = {}) {
    const cy = Math.cos(rotY), sy = Math.sin(rotY), cx = Math.cos(rotX), sx = Math.sin(rotX), cz = Math.cos(rotZ), sz = Math.sin(rotZ)
    m.V = m.V.map(([x, y, z]) => {
        x *= scale; y *= scale; z *= scale
        ;[y, z] = [y * cx - z * sx, y * sx + z * cx]
        ;[x, y] = [x * cz - y * sz, x * sz + y * cz]
        ;[x, z] = [x * cy + z * sy, -x * sy + z * cy]
        return [x + move[0], y + move[1], z + move[2]]
    })
    return m
}

/** total length of a polyline */
export const pathLength = P => P.slice(1).reduce((s, p, i) => s + len(sub(p, P[i])), 0)

/**
 * A closed solid from an outer and an inner grid of the same shape (O[i][j], I[i][j]: i across, j along): the outer
 * face, the inner face and the four rims. For a block or a panel whose faces are computed point by point (a snow
 * block on the dome, its joint edges cut down).
 */
export function gridSolid(O, I) {
    const ni = O.length, nj = O[0].length, M = ni * nj, V = [...O.flat(), ...I.flat()], F = []
    const id = (i, j) => i * nj + j
    for (let i = 0; i + 1 < ni; i++) for (let j = 0; j + 1 < nj; j++) {
        F.push([id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)])
        F.push([M + id(i, j), M + id(i, j + 1), M + id(i + 1, j + 1), M + id(i + 1, j)])
    }
    for (let i = 0; i + 1 < ni; i++) {
        F.push([id(i, 0), M + id(i, 0), M + id(i + 1, 0), id(i + 1, 0)])
        F.push([id(i + 1, nj - 1), M + id(i + 1, nj - 1), M + id(i, nj - 1), id(i, nj - 1)])
    }
    for (let j = 0; j + 1 < nj; j++) {
        F.push([id(0, j + 1), M + id(0, j + 1), M + id(0, j), id(0, j)])
        F.push([id(ni - 1, j), M + id(ni - 1, j), M + id(ni - 1, j + 1), id(ni - 1, j + 1)])
    }
    return outward({V, F})
}

/**
 * The outline of meshes at a height: slice every triangle (inspect's vertices and faceVerts, world space) by the plane
 * y = h and return, per sector of `n` round the y axis, the largest radius of the cut (NaN where nothing is cut).
 */
export function sliceOutline(items, h, n = 12) {
    const out = new Array(n).fill(NaN)
    const note = p => { const a = (Math.atan2(p[2], p[0]) + 2 * Math.PI) % (2 * Math.PI), k = Math.min(n - 1, Math.floor(a / (2 * Math.PI / n))), rr = Math.hypot(p[0], p[2]); if (!(out[k] >= rr)) out[k] = rr }
    for (const {V, F} of items) for (const f of F) for (let e = 0; e < f.length; e++) {
        const a = V[f[e]], c = V[f[(e + 1) % f.length]]
        if ((a[1] - h) * (c[1] - h) > 0 || a[1] === c[1]) continue
        const t = (h - a[1]) / (c[1] - a[1]); note([a[0] + (c[0] - a[0]) * t, h, a[2] + (c[2] - a[2]) * t])
    }
    return out
}
/** inspect results (detail: true) as meshes {V, F} in world space */
export const inspected = res => res.map(x => ({V: (x.data?.vertices ?? []).map(v => (Array.isArray(v) ? v : v.co ?? v.position).map((q, i) => q + (x.data?.position?.[i] ?? 0))), F: x.data?.faceVerts ?? []}))

/**
 * A point on a `tri` sheet's face as built: corners A (i, j), C (i + 1, j), D (i + 1, j + 1), E (i, j + 1) of the cell,
 * f across it and t along it; the cell is split on A-D.
 */
export function cellPt(A, C, D, E, f, t, ad = true) {
    if (ad) return t <= f ? add(A, add(mul(sub(C, A), f - t), mul(sub(D, A), t))) : add(A, add(mul(sub(E, A), t - f), mul(sub(D, A), f)))
    return f + t <= 1 ? add(A, add(mul(sub(C, A), f), mul(sub(E, A), t))) : add(D, add(mul(sub(E, D), 1 - f), mul(sub(C, D), 1 - t)))
}

/** a closed tetrahedron (a knot, a wedge of rubble) from four points */
export function tetra(a, c, d, e) { return outward({V: [a, c, d, e], F: [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]]}) }

/**
 * Every pair of the given parts whose boxes overlap (more than 0.05 mm on every axis, as run.mjs's overlap check) and
 * that the builder has not already declared (an allowed overlap or a touch), is declared a touch: run.mjs then checks
 * it by a real Manifold intersection (it must have no volume). So nothing is allowed by its box alone. `parts`:
 * [{name, m}] (computed meshes, before import, in world space); `skip(a, c)` leaves a pair out.
 */
export function touchAllOverlaps(b, parts, why = 'their boxes overlap: checked clear by real intersection', skip = () => false) {
    const match = (pat, n) => pat.endsWith('*') ? n.startsWith(pat.slice(0, -1)) : pat === n
    const declared = (a, c) => b.checks.allowOverlap.some(p => (match(p.a, a) && match(p.b, c)) || (match(p.a, c) && match(p.b, a)))
    const bs = parts.filter(p => p.m && p.slot !== null).map(p => ({n: p.name, bb: bounds(p.m)}))
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const A = bs[i], C = bs[j]
        if (![0, 1, 2].every(k => Math.min(A.bb.max[k], C.bb.max[k]) - Math.max(A.bb.min[k], C.bb.min[k]) > 0.05e-3)) continue
        if (declared(A.n, C.n) || skip(A.n, C.n)) continue
        b.touches(A.n, C.n, why)
    }
}
