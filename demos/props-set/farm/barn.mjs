/**
 * The gambrel barn (farm-set.spec.md 1.1): braced rafters 2 ft o.c. after USDA/CES plan 6411 (36 ft span: lower rafter
 * rise 9'10" over a run of 6'10 1/2", upper rafter rise 4'6 1/4" over 11'1 1/4", both 2x8 x 12'0", a 2x4 x 9'0" brace
 * 4'6" each side of the break, plywood gussets), springing from a loft floor on 10 ft stud walls on a concrete
 * foundation; vertical 1x12 boards with 1x3 battens, painted; ag-panel roof on 2x4 purlins 2 ft o.c. (plan 6411 note 23);
 * a sliding door pair in each gable, a hay door under a hood with a hay track in the front gable, a kit walk door in a
 * sidewall, four-light windows.
 *
 * Frame: x across the 36 ft width, z along the 60 ft length, the front gable (+z), y up from the grade.
 * Checks: rows of members are joined into one object each (studs of a wall, purlins of a plane), then every pair of parts
 * whose boxes overlap is intersected for real (Near.allPairs): any shared volume fails.
 */
import {MM, IN} from '../lib.mjs'
import {FT, PROFILES, profileLine, sheetSection, reliefMode, px, switchAt, Near} from './farm.mjs'
import {DOOR} from '../kit/kit.mjs'
import * as kitDoor from '../door/door.mjs'
import * as barnDoor from '../barn-door/barn-door.mjs'

const T2 = 1.5 * IN, W4 = 3.5 * IN, W6 = 5.5 * IN, W8 = 7.25 * IN, W10 = 9.25 * IN, B1 = 0.75 * IN
const AG = PROFILES.ag, t = 0.5 * MM
export const SPAN = 36 * FT, LEN = 60 * FT, WALL = 10 * FT, FOUND = 8 * IN
export const LOWER = {rise: 118 * IN, run: 82.5 * IN}, UPPER = {rise: 54.25 * IN, run: 133.25 * IN} // plan 6411, 36 ft
export const DIAG = 24.3
const SLIDER = {w: 12 * FT, h: 9 * FT}, HAY = {w: 8 * FT, h: 8 * FT, sill: 0.3}, HOOD = 4 * FT, WIN = {w: 30 * IN, h: 30 * IN, sill: 4 * FT}

/** where the line through p along d meets the line through q along e (2D) */
function meet(p, d, q, e) { const den = d[0] * e[1] - d[1] * e[0], s = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den; return [p[0] + s * d[0], p[1] + s * d[1]] }
const sub = (a, c) => [a[0] - c[0], a[1] - c[1]], add = (a, c) => [a[0] + c[0], a[1] + c[1]], mul = (a, s) => [a[0] * s, a[1] * s]
const unit = a => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l] }
const inward = (d, side) => side > 0 ? [-d[1], d[0]] : [d[1], -d[0]] // the normal into the roof's space
/** a run [p, q] less the spans [a, c] it crosses */
const less = (segs, spans) => spans.reduce((acc, [a, c]) => acc.flatMap(([p, q]) => [[p, Math.min(q, a)], [Math.max(p, c), q]]), segs).filter(([p, q]) => q - p > 0.05)

export function buildBarn(b) {
    const lod = b.lod, R = new Near(b)
    const mode = lod === 0 ? 'full' : lod === 1 ? 'coarse' : reliefMode(AG.pitch / px(switchAt(2, DIAG)))
    const X = SPAN / 2, Z = LEN / 2
    const yS = FOUND + T2, Yp = FOUND + WALL, Yj = Yp + W10, Yf = Yj + B1 // sill top, plate top, joist top, loft floor top
    const frames = Math.round(LEN / (2 * FT)) // 30 spaces: 31 frames
    const zf = i => -Z + T2 / 2 + (LEN - T2) * i / frames // the frames' centres, the end ones flush with the gables
    const inner = lod < 2 // the structure inside goes at LOD 2 (spec 0.6), but for the end frames that carry the gables
    const small = lod === 0 // studs, nailers, sills, plates, braces, gable studs: 38 mm wide, under a pixel (63 mm) at the LOD 1 distance (spec section 3)

    // ---- the rafter outlines (outer line, plan 6411) and their inner lines, per side ----
    const P0 = s => [s * X, Yf], P1 = s => [s * (X - LOWER.run), Yf + LOWER.rise], P2 = [0, Yf + LOWER.rise + UPPER.rise]
    const geo = s => {
        const dL = unit(sub(P1(s), P0(s))), dU = unit(sub(P2, P1(s))), nL = inward(dL, s), nU = inward(dU, s)
        const Lp = add(P0(s), mul(nL, W8)), Up = add(P1(s), mul(nU, W8))
        return {dL, dU, nL, nU, I1: meet(Lp, dL, Up, dU), I0: meet(Lp, dL, [0, Yf], [1, 0]), I2: meet(Up, dU, [0, 0], [0, 1])}
    }
    const G = {1: geo(1), [-1]: geo(-1)}
    // the roof steel's back: the outer line pushed out by a purlin (1 1/2 in; at LOD 2 the purlins are gone)
    const outer = (s, pl) => { const g = G[s], d = pl === 'L' ? g.dL : g.dU, n = mul(inward(d, s), -1), o = pl === 'L' ? P0(s) : P1(s); return {p: add(o, mul(n, T2)), d, n} } // at LOD 2 too (the purlins are gone, the steel stays put: same bounds)

    // ---- the openings ----
    const opens = {r: [{kind: 'walk', c: 6 * FT, w: DOOR.ro[0], bot: FOUND, top: FOUND + DOOR.ro[1]}],
        f: [{kind: 'slider', c: 0, w: SLIDER.w, bot: FOUND, top: FOUND + SLIDER.h}], b: [{kind: 'slider', c: 0, w: SLIDER.w, bot: FOUND, top: FOUND + SLIDER.h}]}
    const winC = [-20, -12, -4, 4, 12, 20].map(f => f * FT + FT) // between studs
    for (const s of ['l', 'r']) opens[s] = [...(opens[s] ?? []), ...winC.filter(c => !(opens[s] ?? []).some(o => Math.abs(o.c - c) < 4 * FT)).map(c => ({kind: 'window', c, w: WIN.w + T2, bot: yS + WIN.sill, top: yS + WIN.sill + WIN.h + T2}))]
    const doorSpans = s => (opens[s] ?? []).filter(o => o.kind !== 'window').map(o => [o.c - o.w / 2 - T2, o.c + o.w / 2 + T2]) // the jambs stand on the foundation
    const headH = o => o.kind === 'window' ? W6 : W8 // doubled 2x6 over a window, doubled 2x8 over a door

    // ---- foundation, slab, sills (cut at the doors) ----
    R.box('found-l', 'concrete', [-X, 0, -Z], [-X + 8 * IN, FOUND, Z]); R.box('found-r', 'concrete', [X - 8 * IN, 0, -Z], [X, FOUND, Z])
    R.box('found-f', 'concrete', [-X + 8 * IN, 0, Z - 8 * IN], [X - 8 * IN, FOUND, Z]); R.box('found-b', 'concrete', [-X + 8 * IN, 0, -Z], [X - 8 * IN, FOUND, -Z + 8 * IN])
    R.box('slab', 'concrete', [-X + 8 * IN, 0, -Z + 8 * IN], [X - 8 * IN, FOUND, Z - 8 * IN])
    if (small) {
        for (const [s, sx] of [['l', -1], ['r', 1]]) less([[-Z, Z]], doorSpans(s)).forEach(([p, q], j) => { const n = `sill-${s}${j}`; R.board(n, 'wood-raw', [sx > 0 ? X - W8 : -X, FOUND, p], [sx > 0 ? X : -X + W8, yS, q], {round: 0}); b.contact(n, `found-${s}`) })
        for (const [s, sz] of [['f', 1], ['b', -1]]) less([[-X + W8, X - W8]], doorSpans(s)).forEach(([p, q], j) => { const n = `sill-${s}${j}`; R.board(n, 'wood-raw', [p, FOUND, sz > 0 ? Z - W8 : -Z], [q, yS, sz > 0 ? Z : -Z + W8], {round: 0}); b.contact(n, `found-${s}`) })
    }

    // ---- stud walls (2x6, 24 in o.c.) with their openings framed: jambs, a header, a sill; studs cut round them ----
    const wallDef = {l: {axis: 'z', fix: [-X, -X + W6], a: [-Z + W6, Z - W6]}, r: {axis: 'z', fix: [X - W6, X], a: [-Z + W6, Z - W6]},
        f: {axis: 'x', fix: [Z - W6, Z], a: [-X + W6, X - W6]}, b: {axis: 'x', fix: [-Z, -Z + W6], a: [-X + W6, X - W6]}}
    const member = (n, wd, a0, a1, y0, y1) => {
        if (y1 - y0 < 0.05) return null
        if (wd.axis === 'z') return R.board(n, 'wood-raw', [wd.fix[0], y0, a0], [wd.fix[1], y1, a1], {round: 0})
        return R.board(n, 'wood-raw', [a0, y0, wd.fix[0]], [a1, y1, wd.fix[1]], {round: 0})
    }
    if (small) for (const [s, wd] of Object.entries(wallDef)) {
        const ops = opens[s] ?? []
        for (let a = wd.a[0], i = 0; a < wd.a[1] - T2 - 0.05; a += 2 * FT, i++) {
            const o = ops.find(o => a + T2 > o.c - o.w / 2 - T2 && a < o.c + o.w / 2 + T2)
            if (!o) { member(`stud-${s}${i}`, wd, a, a + T2, yS, Yp - 2 * T2); continue }
            if (o.kind === 'window') member(`stud-${s}${i}-lo`, wd, a, a + T2, yS, o.bot - T2)
            member(`stud-${s}${i}-hi`, wd, a, a + T2, o.top + headH(o), Yp - 2 * T2)
        }
        member(`stud-${s}-end`, wd, wd.a[1] - T2, wd.a[1], yS, Yp - 2 * T2)
        for (const [k, o] of ops.entries()) {
            const x0 = o.c - o.w / 2, x1 = o.c + o.w / 2, yb = o.kind === 'window' ? yS : o.bot
            member(`jamb-${s}${k}a`, wd, x0 - T2, x0, yb, o.top); member(`jamb-${s}${k}b`, wd, x1, x1 + T2, yb, o.top)
            member(`head-${s}${k}`, wd, x0 - T2, x1 + T2, o.top, o.top + headH(o))
            if (o.kind === 'window') member(`wsill-${s}${k}`, wd, x0, x1, o.bot - T2, o.bot)
        }
        R.board(`plate-${s}`, 'wood-raw', wd.axis === 'z' ? [wd.fix[0], Yp - 2 * T2, -Z] : [-X + W6, Yp - 2 * T2, wd.fix[0]], wd.axis === 'z' ? [wd.fix[1], Yp, Z] : [X - W6, Yp, wd.fix[1]], {round: 0})
    }

    // ---- the loft floor: beams on posts, joists 2 ft o.c. (under each frame), boards ----
    if (inner) {
        for (const [k, x] of [['a', -6 * FT], ['b', 6 * FT]]) {
            R.board(`beam-${k}`, 'wood-raw', [x - 2.25 * IN, Yp - W10, -Z + W6], [x + 2.25 * IN, Yp, Z - W6], {round: 0})
            for (const [i, z] of [-24, -12, 0, 12, 24].entries()) { const n = `post-${k}${i}`; R.board(n, 'wood-raw', [x - 2.75 * IN, FOUND, z * FT - 2.75 * IN], [x + 2.75 * IN, Yp - W10, z * FT + 2.75 * IN], {round: 0}); b.contact(n, 'slab'); b.contact(`beam-${k}`, n) }
        }
        for (let i = 0; i <= frames; i++) { const z = zf(i); R.board(`joist-${i}`, 'wood-raw', [-X, Yp, z - T2 / 2], [X, Yj, z + T2 / 2], {round: 0}) }
    }
    R.box('loft-floor', 'wood-raw', [-X, Yj, -Z], [X, Yf, Z])

    // ---- braced rafters: lower and upper 2x8 per side, a 2x4 brace across the break, a hip gusset (LOD 0) ----
    const frameIdx = inner ? [...Array(frames + 1).keys()] : [0, frames]
    for (const i of frameIdx) {
        const z = zf(i), za = z - T2 / 2, zb = z + T2 / 2
        for (const s of [1, -1]) {
            const k = s > 0 ? 'r' : 'l', g = G[s]
            R.prismZ(`raf-${i}-${k}lo`, 'wood-raw', [P0(s), P1(s), g.I1, g.I0], za, zb)
            R.prismZ(`raf-${i}-${k}up`, 'wood-raw', [P1(s), P2, g.I2, g.I1], za, zb)
            if (small && i > 0 && i < frames) { // the brace (not in the end frames: the gable framing braces them): from the lower rafter's inner face 4'6" below the break to the upper's 4'6" above it
                const A = add(g.I1, mul(g.dL, -54 * IN)), C = add(g.I1, mul(g.dU, 54 * IN)), d = unit(sub(C, A)), n = [-d[1] * W4 / 2, d[0] * W4 / 2]
                const cutL = p => meet(p, d, g.I0, g.dL), cutU = p => meet(p, d, g.I1, g.dU)
                R.prismZ(`brace-${i}-${k}`, 'wood-raw', [cutL(add(A, n)), cutU(add(C, n)), cutU(sub(C, n)), cutL(sub(A, n))], za, zb)
            }
            if (lod === 0) { // the hip gusset (1/2 in plywood) on the frame's inner face
                const gu = [add(P1(s), mul(g.dL, -0.45)), add(P1(s), mul(sub(g.I1, P1(s)), 0.02)), add(P1(s), mul(g.dU, 0.45)), add(add(P1(s), mul(g.dU, 0.45)), mul(g.nU, W8 * 0.9)), g.I1, add(add(P1(s), mul(g.dL, -0.45)), mul(g.nL, W8 * 0.9))]
                const gz = i === frames ? [za - 0.5 * IN, za] : [zb, zb + 0.5 * IN]
                R.prismZ(`gusset-${i}-${k}`, 'wood-raw', gu, gz[0], gz[1])
            }
        }
    }

    // ---- gable framing over the loft floor: studs up to the end rafters' inner line, round the hay door ----
    const innerY = (s, x) => {
        const g = G[s], xa = Math.abs(x)
        if (xa >= Math.abs(g.I1[0])) return g.I0[1] + (g.I1[1] - g.I0[1]) * (Math.abs(g.I0[0]) - xa) / (Math.abs(g.I0[0]) - Math.abs(g.I1[0]))
        return g.I1[1] + (g.I2[1] - g.I1[1]) * (Math.abs(g.I1[0]) - xa) / Math.abs(g.I1[0])
    }
    const hay = {x0: -HAY.w / 2, x1: HAY.w / 2, y0: Yf + HAY.sill, y1: Yf + HAY.sill + HAY.h}
    if (small) for (const [s, sz] of [['f', 1], ['b', -1]]) {
        const zr = sz > 0 ? [Z - W6, Z] : [-Z, -Z + W6] // in the end frame's plane, under its rafters
        for (let x = -X + 2 * FT; x < X - 2 * FT + 1e-6; x += 2 * FT) {
            if (Math.abs(x) < 0.3) continue // the hay track runs through the gable's centre
            const xa = x - T2 / 2, xb = x + T2 / 2, top = sx => innerY(sx >= 0 ? 1 : -1, sx)
            const inHay = s === 'f' && xb > hay.x0 - T2 && xa < hay.x1 + T2
            R.prismZ(`gstud-${s}${Math.round(x / FT)}`, 'wood-raw', [[xa, inHay ? hay.y1 + W6 : Yf], [xb, inHay ? hay.y1 + W6 : Yf], [xb, top(xb) - 2 * MM], [xa, top(xa) - 2 * MM]], zr[0], zr[1])
        }
        if (s === 'f') { // the hay door's framing
            R.board('hay-jamb-a', 'wood-raw', [hay.x0 - T2, Yf, zr[0]], [hay.x0, hay.y1, zr[1]], {round: 0}); R.board('hay-jamb-b', 'wood-raw', [hay.x1, Yf, zr[0]], [hay.x1 + T2, hay.y1, zr[1]], {round: 0})
            R.board('hay-head', 'wood-raw', [hay.x0 - T2, hay.y1, zr[0]], [hay.x1 + T2, hay.y1 + W6, zr[1]], {round: 0})
            R.board('hay-sill', 'wood-raw', [hay.x0, hay.y0 - T2, zr[0]], [hay.x1, hay.y0, zr[1]], {round: 0})
        }
    }

    // ---- nailers (2x4 flat, 2 ft apart up the walls) outside the studs ----
    const halfAt = y => y <= Yf + LOWER.rise ? X - (y - Yf) * LOWER.run / LOWER.rise : Math.max(0, Math.abs(P1(1)[0]) - (y - Yf - LOWER.rise) * UPPER.run / UPPER.rise) // the gable's outer line
    const trackY = [G[1].I2[1] - 0.12, G[1].I2[1] + 0.01] // the hay track through the front gable
    if (small) for (const [s, sg, axis] of [['l', -1, 'x'], ['r', 1, 'x'], ['f', 1, 'z'], ['b', -1, 'z']]) {
        const half = axis === 'x' ? Z + T2 : X - W6
        for (let y = yS + 2 * FT, i = 0; y < (axis === 'x' ? Yf - 0.2 : Yf + LOWER.rise + UPPER.rise); y += 2 * FT, i++) {
            const yt = y + W4, span = axis === 'z' && yt > Yp ? Math.min(half, halfAt(yt) - 0.03) : half
            if (span < 0.2) continue
            const spans = (opens[s] ?? []).filter(o => yt > o.bot - T2 && y < o.top + headH(o)).map(o => [o.c - o.w / 2 - T2, o.c + o.w / 2 + T2])
            if (s === 'f' && yt > hay.y0 - T2 && y < hay.y1 + W6) spans.push([hay.x0 - T2, hay.x1 + T2])
            if (s === 'f' && yt > trackY[0] && y < trackY[1]) spans.push([-0.05, 0.05])
            less([[-span, span]], spans).forEach(([p, q], j) => {
                const n = `nailer-${s}${i}-${j}`, o0 = sg * (axis === 'x' ? X : Z), o1 = o0 + sg * T2
                if (axis === 'x') R.board(n, 'wood-raw', [Math.min(o0, o1), y, p], [Math.max(o0, o1), y + W4, q], {round: 0})
                else R.board(n, 'wood-raw', [p, y, Math.min(o0, o1)], [q, y + W4, Math.max(o0, o1)], {round: 0})
            })
        }
    }

    // ---- boards: one sheet per wall (1x12 boards butted; the battens cover the joints), cut for the openings ----
    const gTop = x => { const xa = Math.abs(x); return (xa >= Math.abs(P1(1)[0]) ? Yf + LOWER.rise * (X - xa) / LOWER.run : Yf + LOWER.rise + UPPER.rise * (Math.abs(P1(1)[0]) - xa) / UPPER.run) - 5 * MM }
    const yBot = FOUND - 2 * IN // the boards lap 2 in over the foundation
    const cutBox = (name, mn, mx) => { b.run({op: 'primitive', type: 'cube', name, width: mx[0] - mn[0], height: mx[1] - mn[1], depth: mx[2] - mn[2], position: mn.map((v, i) => (v + mx[i]) / 2)}); return name }
    for (const [s, sg] of [['l', -1], ['r', 1]]) {
        const xs = [sg * (X + T2), sg * (X + T2 + B1)], n = `boards-${s}`
        R.box(n, 'barn-paint', [Math.min(...xs), yBot, -Z - T2 - B1], [Math.max(...xs), Yf - 30 * MM, Z + T2 + B1])
        b.cut(n, (opens[s] ?? []).map((o, k) => cutBox(`${n}-cut${k}`, [sg * X - 0.2, o.kind === 'window' ? o.bot : yBot - 0.01, o.c - o.w / 2], [sg * X + 0.3, o.top, o.c + o.w / 2])))
    }
    for (const [s, sz] of [['f', 1], ['b', -1]]) {
        const XX = X + T2, n = `boards-${s}` // between the side boards
        const poly = [[-XX, yBot], [XX, yBot], [XX, Yf - 30 * MM], [X, gTop(X)], [P1(1)[0], gTop(P1(1)[0])], [0, gTop(0)], [P1(-1)[0], gTop(P1(-1)[0])], [-X, gTop(-X)], [-XX, Yf - 30 * MM]]
        R.prismZ(n, 'barn-paint', poly, sz > 0 ? Z + T2 : -Z - T2 - B1, sz > 0 ? Z + T2 + B1 : -Z - T2)
        const cuts = (opens[s] ?? []).map((o, k) => cutBox(`${n}-cut${k}`, [o.c - o.w / 2, yBot - 0.01, sz * Z - 0.2], [o.c + o.w / 2, o.top, sz * Z + 0.3]))
        if (s === 'f') cuts.push(cutBox('boards-f-hay', [hay.x0, hay.y0, Z - 0.2], [hay.x1, hay.y1, Z + 0.3]), cutBox('boards-f-track', [-0.04, trackY[0], Z - 0.2], [0.04, trackY[1], Z + 0.3]))
        b.cut(n, cuts)
    }
    b.opening('the sliding door\'s opening, 12 x 9 ft (front gable)', 'boards-f', [-SLIDER.w / 2, yBot, Z + T2 - 0.01], [SLIDER.w / 2, opens.f[0].top, Z + T2 + B1 + 0.01], 'z')
    b.opening('the hay door\'s opening, 8 x 8 ft', 'boards-f', [hay.x0, hay.y0, Z + T2 - 0.01], [hay.x1, hay.y1, Z + T2 + B1 + 0.01], 'z')

    // ---- battens over the joints, 12 in o.c., cut round the openings (LOD 0, 1) ----
    if (lod < 2) {
        for (const [s, sg] of [['l', -1], ['r', 1]]) {
            const xs = [sg * (X + T2 + B1), sg * (X + T2 + 2 * B1)]
            for (let z = -Z + 6 * IN, i = 0; z < Z - 3 * IN; z += FT, i++) {
                const spans = (opens[s] ?? []).filter(o => z + 1.25 * IN > o.c - o.w / 2 - 0.05 && z - 1.25 * IN < o.c + o.w / 2 + 0.05).map(o => [o.kind === 'window' ? o.bot - 0.05 : yBot - 1, o.top + 0.05])
                less([[yBot, Yf - 70 * MM]], spans).forEach(([p, q], j) => R.box(`batten-${s}${i}-${j}`, 'barn-paint', [Math.min(...xs), p, z - 1.25 * IN], [Math.max(...xs), q, z + 1.25 * IN]))
            }
        }
        for (const [s, sz] of [['f', 1], ['b', -1]]) {
            const zs = [sz * (Z + T2 + B1), sz * (Z + T2 + 2 * B1)]
            for (let x = -X + 6 * IN, i = 0; x < X - 3 * IN; x += FT, i++) {
                const top = Math.min(gTop(x - 1.25 * IN), gTop(x + 1.25 * IN)) - 40 * MM
                const spans = (opens[s] ?? []).filter(o => x + 1.25 * IN > o.c - o.w / 2 - 0.05 && x - 1.25 * IN < o.c + o.w / 2 + 0.05).map(o => [yBot - 1, o.top + 0.25])
                if (s === 'f' && x + 1.25 * IN > hay.x0 - 0.05 && x - 1.25 * IN < hay.x1 + 0.05) spans.push([hay.y0 - 0.05, hay.y1 + 0.05])
                if (s === 'f' && Math.abs(x) < 0.08) spans.push([trackY[0] - 0.03, trackY[1] + 0.03])
                less([[yBot, top]], spans).forEach(([p, q], j) => R.box(`batten-${s}${i}-${j}`, 'barn-paint', [x - 1.25 * IN, p, Math.min(...zs)], [x + 1.25 * IN, q, Math.max(...zs)]))
            }
        }
    }
    // corner boards (white), one on each face of a corner
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const n = `corner-${sx > 0 ? 'r' : 'l'}${sz > 0 ? 'f' : 'b'}`, x0 = sx * (X + T2 + B1), z0 = sz * (Z + T2 + B1)
        const xa = [x0, x0 + sx * 2 * B1], za = [z0 - sz * 5.5 * IN, z0], xb = [x0 + sx * 2 * B1, x0 - sx * 5.5 * IN], zb = [z0, z0 + sz * 2 * B1]
        R.box(`${n}a`, 'trim', [Math.min(...xa), yBot, Math.min(...za)], [Math.max(...xa), Yf - 70 * MM, Math.max(...za)])
        R.box(`${n}b`, 'trim', [Math.min(...xb), yBot, Math.min(...zb)], [Math.max(...xb), Yf - 70 * MM, Math.max(...zb)])
    }

    // ---- purlins (2x4 flat, 2 ft apart along each slope) and the roof steel ----
    const zr0 = -Z - T2 - 2 * B1 - 0.10, zr1 = Z + T2 + 2 * B1 + 0.10 // the roof overhangs the gables by about 100 mm
    for (const s of [1, -1]) for (const pl of ['L', 'U']) {
        const k = `${s > 0 ? 'r' : 'l'}${pl}`, a = pl === 'L' ? P0(s) : P1(s), c = pl === 'L' ? P1(s) : P2
        const d = unit(sub(c, a)), len = Math.hypot(...sub(c, a)), n = mul(inward(d, s), -1)
        if (lod < 2) for (let u = 0.05, i = 0; u < len - 0.05; u += 2 * FT, i++) {
            const u0 = Math.min(u, len - W4 - 0.03), p0 = add(a, mul(d, u0)), p1 = add(a, mul(d, u0 + W4))
            R.prismZ(`purlin-${k}${i}`, 'wood-raw', [p0, p1, add(p1, mul(n, T2)), add(p0, mul(n, T2))], zr0, zr1)
        }
        // the steel: drawn level along x, ribs up (+y), the profile across z; turned so its +y points out of the roof
        const o = outer(s, pl), L0 = pl === 'L' ? -0.12 : 0 // the lower sheet runs 120 mm past the foot (a drip edge)
        const dd = s > 0 ? mul(o.d, -1) : o.d, st = s > 0 ? add(o.p, mul(o.d, len)) : add(o.p, mul(o.d, L0)), lenS = len - L0
        const sec = sheetSection(profileLine(AG, zr0 - 0.02, zr1 + 0.02, mode, 1), t, 1).map(([u, v]) => [u, v + t])
        const nm = `roof-${k}`
        b.prismX(nm, 'steel-galv', sec, 0, lenS)
        b.run({op: 'transform', object: nm, angle: Math.atan2(dd[1], dd[0]), axis: 'z', pivot: [0, 0, 0]})
        b.run({op: 'transform', object: nm, move: [st[0], st[1], 0]}); b.run({op: 'applyTransform', object: nm}) // baked: the export's join misplaces turned objects
        const e2 = add(st, mul(dd, lenS)), ex = mul(o.n, AG.depth + 2 * t), pts = [st, e2, add(st, ex), add(e2, ex)]
        R.add(nm, [Math.min(...pts.map(p => p[0])) - 0.002, Math.min(...pts.map(p => p[1])) - 0.002, zr0 - 0.02], [Math.max(...pts.map(p => p[0])) + 0.002, Math.max(...pts.map(p => p[1])) + 0.002, zr1 + 0.02])
    }
    // caps over the ridge and the breaks: a bent sheet resting on the crests (white)
    const crest = (s, pl, u) => { const o = outer(s, pl); return add(add(o.p, mul(o.d, u)), mul(o.n, AG.depth + 2 * t + 1.5 * MM)) }
    const capSec = (pa, pm, pb) => [pa, pm, pb, add(pb, [0, 2 * MM]), add(pm, [0, 2 * MM]), add(pa, [0, 2 * MM])]
    const lenU = Math.hypot(...sub(P2, P1(1))), lenL = Math.hypot(...sub(P1(1), P0(1)))
    const capR = crest(1, 'U', lenU - 0.25), capL = crest(-1, 'U', lenU - 0.25), capM = meet(capR, unit(sub(crest(1, 'U', lenU), capR)), capL, unit(sub(crest(-1, 'U', lenU), capL))) // where the two crest lines meet
    R.prismZ('ridge-cap', 'trim', capSec(capL, capM, capR), zr0 - 0.02, zr1 + 0.02)
    for (const s of [1, -1]) {
        const a = crest(s, 'L', lenL - 0.2), c = crest(s, 'U', 0.2), m2 = meet(a, unit(sub(crest(s, 'L', lenL), a)), c, unit(sub(crest(s, 'U', 0), c)))
        R.prismZ(`break-cap-${s > 0 ? 'r' : 'l'}`, 'trim', capSec(a, m2, c), zr0 - 0.02, zr1 + 0.02)
    }
    return {X, Z, Yf, Yp, yS, P0, P1, P2, G, hay, opens, innerY, zr1, outer, R, frames, capSec, capL, capM, capR, trackY}
}

/** the barn's products and the hood: the sliding doors, the walk door, windows, the hay door, the hood and hay track */
export function barnProducts(b, g) {
    const lod = b.lod, R = g.R, {X, Z, hay} = g
    const crestZ = Z + T2 + 2 * B1 // the battens' face on the gables
    b.place(barnDoor, 'slider-f', {move: [0, FOUND, crestZ], params: {width: SLIDER.w, height: SLIDER.h, place: true}})
    b.place(barnDoor, 'slider-b', {rotY: 2, move: [0, FOUND, -crestZ], params: {width: SLIDER.w, height: SLIDER.h, place: true}})
    R.group('slider-f/*', [-2 * SLIDER.w - 0.4, 0, crestZ - 0.001], [2 * SLIDER.w + 0.4, SLIDER.h + 0.8, crestZ + 0.4])
    R.group('slider-b/*', [-2 * SLIDER.w - 0.4, 0, -crestZ - 0.4], [2 * SLIDER.w + 0.4, SLIDER.h + 0.8, -crestZ + 0.001])
    // the kit walk door in the right sidewall: its brickmould on the battens
    const cx = X + T2 + 2 * B1
    b.place(kitDoor, 'walk', {rotY: 1, move: [cx - 0.1, FOUND, 6 * FT]})
    R.group('walk/*', [cx - 1.2, 0, 6 * FT - DOOR.ro[0] / 2 - 0.06], [cx + 0.06, FOUND + DOOR.ro[1] + 0.1, 6 * FT + DOOR.ro[0] / 2 + 0.06])
    // four-light windows: a white frame, the glass, a muntin cross (LOD 0, 1)
    for (const s of ['l', 'r']) for (const [k, o] of (g.opens[s] ?? []).entries()) {
        if (o.kind !== 'window') continue
        const sg = s === 'r' ? 1 : -1, pre = `win-${s}${k}`, F = 50 * MM, xo = sg * (X + T2 + 2 * B1)
        const xr = [Math.min(sg * (X - W6), xo), Math.max(sg * (X - W6), xo)], z0 = o.c - o.w / 2 + T2 / 2, z1 = o.c + o.w / 2 - T2 / 2, y0 = o.bot, y1 = o.top - T2
        R.box(`${pre}-fb`, 'trim', [xr[0], y0, z0], [xr[1], y0 + F, z1]); R.box(`${pre}-ft`, 'trim', [xr[0], y1 - F, z0], [xr[1], y1, z1])
        R.box(`${pre}-fl`, 'trim', [xr[0], y0 + F, z0], [xr[1], y1 - F, z0 + F]); R.box(`${pre}-fr`, 'trim', [xr[0], y0 + F, z1 - F], [xr[1], y1 - F, z1])
        const gx = sg * (X + T2), gl = [Math.min(gx, gx - sg * 6 * MM), Math.max(gx, gx - sg * 6 * MM)]
        R.box(`${pre}-glass`, 'glass', [gl[0], y0 + F, z0 + F], [gl[1], y1 - F, z1 - F])
        if (lod < 2) {
            const mz = (z0 + z1) / 2, my = (y0 + y1) / 2, mx = [Math.min(gx, gx + sg * 20 * MM), Math.max(gx, gx + sg * 20 * MM)]
            R.box(`${pre}-mv`, 'trim', [mx[0], y0 + F, mz - 12 * MM], [mx[1], y1 - F, mz + 12 * MM])
            R.box(`${pre}-mh1`, 'trim', [mx[0], my - 12 * MM, z0 + F], [mx[1], my + 12 * MM, mz - 12 * MM]); R.box(`${pre}-mh2`, 'trim', [mx[0], my - 12 * MM, mz + 12 * MM], [mx[1], my + 12 * MM, z1 - F])
        }
    }
    // the hay door: two leaves on strap hinges at the jambs' outer edges, opening out
    const hz = Z + T2 + 2 * B1 // on the battens' face
    for (const [k, sx] of [['l', -1], ['r', 1]]) {
        const leaf = `hay-leaf-${k}`, xa = sx > 0 ? 0.003 : hay.x0 - 0.05, xb = sx > 0 ? hay.x1 + 0.05 : -0.003
        R.box(leaf, 'barn-paint', [xa, hay.y0 - 0.05, hz], [xb, hay.y1 + 0.05, hz + B1])
        const kids = []
        for (const [m, y0, y1] of [['t', hay.y1 + 0.05 - W6, hay.y1 + 0.05], ['b', hay.y0 - 0.05, hay.y0 - 0.05 + W6]]) { const n = `${leaf}-${m}`; R.box(n, 'trim', [xa, y0, hz + B1], [xb, y1, hz + 2 * B1]); b.contact(n, leaf, 'z'); kids.push(n) }
        if (lod < 2) {
            const n = `${leaf}-brace`, yl = hay.y0 - 0.05 + W6, yh = hay.y1 + 0.05 - W6, bw = 0.2
            const p = sx > 0 ? [[xa, yl], [xa + bw, yl], [xb, yh - bw], [xb, yh]] : [[xb, yl], [xb - bw, yl], [xa, yh - bw], [xa, yh]]
            R.prismZ(n, 'trim', p, hz + B1, hz + 2 * B1); b.contact(n, leaf, 'z'); kids.push(n)
        }
        for (const n of kids) b.attach(n, leaf)
        b.moves(leaf, [sx > 0 ? xb : xa, 0, hz + 2 * B1], 'y', sx > 0 ? [45, 90, 150] : [-45, -90, -150]) // both swing out (+z)
    }
    // the hood: the upper roof carried 4 ft out at the peak, 3 m wide, on two outriggers; its cap; the hay track and trolley
    const W = 1.5, z0 = g.zr1 + 0.02, z1 = Z + HOOD // from the main sheets' end
    for (const [k, s] of [['r', 1], ['l', -1]]) {
        const oo = g.outer(s, 'U'), lenU = Math.hypot(...sub(g.P2, g.P1(s))), top = add(oo.p, mul(oo.d, lenU)), dd = s > 0 ? mul(oo.d, -1) : oo.d
        const lenS = W / Math.abs(oo.d[0]), st = s > 0 ? top : add(top, mul(oo.d, -lenS))
        const sec = sheetSection(profileLine(AG, z0, z1, lod === 2 ? 'flat' : lod === 1 ? 'coarse' : 'full', 1), t, 1).map(([u, v]) => [u, v + t])
        const nm = `hood-${k}`
        b.prismX(nm, 'steel-galv', sec, 0, lenS)
        b.run({op: 'transform', object: nm, angle: Math.atan2(dd[1], dd[0]), axis: 'z', pivot: [0, 0, 0]})
        b.run({op: 'transform', object: nm, move: [st[0], st[1], 0]}); b.run({op: 'applyTransform', object: nm})
        const e2 = add(st, mul(dd, lenS)), ex = mul(oo.n, AG.depth + 2 * t), pts = [st, e2, add(st, ex), add(e2, ex)]
        R.add(nm, [Math.min(...pts.map(p => p[0])) - 0.002, Math.min(...pts.map(p => p[1])) - 0.002, z0], [Math.max(...pts.map(p => p[0])) + 0.002, Math.max(...pts.map(p => p[1])) + 0.002, z1])
        // an outrigger (2x8) under the plane, from the gable's battens out to the hood's front
        const xo = s * (W - 0.2), yt = Math.min(...[xo - T2 / 2, xo + T2 / 2].map(x => st[1] + (x - st[0]) * dd[1] / dd[0])) - 1 * MM
        R.board(`hood-beam-${k}`, 'wood-raw', [xo - T2 / 2, yt - W8, crestZ], [xo + T2 / 2, yt, z1], {round: 0})
    }
    R.prismZ('hood-cap', 'trim', g.capSec(g.capL, g.capM, g.capR), g.zr1 + 0.02, z1)
    const I2 = g.G[1].I2
    b.part('hay-track', 'steel-dark', 'profile/section', {shape: 'i-beam', size: 'IPE 100', length: (z1 - 0.05) - (Z - 3)}, {position: [0, I2[1] - 0.013 - 0.05, Z - 3], rotation: [Math.PI / 2, 0, 0]})
    R.add('hay-track', [-0.028, I2[1] - 0.113, Z - 3], [0.028, I2[1] - 0.013, z1 - 0.05])
    if (lod === 0) R.box('hay-trolley', 'steel-dark', [-0.06, I2[1] - 0.24, Z + 0.6], [0.06, I2[1] - 0.113, Z + 0.9])

    // rake boards (white) along the gables' roof edges, over the purlins' and sheets' ends, mitred where they meet;
    // the front gable's stop short of the hood, which has its own at its front
    const top = T2 + AG.depth + 2 * t + 3 * MM, RK = 0.2
    const chain = (nm, pts, za, zb) => {
        const segs = pts.slice(1).map((c, k) => { const a = pts[k], d = unit(sub(c, a)); let n = [-d[1], d[0]]; const m = mul(add(a, c), 0.5); if (n[0] * m[0] + n[1] * (m[1] - g.Yf) < 0) n = mul(n, -1); return {a, c, d, n} })
        const at = (k, h, end) => { // the offset point at vertex k (0..segs.length), h out from the line, mitred between segments
            const sA = segs[Math.max(0, k - 1)], sB = segs[Math.min(segs.length - 1, k)]
            if (k === 0) return add(sB.a, mul(sB.n, h)); if (k === segs.length) return add(sA.c, mul(sA.n, h))
            return meet(add(sA.a, mul(sA.n, h)), sA.d, add(sB.a, mul(sB.n, h)), sB.d)
        }
        segs.forEach((sg, k) => R.prismZ(`${nm}-${k}`, 'trim', [at(k, top), at(k + 1, top), at(k + 1, top - RK), at(k, top - RK)], za, zb))
    }
    const P = g.P0, hoodPt = s => { const d = unit(sub(g.P2, g.P1(s))); return add(g.P1(s), mul(d, (Math.abs(g.P1(s)[0]) - (W + 0.05)) / Math.abs(d[0]))) }
    chain('rake-b', [P(-1), g.P1(-1), g.P2, g.P1(1), P(1)], -g.zr1 - 0.045, -g.zr1 - 0.02)
    chain('rake-fl', [P(-1), g.P1(-1), hoodPt(-1)], g.zr1 + 0.02, g.zr1 + 0.045); chain('rake-fr', [hoodPt(1), g.P1(1), P(1)], g.zr1 + 0.02, g.zr1 + 0.045)
    const hp = s => { const d = unit(sub(g.P2, g.P1(s))); return add(g.P2, mul(d, -(W + 0.05) / Math.abs(d[0]))) }
    chain('rake-hood', [hp(-1), g.P2, hp(1)], z1, z1 + 0.025)
    // ---- one object per row of members, then every pair of parts whose boxes overlap is intersected for real ----
    const J = (name, pre) => R.join(name, b.objects.filter(n => n.startsWith(pre)))
    for (const s of ['l', 'r', 'f', 'b']) { J(`studs-${s}`, `stud-${s}`); J(`nailers-${s}`, `nailer-${s}`); J(`battens-${s}`, `batten-${s}`) }
    J('joists', 'joist-'); J('braces', 'brace-'); J('gussets', 'gusset-'); J('gstuds-f', 'gstud-f'); J('gstuds-b', 'gstud-b')
    R.join('rafters-lo', b.objects.filter(n => /^raf-\d+-[lr]lo$/.test(n))); R.join('rafters-up', b.objects.filter(n => /^raf-\d+-[lr]up$/.test(n)))
    for (const pl of ['rL', 'rU', 'lL', 'lU']) J(`purlins-${pl}`, `purlin-${pl}`)
    for (const w of new Set(b.objects.filter(n => n.startsWith('win-')).map(n => n.split('-').slice(0, 2).join('-')))) R.join(`${w}-frame`, b.objects.filter(n => n.startsWith(`${w}-`) && !n.endsWith('glass')))
    R.allPairs('where two parts\' boxes overlap they may only touch (real intersection)')
}
