/**
 * dwellings/hewn-house.mjs: the log cabin's variant `two-storey` (dwellings-set.spec.md 1.1), the eastern hewn-log house.
 * Not a prop: log-cabin.mjs builds it when `params.type` is 'two-storey'.
 *
 * 20 x 18 ft inside (NPS Trail of Tears guide: single pens "typically measure 20 by 18 feet"); logs hewn flat both faces,
 * 0.15 m thick, 0.28 to 0.36 m high (chosen), their top and bottom edges keeping the log's round (wane); half-dovetail
 * corners cut flush, no crowns (USFS App. E: builders "seldom used extended crowns on buildings with dovetail or square
 * notching"; half-dovetail "probably one of the most common", PB 26): at each corner the log ends stack alternately, each
 * end's top sloping down towards its end, the end above notched to sit on it, its bottom level along its own length;
 * wide daub joints between the logs of a wall (PB 26 fig. 12); two storeys, loft joists 3 x 8 in housed in the wall logs;
 * plates 8 x 12 in hewn, carried on the end walls' top logs cantilevered 12 in front and back (Trail of Tears guide); a
 * rafter roof at 40 degrees (chosen) of riven shingles on laths; the gables framed and weatherboarded (PB 26); a stone
 * chimney on one gable end (Trail of Tears guide); stone piers; the door under the eaves (PB 26: earlier cabins had the
 * door "beneath the eaves").
 *
 * Frame: x along the eaves (the gables face ±x), z front (+z, the door) to back, y up; the origin under the centre of the
 * inside. Every log is a computed mesh.
 */
import {MM} from '../lib.mjs'
import {rng, range, add, mul, ringsMesh, importMesh, merge, boxMesh, loft, stone, xform, bounds, touchAllOverlaps} from './mesh.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

const FT = 0.3048, IN = 0.0254

export function buildTwoStorey(b) {
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 31)
    const W = 20 * FT, D = 18 * FT, T = 0.15 // inside 6.096 x 5.486 m; logs hewn to 6 in (chosen)
    const K = 12, Y0 = 0.35, SILL = 0.36 // courses; the corner stack's foot; the sills the biggest logs, 0.36 m (chosen)
    const PL = {h: 8 * IN, w: 12 * IN, cant: 12 * IN, top: 5.20} // plates 8 x 12 in on 12 in cantilevers; their top at 5.2 m (chosen)
    const SL = 0.25 // the half-dovetail's slope (1 in 4, chosen): the end's top falls this much a metre towards its end
    const CP = (PL.top - PL.h - 0.32 / 2 - Y0) / (2 * K - 0.5) // each end's height at the corner: half a course
    const PITCH = 40 * Math.PI / 180
    const parts = []
    const part = (name, slot, m, o = {}) => { parts.push({name, slot, m, o}); return name }

    // ---- the corner stacks: interface j between corner piece j - 1 and j (even pieces: front and back logs, odd: gables) ----
    // the interface slopes down outwards along the lower piece's log (its top), so the upper end is notched onto it
    const cH = j => Y0 + j * CP // the interfaces' mean heights (piece 0 from the pier, flat)
    const plane = (j, x, z) => { // interface j's height at (x, z) near a corner
        if (j === 0) return Y0
        const alongX = (j - 1) % 2 === 0, u = alongX ? Math.abs(x) - W / 2 : Math.abs(z) - D / 2
        return cH(j) + SL * (T / 2 - u)
    }
    // ---- the logs: front and back (along x, the even pieces: F_k = piece 2k), gables (along z, G_k = piece 2k + 1) ----
    const logs = []
    const wob = () => { const a = range(r, 0, 0.006), l = range(r, 2.5, 4.5), p = range(r, 0, 6.3); return s => a * Math.sin(2 * Math.PI * s / l + p) }
    for (let k = 0; k < K; k++) for (const [axis, sgn] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
        const even = axis === 'x', piece = even ? 2 * k : 2 * k + 1
        const top = k === K - 1 && !even, sill = k === 0 && even
        const h = top ? 0.32 : sill ? SILL : range(r, 0.28, 0.36), mid = (cH(piece) + cH(piece + 1)) / 2
        const yb = mid - h / 2, yt = mid + h / 2 // (the sills too: centred on their corner ends, flat on the piers)
        const half = even ? W / 2 : D / 2, ext = top ? T + PL.cant : T // the top gable logs run 12 in past the walls
        const wb = sill ? () => 0 : wob(), wt = top ? () => 0 : wob()
        // (the ends cut flush within 4 mm: s0, s1 seeded)
        const wane = [range(r, 0.015, 0.04), range(r, 0.015, 0.04), range(r, 0.01, 0.03), range(r, 0.01, 0.03)] // top-out, top-in, bottom-out, bottom-in
        logs.push({name: `log-${even ? (sgn > 0 ? 'f' : 'b') : (sgn > 0 ? 'r' : 'l')}-${k}`, axis, sgn, k, piece, lat: sgn * (even ? D / 2 + T / 2 : W / 2 + T / 2),
            s0: -half - ext - range(r, -0.004, 0.004), s1: half + ext + range(r, -0.004, 0.004), half, yb: s => yb + wb(s), yt: s => yt + wt(s), h, top, sill, wane: sill ? [wane[0], wane[1], 0, 0] : wane})
    }
    const log = n => logs.find(g => g.name === n)
    const F = (k, s) => log(`log-${s > 0 ? 'f' : 'b'}-${k}`), G = (k, s) => log(`log-${s > 0 ? 'r' : 'l'}-${k}`)
    // a log's mesh: 12 points round (three at each edge: the wane's arc, or at a corner end the notch's square edge),
    // rings every 0.5 m, a shoulder 0.5 mm wide where the end's notch begins
    const logMesh = g => {
        const S = new Set([g.s0, g.s1])
        const step = [0.5, 1.0, 3.0][lod]
        for (let s = -g.half; s <= g.half + 1e-9; s += (2 * g.half) / Math.max(1, Math.round(2 * g.half / step))) S.add(+s.toFixed(6))
        const shoulders = [-g.half, g.half, ...(g.top ? [-g.half - T, g.half + T] : [])]
        for (const sh of shoulders) { S.add(sh); S.add(sh + (Math.abs(sh) === g.half ? -1 : 1) * Math.sign(sh) * 0.0005) }
        const ss = [...S].sort((p, q) => p - q)
        // the wane (0.015 to 0.04 m: under a pixel at the LOD 2 distance, 104 mm) as three points at LOD 0, a chamfer at 1, the corner at 2
        const pick = pts => lod === 0 ? pts : lod === 1 ? [pts[0], pts[2]] : [pts[1]]
        const inCorner = s => Math.abs(s) > g.half - 1e-9 && (!g.top || Math.abs(s) < g.half + T + 1e-9) // (to the end, which is cut within 4 mm of the face)
        const R = ss.map(s => {
            const u = [-T / 2, T / 2] // lateral: inner to outer (outer = away from the centre)
            const P = (lu, y) => g.axis === 'x' ? [s, y, g.lat + g.sgn * lu] : [g.lat + g.sgn * lu, y, s]
            if (inCorner(s)) {
                // the notched end: its bottom on interface `piece`, its top interface `piece + 1` (the top gable log keeps its top)
                const yBot = (lu) => { const p = P(lu, 0); return g.sill ? g.yb(s) : plane(g.piece, p[0], p[2]) }, yTop = lu => { const p = P(lu, 0); return g.top ? g.yt(s) : plane(g.piece + 1, p[0], p[2]) }
                const e = 0.02 // (a sill's end sits flat on its pier)
                // the notch's edges: three points round each (LOD 0), two (a 20 mm chamfer, LOD 1), one (LOD 2), as the body's wane
                const cor = (cu, du, dy, yf) => lod === 2 ? [[cu, yf(cu)]] : pick([[cu, yf(cu) + dy * e], [cu + du * 0.29 * e, yf(cu + du * 0.29 * e) + dy * 0.29 * e], [cu + du * e, yf(cu + du * e)]]) // (the arris eased 20 mm: the joints between the ends show as a V)
                return [...cor(u[1], -1, 1, yBot), ...cor(u[0], 1, 1, yBot).reverse(), ...cor(u[0], 1, -1, yTop), ...cor(u[1], -1, -1, yTop).reverse()].map(([lu, y]) => P(lu, y))
            }
            const yb = g.yb(s), yt = g.yt(s), [wto, wti, wbo, wbi] = g.wane
            const arc = (cu, cy, du, dy, w) => { // three points round a corner at (cu, cy), the wane w in from each face
                if (w < 1e-4) return pick([[cu, cy + dy * 0.02], [cu, cy], [cu + du * 0.02, cy]])
                return pick([[cu, cy + dy * w], [cu + du * w * 0.29, cy + dy * w * 0.29], [cu + du * w, cy]])
            }
            return [...arc(u[1], yb, -1, 1, wbo), ...arc(u[0], yb, 1, 1, wbi).reverse(),
                ...arc(u[0], yt, 1, -1, wti), ...arc(u[1], yt, -1, -1, wto).reverse()].map(([lu, y]) => P(lu, y))
        })
        return ringsMesh(R)
    }
    for (const g of logs) {
        const m = logMesh(g)
        if (P.fault === 'log-lifted' && g.name === 'log-r-4') m.V = m.V.map(v => [v[0], v[1] + 0.005, v[2]])
        part(g.name, 'wood-raw', m, {smooth: 20})
    }
    // ---- daub between the logs of each wall, from corner to corner inside: sloped, set back 15 mm at its foot ----
    const daubs = []
    for (const g of logs) {
        const up = logs.find(q => q.axis === g.axis && q.sgn === g.sgn && q.k === g.k + 1)
        if (!up) continue
        const n = [9, 4, 2][lod], rings = []
        for (let i = 0; i <= n; i++) {
            const s = -g.half + 0.001 + (2 * g.half - 0.002) * i / n, lo = g.yt(s) - g.wane[0] * 0.5 - 0.004, hi = up.yb(s) + up.wane[2] * 0.5 + 0.004
            const P = (lu, y) => g.axis === 'x' ? [s, y, g.lat + g.sgn * lu] : [g.lat + g.sgn * lu, y, s]
            rings.push([P(T / 2 - 0.015, lo), P(T / 2 - 0.030, hi), P(-T / 2 + 0.015, hi), P(-T / 2 + 0.015, lo)])
        }
        daubs.push(part(`daub-${g.name.slice(4)}`, 'mortar', ringsMesh(rings), {smooth: 10}))
    }
    // ---- piers: flat stones under the sills at the corners and mid-length ----
    for (const s of [1, -1]) for (const [q, x] of [-W / 2 - T / 2, 0, W / 2 + T / 2].entries()) {
        const z = s * (D / 2 + T / 2), yp = F(0, s).yb(0), st = lod === 2 ? boxMesh([-0.2, 0, -0.2], [0.2, yp, 0.2]) : stone(500 + q * 2 + (s > 0 ? 1 : 0), [0.42, yp + 0.1, 0.40], {seg: [8, 6][lod]})
        const bb = bounds(st); xform(st, {move: [x, -bb.min[1], z]}); st.V = st.V.map(v => [v[0], Math.min(v[1], yp), v[2]])
        part(`pier-${s > 0 ? 'f' : 'b'}${q}`, 'stone', st, {smooth: 50})
    }
    // ---- floors: joists housed in the sills (ground) and in the sixth course's logs (loft), planks on them ----
    const joists = [], KL = 7 // the loft joists in the eighth course (the ground floor 2.4 m clear under them)
    const yJ0 = Math.min(F(0, 1).yt(0), F(0, -1).yt(0)) - 0.02 - 0.004, yJ1 = Math.min(...[1, -1].map(s => Math.min(...[-W / 2, 0, W / 2].map(x => F(KL, s).yt(x))))) - 0.02 - 0.006
    const JH = 8 * IN, JW = 3 * IN, nJ = 11
    const floorY = [yJ0 + 0.04, yJ1 + 0.03]
    for (const [f, yT] of [[0, yJ0], [1, yJ1]].slice(0, lod === 2 ? 1 : 2)) for (let q = 0; q < nJ; q++) {
        if (f === 0 && lod > 0) break
        const x = -W / 2 + 0.3 + q * (W - 0.6) / (nJ - 1)
        joists.push(part(`joist-${f}-${q}`, 'wood-raw', boxMesh([x - JW / 2, yT - JH, -D / 2 - T / 2], [x + JW / 2, yT, D / 2 + T / 2])))
    }
    part('floor', 'wood-raw', boxMesh([-W / 2 + 0.01, floorY[0] - 0.04, -D / 2 + 0.01], [W / 2 - 0.01, floorY[0], D / 2 - 0.01]))
    if (lod < 2) part('loft-floor', 'wood-raw', boxMesh([-W / 2 + 0.01, floorY[1] - 0.03, -D / 2 + 0.01], [W / 2 - 0.01, floorY[1], D / 2 - 0.01]))
    // ---- plates on the cantilevers; rafters; laths; shingles; the ridge boards ----
    const zPi = D / 2 + T, zPo = zPi + PL.w, yP0 = G(K - 1, 1).yt(0), plateTop = yP0 + PL.h
    for (const s of [1, -1]) part(`plate-${s > 0 ? 'f' : 'b'}`, 'wood-raw', boxMesh([-W / 2 - T, yP0, s > 0 ? zPi : -zPo], [W / 2 + T, plateTop, s > 0 ? zPo : -zPi]))
    const RD = 6 * IN, RW = 3 * IN, SEAT = 0.08, TAIL = 0.25 // rafters 3 x 6 in (chosen), the seat 80 mm, tails 0.25 m past the plate
    const tn = Math.tan(PITCH), yU = z => plateTop + (zPo - SEAT - Math.abs(z)) * tn, yR = z => yU(z) + RD / Math.cos(PITCH) // the underside and top lines
    const zT = zPo + TAIL, VERGE = 0.15
    const rafterMesh = (x0, x1, s) => { // one rafter of a pair (s: the side), its bird's mouth on the plate's outer edge, a plumb cut at the ridge
        const pts = [[zT, yU(zT)], [zPo, yU(zPo)], [zPo, plateTop], [zPo - SEAT, plateTop], [0.0005, yU(0.0005)], [0.0005, yR(0.0005)], [zT, yR(zT)]]
        const ring = x => pts.map(([z, y]) => [x, y, s * z])
        return ringsMesh([ring(x0), ring(x1)])
    }
    const nR = 12, rafX = Array.from({length: nR}, (_, i) => -W / 2 - T + RW / 2 + i * (W + 2 * T - RW) / (nR - 1))
    const rafters = []
    for (const [i, x] of rafX.entries()) for (const s of [1, -1]) rafters.push(part(`rafter-${s > 0 ? 'f' : 'b'}${i}`, 'wood-raw', rafterMesh(x - RW / 2, x + RW / 2, s)))
    // the fly rafters at the verges, hung from the laths (no seat: they stand past the plates)
    const flyMesh = (x0, x1, s) => { const pts = [[zT, yU(zT)], [0.0005, yU(0.0005)], [0.0005, yR(0.0005)], [zT, yR(zT)]]; const ring = x => pts.map(([z, y]) => [x, y, s * z]); return ringsMesh([ring(x0), ring(x1)]) }
    if (lod < 2) for (const sx of [1, -1]) for (const s of [1, -1]) rafters.push(part(`fly-${sx > 0 ? 'r' : 'l'}${s > 0 ? 'f' : 'b'}`, 'wood-raw', flyMesh(sx * (W / 2 + T + VERGE) - (sx > 0 ? RW : 0), sx * (W / 2 + T + VERGE) + (sx > 0 ? 0 : RW), s)))
    // the roof's slope coordinate b from the eave (the rafters' top at the tail) up to the ridge; n the roof plane's normal
    const bMax = zT / Math.cos(PITCH), LATH = {t: 0.019, w: 3.5 * IN}
    const onRoof = (s, x, bb, lift) => [x, yR(zT) + bb * Math.sin(PITCH) + lift * Math.cos(PITCH), s * (zT - bb * Math.cos(PITCH) + lift * Math.sin(PITCH))]
    const slab = (s, x0, x1, b0, b1, l0a, l0b, l1a, l1b) => { // a wedge on the roof: from b0 to b1, lifts under (l0) and over (l1), at b0 (a) and b1 (b)
        const bot = [onRoof(s, x0, b0, l0a), onRoof(s, x1, b0, l0a), onRoof(s, x1, b1, l0b), onRoof(s, x0, b1, l0b)], top = [onRoof(s, x0, b0, l1a), onRoof(s, x1, b0, l1a), onRoof(s, x1, b1, l1b), onRoof(s, x0, b1, l1b)]
        return loft(bot, top)
    }
    const XV = W / 2 + T + VERGE
    const E = 7.5 * IN, LS = 24 * IN, TB = [0.010, 0.016], TH = 0.003 // riven shingles 24 in, 7½ in to the weather, butts 10 to 16 mm, heads 3 mm (chosen)
    const nC = Math.floor((bMax - 0.02) / E)
    const laths = []
    for (const s of [1, -1]) {
        // the eave board, then a lath under each course's head
        laths.push(part(`lath-${s > 0 ? 'f' : 'b'}e`, 'wood-raw', slab(s, -XV, XV, 0.005, 0.125, 0, 0, LATH.t, LATH.t)))
        for (let j = 0; j < nC; j++) { const c = j * E + LS - 0.05; if (c + LATH.w / 2 > bMax - 0.01) break; laths.push(part(`lath-${s > 0 ? 'f' : 'b'}${j}`, 'wood-raw', slab(s, -XV, XV, c - LATH.w / 2, c + LATH.w / 2, 0, 0, LATH.t, LATH.t))) }
    }
    const shRows = [], courses = []
    for (const s of [1, -1]) {
        let Lb = 0 // the lift (over the laths' top) of the course's underside at its butt
        for (let j = 0; j < nC; j++) {
            const b0 = j * E + 0.002, b1 = Math.min(b0 + LS, bMax - 0.003) // the butt; the head (the top course cut at the ridge)
            const L0 = LATH.t + Lb, L1 = LATH.t + Lb * Math.max(0, 1 - (b1 - b0) / LS) // the underside's lift at the butt and at the head
            const sh = []
            if (lod === 0) for (let x = -XV; x < XV - 0.03;) {
                const w = range(r, 0.08, 0.25), x0 = x + 0.003, x1 = Math.min(XV, x + w) - 0.003, tb = range(r, TB[0], TB[1]), off = j === 0 ? 0 : range(r, 0, 0.012)
                x += w
                if (x1 - x0 < 0.03) continue
                sh.push(slab(s, x0, x1, b0 - off, b1, L0 + (L0 - L1) * off / (b1 - b0) + 0.0003, L1 + 0.0003, L0 + (L0 - L1) * off / (b1 - b0) + 0.0003 + tb, L1 + 0.0003 + TH + (tb - TH) * Math.max(0, 1 - (b1 - b0) / LS)))
            } else sh.push(slab(s, -XV, XV, b0, b1, L0 + 0.0003, L1 + 0.0003, L0 + 0.0003 + TB[1], L1 + 0.0003 + TH))
            shRows.push(part(`shingles-${s > 0 ? 'f' : 'b'}${j}`, 'shingle', merge(sh), {smooth: 5})); courses.push({s, b0, b1, L0, L1})
            // the next course's butt lies on this one (its underside there, plus its thickest shingle's thickness there)
            const bn = (j + 1) * E + 0.002, t = (bn - b0) / LS
            Lb = Lb * Math.max(0, 1 - t) + (TB[1] + (TH - TB[1]) * t) + 0.0015
        }
    }
    // the ridge: two boards along it on the top courses (the north one lapping the south)
    // (each on the highest shingle top under its lower edge; their ends cut plumb, meeting on the ridge line)
    const RB = {w: 0.14, t: 0.022}, bR = bMax - RB.w
    const topAt = c => c.b1 < bR ? 0 : c.L0 + (c.L1 - c.L0) * (bR - c.b0) / (c.b1 - c.b0) + 0.0003 + TB[1] + (TH - TB[1]) * (bR - c.b0) / LS
    const topLift = Math.max(...courses.map(topAt)) + 0.0005
    const ridgeY = onRoof(1, 0, bMax + (topLift + RB.t) * Math.tan(PITCH), topLift + RB.t)[1]
    for (const s of [1, -1]) {
        const bt = l => bMax + l * Math.tan(PITCH) // where the lift-l plane meets the ridge's plumb line (z = 0)
        const ring = x => [onRoof(s, x, bR, topLift), onRoof(s, x, bt(topLift), topLift), onRoof(s, x, bt(topLift + RB.t), topLift + RB.t), onRoof(s, x, bR, topLift + RB.t)]
        part(`ridge-${s > 0 ? 'f' : 'b'}`, 'wood-raw', ringsMesh([ring(-XV), ring(XV)]))
    }
    // ---- the gables: studs on the top gable logs, weatherboards on them up to the rafters' top ----
    const gyb = G(K - 1, 1).yt(0), WB = {e: 0.125, tb: 0.016, tt: 0.006}
    for (const sx of [1, -1]) {
        const xf = sx * (W / 2 + T) // the log walls' outer face: the studs inside it, the boards on it
        if (lod < 2) for (let i = 0; ; i++) {
            const z = -D / 2 + 0.3 + i * 0.6
            if (z > D / 2 - 0.2) break
            const top = yU(Math.abs(z) + 0.03) - 0.001
            if (top - gyb < 0.1) continue
            part(`stud-${sx > 0 ? 'r' : 'l'}${i}`, 'wood-raw', boxMesh([Math.min(xf, xf - sx * 0.1), gyb, z - 0.025], [Math.max(xf, xf - sx * 0.1), top, z + 0.025]))
        }
        const boards = []
        for (let i = 0; ; i++) {
            const y0 = gyb + i * WB.e, y1 = y0 + WB.e
            const zAt = y => zPo - SEAT - (y - plateTop) / tn + RD / Math.cos(PITCH) / tn - 0.002 // where the rafters' top line is at height y
            if (zAt(y1) < 0.03) break
            const z0 = Math.min(zAt(y0), zT), z1 = zAt(y1)
            const o0 = xf + sx * WB.tb, o1 = xf + sx * WB.tt
            const ring = (z, y, o) => [[xf, y, -z], [o, y, -z], [o, y, z], [xf, y, z]]
            boards.push(loft(ring(z0, y0 + 0.0005, o0), ring(z1, y1 - 0.0005, o1)))
        }
        if (lod === 2) { // the boards (0.125 m to the weather: 1.2 px at 121 m) as one panel at their mean thickness
            const zAt = y => zPo - SEAT - (y - plateTop) / tn + RD / Math.cos(PITCH) / tn - 0.002, yAt = z => yR(z) - 0.002 * tn
            const poly = [[-zT, gyb], [zT, gyb], [zT, yAt(zT)], [0.03, yAt(0.03)], [-0.03, yAt(0.03)], [-zT, yAt(zT)]]
            void zAt; const ring = x => poly.map(([z, y]) => [x, y, z])
            part(`boards-${sx > 0 ? 'r' : 'l'}`, 'wood-raw', ringsMesh([ring(xf), ring(xf + sx * 0.011)]))
        } else part(`boards-${sx > 0 ? 'r' : 'l'}`, 'wood-raw', merge(boards), {smooth: 5})
    }
    // ---- the chimney: a stone stack on the -x gable, its base against the wall, free of the verge above ----
    const CH = {base: {w: 1.8, d: 1.0, h: 2.2}, stack: {w: 0.9, d: 0.6, x0: 0.18}, shoulder: 3.0, top: ridgeY + 0.9}
    const xW = -(W / 2 + T) - 0.002 // the chimney's inner face: 2 mm off the logs
    const outline = y => { // the chimney's plan at height y: [x0, x1, z half-width]
        const t = Math.max(0, Math.min(1, (y - CH.base.h) / (CH.shoulder - CH.base.h)))
        const xin = xW + (-CH.stack.x0) * t, xout = xW - CH.base.d + (CH.base.d - CH.stack.x0 - CH.stack.d) * t, hw = CH.base.w / 2 + (CH.stack.w / 2 - CH.base.w / 2) * t
        return [xout, xin, hw]
    }
    const cys = [0]
    for (let y = 0; y < CH.top - 0.3;) { y += range(r, 0.2, 0.28); cys.push(Math.min(y, CH.top)) }
    if (cys.at(-1) < CH.top) cys.push(CH.top)
    const inset = 0.015
    // the core (mortar): the outline inset, its rings at the course lines and the shoulder's ends
    const ringAt = (y, d) => { const [x0, x1, hw] = outline(y); return [[x0 + d, y, -hw + d], [x1 - d, y, -hw + d], [x1 - d, y, hw - d], [x0 + d, y, hw - d]] }
    const coreYs = [...new Set([0, CH.base.h, CH.shoulder, CH.top].map(v => +v.toFixed(5)))].sort((p, q) => p - q)
    const stones = []
    // LOD 1 and 2: one stone solid of the outline (the 12 mm joints are 0.3 px at the LOD 1 distance: the stones merge)
    if (lod > 0) stones.push(part('chimney', 'stone', ringsMesh(coreYs.map(y => ringAt(y, 0)))))
    else part('chimney-core', 'mortar', ringsMesh(coreYs.map(y => ringAt(y, inset))))
    for (let c = 0; lod === 0 && c + 1 < cys.length; c++) {
        const y0 = cys[c] + 0.006, y1 = cys[c + 1] - 0.006, ym = (y0 + y1) / 2
        const [x0, x1, hw] = outline(ym), dep = 0.22, st = []
        const lay = (len, f) => { let a = 0; while (a < len - 0.05) { const l = Math.min(range(r, 0.3, 0.6), len - a); if (l > 0.1) f(a + 0.006, a + l - 0.006); a += l } }
        const swap = c % 2 === 0 // the corners bond: long stones on the z faces one course, on the x faces the next
        // z faces (front and back of the stack): along x
        const inner = ym > CH.base.h // above the base the stack stands free of the wall: stones on its inner face too
        for (const sz of [1, -1]) lay(x1 - x0 - (swap ? 0 : (inner ? 2 : 1) * dep), (a0, a1) => { const xa = x0 + (swap ? 0 : dep) + a0, xb = x0 + (swap ? 0 : dep) + a1; st.push(boxMesh([xa, y0, sz > 0 ? hw - dep : -hw], [xb, y1, sz > 0 ? hw : -hw + dep])) })
        // the outer x face (and the inner one above the wall's line: the stack)
        for (const [xs, xf] of [[x0, 1], ...(inner ? [[x1, -1]] : [])]) lay(2 * hw - (swap ? 2 * dep : 0), (a0, a1) => { const za = -hw + (swap ? dep : 0) + a0, zb = -hw + (swap ? dep : 0) + a1; st.push(boxMesh([xf > 0 ? xs : xs - dep, y0, za], [xf > 0 ? xs + dep : xs, y1, zb])) })
        // the sloped weatherings over the shoulders: the stones follow the outline (boxes of this course's mean plan)
        stones.push(part(`chimney-${c}`, 'stone', merge(st)))
    }
    // ---- the door (front, under the eaves) and the windows: frames through the wall, the leaf, sashes ----
    const yFl = floorY[0], DW = 36 * IN, DH = 78 * IN // 3 ft x 6 ft 6 in (chosen)
    const zF = D / 2, zFo = D / 2 + T + 0.002
    part('jamb-l', 'wood-raw', boxMesh([-DW / 2 - 0.06, yFl, zF - 0.002], [-DW / 2, yFl + DH + 0.08, zFo]))
    part('jamb-r', 'wood-raw', boxMesh([DW / 2, yFl, zF - 0.002], [DW / 2 + 0.06, yFl + DH + 0.08, zFo]))
    part('door-head', 'wood-raw', boxMesh([-DW / 2, yFl + DH, zF - 0.002], [DW / 2, yFl + DH + 0.08, zFo]))
    const doorAng = (P.door ?? 0) * Math.PI / 180
    {
        const z0 = zF - 0.005 - 0.04, leaf = merge([boxMesh([-DW / 2 - 0.02, yFl + 0.003, z0], [DW / 2 + 0.02, yFl + DH + 0.02, zF - 0.005]),
            ...(lod < 2 ? [0.25, 1.0, 1.75].map(y => boxMesh([-DW / 2 + 0.04, yFl + y, z0 - 0.03], [DW / 2 - 0.04, yFl + y + 0.12, z0 - 0.0001])) : [])])
        const piv = [-DW / 2 - 0.02, 0, z0]
        const turn = m => { m.V = m.V.map(([x, y, z]) => { const dx = x - piv[0], dz = z - piv[2]; return [piv[0] + dx * Math.cos(doorAng) + dz * Math.sin(doorAng), y, piv[2] - dx * Math.sin(doorAng) + dz * Math.cos(doorAng)] }); return m }
        part('door', 'wood-raw', turn(leaf))
        if (lod < 2) for (const [q, y] of [0.12, 1.88].entries()) part(`hinge-${q}`, 'steel-dark', turn(boxMesh([-DW / 2 - 0.015, yFl + y, z0 - 0.006], [-DW / 2 + 0.40, yFl + y + 0.05, z0 - 0.0001])))
        if (lod === 2) b.dropSlot('steel-dark', 'the strap hinges (50 mm) are under a pixel at the LOD 2 distance (121 m: 104 mm a pixel)')
    }
    // windows: two each side of the door and two above (front), one each floor at the back (0.6 x 0.9 and 0.6 x 0.75 m, chosen)
    const wins = [[1, -1.9, yFl + 0.8, 0.9], [1, 1.9, yFl + 0.8, 0.9], [1, -1.5, floorY[1] + 0.6, 0.75], [1, 1.5, floorY[1] + 0.6, 0.75], [-1, 0.9, yFl + 0.8, 0.9], [-1, -0.9, floorY[1] + 0.6, 0.75]]
    const winParts = []
    wins.forEach(([s, x, y0, h], q) => {
        const w = 0.6, zi = s * D / 2, zo = s * (D / 2 + T + 0.002), z0 = Math.min(zi, zo) - (s > 0 ? 0.002 : 0), z1 = Math.max(zi, zo) + (s < 0 ? 0.002 : 0)
        const nm = `window-${q}`
        part(`${nm}-sill`, 'wood-raw', boxMesh([x - w / 2 - 0.06, y0 - 0.06, z0], [x + w / 2 + 0.06, y0, z1]))
        part(`${nm}-head`, 'wood-raw', boxMesh([x - w / 2 - 0.06, y0 + h, z0], [x + w / 2 + 0.06, y0 + h + 0.06, z1]))
        part(`${nm}-jamb0`, 'wood-raw', boxMesh([x - w / 2 - 0.06, y0, z0], [x - w / 2, y0 + h, z1]))
        part(`${nm}-jamb1`, 'wood-raw', boxMesh([x + w / 2, y0, z0], [x + w / 2 + 0.06, y0 + h, z1]))
        const zs = s * (D / 2 + T / 2)
        part(`glass-${q}`, 'glass', boxMesh([x - w / 2 + 0.003, y0 + 0.003, zs - 0.002], [x + w / 2 - 0.003, y0 + h - 0.003, zs + 0.002]))
        if (lod < 2) part(`sash-${q}`, 'wood-raw', merge([sashBox(x - w / 2 + 0.003, x + w / 2 - 0.003, y0 + h / 2 - 0.015, y0 + h / 2 + 0.015, zs, s),
            sashBox(x - 0.015, x + 0.015, y0 + 0.003, y0 + h / 2 - 0.016, zs, s), sashBox(x - 0.015, x + 0.015, y0 + h / 2 + 0.016, y0 + h - 0.003, zs, s)])) // four lights
        winParts.push({nm, s, x, y0, h, w})
    })

    // ---- import; the flue, the door, window and joist cuts ----
    const cutBox = (pre, mn, mx, names) => names.forEach((n, k) => { b.box(`__${pre}-${k}`, null, mn, mx); b.cut(n, [`__${pre}-${k}`]) })
    const hit = (n, mn, mx) => { const p = parts.find(q => q.name === n), bb = bounds(p.m); return [0, 1, 2].every(i => bb.max[i] > mn[i] && bb.min[i] < mx[i]) }
    for (const p of parts) importMesh(b, p.name, p.slot, p.m, p.o)
    { const [x0, x1] = outline(CH.top), xc = (x0 + x1) / 2, mn = [xc - 0.15, CH.top - 0.6, -0.15], mx = [xc + 0.15, CH.top + 0.05, 0.15] // the flue: 0.3 m square, 0.6 m down
        ;[...(lod === 0 ? ['chimney-core'] : []), ...stones.filter(n => hit(n, mn, mx))].forEach((n, k) => { b.box(`__flue-${k}`, null, mn, mx); b.cut(n, [`__flue-${k}`]) }) }
    const wallOf = s => [...logs.filter(g => g.axis === 'x' && g.sgn === s).map(g => g.name), ...daubs.filter(n => n.startsWith(`daub-${s > 0 ? 'f' : 'b'}-`))]
    { const mn = [-DW / 2 - 0.062, yFl - 0.002, zF - 0.05], mx = [DW / 2 + 0.062, yFl + DH + 0.08, zFo + 0.05]; cutBox('door', mn, mx, wallOf(1).filter(n => hit(n, mn, mx))) }
    winParts.forEach(({s, x, y0, h, w}, q) => { const mn = [x - w / 2 - 0.062, y0 - 0.062, s > 0 ? D / 2 - 0.05 : -D / 2 - T - 0.05], mx = [x + w / 2 + 0.062, y0 + h + 0.062, s > 0 ? D / 2 + T + 0.05 : -D / 2 + 0.05]; cutBox(`win${q}`, mn, mx, wallOf(s).filter(n => hit(n, mn, mx))) })
    // the joists' housings: each joist's end cut into the wall log it bears on (the cutter 2 mm wider and over the log's top)
    for (const j of joists) {
        const p = parts.find(q => q.name === j), bb = bounds(p.m), k = j.startsWith('joist-0') ? 0 : KL
        for (const s of [1, -1]) {
            const g = F(k, s), mn = [bb.min[0] - 0.002, bb.min[1], s > 0 ? D / 2 - 0.01 : -D / 2 - T / 2], mx = [bb.max[0] + 0.002, g.yt(0) + 0.05, s > 0 ? D / 2 + T / 2 : -D / 2 + 0.01]
            b.box(`__jh-${j}-${s}`, null, mn, mx); b.cut(g.name, [`__jh-${j}-${s}`])
            const dn = daubs.find(n => n === `daub-${s > 0 ? 'f' : 'b'}-${k}`)
            if (dn) { b.box(`__jhd-${j}-${s}`, null, mn, mx); b.cut(dn, [`__jhd-${j}-${s}`]) }
        }
    }
    b.moves('door', [-DW / 2 - 0.02, 0, zF - 0.045], 'y', P.door ? [] : [30, 60, 100])
    if (lod < 2) for (const q of [0, 1]) b.attach(`hinge-${q}`, 'door')

    // ---- checks (spec 2) ----
    const mid = 5
    b.verify('inside 6.096 x 5.486 m between the walls\' inner faces (sixth course)', [{op: 'measure', mode: 'bounds', object: [G(mid, -1).name, G(mid, 1).name, F(mid, -1).name, F(mid, 1).name]}], res => {
        const [l, rr, bk, f] = res[0]?.data ?? [], w = rr.min[0] - l.max[0], d = f.min[2] - bk.max[2]
        return [{label: 'across (x)', got: (w / MM).toFixed(0), want: `${(W / MM).toFixed(0)} ±30`, ok: Math.abs(w - W) <= 30 * MM}, {label: 'along (z)', got: (d / MM).toFixed(0), want: `${(D / MM).toFixed(0)} ±30`, ok: Math.abs(d - D) <= 30 * MM}]
    })
    // every log on the ends it crosses below (the half-dovetails), the upper end notched onto the lower end's slope
    for (let k = 0; k < K; k++) for (const s of [1, -1]) {
        for (const e of [1, -1]) restsOn(b, G(k, s).name, F(k, e).name)
        if (k > 0) for (const e of [1, -1]) restsOn(b, F(k, s).name, G(k - 1, e).name)
    }
    // flush corners: every log ends at the walls' outer faces (the top gable logs 12 in past them: the cantilevers)
    b.verify('half-dovetail corners flush: no crowns (log ends at the outer faces ±5 mm; the top gable logs on 12 in cantilevers)', [{op: 'measure', mode: 'bounds', object: logs.map(g => g.name)}], res => {
        const bs = res[0]?.data ?? []
        let worst = 0
        bs.forEach((bb, i) => { const g = logs[i], ax = g.axis === 'x' ? 0 : 2, want = g.half + (g.top ? T + PL.cant : T); worst = Math.max(worst, Math.abs(bb.max[ax] - want), Math.abs(-bb.min[ax] - want)) })
        return {got: `worst ${(worst / MM).toFixed(1)} mm over ${bs.length} logs`, want: '±5', ok: worst <= 5 * MM && bs.length === logs.length}
    })
    const gl = logs.filter(g => g.axis === 'z' && g.sgn > 0 && g.k > 0 && !g.top), fl = gl.map(g => F(g.k, 1))
    b.verify('the gables\' courses half a course over the front wall\'s (log centres, as built)', [{op: 'measure', mode: 'bounds', object: [...gl, ...fl].map(g => g.name)}], res => {
        const bs = res[0]?.data ?? [], c = x => (x.min[1] + x.max[1]) / 2, offs = gl.map((_, i) => c(bs[i]) - c(bs[gl.length + i]))
        return {got: `${offs.length} courses, ${(Math.min(...offs) / MM).toFixed(0)} to ${(Math.max(...offs) / MM).toFixed(0)} mm (half a course ${(CP / MM).toFixed(0)})`, want: `${(CP / MM).toFixed(0)} ±15`, ok: offs.every(o => Math.abs(o - CP) <= 0.015)}
    })
    b.landmark('plates: their top at 5.20 m', 'plate-f', 'max', 'y', PL.top, 5 * MM)
    b.landmark('plates on the 12 in cantilevers (front)', 'plate-f', 'max', 'z', D / 2 + T + PL.w, 1 * MM)
    for (const s of ['f', 'b']) for (const e of [1, -1]) restsOn(b, `plate-${s}`, G(K - 1, e).name)
    b.verify('roof pitch from the rafters\' top: 40°', [{op: 'measure', mode: 'bounds', object: [rafters[0]]}], res => {
        const bb = res[0]?.data?.[0], ang = Math.atan2(bb.max[1] - yR(zT), zT - 0.0005) * 180 / Math.PI
        return {got: `${ang.toFixed(2)}°`, want: '40.00 ±0.3', ok: Math.abs(ang - 40) <= 0.3}
    })
    for (const n of rafters.filter(n => n.startsWith('rafter-'))) restsOn(b, n, n.includes('-f') ? 'plate-f' : 'plate-b')
    b.verify('the chimney stands 0.9 m over the ridge', [{op: 'measure', mode: 'bounds', object: [stones.at(-1), 'ridge-f']}], res => {
        const [c, rg] = res[0]?.data ?? [], d = c.max[1] - rg.max[1]
        return {got: (d / MM).toFixed(0), want: '>= 880', ok: d >= 0.88}
    })
    probe(b, 'door 1.98 m high: clear inside the frame', [-DW / 2 + 0.003, yFl + 0.003, zF + 0.005], [DW / 2 - 0.003, yFl + DH - 0.003, zFo - 0.01], {names: ['jamb-l', 'jamb-r', 'door-head', ...wallOf(1)]})
    probe(b, 'door: 5 mm taller meets the head', [-0.1, yFl + 1.0, zF + 0.005], [0.1, yFl + DH + 0.005, zFo - 0.01], {clear: false, names: ['door-head']})
    probe(b, 'a 1.8 m figure stands inside and passes the door', [-0.2, yFl + 0.01, -0.5], [0.2, yFl + 1.8, zFo + 0.3], {names: b.checks.closed.filter(n => n !== 'door' && !n.startsWith('hinge'))})
    probe(b, 'a 1.8 m figure stands in the loft under the roof', [-0.2, floorY[1] + 0.01, -0.3], [0.2, floorY[1] + 1.8, 0.3], {names: b.checks.closed.filter(n => n !== 'door' && !n.startsWith('hinge'))})
    for (const n of daubs) b.allowOverlap(n, 'log-*', 'packed between the logs (4 mm into their wane)')
    b.allowOverlap('pier-*', 'log-*', 'checked below: the sill on its pier'); for (const p of parts.filter(p => p.name.startsWith('pier-'))) b.touches(p.name, p.name.includes('-f') ? F(0, 1).name : F(0, -1).name, 'the sill on its pier')
    if (lod === 0) b.allowOverlap('chimney-*', 'chimney-core', 'the stones bedded in the mortar core')
    touchAllOverlaps(b, parts)
    finishProbes(b)
    b.budget([60000, 28000, 11000][lod]) // spec 3: 24k, 9k, 3k estimated; as built (spec 5)
    return b
}

/** a sash bar box, its outer face 3 mm inside the wall's centre line on the inside (s: the wall's side) */
function sashBox(x0, x1, y0, y1, zs, s) { return boxMesh([x0, y0, Math.min(zs - s * 0.02, zs - s * 0.003)], [x1, y1, Math.max(zs - s * 0.02, zs - s * 0.003)]) }
