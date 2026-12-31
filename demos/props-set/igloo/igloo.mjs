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
import {rng, range, add, sub, mul, norm, len, gridSolid, tube, importMesh, bounds, sliceOutline, inspected} from '../dwellings/mesh.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

const SNOW = 0.43 // t/m³ (Handy)
export const meta = {id: 'igloo', label: 'Igloo (snow blocks)', originPart: 'floor',
    variants: {...(process.env.DW_FAULT ? {fault: {params: {fault: process.env.DW_FAULT}}} : {})},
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
    return {a, yOf, at, total, toInner}
}

export function build(b) {
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 7)
    const R = P.R ?? 1.25, H = P.H ?? 1.5, T = 0.18, HB = 0.6 // Boas: 6 to 8 in thick (0.18 chosen within), 2 ft high
    const GROOVE = {w: 0.0075, d: 0.010} // the V of a joint: 15 mm wide, 10 mm deep (chosen)
    const prof = profile(R, H, T)
    const sKey = prof.total - 0.42 // the key block closes the top 0.42 m of the profile (chosen: Ø ~0.75 m)
    if (lod === 2) return smoothShell(b, prof, R, H, T, P)

    // the lattice of angles every bed joint breaks at (blocks span whole steps of it)
    // the same blocks at LOD 0 and 1 (they never pop): every block spans an even number of the 48 steps, so LOD 1 can
    // break the joints at every other step (24) and still meet every block end
    const NL = 48, dL = 2 * Math.PI / NL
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
        // the first ring: eight blocks of NL / 8 steps (0.94 m at its mid-height), ending where the spiral comes round
        let k1 = k0 < NL ? k0 + NL / 8 : k0 + 2 * Math.max(1, Math.round(want / (rm * 2 * dL)))
        const U1 = () => k1 * dL
        while (k1 > k0 + 2 && sTop(U1()) - sBot(U1()) < 0.05) k1 -= 2
        if (sTop(U1()) - sBot(U1()) < 0.05) break
        blocks.push({k0, k1, U0, U1: U1()})
        k0 = k1
        if (U1() >= Ufull - dL) break
    }
    const Uend = blocks.at(-1).U1
    // a point on the outer face at unrolled angle U and arc length s; the line to the floor centre gives the inner point
    const outer = (U, s) => { const [rr, y] = prof.at(s), th = theta0 + U; return [rr * Math.cos(th), y, rr * Math.sin(th)] }
    const innerOf = (U, s) => { const [rr, y] = prof.at(s), [ri, yi] = prof.toInner(rr, y), th = theta0 + U; return [ri * Math.cos(th), yi, ri * Math.sin(th)] }
    const push = (p, d) => add(p, mul(norm(sub([0, 0, 0], p)), d)) // into the joint, towards the floor centre
    const lift = n => P.fault === 'block-lifted' && n === 'block-9' ? [0, 0.005, 0] : [0, 0, 0]

    const nRows = [4, 2][lod], LS = [1, 2][lod], dC = LS * dL
    const names = []
    const meshes = []
    blocks.forEach((bk, idx) => {
        const name = `block-${idx}`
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
                    const ot = outer(c.U, sOf(c.U)), it = innerOf(c.U, sOf(c.U))
                    i = mul(norm(o), len(o) - (len(ot) - len(it)))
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
            for (let q = 0; q < 8; q++) { const UU = U + 2 * Math.PI * q; if (UU <= Uend + 1e-9) best = Math.max(best, sTop(UU)) }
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
        const apexO = [0, H, 0], apexI = (() => { const [ri, yi] = prof.toInner(1e-6, H); return [0, yi, 0] })()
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
        meshes.push({name: 'key', m: {V, F}})
        names.push('key')
    }
    // the door: an arch 0.60 wide, 0.70 high (0.40 m sides and a round head) cut through the wall at the front (+z),
    // the cutter 2 mm past every face it shares (the kernel's sliver rule)
    const DW = 0.6, DH = 0.7, rA = DW / 2, yS = DH - rA
    const arch = (g) => { const pts = [[-rA - g, -0.002], [rA + g, -0.002]]; for (let k = 0; k <= 12; k++) { const a = Math.PI * k / 12; pts.push([(rA + g) * Math.cos(a), yS + (rA + g) * Math.sin(a)]) } return pts }
    const cutZ0 = 0.4, cutZ1 = R + 0.3
    for (const m of meshes) importMesh(b, m.name, 'snow', m.m, {smooth: 25})
    // which blocks the door and the vent pass through (their boxes)
    const hits = (m, mn, mx) => { const bb = bounds(m); return [0, 1, 2].every(i => bb.max[i] > mn[i] && bb.min[i] < mx[i]) }
    const doorCut = meshes.filter(m => hits(m.m, [-rA, 0, cutZ0], [rA, DH, cutZ1])).map(m => m.name)
    doorCut.forEach((n, k) => { b.prismZ(`__door-${k}`, null, arch(0), cutZ0, cutZ1); b.cut(n, [`__door-${k}`]) })
    // the vent: a round hole Ø 80 mm through the wall near the top, at the back
    const sV = sKey - 0.12, [rv, yv] = prof.at(sV), thv = -Math.PI / 2
    const ventAt = [rv * Math.cos(thv), yv, rv * Math.sin(thv)], nv = norm(sub(ventAt, [0, 0, 0]))
    const vent = tube([add(ventAt, mul(nv, 0.05)), add(ventAt, mul(nv, -0.45))], 0.04, 16)
    const ventHit = meshes.filter(m => hits(m.m, bounds(vent).min, bounds(vent).max)).map(m => m.name)
    ventHit.forEach((n, k) => { importMesh(b, `__vent-${k}`, null, JSON.parse(JSON.stringify(vent)), {}); b.cut(n, [`__vent-${k}`]) })
    // the door block: a snow block filling the arch (3 mm clear all round), as deep as the wall there; slides out
    // 0.7 m along +z (the door param sets how far it stands out)
    const zIn = prof.toInner(R, 0)[0] - 0.0, zOut = R
    const plugPoly = arch(-0.003).map(([x, y]) => [x, Math.max(y, 0.0)])
    const zd = P.door ?? 0 // flush with the wall's inner face at the floor and its outer face at the door's foot
    b.prismZ('door-block', 'snow', plugPoly, zIn + 0.002 + zd, zOut + zd)
    b.slides('door-block', [0, 0, 1], [0.35, 0.7])
    // the floor inside: a snow floor 20 mm thick, clear of the wall
    const rf = prof.toInner(R, 0)[0] * Math.cos(Math.PI / (NL / LS)) - 0.008 // inside the lattice's chords, clear up to its 20 mm top
    b.cyl('floor', 'snow', [0, 0, 0], rf, 0.02, {segments: [48, 24][lod]})

    // ---- checks (spec 2) ----
    if (!(P.door > 0)) b.envelope([2 * R, H, 2 * R], 10 * MM) // (the door block out stands past it)
    b.landmark('base on the ground', 'block-0', 'min', 'y', 0, 0.1 * MM)
    b.verify('h/d (height / base diameter)', [{op: 'measure', mode: 'bounds', object: names}], res => {
        const bs = res[0]?.data ?? [], mn = [0, 1, 2].map(i => Math.min(...bs.map(x => x.min[i]))), mx = [0, 1, 2].map(i => Math.max(...bs.map(x => x.max[i])))
        const d = mx[0] - mn[0], h = mx[1] - mn[1]
        return [{label: 'base diameter', got: (d / MM).toFixed(1), want: `${(2 * R / MM).toFixed(0)} ±10`, ok: Math.abs(d - 2 * R) <= 10 * MM},
            {label: 'height', got: (h / MM).toFixed(1), want: `${(H / MM).toFixed(0)} ±10`, ok: Math.abs(h - H) <= 10 * MM},
            {label: 'h/d', got: (h / d).toFixed(3), want: `${(H / 2 / R).toFixed(2)}`, ok: Math.abs(h / d - H / 2 / R) < 0.01}]
    })
    // the catenary: the outline (the widest cut of the blocks' faces in each 30° sector, every 50 mm up) within 15 mm
    b.verify(`catenary outline: y = ${H} - ${prof.a.toFixed(3)} (cosh(r / ${prof.a.toFixed(3)}) - 1)`, names.map(n => ({op: 'inspect', object: n, detail: true, limit: 1000000})), res => {
        const items = inspected(res), rCat = y => prof.a * Math.acosh(1 + (H - y) / prof.a)
        let worst = 0, nb = 0
        for (let y = 0.025; y < H - 0.05; y += 0.05) for (const rr of sliceOutline(items, y, 12)) { if (Number.isNaN(rr)) continue; worst = Math.max(worst, Math.abs(rr - rCat(y))); nb++ }
        return {got: `worst ${(worst / MM).toFixed(1)} mm over ${nb} outline points`, want: '<= 15 mm', ok: worst <= 15 * MM && nb >= 12 * 28}
    })
    // each block on the one below and against the one before
    const turnOf = bk => Math.floor((bk.U0 + bk.U1) / 2 / (2 * Math.PI))
    meshes.filter(m => m.bk).forEach(({name, bk, idx}) => {
        const Um = (bk.U0 + bk.U1) / 2
        if (idx > 0) {
            const prev = `block-${idx - 1}`, tang = [-Math.sin(theta0 + bk.U0), 0, Math.cos(theta0 + bk.U0)]
            restsOn(b, name, prev, mul(tang, -1))
            b.touches(name, prev, 'leans on the block before (the head joint)')
        }
        if (Um > 2 * Math.PI) {
            const under = meshes.find(q => q.bk && q.bk.U0 <= Um - 2 * Math.PI && q.bk.U1 >= Um - 2 * Math.PI)
            if (under) { restsOn(b, name, under.name); b.touches(name, under.name, 'on the bed joint of the turn below') }
        }
    })
    for (const n of names) for (const q of names) if (n < q) b.touches(n, q, 'snow blocks meet on their joints only')
    restsOn(b, 'key', meshes.filter(m => m.bk).at(-1).name)
    // block sizes: the full blocks (above the first ring's cut, under the key) measured on their own vertices
    b.verify('blocks: length 0.9 to 1.2 m at mid-height, 0.6 m high, 0.15 to 0.20 thick', names.filter(n => n !== 'key').map(n => ({op: 'inspect', object: n, detail: true, limit: 100000})), res => res.map((x, k) => {
        const V = (x.data?.vertices ?? []).map(v => Array.isArray(v) ? v : v.co ?? v.position), bk = blocks[k]
        const ang = V.map(v => Math.atan2(v[2], v[0])), cAng = theta0 + (bk.U0 + bk.U1) / 2
        const rel = ang.map(a => { let d = a - cAng; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d })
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
        const full = bk.U0 >= 2 * Math.PI * 1.1 - 1e-9 && sTopRaw(bk.U1) <= sKey, door = doorCut.includes(names[k]) || ventHit.includes(names[k]), last = k >= blocks.length - 2
        const okL = door || last || (L >= 0.9 - 5 * MM && L <= 1.2 + 5 * MM), okH = !full || Math.abs(h - HB) < 2 * MM
        const why = door ? ' (cut by the door or the vent: its length not measured)' : last ? ' (one of the last two: triangular)' : full ? '' : ' (cut down: the first ring, or under the key)'
        return {label: `${names[k]}${why}`, got: `${(L / MM).toFixed(0)} long, ${(h / MM).toFixed(0)} high, ${(thick / MM).toFixed(0)} thick`, want: `${door || last ? '' : '900-1200 long, '}${full ? '600 high, ' : ''}150-200 thick`, ok: okL && okH && thick >= 0.15 && thick <= 0.2}
    }))
    b.verify('the bed joints rise one block height (0.6 m) per turn', [], () => {
        const d = sTop(4 * Math.PI) - sTop(2 * Math.PI), d2 = sBot(5 * Math.PI) - sBot(3 * Math.PI)
        return {got: `${(d / MM).toFixed(1)}, ${(d2 / MM).toFixed(1)} mm a turn`, want: '600 ±10', ok: Math.abs(d - HB) <= 10 * MM && Math.abs(d2 - HB) <= 10 * MM}
    })
    b.verify('snow: shell volume x 0.43 t/m³ (reported)', [{op: 'measure', mode: 'topology', object: names}], res => {
        const v = (res[0]?.data ?? []).reduce((s, x) => s + (x.volume ?? 0), 0)
        return {got: `${v.toFixed(3)} m³, ${(v * SNOW).toFixed(2)} t of snow`, want: '(reported)', ok: v > 0}
    })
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
