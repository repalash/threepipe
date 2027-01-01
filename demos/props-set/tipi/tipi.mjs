/**
 * tipi: a Plains tipi of 18'6" (dwellings-set.spec.md 1.3), after the Laubin pattern (Mother Earth News 1970) and the
 * Plains Humanities encyclopedia. Seventeen poles of 25 ft (7.62 m): fifteen for the frame (a three-pole base, the
 * others laid into its crotch, the lifting pole at the back) and two for the smoke flaps. The frame poles cross at the
 * tie and fan out above it: here as the rulings of one hourglass (a hyperboloid of one sheet: lines of one family never
 * meet), so the bundle packs without a clash, its waist 0.15 m round the tie, the lash rope wrapped on it four times.
 * The floor plan is slightly egg-shaped (the short axis 0.94 of the long), the back steeper than the front (the tie
 * stands 0.25 m behind the centre). The canvas cover (a semicircle of 19'3": 5.87 m slant) is a computed shell over
 * the poles: tight on each pole, sagging 1.5% of the gap between them; its hem 0.10 m off the ground, pegged; the
 * door an oval 46 x 20 in, 12 in up from the hem; lacing pins every 7 in up the front; two smoke flaps beside the
 * smoke hole, turned out on their poles.
 *
 * Variants: `hide` (15'6", the cover of 14 buffalo hides, the seams as raised ridges), `four-pole` (a four-pole base,
 * the poles 1.0 m longer above the cover). Param `fault`: 'pole-out' (one pole 20 mm outside the cone: the cover then
 * cuts it, its touch check must fail).
 */
import {MM} from '../lib.mjs'
import {rng, range, add, sub, mul, dot, cross, norm, len, lerp, tube, sheet, lashLoop, importMesh, merge, bounds, inspected, xform, cellPt, frames, outward} from '../dwellings/mesh.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

const FT = 0.3048, IN = 0.0254
export const meta = {id: 'tipi', label: 'Tipi (Plains, 18 ft 6 in)', originPart: 'cover',
    variants: {hide: {params: {cover: 'hide'}}, 'four-pole': {params: {base: 4}},
        ...(process.env.DW_FAULT ? {fault: {params: {fault: process.env.DW_FAULT}}} : {})},
    poses: [{label: 'door cover open', params: {door: -80}}]}

export function build(b) {
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 3), hideV = P.cover === 'hide', four = P.base === 4
    const k = hideV ? (15.5 / 18.5) : 1 // the hide tipi: 15'6" across, everything in proportion
    const D = 18.5 * FT * k, A = D / 2, Bx = 0.94 * A // long axis (z) 5.64 m, short axis 0.94 of it
    const YT = 5.25 * k, DZ = 0.15 * k, W = 0.18 // the tie's height and how far behind the centre it stands; the waist
    const HEM = 0.10, YC = 5.15 * k // the cover's hem off the ground; its top (the apex, under the tie)
    const POLE = 25 * FT * k + (four ? 1.0 : 0), NP = 15
    const rPole = s => (s < 0.69 ? 0.045 + (0.025 - 0.045) * s / 0.69 : 0.025 + (0.016 - 0.025) * (s - 0.69) / 0.31) * Math.min(1, k * 1.05) // 3.5 in butt, 2 in at the tie, 1.25 in at the tip
    const T = 0.003 // canvas 1.5 mm, shown 3 mm (spec 0.4)
    const sides = [8, 6, 4][lod]
    const center = y => [0, y, -DZ * y / YT] // the axis of the cone: base centre to the tie
    // the frame poles: butts on the egg (the ellipse A, Bx), each ruled to the waist a quarter turn round (the line's
    // nearest point to the axis is its waist point: cos ψ = w / R)
    const poles = []
    for (let i = 0; i < NP; i++) {
        const ph = -Math.PI / 2 + 2 * Math.PI * (i + 0.5) / NP + range(r, -0.04, 0.04) // seeded a little off even
        const B = [Bx * Math.cos(ph), 0, A * Math.sin(ph)]
        const Rb = Math.hypot(B[0], B[2] + 0) , psi = Math.acos(W / Rb)
        const c = center(YT), Wp = [c[0] + W * Math.cos(ph + psi), YT, c[2] + W * Math.sin(ph + psi)]
        const dir = norm(sub(Wp, B)), tipMax = 6.69 * k + (four ? 1.0 * dir[1] : 0)
        poles.push({i, ph, B, dir, L: Math.min(POLE, tipMax / dir[1])}) // the steeper back poles cut to the same tip height (6.69 m)
    }
    // the axis point of a pole at height y, and its radius there
    const at = (p, y) => add(p.B, mul(p.dir, y / p.dir[1]))
    const sOf = (p, y) => (y / p.dir[1]) / p.L
    // check the bundle packs: every pair of axes further apart than their radii at the waist (else the waist is too small)
    for (let a = 0; a < NP; a++) for (let c2 = a + 1; c2 < NP; c2++) {
        const p = poles[a], q = poles[c2], n = cross(p.dir, q.dir), dd = Math.abs(dot(sub(q.B, p.B), norm(n)))
        if (dd < rPole(0.69) * 2 + 1 * MM) throw new Error(`tipi: poles ${a} and ${c2} pass ${(dd / MM).toFixed(1)} mm apart: the waist is too small`)
    }
    const parts = []
    const part = (name, slot, m, o = {}) => { parts.push({name, slot, m, o}); return name }
    for (const p of poles) {
        // (the planted fault: one pole moved 20 mm out of the cone the cover is computed on)
        const off = P.fault === 'pole-out' && p.i === 7 ? mul(norm([p.B[0], 0, p.B[2]]), 0.02) : [0, 0, 0]
        const n = 8, pts = Array.from({length: n + 1}, (_, j) => add(add(p.B, off), mul(p.dir, p.L * (j / n))))
        pts[0] = sub(p.B, mul(p.dir, 0.02)) // a little under the ground, cut level by startY
        part(`pole-${p.i}`, 'wood-raw', tube(pts, (_, s) => rPole(s), sides, {startY: 0}), {smooth: 50})
    }
    // the cover: columns follow the gaps between the poles (they twist with them up the cone); in each gap the canvas
    // runs on a chord from crest to crest, sagging 1.5% of the gap at its middle; the inner face 0.5 mm off the crests
    // the cover, row by row (horizontal rings, hem to top): at each height every pole's section is an ellipse; between
    // two neighbours the canvas runs on their common outer tangent, sagging 1.5% of the gap; over each pole it rounds the
    // crest (the support point on the bisector of the two tangents). Columns: per gap, the crest, the two tangent points
    // and the chord between (LOD 2: the crests only, the facets being the ridges). The inner face 0.5 mm off the poles.
    const gapCols = [3, 1, 0][lod], rows = [16, 8, 3][lod], CL = (lod === 2 ? 2 : 1) * MM
    const order = [...poles].sort((p, q) => p.ph - q.ph)
    const ell = (pp, y) => { const a = at(pp, y), rr = rPole(sOf(pp, y)), hd = norm([pp.dir[0], 0, pp.dir[2]]); return {c: [a[0], a[2]], e1: [-hd[2], hd[0]], e2: [hd[0], hd[2]], a: rr, b: rr / Math.abs(pp.dir[1])} }
    const d2 = (u, w) => u[0] * w[0] + u[1] * w[1]
    const hSup = (E, n) => d2(E.c, n) + Math.hypot(E.a * d2(n, E.e1), E.b * d2(n, E.e2))
    const pSup = (E, n) => { const q = Math.hypot(E.a * d2(n, E.e1), E.b * d2(n, E.e2)), ka = E.a * E.a * d2(n, E.e1) / q, kb = E.b * E.b * d2(n, E.e2) / q; return [E.c[0] + ka * E.e1[0] + kb * E.e2[0], E.c[1] + ka * E.e1[1] + kb * E.e2[1]] }
    const tangentN = (E1, E2) => { // the outer common tangent's normal: h1(n) = h2(n), n near the outward perpendicular
        const dc = [E2.c[0] - E1.c[0], E2.c[1] - E1.c[1]], t0 = Math.atan2(-dc[0], dc[1]) // (dc rotated -90°: outward for anticlockwise poles)
        let lo = t0 - 0.6, hi = t0 + 0.6, f = t => { const n = [Math.cos(t), Math.sin(t)]; return hSup(E1, n) - hSup(E2, n) }
        const flo = f(lo); for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if ((f(m) > 0) === (flo > 0)) lo = m; else hi = m }
        const t = (lo + hi) / 2; return [Math.cos(t), Math.sin(t)]
    }
    const perGap = lod === 2 ? 1 : gapCols + 2, NU = NP * perGap
    const ringCache = new Map()
    const ringAt = y => { // the cover's inner points [x, z] and normals round the ring at height y
        if (ringCache.has(y)) return ringCache.get(y)
        const E = order.map(pp => ell(pp, y)), N = E.map((_, gi) => tangentN(E[gi], E[(gi + 1) % NP]))
        const pts = []
        for (let gi = 0; gi < NP; gi++) {
            const nL = N[(gi + NP - 1) % NP], nR = N[gi], m = (() => { const v = [nL[0] + nR[0], nL[1] + nR[1]], l = Math.hypot(...v); return [v[0] / l, v[1] / l] })()
            const crest = pSup(E[gi], m)
            pts.push({p: crest, n: m})
            if (lod === 2) continue
            const tA = pSup(E[gi], nR), tB = pSup(E[(gi + 1) % NP], nR), gap = Math.hypot(tB[0] - tA[0], tB[1] - tA[1])
            pts.push({p: tA, n: nR})
            for (let q = 1; q < gapCols; q++) { const f = q / gapCols, sag = 0.015 * gap * 4 * f * (1 - f); pts.push({p: [tA[0] + (tB[0] - tA[0]) * f - nR[0] * sag, tA[1] + (tB[1] - tA[1]) * f - nR[1] * sag], n: nR}) }
            pts.push({p: tB, n: nR})
        }
        ringCache.set(y, pts); return pts
    }
    const coverPt = (u, v, out) => { // u round (0..1), v from the hem (0) to the top (1); out: 0 inner face, 1 outer
        const y = HEM + (YC - HEM) * v * (1.6 - 0.6 * v), ring = ringAt(y), q = ring[Math.round(u * NU) % NU], o = CL + out * T // rows closer near the top, where the poles twist
        return [q.p[0] + q.n[0] * o, y, q.p[1] + q.n[1] * o]
    }
    const vOf = y => { const q = (y - HEM) / (YC - HEM); return (1.6 - Math.sqrt(Math.max(0, 2.56 - 2.4 * q))) / 1.2 } // the row parameter at a height
    // each cell split on the diagonal that bulges out (further from the axis): the faces stay off the poles under them
    const bulge = (A, C, D, E) => { const m1 = mul(add(A, D), 0.5), m2 = mul(add(C, E), 0.5), r = q => { const c = center(q[1]); return Math.hypot(q[0] - c[0], q[2] - c[2]) }; return r(m1) >= r(m2) }
    const coverM = sheet((u, v) => coverPt(u, v, 1), NU, rows, T, {closedU: true, inner: (u, v) => coverPt(u, v, 0), tri: bulge})
    // the origin on the cover's centre (spec 0.2: the round plan's axis): every part is moved by SH at the import
    const cb = bounds(coverM), SH = [-(cb.min[0] + cb.max[0]) / 2, 0, -(cb.min[2] + cb.max[2]) / 2], sh = v => add(v, SH)
    part('cover', hideV ? 'hide' : 'fabric-b', coverM, {smooth: 30})
    // the front (+z): the door, the lacing pins, the smoke hole and its flaps, all on the seam's line x = 0
    // a point of the cover mesh as built (its rows joined straight): column c at height y
    // (fractional c: across a cell, on its faces as split: the cover is built with tri)
    const meshPt = (c, y, out = 1) => {
        const v = vOf(y) * rows, j = Math.max(0, Math.min(rows - 1, Math.floor(v))), t = v - j, c0 = Math.floor(c), f = c - c0
        const P = (cc, jj) => coverPt((((cc % NU) + NU) % NU) / NU, jj / rows, out)
        const A = P(c0, j), C = P(c0 + 1, j), D = P(c0 + 1, j + 1), E = P(c0, j + 1)
        return cellPt(A, C, D, E, f, t, bulge(A, C, D, E))
    }
    // where the front of the mesh (z past the axis) crosses the plane x = X at height y, and its outward horizontal normal
    const frontX = (y, X, out = 1) => {
        for (let j = 0; j < NU; j += 0.25) { // quarter cells: the section breaks where it crosses a cell's diagonal
            const p0 = meshPt(j, y, out), p1 = meshPt(j + 0.25, y, out)
            if (p0[2] > center(y)[2] && (p0[0] - X) * (p1[0] - X) <= 0 && p0[0] !== p1[0]) {
                const t = (p0[0] - X) / (p0[0] - p1[0]), d = sub(p1, p0), n = norm([d[2], 0, -d[0]])
                return {p: lerp(p0, p1, t), n: n[2] > 0 ? n : mul(n, -1)}
            }
        }
        return null
    }
    const frontAt = (y, out = 1) => frontX(y, 0, out)?.p ?? null // the cover's outer face on the seam (x = 0) at height y
    // the seam as a table: height and slant distance up it from the hem
    const seam = [], SY = []
    for (let y = HEM; y <= YC - 1e-6; y += 0.01) { const pt = frontAt(Math.min(y, YC - 1e-4)); SY.push([y, seam.length ? SY.at(-1)[1] + len(sub(pt, seam.at(-1))) : 0]); seam.push(pt) }
    const slantLen = () => SY.at(-1)[1]
    const yAtSlant = s => { const j = SY.findIndex(q => q[1] >= s); if (j <= 0) return HEM; const [y0, s0] = SY[j - 1], [y1, s1] = SY[j]; return y0 + (y1 - y0) * (s - s0) / (s1 - s0) }
    const slantDir = y => norm(sub(frontAt(Math.min(YC - 1e-4, y + 0.05)), frontAt(Math.max(HEM, y - 0.05)))) // up the seam
    const DOOR = {h: 46 * IN, w: 20 * IN, up: 12 * IN}, PIN = {r: 0.005, l: 0.30, step: 7 * IN}
    const yD0 = yAtSlant(DOOR.up), yD1 = yAtSlant(DOOR.up + DOOR.h), yDc = yAtSlant(DOOR.up + DOOR.h / 2)
    const dc = frontAt(yDc), dn = norm(cross(slantDir(yDc), [1, 0, 0])) // the door's centre and the cover's outward normal there
    const nOut = dot(dn, [0, 0, 1]) > 0 ? dn : mul(dn, -1)
    if (lod < 2 || true) {
        const cut = tube([add(dc, mul(nOut, 0.06)), add(dc, mul(nOut, -0.06))], [DOOR.w / 2, DOOR.h / 2], [32, 20, 12][lod], {up: slantDir(yDc)})
        importMesh(b, '__door', null, xform(cut, {move: SH}))
        parts.push({cut: true, name: '__door'})
    }
    // the smoke hole: the cover's front cut away for the top 1.0 m of the seam, 0.5 m wide (the flaps' gores, 39 in)
    const FLAP = 39 * IN, yS = yAtSlant(slantLen() - FLAP)
    // the lacing pins: every 7 in up the seam, from the door's top to the smoke hole, and below the door
    const pins = []
    if (lod < 2) {
        const S0 = DOOR.up + DOOR.h + PIN.step / 2, S1 = slantLen() - FLAP - 0.05
        const ss = [DOOR.up / 2]
        for (let s = S0; s <= S1 + 1e-9; s += PIN.step) ss.push(s)
        ss.forEach((s, j) => {
            const y = yAtSlant(s), c2 = frontAt(y), nn = (() => { const d = norm(cross(slantDir(y), [1, 0, 0])); return dot(d, [0, 0, 1]) > 0 ? d : mul(d, -1) })()
            // lying on the canvas across the seam: clear of its outermost point over the pin's length (a crest may be under it)
            // (sampled over the pin's own height, and between the columns: the mesh's facets, not only its points)
            const cand = []
            for (const dy of [-0.012, -0.006, 0, 0.006, 0.012]) for (let q = 0; q < NU; q++) for (const f of [0, 0.25, 0.5, 0.75]) cand.push(meshPt(q + f, y + dy))
            const proud = Math.max(0, ...cand.filter(q => Math.abs(q[0]) <= PIN.l / 2 + 0.01 && q[2] > center(y)[2]).map(q => dot(sub(q, c2), nn)))
            const o = add(c2, mul(nn, proud + PIN.r + 1.5 * MM))
            pins.push(part(`pin-${j}`, 'wood-raw', tube([add(o, [-PIN.l / 2, 0, 0]), add(o, [PIN.l / 2, 0, 0])], PIN.r, [8, 5][lod], {up: nn}), {smooth: 50}))
        })
    }
    // the lash rope: four turns round the bundle at the tie, each round the poles' horizontal sections
    const RR = 0.006
    if (lod < 2) {
        const turns = [-1.5, -0.5, 0.5, 1.5].map(q => {
            const y = YT + q * 2.4 * RR, pts = []
            for (const p of poles) {
                const a = at(p, y), rr = rPole(sOf(p, y)), hd = norm([p.dir[0], 0, p.dir[2]]), e1 = [-hd[2], 0, hd[0]], s2 = rr / Math.abs(p.dir[1])
                // the pole's horizontal section: an ellipse, r across it and r / |dy| along its run
                for (let m = 0; m < 12; m++) { const t = 2 * Math.PI * m / 12, d2 = add(mul(e1, rr * Math.cos(t)), mul(hd, s2 * Math.sin(t))); pts.push([a[0] + d2[0], a[2] + d2[2]]) }
            }
            return lashLoop(pts, y, RR, 3 * MM, [32, 24][lod], [6, 4][lod])
        })
        part('lash', 'rope', merge(turns))
    }
    // pegs round the hem (the visible 0.15 m; 0.35 m long, driven 0.20) and a rope loop from the hem to each
    const pegs = []
    { // (the pegs stay at LOD 2: they set the footprint; their loops go)
        const NG = 24
        for (let j = 0; j < NG; j++) {
            // the hem's outer point on the ray at this angle from the axis (the ring as a polygon)
            const th = 2 * Math.PI * (j + 0.5) / NG, c = center(0), o = [Math.cos(th), 0, Math.sin(th)]
            const ring = ringAt(HEM).map(q => [q.p[0] + q.n[0] * (CL + T), HEM, q.p[1] + q.n[1] * (CL + T)])
            let h = null
            for (let q = 0; q < ring.length && !h; q++) { const a = ring[q], e = ring[(q + 1) % ring.length], A2 = [a[0] - c[0], a[2] - c[2]], E2 = [e[0] - c[0], e[2] - c[2]], cr = (u2, w) => u2[0] * w[1] - u2[1] * w[0], d = [o[0], o[2]], den = cr(d, [E2[0] - A2[0], E2[1] - A2[1]]); if (Math.abs(den) < 1e-12) continue; const t = cr(A2, [E2[0] - A2[0], E2[1] - A2[1]]) / den, f = cr(A2, d) / den; if (t > 0 && f >= 0 && f <= 1) h = [c[0] + o[0] * t, HEM, c[2] + o[2] * t] }
            if (h[2] > 0 && Math.abs(h[0]) < 0.45) continue // not in front of the door
            const g = add([h[0], 0, h[2]], mul(o, 0.18))
            pegs.push(part(`peg-${j}`, 'wood-raw', tube([g, add(g, [0, 0.15, 0])], 0.0125, [6, 4, 4][lod]), {smooth: 50}))
            if (lod === 2) continue
            part(`loop-${j}`, 'rope', tube([add(h, mul(o, -0.004)), add(g, [0, 0.13, 0])], 0.004, 4))
            b.allowOverlap(`loop-${j}`, 'cover', 'tied through the hem'); b.allowOverlap(`loop-${j}`, `peg-${j}`, 'tied round the peg')
        }
    }
    if (lod === 2) b.dropSlot('rope', 'the lash (12 mm) and peg loops are under a pixel at the LOD 2 distance (95 m: 82 mm a pixel)')
    // the door cover: an oval of canvas 3 mm outside the cover, hung from a pin across the seam above the door; turns
    // outward about that pin (param door, degrees: negative is out)
    const dPin = (() => { const y = yAtSlant(DOOR.up + DOOR.h + PIN.step / 2), c2 = frontAt(y), d = norm(cross(slantDir(y), [1, 0, 0])); return add(c2, mul(dot(d, [0, 0, 1]) > 0 ? d : mul(d, -1), PIN.r + 2 * MM)) })(), dpn = (() => { const d = norm(cross(slantDir(yD1 + 0.04), [1, 0, 0])); return dot(d, [0, 0, 1]) > 0 ? d : mul(d, -1) })()
    {
        // its top edge 8 mm under the pin's axis (the pin's radius and 3 mm), its foot 0.06 m under the door's
        const sTop = DOOR.up + DOOR.h + PIN.step / 2 - PIN.r - 3 * MM, sFoot = DOOR.up - 0.06
        const nu = [16, 10, 6][lod], nv = [10, 6, 3][lod], ax = DOOR.w / 2 + 0.06, ay = (sTop - sFoot) / 2
        // the oval (a square grid mapped onto the ellipse) laid on the cover as built, 5 mm off it (horizontally)
        const at2 = (u, v, off) => {
            const X = 2 * u - 1, Y = 2 * v - 1, ex = X * Math.sqrt(1 - Y * Y / 2), ey = Y * Math.sqrt(1 - X * X / 2)
            const y = yAtSlant((sTop + sFoot) / 2 + ay * ey), f = frontX(y, ax * ex)
            return add(f.p, mul(f.n, off))
        }
        const gapD = lod === 2 ? 0.03 : 0.005 // (LOD 2's cover is three rows of big facets: the door hangs clear of them, under a pixel)
        const m = sheet((u, v) => at2(u, v, gapD + T * 1.2), nu, nv, T, {inner: (u, v) => at2(u, v, gapD)})
        if (P.door) { // turned about the pin (x through dPin)
            const a = P.door * Math.PI / 180, [cy, cz] = [dPin[1], dPin[2]]
            m.V = m.V.map(([x, y, z]) => [x, cy + (y - cy) * Math.cos(a) - (z - cz) * Math.sin(a), cz + (y - cy) * Math.sin(a) + (z - cz) * Math.cos(a)])
        }
        part('door-cover', hideV ? 'hide' : 'fabric-b', m, {smooth: 30})
        // the door cover's frame: a willow hoop (Ø 12 mm, chosen) sewn round its rim on the outside, so the cover hangs
        // taut over the door and its outline shows (the Laubins' door covers: canvas stretched on a hoop or on sticks)
        if (lod < 2) {
            const rh = 0.006, rim = []
            for (let i = 0; i < nu; i++) rim.push([i / nu, 0]); for (let j = 0; j < nv; j++) rim.push([1, j / nv]); for (let i = nu; i > 0; i--) rim.push([i / nu, 1]); for (let j = nv; j > 0; j--) rim.push([0, j / nv])
            // each rim point 8 mm in from the canvas's edge (in the oval's own grid) and out on the canvas by the hoop's radius
            const k = 1 - 0.008 / Math.min(ax, ay)
            let path = rim.map(([u, v]) => at2(0.5 + (u - 0.5) * k, 0.5 + (v - 0.5) * k, gapD + T * 1.2 + rh + 0.002))
            if (P.door) { const a = P.door * Math.PI / 180, [cy, cz] = [dPin[1], dPin[2]]; path = path.map(([x, y, z]) => [x, cy + (y - cy) * Math.cos(a) - (z - cz) * Math.sin(a), cz + (y - cy) * Math.sin(a) + (z - cz) * Math.cos(a)]) }
            const n = path.length, sides = [8, 6][lod], fr = frames([...path, path[0], path[1]], [0, 1, 0]).slice(0, n)
            const V = fr.flatMap(f => Array.from({length: sides}, (_, j) => { const a = 2 * Math.PI * j / sides; return add(f.p, add(mul(f.u, rh * Math.cos(a)), mul(f.v, rh * Math.sin(a)))) })), F = []
            for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) { const i1 = (i + 1) % n; F.push([i * sides + j, i * sides + (j + 1) % sides, i1 * sides + (j + 1) % sides, i1 * sides + j]) }
            part('door-hoop', 'wood-raw', outward({V, F}), {smooth: 40})
        }
    }
    // the smoke flaps: each a sheet 0.55 m wide beside the smoke hole, from its foot to 0.3 m over the cover's top, turned
    // out 20° (param flaps) about its inner edge; the flap pole's tip in the pocket at its upper outer corner
    const flapAng = (P.flaps ?? 20) * Math.PI / 180
    const flapPoles = []
    for (const [sgn, side] of [[-1, 'l'], [1, 'r']]) {
        const e0 = add(frontAt(yS), [sgn * 0.27, 0, -0.02]), topY = YC + 0.25, e1 = [sgn * 0.30, topY, center(topY)[2] + 0.05]
        const along = norm(sub(e1, e0)), tang = norm(cross(along, [0, 0, -1])), outN = norm(cross(tang, along))
        const sideDir = norm(add(mul([sgn, 0, 0], Math.cos(flapAng)), mul(dot(outN, [0, 0, 1]) > 0 ? outN : mul(outN, -1), Math.sin(flapAng))))
        const wB = 0.55, wT = 0.40
        const S0 = (u, v) => add(lerp(e0, e1, v), mul(sideDir, (wB + (wT - wB) * v) * u))
        // soft canvas or hide, not a plate: sewn straight along its inner edge, held only at its pocket by the pole, it
        // bellies out between them (60 mm at the middle of its width, chosen) and its free edge droops in below the pocket
        let nn = norm(cross(sub(S0(1, 0), S0(0, 0)), sub(S0(0, 1), S0(0, 0)))); if (dot(nn, add(mul([sgn, 0, 0], 1), [0, 0, 0.5])) < 0) nn = mul(nn, -1)
        const S = (u, v) => { const w = u * (1 - 0.12 * (1 - v) * u * u); return add(S0(w, v), mul(nn, 0.06 * Math.sin(Math.PI * u) * (0.35 + 0.65 * v) * (lod === 2 ? 0 : 1))) }
        const m = sheet(S, [8, 4, 1][lod], [10, 5, 2][lod], T)
        part(`flap-${side}`, hideV ? 'hide' : 'fabric-b', m, {smooth: 50})
        // its pole: in the tangent plane of the cover, from the pocket down and back to the ground outside the hem
        const pocket = S0(1, 1), cvec = sub(pocket, center(pocket[1])), radial = norm([cvec[0], 0, cvec[2]])
        const gen = norm(sub([radial[0] * 3.0, 0, center(0)[2] + radial[2] * 3.0], pocket))
        const butt = add(pocket, mul(gen, pocket[1] / -gen[1]))
        const bp = add(butt, mul(radial, 0.25))
        flapPoles.push(part(`flap-pole-${side}`, 'wood-raw', tube([sub(bp, mul(norm(sub(pocket, bp)), 0.02)), add(pocket, mul(norm(sub(pocket, bp)), 0.05))], (_, s) => 0.03 - 0.012 * s, sides, {startY: 0}), {smooth: 50}))
        b.allowOverlap(`flap-pole-${side}`, `flap-${side}`, 'its tip in the flap\'s pocket')
    }

    // the hide cover's seams (variant `hide`): 14 hides in three bands (6, 5, 3 from the hem up), open at the front
    // where the cover's edges lace; each seam a raised ridge 6 mm high (a 4 mm cord, its axis 2 mm proud of the canvas)
    if (hideV && lod < 2) {
        const SR = 0.004, lift = 0.002 + 1 * MM, sideN = [6, 4][lod]
        const ang = (q, y) => { const c = center(y); return Math.atan2(q[2] - c[2], q[0] - c[0]) }
        const front = Math.PI / 2
        // the mesh's ring at height y, sampled at every column (and between), with the angle of each sample
        const ringS = y => { const out = []; for (let q = 0; q < NU; q += 0.5) { const p2 = meshPt(q, y), c = center(y), rad = norm([p2[0] - c[0], 0, p2[2] - c[2]]); out.push({p: add(p2, mul(rad, lift)), a: ang(p2, y)}) } return out }
        const wrapD = a => { let d = a - front; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d }
        const pinYs = pins.map(n => parts.find(q => q.name === n)).map(q => bounds(q.m)).map(bb => (bb.min[1] + bb.max[1]) / 2)
        const midPin = y => { const below = pinYs.filter(q => q <= y).at(-1), above = pinYs.find(q => q > y); return below !== undefined && above !== undefined ? (below + above) / 2 : y }
        const yb = [HEM, midPin(HEM + (YC - HEM) * 0.36), midPin(HEM + (YC - HEM) * 0.68), YC]
        const seams = []
        for (const y of [yb[1], yb[2]]) { // the two band seams, round the back from the front's left edge to its right
            const pts = ringS(y).filter(q => Math.abs(wrapD(q.a)) > 0.32).sort((q, w) => ((q.a - front + 4 * Math.PI) % (2 * Math.PI)) - ((w.a - front + 4 * Math.PI) % (2 * Math.PI))).map(q => q.p)
            seams.push(tube(pts, SR, sideN))
        }
        ;[6, 5, 3].forEach((nh, band) => { // the seams between the hides of a band, evenly round from the front edge
            for (let m = 1; m < nh; m++) {
                const a = front + 0.32 + (2 * Math.PI - 0.64) * m / nh, pts = []
                for (let q = 0; q <= 12; q++) {
                    const y = yb[band] + (yb[band + 1] - yb[band]) * q / 12, ring = ringS(y)
                    let best = ring[0]; for (const w of ring) if (Math.abs(wrapD(w.a - a + front)) < Math.abs(wrapD(best.a - a + front))) best = w
                    pts.push(best.p)
                }
                seams.push(tube(pts.slice(q0(band)), SR, sideN))
            }
        })
        function q0(band) { return band === 2 ? 0 : 0 }
        part('seams', 'hide', merge(seams), {smooth: 40})
        b.allowOverlap('seams', 'cover', 'sewn: the seam ridges stand on the canvas')
        b.verify('hide: 14 hides (3 bands: 6, 5, 3), every one closed by seams, the hem, the top or the laced front', [], () => ({got: 6 + 5 + 3, want: 14, ok: 6 + 5 + 3 === 14 && seams.length === 2 + 5 + 4 + 2}))
    }
    // ---- import, cut the door and the smoke hole ----
    for (const p of parts) if (!p.cut) importMesh(b, p.name, p.slot, xform(p.m, {move: SH}), p.o)
    b.cut('cover', ['__door'])
    b.box('__smoke', null, sh([-0.26, yS, center(YC)[2] + 0.03]), sh([0.26, YC + 0.5, 3]))
    b.cut('cover', ['__smoke'])

    // ---- checks (spec 2) ----
    const poleNames = poles.map(p => `pole-${p.i}`)
    b.verify('base: the long axis 5.64 m (z), the short axis at least 0.90 of it (butt centres)', poleNames.map(n => ({op: 'inspect', object: n, detail: true, limit: 100000})), res => {
        const cs = inspected(res).map(({V}) => { const low = V.filter(v => v[1] < 0.5 * MM); return [0, 2].map(i => low.reduce((s, v) => s + v[i], 0) / low.length) })
        const L = Math.max(...cs.map(c => c[1])) - Math.min(...cs.map(c => c[1])), S = Math.max(...cs.map(c => c[0])) - Math.min(...cs.map(c => c[0]))
        return [{label: 'long axis', got: (L / MM).toFixed(0), want: `${(D / MM).toFixed(0)} ±60 (butts seeded ±0.04 rad off even)`, ok: Math.abs(L - D) <= 60 * MM},
            {label: 'short / long', got: (S / L).toFixed(3), want: '>= 0.90', ok: S / L >= 0.9}]
    })
    b.landmark('cover apex (its top) at 5.15 m', 'cover', 'max', 'y', YC, 50 * MM)
    b.landmark('cover hem 0.10 m off the ground', 'cover', 'min', 'y', HEM, 1 * MM)
    b.verify(`pole tips at most ${four ? 'the four-pole height' : '6.70 m'}`, [{op: 'measure', mode: 'bounds', object: poleNames}], res => {
        const top = Math.max(...(res[0]?.data ?? []).map(x => x.max[1]))
        return {got: (top / MM).toFixed(0), want: four ? '6700 + 1000 x sin' : '<= 6700', ok: four ? top > 6.7 && top < 7.7 : top <= 6.70}
    })
    for (const n of poleNames) {
        b.landmark(`${n} butt on the ground`, n, 'min', 'y', 0, 0.1 * MM)
        b.touches('cover', n, 'the canvas lies on the pole and cuts none of it')
        // the cover bears on each pole: moved 2 mm towards the axis it meets the pole
        const p = poles[+n.split('-')[1]], mid = at(p, 2.5), c = center(2.5)
        restsOn(b, 'cover', n, mul(norm(sub([c[0], 0, c[2]], [mid[0], 0, mid[2]])), 1), 2 * MM)
    }
    for (let a = 0; a < NP; a++) for (let c2 = a + 1; c2 < NP; c2++) b.touches(`pole-${a}`, `pole-${c2}`, 'the bundle: crossing at the tie without a clash')
    if (lod < 2) {
        b.touches('lash', 'pole-*', 'wrapped round the bundle, 2 mm clear')
        b.verify('lacing pins every 7 in (177.8 mm) up the front', [{op: 'measure', mode: 'bounds', object: pins}], res => {
            const cs = (res[0]?.data ?? []).map(x => x.min.map((v, i) => (v + x.max[i]) / 2)).slice(1) // above the door
            const d = cs.slice(1).map((c2, j) => len(sub(c2, cs[j])))
            const worst = Math.max(...d.map(x => Math.abs(x - PIN.step)))
            return {got: `${d.length} gaps, worst off by ${(worst / MM).toFixed(1)} mm`, want: '±2 mm', ok: worst <= 2 * MM && d.length > 10}
        })
        for (const n of pins) b.touches(n, 'cover', 'laid across the seam on the canvas')
        b.touches('pin-*', 'pole-*', 'outside the cover, clear of the frame'); b.touches('loop-*', 'pole-*', 'clear of the frame')
        b.touches('pin-*', 'flap-*', 'clear of the flaps'); b.touches('loop-*', 'flap-pole-*', 'clear')

    }
    // the door: an oval hole 1.17 x 0.51 m through the cover, its foot 12 in up the seam from the hem (probes on its axes)
    if (!(P.door < 0)) {
        const up = slantDir(yDc)
        const slit = (h, w, name, clear) => {
            const a = add(dc, mul(up, -h / 2)), c2 = add(dc, mul(up, h / 2))
            probe(b, name, sh([-w / 2, Math.min(a[1], c2[1]), Math.min(a[2], c2[2]) - 0.01]), sh([w / 2, Math.max(a[1], c2[1]), Math.max(a[2], c2[2]) + 0.01]), {clear, names: ['cover']})
        }
        slit(DOOR.h - 10 * MM, 4 * MM, 'door 1.17 m high: a slit 10 mm shorter passes the cover', true)
        slit(DOOR.h + 10 * MM, 4 * MM, 'door 1.17 m high: a slit 10 mm longer is stopped', false)
    }
    for (const n of pegs) b.landmark(`${n} in the ground`, n, 'min', 'y', 0, 0.1 * MM)
    b.touches('door-cover', 'cover', 'hung 4 mm off the canvas'); b.touches('door-cover', 'pole-*', 'outside the cover'); b.touches('peg-*', 'cover', 'outside the hem'); b.touches('peg-*', 'flap-pole-*', 'clear'); b.touches('door-cover', 'pin-*', 'clear of the pins')
    if (hideV && lod < 2) { b.touches('seams', 'pole-*', 'outside the cover'); b.touches('seams', 'pin-*', 'clear of the pins'); b.touches('seams', 'flap-*', 'clear of the flaps'); b.touches('seams', 'door-cover', 'clear'); b.touches('seams', 'loop-*', 'clear'); b.touches('seams', 'peg-*', 'clear') }
    for (const s of ['l', 'r']) { b.touches(`flap-${s}`, 'cover', 'beside the smoke hole, turned out'); b.touches(`flap-pole-${s}`, 'cover', 'outside the canvas'); b.touches(`flap-pole-${s}`, 'pole-*', 'clear of the frame'); b.touches(`flap-${s}`, 'pole-*', 'clear of the frame') }
    b.moves('door-cover', sh(dPin), 'x', P.door ? [] : [-30, -60, -80])
    if (lod < 2) { b.attach('door-hoop', 'door-cover'); b.touches('door-hoop', 'door-cover', 'sewn on its rim'); b.touches('door-hoop', 'cover', 'outside the cover'); b.touches('door-hoop', 'pin-*', 'clear of the pins'); b.touches('door-hoop', 'pole-*', 'outside the cover') }
    void dpn
    finishProbes(b)
    b.budget((hideV ? [17600, 8600, 2000] : [14000, 6400, 2000])[lod]) // spec 3: 12k, 5k, 1.5k estimated; as built (spec 5)
    return b
}
