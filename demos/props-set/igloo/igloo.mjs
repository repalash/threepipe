/**
 * igloo: a snow-block igloo (dwellings-set.spec.md 1.4). Not a hemisphere: a catenoid of revolution (Handy 1973),
 * y = H - a (cosh(r / a) - 1), here 2.50 m across and 1.50 m high (h/d 0.6, the overnight camp Handy measured).
 * Built as Boas (1888) describes: blocks about 1.0 x 0.6 x 0.18 m laid in one spiral, the first ring cut down so its top
 * is one thread of it; each block leans on the last; head joints radial, bed joints on a cone through the floor's
 * centre (so each block leans in on the one below, and the joints are flat between the shared points); the blocks'
 * outer edges cut down into a shallow V where the scraps are pressed in (15 x 10 mm); a key block closes the top.
 * A low arched door (0.60 x 0.70 m) closed by a snow block that slides out; a vent near the top.
 *
 * Every block is a computed mesh (dwellings/mesh.mjs gridSolid). Blocks share their joint points exactly: the bed
 * joints break only at the points of one lattice of angles round the dome (a block's own extra columns lie on the
 * lattice chords), so two blocks meet on the same flat facets and only touch.
 * Param `fault`: 'block-lifted' lifts one block 5 mm (its rests-on check must fail).
 */
import {MM} from '../lib.mjs'
import {rng, range, add, sub, mul, norm, len, gridSolid, tube, importMesh, bounds, sliceOutline, inspected, ringsMesh, touchAllOverlaps} from '../dwellings/mesh.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

const SNOW = 0.43 // t/m³ (Handy)
export const meta = {id: 'igloo', label: 'Igloo (snow blocks)', originPart: 'floor',
    variants: {winter: {params: {type: 'winter'}}, ...(process.env.DW_FAULT ? {fault: {params: {fault: process.env.DW_FAULT}}, 'fault-winter': {params: {type: 'winter', fault: process.env.DW_FAULT}}} : {})},
    poses: [{label: 'door block out', params: {door: 0.7}}]}

/** the dome's outer profile, by arc length from the base: r(s), y(s) and the inner profile (offset T) */
function profile(R, H, T) {
    let a = 0.5
    for (let k = 0; k < 80; k++) { const f = a * (Math.cosh(R / a) - 1) - H; a += f > 0 ? a * 0.02 * Math.min(1, Math.abs(f)) * 5 : -a * 0.02 * Math.min(1, Math.abs(f)) * 5 }
    // bisect for exactness
    let lo = 0.2, hi = 5
    for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (m * (Math.cosh(R / m) - 1) > H) lo = m; else hi = m }
    a = (lo + hi) / 2
    const yOf = r => H - a * (Math.cosh(r / a) - 1)
    const N = 2000, pts = []
    for (let i = 0; i <= N; i++) { const r = R * (1 - i / N); pts.push([r, yOf(r)]) }
    const S = [0]
    for (let i = 1; i <= N; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    const total = S[N]
    const at = s => { // [r, y] at arc length s (clamped)
        s = Math.max(0, Math.min(total, s))
        let lo2 = 0, hi2 = N
        while (hi2 - lo2 > 1) { const m = (lo2 + hi2) >> 1; if (S[m] <= s) lo2 = m; else hi2 = m }
        const t = (s - S[lo2]) / Math.max(1e-12, S[hi2] - S[lo2])
        return [pts[lo2][0] + (pts[hi2][0] - pts[lo2][0]) * t, pts[lo2][1] + (pts[hi2][1] - pts[lo2][1]) * t]
    }
    // the inner face: the outer moved T along its normal (in the profile plane), as a polyline
    const inner = pts.map((p, i) => {
        const q = pts[Math.min(N, i + 1)], o = pts[Math.max(0, i - 1)], tr = q[0] - o[0], ty = q[1] - o[1], l = Math.hypot(tr, ty)
        return [p[0] - T * ty / l, p[1] + T * tr / l] // outward normal (ty, -tr)/l: dr/ds < 0, so n points out and up
    })
    // where the line from an outer point [r, y] to the floor's centre (0, 0) meets the inner face
    const toInner = (r, y) => {
        // walk the inner polyline for the crossing with the ray (r, y) -> (0, 0): points p with p x (r, y) = 0
        let best = null
        for (let i = 0; i < N; i++) {
            const p = inner[i], q = inner[i + 1], c1 = p[0] * y - p[1] * r, c2 = q[0] * y - q[1] * r
            if (c1 === 0 || c1 * c2 < 0 || c2 === 0) {
                const t = c1 / (c1 - c2 || 1), x = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
                if (x[0] * r + x[1] * y > 0 && x[0] ** 2 + x[1] ** 2 < r * r + y * y) { best = x; break }
            }
        }
        if (!best) { const k = Math.max(0, 1 - T / Math.hypot(r, y)); best = [r * k, y * k] } // at the apex
        return best
    }
    // the inner face's radius at height y (its polyline from the base up; below its lowest point, that point's radius)
    const rInAt = y => { if (y <= inner[0][1]) return inner[0][0]; for (let i = 0; i < N; i++) { const p = inner[i], q = inner[i + 1]; if ((p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]) return p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]) } return 0 }
    return {a, yOf, at, total, toInner, rInAt}
}

export function build(b) {
    if (b.params.type === 'winter') return buildWinter(b)
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 7)
    const R = P.R ?? 1.25, H = P.H ?? 1.5, T = 0.18, HB = 0.6 // Boas: 6 to 8 in thick (0.18 chosen within), 2 ft high
    const prof = profile(R, H, T)
    if (lod === 2) return smoothShell(b, prof, R, H, T, P)
    const d = domeBlocks({R, H, T, HB, lod, r, prof, fault: P.fault})
    const {meshes, names, sKey} = d

    // the door: an arch 0.60 wide, 0.70 high (0.40 m sides and a round head) cut through the wall at the front (+z),
    // the cutter 2 mm past every face it shares (the kernel's sliver rule)
    const DW = 0.6, DH = 0.7, rA = DW / 2, yS = DH - rA
    const arch = (g) => archPts(DW, DH, g, 0, 12)
    const cutZ0 = 0.4, cutZ1 = R + 0.3
    for (const m of meshes) importMesh(b, m.name, 'snow', m.m, {smooth: 25})
    const doorCut = meshes.filter(m => hits(m.m, [-rA, 0, cutZ0], [rA, DH, cutZ1])).map(m => m.name)
    doorCut.forEach((n, k) => { b.prismZ(`__door-${k}`, null, arch(0), cutZ0, cutZ1); b.cut(n, [`__door-${k}`]) })
    const ventHit = cutVent(b, d, meshes)
    // the door block: a snow block filling the arch (3 mm clear all round), as deep as the wall there; slides out
    // 0.7 m along +z (the door param sets how far it stands out)
    const zIn = prof.toInner(R, 0)[0] - 0.0, zOut = R
    const plugPoly = arch(-0.003).map(([x, y]) => [x, Math.max(y, 0.0)])
    const zd = P.door ?? 0 // flush with the wall's inner face at the floor and its outer face at the door's foot
    b.prismZ('door-block', 'snow', plugPoly, zIn + 0.002 + zd, zOut + zd)
    b.slides('door-block', [0, 0, 1], [0.35, 0.7])
    // the floor inside: a snow floor 20 mm thick, clear of the wall
    const rf = prof.toInner(R, 0)[0] * Math.cos(Math.PI / (d.NL / d.LS)) - 0.008 // inside the lattice's chords, clear up to its 20 mm top
    b.cyl('floor', 'snow', [0, 0, 0], rf, 0.02, {segments: [48, 24][lod]})

    // ---- checks (spec 2) ----
    if (!(P.door > 0)) b.envelope([2 * R, H, 2 * R], 10 * MM) // (the door block out stands past it)
    domeChecks(b, d, {doorCut, ventHit, allPairs: true})
    // the door: open (a probe inside the arch clear of the blocks), and shut with the door block in (blocked)
    if (!(P.door > 0)) {
        probe(b, 'door opening 0.60 x 0.70 m through the wall (clear of the blocks)', [-rA + 0.01, 0.01, cutZ0 + 0.05], [rA - 0.01, yS, R + 0.05], {names})
        probe(b, 'door shut with the door block in', [-0.1, 0.1, R - 0.08], [0.1, 0.3, R - 0.02], {clear: false})
    }
    b.touches('door-block', 'block-*', 'set in the arch, 3 mm clear')
    b.touches('door-block', 'floor', 'stands in front of the floor, clear')
    for (const n of names) b.touches('floor', n, 'the floor inside the wall, 3 mm clear')
    finishProbes(b)
    b.budget([9000, 4200][lod]) // spec 3: 3k, 1.2k estimated; as built (spec 5)
    return b
}

const GROOVE = {w: 0.0075, d: 0.010} // the V of a joint: 15 mm wide, 10 mm deep (chosen)
const hits = (m, mn, mx) => { const bb = bounds(m); return [0, 1, 2].every(i => bb.max[i] > mn[i] && bb.min[i] < mx[i]) }
/** an arched door's outline [x, y]: w wide, h high from y0 (straight sides, a round head), grown by g; n points round the head */
const archPts = (w, h, g, y0 = 0, n = 12) => { const rA = w / 2, yS = y0 + h - rA, pts = [[-rA - g, y0 - 0.002], [rA + g, y0 - 0.002]]; for (let k = 0; k <= n; k++) { const a = Math.PI * k / n; pts.push([(rA + g) * Math.cos(a), yS + (rA + g) * Math.sin(a)]) } return pts }

/**
 * A dome's snow blocks (LOD 0 and 1): one rising spiral on the catenary `prof` (R, H), the dome's axis at (0, cz).
 * NL: the lattice of angles every bed joint breaks at; nFirst: blocks in the first ring (NL / nFirst an even step count);
 * keyLen: the top of the profile the key block closes. Names `${prefix}block-<k>` and `${prefix}key`.
 */
function domeBlocks({R, H, T, HB, lod, r, prof, fault, NL = 48, nFirst = 8, keyLen = 0.42, prefix = '', cz = 0, label = '', minPts = 12 * 28, fit = false}) {
    const sKey = prof.total - keyLen // the key block closes the top 0.42 m of the profile (chosen: Ø ~0.75 m)
    // the lattice of angles every bed joint breaks at (blocks span whole steps of it)
    // the same blocks at LOD 0 and 1 (they never pop): every block spans an even number of the 48 steps, so LOD 1 can
    // break the joints at every other step (24) and still meet every block end
    const dL = 2 * Math.PI / NL
    const theta0 = Math.PI / 2 + dL * 2 // the spiral starts beside the door (front, +z), rising anticlockwise seen from above
    const sBotOf = bk => U => bk.U0 < 2 * Math.PI - 1e-9 ? 0 : sTop(U - 2 * Math.PI) // the first ring on the ground; then on the turn below
    const sBot = U => U <= 2 * Math.PI + 1e-9 ? 0 : sTop(U - 2 * Math.PI)
    const sTopRaw = U => HB * Math.max(U / (2 * Math.PI), 0.1) // the first ring cut down to a thread of the spiral (10% at its start)
    const sTop = U => Math.min(sKey, sTopRaw(U))
    const Ufull = 2 * Math.PI * (sKey / HB + 1)
    // the blocks: whole lattice steps, about 1.0 m long at mid-height (seeded 0.95 to 1.15 m), the last ones as long as
    // the spiral still has height (> 50 mm) for
    const blocks = []
    let k0 = 0
    while (true) {
        const U0 = k0 * dL, sm = (sBot(U0) + sTop(U0)) / 2, rm = prof.at(sm)[0]
        const want = range(r, 0.95, 1.15)
        // the first ring: nFirst blocks of NL / nFirst steps (0.94 m at its mid-height), ending where the spiral comes round
        let k1 = k0 < NL ? k0 + NL / nFirst : k0 + 2 * Math.max(1, Math.round(want / (rm * 2 * dL)))
        // fit (LOD 1 has no blocks: any step count): the count whose length at the block's own mid-height is nearest the draw
        if (fit && k0 >= NL) { let best = Infinity; for (let n = 1; n < NL; n++) { const Um = (k0 + n / 2) * dL, L = n * dL * prof.at((sBot(Um) + sTop(Um)) / 2)[0]; if (Math.abs(L - want) < best) { best = Math.abs(L - want); k1 = k0 + n } } }
        const U1 = () => k1 * dL
        while (k1 > k0 + 2 && sTop(U1()) - sBot(U1()) < 0.05) k1 -= fit ? 1 : 2
        if (sTop(U1()) - sBot(U1()) < 0.05) break
        blocks.push({k0, k1, U0, U1: U1()})
        k0 = k1
        if (U1() >= Ufull - dL) break
    }
    const Uend = blocks.at(-1).U1
    // a point on the outer face at unrolled angle U and arc length s; the line to the floor centre gives the inner point
    const Z = v => cz === 0 ? v : cz + v // (the default dome: its numbers exactly as before)
    const outer = (U, s) => { const [rr, y] = prof.at(s), th = theta0 + U; return [rr * Math.cos(th), y, Z(rr * Math.sin(th))] }
    const innerOf = (U, s) => { const [rr, y] = prof.at(s), [ri, yi] = prof.toInner(rr, y), th = theta0 + U; return [ri * Math.cos(th), yi, Z(ri * Math.sin(th))] }
    const C = [0, 0, cz]
    const push = (p, dd) => add(p, mul(norm(sub(C, p)), dd)) // into the joint, towards the floor centre
    const rel = p => cz === 0 ? p : sub(p, C)
    const lift = n => fault === 'block-lifted' && n === 'block-9' ? [0, 0.005, 0] : [0, 0, 0]

    const nRows = [4, 2][lod], LS = [1, 2][lod], dC = LS * dL
    const names = []
    const meshes = []
    blocks.forEach((bk, idx) => {
        const name = `${prefix}block-${idx}`
        const rmid = prof.at((sBot(bk.U0) + sTop(bk.U0)) / 2)[0], dth = GROOVE.w / rmid
        // columns: the lattice points of the block, and the groove's inner edge just inside each end
        const cols = []
        // the block's ends, and the coarse lattice between (LOD 1 breaks the joints every other step: dC)
        for (let k = bk.k0; k <= bk.k1; k++) if (k === bk.k0 || k === bk.k1 || k % LS === 0) cols.push({U: k * dL, lat: k % LS === 0})
        cols.splice(1, 0, {U: bk.U0 + dth, lat: false}); cols.splice(cols.length - 1, 0, {U: bk.U1 - dth, lat: false})
        const O = [], I = []
        for (const [ci, c] of cols.entries()) {
            const s0 = sBotOf(bk)(c.U), s1 = sTop(c.U), h = s1 - s0, end = ci === 0 || ci === cols.length - 1
            const vs = [0, GROOVE.w / h, ...Array.from({length: nRows - 1}, (_, k) => (k + 1) / nRows), 1 - GROOVE.w / h, 1]
            const ocol = [], icol = []
            for (const [ri, v] of vs.entries()) {
                const rim = ri === 0 || ri === vs.length - 1
                let o, i
                if (rim && !c.lat) {
                    // on a bed joint off the lattice: on the chord between the lattice points either side
                    const ka = Math.floor(c.U / dC + 1e-9), kb = ka + 1, t = (c.U - ka * dC) / dC, sOf = U => ri === 0 ? sBotOf(bk)(U) : sTop(U)
                    o = add(mul(outer(ka * dC, sOf(ka * dC)), 1 - t), mul(outer(kb * dC, sOf(kb * dC)), t))
                    i = add(mul(innerOf(ka * dC, sOf(ka * dC)), 1 - t), mul(innerOf(kb * dC, sOf(kb * dC)), t))
                    // the inner point on the line from that point to the floor centre, as deep as the wall there
                    const ot = rel(outer(c.U, sOf(c.U))), it = rel(innerOf(c.U, sOf(c.U)))
                    i = mul(norm(rel(o)), len(rel(o)) - (len(ot) - len(it))); if (cz !== 0) i = add(i, C)
                } else {
                    o = outer(c.U, s0 + h * v); i = innerOf(c.U, s0 + h * v)
                }
                if (rim || end) o = push(o, GROOVE.d) // the joint's edges cut down into the V
                ocol.push(add(o, lift(name))); icol.push(add(i, lift(name)))
            }
            O.push(ocol); I.push(icol)
        }
        meshes.push({name, m: gridSolid(O, I), bk, idx})
        names.push(name)
    })
    // the key block: the cap over the last turn, its bottom edge on the tops below (lattice points), its top the apex
    {
        const cols = Array.from({length: NL / LS}, (_, k) => k * dC)
        const below = U => { // the top of the highest block under this angle
            let best = 0
            for (let q = 0; q < 12; q++) { const UU = U + 2 * Math.PI * q; if (UU <= Uend + 1e-9) best = Math.max(best, sTop(UU)) }
            return best
        }
        const rowsK = [4, 2][lod]
        const O = [], I = []
        for (const U of cols) {
            const s0 = below(U), vs = [0, GROOVE.w / (prof.total - s0), ...Array.from({length: rowsK}, (_, k) => (k + 1) / (rowsK + 1))]
            const oc = [], ic = []
            for (const [ri, v] of vs.entries()) {
                const s = s0 + (prof.total - s0) * v
                let o = outer(U, s), i = innerOf(U, s)
                if (ri === 0) o = push(o, GROOVE.d)
                oc.push(o); ic.push(i)
            }
            O.push(oc); I.push(ic)
        }
        // closed in angle, capped at the apex: build as rings (outer rows bottom to top, then inner rows top to bottom)
        const nr = O[0].length, ringsO = Array.from({length: nr}, (_, j) => O.map(c => c[j])), ringsI = Array.from({length: nr}, (_, j) => I.map(c => c[j]))
        const apexO = [0, H, cz], apexI = (() => { const [ri, yi] = prof.toInner(1e-6, H); return [0, yi, cz] })()
        const V = [], F = []
        const all = [...ringsO, ...ringsI.slice().reverse()]
        for (const ring of all) V.push(...ring)
        const NK = cols.length, at = (i, j) => i * NK + ((j % NK) + NK) % NK
        for (let i = 0; i + 1 < all.length; i++) for (let j = 0; j < NK; j++) {
            if (i === nr - 1) continue // the outer top ring and the inner top ring are not joined (the apex fans close them)
            F.push([at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)])
        }
        // the bottom rim: outer bottom ring (0) to inner bottom ring (last)
        const last = all.length - 1
        for (let j = 0; j < NK; j++) F.push([at(last, j), at(last, j + 1), at(0, j + 1), at(0, j)])
        V.push(apexO); const ao = V.length - 1; V.push(apexI); const ai = V.length - 1
        for (let j = 0; j < NK; j++) { F.push([at(nr - 1, j), at(nr - 1, j + 1), ao]); F.push([at(nr, j + 1), at(nr, j), ai]) }
        meshes.push({name: `${prefix}key`, m: {V, F}})
        names.push(`${prefix}key`)
    }
    return {R, H, T, HB, prof, blocks, meshes, names, sKey, sBot, sTop, sTopRaw, Uend, theta0, dL, LS, dC, NL, cz, prefix, label, minPts, outer, innerOf}
}

/** the vent: a round hole Ø 80 mm through the wall near the top, at the back (-z); returns the blocks it cuts */
function cutVent(b, d, meshes) {
    const sV = d.sKey - 0.12, [rv, yv] = d.prof.at(sV), thv = -Math.PI / 2
    const ventAt = [rv * Math.cos(thv), yv, d.cz + rv * Math.sin(thv)], nv = norm(sub(ventAt, [0, 0, d.cz]))
    const vent = tube([add(ventAt, mul(nv, 0.05)), add(ventAt, mul(nv, -0.45))], 0.04, 16)
    const ventHit = meshes.filter(m => hits(m.m, bounds(vent).min, bounds(vent).max)).map(m => m.name)
    ventHit.forEach((n, k) => { importMesh(b, `__vent-${k}`, null, JSON.parse(JSON.stringify(vent)), {}); b.cut(n, [`__vent-${k}`]) })
    return ventHit
}

/** the dome's checks (spec 2): base, h/d, catenary, every block on the one below and the one before, sizes, pitch, mass */
function domeChecks(b, d, {doorCut, ventHit, allPairs, inDoor}) {
    const {R, H, HB, prof, blocks, meshes, names, sKey, sBot, sTop, sTopRaw, theta0, dL, LS, cz, prefix, label} = d
    const L0 = label ? `${label}: ` : ''
    const loc = v => [v[0], v[1], v[2] - cz]
    b.landmark(`${L0}base on the ground`, `${prefix}block-0`, 'min', 'y', 0, 0.1 * MM)
    b.verify(`${L0}h/d (height / base diameter)`, [{op: 'measure', mode: 'bounds', object: names}], res => {
        const bs = res[0]?.data ?? [], mn = [0, 1, 2].map(i => Math.min(...bs.map(x => x.min[i]))), mx = [0, 1, 2].map(i => Math.max(...bs.map(x => x.max[i])))
        const dd = mx[0] - mn[0], h = mx[1] - mn[1]
        return [{label: 'base diameter', got: (dd / MM).toFixed(1), want: `${(2 * R / MM).toFixed(0)} ±10`, ok: Math.abs(dd - 2 * R) <= 10 * MM},
            {label: 'height', got: (h / MM).toFixed(1), want: `${(H / MM).toFixed(0)} ±10`, ok: Math.abs(h - H) <= 10 * MM},
            {label: 'h/d', got: (h / dd).toFixed(3), want: `${(H / 2 / R).toFixed(2)}`, ok: Math.abs(h / dd - H / 2 / R) < 0.01}]
    })
    // the catenary: the outline (the widest cut of the blocks' faces in each 30° sector, every 50 mm up) within 15 mm
    b.verify(`${L0}catenary outline: y = ${H} - ${prof.a.toFixed(3)} (cosh(r / ${prof.a.toFixed(3)}) - 1)`, names.map(n => ({op: 'inspect', object: n, detail: true, limit: 1000000})), res => {
        const items = inspected(res).map(({V, F}) => ({V: V.map(loc), F})), rCat = y => prof.a * Math.acosh(1 + (H - y) / prof.a)
        let worst = 0, nb = 0
        for (let y = 0.025; y < H - 0.05; y += 0.05) for (const rr of sliceOutline(items, y, 12)) { if (Number.isNaN(rr)) continue; worst = Math.max(worst, Math.abs(rr - rCat(y))); nb++ }
        return {got: `worst ${(worst / MM).toFixed(1)} mm over ${nb} outline points`, want: '<= 15 mm', ok: worst <= 15 * MM && nb >= d.minPts}
    })
    // each block on the one below and against the one before
    meshes.filter(m => m.bk).forEach(({name, bk, idx}) => {
        const Um = (bk.U0 + bk.U1) / 2
        if (idx > 0) {
            const prev = `${prefix}block-${idx - 1}`, tang = [-Math.sin(theta0 + bk.U0), 0, Math.cos(theta0 + bk.U0)]
            // (a head joint that a doorway cuts away: the blocks over the door arch across it; reported, not checked)
            const yJ = [d.prof.at(sBot(bk.U0))[1], d.prof.at(sTop(bk.U0))[1]]
            if (inDoor && inDoor(theta0 + bk.U0, yJ)) b.verify(`${name} leans on ${prev}: its head joint (y ${yJ.map(v => v.toFixed(2)).join(' to ')} m) is in a doorway (cut away)`, [], () => ({got: 'n/a', want: '(reported)', ok: true}))
            else restsOn(b, name, prev, mul(tang, -1))
            b.touches(name, prev, 'leans on the block before (the head joint)')
        }
        if (Um > 2 * Math.PI) {
            const under = meshes.find(q => q.bk && q.bk.U0 <= Um - 2 * Math.PI && q.bk.U1 >= Um - 2 * Math.PI)
            if (under) { restsOn(b, name, under.name); b.touches(name, under.name, 'on the bed joint of the turn below') }
        }
    })
    if (allPairs) for (const n of names) for (const q of names) if (n < q) b.touches(n, q, 'snow blocks meet on their joints only')
    restsOn(b, `${prefix}key`, meshes.filter(m => m.bk).at(-1).name)
    // block sizes: the full blocks (above the first ring's cut, under the key) measured on their own vertices
    const bnames = names.filter(n => n !== `${prefix}key`)
    b.verify(`${L0}blocks: length 0.9 to 1.2 m at mid-height, 0.6 m high, 0.15 to 0.20 thick`, bnames.map(n => ({op: 'inspect', object: n, detail: true, limit: 100000})), res => res.map((x, k) => {
        const V = (x.data?.vertices ?? []).map(v => loc(Array.isArray(v) ? v : v.co ?? v.position)), bk = blocks[k]
        const ang = V.map(v => Math.atan2(v[2], v[0])), cAng = theta0 + (bk.U0 + bk.U1) / 2
        const rel = ang.map(a => { let dd = a - cAng; while (dd > Math.PI) dd -= 2 * Math.PI; while (dd < -Math.PI) dd += 2 * Math.PI; return dd })
        const span = Math.max(...rel) - Math.min(...rel), sm = (sBot((bk.U0 + bk.U1) / 2) + sTop((bk.U0 + bk.U1) / 2)) / 2
        const L = span * prof.at(sm)[0], h = sTop((bk.U0 + bk.U1) / 2) - sBot((bk.U0 + bk.U1) / 2)
        // thickness: the deepest vertex under the outer face (nearest distance to the catenary, in the profile plane)
        const depth = v => { const rr = Math.hypot(v[0], v[2]); let dm = Infinity; for (let q = 0; q <= 300; q++) { const rc = R * q / 300; dm = Math.min(dm, Math.hypot(rr - rc, v[1] - prof.yOf(rc))) } return dm }
        // at a column of the block where its points are exact (an inner lattice point, else its end, less the groove)
        const kc = [...Array(bk.k1 - bk.k0 + 1).keys()].map(q => q + bk.k0).filter(q => q % LS === 0 && q > bk.k0 && q < bk.k1)
        const onCol = ac => v => Math.abs(Math.atan2(Math.sin(Math.atan2(v[2], v[0]) - ac), Math.cos(Math.atan2(v[2], v[0]) - ac))) < 1e-3
        let thick = NaN
        for (const q of [...kc, bk.k0, bk.k1]) { // the deepest such column (the door may have cut some away)
            const colV = V.filter(onCol(theta0 + q * dL))
            if (colV.length >= 4) { const t = Math.max(...colV.map(depth)) - Math.min(...colV.map(depth)) + (kc.includes(q) ? 0 : GROOVE.d); if (!(thick >= t)) thick = t }
        }
        const full = bk.U0 >= 2 * Math.PI * 1.1 - 1e-9 && sTopRaw(bk.U1) <= sKey, door = doorCut.includes(bnames[k]) || ventHit.includes(bnames[k]), last = k >= blocks.length - 2
        const okL = door || last || (L >= 0.9 - 5 * MM && L <= 1.2 + 5 * MM), okH = !full || Math.abs(h - HB) < 2 * MM
        const why = door ? ' (cut by the door or the vent: its length not measured)' : last ? ' (one of the last two: triangular)' : full ? '' : ' (cut down: the first ring, or under the key)'
        return {label: `${bnames[k]}${why}`, got: `${(L / MM).toFixed(0)} long, ${(h / MM).toFixed(0)} high, ${(thick / MM).toFixed(0)} thick`, want: `${door || last ? '' : '900-1200 long, '}${full ? '600 high, ' : ''}150-200 thick`, ok: okL && okH && thick >= 0.15 && thick <= 0.2}
    }))
    b.verify(`${L0}the bed joints rise one block height (0.6 m) per turn`, [], () => {
        const dd = sTop(4 * Math.PI) - sTop(2 * Math.PI), d2 = sBot(5 * Math.PI) - sBot(3 * Math.PI)
        return {got: `${(dd / MM).toFixed(1)}, ${(d2 / MM).toFixed(1)} mm a turn`, want: '600 ±10', ok: Math.abs(dd - HB) <= 10 * MM && Math.abs(d2 - HB) <= 10 * MM}
    })
    b.verify(`${L0}snow: shell volume x 0.43 t/m³ (reported)`, [{op: 'measure', mode: 'topology', object: names}], res => {
        const v = (res[0]?.data ?? []).reduce((s, x) => s + (x.volume ?? 0), 0)
        return {got: `${v.toFixed(3)} m³, ${(v * SNOW).toFixed(2)} t of snow`, want: '(reported)', ok: v > 0}
    })
}

/**
 * Variant `winter`: winter quarters as Boas (1888) describes them for the Davis Strait tribes (figs. 491 to 493). The
 * main dome 4.0 m across and 3.05 m high (10 ft; "from ten to twelve feet high and twelve to fifteen feet in diameter");
 * in front, a passage vault (igdluling, an elliptical vault) and an outer dome (uadling, "about six feet in height, with
 * a door two and a half feet in height"); "a door about three feet high leads into the main room, the floor of which is
 * about nine inches above that of the former"; inside, a bank of snow 2½ ft high over the rear half and both sides of
 * the door, "a passage trench five feet wide and six feet long remaining"; a window directly over the entrance, a slab
 * of fresh-water ice in it; the vent near the top. Plan sizes of the passage and the outer dome measured on fig. 491
 * scaled by the main dome (chosen): passage 1.85 m wide outside, the outer dome Ø 2.25 m, its axis 5.85 m in front.
 * The side store vaults are left out (spec 1.4). LOD 0: every vault of blocks; LOD 1 and 2: smooth shells (the joints,
 * 15 mm, are 0.6 px at the LOD 1 distance), the bench dropped at LOD 2 (interior).
 */
function buildWinter(b) {
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 11), r2 = rng((P.seed ?? 11) + 100)
    const T = 0.18, HB = 0.6
    const M = {R: 2.0, H: 3.05}, U = {R: 1.125, H: 1.83, cz: 5.85} // the main dome, the outer dome (uadling)
    const PS = {a: 0.925, b: 1.60} // the passage's outer section: a semi-ellipse 1.85 wide (fig. 491), its crown 1.60 (chosen: under the outer dome's 1.83, fig. 492 c)
    const FL = 0.23, BENCH = 0.76, TR = {w: 1.52, l: 1.83} // main floor 9 in up; bank 2½ ft; trench 5 x 6 ft (Boas)
    const MD = {w: 0.70, h: 0.91}, UD = {w: 0.60, h: 0.76}, PD = {w: 0.60, h: 1.20} // doors: into the main room 3 ft (width chosen); the outer door 2½ ft; passage to outer dome (chosen)
    const WIN = {w: 0.45, h: 0.50, y0: 1.95, t: 0.08} // the window over the entrance, above the passage's crown (size chosen); the ice slab 80 mm (chosen)
    const profM = profile(M.R, M.H, T), profU = profile(U.R, U.H, T)
    const rOut = (pf, H) => y => pf.a * Math.acosh(1 + Math.max(0, H - y) / pf.a)
    const rOutM = rOut(profM, M.H), rOutU = rOut(profU, U.H)
    const parts = [] // computed meshes: {name, slot, m}
    const main = [], porch = [] // the names of the main dome's and the outer dome's parts

    // ---- the domes ----
    let dM = null, dU = null
    const nU0 = [0, 48, 24][lod], nS0 = [0, 16, 8][lod]
    if (lod === 0) {
        dM = domeBlocks({R: M.R, H: M.H, T, HB, lod, r, prof: profM, fault: P.fault, NL: 72, nFirst: 12, label: 'main dome', minPts: 12 * 58, fit: true})
        dU = domeBlocks({R: U.R, H: U.H, T, HB, lod, r: r2, prof: profU, NL: 56, nFirst: 7, keyLen: 0.30, prefix: 'porch-', cz: U.cz, label: 'outer dome', minPts: 12 * 34, fit: true})
        for (const m of dM.meshes) { parts.push({name: m.name, slot: 'snow', m: m.m}); main.push(m.name) }
        for (const m of dU.meshes) { parts.push({name: m.name, slot: 'snow', m: m.m}); porch.push(m.name) }
    } else {
        parts.push({name: 'shell', slot: 'snow', m: latheShell(profM, M.H, nS0, nU0, 0)}); main.push('shell')
        parts.push({name: 'porch-shell', slot: 'snow', m: latheShell(profU, U.H, Math.round(nS0 * 0.75), Math.round(nU0 * 0.75), U.cz)}); porch.push('porch-shell')
    }
    // the faceted inner radius: the wall's inner face at height y, inside its chords (LOD 0: the 72-step lattice)
    const chordM = Math.cos(Math.PI / (lod === 0 ? 72 : nU0))
    const rInM = y => profM.rInAt(y) * chordM

    // ---- the passage vault: a barrel of blocks in courses up its elliptical section, running between the domes ----
    // a point on the section at phi (0: the right foot, pi: the left foot): outer on the ellipse, inner T in along its normal
    const secO = ph => [PS.a * Math.cos(ph), PS.b * Math.sin(ph)]
    const secN = ph => { const n = [PS.b * Math.cos(ph), PS.a * Math.sin(ph)], l = Math.hypot(...n); return [n[0] / l, n[1] / l] }
    const secI = ph => { const o = secO(ph), n = secN(ph); return [o[0] - T * n[0], o[1] - T * n[1]] }
    // arc length along the outer section, for equal courses
    const NA = 2000, arcS = [0]
    for (let i = 1; i <= NA; i++) arcS.push(arcS[i - 1] + Math.hypot(...secO(Math.PI * i / NA).map((v, k) => v - secO(Math.PI * (i - 1) / NA)[k])))
    const phAt = s => { let i = 0; while (i < NA && arcS[i + 1] < s) i++; return Math.PI * (i + (s - arcS[i]) / Math.max(1e-12, arcS[i + 1] - arcS[i])) / NA }
    // the passage's ends: run 50 mm into the domes' walls, then cut by each dome's solid (its true outer face grown 1 mm:
    // the domes' own faces lie inside it, on their chords and grooves, so the passage only ever meets them with a gap)
    const zMainAt = (x, y) => Math.sqrt(Math.max(0, rOutM(y) ** 2 - x * x)), zPorchAt = (x, y) => U.cz - Math.sqrt(Math.max(0, rOutU(y) ** 2 - x * x))
    const psg = []
    {
        const NCo = 7, phJ = Array.from({length: NCo + 1}, (_, c) => phAt(arcS[NA] * c / NCo))
        const rowsPer = [4, 2, 1][lod], nCo = lod === 0 ? NCo : 1
        // the z-joints: blocks 1.0 m long (Boas: 3 to 4 ft), broken half a block course to course
        const joints = c => (c % 2 ? [2.1, 3.1, 4.1] : [2.6, 3.6, 4.6])
        const courses = lod === 0 ? Array.from({length: NCo}, (_, c) => c) : [0]
        for (const c of courses) {
            const ph0 = lod === 0 ? phJ[c] : 0, ph1 = lod === 0 ? phJ[c + 1] : Math.PI
            const nr = lod === 0 ? rowsPer : [0, 16, 8][lod]
            const gPh = (ph) => GROOVE.w / Math.hypot(...[PS.a * Math.sin(ph), PS.b * Math.cos(ph)]) // the groove's width in phi
            const phs = lod === 0 ? [ph0, ...(c > 0 ? [ph0 + gPh(ph0)] : []), ...Array.from({length: nr - 1}, (_, k) => ph0 + (ph1 - ph0) * (k + 1) / nr), ...(c < NCo - 1 ? [ph1 - gPh(ph1)] : []), ph1]
                : Array.from({length: nr + 1}, (_, k) => Math.PI * k / nr)
            const zs = lod === 0 ? [null, ...joints(c), null] : [null, null] // null: the dome's face
            for (let j = 0; j + 1 < zs.length; j++) {
                const name = lod === 0 ? `passage-${c}-${j}` : 'passage'
                const endA = zs[j] === null, endB = zs[j + 1] === null
                // columns as fractions between the two ends (each end a plane z = const, or the dome's face at each point)
                const nMid = lod === 0 ? 3 : 1
                const fr = [0, ...(!endA && lod === 0 ? ['gA'] : []), ...Array.from({length: nMid}, (_, k) => (k + 1) / (nMid + 1)), ...(!endB && lod === 0 ? ['gB'] : []), 1]
                const zAt = (f, x, y) => {
                    const za = endA ? zMainAt(x, y) - 0.05 : zs[j], zb = endB ? zPorchAt(x, y) + 0.05 : zs[j + 1]
                    if (f === 'gA') return za + GROOVE.w
                    if (f === 'gB') return zb - GROOVE.w
                    return za + (zb - za) * f
                }
                const O = [], I = []
                for (const [ri, ph] of phs.entries()) {
                    const o2 = secO(ph), i2 = secI(ph), n2 = secN(ph)
                    const rimRow = lod === 0 && ((ri === 0 && c > 0) || (ri === phs.length - 1 && c < NCo - 1))
                    const oc = [], ic = []
                    for (const [fi, f] of fr.entries()) {
                        const endCol = (fi === 0 && !endA) || (fi === fr.length - 1 && !endB)
                        const d0 = rimRow || endCol ? GROOVE.d : 0 // the joint's edge cut down into the V
                        const ox = o2[0] - n2[0] * d0, oy = o2[1] - n2[1] * d0
                        oc.push([ox, oy, zAt(f, o2[0], o2[1])]); ic.push([i2[0], i2[1], zAt(f, i2[0], i2[1])])
                    }
                    O.push(oc); I.push(ic)
                }
                parts.push({name, slot: 'snow', m: gridSolid(O, I)})
                psg.push({name, c, j, z0: zs[j], z1: zs[j + 1], endA, endB})
            }
        }
        b._psgCourses = {phJ, NCo}
    }

    // ---- the main floor (9 in above the passage's), the bank of snow, the ice window ----
    const nf = [72, 48, 24][lod], lathe = (ys, rf, name) => ringsMesh(ys.map(y => Array.from({length: nf}, (_, k) => { const a = 2 * Math.PI * (k + 0.5) / nf; return [rf(y) * Math.cos(a), y, rf(y) * Math.sin(a)] })))
    parts.push({name: 'floor', slot: 'snow', m: lathe([0, FL], y => rInM(y) - 0.010, 'floor')})
    const zB = profM.rInAt(FL) - TR.l // the bank's straight front face: the trench runs 6 ft back from the wall at the door
    if (lod < 2) parts.push({name: 'bench', slot: 'snow', m: lathe(Array.from({length: 6}, (_, k) => FL + BENCH * k / 5), y => rInM(y) - 0.010, 'bench')})
    // the ice slab in the window: mid-wall, 80 mm through along z, 3 mm inside the opening's outline (and its tilt)
    const winOut = archPts(WIN.w, WIN.h, 0, WIN.y0, 12), ice = archPts(WIN.w, WIN.h - 0.005, -0.003, WIN.y0 + 0.005, 12) // (its foot 3 mm over the opening's sill)
    {
        const zMid = (x, y) => (Math.sqrt(rOutM(y) ** 2 - x * x) + Math.sqrt(profM.rInAt(y) ** 2 - x * x)) / 2
        const ring = s => ice.map(([x, y]) => [x, y, zMid(x, y) + s * WIN.t / 2])
        parts.push({name: 'window', slot: 'ice', m: ringsMesh([ring(-1), ring(1)], {start: 'fan', end: 'fan'})})
    }

    for (const p of parts) importMesh(b, p.name, p.slot, p.m, {smooth: 25})
    // ---- the cuts: the door into the main room, the window, the vent; the doorway into the outer dome, its outer door ----
    const cutThrough = (pre, names, poly, z0, z1) => names.filter(n => hits(parts.find(p => p.name === n).m, [Math.min(...poly.map(q => q[0])), Math.min(...poly.map(q => q[1])), z0], [Math.max(...poly.map(q => q[0])), Math.max(...poly.map(q => q[1])), z1]))
        .map((n, k) => { b.prismZ(`__${pre}-${k}`, null, poly, z0, z1); b.cut(n, [`__${pre}-${k}`]); return n })
    const [cr, cn] = [[128, 80], [64, 40], [32, 20]][lod] // (the cut faces take the cutter's facets: fewer at the far levels)
    importMesh(b, '__cut-main', null, domeCutter(profM, 0, cr, cn), {})
    importMesh(b, '__cut-porch', null, domeCutter(profU, U.cz, cr, cn), {})
    psg.forEach((q, k) => { for (const [e, c] of [[q.endA, 'main'], [q.endB, 'porch']]) if (e) { b.run({op: 'duplicate', object: `__cut-${c}`, name: `__cut-${c}-${k}`}); b.cut(q.name, [`__cut-${c}-${k}`]) } })
    b.run({op: 'delete', object: ['__cut-main', '__cut-porch']})
    const doorCut = cutThrough('door', main, archPts(MD.w, MD.h, 0, FL, 12), 0.8, M.R + 0.3)
    const winCut = cutThrough('win', main, winOut, 0.3, M.R + 0.3)
    const ventHit = lod === 0 ? cutVent(b, dM, dM.meshes) : (() => { // (the shell: the same hole)
        const sV = profM.total - 0.42 - 0.12, [rv, yv] = profM.at(sV), at = [0, yv, -rv], nv = norm(at)
        importMesh(b, '__vent', null, tube([add(at, mul(nv, 0.05)), add(at, mul(nv, -0.45))], 0.04, 16), {}); b.cut('shell', ['__vent']); return ['shell'] })()
    const pdCut = cutThrough('pdoor', porch, archPts(PD.w, PD.h, 0, 0, 12), U.cz - U.R - 0.3, U.cz - 0.2)
    const udCut = cutThrough('udoor', porch, archPts(UD.w, UD.h, 0, 0, 12), U.cz + 0.2, U.cz + U.R + 0.3)
    if (lod < 2) { b.box('__trench', null, [-TR.w / 2, FL - 0.002, zB], [TR.w / 2, FL + BENCH + 0.002, M.R]); b.cut('bench', ['__trench']) }
    // the door block in the outer door: slides out 0.7 m along +z
    const zd = P.door ?? 0, zInU = U.cz + profU.rInAt(0.0) * Math.cos(Math.PI / (lod === 0 ? 56 : Math.round(nU0 * 0.75)))
    b.prismZ('door-block', 'snow', archPts(UD.w, UD.h, -0.003, 0, 12).map(([x, y]) => [x, Math.max(y, 0)]), zInU - 0.02 + zd, U.cz + U.R + zd)
    b.slides('door-block', [0, 0, 1], [0.35, 0.7])

    // ---- checks (spec 2) ----
    const LEN = U.cz + U.R + M.R
    if (!(P.door > 0)) b.envelope([2 * M.R, M.H, LEN], 10 * MM)
    // a head joint inside a doorway's outline (angle a, width w, from y0 to y1), 20 mm in from its sides: all of it but
    // at most 60 mm over the head (there the bed joint's cone falls to the inner face and the V groove takes the rest)
    const inDoors = (pf, doors) => (ang, [j0, j1]) => doors.some(([a, w, y0, y1]) => { const dA = Math.atan2(Math.sin(ang - a), Math.cos(ang - a)), rr = pf.rInAt((j0 + j1) / 2); return Math.abs(rr * Math.sin(dA)) < w / 2 - 0.02 && Math.cos(dA) > 0 && j0 >= y0 - 0.001 && j1 <= y1 + 0.06 })
    if (lod === 0) { domeChecks(b, dM, {doorCut: [...doorCut, ...winCut], ventHit, allPairs: false, inDoor: inDoors(profM, [[Math.PI / 2, MD.w, FL, FL + MD.h], [Math.PI / 2, WIN.w, WIN.y0, WIN.y0 + WIN.h]])}); // (the outer dome's head joints that its two doorways cut away: at -z the passage's, 1.2 m; at +z the outer door, 0.76 m)
        domeChecks(b, dU, {doorCut: [...pdCut, ...udCut], ventHit: [], allPairs: false, inDoor: inDoors(profU, [[-Math.PI / 2, PD.w, 0, PD.h], [Math.PI / 2, UD.w, 0, UD.h]])}) }
    else {
        b.landmark('main dome: 3.05 m high', 'shell', 'max', 'y', M.H, 10 * MM)
        b.landmark('outer dome: 1.83 m high', 'porch-shell', 'max', 'y', U.H, 10 * MM)
    }
    // the passage: each block on the ground or on the course below
    if (lod === 0) {
        const {phJ, NCo} = b._psgCourses
        for (const p of psg) {
            if (p.c === 0 || p.c === NCo - 1) { b.landmark(`${p.name} on the ground`, p.name, 'min', 'y', 0, 0.1 * MM); continue }
            const downs = p.c < (NCo - 1) / 2 ? [[p.c - 1, phJ[p.c]]] : p.c > (NCo - 1) / 2 ? [[p.c + 1, phJ[p.c + 1]]] : [[p.c - 1, phJ[p.c]], [p.c + 1, phJ[p.c + 1]]]
            for (const [cc, ph] of downs) {
                const t = [-PS.a * Math.sin(ph), PS.b * Math.cos(ph)], l = Math.hypot(...t), dir = cc < p.c ? [-t[0] / l, -t[1] / l, 0] : [t[0] / l, t[1] / l, 0]
                for (const q of psg.filter(q => q.c === cc && (q.z1 ?? 99) > (p.z0 ?? -99) + 0.05 && (q.z0 ?? -99) < (p.z1 ?? 99) - 0.05)) restsOn(b, p.name, q.name, dir)
            }
        }
    } else b.landmark('passage on the ground', 'passage', 'min', 'y', 0, 0.1 * MM)
    b.landmark('main floor 0.23 m above the passage\'s (the ground)', 'floor', 'max', 'y', FL, 5 * MM)
    if (lod < 2) b.landmark('bank of snow 0.76 m above the main floor', 'bench', 'max', 'y', FL + BENCH, 5 * MM)
    if (!(P.door > 0)) {
        // the door into the main room: 0.91 m high over its floor (clear 5 mm under, blocked 5 mm over), through the wall
        probe(b, 'door into the main room: clear 0.91 m over its floor (5 mm under)', [-0.03, FL + 0.003, 1.2], [0.03, FL + MD.h - 0.005, 2.1])
        probe(b, 'door into the main room: 5 mm over 0.91 m meets the head', [-0.03, FL + 0.003, 1.2], [0.03, FL + MD.h + 0.005, 2.1], {clear: false})
        probe(b, 'door into the main room: 0.70 m wide (clear 5 mm inside)', [-MD.w / 2 + 0.005, FL + 0.01, 1.2], [MD.w / 2 - 0.005, FL + 0.3, 2.1])
        // the trench: clear 1.52 x 1.83 m (less 5 mm), the bank 5 mm beyond each side and its end
        if (lod < 2) {
            probe(b, 'trench 1.52 x 1.83 m clear (less 5 mm)', [-TR.w / 2 + 0.005, FL + 0.01, zB + 0.005], [TR.w / 2 - 0.005, FL + BENCH - 0.01, Math.sqrt((profM.rInAt(FL + BENCH) * chordM) ** 2 - (TR.w / 2) ** 2) - 0.02])
            probe(b, 'trench: 5 mm wider meets the bank', [TR.w / 2 - 0.005, FL + 0.01, zB + 0.2], [TR.w / 2 + 0.005, FL + 0.3, zB + 0.5], {clear: false, names: ['bench']})
            probe(b, 'trench: 5 mm longer meets the bank', [-0.2, FL + 0.01, zB - 0.005], [0.2, FL + 0.3, zB + 0.005], {clear: false, names: ['bench']})
        }
        probe(b, 'passage open from the main door to the outer dome (0.8 x 1.1 m)', [-0.40, 0.01, 2.05], [0.40, 1.1, 4.6])
        probe(b, 'doorway into the outer dome open (0.54 x 0.9 m)', [-0.27, 0.01, 4.5], [0.27, 0.9, U.cz - 0.4])
        probe(b, 'outer door: clear 0.76 m (5 mm under)', [-0.03, 0.003, U.cz + 0.3], [0.03, UD.h - 0.005, U.cz + U.R + 0.05], {names: porch})
        probe(b, 'outer door: 5 mm over 0.76 m meets the head', [-0.03, 0.003, U.cz + 0.3], [0.03, UD.h + 0.005, U.cz + U.R + 0.05], {clear: false, names: porch})
        probe(b, 'outer door shut with the door block in', [-0.1, 0.1, U.cz + U.R - 0.08], [0.1, 0.3, U.cz + U.R - 0.02], {clear: false})
    }
    b.touches('door-block', 'porch-*', 'set in the arch, 3 mm clear')
    touchAllOverlaps(b, parts)
    finishProbes(b)
    b.budget([42000, 12000, 4000][lod]) // spec 3: 9k, 3.5k, 1k estimated (the blocks of three vaults); as built (spec 5)
    return b
}

/** a dome's solid for trimming what runs into it: its true outer face grown 1 mm past its own chords (nr round, n rings
 *  up the profile), 50 mm below the ground */
function domeCutter(prof, cz, nr = 128, n = 80) {
    const grow = prof.at(0)[0] * (1 - Math.cos(Math.PI / nr)) + 0.001
    const ring = (r, y) => Array.from({length: nr}, (_, j) => { const a = 2 * Math.PI * j / nr; return [r * Math.cos(a), y, cz + r * Math.sin(a)] })
    const R = []
    const p0 = prof.at(0)
    R.push(ring(p0[0] + grow, -0.05))
    for (let i = 0; i < n; i++) { // the outer profile offset by grow along its normal
        const s = prof.total * i / n, p = prof.at(s), q = prof.at(s + 0.002), o = prof.at(Math.max(0, s - 0.002)), tr = q[0] - o[0], ty = q[1] - o[1], l = Math.hypot(tr, ty)
        R.push(ring(p[0] + grow * ty / l, p[1] - grow * tr / l))
    }
    return ringsMesh(R, {start: 'ngon', end: [0, prof.at(prof.total)[1] + grow, cz]})
}

/** a dome's smooth shell (LOD 1, 2 of the winter house): outer and inner profiles turned, nS rings, nU round, on the axis (0, cz) */
function latheShell(prof, H, nS, nU, cz) {
    const ringAt = pt => Array.from({length: nU}, (_, j) => { const a = 2 * Math.PI * j / nU; return [pt[0] * Math.cos(a), pt[1], cz + pt[0] * Math.sin(a)] })
    const rings = [], inner = []
    for (let i = 0; i < nS; i++) rings.push(ringAt(prof.at(prof.total * i / nS)))
    for (let i = nS - 1; i >= 0; i--) { const [ro, yo] = prof.at(prof.total * i / nS); inner.push(ringAt(prof.toInner(ro, yo))) }
    const V = [], F = [], all = [...rings, ...inner], N = nU
    for (const ring of all) V.push(...ring)
    const at = (i, j) => i * N + ((j % N) + N) % N
    for (let i = 0; i + 1 < all.length; i++) { if (i === nS - 1) continue; for (let j = 0; j < N; j++) F.push([at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]) }
    const last = all.length - 1
    for (let j = 0; j < N; j++) F.push([at(last, j), at(last, j + 1), at(0, j + 1), at(0, j)])
    V.push([0, H, cz]); const ao = V.length - 1; V.push([0, prof.toInner(1e-6, H)[1], cz]); const ai = V.length - 1
    for (let j = 0; j < N; j++) { F.push([at(nS - 1, j), at(nS - 1, j + 1), ao]); F.push([at(nS, j + 1), at(nS, j), ai]) }
    return {V, F}
}

/** LOD 2: one smooth shell of the same outline, the door and the vent cut (the joints are under a pixel) */
function smoothShell(b, prof, R, H, T, P) {
    const nS = 6, nU = 20, rings = []
    const ringAt = (pt) => Array.from({length: nU}, (_, j) => { const a = 2 * Math.PI * j / nU; return [pt[0] * Math.cos(a), pt[1], pt[0] * Math.sin(a)] })
    for (let i = 0; i < nS; i++) rings.push(ringAt(prof.at(prof.total * i / nS)))
    const inner = []
    for (let i = nS - 1; i >= 0; i--) { const [ro, yo] = prof.at(prof.total * i / nS); inner.push(ringAt(prof.toInner(ro, yo))) }
    const V = [], F = [], all = [...rings, ...inner], N = nU
    for (const ring of all) V.push(...ring)
    const at = (i, j) => i * N + ((j % N) + N) % N
    for (let i = 0; i + 1 < all.length; i++) { if (i === nS - 1) continue; for (let j = 0; j < N; j++) F.push([at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]) }
    const last = all.length - 1
    for (let j = 0; j < N; j++) F.push([at(last, j), at(last, j + 1), at(0, j + 1), at(0, j)])
    V.push([0, H, 0]); const ao = V.length - 1; V.push([0, prof.toInner(1e-6, H)[1], 0]); const ai = V.length - 1
    for (let j = 0; j < N; j++) { F.push([at(nS - 1, j), at(nS - 1, j + 1), ao]); F.push([at(nS, j + 1), at(nS, j), ai]) }
    importMesh(b, 'shell', 'snow', {V, F}, {smooth: 25})
    const DW = 0.6, DH = 0.7, rA = DW / 2, yS = DH - rA
    const arch = g => { const pts = [[-rA - g, -0.002], [rA + g, -0.002]]; for (let k = 0; k <= 6; k++) { const a = Math.PI * k / 6; pts.push([(rA + g) * Math.cos(a), yS + (rA + g) * Math.sin(a)]) } return pts }
    b.prismZ('__door', null, arch(0), 0.4, R + 0.3); b.cut('shell', ['__door'])
    const zIn = prof.toInner(R, 0)[0], zd = P.door ?? 0
    b.prismZ('door-block', 'snow', arch(-0.003).map(([x, y]) => [x, Math.max(0, y)]), zIn + 0.002 + zd, R + zd)
    b.slides('door-block', [0, 0, 1], [0.35, 0.7])
    b.cyl('floor', 'snow', [0, 0, 0], prof.toInner(R, 0)[0] * Math.cos(Math.PI / nU) - 0.008, 0.02, {segments: 16})
    b.touches('door-block', 'shell', 'set in the arch, 3 mm clear'); b.touches('floor', 'shell', 'inside the wall'); b.touches('door-block', 'floor', 'clear')
    if (!(P.door > 0)) b.envelope([2 * R, H, 2 * R], 10 * MM)
    b.budget(800)
    return b
}
