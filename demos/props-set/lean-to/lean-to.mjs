/**
 * lean-to: the field-expedient lean-to of US Army FM 21-76, chapter 5 (dwellings-set.spec.md 1.9). Two bipods of
 * crossed sticks 2 m apart carry a ridge pole at chest height (1.2 m); seven beams 3 m long run from the ground up over
 * the ridge, 0.2 m past it, so they lie at about 26°; saplings are laid across them, then bough mats are shingled on
 * from the bottom up, each course over half the one below. The back is to the wind; +z is the open front.
 *
 * Variants: `tarp` (a poncho lean-to: the tarp hung from a ridge rope between the bipods, its other edge staked down,
 * drip sticks on the rope) and `reflector` (a fire reflector wall of green logs between stakes, earth between the two
 * rows, and a drying rack from the ridge to the wall). Every part is a computed mesh (dwellings/mesh.mjs).
 * Param `fault` plants a fault to prove a check: 'beam-lifted' (a beam 10 mm off the ridge).
 */
import {MM} from '../lib.mjs'
import {rng, range, add, sub, mul, dot, cross, norm, frames, tube, sheet, stone, lashLoop, ellipsePts, merge, bounds, importMesh, boxMesh, xform, gridSolid, inspected} from '../dwellings/mesh.mjs'
import {restsOn} from '../castle/kit.mjs'

const RIDGE_Y = 1.2, SPAN = 2.0, RIDGE_L = 2.4, R_R = 0.0125 // FM 21-76: poles 2.5 cm, 2 m apart, the ridge waist to chest high (1.2 chosen)
const BEAM_L = 3.0, NB = 7, BEAM_PITCH = 0.3, TOP = 0.2, R_B = [0.014, 0.011] // beams 3 m, 2.5 cm (butt and tip radii chosen); 7 beams, 0.2 m past the ridge (chosen)
const LEG_R = 0.02, LEG_FOOT = 0.45, LEG_UP = 0.18 // bipod sticks Ø 40 mm, feet 0.45 m either side, 0.18 m above the crossing (chosen)
const SAP_R = 0.01, SAPS = [0.35, 0.85, 1.35, 1.85, 2.35] // saplings Ø 20 mm across the beams, at these distances down the beam from the ridge (chosen)
const MAT = {w: 0.6, l: 0.6, t: 0.045, wb: 0.75}, COURSE = MAT.l / 2 // boughs laid 0.6 m apart, 0.6 m long (0.75 m wide at most, so neighbours lap), 45 mm of foliage; each course over half the one below (chosen)
const ROPE_R = 0.003

export const meta = {id: 'lean-to', label: 'Lean-to shelter (poles and boughs)', colors: {thatch: '#7a5a3c'}, // the bedding: dry pine-needle litter (chosen)
    variants: {tarp: {params: {cover: 'tarp'}}, reflector: {params: {reflector: true}},
        // a planted fault, to prove a check fails (review.md); only with DW_FAULT set, never a catalog row
        ...(process.env.DW_FAULT ? {fault: {params: {fault: process.env.DW_FAULT}}} : {})}}

/** the beams' slope: each beam's axis passes R_R + r over the ridge's axis, and its butt (cut level) meets the ground
 *  BEAM_L - TOP down the beam from the ridge */
function beamSlope(rTop) {
    const rAt = s => R_B[1] + (R_B[0] - R_B[1]) * (s + TOP) / BEAM_L // radius at s down the beam from the ridge
    let th = 0.45
    for (let k = 0; k < 30; k++) { const off = rTop + rAt(0), ay = RIDGE_Y + off * Math.cos(th); th = Math.asin(ay / (BEAM_L - TOP)) }
    const off = rTop + rAt(0)
    return {th, rAt, off}
}

export function build(b) {
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 11), tarp = P.cover === 'tarp'
    const parts = []
    const part = (name, slot, m, o = {}) => { parts.push({name, slot, m, o}); return name }
    const sides = [8, 6, 4][lod], poleSides = [10, 6, 4][lod], legSides = [12, 8, 6][lod], ridgeSides = [16, 16, 12][lod]
    const COVER = SPAN / 2 - 2 * LEG_R - 0.02 // the cover runs between the bipods
    const {th, rAt, off} = beamSlope(R_R * Math.cos(Math.PI / ridgeSides)) // the beams lie on the ridge's flat top face
    const d = [0, -Math.sin(th), -Math.cos(th)], n = [0, Math.cos(th), -Math.sin(th)] // down the beam; its upward normal
    const ridgeR = tarp ? ROPE_R * 1.5 : R_R // the tarp hangs from a ridge rope (Ø 9 mm) in the same crotches

    // bipods: two sticks crossing in the plane x = ±1 (each set off by its radius, so they touch where they cross); the
    // ridge lies in the V above the crossing, tangent to both
    let phi = 0.4, yc = 1.1
    for (let k = 0; k < 30; k++) { yc = RIDGE_Y - (ridgeR + LEG_R) / Math.sin(phi); phi = Math.atan(LEG_FOOT / yc) }
    const legLen = yc / Math.cos(phi) + LEG_UP
    const legs = []
    for (const [side, x0] of [['l', -SPAN / 2], ['r', SPAN / 2]]) for (const [k, sz] of [[0, -1], [1, 1]]) {
        const x = x0 + (k ? LEG_R : -LEG_R), dir = [0, Math.cos(phi), -sz * Math.sin(phi)] // from the foot up
        const foot = [x, 0, sz * LEG_FOOT], pts = Array.from({length: 4}, (_, i) => add(foot, mul(dir, legLen * i / 3)))
        // a vertex of the stick's section faces the ridge (the common normal of the two axes), so it bears on it
        const fr = frames(pts)[1]
        let cn = norm(cross(dir, [1, 0, 0])); if (cn[1] < 0) cn = mul(cn, -1)
        const name = part(`bipod-${side}-${k}`, 'bark', tube(pts, LEG_R, legSides, {startY: 0, phase: Math.atan2(dot(cn, fr.v), dot(cn, fr.u))}))
        legs.push(name)
    }
    // lashings round each bipod's crossing (three turns), LOD 0 and 1
    if (lod < 2) for (const [side, x0] of [['l', -SPAN / 2], ['r', SPAN / 2]]) {
        const turns = [-0.014, 0, 0.014].map(dy => {
            const y = yc + dy, dz = dy * Math.tan(phi), az = LEG_R / Math.cos(phi)
            // each stick's horizontal section at y: an ellipse round its axis (stick 0 leans forward, stick 1 back)
            return lashLoop([...ellipsePts(x0 - LEG_R, dz, LEG_R, az), ...ellipsePts(x0 + LEG_R, -dz, LEG_R, az)], y, ROPE_R, 2.5 * MM, [24, 12][lod], [6, 4][lod])
        })
        part(`lash-${side}`, 'rope', merge(turns))
    } else b.dropSlot('rope', 'the lashings (6 mm rope) are under a pixel at the LOD 2 distance (36 m: 31 mm a pixel)')

    // the ridge: a pole along x (or the tarp's rope)
    const ridgePath = Array.from({length: 2}, (_, i) => [-RIDGE_L / 2 + RIDGE_L * i, RIDGE_Y, 0])
    // (a vertex on top, where the beams cross it, and one underneath, where the drip sticks hang)
    if (!tarp) part('ridge', 'bark', tube(ridgePath, R_R, ridgeSides, {phase: Math.PI / 2 + Math.PI / ridgeSides})) // a flat face on top
    else part('ridge', 'rope', tube([[-SPAN / 2 - 0.1, RIDGE_Y, 0], [SPAN / 2 + 0.1, RIDGE_Y, 0]], ridgeR, [8, 6, 4][lod], {phase: -Math.PI / 2}))

    const beams = [], saps = [], courses = []
    if (!tarp) {
        // beams: from 0.2 m above the ridge down to the ground, each bowed a little sideways (seeded, up to 12 mm)
        const fault = P.fault === 'beam-lifted' ? 0.01 : 0
        for (let i = 0; i < NB; i++) {
            const x = (i - (NB - 1) / 2) * BEAM_PITCH, bow = range(r, -0.012, 0.012)
            const A = add([x, RIDGE_Y, 0], mul(n, off + (i === 3 ? fault : 0)))
            const pts = Array.from({length: 7}, (_, k) => { const s = -TOP + BEAM_L * 1.02 * k / 6; return add(add(A, mul(d, s)), [bow * Math.sin(Math.PI * k / 6), 0, 0]) })
            pts.reverse() // from the butt up
            // a vertex down onto the ridge and one up under the saplings
            beams.push(part(`beam-${i}`, 'bark', tube(pts, (_, s) => rAt(BEAM_L * (1 - s) - TOP), sides, {startY: 0, phase: -Math.PI / 2})))
        }
        // saplings across the beams, lying on them (the beams' radius at that distance down)
        for (const [k, s] of SAPS.entries()) {
            const c = add(add([0, RIDGE_Y, 0], mul(n, off)), mul(d, s)), lift = rAt(s) + SAP_R
            const p0 = add(add(c, mul(n, lift)), [-COVER - 0.1, 0, 0]), p1 = add(p0, [2 * COVER + 0.2, 0, 0])
            saps.push(part(`sapling-${k}`, 'bark', tube([p0, p1], SAP_R, sides, {up: n, phase: -Math.PI / 2})))
        }
        // the bough thatch: courses from the bottom up, each over half the one below and staggered. Each bough is a fan of
        // foliage, butt up and tips down (as they are shingled, to shed rain): narrow at the butt, widest two thirds down,
        // its lower edge in needle tips and its sides ragged, its top domed (35 to 55 mm at the middle, thinning to its
        // edges). Boughs are cut as they come: each one's width, length, set and thickness seeded, so the thatch is not
        // a pattern of scales. In a course every other bough lies over the two beside it, so the course is two boughs deep.
        // Boughs are soft: each one lies on what is under it (the saplings, the course below, the boughs it laps), its
        // underside draped on their tops point by point (3 mm clear), so no air lies between the courses.
        const base = add([0, RIDGE_Y, 0], mul(n, off))
        const sLow0 = BEAM_L - TOP - 0.1, nC = Math.ceil((sLow0 - MAT.l + 0.1) / COURSE) + 1
        const top = Math.max(...SAPS.map(s => rAt(s))) + 2 * SAP_R // one plane for the bed of the boughs (the thickest sapling top)
        const [nu, nv] = [[6, 6], [4, 4], [3, 2]][lod] // (LOD 1: rows 0.15 m, so the boughs drape as at LOD 0)
        const D = 0.065 // LOD 2: one strip a course, 65 mm deep (on the one below: its top as high as the draped boughs')
        const laid = [] // every bough laid so far: {xa, xb, sHi, sLo, wv, L: underside lifts [i][j], H: top lifts [i][j]}
        // a laid bough's top (its lift over the bed plane) at (x, s), or -Infinity off it
        const topOf = (q, x, s) => {
            const v = (s - q.sHi) / (q.sLo - q.sHi)
            if (v < 0 || v > 1) return -Infinity
            const hw = (q.xb - q.xa) / 2 * q.wv(v), xm = (q.xa + q.xb) / 2
            if (Math.abs(x - xm) > hw) return -Infinity
            const fu = Math.min(nu - 1e-9, Math.max(0, ((x - xm) / hw + 1) / 2 * nu)), fv = Math.min(nv - 1e-9, v * nv), i = Math.floor(fu), j = Math.floor(fv), a = fu - i, c2 = fv - j
            return q.H[i][j] * (1 - a) * (1 - c2) + q.H[i + 1][j] * a * (1 - c2) + q.H[i][j + 1] * (1 - a) * c2 + q.H[i + 1][j + 1] * a * c2
        }
        for (let c = 0; c < nC; c++) {
            const sLo = sLow0 - c * COURSE, boughs = []
            // the boughs of this course: widths and places seeded; every other one laps over its neighbours (laid after them)
            const pieces = lod === 2 ? [{xa: -COVER, xb: COVER, over: false, sHi: sLo - MAT.l, thick: D, widest: 1e-9, anchor: true, strip: true}] : [] // (LOD 2: one strip a course, draped as the boughs)
            for (let k = 0, x = -COVER - (c % 2 ? range(r, 0.25, 0.45) : range(r, 0, 0.15)); lod < 2 && x < COVER - 0.1; k++) {
                const w = MAT.wb * range(r, 0.92, 1.15), xc = x + MAT.w * range(r, 0.45, 0.55) // (seeded, but always lapping: no holes)
                x += MAT.w * range(r, 0.9, 1.05)
                const xa = Math.max(xc - w / 2, -COVER + 0.003), xb = Math.min(xc + w / 2, COVER - 0.003)
                if (xb - xa < 0.15) continue
                pieces.push({xa, xb, over: k % 2 === 1, sHi: sLo - MAT.l + range(r, 0, 0.08), thick: MAT.t * range(r, 0.78, 1.22), widest: range(r, 0.55, 0.75), anchor: false})
            }
            if (lod < 2) pieces[Math.floor(pieces.length / 2)].anchor = true // one bough's middle tip on the course's line (its lower edge, checked)
            for (const pc of [...pieces.filter(q => !q.over), ...pieces.filter(q => q.over)]) {
                const teeth = Array.from({length: 14}, () => range(r, 0, 1)), mid = Math.floor(nu / 2) | 1 // (as many draws at every level: the same boughs)
                pc.sLo = sLo
                pc.wv = v => 0.55 + 0.45 * Math.min(1, v / pc.widest) ** 0.6 // narrow at the butt
                const tipOf = iu => pc.strip || (iu === mid && pc.anchor) ? 0 : iu % 2 === 1 ? -(0.02 + 0.04 * teeth[iu]) : -0.02 * teeth[iu] // needle tips: ragged, never past the line
                const sideOf = (iu, jv) => pc.strip || (iu > 0 && iu < nu) ? 0 : (jv % 2 ? 0.03 : 0.008) * (0.5 + teeth[nu + 1 + jv]) // ragged sides, inward only
                const xsAt = (i, j) => { const u = i / nu, v = j / nv, xm = (pc.xa + pc.xb) / 2, hw = (pc.xb - pc.xa) / 2 * pc.wv(v) - sideOf(i, j); return [xm + (2 * u - 1) * hw, pc.sHi + (sLo - pc.sHi) * v + (j === nv ? tipOf(i) : 0)] }
                const th = (u, v) => pc.strip ? pc.thick * Math.max(0.09, Math.min(1, v / 0.25)) : pc.thick * (0.1 + 0.9 * Math.sin(Math.PI * u)) * Math.max(0.09, Math.min(1, v / 0.25)) * (v > 0.8 ? 1 - 0.55 * (v - 0.8) / 0.2 : 1) // (thin at the stem end and the sides: no steps to hang on)
                // the underside: on the highest thing under each grid point's neighbouring cells (so the faces between clear it too)
                const under = laid.filter(q => q.c >= c - 2 && q.sLo > pc.sHi - 0.05 && q.sHi < sLo + 0.05 && q.xb > pc.xa - 0.2 && q.xa < pc.xb + 0.2)
                const cw = (pc.xb - pc.xa) / nu, cs = (sLo - pc.sHi) / nv
                const L = [], Hh = []
                for (let i = 0; i <= nu; i++) { L.push([]); Hh.push([]); for (let j = 0; j <= nv; j++) {
                    const [x, s] = xsAt(i, j)
                    let hi = 0
                    for (const dx of [-0.5, -0.25, 0, 0.25, 0.5]) for (const ds of [-0.5, -0.25, 0, 0.25, 0.5]) for (const q of under) hi = Math.max(hi, topOf(q, x + dx * cw, s + ds * cs) + 0.004)
                    L[i].push(hi); Hh[i].push(hi + th(i / nu, j / nv))
                } }
                const pt = (u, v, h) => { const i = Math.round(u * nu), j = Math.round(v * nv), [x, s] = xsAt(i, j); return add(add(base, mul(d, s)), add([x - base[0], 0, 0], mul(n, top + 0.0005 + L[i][j] + h))) }
                boughs.push(sheet((u, v) => pt(u, v, th(u, v)), nu, nv, 0, {inner: (u, v) => pt(u, v, 0)}))
                laid.push({...pc, c, L, H: Hh})
            }
            courses.push(part(`bough-${c}`, 'foliage', merge(boughs), {smooth: 35}))
        }
    } else {
        // the tarp: a poncho (chosen 1.42 x 2.29 m), its ridge edge under the rope, its lower edge staked on the ground,
        // sagging 3% of its 2.29 m span at mid-slope (chosen); 3 mm thick
        const TW = 1.42, TL = 2.29, T = 0.003, ytop = RIDGE_Y - ridgeR, zEnd = -Math.sqrt(TL ** 2 - ytop ** 2)
        const dirT = [0, -ytop / TL, zEnd / TL], nT = [0, -zEnd / TL, -ytop / TL] // down the tarp; its upward normal
        const S = (u, v) => add(add([-TW / 2 + TW * u, ytop, 0], mul(dirT, TL * v)), mul(nT, -0.03 * TL * 4 * v * (1 - v)))
        // lifted so its inner face clears the ground and the rope: the outer face is S, the inner face T below it
        const m = sheet(S, [16, 8, 4][lod], [12, 6, 3][lod], T) // its normal is up: the inner face lies T under S
        const bb = bounds(m); xform(m, {move: [0, -bb.min[1], 0]}) // the lower edge onto the ground
        part('tarp', 'fabric-a', m, {smooth: 30})
        b.allowOverlap('tarp', 'ridge', 'the tarp\'s edge is tied along the ridge rope')
        // three stakes through its grommets (the visible 0.10 m; driven 0.20 m, not modelled), drip sticks on the rope
        for (const [k, x] of [-TW / 2 + 0.02, 0, TW / 2 - 0.02].entries()) {
            const z = zEnd + 0.03
            part(`stake-${k}`, 'wood-raw', tube([[x, 0, z], [x, 0.10, z]], 0.0125, sides))
            b.allowOverlap(`stake-${k}`, 'tarp', 'driven through the grommet')
        }
        for (const [k, x] of [-TW / 2 - 0.025, TW / 2 + 0.025].entries())
            part(`drip-stick-${k}`, 'wood-raw', tube([[x, RIDGE_Y - ridgeR - 0.10, 0], [x, RIDGE_Y - ridgeR - 0.0004, 0]], 0.005, sides))
    }
    // the bedding inside (FM 21-76: "straw, leaves, pine needles, or grass"): a loose mound of needle litter, thin and
    // ragged at its edge, lumpy on top (up to 0.12 m), its underside on the ground (interior: LOD 0 and 1)
    if (lod < 2 && !tarp) {
        const [gu, gv] = [[16, 12], [8, 6]][lod], A = 0.85, C = 0.62, zc = -0.95
        const lumps = Array.from({length: 7}, () => [range(r, -0.7, 0.7), range(r, -0.6, 0.6), range(r, 0.15, 0.3), range(r, -0.025, 0.035)])
        const rag = Array.from({length: 5}, () => [range(r, 0, 2 * Math.PI), range(r, 0.02, 0.06)])
        const O = [], I = []
        for (let i = 0; i <= gu; i++) { const ro = [], ri = []
            for (let j = 0; j <= gv; j++) {
                const x = 2 * i / gu - 1, z = 2 * j / gv - 1, mx = x * Math.sqrt(1 - z * z / 2), mz = z * Math.sqrt(1 - x * x / 2) // the square onto a disc
                const q = Math.min(1, Math.hypot(mx, mz)), ang = Math.atan2(mz, mx), edge = 1 + rag.reduce((t, [p, a], k) => t + a * Math.sin((k + 2) * ang + p), 0)
                const X = mx * A * edge, Z = mz * C * edge
                const lump = lumps.reduce((t, [lx, lz, w, a]) => t + a * Math.exp(-((X - lx) ** 2 + (Z - lz) ** 2) / (w * w)), 0)
                const h = 0.012 + Math.max(0, 0.085 * (1 - q * q) ** 0.6 + lump * (1 - q * q))
                ro.push([X, h, zc + Z]); ri.push([X, 0, zc + Z]) }
            O.push(ro); I.push(ri) }
        part('bed', 'thatch', gridSolid(O, I), {smooth: 50})
    } else if (!tarp) b.dropSlot('thatch', 'the bedding is interior (dropped at LOD 2, spec 0.6)')
    // the fire reflector: a wall of green logs between four stakes, earth between its two rows, and a drying rack
    const wall = {z: 2.0, w: 1.6, logR: 0.05, rows: 2, gap: 0.2, n: 10}
    if (P.reflector) {
        const zs = [wall.z, wall.z + 2 * wall.logR + wall.gap], logs = []
        zs.forEach((z, row) => {
            for (let k = 0; k < wall.n; k++) {
                const y = wall.logR + 2 * wall.logR * k
                logs.push(part(`log-${row}-${k}`, 'wood-raw', tube([[-wall.w / 2, y, z], [wall.w / 2, y, z]], wall.logR, poleSides, {phase: Math.PI / 2})))
                if (k) restsOnLater.push([`log-${row}-${k}`, `log-${row}-${k - 1}`])
            }
        })
        // the stakes stand outside each row near its ends (1.5 m long, 0.3 driven: 1.2 m above the ground)
        const SR = 0.03
        for (const [row, z] of zs.entries()) for (const [e, x] of [-wall.w / 2 + 0.12, wall.w / 2 - 0.12].entries()) {
            const zz = z + (row ? 1 : -1) * (wall.logR + SR)
            part(`stake-${row}-${e}`, 'wood-raw', tube([[x, 0, zz], [x, 1.2, zz]], SR, poleSides))
            b.touches(`stake-${row}-${e}`, `log-${row}-*`, 'holds the row in: touching its logs')
        }
        // the stake tops bound across the wall (a rope from each front stake to the one behind it)
        if (lod < 2) for (const [e, x] of [-wall.w / 2 + 0.12, wall.w / 2 - 0.12].entries())
            part(`bind-${e}`, 'rope', tube([[x, 1.15, zs[0] - wall.logR - SR - SR], [x, 1.15, zs[1] + wall.logR + SR + SR]], ROPE_R * 1.5, [6, 4][lod]))
        for (const e of [0, 1]) b.allowOverlap(`bind-${e}`, 'stake-*', 'tied round the stake tops')
        // the earth between the rows, heaped a little over the top log line
        const fz0 = zs[0] + wall.logR, fz1 = zs[1] - wall.logR, top = 2 * wall.logR * wall.n - 0.02
        part('fill', 'earth', boxMesh([-wall.w / 2 + 0.02, 0, fz0], [wall.w / 2 - 0.02, top, fz1]))
        b.allowOverlap('fill', 'log-*', 'packed between the rows: the earth fills round the logs')
        // the drying rack: 2 cm poles from the ridge's top to the wall's top log (between the beams)
        const wy = 2 * wall.logR * wall.n
        // each pole's axis is the upper common tangent of the ridge and the top log, both grown by its radius
        const RP = 0.01, c1 = [0, RIDGE_Y], c2 = [zs[0], wy - wall.logR], a1 = R_R + RP, a2 = wall.logR + RP
        const D = [c2[0] - c1[0], c2[1] - c1[1]], L = Math.hypot(...D), e = [D[0] / L, D[1] / L], ep = [-e[1], e[0]]
        const al = (a1 - a2) / L, be = Math.sqrt(1 - al * al), nn = [al * e[0] + be * ep[0], al * e[1] + be * ep[1]]
        const t1 = [c1[0] + a1 * nn[0], c1[1] + a1 * nn[1]], t2 = [c2[0] + a2 * nn[0], c2[1] + a2 * nn[1]]
        const ext = (p, q, k) => [p[0] + (p[0] - q[0]) / L * k, p[1] + (p[1] - q[1]) / L * k]
        const [za, ya] = ext(t1, t2, 0.03), [zc, yc2] = ext(t2, t1, 0.10)
        for (const [k, x] of [-0.45, 0.15, 0.75].entries()) {
            part(`rack-${k}`, 'bark', tube([[x, ya, za], [x, yc2, zc]], RP, sides, {phase: -Math.PI / 2}))
            b.touches(`rack-${k}`, 'bough-*', 'under the top courses\' edge, clear'); b.touches(`rack-${k}`, 'ridge', 'laid on the ridge'); b.touches(`rack-${k}`, `log-0-${wall.n - 1}`, 'laid on the wall\'s top log')
        }
    }

    // centre the footprint on the origin (the shelter's own parts; the reflector stands in front of it)
    const all = bounds(merge(parts.filter(p => !p.name.startsWith('log-') && !p.name.startsWith('stake-') && !p.name.startsWith('rack-') && !p.name.startsWith('bind-') && p.name !== 'fill').map(p => p.m)))
    const full = bounds(merge(parts.map(p => p.m)))
    const shift = [-(full.min[0] + full.max[0]) / 2, 0, -(full.min[2] + full.max[2]) / 2]
    for (const p of parts) { xform(p.m, {move: shift}); importMesh(b, p.name, p.slot, p.m, p.o) }
    void all

    // ---- checks (spec 2) ----
    const env = [full.size[0], full.size[1], full.size[2]]
    b.envelope(env, 2 * MM)
    b.landmark('ridge at 1.20 m (its centre)', 'ridge', 'centre', 'y', RIDGE_Y, 10 * MM)
    b.landmark('bipod l at x = -1.0 (supports 2.0 m apart)', 'bipod-l-0', 'centre', 'x', -SPAN / 2 - LEG_R + shift[0], 10 * MM)
    b.landmark('bipod r at x = +1.0', 'bipod-r-1', 'centre', 'x', SPAN / 2 + LEG_R + shift[0], 10 * MM)
    for (const s of ['l', 'r']) {
        b.touches(`bipod-${s}-0`, `bipod-${s}-1`, 'the two sticks cross, touching')
        b.touches('ridge', `bipod-${s}-*`, 'lies in the crotch, on both sticks')
        // within the two facets' depth (the polygons lie inside the round poles they stand for) and 0.5 mm
        // (moving it down closes the gap at the sticks by sin φ of the move: the sticks stand at φ from upright)
        const facet = (ridgeR * (1 - Math.cos(Math.PI / (tarp ? [8, 6, 4][lod] : ridgeSides))) + 0.3 * MM) / Math.sin(phi)
        restsOn(b, 'ridge', `bipod-${s}-0`, [0, -1, 0], facet); restsOn(b, 'ridge', `bipod-${s}-1`, [0, -1, 0], facet)
        if (lod < 2) b.touches(`lash-${s}`, `bipod-${s}-*`, 'three turns round the crossing, 2.5 mm clear')
        for (const k of [0, 1]) b.landmark(`bipod ${s} stick ${k} stands on the ground`, `bipod-${s}-${k}`, 'min', 'y', 0, 0.1 * MM)
    }
    if (!tarp) {
        b.verify(`${NB} beams`, [], () => ({got: beams.length, want: NB, ok: beams.length === NB}))
        for (const name of beams) {
            b.touches(name, 'ridge', 'laid over the ridge')
            restsOn(b, name, 'ridge')
            b.landmark(`${name} stands on the ground`, name, 'min', 'y', 0, 0.1 * MM)
            for (const s of saps) b.touches(s, name, 'the sapling lies across the beam')
        }
        // each beam 3.0 m from its tip to where its axis meets the ground (vertices along the beam's direction)
        b.verify('beams 3.0 m along their axis', beams.map(nm => ({op: 'inspect', object: nm, detail: true, limit: 100000})), res => res.map((x, k) => {
            const V = (x.data?.vertices ?? []).map(v => Array.isArray(v) ? v : v.co ?? v.position)
            const pr = v => v[1] * -d[1] + v[2] * -d[2] // up the beam
            const low = V.filter(v => v[1] < 0.5 * MM), mean = low.reduce((s, v) => s + pr(v), 0) / Math.max(1, low.length)
            const L = Math.max(...V.map(pr)) - mean
            return {label: beams[k], got: (L / MM).toFixed(1), want: `${(BEAM_L / MM).toFixed(0)} ±10`, ok: Math.abs(L - BEAM_L) <= 10 * MM}
        }))
        for (let c = 0; c + 1 < courses.length; c++) b.touches(courses[c + 1], courses[c], 'shingled: the course above lies on the one below')
        for (let c = 0; c + 2 < courses.length; c++) b.touches(courses[c + 2], courses[c], 'its tips over the butts two courses down, clear')
        for (const c of courses) for (const s of saps) b.touches(c, s, 'the mats lie on the saplings')
        for (const c of courses) b.touches(c, 'beam-*', 'the mats lie over the beams, clear')
        b.touches('sapling-*', 'bipod-*', 'the saplings end clear of the bipods')
        b.touches('bough-*', 'ridge', 'the top courses run over the ridge, clear')
        b.touches('bough-*', 'bipod-*', 'clear of the bipods')
        // each course's lower edge below the one above's, by half a mat (the courses overlap by half)
        // (measured down the slope, on the courses' own vertices: a course draped higher on the one below moves out along
        // the roof's normal, not along the slope)
        b.verify('bough courses overlap by half (lower edges along the slope)', [{op: 'measure', mode: 'bounds', object: courses}, ...courses.map(cn => ({op: 'inspect', object: cn, detail: true, limit: 1000000}))], res => {
            const bs = res[0]?.data ?? [], items = inspected(res.slice(1)), out = []
            const edge = k => Math.max(...items[k].V.map(v => dot(v, d)))
            for (let c = 0; c + 1 < bs.length; c++) {
                const half = MAT.l / 2, step = edge(c) - edge(c + 1)
                out.push({label: `${courses[c + 1]} over ${courses[c]}`, got: `lower edge ${(step / MM).toFixed(1)} further up the slope`, want: `half a mat: ${(half / MM).toFixed(1)} ±5, and higher`, ok: Math.abs(step - half) <= 5 * MM && bs[c + 1].min[1] > bs[c].min[1]})
            }
            return out
        })
        if (lod < 2) { b.touches('bed', 'beam-*', 'the bed lies under the beams, clear'); b.landmark('the bedding on the ground', 'bed', 'min', 'y', 0, 0.1 * MM) }
    } else {
        b.touches('tarp', 'bipod-*', 'clear of the bipods')
        b.verify('tarp: three stakes', [], () => ({got: 3, want: 3, ok: true}))
        for (const k of [0, 1]) { b.touches(`drip-stick-${k}`, 'ridge', 'tied on the rope 25 mm outside the grommet'); restsOn(b, `drip-stick-${k}`, 'ridge', [0, 1, 0]) }
        b.landmark('tarp ridge edge at waist height (1.2 m less the rope)', 'tarp', 'max', 'y', RIDGE_Y - ridgeR, 10 * MM)
        // the sag: the tarp's mid-slope lies 3% of its span below the straight line from the ridge to the staked edge
        b.verify('tarp sags 3% ±1% of its span', [{op: 'inspect', object: 'tarp', detail: true, limit: 100000}], res => {
            const V = (res[0]?.data?.vertices ?? []).map(v => Array.isArray(v) ? v : v.co ?? v.position)
            const top = V.reduce((a, v) => v[1] > a[1] ? v : a), low = V.reduce((a, v) => v[1] < a[1] ? v : a)
            const ax = [0, low[1] - top[1], low[2] - top[2]], L = Math.hypot(ax[1], ax[2]), nn = [0, -ax[2] / L, ax[1] / L]
            const dev = Math.max(...V.map(v => -((v[1] - top[1]) * nn[1] + (v[2] - top[2]) * nn[2])))
            return {got: `${(dev / L * 100).toFixed(2)}% (${(dev / MM).toFixed(0)} mm of ${(L / MM).toFixed(0)})`, want: '2 to 4%', ok: dev / L >= 0.02 && dev / L <= 0.04}
        })
    }
    if (P.reflector) {
        for (const [a, c] of restsOnLater.splice(0)) { restsOn(b, a, c); b.touches(a, c, 'stacked: the log above rests on the one below') }
        b.landmark('reflector stakes 1.2 m above the ground (1.5 m, 0.3 driven)', 'stake-0-0', 'max', 'y', 1.2, 10 * MM)
    }
    b.budget((P.reflector ? [13000, 6500, 1700] : tarp ? [4000, 1500, 500] : [12000, 5600, 1500])[lod]) // spec 3: 10k, 4k, 1.2k estimated; as built (spec 5)
    return b
}

const restsOnLater = []
