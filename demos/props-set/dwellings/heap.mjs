/**
 * dwellings/heap.mjs: rubble heaped as it falls (dwellings-set.spec.md 1.8, step 5). Not a prop.
 *
 * Stones are dropped one by one, each straight down until it meets the ground (or the floor) or a stone already lying
 * there, on height maps of the meshes themselves: the top faces of what lies there and the bottom faces of the stone
 * falling, both rasterised triangle by triangle on a 1 cm grid, so the rest height is the mesh's own. A stone that would
 * come to rest on a slope steeper than the angle of repose (35°) rolls on downhill and is dropped again. So the heap
 * takes its slope from the stones, highest at the wall's foot, with stray stones thrown further out.
 *
 * The plan positions and turns are found once, with the LOD 0 stones; every level drops its own stones (the same stones,
 * their volume matched) at those positions, so each level's stones rest on each other exactly and the heap's outline
 * stays within a pixel.
 */
import {rng, range, meshVolume, stone, xform, bounds, cross, sub} from './mesh.mjs'

const H = 0.01 // grid, m

/** the faces of a mesh as triangles (fans), so the kernel and the height maps see the same faces */
export function triangulate(m) { const F = []; for (const f of m.F) for (let i = 1; i + 1 < f.length; i++) F.push([f[0], f[i], f[i + 1]]); m.F = F; return m }

/** a height grid over [x0, x1] x [z0, z1] */
function grid(x0, x1, z0, z1) {
    const nx = Math.ceil((x1 - x0) / H), nz = Math.ceil((z1 - z0) / H)
    return {x0, z0, nx, nz, top: new Float32Array(nx * nz).fill(-Infinity), own: new Int32Array(nx * nz).fill(-1), base: new Float32Array(nx * nz)}
}

/** visit the grid points inside each triangle's plan with the face's height there: fn(index, y) */
function raster(g, {V, F}, fn) {
    for (const [a, c, d] of F) {
        const A = V[a], C = V[c], D = V[d]
        const det = (C[0] - A[0]) * (D[2] - A[2]) - (D[0] - A[0]) * (C[2] - A[2])
        if (Math.abs(det) < 1e-12) continue
        const i0 = Math.max(0, Math.floor((Math.min(A[0], C[0], D[0]) - g.x0) / H - 0.5)), i1 = Math.min(g.nx - 1, Math.ceil((Math.max(A[0], C[0], D[0]) - g.x0) / H - 0.5))
        const j0 = Math.max(0, Math.floor((Math.min(A[2], C[2], D[2]) - g.z0) / H - 0.5)), j1 = Math.min(g.nz - 1, Math.ceil((Math.max(A[2], C[2], D[2]) - g.z0) / H - 0.5))
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
            const x = g.x0 + (i + 0.5) * H, z = g.z0 + (j + 0.5) * H
            const u = ((x - A[0]) * (D[2] - A[2]) - (D[0] - A[0]) * (z - A[2])) / det, v = ((C[0] - A[0]) * (z - A[2]) - (x - A[0]) * (C[2] - A[2])) / det
            if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue
            fn(i * g.nz + j, A[1] + u * (C[1] - A[1]) + v * (D[1] - A[1]))
        }
    }
}

/** the unique edges of a triangle mesh */
function edges({F}) { const seen = new Set(), E = []; for (const f of F) for (let i = 0; i < 3; i++) { const a = f[i], c = f[(i + 1) % 3], key = a < c ? a * 1e6 + c : c * 1e6 + a; if (!seen.has(key)) { seen.add(key); E.push([a, c]) } } return E }

/** the height at (x, z) of triangle A C D's plane where (x, z) is inside its plan, or undefined */
function triY(A, C, D, x, z) {
    const det = (C[0] - A[0]) * (D[2] - A[2]) - (D[0] - A[0]) * (C[2] - A[2]); if (Math.abs(det) < 1e-14) return undefined
    const u = ((x - A[0]) * (D[2] - A[2]) - (D[0] - A[0]) * (z - A[2])) / det, v = ((C[0] - A[0]) * (z - A[2]) - (x - A[0]) * (C[2] - A[2])) / det
    if (u < -1e-12 || v < -1e-12 || u + v > 1 + 1e-12) return undefined
    return A[1] + u * (C[1] - A[1]) + v * (D[1] - A[1])
}

/**
 * How far up mesh B must be moved (from where it is) to lie on mesh A, dropped straight down: the largest of every first
 * contact of the polyhedra (a vertex of either over or under a face of the other, an edge across an edge, in plan). Exact
 * for the meshes as they are; {h: -Infinity} when their plans do not meet; `n` the contact's normal (up).
 */
export function dropOnto(A, B) {
    const ba = A.bb ??= bounds(A), bb = B.bb ??= bounds(B)
    const x0 = Math.max(ba.min[0], bb.min[0]), x1 = Math.min(ba.max[0], bb.max[0]), z0 = Math.max(ba.min[2], bb.min[2]), z1 = Math.min(ba.max[2], bb.max[2])
    if (x0 > x1 || z0 > z1) return {h: -Infinity, n: null}
    let best = -Infinity, nrm = null
    const inBox = p => p[0] >= x0 && p[0] <= x1 && p[2] >= z0 && p[2] <= z1
    const vf = (P, M, sign) => { // vertices of P against faces of M: sign +1 (P is B: up by faceY - v.y), -1 (P is A)
        for (const v of P.V) { if (!inBox(v)) continue
            for (const [a, c, d] of M.F) { const y = triY(M.V[a], M.V[c], M.V[d], v[0], v[2]); if (y === undefined) continue; const h = sign > 0 ? y - v[1] : v[1] - y; if (h > best) { best = h; nrm = [M.V[a], M.V[c], M.V[d]] } } }
    }
    vf(B, A, 1); vf(A, B, -1)
    const EA = (A.E ??= edges(A)).filter(([a, c]) => !(Math.max(A.V[a][0], A.V[c][0]) < x0 || Math.min(A.V[a][0], A.V[c][0]) > x1 || Math.max(A.V[a][2], A.V[c][2]) < z0 || Math.min(A.V[a][2], A.V[c][2]) > z1))
    const EB = (B.E ??= edges(B)).filter(([a, c]) => !(Math.max(B.V[a][0], B.V[c][0]) < x0 || Math.min(B.V[a][0], B.V[c][0]) > x1 || Math.max(B.V[a][2], B.V[c][2]) < z0 || Math.min(B.V[a][2], B.V[c][2]) > z1))
    for (const [a, c] of EA) { const P = A.V[a], Q = A.V[c], rx = Q[0] - P[0], rz = Q[2] - P[2]
        for (const [e, f] of EB) { const S = B.V[e], T = B.V[f], sx = T[0] - S[0], sz = T[2] - S[2], den = rx * sz - rz * sx
            if (Math.abs(den) < 1e-14) continue
            const qx = S[0] - P[0], qz = S[2] - P[2], t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den
            if (t < 0 || t > 1 || u < 0 || u > 1) continue
            const h = (P[1] + t * (Q[1] - P[1])) - (S[1] + u * (T[1] - S[1])); if (h > best) { best = h; nrm = [[rx, Q[1] - P[1], rz], [sx, T[1] - S[1], sz]] } } }
    // the contact's normal: of the face (vertex on face), or across both edges (edge on edge); how steep the contact is
    let n = null
    if (nrm && nrm.length === 3) { const [a, c, d] = nrm; n = cross(sub(c, a), sub(d, a)) } else if (nrm) n = cross(nrm[0], nrm[1])
    if (n) { const l = Math.hypot(...n) || 1; n = n.map(v => v / l); if (n[1] < 0) n = n.map(v => -v) }
    return {h: best, n}
}

/**
 * Heap stones. `region` [x0, x1, z0, z1] bounds the grid. `ground(x, z)` gives the surface a stone may lie on there
 * ({y, on} with `on` a part name such as 'floor', or null: nothing to lie on, no stone may come over it). `sources`: [{volume,
 * inside, at(t, d) => [x, z], len, spread}] a stretch of wall foot (t along it in [0, 1], d out from it in m). `shapes`:
 * the levels' stones. Returns, for the level `lod`, [{m, rest: 'ground' | index of the stone under it | part name, source}].
 */
export function heap({seed, region, ground, sources, lod, fault, sizes = [[0.32, 0.62], [0.20, 0.34], [0.26, 0.48]], clear = 0.0015, exactClear = 0.0004, repose = 35}) {
    const r = rng(seed)
    const segs = [7, 4, 3]
    const mk = (k, size, l) => triangulate(stone(9000 + k, size, {seg: segs[l]}))
    // (1) the plan: LOD 0 stones dropped and rolled to their rest; the positions kept
    const plan = [], g0 = grid(...region)
    const tanR = Math.tan(repose * Math.PI / 180)
    for (const s of sources) s.placed = 0
    let k = 0
    const surfAt = (g, x, z) => { // the highest of what lies within 3 cm of (x, z), or the ground
        const i = Math.floor((x - g.x0) / H), j = Math.floor((z - g.z0) / H); let best = -Infinity
        for (let di = -3; di <= 3; di++) for (let dj = -3; dj <= 3; dj++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= g.nx || jj >= g.nz) continue; best = Math.max(best, g.top[ii * g.nz + jj]) }
        const gr = ground(x, z); return Math.max(best, gr ? gr.y : -Infinity)
    }
    // drop a mesh (placed in plan, its lowest point at y = 0) onto the grid: its rest height, what it rests on, or null if it may not lie there
    const drop = (g, m, free = false) => {
        const bot = new Map(); let bad = false
        raster(g, m, (idx, y) => { const q = bot.get(idx); if (q === undefined || y < q) bot.set(idx, y) })
        if (!bot.size) return null
        let rest = -Infinity, on = null
        const bb = bounds(m), gr = ground((bb.min[0] + bb.max[0]) / 2, (bb.min[2] + bb.max[2]) / 2)
        // the whole footprint (its box grown 25 mm, probed every 5 cm) over one kind of ground: outside, or the floor clear of
        // the walls and the couples' lines (unless `free`: a level's own stone at the plan's place)
        if (!free) for (let x = bb.min[0] - 0.025; x <= bb.max[0] + 0.0251; x += Math.min(0.05, (bb.size[0] + 0.05) / 2)) for (let z = bb.min[2] - 0.025; z <= bb.max[2] + 0.0251; z += Math.min(0.05, (bb.size[2] + 0.05) / 2)) {
            const q = ground(x, z); if (!q || !gr || q.y !== gr.y || q.on !== gr.on) bad = true
        }
        if (bad || !gr) return null
        rest = gr.y - bb.min[1]; on = gr.on // on the ground: its own lowest vertex on it
        for (const [idx, y] of bot) { const t = g.top[idx]; if (t === -Infinity) continue; const h = t - y + clear; if (h > rest) { rest = h; on = g.own[idx] } }
        return {rest, on}
    }
    const settle = (g, m, rest, id) => { const mm = {V: m.V.map(v => [v[0], v[1] + rest, v[2]]), F: m.F}; raster(g, mm, (idx, y) => { if (y > g.top[idx]) { g.top[idx] = y; g.own[idx] = id } }); return mm }
    const total = sources.reduce((s, q) => s + q.volume, 0)
    let vol = 0, guard = 0
    while (vol < total && guard++ < 4000) {
        // the source furthest behind its share
        const src = sources.reduce((p, q) => (q.placed / q.volume < p.placed / p.volume ? q : p))
        const size = sizes.map(([a, c]) => range(r, a, c)), yaw = range(r, 0, 2 * Math.PI), tiltS = [range(r, -0.08, 0.08), range(r, -0.08, 0.08)], tiltB = [range(r, -0.35, 0.35), range(r, -0.35, 0.35)]
        const stray = r() < 0.12, t = range(r, -0.12, 1.12), d0 = stray ? range(r, 0.8, src.spread ?? 1.6) : Math.abs(range(r, -1, 1) + range(r, -1, 1)) * 0.35
        const m0 = mk(k, size, 0), v0 = meshVolume(m0)
        let [x, z] = src.at(t, d0 + 0.5 * Math.max(size[0], size[2]))
        const place = (x, z, tilt) => { const m = {V: m0.V.map(v => [...v]), F: m0.F}; xform(m, {rotX: tilt[0], rotZ: tilt[1], rotY: yaw}); const bb = bounds(m); return xform(m, {move: [x, -bb.min[1], z]}) }
        let got = null
        for (let step = 0; step < 12; step++) {
            let tilt = tiltS, m = place(x, z, tilt), dr = drop(g0, m)
            if (!dr) break
            if (typeof dr.on === 'number') { // on a stone: it lies tilted on it
                tilt = tiltB; m = place(x, z, tilt); dr = drop(g0, m); if (!dr) break }
            got = {x, z, tilt, rest: dr.rest, m}
            // roll: its foot higher than the surface 0.3 m away by more than the angle of repose allows
            const foot = dr.rest + bounds(m).min[1]
            let worst = 0, dir = null
            for (let a = 0; a < 8; a++) { const dx = Math.cos(a * Math.PI / 4), dz = Math.sin(a * Math.PI / 4), h = foot - surfAt(g0, x + 0.3 * dx, z + 0.3 * dz); if (h - 0.3 * tanR > worst) { worst = h - 0.3 * tanR; dir = [dx, dz] } }
            if (!dir) break
            x += 0.12 * dir[0]; z += 0.12 * dir[1]
        }
        if (!got) continue
        settle(g0, got.m, got.rest, plan.length)
        plan.push({k, size, yaw, tilt: got.tilt, x: got.x, z: got.z, v0, src})
        src.placed += v0; vol += v0; k++
    }
    // (2) this level: its stones (volume matched to LOD 0's) dropped at the plan's positions, in the same order, each by
    // the exact contact of its mesh with the ground and the stones already lying there (dropOnto), `clear` over them
    const out = []
    plan.forEach((p, i) => {
        const m = lod === 0 ? mk(p.k, p.size, 0) : (() => { const q = mk(p.k, p.size, lod); return xform(q, {scale: Math.cbrt(p.v0 / meshVolume(q))}) })()
        xform(m, {rotX: p.tilt[0], rotZ: p.tilt[1], rotY: p.yaw}); let bb = bounds(m); xform(m, {move: [p.x, -bb.min[1], p.z]}); bb = bounds(m)
        const gr = ground((bb.min[0] + bb.max[0]) / 2, (bb.min[2] + bb.max[2]) / 2) ?? {y: 0, on: null}
        let rest, on
        // a stone that would hang on the steep side of another (the contact steeper than 60°) slides off it: moved 2 cm away
        // from it and dropped again
        for (let tries = 0; ; tries++) {
            rest = gr.y; on = gr.on; let n = null // its lowest vertex on the ground
            for (let q = 0; q < out.length; q++) { const d = dropOnto(out[q].m, m); if (d.h + exactClear > rest) { rest = d.h + exactClear; on = q; n = d.n } }
            if (on === gr.on || n[1] >= 0.5 || tries >= 8) break
            const A = out[on].m.bb, B = bounds(m), dx = (B.min[0] + B.max[0] - A.min[0] - A.max[0]) / 2, dz = (B.min[2] + B.max[2] - A.min[2] - A.max[2]) / 2, hl = Math.hypot(dx, dz) || 1
            xform(m, {move: [0.02 * dx / hl, 0, 0.02 * dz / hl]}); m.bb = null // (away from it, in plan)
        }
        let mm = {V: m.V.map(v => [v[0], v[1] + rest, v[2]]), F: m.F, E: m.E}
        if (fault && i === Math.min(100, plan.length - 1)) mm = {V: mm.V.map(v => [v[0], v[1] + 0.01, v[2]]), F: mm.F} // the planted fault: one stone 10 mm off what it rests on
        out.push({m: mm, on, volume: p.v0, inside: p.src.inside})
    })
    return out
}
