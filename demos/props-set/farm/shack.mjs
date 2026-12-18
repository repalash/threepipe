/**
 * The movable shed (farm-set.spec.md 1.4), after USDA/CES plan 6099 (West Virginia, 1970): 12 x 12 ft on two 4x4 x 13 ft
 * skids, 2x4 joists 2 ft o.c., 3/4 in plywood floor, 2x4 stud walls, a single-slope roof of 2x4 x 13'3" rafters with
 * 3/8 in plywood and roll roofing, a 4'0" x 6'9" door in the end wall, the front's upper bay open behind a top-hung flap.
 * Variant corrugated: galvanized corrugated sheet for the siding and the roof (the plan allows sheet metal siding).
 *
 * Frame: x across the 12 ft front, z front (+z, the tall wall) to back, y up from the ground under the skids.
 * Heights (my reading of the end framing, spec 1.4): the front wall's top 8'5" and the back's 7'5" over the skids' top.
 */
import {MM, IN} from '../lib.mjs'
import {FT, PROFILES, profileLine, sheetSection, reliefMode, px, switchAt} from './farm.mjs'

const S4 = 3.5 * IN, J = [1.5 * IN, 3.5 * IN], PLY = 0.75 * IN, SID = 3 / 8 * IN, SHEATH = 3 / 8 * IN
const ROLL = [2 * MM, 17 * IN] // (chosen) roll roofing thickness and exposure
export const W = 12 * FT, DP = 12 * FT, SKID = 13 * FT
export const DIAG = 6.1 // m, for the LOD rule (spec section 3)

export function buildShack(b, {corrugated = false} = {}) {
    const lod = b.lod
    const xw = W / 2, zf = DP / 2, zb = -DP / 2
    const ySk = S4, yJ = ySk + J[1], yF = yJ + PLY, yP = yF + J[0] // skid top, joist top, floor top, bottom plate top
    const Yf = ySk + 101 * IN, Yb = ySk + 89 * IN // the front and back walls' tops (8'5" and 7'5" over the skids)
    const k = (Yf - Yb) / (zf - S4 - zb) // the rafters' underside: over the front plate's inner corner and the back plate's outer one
    const yu = z => Yb + k * (z - zb)
    const cos = 1 / Math.hypot(1, k), dv = S4 / cos // a 2x4 on edge, measured vertically
    const run = 13.25 * FT * cos, ov = (run - DP) / 2 // the rafters' horizontal run and the overhang each end
    const z0r = zb - ov, z1r = zf + ov
    const corr = PROFILES.corrugated
    const mode = lod === 0 ? 'full' : lod === 1 ? 'coarse' : reliefMode(corr.pitch / px(switchAt(2, DIAG))) // 1.4 px at LOD 2: flat

    // ---- skids, joists, floor ----
    for (const [s, sx] of [['l', -1], ['r', 1]]) b.board(`skid-${s}`, 'wood-raw', [sx > 0 ? xw - S4 : -xw, 0, -SKID / 2], [sx > 0 ? xw : -xw + S4, ySk, SKID / 2])
    const nJ = 7
    for (let i = 0; i < nJ; i++) {
        const z = zb + J[0] / 2 + (DP - J[0]) * i / (nJ - 1), n = `joist-${i}`
        b.board(n, 'wood-raw', [-xw, ySk, z - J[0] / 2], [xw, yJ, z + J[0] / 2])
        b.contact(n, 'skid-l'); b.contact(n, 'skid-r')
    }
    b.box('floor', 'wood-raw', [-xw, yJ, zb], [xw, yF, zf])
    for (let i = 0; i < nJ; i++) b.contact('floor', `joist-${i}`)

    // ---- walls: plates and studs (2 ft o.c.); front: jambs and a header round the 6 ft opening, a sill at 4 ft ----
    const inner = lod < 2 // the wall framing inside is gone at LOD 2 (spec 0.6: interior framing); the top plates and rakes stay under the rafters
    const plate = (n, mn, mx) => { b.board(n, 'wood-raw', mn, mx); return n }
    if (inner) {
        plate('plate-f', [-xw, yF, zf - S4], [xw, yP, zf]); plate('plate-b', [-xw, yF, zb], [xw, yP, zb + S4])
        plate('plate-l', [-xw, yF, zb + S4], [-xw + S4, yP, zf - S4]); plate('plate-r', [xw - S4, yF, zb + S4], [xw, yP, zf - S4])
        for (const n of ['plate-f', 'plate-b', 'plate-l', 'plate-r']) b.contact(n, 'floor')
        for (const s of ['l', 'r']) for (const fb of ['f', 'b']) b.touches(`plate-${s}`, `plate-${fb}`, 'butted at the corner')
    }
    plate('top-f', [-xw, Yf - J[0], zf - S4], [xw, Yf, zf]); plate('top-b', [-xw, Yb - J[0], zb], [xw, Yb, zb + S4])
    const studs = []
    const stud = (n, x, z0, z1, y1) => { if (!inner) return n; b.board(n, 'wood-raw', [x - J[0] / 2, yP, z0], [x + J[0] / 2, y1, z1]); b.contact(n, z0 > 0 ? 'plate-f' : 'plate-b'); studs.push(n); return n }
    const winX = 3 * FT, yW0 = yF + 4 * FT, yW1 = yW0 + 2.5 * FT // the front opening (6'0" bay, chosen 2'6" high)
    const fx = [-xw + J[0] / 2, -xw + 1.5 * J[0], -5 * FT, -winX - J[0] / 2, winX + J[0] / 2, 5 * FT, xw - 1.5 * J[0], xw - J[0] / 2]
    fx.forEach((x, i) => { const n = stud(`stud-f${i}`, x, zf - S4, zf, Yf - J[0]); if (inner) b.contact('top-f', n) })
    const bxs = [-xw + J[0] / 2, -xw + 1.5 * J[0], ...[-4, -2, 0, 2, 4].map(f => f * FT), xw - 1.5 * J[0], xw - J[0] / 2]
    bxs.forEach((x, i) => { const n = stud(`stud-b${i}`, x, zb, zb + S4, Yb - J[0]); if (inner) b.contact('top-b', n) })
    if (inner) {
    b.board('header-f', 'wood-raw', [-winX, yW1, zf - S4], [winX, yW1 + J[1], zf]); b.contact('header-f', 'stud-f3', 'x'); b.contact('stud-f4', 'header-f', 'x') // a doubled 2x4 on edge, drawn as one
    b.board('sill-f', 'wood-raw', [-winX, yW0 - J[0], zf - S4], [winX, yW0, zf]); b.contact('sill-f', 'stud-f3', 'x'); b.contact('stud-f4', 'sill-f', 'x')
    for (const [i, x] of [[0, -FT], [1, FT]]) { const n = `cripple-${i}`; b.board(n, 'wood-raw', [x - J[0] / 2, yP, zf - S4], [x + J[0] / 2, yW0 - J[0], zf]); b.contact(n, 'plate-f'); b.contact('sill-f', n) }
    for (let i = 0; i < 2; i++) b.board(`cripple-h${i}`, 'wood-raw', [(i ? 1 : -1) * FT - J[0] / 2, yW1 + J[1], zf - S4], [(i ? 1 : -1) * FT + J[0] / 2, Yf - J[0], zf]), b.contact(`cripple-h${i}`, 'header-f'), b.contact('top-f', `cripple-h${i}`)
    }
    // end walls: a raking top plate under the end rafter, studs with sloped tops; the door (4'0" x 6'9") in the right wall
    const zi0 = zb + S4, zi1 = zf - S4, rake = J[0] / cos
    for (const [s, sx] of [['l', -1], ['r', 1]]) {
        const x0 = sx > 0 ? xw - S4 : -xw, x1 = sx > 0 ? xw : -xw + S4
        b.prismX(`rake-${s}`, 'wood-raw', [[zi0, yu(zi0) - rake], [zi1, yu(zi1) - rake], [zi1, yu(zi1)], [zi0, yu(zi0)]], x0, x1)
        b.touches(`rake-${s}`, 'top-f', 'meets the front plate'); b.touches(`rake-${s}`, 'top-b', 'meets the back plate')
        const zs = sx > 0 ? [-2 * FT - J[0] / 2, -2 * FT - 1.5 * J[0], 2 * FT + J[0] / 2, 2 * FT + 1.5 * J[0], -4 * FT, 4 * FT] : [-4, -2, 0, 2, 4].map(f => f * FT)
        if (inner) zs.forEach((z, i) => {
            const n = `stud-${s}${i}`, za = z - J[0] / 2, zc = z + J[0] / 2
            b.prismX(n, 'wood-raw', [[za, yP], [zc, yP], [zc, yu(zc) - rake], [za, yu(za) - rake]], x0, x1)
            b.contact(n, `plate-${s}`); b.touches(n, `rake-${s}`, 'cut to the rake'); studs.push(n)
        })
        if (sx > 0 && inner) { b.board('header-r', 'wood-raw', [x0, yF + 6.75 * FT, -2 * FT], [x1, yF + 6.75 * FT + J[1], 2 * FT]); b.contact('header-r', 'stud-r0', 'z'); b.contact('stud-r2', 'header-r', 'z') }
    }

    // ---- rafters, sheathing, roofing ----
    const nR = 7
    for (let i = 0; i < nR; i++) {
        const x = -xw + J[0] / 2 + (W - J[0]) * i / (nR - 1), n = `rafter-${i}`
        b.prismX(n, 'wood-raw', [[z0r, yu(z0r)], [z1r, yu(z1r)], [z1r, yu(z1r) + dv], [z0r, yu(z0r) + dv]], x - J[0] / 2, x + J[0] / 2)
        b.touches(n, 'top-f', 'on the front plate'); b.touches(n, 'top-b', 'on the back plate')
        if (i === 0 || i === nR - 1) b.touches(n, `rake-${i ? 'r' : 'l'}`, 'on the end wall\'s rake')
    }
    const xr = xw + SID // the roof covers the end siding
    const yt = z => yu(z) + dv // the rafters' top
    b.prismX('sheathing', 'wood-raw', [[z0r, yt(z0r)], [z1r, yt(z1r)], [z1r, yt(z1r) + SHEATH / cos], [z0r, yt(z0r) + SHEATH / cos]], -xr, xr)
    for (let i = 0; i < nR; i++) b.touches('sheathing', `rafter-${i}`, 'nailed to the rafters')
    const ys = z => yt(z) + SHEATH / cos // the sheathing's top
    if (!corrugated) {
        // roll roofing in courses from the eave (back, low) up, each lapping the one below: a step at each course
        const pts = [[z0r, ys(z0r)], [z1r, ys(z1r)]]
        const L = (z1r - z0r) / cos, n = lod === 0 ? Math.ceil(L / ROLL[1]) : 1, dz = (z1r - z0r) / n
        for (let i = 0; i < n; i++) { const za = z1r - i * dz, zc = z1r - (i + 1) * dz; pts.push([za, ys(za) + ROLL[0] * (lod === 0 ? 2 : 1) / cos], [zc, ys(zc) + ROLL[0] / cos]) }
        b.prismX('roofing', 'shingle', pts, -xr, xr)
        b.touches('roofing', 'sheathing', 'on the sheathing')
    } else {
        // corrugated sheet, its ribs down the slope: drawn flat along z, then laid on the slope
        // corrugated sheet, its ribs down the slope: drawn level along z through the pivot, then turned onto the slope
        const t = 0.5 * MM, sec = sheetSection(profileLine(corr, -xr, xr, mode), t, 1).map(([u, v]) => [u, ys(0) + t + v])
        b.prismZ('roofing', 'steel-galv', sec, (z0r - 0.02) / cos, (z1r + 0.02) / cos)
        b.run({op: 'transform', object: 'roofing', angle: -Math.atan(k), axis: 'x', pivot: [0, ys(0), 0]}); b.run({op: 'applyTransform', object: 'roofing'})
        b.touches('roofing', 'sheathing', 'on the sheathing')
    }

    // ---- siding: plywood with its sheet joints, or corrugated sheet; cut for the door and the front opening ----
    const wallTop = z => yt(z) // the end siding runs up to the rafters' top
    const sidings = []
    const sheetFront = (n, z, dir, top, openings) => {
        if (!corrugated) b.box(n, 'wood-raw', [-xw, ySk, dir > 0 ? z : z - SID], [xw, top, dir > 0 ? z + SID : z])
        else {
            const line = profileLine(corr, -xw, xw, mode, dir).map(([u, v]) => [u, z + dir * 0.5 * MM + v]) // the back on the studs at z
            b.prismY(n, 'steel-galv', sheetSection(line, 0.5 * MM, dir), ySk, top)
        }
        sidings.push(n)
        return n
    }
    sheetFront('siding-f', zf, 1, Yf); sheetFront('siding-b', zb, -1, yu(zb - SID - (corrugated ? corr.depth + 1 * MM : 0)) - 0.1 * MM) // the back sheet stops under the rafters
    for (const [s, sx] of [['l', -1], ['r', 1]]) {
        const n = `siding-${s}`, xa = sx > 0 ? xw : -xw - SID
        if (!corrugated) b.prismX(n, 'wood-raw', [[zb - SID, ySk], [zf + SID, ySk], [zf + SID, wallTop(zf + SID)], [zb - SID, wallTop(zb - SID)]], xa, xa + SID)
        else {
            const za = zb - corr.depth - 1 * MM, zc = zf + corr.depth + 1 * MM // over the front and back sheets' edges
            const line = profileLine(corr, za, zc, mode, sx).map(([u, v]) => [u, sx * xw + sx * 0.5 * MM + v]) // [z, x]
            b.prismY(n, 'steel-galv', sheetSection(line, 0.5 * MM, sx).map(([z, x]) => [x, z]), ySk, wallTop(zc) + 0.01)
            const c = `${n}-rake-cut`
            b.prismX(c, null, [[za - 0.1, wallTop(za - 0.1)], [zc + 0.1, wallTop(zc + 0.1)], [zc + 0.1, 4], [za - 0.1, 4]], -xw - 0.2, xw + 0.2)
            b.cut(n, [c])
        }
        sidings.push(n)
    }
    // openings: the door in the right end wall, the front's upper bay
    const cut = (obj, name, mn, mx) => { b.run({op: 'primitive', type: 'cube', name, width: mx[0] - mn[0], height: mx[1] - mn[1], depth: mx[2] - mn[2], position: mn.map((v, i) => (v + mx[i]) / 2)}); b.cut(obj, [name]) }
    const door = [[-2 * FT, yF], [2 * FT, yF + 6.75 * FT]] // z, y
    cut('siding-r', 'cut-door', [xw - 0.1, door[0][1], door[0][0]], [xw + 0.1, door[1][1], door[1][0]])
    cut('siding-f', 'cut-window', [-winX, yW0, zf - 0.1], [winX, yW1, zf + 0.1])
    b.opening('door 4\'0" x 6\'9" in the end siding', 'siding-r', [xw - 0.05, door[0][1], door[0][0]], [xw + 0.05, door[1][1], door[1][0]], 'x')
    b.opening('the front opening, 6\'0" x 2\'6"', 'siding-f', [-winX, yW0, zf - 0.05], [winX, yW1, zf + 0.05], 'z')
    if (!corrugated && lod === 0) { // 4 x 8 ft sheet joints as 3 mm grooves
        const g = []
        for (const x of [-2 * FT, 2 * FT]) { const n = `siding-f-joint${g.length}`; b.run({op: 'primitive', type: 'cube', name: n, width: 3 * MM, height: Yf - ySk + 0.02, depth: 4 * MM, position: [x, (Yf + ySk) / 2, zf + SID]}); g.push(n) }
        b.cut('siding-f', g)
    }
    for (const n of sidings) for (const s of [...studs, 'plate-f', 'plate-b', 'plate-l', 'plate-r', 'floor', 'top-f', 'top-b', 'rake-l', 'rake-r', 'header-f', 'sill-f', 'header-r']) if (b.objects.includes(s)) b.touches(n, s, 'nailed to the framing')
    for (const n of sidings) for (const j of ['joist-0', `joist-${nJ - 1}`, 'skid-l', 'skid-r']) b.touches(n, j, 'covers the rim')
    for (const a of ['siding-l', 'siding-r']) for (const c of ['siding-f', 'siding-b']) b.touches(a, c, 'lapped at the corner')
    for (let i = 0; i < nR; i++) for (const n of ['siding-l', 'siding-r', 'siding-f', 'siding-b']) b.touches(`rafter-${i}`, n, 'the end rafter is cased by the end siding')
    b.touches('sheathing', 'siding-*', 'the end siding runs up under the roof'); b.touches('roofing', 'siding-*', 'over the siding')
    // the sloped roof's boxes overlap the framing under it: real intersections
    for (const f of ['stud-*', 'cripple-*', 'top-*', 'rake-*', 'header-*']) for (const r of ['rafter-*', 'sheathing', 'roofing']) b.touches(f, r, 'under the roof (the rafters sit on the plates)')
    b.touches('sheathing', 'roofing', 'the roofing on the sheathing'); b.touches('rafter-*', 'roofing', 'under the sheathing'); b.touches('rake-r', 'header-r', 'the header under the rake')

    // ---- the door (hinged on its back edge, opens out) and the flap over the front opening (hung from its top) ----
    const dz0 = door[0][0] - 25 * MM, dz1 = door[1][0] + 25 * MM, dy0 = door[0][1] - 10 * MM, dy1 = door[1][1] + 25 * MM
    const xs = xw + (corrugated ? 0.5 * MM + corr.depth : SID) // on the siding's crest
    b.box('door', 'wood-raw', [xs, dy0, dz0], [xs + PLY, dy1, dz1])
    const dk = []
    const frame = (n, mn, mx) => { b.board(n, 'wood-raw', mn, mx); b.contact(n, 'door', 'x'); dk.push(n) }
    const F4 = 3.5 * IN, xa = xs + PLY, xb = xa + 0.75 * IN
    frame('door-rail-t', [xa, dy1 - F4, dz0], [xb, dy1, dz1]); frame('door-rail-b', [xa, dy0, dz0], [xb, dy0 + F4, dz1])
    frame('door-stile-a', [xa, dy0 + F4, dz0], [xb, dy1 - F4, dz0 + F4]); frame('door-stile-b', [xa, dy0 + F4, dz1 - F4], [xb, dy1 - F4, dz1])
    for (const r of ['t', 'b']) for (const s of ['a', 'b']) b.touches(`door-rail-${r}`, `door-stile-${s}`, 'butted')
    if (lod === 2) b.dropSlot('steel-dark', 'strap hinges 40 mm wide: under a pixel (47 mm) at the LOD 2 distance (55 m)')
    if (lod < 2) for (const [i, y] of [[0, dy0 + 0.3], [1, dy1 - 0.3]]) {
        const h = `door-hinge-${i}`
        b.box(h, 'steel-dark', [xb, y - 0.02, dz0 - 0.002], [xb + 4 * MM, y + 0.02, dz0 + 0.40]); b.contact(h, 'door-stile-a', 'x'); b.touches(h, `door-rail-${i ? 't' : 'b'}`, 'over the rail'); dk.push(h)
    }
    if (lod === 0) { b.box('door-hasp', 'steel-dark', [xb, yF + 1.0, dz1 - 0.12], [xb + 6 * MM, yF + 1.12, dz1 - 0.03]); b.contact('door-hasp', 'door-stile-b', 'x'); dk.push('door-hasp') }
    for (const n of dk) b.attach(n, 'door')
    b.moves('door', [xb, 0, dz0], 'y', [30, 60, 90, 110]) // strap hinges: the pivot on the frame's face, so it swings past 90°
    const zs = zf + (corrugated ? 0.5 * MM + corr.depth : SID)
    const fl = [-winX - 25 * MM, yW0 - 25 * MM, winX + 25 * MM, yW1 + 25 * MM]
    b.box('flap', 'wood-raw', [fl[0], fl[1], zs], [fl[2], fl[3], zs + PLY])
    const fk = []
    const fz = [zs + PLY, zs + PLY + 0.75 * IN]
    for (const [n, mn, mx] of [['flap-rail-t', [fl[0], fl[3] - F4, fz[0]], [fl[2], fl[3], fz[1]]], ['flap-rail-b', [fl[0], fl[1], fz[0]], [fl[2], fl[1] + F4, fz[1]]],
        ['flap-stile-a', [fl[0], fl[1] + F4, fz[0]], [fl[0] + F4, fl[3] - F4, fz[1]]], ['flap-stile-b', [fl[2] - F4, fl[1] + F4, fz[0]], [fl[2], fl[3] - F4, fz[1]]]]) {
        b.board(n, 'wood-raw', mn, mx); b.contact(n, 'flap', 'z'); fk.push(n)
    }
    for (const r of ['t', 'b']) for (const s of ['a', 'b']) b.touches(`flap-rail-${r}`, `flap-stile-${s}`, 'butted')
    for (const n of fk) b.attach(n, 'flap')
    b.moves('flap', [0, fl[3], zs], 'x', [-30, -60, -80])
    b.touches('door', 'siding-r', 'shuts against the siding'); b.touches('flap', 'siding-f', 'shuts against the siding')

    b.landmark('floor 12\'0" across', 'floor', 'size', 'x', W)
    b.landmark('floor 12\'0" deep', 'floor', 'size', 'z', DP)
    b.landmark('skids 13\'0"', 'skid-l', 'size', 'z', SKID)
    b.landmark('front wall top 8\'5" over the skids', 'top-f', 'max', 'y', ySk + 101 * IN)
    b.landmark('back wall top 7\'5" over the skids', 'top-b', 'max', 'y', ySk + 89 * IN)
    return {k, ov, Yf, Yb}
}
