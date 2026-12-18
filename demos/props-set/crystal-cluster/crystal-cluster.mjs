/**
 * crystal-cluster (rocks-set.spec.md 1.7): crystals rooted in a rock base.
 * A crystal is the intersection of its faces' half-spaces (the method of a Wulff construction): quartz's hexagonal
 * prism m{10-10} terminated by the rhombohedra r{10-11} and z{01-11} (Handbook of Mineralogy, Quartz). The faces'
 * poles come from the cell (a = 4.9135, c = 5.4050 A): r and z lie at 51.79° from the c-axis (tan = (2 / sqrt 3) c / a),
 * so m∧r = 38.21°, r∧z = 46.27°, m∧m = 60°. r is the larger termination face (z set further out, chosen), as on most
 * quartz. `ice`: hexagonal prisms with flat basal ends (m + c{0001}: 60° and 90°). Crystals point out of the base near
 * its normal (geometrical selection: spread +-25°, chosen) and are rooted 20% of their length (chosen); the base is cut
 * by them, so crystal and base only touch.
 */
import {MM} from '../lib.mjs'
import {rockBody, fit, groundPlane, addBody, embedCheck, rng, subSeed, range, norm, cross, dot, sub, add, mul, len, rotate, toOBJ, importCutter, newell} from '../rock-kit/rock-kit.mjs'

const v = (variant, seed, extra = {}) => ({params: {variant, seed, ...extra}})
const BASALT = {slotColors: {rock: '#4a4846'}}
export const meta = {
    id: 'crystal-cluster', label: 'Crystal cluster', ground: false, colors: {},
    variants: {
        quartz: v('quartz', 1), 'quartz-s2': v('quartz', 2), amethyst: v('amethyst', 1, BASALT), 'amethyst-s2': v('amethyst', 2, BASALT),
        ice: v('ice', 1, {slotColors: {rock: '#6f7378'}}), 'ice-s2': v('ice', 2, {slotColors: {rock: '#6f7378'}}), glowing: v('glowing', 1, BASALT), 'glowing-s2': v('glowing', 2, BASALT),
    },
}

export const RHO = Math.atan((2 / Math.sqrt(3)) * (5.4050 / 4.9135)) // r and z faces' angle from the c-axis: 51.79°
export const KINDS = {
    quartz: {slot: 'crystal', habit: 'quartz', n: 24, L: [0.05, 0.25], aspect: [2.5, 5]},
    amethyst: {slot: 'amethyst', habit: 'quartz', n: 32, L: [0.04, 0.12], aspect: [1.4, 2.4]},
    ice: {slot: 'ice', habit: 'ice', n: 20, L: [0.06, 0.28], aspect: [3, 6]},
    glowing: {slot: 'crystal-glow', habit: 'quartz', n: 24, L: [0.05, 0.25], aspect: [2.5, 5]},
}
export const BASE = {a: 0.6, c: 0.28, b: 0.5, embed: 0.04}, ROOT = 0.2, SPREAD = 25

/**
 * A crystal's face planes in its own frame (c-axis = +y, base at y = -root): {no, d, kind} with no . x <= d inside.
 * Quartz: 6 m faces at the apothem w / 2, 3 r faces through the apex (0, L, 0), 3 z faces 0.25 w further out.
 */
export function crystalPlanes(habit, L, w, root) {
    const P = []
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; P.push({no: [Math.cos(a), 0, Math.sin(a)], d: w / 2, kind: 'm'}) }
    if (habit === 'quartz') {
        // r on the even sectors through the apex (0, L, 0); z on the odd ones, set out halfway between the apex and the
        // farthest point the r-only termination reaches along z's pole, so z faces are smaller than r (chosen) but there
        const pole = a => [Math.sin(RHO) * Math.cos(a), Math.cos(RHO), Math.sin(RHO) * Math.sin(a)]
        const rOnly = [...P, ...[0, 2, 4].map(i => ({no: pole(i * Math.PI / 3), d: L * Math.cos(RHO)})), {no: [0, -1, 0], d: root}]
        const rv = convexOf(rOnly).V
        for (let i = 0; i < 6; i++) {
            const no = pole(i * Math.PI / 3), dr = L * Math.cos(RHO)
            const far = Math.max(...rv.map(p => dot(no, p)))
            P.push({no, d: i % 2 ? dr + 0.5 * (far - dr) : dr, kind: i % 2 ? 'z' : 'r'})
        }
    }
    else P.push({no: [0, 1, 0], d: L, kind: 'c'})
    P.push({no: [0, -1, 0], d: root, kind: 'base'})
    return P
}

/** The convex polyhedron of half-spaces: its vertices (triple intersections inside all) and faces (per plane, sorted). */
export function convexOf(planes) {
    const V = [], eps = 1e-9
    for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) for (let k = j + 1; k < planes.length; k++) {
        const [a, b, c] = [planes[i], planes[j], planes[k]], det = dot(a.no, cross(b.no, c.no))
        if (Math.abs(det) < 1e-12) continue
        const p = mul(add(add(mul(cross(b.no, c.no), a.d), mul(cross(c.no, a.no), b.d)), mul(cross(a.no, b.no), c.d)), 1 / det)
        if (planes.some(pl => dot(pl.no, p) > pl.d + 1e-9)) continue
        if (!V.some(q => len(sub(q, p)) < 1e-9)) V.push(p)
    }
    const faces = []
    planes.forEach(pl => {
        const on = V.map((p, i) => [p, i]).filter(([p]) => Math.abs(dot(pl.no, p) - pl.d) < eps * 10)
        if (on.length < 3) return
        const c = mul(on.reduce((s, [p]) => add(s, p), [0, 0, 0]), 1 / on.length)
        const u = norm(sub(on[0][0], c)), w = cross(pl.no, u)
        on.sort((A, B) => Math.atan2(dot(sub(A[0], c), w), dot(sub(A[0], c), u)) - Math.atan2(dot(sub(B[0], c), w), dot(sub(B[0], c), u)))
        faces.push({idx: on.map(([, i]) => i), kind: pl.kind})
    })
    return {V, faces}
}

/** A frame turning +y onto `axis` (and a twist about it). */
function frame(axis, twist) {
    const y = norm(axis), t = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    let x = norm(cross(t, y)), z = cross(x, y)
    x = rotate(x, y, twist); z = rotate(z, y, twist)
    return p => add(add(mul(x, p[0]), mul(y, p[1])), mul(z, p[2]))
}

/** Separating-axis test of two convex point sets on their faces' normals (enough to keep crystals apart here). */
function apart(A, B, gap) {
    for (const {nos, V} of [A, B]) for (const n of nos) {
        const pa = A.V.map(p => dot(p, n)), pb = B.V.map(p => dot(p, n))
        if (Math.max(...pa) + gap < Math.min(...pb) || Math.max(...pb) + gap < Math.min(...pa)) return true
    }
    return false
}

export function build(b) {
    const {variant = 'quartz', seed = 1} = b.params
    const K = KINDS[variant]
    if (!K) throw new Error(`crystal-cluster: unknown variant ${variant}`)
    const r = rng(subSeed(seed, 1))
    // the base: a rock-kit body, buried and cut flat; every level fitted into the same box
    const baseAt = level => { const body = rockBody({level, axes: [BASE.a / 2, BASE.c / 2, BASE.b / 2], seed, scrapes: {count: 4, minDist: 0.7, strength: 0.15, radius: 9}, noise: {scale: 1.6, amp: 0.05, detail: 3}}); return fit(body, [groundPlane(body)], [-BASE.a / 2, -BASE.embed, -BASE.b / 2], [BASE.a / 2, BASE.c - BASE.embed, BASE.b / 2]) }
    const base0 = baseAt(3)
    // the crystals' draws, the same at every level: a root on the base's upper surface (a LOD 0 vertex), an axis within
    // SPREAD of the surface's outward direction, size, aspect, twist; kept only if apart from the ones before
    // a druse: the crystals in one patch on the base's top (radius 0.22 m round a seeded spot, chosen), the largest at
    // its middle; each axis half-way between the surface's outward direction and up, then spread (after the first GPU
    // sheet: spread over the whole base they read as a pincushion)
    const crystals = []
    const top = base0.pos.map((p, i) => [p, i]).filter(([p]) => p[1] > BASE.c * 0.45)
    const [pc] = top[Math.floor(r() * top.length)], PATCH = 0.22
    const patch = top.filter(([p]) => Math.hypot(p[0] - pc[0], p[2] - pc[2]) < PATCH)
    for (let tries = 0; tries < 800 && crystals.length < K.n; tries++) {
        const [p] = patch[Math.floor(r() * patch.length)]
        const out = norm(add(norm(sub(p, [0, BASE.c * 0.2, 0])), [0, 1, 0]))
        const tilt = range(r, 0, SPREAD) * Math.PI / 180, az = range(r, 0, 2 * Math.PI)
        const side = norm(cross(out, Math.abs(out[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))
        const axis = norm(rotate(out, rotate(side, out, az), tilt))
        const near = 1 - 0.6 * Math.hypot(p[0] - pc[0], p[2] - pc[2]) / PATCH
        const L = Math.exp(range(r, Math.log(K.L[0]), Math.log(K.L[1]))) * near, w = L / range(r, ...K.aspect), twist = range(r, 0, Math.PI / 3)
        if (L < K.L[0]) continue
        if (axis[1] < 0.15) continue // crystals do not grow down into the ground
        const root = ROOT * L
        const planes = crystalPlanes(K.habit, L, w, root), cv = convexOf(planes), f = frame(axis, twist)
        const V = cv.V.map(q => add(p, f(q)))
        const nos = planes.map(pl => f(pl.no))
        const me = {V, nos, faces: cv.faces, L, w, axis, root: p, planes: planes.map(pl => ({...pl, no: f(pl.no)}))}
        if (V.some(q => q[1] < -BASE.embed + 0.01)) continue
        if (crystals.some(c => !apart(c, me, 1 * MM))) continue
        crystals.push(me)
    }
    // the cluster's box centred on the origin (crystals stick out past the base): LOD 0's base and every crystal
    const allP = [...base0.pos.filter(p => p[1] >= -BASE.embed), ...crystals.flatMap(c => c.V)]
    const cx = (Math.min(...allP.map(p => p[0])) + Math.max(...allP.map(p => p[0]))) / 2, cz = (Math.min(...allP.map(p => p[2])) + Math.max(...allP.map(p => p[2]))) / 2
    const sh = [-cx, 0, -cz], mv = p => add(p, sh)
    for (const c of crystals) c.V = c.V.map(mv)
    const extreme = new Set([0, 2].flatMap(k => [crystals.reduce((m, c, i) => Math.min(...c.V.map(p => p[k])) < Math.min(...crystals[m].V.map(p => p[k])) ? i : m, 0), crystals.reduce((m, c, i) => Math.max(...c.V.map(p => p[k])) > Math.max(...crystals[m].V.map(p => p[k])) ? i : m, 0)]).concat([crystals.reduce((m, c, i) => Math.max(...c.V.map(p => p[1])) > Math.max(...crystals[m].V.map(p => p[1])) ? i : m, 0)]))
    const level = [3, 2, 1][b.lod]
    const base0b = b.lod === 0 ? base0 : baseAt(level)
    const base = {...base0b, pos: base0b.pos.map(mv), planes: base0b.planes.map(pl => ({co: mv(pl.co), no: pl.no})), centre: base0b.centre && mv(base0b.centre)}
    // (no star check: the crystals' sockets are cut into it; a Manifold result is manifold)
    addBody(b, 'base', 'rock', base, {star: false})
    embedCheck(b, 'base', BASE.embed, 0.3)
    // LOD 2 keeps crystals over 10 cm long (chosen; the smaller ones are under 5 px wide at its 18 m)
    const kept = crystals.map((c, i) => [c, i]).filter(([c, i]) => b.lod < 2 || c.L >= 0.1 || extreme.has(i)) // and the ones that make the box
    const names = []
    for (const [c, i] of kept) {
        const n = `crystal-${i}`
        b.run({op: 'import', format: 'obj', data: Buffer.from(toOBJ(c.V, c.faces.map(f => f.idx))).toString('base64'), name: n, weld: 1e-7})
        b.add(n, K.slot)
        b.smooth.set(n, 5)
        names.push(n)
        if (b.lod === 0) b.touches(n, 'base', 'rooted: the base is cut by it')
        else b.allowOverlap(n, 'base', 'rooted: its hidden root inside the base (sockets are cut at LOD 0 only: inner faces)')
    }
    // the base cut by every crystal (copies), so each crystal sits in its own socket (LOD 0; a coarser level keeps the
    // root inside the base, which is hidden, rather than pay a socket's faces)
    if (names.length && b.lod === 0) b.cut('base', names.map(n => { b.run({op: 'duplicate', object: n, name: `${n}-socket`}); return `${n}-socket` }))
    for (let x = 0; x < names.length; x++) for (let y = x + 1; y < names.length; y++) b.touches(names[x], names[y], 'crystals grow side by side, apart')
    // checks: face angles measured on every crystal, roots in the base, length exposed
    const want = K.habit === 'quartz' ? {'m^m': 60, 'm^r': 38.21, 'r^z': 46.27, 'c^r': 51.79} : {'m^m': 60, 'm^c': 90}
    b.verify(`face angles on every crystal (${Object.entries(want).map(([k, a]) => `${k} ${a}°`).join(', ')}) ±0.05°`, names.map(n => ({op: 'inspect', object: n, detail: true, limit: 100000})), res => {
        let worst = 0, rawWorst = 0, allowance = 0
        res.forEach(rs => {
            const o = (Array.isArray(rs.data) ? rs.data : [rs.data])[0], V = o.vertices, F = o.faceVerts
            // the faces' normals, triangles of one face merged by direction (area-weighted)
            const ns = []
            for (const f of F) {
                // (sliver triangles of a face's fan, under 1 mm², carry the rounding's noise: left out; faces differ by
                // 38° or more, so triangles within 2.6° are one face)
                const n = newell(V, f), a = len(n)
                if (a / 2 < 1e-6) continue
                const u = mul(n, 1 / a), hit = ns.find(q => dot(norm(q.s), u) > 0.999)
                if (hit) hit.s = add(hit.s, n); else ns.push({s: n})
            }
            const N = ns.map(q => norm(q.s))
            const ang = (p, q) => Math.acos(Math.max(-1, Math.min(1, dot(p, q)))) * 180 / Math.PI
            // the c-axis from two m faces (normals at 90° to it): the pair of normals most nearly at 60° and
            // perpendicular to a third ... simpler: m faces are the ones whose normal is perpendicular to 3+ others' plane
            const axisOf = () => { for (const p of N) for (const q of N) { const c = cross(p, q); if (len(c) > 0.5 && Math.abs(ang(p, q) - 60) < 0.5) { const ax = norm(c); const m = N.filter(x => Math.abs(dot(x, ax)) < 0.01); if (m.length === 6) return ax } } return null }
            let ax = axisOf()
            if (!ax) { worst = Infinity; return }
            // the axis points to the termination (the side with the many faces), away from the single base face
            if (N.filter(x => dot(x, ax) > 0.05).length < N.filter(x => dot(x, ax) < -0.05).length) ax = mul(ax, -1)
            const m = N.filter(x => Math.abs(dot(x, ax)) < 0.01)
            const top = N.filter(x => dot(x, ax) > 0.05), bottom = N.filter(x => dot(x, ax) < -0.99)
            const minAng = (A, B) => Math.min(...A.flatMap(p => B.filter(q => q !== p).map(q => ang(p, q))))
            const got = {'m^m': minAng(m, m)}
            if (K.habit === 'quartz') {
                got['m^r'] = minAng(m, top); got['c^r'] = Math.min(...top.map(p => ang(p, ax)))
                got['r^z'] = minAng(top, top)
                if (top.length !== 6) worst = Infinity
            } else { got['m^c'] = minAng(m, top) }
            // inspect gives vertices rounded to 0.01 mm: on a face s across that tilts its normal by up to
            // atan(0.01 mm / s); the pass mark is 0.05° plus that for the crystal's smallest face
            const s = Math.min(...F.map(f => Math.sqrt(len(newell(V, f)) / 2)).filter(x => x > 1e-6))
            const tol = 0.05 + Math.atan(0.01 * MM / s) * 180 / Math.PI
            for (const [k, a] of Object.entries(want)) { worst = Math.max(worst, Math.abs(got[k] - a) - (tol - 0.05)); rawWorst = Math.max(rawWorst, Math.abs(got[k] - a)); allowance = Math.max(allowance, tol) }
            void bottom
        })
        return {got: `${names.length} crystals, worst error ${worst === Infinity ? '(a face missing)' : rawWorst.toFixed(3) + '°'}, largest pass mark ${allowance.toFixed(3)}°`, want: '±0.05° (+ the 0.01 mm rounding of inspect on the smallest face)', ok: worst <= 0.05}
    })
    // rooted, measured: each crystal intersected with the uncut base has volume (it is in it), and most of the crystal's
    // volume is outside it (>= 60%, chosen: the spec's 60% of the length, as volume)
    const probe = [{op: 'import', format: 'obj', data: Buffer.from(toOBJ(base.pos, base.faces)).toString('base64'), name: '__base0', weld: 1e-7},
        ...(base.planes ?? []).map(pl => ({op: 'bisect', object: '__base0', planeCo: pl.co, planeNo: pl.no, clearOuter: true, fill: true})),
        ...names.flatMap(n => [{op: 'measure', mode: 'topology', object: n}, {op: 'duplicate', object: n, name: `__in-${n}`}, {op: 'boolean', object: `__in-${n}`, with: '__base0', operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `__in-${n}`}, {op: 'delete', object: `__in-${n}`}]),
        {op: 'delete', object: '__base0'}]
    if (b.lod === 0) b.verify('every crystal is rooted in the base (it intersects the uncut base) and >= 60% of its volume stands out', probe, res => {
        const ms = res.filter(x => x.op === 'measure').map(x => (Array.isArray(x.data) ? x.data[0] : x.data))
        let bad = 0, least = 1
        for (let i = 0; i < names.length; i++) {
            const all = ms[2 * i].volume, inside = ms[2 * i + 1]?.volume ?? 0, out = 1 - inside / all
            least = Math.min(least, out)
            if (!(inside > 0) || out < 0.6) bad++
        }
        return {got: `${names.length - bad}/${names.length}; least out ${(least * 100).toFixed(0)}%`, want: 'all rooted, >= 60% out', ok: bad === 0 && names.length > 0}
    })
    b.budget((variant === 'amethyst' ? [4400, 1700, 560] : [3700, 1600, 560])[b.lod]) // measured after the druse layout (24 to 32 crystals and their sockets)
    return b
}
