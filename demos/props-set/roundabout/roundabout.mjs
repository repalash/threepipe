/**
 * roundabout: a compact roundabout of the roads kit (roads-set.spec.md 1.5; DMRB CD 116): ICD 32 m (the outer kerb face on
 * r 16), a kerbed central island of Ø 12 (HB kerb, 125 upstand), an overrun apron to r 10 behind a full-battered kerb
 * (75 upstand, CD 127 2.27.3), a 6.0 m circulatory carriageway falling 1:40 outward, four 2-lane arms to +-24 whose kerbs
 * flare to 5.0 m entries at the give-way lines either side of kerbed splitter islands. Circulation anticlockwise seen
 * from above for right-hand traffic (decreasing angle from +x toward -z: +z is south), clockwise with drive 'left'.
 * Origin at the centre (the arms' route lines cross there).
 *
 *     node demos/props-set/run.mjs roundabout
 */
import {MM, spline} from '../lib.mjs'
import {arc, stations, slab, prismMesh, importMesh, at, grid as gridLines, Mesh, quad} from '../roads/mesh.mjs'
import {LANE, CH, FALL, KERB, FW, FORMATION, LAYERS, roadType, fwEnd, edgeAlong, dashes, dashRuns, touchAll, probe, finishProbes,
    endSection, roadSectionArea, measureAt, near, vertsOf} from '../roads/kit.mjs'
import {poly} from '../roads/turnout.mjs'

export const RB = {icd: 32, island: 12, overrun: 10, arm: 24, entry: 5.0, gw: 17.6, flare0: 23.5, fillet: 6.0, splitW: 1.0, splitTip: 0.5, split0: 16.6, split1: 22.0, apron: 1 / 40}
export const meta = {id: 'roundabout', label: 'Compact roundabout (ICD 32 m)', ground: false, origin: 'route'}

const R0 = RB.icd / 2, RI = RB.island / 2, RO = RB.overrun, ARMS = [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]
const E = th => [Math.cos(th), Math.sin(th)], Pn = th => [-Math.sin(th), Math.cos(th)]
const toArm = (P, th) => { const e = E(th), p = Pn(th); return [P[0] * e[0] + P[1] * e[1], P[0] * p[0] + P[1] * p[1]] } // (t, d)
const fromArm = (t, d, th) => { const e = E(th), p = Pn(th); return [t * e[0] + d * p[0], t * e[1] + d * p[1]] }
const smooth = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }
const smin = (a, c, k) => { const h = Math.max(k - Math.abs(a - c), 0) / k; return Math.min(a, c) - h * h * k / 4 }

/** the carriageway's outer edge as a field: negative inside (the disc of r 16 and the flared arms, filleted) */
function outerField(wT) {
    // the flare: g = 4u^3 - 3u^4 (tangent and without curvature where it leaves the straight, so the footway outside it
    // never folds: its tightest concave radius is 3.7 m, over the footway's 2.35)
    const g = u => { const q = Math.min(1, Math.max(0, u)); return 4 * q ** 3 - 3 * q ** 4 }
    const w = t => t >= RB.flare0 ? LANE : LANE + (wT - LANE) * g((RB.flare0 - t) / (RB.flare0 - RB.gw))
    return P => {
        let f = Math.hypot(P[0], P[1]) - R0
        for (const th of ARMS) { const [t, d] = toArm(P, th); if (t > 0) f = smin(f, Math.abs(d) - w(t), RB.fillet) }
        return f
    }
}
/** the outer kerb face: four quadrant polylines, each from one arm's end corner round to the next arm's */
function outerCurves(lod) {
    let wT = RB.splitW + RB.entry, f
    const offAt = () => { let lo = 3, hi = 9; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(fromArm(RB.gw, m, 0)) < 0) lo = m; else hi = m } return (lo + hi) / 2 }
    // the flare's target solved so the face stands splitter + entry off the axis at the give-way line
    for (let it = 0; it < 5; it++) { f = outerField(wT); wT += RB.splitW + RB.entry - offAt() }
    f = outerField(wT)
    const N = [64, 32, 16][lod], out = []
    for (let k = 0; k < 4; k++) {
        const th0 = ARMS[k], th1 = th0 + Math.PI / 2
        const ray = phi => { let lo = 10, hi = 40; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (f([m * Math.cos(phi), m * Math.sin(phi)]) < 0) lo = m; else hi = m } return (lo + hi) / 2 }
        const s1 = fromArm(RB.flare0, LANE, th0), e1 = fromArm(RB.flare0, -LANE, th1)
        const ang = P => { let a = Math.atan2(P[1], P[0]) - th0; while (a < -1e-9) a += 2 * Math.PI; return a }
        const a0 = ang(s1) + th0, a1 = ang(e1) + th0
        const dense = []
        for (let i = 0; i <= 1200; i++) { const phi = a0 + (a1 - a0) * i / 1200, r = ray(phi); dense.push([r * Math.cos(phi), r * Math.sin(phi)]) }
        const L = [0]; for (let i = 1; i < dense.length; i++) L.push(L[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]))
        const pts = []
        for (let j = 1; j < N; j++) { const s = L.at(-1) * j / N; let i = Math.max(1, L.findIndex(x => x >= s)); const u = (s - L[i - 1]) / ((L[i] - L[i - 1]) || 1); pts.push(dense[i - 1].map((v, q) => v + (dense[i][q] - v) * u)) }
        const gw0 = fromArm(RB.gw, RB.splitW + RB.entry, th0), gw1 = fromArm(RB.gw, -(RB.splitW + RB.entry), th1)
        const keep = pts.filter(P => Math.hypot(P[0] - gw0[0], P[1] - gw0[1]) > 0.15 && Math.hypot(P[0] - gw1[0], P[1] - gw1[1]) > 0.15)
        const all = [fromArm(RB.arm, LANE, th0), s1, ...[...keep, gw0, gw1].sort((A, B) => ang(A) - ang(B)), e1, fromArm(RB.arm, -LANE, th1)]
        out.push(all)
    }
    return {curves: out, f}
}
/** a splitter island's outline (world), counter-clockwise in angle: a round end of r 1.0 toward the centre, a 0.25 tip */
function splitter(th, lod) {
    const n = [12, 8, 6][lod], tR = RB.split0 + RB.splitW, tT = RB.split1 - RB.splitTip, P = []
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + Math.PI * i / n; P.push([tR + RB.splitW * Math.cos(a), RB.splitW * Math.sin(a)]) } // d +1 round to -1
    for (let i = 0; i <= Math.max(2, n / 2); i++) { const a = -Math.PI / 2 + Math.PI * i / Math.max(2, n / 2); P.push([tT + RB.splitTip * Math.cos(a), RB.splitTip * Math.sin(a)]) } // the tip, d -0.25 to +0.25
    return P.map(([t, d]) => fromArm(t, d, th))
}
const segDist = (P, A, B) => { const dx = B[0] - A[0], dz = B[1] - A[1], l = dx * dx + dz * dz; const u = l ? Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dz) / l)) : 0; return Math.hypot(P[0] - A[0] - u * dx, P[1] - A[1] - u * dz) }
const polyDist = (P, pts, closed) => { let d = Infinity; for (let i = 0; i + 1 < pts.length + (closed ? 1 : 0); i++) d = Math.min(d, segDist(P, pts[i], pts[(i + 1) % pts.length])); return d }
const area = p => p.reduce((s, a, i) => { const c = p[(i + 1) % p.length]; return s + a[0] * c[1] - c[0] * a[1] }, 0) / 2

export function build(b) {
    const lod = b.lod, T = roadType(2), fe = fwEnd(T), drive = b.params.drive === 'left' ? -1 : 1
    const {curves, f: fOut} = outerCurves(lod)
    const splits = ARMS.map(th => splitter(th, lod))
    // the surface: 1:40 down to the nearest kerb face (the outer kerb and the splitters): the arms crowned, the
    // circulatory falling outward from the overrun's kerb
    const H = (x, z) => { const P = [x, z]; let d = Infinity; for (const c of curves) d = Math.min(d, polyDist(P, c)); for (const s of splits) d = Math.min(d, polyDist(P, s, true)); return Math.max(0, d) * FALL }
    const parts = [], chains = []
    // an open polyline as a route with mitred frames at its vertices (the bisector, scaled by 1 / cos of the half turn),
    // so a section swept along it never folds over itself at a corner
    const chainOf = pts => {
        const n = pts.length, L = [0]
        for (let k = 1; k < n; k++) L.push(L[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]))
        const fr = pts.map((P, i) => {
            const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)]
            const t0 = i ? [P[0] - a[0], P[1] - a[1]] : [c[0] - P[0], c[1] - P[1]], t1 = i < n - 1 ? [c[0] - P[0], c[1] - P[1]] : t0
            const l0 = Math.hypot(...t0), l1 = Math.hypot(...t1), bis = [t0[0] / l0 + t1[0] / l1, t0[1] / l0 + t1[1] / l1], lb = Math.hypot(...bis), cos = lb / 2
            return {p: P, t: [bis[0] / lb / cos, bis[1] / lb / cos]}
        })
        return {len: L.at(-1), st: L, pts, at: s => { let k = 0, bd = Infinity; L.forEach((x, q) => { if (Math.abs(x - s) < bd) { bd = Math.abs(x - s); k = q } }); return {...fr[k], s} }}
    }
    // 1. the outer kerb: four chains, the footway outside (their right: sgn -1)
    curves.forEach((c, k) => {
        const r = chainOf(c), name = `ko${k}-`
        const edgeAt = fr => { const p = at(fr, CH, 0); return {fe, chIn: Math.min(CH * FALL, H(p[0], p[2]))} }
        parts.push(...edgeAlong(b, name, r, r.st, {sgn: -1, off: 0, edgeAt}))
        chains.push({r, name})
    })
    // 2. the splitter islands: kerb loops in two halves (the island inside: their left), a paved top inside
    const loopParts = (pts, name, dyAt, opts = {}) => {
        // a closed loop split at its two ends into two open chains
        const n = pts.length, half = Math.floor(n / 2)
        // mitred frames at the loop's vertices (the bisector, scaled by 1 / cos of the half turn): the two halves' ends
        // and every corner meet face to face
        const fr = pts.map((P, i) => {
            const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n]
            const t0 = [P[0] - a[0], P[1] - a[1]], t1 = [c[0] - P[0], c[1] - P[1]], l0 = Math.hypot(...t0), l1 = Math.hypot(...t1)
            const bis = [t0[0] / l0 + t1[0] / l1, t0[1] / l0 + t1[1] / l1], lb = Math.hypot(...bis), cos = lb / 2
            return {p: P, t: [bis[0] / lb / cos, bis[1] / lb / cos]}
        })
        const mitred = idx => { const L = [0]; for (let k = 1; k < idx.length; k++) L.push(L[k - 1] + Math.hypot(pts[idx[k]][0] - pts[idx[k - 1]][0], pts[idx[k]][1] - pts[idx[k - 1]][1])); return {len: L.at(-1), st: L, at: s => { let k = 0, bd = Infinity; L.forEach((x, q) => { if (Math.abs(x - s) < bd) { bd = Math.abs(x - s); k = q } }); return {...fr[idx[k]], s} }} }
        const iA = Array.from({length: half + 1}, (_, k) => k), iB = [...Array.from({length: n - half}, (_, k) => half + k), 0]
        const out = []
        for (const [q, idx] of [['a', iA], ['b', iB]]) {
            const r = mitred(idx)
            const edgeAt = fr => { const f0 = at(fr, 0, 0), f1 = at(fr, -CH, 0), dy = dyAt(f0[0], f0[2]); return {dy, chIn: (opts.chAt ? opts.chAt(f1[0], f1[2]) : H(f1[0], f1[2])) - dy, kt: opts.kt ?? KERB.up, kerb: opts.kerb ?? 'hb', fe: 0.5} }
            out.push(...edgeAlong(b, `${name}${q}-`, r, r.st, {sgn: 1, off: 0, edgeAt, only: ['ch', 'kerb', 'bed', 'sub-e']}))
        }
        return out
    }
    const inset = (pts, d) => pts.map((P, i) => { // offset a counter-clockwise loop inward by d, mitred as the kerb's frames
        const a = pts[(i + pts.length - 1) % pts.length], c = pts[(i + 1) % pts.length]
        const t0 = [P[0] - a[0], P[1] - a[1]], t1 = [c[0] - P[0], c[1] - P[1]], l0 = Math.hypot(...t0), l1 = Math.hypot(...t1)
        const bis = [t0[0] / l0 + t1[0] / l1, t0[1] / l0 + t1[1] / l1], lb = Math.hypot(...bis), m = 2 / lb
        return [P[0] - bis[1] / lb * m * d, P[1] + bis[0] / lb * m * d]
    })
    splits.forEach((s, k) => {
        parts.push(...loopParts(s, `ks${k}`, () => 0))
        // the island's top: 100 mm of setts at the kerb's top over a fill, inside the kerb's back and haunch
        parts.push(importMesh(b, `split-top-${k}`, 'stone', prismMesh(inset(s, KERB.w), KERB.up - 0.100, KERB.up)))
        parts.push(importMesh(b, `split-fill-${k}`, 'rock-fines', prismMesh(inset(s, KERB.w + 0.1 + 0.002), -FORMATION, KERB.up - 0.100)))
    })
    // 3. the overrun's full-battered kerb (r 10) and the island's kerb (r 6): circles, the apron rising inward 1:40
    const ring = (r0, n) => Array.from({length: n}, (_, i) => { const a = 2 * Math.PI * i / n; return [r0 * Math.cos(a), r0 * Math.sin(a)] })
    const nR = [96, 48, 24][lod]
    const dyO = (x, z) => H(x, z) // the circulatory at the overrun kerb's face
    const apron = (x, z) => { const r = Math.hypot(x, z), a = Math.atan2(z, x); return dyO(RO * Math.cos(a), RO * Math.sin(a)) + 0.075 + (RO - KERB.w - r) * RB.apron }
    const ringO = ring(RO, nR), ringI = ring(RI, nR)
    const mr = 1 / Math.cos(Math.PI / nR), at_ = (R, d) => R + d * mr // a mitred offset of a ring's polygon: its vertices' radius
    parts.push(...loopParts(ringO, 'kov', dyO, {kt: 0.075, kerb: 'fb'}))
    parts.push(...loopParts(ringI, 'kis', (x, z) => apron(x, z), {chAt: (x, z) => apron(x, z)}))
    parts.push(importMesh(b, 'overrun', 'stone', annulus([at_(RI, CH), at_(RO, -KERB.w - 0.1 - 0.002), at_(RO, -KERB.w)], nR, (x, z) => apron(x, z) - 0.100, apron)))
    const yFill = Math.min(...ringO.map(([x, z]) => dyO(x, z))) - FORMATION
    parts.push(importMesh(b, 'overrun-fill', 'rock-fines', annulus([at_(RI, CH), at_(RO, -KERB.w - 0.1 - 0.002)], nR, () => yFill, (x, z) => apron(x, z) - 0.100)))
    const islandTop = Math.max(...ringI.map(([x, z]) => apron(x, z))) + KERB.up
    parts.push(importMesh(b, 'island', 'rock-fines', prismMesh(ring(at_(RI, -KERB.w), nR), islandTop - 0.100, (x, z) => apron(RI * Math.cos(Math.atan2(z, x)), RI * Math.sin(Math.atan2(z, x))) + KERB.up)))
    parts.push(importMesh(b, 'island-fill', 'rock-fines', prismMesh(ring(at_(RI, -KERB.w - 0.1 - 0.002), nR), islandTop - 0.42 - 0.2, islandTop - 0.100)))
    // 4. the carriageway: layered slabs over the box, cut to inside the outer channels, less the overrun's channel ring
    // and the splitters' channels
    const off = (c, s, u) => { const fr = c.r.at(s), p = at(fr, u, 0); return [p[0], p[2]] }
    const outer = []
    for (const c of chains) for (const s of c.r.st) outer.push(off(c, s, CH))
    const holes = [ring(at_(RO, CH), nR), ...splits.map(s => inset(s, -CH))]
    const step = [1.0, 2.0, 4.0][lod], xs = gridLines(-RB.arm - 0.01, RB.arm + 0.01, step, [0])
    let d0 = 0
    for (const [n, d] of lod >= 2 ? [['surface', FORMATION]] : LAYERS) {
        const a0 = d0, a1 = d0 + d
        importMesh(b, n, n === 'sub-base' ? 'rock-fines' : 'asphalt', slab(xs, xs, (x, z) => H(x, z) - a0, (x, z) => H(x, z) - a1))
        const cuts = [['INTERSECT', outer], ...holes.map(h => ['DIFFERENCE', h])]
        cuts.forEach(([op, P], i) => {
            const c = `__cut-${n}-${i}`
            b.run({op: 'import', data: Buffer.from(prismMesh(P, -1, 2).obj()).toString('base64'), format: 'obj', name: c, weld: 1e-5})
            b.run({op: 'boolean', object: n, with: c, operation: op})
        })
        parts.push(n)
        d0 = a1
    }
    // 5. the give-way lines (TSM 1003.1: one broken line 200 wide, 600 / 300; chosen) across each entry, concentric
    // with the ICD at the give-way radius; the entry is the arm's half on the driver's right as he comes in
    const marks = []
    ARMS.forEach((th, k) => {
        const sideE = -drive // the entry lies at d < 0 of the arm's frame for right-hand traffic (toward decreasing angle)
        const d0 = RB.splitW + CH + 0.1, d1 = RB.splitW + RB.entry - CH - 0.1
        const a0 = Math.atan2(sideE * d0, RB.gw) + th, a1 = Math.atan2(sideE * d1, RB.gw) + th
        const rr = Math.hypot(RB.gw, (d0 + d1) / 2)
        const route = arc([0, 0], rr, Math.min(a0, a1), Math.abs(a1 - a0))
        marks.push(dashes(b, `mark-gw${k}`, route, 0, 0.200, dashRuns(0, route.len, 0.9, 0.6), (u, fr) => { const p = at(fr, u, 0); return H(p[0], p[2]) }, {breaks: [], step: 0.3}))
    })
    const isMark = n => n.startsWith('mark')
    touchAll(b, 'pavement layers, kerbs, islands and their parts laid against each other', [...b._meshes.keys()], (a, c) => (isMark(a) || isMark(c)) && [a, c].includes('surface'))
    for (const m of marks) b.allowOverlap(m, 'surface', 'markings laid 1.5 mm into the surface')
    // checks (spec 2): ICD, island, overrun, circulatory width; the kerbs' upstands; the entry width; a car through every
    // entry to every exit; the arms' end sections
    const at45 = (v, rr) => near(Math.atan2(v[2], v[0]), Math.PI / 4, 0.02) && Math.abs(Math.hypot(v[0], v[2]) - rr) < 0.002
    if (lod < 2) measureAt(b, 'the rings (at 45°: the kerb faces\' feet)', [
        {label: 'ICD 32.000 (the outer kerb face on r 16)', object: 'ko0-kerb', where: v => Math.abs(Math.atan2(v[2], v[0]) - Math.PI / 4) < 0.05 && near(v[1], 0, 0.1 * MM), val: v => 2 * Math.hypot(v[0], v[2]), what: 'min', want: RB.icd, tol: 4 * MM},
        {label: 'overrun to r 10.000 (its kerb face)', object: 'kova-kerb', where: v => at45(v, RO), val: v => Math.hypot(v[0], v[2]), what: 'max', want: RO, tol: 2 * MM},
        {label: 'island Ø 12.000', object: 'kisa-kerb', where: v => at45(v, RI), val: v => 2 * Math.hypot(v[0], v[2]), what: 'max', want: RB.island, tol: 4 * MM}])
    b.verify('kerb upstands: the island 125, the overrun 75 (at 45°)', [{op: 'inspect', object: 'kisa-kerb', detail: true, limit: 1e7}, {op: 'inspect', object: 'kova-kerb', detail: true, limit: 1e7}], ([ri, ro]) => {
        const up = (V, R) => { const near45 = V.filter(v => Math.abs(Math.atan2(v[2], v[0]) - Math.PI / 4) < 0.03), foot = near45.filter(v => Math.abs(Math.hypot(v[0], v[2]) - R) < 0.001); return Math.max(...near45.map(v => v[1])) - Math.max(...foot.map(v => v[1])) }
        const a = up(vertsOf(ri), RI), c = up(vertsOf(ro), RO)
        return [{label: 'island kerb', got: (a / MM).toFixed(2), want: '125.00 ±0.5', ok: Math.abs(a - 0.125) <= 0.5 * MM}, {label: 'overrun kerb', got: (c / MM).toFixed(2), want: '75.00 ±0.5', ok: Math.abs(c - 0.075) <= 0.5 * MM}]
    })
    b.verify('entry width at the give-way line (5.0 m: CD 116 3.6, 1.0 to 1.2 x the circulatory 6.0)', [], () => {
        const P = fromArm(RB.gw, RB.splitW + RB.entry, 0), w = Math.min(...curves.map(c => polyDist(P, c))), sp = polyDist(fromArm(RB.gw, RB.splitW, 0), splits[0], true)
        const got = RB.entry + w - sp // the gap between the outer kerb's face and the splitter's at the give-way radius
        return {got: `${got.toFixed(4)} m (circulatory ${R0 - RO} m: ratio ${((R0 - RO) / got).toFixed(2)})`, want: '5.000 ±5 mm, ratio 1.0 to 1.2', ok: Math.abs(got - RB.entry) <= 5 * MM && (R0 - RO) / got >= 1.0 && (R0 - RO) / got <= 1.2}
    })
    // a car (4.90 x 1.84 x 1.45, references/proportions.md) from each entry round to each exit: boxes every 2 m along
    // its path, 5 mm over the highest road under each, clear of every kerb, island and footway
    const kerbish = n => !isMark(n) && !['surface', 'binder', 'base', 'sub-base'].includes(n) && !/-ch$/.test(n)
    if (lod === 0) ARMS.forEach((thIn, i) => ARMS.forEach((thOut, j) => {
        if (i === j) return
        const sE = -drive, lane = (RB.splitW + RB.entry / 2)
        const dIn = sE, dOut = -sE
        const aIn = thIn + Math.atan2(dIn * (R0 - 3), 10) * 0, rC = (R0 + RO + CH) / 2
        let turn = (thIn - thOut) * drive; while (turn <= 0) turn += 2 * Math.PI // anticlockwise from above: decreasing angle
        // the lane's centre: midway between the splitter's kerb and the outer kerb, every metre down the arm
        const hw = t => t < RB.split0 || t > RB.split1 ? 0 : t < RB.split0 + RB.splitW ? Math.sqrt(Math.max(0, RB.splitW ** 2 - (RB.split0 + RB.splitW - t) ** 2)) : t < RB.split1 - RB.splitTip ? RB.splitW + (RB.splitTip - RB.splitW) * (t - RB.split0 - RB.splitW) / (RB.split1 - RB.splitTip - RB.split0 - RB.splitW) : Math.sqrt(Math.max(0, RB.splitTip ** 2 - (t - RB.split1 + RB.splitTip) ** 2))
        const wAct = t => { let lo = 2, hi = 10; for (let q = 0; q < 50; q++) { const m = (lo + hi) / 2; if (fOut(fromArm(t, m, 0)) < 0) lo = m; else hi = m } return (lo + hi) / 2 }
        const laneAt = t => (hw(t) + wAct(t)) / 2
        const ts = [24, 23, 22, 21, 20, 19, 18, RB.gw]
        const path = ts.map(t => fromArm(t, dIn * laneAt(t), thIn))
        const pg = path.at(-1), po = fromArm(RB.gw, dOut * laneAt(RB.gw), thOut), ai = Math.atan2(pg[1], pg[0]), ao0 = Math.atan2(po[1], po[0])
        let sweep = (ai - ao0) * drive; while (sweep <= 0.3) sweep += 2 * Math.PI
        const c0 = ai - drive * 0.35, c1 = ai - drive * (sweep - 0.35)
        const nC = Math.max(2, Math.ceil(Math.abs(c1 - c0) * rC / 3))
        for (let q = 0; q <= nC; q++) { const a = c0 + (c1 - c0) * q / nC; path.push([rC * Math.cos(a), rC * Math.sin(a)]) }
        path.push(...[...ts].reverse().map(t => fromArm(t, dOut * laneAt(t), thOut)))
        const sp = spline(path.map(([x, z]) => [x, 0, z]), 8).map(p => [p[0], p[2]])
        let acc = 0
        for (let q = 1; q < sp.length; q++) {
            acc += Math.hypot(sp[q][0] - sp[q - 1][0], sp[q][1] - sp[q - 1][1])
            if (acc < 2 && q < sp.length - 1) continue
            acc = 0
            const c = sp[q], dir = Math.atan2(sp[q][1] - sp[q - 1][1], sp[q][0] - sp[q - 1][0])
            const corners = [[2.45, 0.92], [2.45, -0.92], [-2.45, 0.92], [-2.45, -0.92], [0, 0]].map(([u, v]) => [c[0] + u * Math.cos(dir) - v * Math.sin(dir), c[1] + u * Math.sin(dir) + v * Math.cos(dir)])
            const y0 = Math.max(...corners.map(([x, z]) => H(x, z))) + 0.005
            probe(b, `car ${i}->${j} at (${c[0].toFixed(1)}, ${c[1].toFixed(1)})`, [c[0] - 2.45, y0, c[1] - 0.92], [c[0] + 2.45, y0 + 1.45, c[1] + 0.92], {rotY: -dir, names: kerbish})
        }
    }))
    ARMS.forEach((th, k) => {
        const [ax, az] = E(th), axis = Math.abs(ax) > 0.5 ? 'x' : 'z', v = (Math.abs(ax) > 0.5 ? ax : az) * RB.arm
        endSection(b, `end section, arm ${k}`, axis, v, -Math.sign(v), [-0.6, -T.C - 0.01], [0.5, T.C + 0.01], roadSectionArea(T), parts.filter(n => !isMark(n)))
    })
    b.landmark('the outer kerb\'s top +0.125', 'ko0-kerb', 'max', 'y', KERB.up)
    finishProbes(b)
    b.budget([100000, 45000, 12000][lod]) // measured: four layered slabs over 48 x 48 m and 12 kerb chains
    return b
}

/** an annulus over the radii rs (ascending), its bottom y0(x, z) and top y1(x, z), n segments; quads split by the
 *  kit's rule, so two annuli sharing radii and a surface meet exactly */
function annulus(rs, n, y0, y1) {
    const m = new Mesh()
    const ids = rs.map(r => Array.from({length: n}, (_, i) => { const a = 2 * Math.PI * i / n, x = r * Math.cos(a), z = r * Math.sin(a); return [m.v([x, y0(x, z), z]), m.v([x, y1(x, z), z])] }))
    const I = ids[0], O = ids.at(-1)
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        for (let k = 0; k + 1 < rs.length; k++) { const A = ids[k], B = ids[k + 1]; quad(m, B[i][1], B[j][1], A[j][1], A[i][1]); quad(m, A[i][0], A[j][0], B[j][0], B[i][0]) }
        quad(m, O[i][0], O[j][0], O[j][1], O[i][1]); quad(m, I[i][1], I[j][1], I[j][0], I[i][0])
    }
    return m.orient()
}
export const _test = {splitter, outerCurves, area}
