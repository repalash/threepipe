/**
 * hull-kit/rig.mjs: spars, ropes and sails for the rigged craft (boats-set.spec.md 0.3), as JS meshes in the model frame.
 *
 * Spars are lathes with their real taper between two points; ropes are n-sided tubes along polylines (straight for taut
 * standing lines); sails are cambered closed solids (a grid in the sail's plane displaced along its normal, a second
 * skin `t` behind it, the edges closed). Everything a mast carries is built in the mast's own upright frame and turned
 * by its rake about x at the partners here in JS, so no part is turned by the kernel (the join and stale-bounds bugs).
 */
import {Mesh, grid, outward, tube, add, sub, mul, norm, cross, dot, len} from './mesh.mjs'

/** A point turned about the x axis through `pivot` by `a` radians (a mast's rake: positive is the head aft, -z) */
export function rakeX(p, pivot, a) {
    const y = p[1] - pivot[1], z = p[2] - pivot[2], c = Math.cos(a), s = Math.sin(a)
    return [p[0], pivot[1] + y * c + z * s, pivot[2] - y * s + z * c]
}
export const rakeMesh = (m, pivot, a) => { m.V = m.V.map(p => rakeX(p, pivot, a)); return m }

/** Two unit vectors perpendicular to d */
function basis(d) { const u = norm(Math.abs(d[1]) < 0.9 ? cross(d, [0, 1, 0]) : cross(d, [1, 0, 0])); return [u, cross(d, u)] }

/**
 * A lathe from P0 to P1: profile [[s (0..1 along), r]] (radius at each station), `sides` round (square: 4 sides at 45°
 * when `square`). Closed at both ends by flat caps.
 */
export function lathe(P0, P1, profile, sides, {square = false} = {}) {
    const d = norm(sub(P1, P0)), L = len(sub(P1, P0)), [u, w] = basis(d), ph = square ? Math.PI / 4 : 0
    const rings = profile.map(([s, r]) => Array.from({length: sides}, (_, k) => { const a = ph + 2 * Math.PI * k / sides, rr = square ? r / Math.cos(Math.PI / 4) : r
        return add(add(P0, mul(d, s * L)), add(mul(u, rr * Math.cos(a)), mul(w, rr * Math.sin(a)))) }))
    return outward(grid(rings, {closed: true, capStart: true, capEnd: true}))
}

/** a tapered spar's radius at s (0..1 along), as spar() makes it */
export function sparR(D, {at = 0.5, ends = 0.75, endsTop = null} = {}) {
    return s => { const e = s <= at ? ends : (endsTop ?? ends), f = s <= at ? (at - s) / (at || 1) : (s - at) / ((1 - at) || 1); return D / 2 * (1 - (1 - e) * (1 - Math.cos(Math.PI / 2 * f))) }
}

/**
 * A closed loop of rings (a frame round a hole: a top's platform, a hatch's coaming): ring i joined to ring i+1 and the
 * last back to the first, each ring a closed polygon of the same count. A torus: closed, no caps.
 */
export function loopGrid(rings) {
    const m = new Mesh(), n = rings[0].length, idx = rings.map(r => r.map(p => m.v(p)))
    for (let i = 0; i < rings.length; i++) { const A = idx[i], B = idx[(i + 1) % rings.length]; for (let j = 0; j < n; j++) { const j1 = (j + 1) % n; m.f(A[j], A[j1], B[j1], B[j]) } }
    return outward(m)
}
/** a rectangular frame (outer half-sizes, inner half-sizes) in the x-z plane from y0 to y1, centred at (cx, cz): a loop */
export function frame(cx, cz, ox, oz, ix, iz, y0, y1) {
    const rect = (hx, hz, y) => [[cx - hx, y, cz - hz], [cx + hx, y, cz - hz], [cx + hx, y, cz + hz], [cx - hx, y, cz + hz]]
    return loopGrid([rect(ox, oz, y0), rect(ox, oz, y1), rect(ix, iz, y1), rect(ix, iz, y0)])
}

/**
 * A tapered spar from P0 to P1, diameter D at the fraction `at` (the partners of a mast, the slings of a yard), tapering
 * to `ends` of it at both ends (the chosen 3/4), along a smooth curve (a quarter sine either side, as the spar-makers'
 * curves were), `n` stations.
 */
export function spar(P0, P1, D, sides, {at = 0.5, ends = 0.75, endsTop = null, n = 9} = {}) {
    const prof = []
    for (let i = 0; i < n; i++) { const s = i / (n - 1), e = s <= at ? ends : (endsTop ?? ends), f = s <= at ? (at - s) / (at || 1) : (s - at) / ((1 - at) || 1)
        prof.push([s, D / 2 * (1 - (1 - e) * (1 - Math.cos(Math.PI / 2 * f)))]) }
    return lathe(P0, P1, prof, sides)
}

/** A rope along a polyline, diameter d, `sides` round, its ends `trim` short of the given end points (clear of what
 * it is made fast to) */
export function rope(path, d, sides, trim = 2e-3) {
    const P = path.map(p => [...p])
    if (trim) { const a = norm(sub(P[1], P[0])), b = norm(sub(P.at(-2), P.at(-1))); P[0] = add(P[0], mul(a, trim)); P[P.length - 1] = add(P.at(-1), mul(b, trim)) }
    return tube(P, d / 2, sides)
}

/** The point where the segment a->b meets the sphere... not used; a point at length s along a->b */
export const along = (a, b, s) => add(a, mul(norm(sub(b, a)), s))
export const lerp = (a, b, t) => add(a, mul(sub(b, a), t))

/**
 * A sail: a bilinear patch over the corners [head-luff, head-leech, foot-leech, foot-luff] (square sails: the head's
 * two ends and the foot's), nu across by nv down, moved by shape(u, v) (a foot's roach) and displaced along `normal`
 * by camber(u, v) (metres), a second skin `t` behind it (against the normal), its edges closed: one closed solid.
 * Returns {mesh, grid: the front skin's points}.
 */
export function sail(corners, nu, nv, normal, camber, t, shape = null) {
    const [A, B, C, D] = corners, n = norm(normal)
    const at = (u, v) => { const top = lerp(A, B, u), bot = lerp(D, C, u); return lerp(top, bot, v) }
    const front = [], back = []
    for (let j = 0; j <= nv; j++) { const rf = [], rb = []
        for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = add(add(at(u, v), shape ? shape(u, v) : [0, 0, 0]), mul(n, camber(u, v))); rf.push(p); rb.push(sub(p, mul(n, t))) }
        front.push(rf); back.push(rb) }
    // one ring per row: the front skin left to right, then the back skin right to left (a closed loop round the row);
    // the head and the foot closed by thin strips of quads across the 4 mm (not one polygon: a roached foot is curved)
    const rings = front.map((rf, j) => [...rf, ...[...back[j]].reverse()])
    const m = grid(rings, {closed: true}), nr = rings[0].length, last = (rings.length - 1) * nr
    for (let i = 0; i < nu; i++) { const f = i, f1 = i + 1, b0 = nr - 1 - i, b1 = nr - 2 - i
        m.f(f1, f, b0, b1); m.f(last + f, last + f1, last + b1, last + b0) }
    return {mesh: outward(m), front}
}

/** A sail's camber: depth and its position (the fraction of the chord from the luff), as measured on the front grid
 * along row or column `k` (dir 'u': across a row; 'v': down a column) */
export function camberOf(front, dir, k) {
    const line = dir === 'u' ? front[k] : front.map(r => r[k])
    const a = line[0], b = line.at(-1), ch = sub(b, a), L = len(ch), e = mul(ch, 1 / L)
    const offs = line.map(p => { const q = sub(p, a); return [len(sub(q, mul(e, dot(q, e)))), dot(q, e) / L] })
    let i = 0; offs.forEach((o, k) => { if (o[0] > offs[i][0]) i = k })
    // the peak between the grid's points: a parabola through the largest and its neighbours (a coarse level's grid
    // steps are wider than the check's tolerance on the draft's position)
    let [best, pos] = offs[i]
    if (i > 0 && i < offs.length - 1) { const [y0, x0] = offs[i - 1], [y1, x1] = offs[i], [y2, x2] = offs[i + 1], d = (x0 - x1) * (x0 - x2) * (x1 - x2)
        const A = (x2 * (y1 - y0) + x1 * (y0 - y2) + x0 * (y2 - y1)) / d, B = (x2 * x2 * (y0 - y1) + x1 * x1 * (y2 - y0) + x0 * x0 * (y1 - y2)) / d, C = y0 - A * x0 * x0 - B * x0
        if (A < 0) { pos = -B / (2 * A); best = C - B * B / (4 * A) } }
    return {depth: best, chord: L, ratio: best / L, pos}
}

export {Mesh, grid, outward, tube, add, sub, mul, norm, cross, dot, len}
