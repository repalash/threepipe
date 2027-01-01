/**
 * roads: computed meshes for the roads and rail kit (roads-set.spec.md). Every part of the kit is a closed mesh built
 * here in JS and brought in with the `import` command (as the sack is): a 2D section lofted along a route (kerbs, layers,
 * rails, the ballast bed with its facets), a heightfield slab (a junction's layers, cut to their region by a boolean),
 * or a few shells merged into one part (kerb units, sleepers, pads).
 *
 * Conventions: sections are [u, v] polygons (u across the route, to its left; v up), in either winding. A route frame
 * is {p: [x, z], t: [tx, tz]} (t a unit tangent); its left normal is n = [-tz, tx] (a road along +x has its left kerb
 * at +z, the spec's frame). Every mesh is made outward-facing by its signed volume.
 */

export const EPS = 1e-9

/** signed area of a 2D polygon */
export function area2(pts) {
    let a = 0
    for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]; a += ax * by - bx * ay }
    return a / 2
}

/** ear clipping of a simple 2D polygon (either winding): triangles as index triples, counter-clockwise */
export function earClip(pts) {
    const n = pts.length
    let idx = [...Array(n).keys()]
    if (area2(pts) < 0) idx.reverse()
    const tris = []
    const cross = (a, b, c) => (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0])
    const inside = (p, a, b, c) => {
        const d1 = cross(a, b, p), d2 = cross(b, c, p), d3 = cross(c, a, p)
        return d1 >= -EPS && d2 >= -EPS && d3 >= -EPS
    }
    let guard = 0
    while (idx.length > 3 && guard++ < 100000) {
        let found = false
        for (let i = 0; i < idx.length; i++) {
            const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length]
            if (cross(a, b, c) <= EPS) continue
            let ok = true
            for (const j of idx) {
                if (j === a || j === b || j === c) continue
                if ((pts[j][0] === pts[a][0] && pts[j][1] === pts[a][1]) || (pts[j][0] === pts[c][0] && pts[j][1] === pts[c][1])) continue
                if (inside(j, a, b, c)) { ok = false; break }
            }
            if (!ok) continue
            tris.push([a, b, c]); idx.splice(i, 1); found = true; break
        }
        if (!found) { // degenerate remainder: drop the flattest vertex
            let best = 0, bv = Infinity
            for (let i = 0; i < idx.length; i++) {
                const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length]
                const v = Math.abs(cross(a, b, c)); if (v < bv) { bv = v; best = i }
            }
            idx.splice(best, 1)
        }
    }
    if (idx.length === 3) tris.push(idx)
    return tris
}

export class Mesh {
    constructor() { this.V = []; this.F = [] }
    v(p) { this.V.push(p); return this.V.length - 1 }
    f(...ids) { this.F.push(ids) }
    /** append another mesh (a separate shell) */
    merge(m) { const o = this.V.length; this.V.push(...m.V); for (const f of m.F) this.F.push(f.map(i => i + o)); return this }
    volume() {
        let v = 0
        for (const f of this.F) for (let i = 1; i + 1 < f.length; i++) {
            const [a, b, c] = [this.V[f[0]], this.V[f[i]], this.V[f[i + 1]]]
            v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
        }
        return v
    }
    /**
     * Make it face outward: wind every shell consistently (each face agreeing with its neighbours across their shared
     * edges, by a walk over the faces), then turn each shell whose volume is negative.
     */
    orient() {
        const F = this.F, n = F.length, E = new Map()
        const key = (a, b) => a < b ? `${a},${b}` : `${b},${a}`
        F.forEach((f, i) => f.forEach((a, k) => { const kk = key(a, f[(k + 1) % f.length]); if (!E.has(kk)) E.set(kk, []); E.get(kk).push(i) }))
        const seen = new Int8Array(n), shells = []
        for (let s = 0; s < n; s++) {
            if (seen[s]) continue
            const shell = [s], q = [s]; seen[s] = 1
            while (q.length) {
                const i = q.pop(), f = F[i]
                for (let k = 0; k < f.length; k++) {
                    const a = f[k], b = f[(k + 1) % f.length]
                    for (const j of E.get(key(a, b))) {
                        if (seen[j]) continue
                        const g = F[j], m = g.indexOf(a)
                        // a consistent neighbour runs the shared edge the other way (b then a)
                        if (g[(m + 1) % g.length] === b) F[j] = [...g].reverse()
                        seen[j] = 1; shell.push(j); q.push(j)
                    }
                }
            }
            shells.push(shell)
        }
        for (const sh of shells) {
            let v = 0
            for (const i of sh) { const f = F[i]; for (let t = 1; t + 1 < f.length; t++) { const [a, b, c] = [this.V[f[0]], this.V[f[t]], this.V[f[t + 1]]]; v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]) } }
            if (v < 0) for (const i of sh) F[i] = [...F[i]].reverse()
        }
        return this
    }
    tris() { return this.F.reduce((s, f) => s + f.length - 2, 0) }
    bounds() {
        const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
        for (const p of this.V) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p[i]); mx[i] = Math.max(mx[i], p[i]) }
        return {min: mn, max: mx}
    }
    transform(fn) { this.V = this.V.map(fn); return this }
    obj() {
        const L = this.V.map(p => `v ${p[0].toFixed(9)} ${p[1].toFixed(9)} ${p[2].toFixed(9)}`)
        for (const f of this.F) L.push('f ' + f.map(i => i + 1).join(' '))
        return L.join('\n') + '\n'
    }
}

/**
 * Loft: closed rings of 3D points (all the same count, corresponding) joined by quads, the two end rings capped by
 * ear clipping their 2D sections (`caps`: the [u, v] polygons of the first and last ring). Each shell is oriented on
 * its own, so a merged mesh stays outward.
 */
export function loft(rings, caps) {
    const m = new Mesh(), n = rings[0].length
    const ids = rings.map(r => r.map(p => m.v(p)))
    for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        quad(m, ids[k][i], ids[k][j], ids[k + 1][j], ids[k + 1][i])
    }
    const [c0, c1] = caps
    for (const t of earClip(c0)) m.f(ids[0][t[0]], ids[0][t[2]], ids[0][t[1]])
    for (const t of earClip(c1)) m.f(...t.map(i => ids.at(-1)[i]))
    return fixCaps(m, rings.length)
}
/**
 * A quad as two triangles, split on the diagonal through its lowest corner (by x, then y, then z): a rule of the four
 * points alone, so two parts that share a warped face (a footway's layers over a ramp) split it the same way and meet
 * exactly, whichever way round each part's ring runs.
 */
export function quad(m, a, b, c, d) {
    const key = i => m.V[i]
    const lt = (p, q) => p[0] !== q[0] ? p[0] < q[0] : p[1] !== q[1] ? p[1] < q[1] : p[2] < q[2]
    let lo = a; for (const i of [b, c, d]) if (lt(key(i), key(lo))) lo = i
    if (lo === a || lo === c) { m.f(a, b, c); m.f(a, c, d) } else { m.f(b, c, d); m.f(b, d, a) }
}
// the two caps were wound against each other on purpose (one looks back along the route): orient the whole shell
function fixCaps(m) { return m.orient() }

/** a section point [u, v] in a route frame: world [x, y, z] */
export const at = (fr, u, v) => [fr.p[0] - fr.t[1] * u, v, fr.p[1] + fr.t[0] * u]

/**
 * Sweep a section along frames. `sec` is a [u, v] polygon, or a function (frame, k) -> polygon (same point count) for
 * a section that changes along the route (a ramp, a dropped kerb).
 */
export function sweep(sec, frames) {
    let S = frames.map((fr, k) => typeof sec === 'function' ? sec(fr, k) : sec)
    if (area2(S[0]) < 0) S = S.map(p => [...p].reverse()) // counter-clockwise in (u, v): loft's caps assume it
    const rings = frames.map((fr, k) => S[k].map(([u, v]) => at(fr, u, v)))
    return loft(rings, [S[0], S.at(-1)])
}

// ---- routes: a route is {len, at(s) -> frame}; frames(route, s0, s1, n) samples it ----

export const line = (p0, dir, len) => {
    const l = Math.hypot(...dir), t = [dir[0] / l, dir[1] / l]
    return {len, at: s => ({p: [p0[0] + t[0] * s, p0[1] + t[1] * s], t, s})}
}
/** an arc about centre c, radius r, from angle a0 (radians, measured from +x toward +z), sweeping `sweep` (signed) */
export const arc = (c, r, a0, sw) => ({
    len: Math.abs(sw) * r, r, c, a0, sw,
    at: s => { const a = a0 + sw * s / (Math.abs(sw) * r), d = Math.sign(sw); return {p: [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)], t: [-Math.sin(a) * d, Math.cos(a) * d], s, a} },
})
/** a chain of routes end to end */
export const chain = (...rs) => {
    const len = rs.reduce((s, r) => s + r.len, 0)
    return {len, parts: rs, at: s => { let o = 0; for (const r of rs) { if (s <= o + r.len + 1e-12 || r === rs.at(-1)) { const f = r.at(Math.min(r.len, Math.max(0, s - o))); return {...f, s} } o += r.len } }}
}
export function frames(route, s0, s1, n) {
    const out = []
    for (let k = 0; k <= n; k++) out.push(route.at(s0 + (s1 - s0) * k / n))
    return out
}
/** stations s0..s1 on a route: at least every `step` m, plus the given breaks */
export function stations(s0, s1, step, breaks = []) {
    const n = Math.max(1, Math.ceil((s1 - s0) / step - 1e-9))
    const s = new Set()
    for (let k = 0; k <= n; k++) s.add(+(s0 + (s1 - s0) * k / n).toFixed(9))
    for (const b of breaks) if (b > s0 && b < s1) s.add(+b.toFixed(9))
    return [...s].sort((a, b) => a - b)
}

/**
 * A heightfield slab over the axis-aligned box [x0, x1] x [z0, z1]: top = top(x, z), bottom = bot(x, z), sampled on the
 * grid lines xs and zs (sorted arrays). Closed, outward. Cut it to a region with a boolean INTERSECT.
 */
export function slab(xs, zs, top, bot) {
    const m = new Mesh(), nx = xs.length, nz = zs.length
    const T = xs.map(x => zs.map(z => m.v([x, top(x, z), z])))
    const B = xs.map(x => zs.map(z => m.v([x, bot(x, z), z])))
    for (let i = 0; i + 1 < nx; i++) for (let j = 0; j + 1 < nz; j++) {
        quad(m, T[i][j], T[i][j + 1], T[i + 1][j + 1], T[i + 1][j])
        quad(m, B[i][j], B[i + 1][j], B[i + 1][j + 1], B[i][j + 1])
    }
    // sides: walk the boundary of the grid
    const ring = []
    for (let i = 0; i < nx; i++) ring.push([i, 0])
    for (let j = 1; j < nz; j++) ring.push([nx - 1, j])
    for (let i = nx - 2; i >= 0; i--) ring.push([i, nz - 1])
    for (let j = nz - 2; j > 0; j--) ring.push([0, j])
    for (let k = 0; k < ring.length; k++) {
        const [a, b] = [ring[k], ring[(k + 1) % ring.length]]
        m.f(T[a[0]][a[1]], T[b[0]][b[1]], B[b[0]][b[1]], B[a[0]][a[1]])
    }
    return m.orient()
}

/** grid lines from a to b at most `step` apart, through every break inside */
export const grid = (a, b, step, breaks = []) => stations(a, b, step, breaks)

/** a seeded random number generator (mulberry32), [0, 1) */
export const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
/** a hash of integer coordinates to [-1, 1): the same lattice point gives the same jitter in every piece */
export const hash = (...k) => { let h = 2166136261; for (const v of k) { h ^= (v | 0) + 0x9e3779b9; h = Math.imul(h, 16777619); h ^= h >>> 13 } return ((h >>> 0) / 4294967296) * 2 - 1 }

/** bring a computed mesh into the builder as a part */
export function importMesh(b, name, slot, mesh, {smooth, closed = true} = {}) {
    if (mesh.V.some(p => p.some(v => !Number.isFinite(v)))) throw new Error(`${name}: the computed mesh has a non-finite vertex`)
    b.run({op: 'import', data: Buffer.from(mesh.obj()).toString('base64'), format: 'obj', name, weld: 1e-5})
    b.add(name, slot, closed)
    if (smooth !== undefined) b.smooth.set(name, smooth)
    ;(b._meshes ??= new Map()).set(name, mesh)
    return name
}

/** a box as a mesh (axis-aligned), for merging into a multi-shell part */
export const boxMesh = (mn, mx) => prismMesh([[mn[0], mn[2]], [mx[0], mn[2]], [mx[0], mx[2]], [mn[0], mx[2]]], mn[1], mx[1])

/** a simple [x, z] footprint extruded from y0(x, z) to y1(x, z) (a prism with sloped top and bottom) */
export function prismMesh(poly, y0, y1) {
    if (area2(poly) < 0) poly = [...poly].reverse()
    const m = new Mesh(), n = poly.length
    const Y = (f, x, z) => typeof f === 'function' ? f(x, z) : f
    const lo = poly.map(([x, z]) => m.v([x, Y(y0, x, z), z]))
    const hi = poly.map(([x, z]) => m.v([x, Y(y1, x, z), z]))
    // counter-clockwise in (x, z) faces down (x cross z = -y): every face below is wound inward, then orient flips all
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.f(lo[i], lo[j], hi[j], hi[i]) }
    for (const t of earClip(poly)) { m.f(...t.map(i => hi[i])); m.f(...[...t].reverse().map(i => lo[i])) }
    return m.orient()
}

/** check a mesh is a closed, consistently wound 2-manifold (every directed edge once, matched by its reverse) */
export function checkMesh(m) {
    const E = new Map()
    for (const f of m.F) for (let i = 0; i < f.length; i++) { const k = `${f[i]},${f[(i + 1) % f.length]}`; E.set(k, (E.get(k) ?? 0) + 1) }
    let bad = 0
    for (const [k, c] of E) { const [a, b] = k.split(','); if (c !== 1 || E.get(`${b},${a}`) !== 1) bad++ }
    return {bad, volume: m.volume()}
}

/** a straight bar of w x h section from A to B (3D), its h side kept as near vertical as the bar allows */
export function barMesh(A, B, w, h) {
    let t = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]; const l = Math.hypot(...t); t = t.map(x => x / l)
    const ref = Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]
    let s = [t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]]; const ls = Math.hypot(...s); s = s.map(x => x / ls)
    const u = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]]
    const sec = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    const ring = P => sec.map(([a, c]) => [0, 1, 2].map(i => P[i] + a * s[i] + c * u[i]))
    return loft([ring(A), ring(B)], [sec, sec])
}
