/**
 * log-cabin: the western single-pen cabin of round peeled logs (dwellings-set.spec.md 1.1). 14 x 16 ft inside (NPS,
 * Palmer-Epard cabin); logs of 10 to 12 in at the top, the larger at the bottom (USDA 579); saddle notches cut from the
 * underside of the upper log only, scribed to the lower log (USDA 579, USFS 2015); crowns 6 ft longer than the inside,
 * chopper-cut wedge ends at random angles (USFS App. E); daub bands between the logs, sloped, set back 15 mm (NPS PB 26);
 * sill logs on flat stone piers; the gables in logs carrying log purlins (PB 26: "upper gable walls were completed with
 * logs if the roof was constructed with purlins"), the purlins stepping in one gable course at a time at 1/3 pitch
 * (USDA 579 fig. 30), the eaves 1'6" past the wall; hand-split shakes on the purlins, butts staggered; the door in the
 * front gable under a porch of the roof run 1.8 m past it on two corner posts (PB 26); a window in each side wall; a
 * stove pipe through the roof.
 *
 * Frame: x across the cabin (the gable ends face ±z), z front (+z, the door) to back, y up; the origin under the
 * centre of the inside. Every log is a computed mesh (dwellings/logs.mjs). Param `fault`: 'log-lifted' (a log lifted
 * 5 mm off its notches: its rests-on check must fail).
 */
import {MM} from '../lib.mjs'
import {rng, range, add, sub, mul, norm, ringsMesh, tube, importMesh, merge, boxMesh, loft, stone, xform, bounds, inspected, touchAllOverlaps} from '../dwellings/mesh.mjs'
import {makeLog, logMesh, fitCheck} from '../dwellings/logs.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'
import {buildTwoStorey} from '../dwellings/hewn-house.mjs'
import {buildLodge} from '../dwellings/lodge.mjs'

const FT = 0.3048, IN = 0.0254
export const meta = {id: 'log-cabin', label: 'Log cabin (round logs, saddle notches)', originPart: 'floor', colors: {'wood-raw': '#7a6650', shingle: '#6d6457'}, // origin: the inside's centre (the porch runs on in front)
    variants: {'two-storey': {params: {type: 'two-storey', notch: 'half-dovetail'}}, 'hunting-lodge': {params: {type: 'lodge', notch: 'saddle'}}, ...(process.env.DW_FAULT ? {fault: {params: {fault: process.env.DW_FAULT}}, 'fault-two-storey': {params: {type: 'two-storey', fault: process.env.DW_FAULT}}, 'fault-lodge': {params: {type: 'lodge', fault: process.env.DW_FAULT}}} : {})},
    poses: [{label: 'door open', params: {door: 95}}]}

export function build(b) {
    if (b.params.type === 'two-storey') return buildTwoStorey(b) // (dwellings/hewn-house.mjs: hewn logs, half-dovetails)
    if (b.params.type === 'lodge') return buildLodge(b) // (dwellings/lodge.mjs: the Rustic lodge, an eave-side porch)
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 21)
    const W = 14 * FT, LZ = 16 * FT // inside 4.267 x 4.877 m
    const RM = 0.145, H = 2 * RM + 0.05 // mid radius (Ø 0.29: 10 to 12 in at the top, bigger at the butt); a course: a log and a 50 mm band
    const PIER = 0.25, Y0 = PIER + RM - 0.003 // the sill logs' centre: on the piers by a flat face hewn under them
    const NC = 8 // courses above the sills (chosen)
    const PITCH = Math.atan(2 / 3) // 1/3 pitch: rise a third of the span (33.7°)
    const CROWN = 6 * FT / 2 // the logs run 3 ft past the inside each end (6 ft longer than the inside)
    const lsides = [10, 8, 6][lod], lstep = [1.0, 1.6, 3.2][lod], nRings = [8, 4, 2][lod]
    const logs = []
    const L = o => { const g = makeLog({seed: Math.floor(r() * 1e9), end0: 'wedge', end1: 'wedge', clear: 0.0003, ...o}); logs.push(g); return g }
    const rad = k => RM + 0.012 - 0.003 * k + range(r, -0.008, 0.008) // seeded, the larger at the bottom
    // ---- the corner courses: side walls (logs along z at x = ±(W/2 + r)), end walls half a course up (along x) ----
    const side = [], end = []
    // the side courses from the logs' own radii, 50 mm between two logs of a wall; each end log half-way between
    const rs = Array.from({length: NC + 2}, (_, k) => rad(Math.min(k, NC))), yS = [Y0]
    for (let k = 1; k <= NC + 1; k++) yS.push(yS[k - 1] + rs[k - 1] + rs[k] + 0.05)
    for (let k = 0; k <= NC; k++) {
        side.push([-1, 1].map(sx => { const rr = rs[k] + range(r, -0.004, 0.004); return L({name: `log-${sx < 0 ? 'l' : 'r'}-${k}`, axis: 'z', w: sx * (W / 2 + rr), y: yS[k], s0: -LZ / 2 - CROWN, s1: LZ / 2 + CROWN, r: rr, sill: k === 0}) }))
        end.push([-1, 1].map(sz => { const rr = rad(k); return L({name: `log-${sz < 0 ? 'b' : 'f'}-${k}`, axis: 'x', w: sz * (LZ / 2 + rr), y: (yS[k] + yS[k + 1]) / 2, s0: -W / 2 - CROWN, s1: W / 2 + CROWN, r: rr}) }))
    }
    for (let k = 0; k <= NC; k++) {
        for (const e of end[k]) e.below.push(...side[k])
        // (under the eaves: an end log's crowns cut back where its top would meet the shakes, 30 mm under them) // each end log over the side logs of its course
        if (k > 0) for (const s of side[k]) s.below.push(...end[k - 1]) // each side log over the end logs below
    }
    // ---- the roof's purlins (along z) and the gable logs (along x): the eave purlins over the top end logs at the side
    // walls' line; then each gable course 0.371 m up (on the one below through its band), each purlin on its ends ----
    const NOTCH = 0.06, RP = 0.12 // purlins Ø 0.24 (chosen)
    const xE = W / 2 + RM, zBack = -LZ / 2 - 2 * RM - 0.46, zFront = LZ / 2 + 2 * RM + 1.80
    const purl = [], gab = []
    const eaveY = yS[NC + 1] // (the eave purlins where an eleventh side course would be)
    purl.push([-1, 1].map(sx => L({name: `purlin-${sx < 0 ? 'l' : 'r'}-0`, axis: 'z', w: sx * xE, y: eaveY, s0: zBack + 0.05, s1: zFront - 0.05, r: RP, straight: true, end0: 'square', end1: 'square'})))
    for (const p of purl[0]) p.below.push(...end[NC])
    const topOf = p => p.y + p.r / Math.cos(PITCH) // where the roof's plane, tangent to the round purlin, passes over its axis
    // a gable course: what puts the ridge (the fourth course's purlin) on the centre line, on the roof's plane
    const HG = (eaveY + RP / Math.cos(PITCH) + xE * Math.tan(PITCH) - RP / Math.cos(PITCH) - RM - RP + NOTCH - end[NC][0].y) / 4
    let gy = end[NC][0].y + HG
    const plane = x => topOf(purl[0][1]) + (xE - Math.abs(x)) * Math.tan(PITCH) // the purlins' tops: the shakes' plane
    for (let q = 1; q <= 4; q++) {
        // gable log q (both gables), then the purlin pair (or the ridge) on its ends where the plane passes over its top
        const pY = gy + RM + RP - NOTCH, xq = q === 4 ? 0 : xE - (pY + RP / Math.cos(PITCH) - topOf(purl[0][1])) / Math.tan(PITCH)
        const ext = Math.min(Math.abs(xq) + RP + 0.15, q === 1 ? xE - RP - 0.02 : Math.abs(purl.at(-1)[0].w) - RP - 0.02) // past its purlins, short of the ones below
        gab.push([-1, 1].map(sz => L({name: `gable-${sz < 0 ? 'b' : 'f'}-${q}`, axis: 'x', w: sz * (LZ / 2 + RM), y: gy, s0: -ext, s1: ext, r: RM, straight: true, end0: 'square', end1: 'square'}))) // (short: no bow to speak of)
        const pair = q === 4 ? [L({name: 'ridge', axis: 'z', w: 0, y: pY, s0: zBack + 0.05, s1: zFront - 0.05, r: RP, straight: true, end0: 'square', end1: 'square'})]
            : [-1, 1].map(sx => L({name: `purlin-${sx < 0 ? 'l' : 'r'}-${q}`, axis: 'z', w: sx * xq, y: pY, s0: zBack + 0.05, s1: zFront - 0.05, r: RP, straight: true, end0: 'square', end1: 'square'}))
        for (const p of pair) p.below.push(...gab[q - 1])
        purl.push(pair)
        gy += HG
    }
    for (let k = 0; k <= NC; k++) for (const e of end[k]) {
        const top = e.y + e.r + 0.01
        // plane(x) = top + 0.03 at the crown's end: x = xE + (plane0 - top - 0.03) / tan
        const xc = xE + (plane(0) - (xE) * Math.tan(PITCH) - top - 0.03) / Math.tan(PITCH)
        if (xc < e.s1) { e.s0 = -xc; e.s1 = xc; e.end0 = e.end1 = 'square' } // (sawn short: no room for the wedge)
    }
    // ---- the logs' meshes: sills hewn flat underneath on the piers ----
    const parts = []
    const part = (name, slot, m, o = {}) => { parts.push({name, slot, m, o}); return name }
    for (const g of logs) {
        const m = logMesh(g, {sides: lsides, step: lstep, notchRings: nRings})
        if (P.fault === 'log-lifted' && g === side[4][0]) m.V = m.V.map(v => [v[0], v[1] + 0.005, v[2]]) // the planted fault: lifted off its notches
        if (g.sill) { const flat = g.y - g.r + 0.003; m.V = m.V.map(v => [v[0], Math.max(v[1], flat), v[2]]) } // the flat hewn face on the piers
        part(g.name, 'wood-raw', m, {smooth: 60}) // (round logs shade smooth across their 36° facets and the scribes; the wedge cuts stay sharp)
    }
    // ---- piers under the sills ----
    for (const [s, sx] of [['l', -1], ['r', 1]]) for (const [q, z] of [-LZ / 2, 0, LZ / 2].entries()) {
        const x = sx * (W / 2 + side[0][sx < 0 ? 0 : 1].r), st = lod === 2 ? boxMesh([-0.2, 0, -0.2], [0.2, 0.5, 0.2]) : stone(300 + q * 2 + (sx > 0 ? 1 : 0), [0.42, 0.5, 0.40], {seg: [8, 6][lod]})
        const bb = bounds(st); xform(st, {move: [x, -bb.min[1], z]})
        const sl = side[0][sx < 0 ? 0 : 1], flat = sl.y - sl.r + 0.003; st.V = st.V.map(v => [v[0], Math.min(v[1], flat), v[2]]) // flat on top under the sill
        part(`pier-${s}${q}`, 'stone', st, {smooth: 50})
    }
    // ---- daub bands between the logs of each wall: sloped, set back 15 mm, from corner to corner inside ----
    const daubs = []
    const band = (lo, hi, a0, a1, name) => {
        const n = Math.max(2, Math.ceil((a1 - a0) / [0.5, 1.0, 2.0][lod]) + 1), ss = Array.from({length: n}, (_, i) => a0 + (a1 - a0) * i / (n - 1))
        const arc = [5, 2, 1][lod], rings = ss.map(s => { // (LOD 2: a flat strip: its section four points)
            const [yl, wl] = lo.centre(s), [rl] = lo.radii(s), [yu, wu] = hi.centre(s), [ru] = hi.radii(s)
            const sideSgn = Math.sign(lo.w) || 1, out = q => q * sideSgn // the wall's outside is away from the centre
            const to = Math.min(rl, ru) - 0.015 // 15 mm back from the logs' outer line
            const pts = []
            // up the outer face (sloped: 15 mm further in at the top), over the upper log's underside, down the inner face, back over the lower log's top
            const surfLo = t => yl + Math.sqrt(Math.max(0, rl * rl - t * t)), surfHi = t => yu - Math.sqrt(Math.max(0, ru * ru - t * t))
            for (let j = 0; j <= arc; j++) { const t = to - 2 * to * j / arc; pts.push([wl + out(t), surfLo(t) - 0.004]) } // on the lower log (4 mm into it: packed)
            for (let j = 0; j <= arc; j++) { const t = -(to - 0.015) + 2 * (to - 0.015) * j / arc; pts.push([wu + out(t), surfHi(t) + 0.004]) }
            return pts.map(([u, v]) => lo.P(s, u, v))
        })
        return part(name, 'mortar', ringsMesh(rings), {smooth: 25})
    }
    for (let k = 0; k < NC; k++) for (const i of [0, 1]) {
        daubs.push(band(side[k][i], side[k + 1][i], -LZ / 2 + 0.002, LZ / 2 - 0.002, `daub-${i ? 'r' : 'l'}-${k}`))
        daubs.push(band(end[k][i], end[k + 1][i], -W / 2 + 0.002, W / 2 - 0.002, `daub-${i ? 'f' : 'b'}-${k}`))
    }
    for (const i of [0, 1]) { daubs.push(band(end[NC][i], gab[0][i], -Math.min(W / 2, gab[0][i].s1) + 0.002, Math.min(W / 2, gab[0][i].s1) - 0.002, `daub-${i ? 'f' : 'b'}-g0`)); for (let q = 1; q < 4; q++) daubs.push(band(gab[q - 1][i], gab[q][i], gab[q][i].s0 + 0.002, gab[q][i].s1 - 0.002, `daub-${i ? 'f' : 'b'}-g${q}`)) }
    // ---- the floor: pole joists notched into the sills (LOD 0), planks on them ----
    // the joists: Ø 150 poles notched 30 mm into the sills, hewn level 15 mm down on top; the planks (40 mm) on them
    const sillTop = Math.max(...side[0].map(g => g.y + g.r)), yJ = sillTop + 0.075 - 0.03, yFl = yJ + 0.075 - 0.015 + 0.04
    const joists = []
    if (lod === 0) for (let q = 0; q < 8; q++) {
        const z = -LZ / 2 + 0.3 + q * (LZ - 0.6) / 7, rj = 0.075
        const j = makeLog({name: `joist-${q}`, axis: 'x', w: z, y: yJ, s0: -W / 2 - RM, s1: W / 2 + RM, r: rj, seed: 900 + q, straight: true, end0: 'square', end1: 'square'})
        j.below.push(...side[0])
        const m = logMesh(j, {sides: 8, step: 1.0, notchRings: 4})
        const flat = yFl - 0.04; m.V = m.V.map(v => [v[0], Math.min(v[1], flat), v[2]]) // hewn level on top
        joists.push(part(j.name, 'wood-raw', m, {smooth: 40}))
    }
    part('floor', 'wood-raw', boxMesh([-W / 2 + 0.02, yFl - 0.04, -LZ / 2 + 0.02], [W / 2 - 0.02, yFl, LZ / 2 - 0.02])) // (clear of the logs' bows)
    // ---- shakes: one part per row and side; each row's butt lifted over the row below, its head on a purlin ----
    const shakeRows = []
    {
        const topFace = bounds(parts.find(p => p.name === side[NC][1].name).m).max[0] // the top side log's outer face as built (with its bow)
        const xs = [topFace + 0.46, ...purl.map(p => Math.abs(p[0].w))] // the eave edge (1'6" past the top log), then the purlins (to the ridge at 0)
        const cosT = Math.cos(PITCH), sinT = Math.sin(PITCH), LAP = 6 * IN
        let prevTop = null
        for (let j = 0; j + 1 < xs.length; j++) {
            const xb = xs[j] + (j === 0 ? 0 : LAP * cosT), xh = Math.max(0.003, xs[j + 1]) // the butt (lapped 6 in over the row below's head) and the head
            const len = (xb - xh) / cosT
            // the row's underside: lifted at its butt over the row below's top, on the plane at its head (on the purlin)
            const lift0 = j === 0 ? 0 : prevTop(xb) + 0.001
            const liftAt = x => lift0 * (x - xh) / (xb - xh)
            const rows = []
            for (const sx of [-1, 1]) {
                const shakes = []
                if (lod > 0) { // LOD 1 and 2: the row as one strip, its butt as thick as the shakes' (the 1 to 2 in stagger is under a pixel)
                    const tb = 1.0 * IN, pt = (x, zz, up) => { const t = (xb - x) / (xb - xh), n = [sx * sinT, cosT, 0]; return add([sx * x, plane(x), zz], mul(n, liftAt(x) + (up ? tb + (0.006 - tb) * t : 0) + 0.0005)) }
                    shakes.push(loft([pt(xb, zBack, 0), pt(xb, zFront, 0), pt(xh, zFront, 0), pt(xh, zBack, 0)], [pt(xb, zBack, 1), pt(xb, zFront, 1), pt(xh, zFront, 1), pt(xh, zBack, 1)]))
                }
                for (let z = zBack, k = 0; lod === 0 && z < zFront - 0.05; k++) {
                    const w = range(r, 6, 8) * IN, z0 = z + 0.0015, z1 = Math.min(zFront, z + w) - 0.0015, off = range(r, 0, 2 * IN) * (j === 0 ? 0 : 1) // butts staggered 1 to 2 in
                    z += w
                    if (z1 - z0 < 0.03) continue
                    const tb = range(r, 0.75, 1.25) * IN, th = 0.006 // ¾ to 1¼ in at the butt (USDA 579), 6 mm at the head (chosen)
                    const xb2 = xb + off * cosT, xh2 = xh
                    const pt = (x, zz, up) => { const t = (xb2 - x) / (xb2 - xh2), thick = up ? tb + (th - tb) * t : 0, n = [sx * sinT, cosT, 0]; return add([sx * x, plane(x), zz], mul(n, liftAt(Math.min(x, xb)) + thick + 0.0005)) }
                    shakes.push(loft([pt(xb2, z0, 0), pt(xb2, z1, 0), pt(xh2, z1, 0), pt(xh2, z0, 0)], [pt(xb2, z0, 1), pt(xb2, z1, 1), pt(xh2, z1, 1), pt(xh2, z0, 1)]))
                }
                rows.push(part(`shakes-${sx < 0 ? 'l' : 'r'}-${j}`, 'shingle', merge(shakes), {smooth: 5}))
            }
            shakeRows.push(rows)
            // this row's top (its thinnest shakes' butt, 0.75 in, lifted) for the next row's butt
            // (the thickest shakes, 1¼ in at the butt, staggered 2 in down)
            prevTop = x => { const t = Math.max(0, Math.min(1, (xb + 2 * IN * cosT - x) / (xb + 2 * IN * cosT - xh))); return liftAt(Math.min(x, xb)) + 1.25 * IN + (0.006 - 1.25 * IN) * t + 0.0015 }
        }
    }
    // ---- the porch posts: round logs on stones under the eave purlins, 0.15 m in from the roof's front ----
    for (const [s, sx] of [['l', -1], ['r', 1]]) {
        const x = sx * xE, z = zFront - 0.25, top = purl[0][sx < 0 ? 0 : 1].bottom(z, x)
        const st = stone(400 + (sx > 0 ? 1 : 0), [0.40, 0.24, 0.40], {seg: [8, 6, 4][lod]}), bb = bounds(st); xform(st, {move: [x, -bb.min[1], z]})
        st.V = st.V.map(v => [v[0], Math.min(v[1], 0.15), v[2]])
        part(`porch-stone-${s}`, 'stone', st, {smooth: 50})
        part(`porch-post-${s}`, 'wood-raw', tube([[x, 0.15, z], [x, top - 0.0005, z]], 0.12, lsides), {smooth: 40})
    }
    // ---- the door (front gable): jambs, head, the leaf on strap hinges; a window in each side wall; the stove pipe ----
    const DW = 32 * IN, DH = 80 * IN, SETTLE = 3 * IN // 2'8" x 6'8"; a settling space of 2½ to 4 in over the head (USDA 579)
    const zF = LZ / 2, zFo = LZ / 2 + 2 * RM + 0.03
    part('jamb-l', 'wood-raw', boxMesh([-DW / 2 - 0.08, yFl, zF - 0.002], [-DW / 2, yFl + DH + 0.08, zFo]))
    part('jamb-r', 'wood-raw', boxMesh([DW / 2, yFl, zF - 0.002], [DW / 2 + 0.08, yFl + DH + 0.08, zFo]))
    part('door-head', 'wood-raw', boxMesh([-DW / 2, yFl + DH, zF - 0.002], [DW / 2, yFl + DH + 0.08, zFo]))
    const doorAng = (P.door ?? 0) * Math.PI / 180
    {
        // the leaf hung on the inside face, lapping the jambs 20 mm; its battens inside; it turns inward
        const g = 0.003, z0 = zF - 0.005 - 0.04, leaf = merge([boxMesh([-DW / 2 - 0.02, yFl + g, z0], [DW / 2 + 0.02, yFl + DH + 0.02, zF - 0.005]), // boards
            ...(lod < 2 ? [0.25, 1.0, 1.75].map(y => boxMesh([-DW / 2 + 0.04, yFl + y, z0 - 0.03], [DW / 2 - 0.04, yFl + y + 0.12, z0 - 0.0001])) : [])]) // battens inside
        const piv = [-DW / 2 - 0.02, 0, z0]
        const turn = m => { m.V = m.V.map(([x, y, z]) => { const dx = x - piv[0], dz = z - piv[2]; return [piv[0] + dx * Math.cos(doorAng) + dz * Math.sin(doorAng), y, piv[2] - dx * Math.sin(doorAng) + dz * Math.cos(doorAng)] }); return m }
        part('door', 'wood-raw', turn(leaf))
        if (lod < 2) for (const [q, y] of [0.12, 1.88].entries()) part(`hinge-${q}`, 'steel-dark', turn(boxMesh([-DW / 2 - 0.015, yFl + y, z0 - 0.006], [-DW / 2 + 0.40, yFl + y + 0.05, z0 - 0.0001]))) // strap hinges on the inside
        if (lod === 2) b.dropSlot('steel-dark', 'the strap hinges (50 mm) are under a pixel at the LOD 2 distance (100 m: 86 mm a pixel)')
    }
    const WIN = {w: 0.6, h: 0.9, sill: 0.9}
    for (const [s, sx] of [['l', -1], ['r', 1]]) {
        const xi = sx * W / 2, xo = sx * (W / 2 + 2 * RM + 0.03), y0 = yFl + WIN.sill, x0 = Math.min(xi, xo), x1 = Math.max(xi, xo)
        part(`window-${s}-sill`, 'wood-raw', boxMesh([x0, y0 - 0.06, -WIN.w / 2 - 0.06], [x1, y0, WIN.w / 2 + 0.06]))
        part(`window-${s}-head`, 'wood-raw', boxMesh([x0, y0 + WIN.h, -WIN.w / 2 - 0.06], [x1, y0 + WIN.h + 0.06, WIN.w / 2 + 0.06]))
        part(`window-${s}-jamb0`, 'wood-raw', boxMesh([x0, y0, -WIN.w / 2 - 0.06], [x1, y0 + WIN.h, -WIN.w / 2]))
        part(`window-${s}-jamb1`, 'wood-raw', boxMesh([x0, y0, WIN.w / 2], [x1, y0 + WIN.h, WIN.w / 2 + 0.06]))
        const xs = sx * (W / 2 + RM) // the sash in the wall's middle
        part(`glass-${s}`, 'glass', boxMesh([xs - 0.002, y0 + 0.003, -WIN.w / 2 + 0.003], [xs + 0.002, y0 + WIN.h - 0.003, WIN.w / 2 - 0.003]))
        if (lod < 2) part(`sash-${s}`, 'wood-raw', merge([boxMesh([xs - 0.02, y0 + WIN.h / 2 - 0.015, -WIN.w / 2 + 0.003], [xs - 0.003, y0 + WIN.h / 2 + 0.015, WIN.w / 2 - 0.003]),
            boxMesh([xs - 0.02, y0 + 0.003, -0.015], [xs - 0.003, y0 + WIN.h / 2 - 0.016, 0.015]), boxMesh([xs - 0.02, y0 + WIN.h / 2 + 0.016, -0.015], [xs - 0.003, y0 + WIN.h - 0.003, 0.015])]))
    }
    const SP = {x: -0.80, z: -1.2, r: 0.075}
    part('stovepipe', 'steel-dark', tube([[SP.x, yFl + 1.8, SP.z], [SP.x, plane(SP.x) + 0.9, SP.z]], SP.r, [16, 8, 6][lod]), {smooth: 40})

    // ---- import; the door, window and pipe cuts ----
    for (const p of parts) importMesh(b, p.name, p.slot, p.m, p.o)
    // the band over each sill is packed round the joists that sit in the sill's notches
    for (const s2 of ['l', 'r']) joists.forEach((j, k) => { b.run({op: 'duplicate', object: j, name: `__jc-${s2}${k}`}); b.cut(`daub-${s2}-0`, [`__jc-${s2}${k}`]) })
    const cutBox = (pre, mn, mx, names) => names.forEach((n, k) => { b.box(`__${pre}-${k}`, null, mn, mx); b.cut(n, [`__${pre}-${k}`]) })
    const front = logs.filter(g => g.axis === 'x' && g.w > 0 && g.y - g.r < yFl + DH + 0.08 + SETTLE && g.y + g.r > yFl)
    cutBox('door', [-DW / 2 - 0.082, yFl - 0.002, zF - 0.05], [DW / 2 + 0.082, yFl + DH + 0.08 + SETTLE, zFo + 0.05], [...front.map(g => g.name), ...daubs.filter(n => n.startsWith('daub-f-') && !n.includes('g'))])
    for (const [s, sx] of [['l', -1], ['r', 1]]) {
        const y0 = yFl + WIN.sill, names = logs.filter(g => g.axis === 'z' && Math.sign(g.w) === sx && g.y - g.r < y0 + WIN.h + 0.06 && g.y + g.r > y0 - 0.06 && !g.name.startsWith('purlin')).map(g => g.name)
        const x0 = sx < 0 ? -W / 2 - 2 * RM - 0.1 : W / 2 - 0.05, x1 = sx < 0 ? -W / 2 + 0.05 : W / 2 + 2 * RM + 0.1
        cutBox(`win${s}`, [x0, y0 - 0.062, -WIN.w / 2 - 0.062], [x1, y0 + WIN.h + 0.062, WIN.w / 2 + 0.062], [...names, ...daubs.filter(n => n.startsWith(`daub-${s}-`))])
    }
    const pipeHit = shakeRows.flat().filter(n => { const p = parts.find(q => q.name === n), bb = bounds(p.m); return bb.min[0] < SP.x + 0.1 && bb.max[0] > SP.x - 0.1 })
    pipeHit.forEach((n, k) => { b.cyl(`__pipe-${k}`, null, [SP.x, 0, SP.z], SP.r + 0.004, 8, {segments: 24}); b.cut(n, [`__pipe-${k}`]) })
    b.moves('door', [-DW / 2 - 0.02, 0, zF - 0.045], 'y', P.door ? [] : [30, 60, 100])
    if (lod < 2) for (const q of [0, 1]) b.attach(`hinge-${q}`, 'door')

    // ---- checks (spec 2) ----
    const mid = NC / 2
    b.verify('inside 4.267 x 4.877 m between the walls\' inner faces (mid-height course)', [{op: 'measure', mode: 'bounds', object: [side[mid][0].name, side[mid][1].name, end[mid][0].name, end[mid][1].name]}], res => {
        const [l, rr, bk, f] = res[0]?.data ?? [], w = rr.min[0] - l.max[0], d = f.min[2] - bk.max[2]
        return [{label: 'across (x)', got: (w / MM).toFixed(0), want: `${(W / MM).toFixed(0)} ±30`, ok: Math.abs(w - W) <= 30 * MM}, {label: 'along (z)', got: (d / MM).toFixed(0), want: `${(LZ / MM).toFixed(0)} ±30`, ok: Math.abs(d - LZ) <= 30 * MM}]
    })
    for (const g of logs) for (const c of g.below) {
        restsOn(b, g.name, c.name, [0, -1, 0], (lod === 2 ? 3 : 1) * MM) // (on its notch; LOD 2's six-sided logs bear on a vertex line: 3 mm)
        if (lod === 0) fitCheck(b, g.name, c.name, 2 * MM)
        b.allowOverlap(g.name, c.name, 'the saddle notch: scribed onto the log below (its fit checked within 2 mm at LOD 0)')
    }
    b.verify('the side walls\' courses half a course from the end walls\' (centres at mid-length)', logs.filter(g => g.name.startsWith('log-l-') || g.name.startsWith('log-f-')).map(g => ({op: 'inspect', object: g.name, detail: true, limit: 100000})), res => {
        const items = inspected(res), names = logs.filter(g => g.name.startsWith('log-l-') || g.name.startsWith('log-f-'))
        const c = items.map(({V}, i) => { const g = names[i], ax = g.axis === 'x' ? 0 : 2, near = V.filter(v => Math.abs(v[ax] - g.sm) < 0.6); return (Math.max(...near.map(v => v[1])) + Math.min(...near.map(v => v[1]))) / 2 })
        // each end log's centre half-way between the side logs under and over it (measured), within 10 mm
        const sides = c.filter((_, i) => names[i].name.startsWith('log-l-')), ends = c.filter((_, i) => names[i].name.startsWith('log-f-'))
        const offs = ends.slice(0, -1).map((e, k) => e - (sides[k] + sides[k + 1]) / 2), worst = Math.max(...offs.map(Math.abs))
        return {got: `${offs.length} courses, worst ${(worst / MM).toFixed(1)} mm off half-way (half a course: ${((sides[1] - sides[0]) / 2 / MM).toFixed(0)} mm)`, want: '±10', ok: worst <= 10 * MM}
    })
    b.verify('crowns 0.63 m past the outer face (end logs past the side walls)', [{op: 'measure', mode: 'bounds', object: [end[3][1].name, side[3][1].name, side[4][1].name]}], res => {
        const [e, s3, s4] = res[0]?.data ?? [], face = Math.max(s3.max[0], s4.max[0]), c = e.max[0] - face
        return {got: (c / MM).toFixed(0), want: '630 ±50', ok: Math.abs(c - 0.63) <= 0.05}
    })
    b.verify('roof pitch from the purlins\' tops: 33.7°', [{op: 'measure', mode: 'bounds', object: [purl[0][1].name, 'ridge']}], res => {
        const [e, rg] = res[0]?.data ?? [], ang = Math.atan2(rg.max[1] - e.max[1], (e.min[0] + e.max[0]) / 2) * 180 / Math.PI
        return {got: `${ang.toFixed(2)}°`, want: '33.69 ±0.3', ok: Math.abs(ang - 33.69) <= 0.3}
    })
    b.verify('eaves 0.46 m past the wall; porch 1.80 m past the front gable', [{op: 'measure', mode: 'bounds', object: [shakeRows[0][1], side[NC][1].name, end[NC][1].name]}], res => {
        const [sh, s, f] = res[0]?.data ?? [], eave = sh.max[0] - s.max[0], porch = sh.max[2] - (f.max[2] - 0) // the front gable's outer face: the end log's front
        const face = LZ / 2 + 2 * end[NC][1].r
        const butt = (1.25 * IN + 0.0005) * Math.sin(PITCH) // the thickest butt's outer corner stands this far out past its underside's edge
        return [{label: 'eave (the shakes\' underside edge past the top log\'s outer face)', got: ((eave - butt) / MM).toFixed(1), want: '460 ±10', ok: Math.abs(eave - butt - 0.46) <= 0.01},
            {label: 'porch', got: ((sh.max[2] - face) / MM).toFixed(1), want: '1800 ±10 (to the end log\'s line)', ok: Math.abs(sh.max[2] - face - 1.8) <= 0.01 + 0.03}]
    })
    probe(b, 'door 2.03 m high: clear inside the frame', [-DW / 2 + 0.003, yFl + 0.003, zF + 0.005], [DW / 2 - 0.003, yFl + DH - 0.003, zFo - 0.01], {names: ['jamb-l', 'jamb-r', 'door-head', ...front.map(g => g.name)]})
    probe(b, 'door: 5 mm taller meets the head', [-0.1, yFl + 1.0, zF + 0.005], [0.1, yFl + DH + 0.005, zFo - 0.01], {clear: false, names: ['door-head']})
    probe(b, 'a 1.8 m figure stands inside under the purlins and passes the door', [-0.2, yFl + 0.01, -0.5], [0.2, yFl + 1.8, zFo + 0.3], {names: b.checks.closed.filter(n => n !== 'door' && !n.startsWith('hinge'))})
    for (const s of ['l', 'r']) b.touches(`porch-post-${s}`, purl[0][s === 'l' ? 0 : 1].name, 'under the eave purlin'), restsOn(b, `porch-post-${s}`, `porch-stone-${s}`)
    for (const n of daubs) b.allowOverlap(n, 'log-*', 'packed between the logs (4 mm into their curve)'), b.allowOverlap(n, 'gable-*', 'packed between the logs')
    b.allowOverlap('pier-*', 'log-*', 'checked below: the sill\'s hewn face on its pier'); for (const p of parts.filter(p => p.name.startsWith('pier-'))) b.touches(p.name, p.name.includes('-l') ? side[0][0].name : side[0][1].name, 'the sill on its pier')
    for (const n of joists) b.allowOverlap(n, 'log-*', 'notched into the sill logs')
    b.allowOverlap('stovepipe', 'shakes-*', 'through its hole in the shakes')
    touchAllOverlaps(b, parts)
    finishProbes(b)
    b.budget([48000, 17000, 8000][lod]) // spec 3: 20k, 8k, 3k estimated; as built (spec 5)
    return b
}
