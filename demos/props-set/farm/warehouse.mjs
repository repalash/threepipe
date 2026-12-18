/**
 * A dock-high steel warehouse, a pre-engineered metal building (farm-set.spec.md 1.9): 100 x 150 ft to the steel line,
 * 28 ft eave over the floor, a 1:12 roof (chosen); rigid frames at 25 ft bays (a maker's standard, secondary), Z girts
 * and purlins, PBR panel walls and roof (MBCI: 36 in, 1 1/4 in ribs 12 in o.c.); the floor 48 in over the truck court
 * on an exposed foundation (MHI Dock Planning 101: 48-52 in docks) with six 9 x 10 ft dock doors, one a bay (≥ 12 ft
 * centres), each with two rubber bumpers and a pit leveler with its lip; a flush steel walk door on the back wall with
 * a stair and landing; box gutters.
 *
 * Frame: x along the 150 ft length, z across the 100 ft span, the dock wall (+z); y up from the truck court.
 * The frames are drawn as solid tapered members (not as I sections); their depths are chosen.
 */
import {MM, IN} from '../lib.mjs'
import {FT, PROFILES, profileLine, sheetSection, reliefMode, px, switchAt, Near} from './farm.mjs'
import * as garageDoor from '../garage-door/garage-door.mjs'

export const L = 150 * FT, W = 100 * FT, EAVE = 28 * FT, DOCK = 48 * IN, BAY = 25 * FT, SLOPE = 1 / 12
export const DIAG = 56
const PBR = PROFILES.pbr, t = 0.5 * MM, GIRT = 8 * IN, PURLIN = 8 * IN, FW = 0.2 // girt and purlin depth, frame member width (chosen)
const DD = {w: 9 * FT, h: 10 * FT}

export function buildWarehouse(b) {
    const lod = b.lod, R = new Near(b)
    const mode = lod === 0 ? 'full' : lod === 1 ? 'coarse' : reliefMode(PBR.pitch / px(switchAt(2, DIAG)))
    const xe = L / 2, ze = W / 2, FD = DOCK, Ye = FD + EAVE // the steel line; the floor; the eave (the roof's steel line at the walls)
    const ySL = z => Ye + (ze - Math.abs(z)) * SLOPE // the roof's steel line (the purlins' top)
    const cos = 1 / Math.hypot(1, SLOPE)
    const inner = lod < 2
    const nBay = Math.round(L / BAY), fx = i => -xe + L * i / nBay // frame lines
    const docks = Array.from({length: nBay}, (_, i) => (fx(i) + fx(i + 1)) / 2) // a dock door centred in each bay
    // ---- the base: the foundation walls and the fill under the floor slab, as one block to the floor ----
    R.box('base', 'concrete', [-xe, 0, -ze], [xe, FD, ze])
    // the leveler pits (LOD 0, 1): a 6 x 8 ft deck flush with the floor, its lip folded down over the dock face
    const LV = {w: 6 * FT, d: 8 * FT}
    if (lod < 2) {
        const cuts = docks.map((x, k) => { const c = `pit-${k}`; b.run({op: 'primitive', type: 'cube', name: c, width: LV.w, height: 0.6, depth: LV.d, position: [x, FD - 0.3 + 0.001, ze - LV.d / 2 + 0.001]}); return c })
        b.cut('base', cuts)
        docks.forEach((x, k) => {
            R.box(`leveler-${k}`, 'steel-dark', [x - LV.w / 2 + 0.01, FD - 0.015, ze - LV.d + 0.01], [x + LV.w / 2 - 0.01, FD, ze - 0.02])
            R.box(`leveler-${k}-curb`, 'steel-dark', [x - LV.w / 2 + 0.01, FD - 0.6 + 0.001, ze - LV.d + 0.01], [x + LV.w / 2 - 0.01, FD - 0.015, ze - LV.d + 0.12]) // the deck's rear hinge curb in the pit
            R.box(`leveler-${k}-lip`, 'steel-dark', [x - LV.w / 2 + 0.05, FD - 0.42, ze + 0.001], [x + LV.w / 2 - 0.05, FD - 0.02, ze + 0.016]) // the lip, folded down in front of the dock face
        })
    }
    // bumpers: two a door, 4 1/2 in out from the dock face, 10 x 14 in (chosen)
    docks.forEach((x, k) => { for (const [j, s] of [[0, -1], [1, 1]]) R.box(`bumper-${k}-${j}`, 'rubber', [x + s * (DD.w / 2 + 0.05) - 0.127, FD - 0.06 - 0.356, ze + 0.001], [x + s * (DD.w / 2 + 0.05) + 0.127, FD - 0.06, ze + 4.5 * IN]) })
    // ---- rigid frames: tapered columns at the walls, tapered rafters to the ridge (LOD 0, 1) ----
    const colD = [0.3, 0.75], rafD = [0.75, 0.45] // (chosen) depths at the base / knee, at the knee / ridge
    const zin = ze - GIRT // the columns' outer flange: inside the bypass girts
    if (inner) for (let i = 0; i <= nBay; i++) {
        const x = Math.max(-xe + GIRT + FW / 2, Math.min(xe - GIRT - FW / 2, fx(i))), xa = x - FW / 2, xb = x + FW / 2
        for (const [s, sz] of [['a', 1], ['b', -1]]) {
            const yk = ySL(sz * zin) - PURLIN - rafD[0] // the knee: under the rafter's start
            R.prismX(`col-${i}${s}`, 'steel-dark', [[sz * zin, FD], [sz * zin, yk], [sz * (zin - colD[1]), yk], [sz * (zin - colD[0]), FD]], xa, xb)
            const top = z => ySL(z) - PURLIN // the rafters' top: under the purlins
            R.prismX(`raf-${i}${s}`, 'steel-dark', [[sz * zin, top(zin)], [0, top(0)], [0, top(0) - rafD[1]], [sz * zin, top(zin) - rafD[0]]], xa, xb)
        }
    }
    // ---- girts (8 in, bypass, at 7 ft) and purlins (8 in, 5 ft along the slope) (LOD 0, 1) ----
    const gy = [7, 14, 21].map(f => FD + f * FT)
    const dockSpan = docks.map(x => [x - DD.w / 2 - 0.2, x + DD.w / 2 + 0.2])
    const less = (segs, spans) => spans.reduce((acc, [a, c]) => acc.flatMap(([p, q]) => [[p, Math.min(q, a)], [Math.max(p, c), q]]), segs).filter(([p, q]) => q - p > 0.05)
    const walkX = 30 * FT, WD = {w: 3 * FT, h: 7 * FT} // the walk door on the back wall
    if (inner) {
        for (const [s, sz] of [['f', 1], ['b', -1]]) gy.forEach((y, j) => {
            const spans = sz > 0 ? (y < FD + DD.h + 0.3 ? dockSpan : []) : (y < FD + WD.h + 0.3 ? [[walkX - WD.w / 2 - 0.15, walkX + WD.w / 2 + 0.15]] : [])
            less([[-xe, xe]], spans).forEach(([p, q], k) => R.box(`girt-${s}${j}-${k}`, 'steel-dark', [p, y, sz > 0 ? zin : -ze], [q, y + 0.065, sz > 0 ? ze : -zin]))
        })
        for (const [s, sx] of [['p', 1], ['m', -1]]) gy.forEach((y, j) => R.box(`girt-${s}${j}`, 'steel-dark', [sx > 0 ? xe - GIRT : -xe, y, -zin], [sx > 0 ? xe : -xe + GIRT, y + 0.065, zin]))
        // endwall columns (W8, chosen) at 20 ft between the corners, under the end rafters
        for (const [s, sx] of [['p', 1], ['m', -1]]) for (const [k, z] of [-30, -10, 10, 30].entries()) {
            const zz = z * FT, zo = Math.abs(zz) + 0.1, top = ySL(zo) - PURLIN - rafD[1] - (rafD[0] - rafD[1]) * zo / zin // under the rafter at its lower corner
            R.box(`ecol-${s}${k}`, 'steel-dark', [sx > 0 ? xe - GIRT - 0.2 : -xe + GIRT, FD, zz - 0.1], [sx > 0 ? xe - GIRT : -xe + GIRT + 0.2, top, zz + 0.1])
        }
        const run = zin / cos, np = Math.floor(run / (5 * FT))
        for (const [s, sz] of [['a', 1], ['b', -1]]) for (let i = 0; i <= np; i++) {
            const u = Math.min(i * 5 * FT + 0.1, run - 0.08), z0 = sz * u * cos, z1 = sz * (u + 0.065) * cos
            R.prismX(`purlin-${s}${i}`, 'steel-dark', [[z0, ySL(z0) - PURLIN], [z1, ySL(z1) - PURLIN], [z1, ySL(z1)], [z0, ySL(z0)]], -xe + 0.01, xe - 0.01)
        }
    }
    // ---- walls: PBR panels (ribs vertical) outside the girt line, from 2 in over the foundation up under the roof ----
    const dp = PBR.depth + 2 * t
    const wall = (nm, a0, a1, outer, dir, axis, ytop, cuts) => {
        const sec = sheetSection(profileLine(PBR, a0, a1, mode, dir).map(([u, v]) => [u, outer + dir * t + v]), t, dir)
        if (axis === 'x') b.prismY(nm, 'steel-paint', sec, FD - 2 * IN, ytop); else b.prismY(nm, 'steel-paint', sec.map(([u, v]) => [v, u]), FD - 2 * IN, ytop)
        R.add(nm, axis === 'x' ? [a0, FD - 2 * IN, Math.min(outer, outer + dir * dp)] : [Math.min(outer, outer + dir * dp), FD - 2 * IN, a0], axis === 'x' ? [a1, ytop, Math.max(outer, outer + dir * dp)] : [Math.max(outer, outer + dir * dp), ytop, a1])
        const cs = cuts.map(([c, w, y0, y1], k) => { const n = `${nm}-cut${k}`; b.run({op: 'primitive', type: 'cube', name: n, width: axis === 'x' ? w : 0.4, height: y1 - y0, depth: axis === 'x' ? 0.4 : w, position: axis === 'x' ? [c, (y0 + y1) / 2, outer] : [outer, (y0 + y1) / 2, c]}); return n })
        b.cut(nm, cs)
    }
    wall('wall-f', -xe - dp, xe + dp, ze, 1, 'x', Ye - 5 * MM, docks.map(x => [x, DD.w, FD - 0.1, FD + DD.h]))
    wall('wall-b', -xe - dp, xe + dp, -ze, -1, 'x', Ye - 5 * MM, [[walkX, WD.w + 0.1, FD - 0.1, FD + WD.h + 0.05]]) // the opening for the door and its frame
    for (const [s, sx] of [['p', 1], ['m', -1]]) {
        const nm = `wall-${s}`
        wall(nm, -ze, ze, sx * xe, sx, 'z', ySL(0), [])
        const cuts = [-1, 1].map(sd => { const c = `${nm}-rake${sd > 0 ? 'r' : 'l'}`; b.run({op: 'primitive', type: 'cube', name: c, width: 2, height: 20, depth: W + 4, position: [sx * xe, 10, 0]}); b.run({op: 'transform', object: c, angle: sd * Math.atan(SLOPE), axis: 'x', pivot: [0, 0, 0]}); b.run({op: 'transform', object: c, move: [0, ySL(0) - 1 * MM, 0]}); return c })
        b.cut(nm, cuts)
    }
    docks.forEach((x, k) => b.opening(`dock door ${k}: 9 x 10 ft`, 'wall-f', [x - DD.w / 2, FD, ze - 0.05], [x + DD.w / 2, FD + DD.h, ze + 0.05], 'z'))
    // ---- the roof: PBR, ribs down the slope, drawn level and laid on it (baked); ridge cap, eave gutters, rake and corner trim ----
    for (const [s, sz] of [['a', 1], ['b', -1]]) {
        const nm = `roof-${s}`, len = (ze + dp + 0.08) / cos
        const sec = sheetSection(profileLine(PBR, -xe - dp - 0.05, xe + dp + 0.05, mode, 1), t, 1).map(([u, v]) => [u, ySL(0) + t + v])
        b.prismZ(nm, 'steel-galv', sec, sz > 0 ? 0 : -len, sz > 0 ? len : 0)
        b.run({op: 'transform', object: nm, angle: sz * Math.atan(SLOPE), axis: 'x', pivot: [0, ySL(0), 0]}); b.run({op: 'applyTransform', object: nm})
        R.add(nm, [-xe - 0.2, ySL(ze + 0.1) - 0.01, sz > 0 ? 0 : -ze - 0.2], [xe + 0.2, ySL(0) + dp + 0.01, sz > 0 ? ze + 0.2 : 0])
    }
    const yRt = z => ySL(z) + dp + 2 * MM
    R.prismX('ridge-cap', 'trim', [[-0.3, yRt(0.3)], [0, yRt(0)], [0.3, yRt(0.3)], [0.3, yRt(0.3) + 2 * MM], [0, yRt(0) + 2 * MM], [-0.3, yRt(0.3) + 2 * MM]], -xe - dp - 0.05, xe + dp + 0.05)
    for (const [s, sz] of [['a', 1], ['b', -1]]) { // box gutters on the eaves (chosen 6 x 6 in), the roof's edge over them
        const z0 = ze + dp + 0.08, yg = ySL(z0) - 0.02
        R.box(`gutter-${s}`, 'trim', [-xe - dp - 0.05, yg - 0.15, sz > 0 ? ze + dp + 0.005 : -z0 - 0.07], [xe + dp + 0.05, yg, sz > 0 ? z0 + 0.07 : -ze - dp - 0.005])
    }
    for (const [g, sx] of [['p', 1], ['m', -1]]) for (const [k, sz] of [['a', 1], ['b', -1]]) {
        const top = z => ySL(z) + dp + 4 * MM, zz = [0, sz * (ze + dp + 0.08)]
        R.prismX(`rake-${g}${k}`, 'trim', [[zz[0], top(zz[0])], [zz[1], top(zz[1])], [zz[1], top(zz[1]) - 0.25], [zz[0], top(zz[0]) - 0.25]], sx > 0 ? xe + dp + 0.05 : -xe - dp - 0.075, sx > 0 ? xe + dp + 0.075 : -xe - dp - 0.05)
    }
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const n = `corner-${sx > 0 ? 'p' : 'm'}${sz > 0 ? 'f' : 'b'}`, xc = sx * (xe + dp), zc = sz * (ze + dp)
        R.box(n, 'trim', [Math.min(xc, xc + sx * 0.02), FD - 2 * IN, Math.min(zc - sz * 0.1, zc + sz * 0.02)], [Math.max(xc, xc + sx * 0.02), Ye - 0.2, Math.max(zc - sz * 0.1, zc + sz * 0.02)])
    }
    // ---- dock door framing (jambs and a header, C8 in the girt depth) and the sectional doors (9 x 10 ft) ----
    docks.forEach((x, k) => {
        if (inner) {
            R.box(`jamb-${k}a`, 'steel-dark', [x - DD.w / 2 - 0.065, FD, zin], [x - DD.w / 2, FD + DD.h + 0.2, ze])
            R.box(`jamb-${k}b`, 'steel-dark', [x + DD.w / 2, FD, zin], [x + DD.w / 2 + 0.065, FD + DD.h + 0.2, ze])
            R.box(`header-${k}`, 'steel-dark', [x - DD.w / 2, FD + DD.h, zin], [x + DD.w / 2, FD + DD.h + 0.2, ze])
        }
        b.place(garageDoor, `dock-${k}`, {move: [x, FD, zin], params: {width: DD.w, height: DD.h, open: b.params.open ?? 0, ceiling: ySL(zin - DD.h - 0.4) - PURLIN - 0.02 - FD, place: true}})
        R.group(`dock-${k}/*`, [x - DD.w / 2 - 0.1, FD - 0.01, zin - DD.h - 0.5], [x + DD.w / 2 + 0.1, Ye, zin + 0.01])
    })
    // ---- the walk door on the back wall: a frame, a flush steel leaf on hinges (it opens out), a stair and landing ----
    const zb = -ze - dp // the panel's crest
    R.box('wd-frame-l', 'paint-white', [walkX - WD.w / 2 - 0.05, FD, zb - 0.01], [walkX - WD.w / 2, FD + WD.h + 0.05, -zin])
    R.box('wd-frame-r', 'paint-white', [walkX + WD.w / 2, FD, zb - 0.01], [walkX + WD.w / 2 + 0.05, FD + WD.h + 0.05, -zin])
    R.box('wd-frame-h', 'paint-white', [walkX - WD.w / 2, FD + WD.h, zb - 0.01], [walkX + WD.w / 2, FD + WD.h + 0.05, -zin])
    R.box('wd-leaf', 'paint-white', [walkX - WD.w / 2 + 0.003, FD + 0.01, zb - 0.01], [walkX + WD.w / 2 - 0.003, FD + WD.h - 0.003, zb + 0.035])
    b.moves('wd-leaf', [walkX - WD.w / 2, 0, zb - 0.01], 'y', [45, 90]) // it swings out (-z) on its -x edge
    const nS = Math.round(FD / 0.19), rS = FD / nS, rn = 0.28, LZ = [zb - 0.012 - 1.5, zb - 0.012] // OSHA stairs: ≤ 9.5 in risers (chosen 0.2 m), 11 in treads
    R.box('wd-landing', 'steel-galv', [walkX - 0.9, FD - 0.05, LZ[0]], [walkX + 0.9, FD, LZ[1]])
    const xs0 = walkX + 0.9, xs1 = xs0 + (nS - 1) * rn // the flight runs down along +x from the landing
    for (let i = 1; i < nS; i++) R.box(`wd-tread-${i}`, 'steel-galv', [xs0 + (nS - 1 - i) * rn, i * rS - 0.04, LZ[0] + 0.3], [xs0 + (nS - i) * rn, i * rS, LZ[1] - 0.15])
    for (const [k, z0] of [['a', LZ[0] + 0.25], ['b', LZ[1] - 0.15]]) R.prismZ(`wd-stringer-${k}`, 'steel-galv', [[xs0, FD - 0.05], [xs0, FD - 0.25], [xs1 + rn, 0], [xs1 + rn, 0.2]], z0, z0 + 0.05)
    for (const [k, [x, z]] of [[walkX - 0.85, LZ[0] + 0.05], [walkX + 0.85, LZ[0] + 0.05]].entries()) R.box(`wd-post-${k}`, 'steel-galv', [x - 0.05, 0, z - 0.05], [x + 0.05, FD - 0.05, z + 0.05])
    if (lod === 0) { // join the rows of the frame and the treads
        for (const g of ['girt-', 'purlin-', 'col-', 'raf-', 'ecol-', 'bumper-', 'wd-tread-']) R.join(`${g}all`.replace('-all', 's'), b.objects.filter(n => n.startsWith(g)))
    }
    R.allPairs('where two parts\' boxes overlap they may only touch (real intersection)')
    return {xe, ze, FD, Ye, ySL, docks, zin}
}
