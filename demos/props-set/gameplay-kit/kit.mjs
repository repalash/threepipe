/**
 * The gameplay set's shared helpers (gameplay-set.spec.md 0.4): computed meshes brought in with `import` (OBJ), the
 * ring loft that blades, limbs, grips and stocks are made of, a 2D ear-clipping triangulation for caps, polygon offsets,
 * and the mass and balance check (2.2). Not an asset.
 *
 * A computed mesh is checked like any part once it is in: run.mjs measures it closed, outward, and by real
 * intersection against its neighbours. `put` orients it outward first (by its signed volume) so no builder has to.
 */
import {MM} from '../lib.mjs'

/** a mesh being computed: vertices [x, y, z] and faces (vertex index lists, any winding; `put` fixes it) */
export class Mesh {
    constructor() { this.V = []; this.F = [] }
    v(p) { this.V.push(p); return this.V.length - 1 }
    f(...ix) { this.F.push(ix); return this }
    /** append another mesh (a second shell of the same part) */
    merge(m) { const o = this.V.length; this.V.push(...m.V); for (const f of m.F) this.F.push(f.map(i => i + o)); return this }
    map(fn) { this.V = this.V.map(fn); return this }
    volume() {
        let v = 0
        for (const f of this.F) for (let i = 1; i + 1 < f.length; i++) {
            const [a, b, c] = [this.V[f[0]], this.V[f[i]], this.V[f[i + 1]]]
            v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
        }
        return v
    }
    /** the volume's centroid (for the balance estimates a builder tunes with; the checks measure the geometry) */
    centroid() {
        let v = 0; const c = [0, 0, 0]
        for (const f of this.F) for (let i = 1; i + 1 < f.length; i++) {
            const [a, b, d] = [this.V[f[0]], this.V[f[i]], this.V[f[i + 1]]]
            const dv = (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6
            v += dv; for (let k = 0; k < 3; k++) c[k] += dv * (a[k] + b[k] + d[k]) / 4
        }
        return c.map(x => x / v)
    }
    tris() { return this.F.reduce((s, f) => s + f.length - 2, 0) }
    obj() {
        if (this.volume() < 0) for (const f of this.F) f.reverse()
        return this.V.map(v => `v ${v.map(x => x.toFixed(7)).join(' ')}`).join('\n') + '\n' + this.F.map(f => `f ${f.map(k => k + 1).join(' ')}`).join('\n') + '\n'
    }
}

/** bring a computed mesh in as a part (`slot` null: a helper or cutter, not a part) */
export function put(b, name, slot, mesh, {smooth = 30, closed = true} = {}) {
    orient(mesh)
    if (closed) { const bad = openEdges(mesh); if (bad) throw new Error(`${name}: the computed mesh is not closed and consistently wound (${bad} edges)`) }
    // faces are triangulated here (ear clipping for planar n-gons) so the importer never fans a concave cap
    const m = new Mesh(); m.V = mesh.V
    for (const f of mesh.F) { if (f.length <= 4) m.F.push(f); else for (const t of triangulateFace(mesh.V, f)) m.F.push(t) }
    b.run({op: 'import', format: 'obj', name, weld: 1e-7, data: Buffer.from(m.obj()).toString('base64')})
    if (slot === null) return name
    b.add(name, slot, closed)
    b.smooth.set(name, smooth)
    return name
}

/** make the faces' winding consistent across shared edges (each connected piece follows its first face; obj() then
 *  turns the whole mesh outward by its volume): Blender's Recalculate Normals, for meshes written by hand */
export function orient(m) {
    const key = (a, b) => a < b ? `${a},${b}` : `${b},${a}`, adj = new Map()
    m.F.forEach((f, i) => f.forEach((v, k) => { const e = key(v, f[(k + 1) % f.length]); if (!adj.has(e)) adj.set(e, []); adj.get(e).push(i) }))
    const seen = new Array(m.F.length).fill(false)
    const dirOf = (f, a, b) => { for (let k = 0; k < f.length; k++) { if (f[k] === a && f[(k + 1) % f.length] === b) return 1; if (f[k] === b && f[(k + 1) % f.length] === a) return -1 } return 0 }
    for (let s0 = 0; s0 < m.F.length; s0++) {
        if (seen[s0]) continue
        seen[s0] = true; const q = [s0]
        while (q.length) {
            const i = q.pop(), f = m.F[i]
            for (let k = 0; k < f.length; k++) {
                const a = f[k], b = f[(k + 1) % f.length]
                for (const j of adj.get(key(a, b)) ?? []) {
                    if (seen[j]) continue
                    if (dirOf(m.F[j], a, b) === 1) m.F[j].reverse() // a neighbour must run the shared edge the other way
                    seen[j] = true; q.push(j)
                }
            }
        }
    }
    return m
}

/** edges not used exactly once each way (0 for a closed, consistently wound mesh) */
export function openEdges(m) {
    const E = new Map()
    for (const f of m.F) for (let i = 0; i < f.length; i++) { const k = f[i] + ',' + f[(i + 1) % f.length]; E.set(k, (E.get(k) ?? 0) + 1) }
    let bad = 0
    for (const [k, c] of E) { const [a, b] = k.split(','); if (c !== 1 || E.get(b + ',' + a) !== 1) bad++ }
    return bad
}

/**
 * Rings to a closed mesh: `rings` are loops of the same vertex count (or a single point: an apex), in order along the
 * part. Open ends are capped (a planar n-gon, triangulated by ear clipping at export) unless they are apexes.
 */
export function loft(rings, {cap0 = true, cap1 = true} = {}) {
    const m = new Mesh()
    const ids = rings.map(r => r.length === 1 || !Array.isArray(r[0]) ? [m.v(Array.isArray(r[0]) ? r[0] : r)] : r.map(p => m.v(p)))
    for (let i = 0; i + 1 < ids.length; i++) {
        const A = ids[i], B = ids[i + 1]
        if (A.length === 1 && B.length === 1) continue
        if (A.length === 1) { for (let j = 0; j < B.length; j++) m.f(A[0], B[(j + 1) % B.length], B[j]); continue }
        if (B.length === 1) { for (let j = 0; j < A.length; j++) m.f(A[j], A[(j + 1) % A.length], B[0]); continue }
        for (let j = 0; j < A.length; j++) { const j1 = (j + 1) % A.length; m.f(A[j], A[j1], B[j1], B[j]) }
    }
    if (cap0 && ids[0].length > 2) m.f(...[...ids[0]].reverse())
    if (cap1 && ids.at(-1).length > 2) m.f(...ids.at(-1))
    return m
}

/** a prism: a closed 2D polygon (any winding, may be concave) extruded along axis 'x' | 'y' | 'z' from a0 to a1.
 *  The polygon's coordinates are the other two axes in order (x: [y, z]; y: [z, x]; z: [x, y]). */
export function prism(poly, axis, a0, a1) {
    const lift = (p, a) => axis === 'x' ? [a, p[0], p[1]] : axis === 'y' ? [p[1], a, p[0]] : [p[0], p[1], a]
    return loft([poly.map(p => lift(p, a0)), poly.map(p => lift(p, a1))])
}

/** a prism with chamfered edges (c) at both ends, for a convex polygon (the chamfer is an inward offset) */
export function chamferPrism(poly, axis, a0, a1, c) {
    if (!c) return prism(poly, axis, a0, a1)
    const lift = (p, a) => axis === 'x' ? [a, p[0], p[1]] : axis === 'y' ? [p[1], a, p[0]] : [p[0], p[1], a]
    const inner = offset(poly, -c)
    return loft([inner.map(p => lift(p, a0)), poly.map(p => lift(p, a0 + c)), poly.map(p => lift(p, a1 - c)), inner.map(p => lift(p, a1))])
}

/** miter offset of a closed 2D polygon by d (outward positive, whatever the winding) */
export function offset(poly, d) {
    const s = Math.sign(area(poly)) || 1, n = poly.length
    return poly.map((p, i) => {
        const a = poly[(i + n - 1) % n], c = poly[(i + 1) % n]
        const e1 = norm2([p[0] - a[0], p[1] - a[1]]), e2 = norm2([c[0] - p[0], c[1] - p[1]])
        // outward normals (for a counter-clockwise polygon, the right of each edge)
        const n1 = [e1[1] * s, -e1[0] * s], n2 = [e2[1] * s, -e2[0] * s]
        const m = norm2([n1[0] + n2[0], n1[1] + n2[1]]), k = d / Math.max(0.2, m[0] * n1[0] + m[1] * n1[1])
        return [p[0] + m[0] * k, p[1] + m[1] * k]
    })
}
export const area = pts => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0) / 2
const norm2 = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l] }

/** ear clipping of a planar 3D face (projected on its dominant plane) */
export function triangulateFace(V, f) {
    const P = f.map(i => V[i])
    // the face normal (Newell)
    const nrm = [0, 0, 0]
    for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length]; nrm[0] += (a[1] - c[1]) * (a[2] + c[2]); nrm[1] += (a[2] - c[2]) * (a[0] + c[0]); nrm[2] += (a[0] - c[0]) * (a[1] + c[1]) }
    const k = [0, 1, 2].reduce((m, i) => Math.abs(nrm[i]) > Math.abs(nrm[m]) ? i : m, 0)
    const [u, w] = [[1, 2], [2, 0], [0, 1]][k]
    const pts = P.map(p => [p[u], p[w]])
    const sgn = Math.sign(nrm[k]) || 1
    const idx = pts.map((_, i) => i), out = []
    const cross = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sgn
    // a vertex on the ear's boundary blocks it too (a notch point on the diagonal)
    const inside = (p, a, b, c) => cross(a, b, p) >= -1e-16 && cross(b, c, p) >= -1e-16 && cross(c, a, p) >= -1e-16
    let guard = 0
    while (idx.length > 3 && guard++ < 10000) {
        let cut = false
        for (let i = 0; i < idx.length; i++) {
            const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length]
            const [a, b, c] = [pts[ia], pts[ib], pts[ic]]
            if (cross(a, b, c) <= 1e-16) continue
            if (idx.some(j => j !== ia && j !== ib && j !== ic && inside(pts[j], a, b, c))) continue
            out.push([f[ia], f[ib], f[ic]]); idx.splice(i, 1); cut = true; break
        }
        if (!cut) { // degenerate: fan the rest
            for (let i = 1; i + 1 < idx.length; i++) out.push([f[idx[0]], f[idx[i]], f[idx[i + 1]]])
            return out
        }
    }
    out.push(idx.map(i => f[i]))
    return out
}

/** a ring of n points of a superellipse (a x c half sizes, exponent p: 2 an ellipse, large a rounded box) in the plane
 *  spanned by unit vectors u and w at centre o */
export function ring(o, u, w, a, c, n, p = 2, phase = 0) {
    const out = []
    for (let j = 0; j < n; j++) {
        const t = phase + 2 * Math.PI * j / n, ct = Math.cos(t), st = Math.sin(t)
        const x = a * Math.sign(ct) * Math.abs(ct) ** (2 / p), y = c * Math.sign(st) * Math.abs(st) ** (2 / p)
        out.push([0, 1, 2].map(k => o[k] + u[k] * x + w[k] * y))
    }
    return out
}

/** a rounded-rectangle loop in 2D (w x h, radius r, k points per corner), counter-clockwise from +x */
export function rrect(w, h, r, k = 4, cx = 0, cy = 0) {
    const pts = []
    const cs = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 1], [-w / 2 + r, -h / 2 + r, 2], [w / 2 - r, -h / 2 + r, 3]]
    for (const [x, y, q] of cs) for (let i = 0; i <= k; i++) {
        const a = (q + i / k) * Math.PI / 2
        pts.push([cx + x + r * Math.cos(a), cy + y + r * Math.sin(a)])
    }
    return r > 0 && k > 0 ? pts : [[cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2], [cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2]]
}

export const add3 = (a, b) => a.map((v, i) => v + b[i])
export const sub3 = (a, b) => a.map((v, i) => v - b[i])
export const mul3 = (a, k) => a.map(v => v * k)
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len3 = a => Math.hypot(...a)
export const unit3 = a => mul3(a, 1 / (len3(a) || 1))
export const smooth01 = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }

/**
 * The mass and the point of balance (spec 2.2), from the geometry: the item cut into `n` slabs across `axis` (between
 * lo and hi), each slab's volume of each part measured (a box intersected with a copy of the part), times its density
 * (g/cm³). Reports the total mass against [want, tol] and the balance point measured from `ref` (towards +axis)
 * against an optional pass band [lo, hi] (m), or reported only.
 */
export function massBalance(b, label, parts, {axis = 'y', lo, hi, n = 40, ref, mass, tol = 0.08, band, bounds = {}}) {
    const ai = {x: 0, y: 1, z: 2}[axis], cmds = [], cells = []
    const w = (hi - lo) / n, BIG = 1
    for (let k = 0; k < n; k++) {
        const a = lo + k * w, c = a + w
        const sz = [BIG, BIG, BIG]; sz[ai] = w; const pos = [0, 0, 0]; pos[ai] = (a + c) / 2
        let any = false
        for (const [p, rho] of Object.entries(parts)) {
            const bb = bounds[p]
            if (bb && (bb[1] < a || bb[0] > c)) continue // the part's own extent along the axis, when the builder knows it
            if (!any) { cmds.push({op: 'primitive', type: 'cube', name: `__slab${k}`, width: sz[0], height: sz[1], depth: sz[2], position: pos}); any = true }
            cmds.push({op: 'duplicate', object: p, name: `__slab${k}-${p}`},
                {op: 'boolean', object: `__slab${k}-${p}`, with: `__slab${k}`, operation: 'INTERSECT', cutters: 'keep'},
                {op: 'measure', mode: 'topology', object: `__slab${k}-${p}`},
                {op: 'delete', object: `__slab${k}-${p}`})
            cells.push({k, p, rho, x: (a + c) / 2, at: cmds.length - 2})
        }
        if (any) cmds.push({op: 'delete', object: `__slab${k}`})
    }
    b.verify(label, cmds, r => {
        let m = 0, mx = 0
        const per = {}
        for (const c of cells) {
            const v = r[c.at]?.data?.[0]?.volume ?? 0
            const kg = v * 1e6 * c.rho / 1000 // m³ -> cm³ x g/cm³ -> kg
            m += kg; mx += kg * c.x; per[c.p] = (per[c.p] ?? 0) + kg
        }
        const pob = mx / m, from = (pob - ref) * (axis === 'y' ? 1 : 1)
        const parts = Object.entries(per).map(([p, kg]) => `${p} ${(kg * 1000).toFixed(0)}`).join(', ')
        const out = [{label: `mass (g: ${parts})`, got: `${(m * 1000).toFixed(0)} g`, want: mass ? `${(mass * 1000).toFixed(0)} g ±${(tol * 100).toFixed(0)}%` : 'reported', ok: mass ? Math.abs(m - mass) <= tol * mass : true}]
        out.push({label: 'point of balance from the guard', got: `${(from / MM).toFixed(1)} mm`, want: band ? `${(band[0] / MM).toFixed(0)} to ${(band[1] / MM).toFixed(0)} mm` : 'reported', ok: band ? from >= band[0] && from <= band[1] : true})
        return out
    })
}

/** a verify that reads the vertices of `object` (inspect, detail) and hands them to fn(vertices) */
export function verts(b, label, object, fn) {
    b.verify(label, [{op: 'inspect', object, detail: true, limit: 1000000}], r => {
        const d = r[0]?.data, pos = d?.position ?? [0, 0, 0]
        const V = (d?.vertices ?? []).map(v => Array.isArray(v) ? v : v.co ?? v.position).filter(Boolean).map(v => v.map((x, i) => x + pos[i]))
        return fn(V)
    })
}

/** a verify: bounds of objects (measure), handed to fn({name: {min, max, size}}) */
export function boundsOf(b, label, objects, fn) {
    b.verify(label, [{op: 'measure', mode: 'bounds', object: objects}], r => fn(Object.fromEntries((r[0]?.data ?? []).map(x => [x.name, x]))))
}

/** a verify: the real intersection volume of a and c (copies), handed to fn(volume) */
export function intersects(b, label, a, c, fn, pre = [], post = []) {
    const t = `__x-${label.replace(/[^a-z0-9]/gi, '').slice(0, 24)}`
    b.verify(label, [...pre, {op: 'duplicate', object: a, name: t}, {op: 'boolean', object: t, with: c, operation: 'INTERSECT', cutters: 'keep'},
        {op: 'measure', mode: 'topology', object: t}, {op: 'delete', object: t}, ...post], r => fn(r[pre.length + 2]?.data?.[0]?.volume ?? 0))
}

/** a socket for the ground pose of a held item: where it lies, and the ground's frame in the model (`up` out of the
 *  ground, `fwd` along it); a game lays the item by the inverse of this frame */
export function rest(b, position, up, fwd) { b.socket('rest', null, position, {y: up, z: fwd}) }

/** a ring prism: the band between a closed outer polygon and an inner one of the same count (2D, the other two axes as
 *  in `prism`), extruded along axis from a0 to a1 */
export function ringPrism(outer, inner, axis, a0, a1) {
    const lift = (p, a) => axis === 'x' ? [a, p[0], p[1]] : axis === 'y' ? [p[1], a, p[0]] : [p[0], p[1], a]
    const m = new Mesh(), n = outer.length
    const o0 = outer.map(p => m.v(lift(p, a0))), o1 = outer.map(p => m.v(lift(p, a1)))
    const i0 = inner.map(p => m.v(lift(p, a0))), i1 = inner.map(p => m.v(lift(p, a1)))
    for (let j = 0; j < n; j++) {
        const k = (j + 1) % n
        m.f(o0[j], o0[k], o1[k], o1[j]) // outside
        m.f(i0[k], i0[j], i1[j], i1[k]) // inside (facing in)
        m.f(o0[k], o0[j], i0[j], i0[k]) // the a0 end
        m.f(o1[j], o1[k], i1[k], i1[j]) // the a1 end
    }
    return m
}

/**
 * A coil spring as a computed tube (never a sweep along a helix: its frame twists, a known bug): `turns` turns of a
 * helix of coil radius R about the y axis at (cx, cz), wire radius r, its frame the analytic one (the normal towards the
 * axis), the ends cut square and capped; fitted so its lowest and highest points are y0 and y1 exactly.
 */
export function coilSpring(cx, cz, R, r, turns, y0, y1, {perTurn = 16, sides = 8} = {}) {
    const build = (pitch) => {
        const n = Math.round(turns * perTurn), rings = []
        for (let i = 0; i <= n; i++) {
            const t = turns * 2 * Math.PI * i / n, y = pitch * t / (2 * Math.PI)
            const c = [cx + R * Math.cos(t), y, cz + R * Math.sin(t)]
            const T = unit3([-R * Math.sin(t), pitch / (2 * Math.PI), R * Math.cos(t)]), N = [-Math.cos(t), 0, -Math.sin(t)], B = cross3(T, N)
            rings.push(Array.from({length: sides}, (_, j) => { const a = 2 * Math.PI * j / sides; return add3(c, add3(mul3(N, r * Math.cos(a)), mul3(B, r * Math.sin(a)))) }))
        }
        return loft(rings)
    }
    let pitch = (y1 - y0 - 2 * r) / turns, m
    for (let it = 0; it < 8; it++) {
        m = build(pitch)
        const ys = m.V.map(v => v[1]), h = Math.max(...ys) - Math.min(...ys)
        pitch *= (y1 - y0 - (h - pitch * turns)) / (pitch * turns)
    }
    m = build(pitch)
    const lo = Math.min(...m.V.map(v => v[1]))
    m.map(v => [v[0], v[1] - lo + y0, v[2]])
    return {m, pitch}
}

/** a closed tube of rings: the last ring joins back to the first (a ring of sections round a loop, or the sections of
 *  a ring-shaped part), no caps */
export function loftClosed(rings) {
    const m = loft([...rings, rings[0]], {cap0: false, cap1: false}), n = rings[0].length, last = rings.length * n
    m.F = m.F.map(f => f.map(i => i >= last ? i - last : i)); m.V.length = last
    return m
}

/**
 * A motion check for movers that turn together when run.mjs's cannot (it moves a part's direct children only: a round
 * in a cylinder on a crane is a grandchild): copies of `movers`, fused, turned through `angles` (degrees, about axis
 * 'x' | 'y' | 'z' through pivot) must not pass into the fused copies of `others` (a sliver thinner than 0.01 mm is a
 * touch, as run.mjs judges).
 */
export function turnCheck(b, label, movers, others, pivot, axis, angles) {
    const o = '__tc-o', cmds = [...others.map((n, i) => ({op: 'duplicate', object: n, name: i ? `${o}-${i}` : o})),
        ...(others.length > 1 ? [{op: 'boolean', object: o, with: others.slice(1).map((_, i) => `${o}-${i + 1}`), operation: 'UNION'}] : [])]
    const at = []
    for (const a of angles) {
        const t = `__tc-${String(a).replace('-', 'm').replace('.', 'p')}`
        cmds.push(...movers.map((n, i) => ({op: 'duplicate', object: n, name: i ? `${t}-${i}` : t})))
        if (movers.length > 1) cmds.push({op: 'boolean', object: t, with: movers.slice(1).map((_, i) => `${t}-${i + 1}`), operation: 'UNION'})
        cmds.push({op: 'transform', object: t, angle: a * Math.PI / 180, axis, pivot}, {op: 'boolean', object: t, with: o, operation: 'INTERSECT', cutters: 'keep'},
            {op: 'measure', mode: 'topology', object: t}, {op: 'delete', object: t})
        at.push([a, cmds.length - 2])
    }
    cmds.push({op: 'delete', object: o})
    b.verify(label, cmds, r => {
        const bad = at.map(([a, i]) => [a, r[i]?.data?.[0]]).filter(([, d]) => (d?.volume ?? 0) > 1e-9 && Math.min(...(d.bounds?.size ?? [0]), d.area > 0 ? 2 * d.volume / d.area : 0) >= 0.01 * MM)
        return {got: bad.length ? bad.map(([a, d]) => `${a}°: ${(d.volume * 1e9).toFixed(0)} mm³`).join('; ') : 'clear', want: `clear at ${angles.join(', ')}°`, ok: !bad.length}
    })
}
