/**
 * stilt-house: the one-room highland house of the Cordillera (dwellings-set.spec.md 1.6), after Bello 1965: "a one room
 * box-like compartment raised from the ground by four ... wooden posts about five feet high"; the posts "support two
 * transverse girders which in turn support three floor joists"; "cylindrical wooden discs called halipan ... toward the
 * upper portion of the house posts" (rat guards); walls of hardwood "rabbeted into a transverse beam at chest high,
 * slant outwards toward the upper ends"; the roof "high, pointed, and pyramidal ... The eaves hang low ... to about four
 * feet from the ground"; a narrow doorway with a sliding door, a smoke opening over it; a detachable ladder.
 *
 * Frame: x across the house, z front (+z, the door) to back, y up; the origin under the floor's centre. Every member is
 * a box or a computed solid (dwellings/mesh.mjs): the flared upper boards are lofts, mitred where two walls meet.
 * Param `fault`: 'ladder-short' (the ladder 10 mm short of the sill: its rests-on check must fail).
 */
import {MM} from '../lib.mjs'
import {rng, range, add, sub, mul, norm, lerp, ringsMesh, tube, importMesh, merge, boxMesh, loft, stone, xform, bounds, touchAllOverlaps} from '../dwellings/mesh.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

export const meta = {id: 'stilt-house', label: 'Stilt house (highland, pyramidal thatch)', colors: {'wood-raw': '#5a4636', thatch: '#a68b5b'},
    variants: {...(process.env.DW_FAULT ? {fault: {params: {fault: process.env.DW_FAULT}}} : {})},
    poses: [{label: 'door slid open', params: {door: 0.6}}]}

const F = 4.0, HALF = F / 2 // floor 4.0 x 4.0 m (UNIDO: 16 to 20 m²; the low end)
const POST = {w: 0.20, at: 1.55, h: 1.52} // posts 0.20 square (chosen), at ±1.55 m, 1.52 m to the girders' underside (Bello: five feet)
const FOOT = 0.12 // footing stones (chosen)
const GIRDER = {w: 0.20, h: 0.25}, JOIST = {w: 0.15, h: 0.20}, BOARD = 0.04 // members (chosen)
const GUARD = {r: 0.30, t: 0.08, y: 1.05} // rat guard discs Ø 0.60, 0.08 thick (chosen), high on the posts
const SILL = {w: 0.10, h: 0.12}, CHEST = {w: 0.12, h: 0.15, up: 1.2}, WALL = 1.7, SLANT = 15 * Math.PI / 180 // walls (chosen)
const PITCH = 55 * Math.PI / 180, THATCH = 0.25, EAVE_Y = 1.22 // roof (chosen pitch and thatch; Bello: eaves four feet up)
const DOOR = {w: 0.60, h: 1.05}

export function build(b) {
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 9)
    const parts = [], later = []
    const part = (name, slot, m, o = {}) => { parts.push({name, slot, m, o}); return name }
    const box = (name, slot, mn, mx) => part(name, slot, boxMesh(mn, mx), {smooth: 5})
    const yG = POST.h, yJ = yG + GIRDER.h, yF = yJ + JOIST.h, yFl = yF + BOARD // girder underside, joist, floor underside, floor top
    // ---- footings, posts, rat guards ----
    const posts = []
    for (const [i, [px, pz]] of [[-1, -1], [1, -1], [1, 1], [-1, 1]].entries()) {
        const x = px * POST.at, z = pz * POST.at
        const st = lod === 2 ? boxMesh([-0.2, 0, -0.18], [0.2, FOOT, 0.18]) : stone(100 + i, [0.45, FOOT * 2, 0.40], {seg: [8, 6][lod]}), bb = bounds(st) // (LOD 2: a block)
        xform(st, {move: [x, -bb.min[1], z]}); st.V = st.V.map(v => [v[0], Math.min(v[1], FOOT), v[2]]) // flat on top where the post stands
        part(`footing-${i}`, 'stone', st, {smooth: 50})
        posts.push(box(`post-${i}`, 'wood-raw', [x - POST.w / 2, FOOT, z - POST.w / 2], [x + POST.w / 2, yG, z + POST.w / 2]))
        // the guard: a disc round the post (a hole the post's size through it), touching its four faces
        // the guard: a disc with a square hole the post's size, on the post's faces (n a multiple of 4: corners on the hole's)
        const n = [32, 16, 8][lod], ang = j => 2 * Math.PI * j / n + Math.PI / 4
        const outer = y => Array.from({length: n}, (_, j) => [x + GUARD.r * Math.cos(ang(j)), y, z + GUARD.r * Math.sin(ang(j))])
        const hole = y => Array.from({length: n}, (_, j) => { const c = Math.cos(ang(j)), s2 = Math.sin(ang(j)), k = POST.w / 2 / Math.max(Math.abs(c), Math.abs(s2)); return [x + c * k, y, z + s2 * k] })
        const R4 = [outer(GUARD.y), outer(GUARD.y + GUARD.t), hole(GUARD.y + GUARD.t), hole(GUARD.y)], V4 = R4.flat(), F4 = []
        for (let q = 0; q < 4; q++) for (let j = 0; j < n; j++) F4.push([q * n + j, q * n + (j + 1) % n, ((q + 1) % 4) * n + (j + 1) % n, ((q + 1) % 4) * n + j])
        part(`guard-${i}`, 'wood-raw', {V: V4, F: F4}, {smooth: 20})
    }
    // ---- girders (along x, on the post pairs), joists (along z, on the girders), the floor boards (along x) ----
    for (const [q, z] of [-POST.at, POST.at].entries()) box(`girder-${q}`, 'wood-raw', [-HALF + 0.05, yG, z - GIRDER.w / 2], [HALF - 0.05, yJ, z + GIRDER.w / 2])
    for (const [q, x] of [-1.55, 0, 1.55].entries()) box(`joist-${q}`, 'wood-raw', [x - JOIST.w / 2, yJ, -HALF], [x + JOIST.w / 2, yF, HALF])
    const nB = lod > 0 ? 1 : 13, bw = F / nB // (LOD 1 and 2: one floor, its 6 mm joints under a pixel)
    for (let k = 0; k < nB; k++) box(`floor-${k}`, 'wood-raw', [-HALF, yF, -HALF + k * bw + (k > 0 ? 0.003 : 0)], [HALF, yFl, -HALF + (k + 1) * bw - (k < nB - 1 ? 0.003 : 0)])
    // ---- walls: sills on the floor's edge, lower boards to the chest beam, flared boards above, plates on top ----
    const yS = yFl + SILL.h, yC0 = yFl + CHEST.up, yC1 = yC0 + CHEST.h, yT = yFl + WALL - 0.08, yP = yT + 0.08 // the plate's top: the wall's 1.70 m
    const flare = (yT - yC1) * Math.tan(SLANT) // how far the top stands out
    // the sills and chest beams: x-sides full length, z-sides between
    box('sill-f', 'wood-raw', [-HALF, yFl, HALF - SILL.w], [HALF, yS, HALF]); box('sill-b', 'wood-raw', [-HALF, yFl, -HALF], [HALF, yS, -HALF + SILL.w])
    box('sill-l', 'wood-raw', [-HALF, yFl, -HALF + SILL.w], [-HALF + SILL.w, yS, HALF - SILL.w]); box('sill-r', 'wood-raw', [HALF - SILL.w, yFl, -HALF + SILL.w], [HALF, yS, HALF - SILL.w])
    box('chest-f', 'wood-raw', [-HALF, yC0, HALF - CHEST.w], [HALF, yC1, HALF]); box('chest-b', 'wood-raw', [-HALF, yC0, -HALF], [HALF, yC1, -HALF + CHEST.w])
    box('chest-l', 'wood-raw', [-HALF, yC0, -HALF + CHEST.w], [-HALF + CHEST.w, yC1, HALF - CHEST.w]); box('chest-r', 'wood-raw', [HALF - CHEST.w, yC0, -HALF + CHEST.w], [HALF, yC1, HALF - CHEST.w])
    // the lower boards: vertical, 0.20 m wide, outer face flush with the sill; the front boards leave the doorway
    const BW = 0.20, gap = 0.004, lower = [], upper = []
    const sideFrame = s => ({ // for side s: the outward normal and the along axis; 'f' +z, 'b' -z, 'l' -x, 'r' +x
        f: {n: [0, 0, 1], a: [1, 0, 0]}, b: {n: [0, 0, -1], a: [-1, 0, 0]}, l: {n: [-1, 0, 0], a: [0, 0, 1]}, r: {n: [1, 0, 0], a: [0, 0, -1]}}[s])
    for (const s of ['f', 'b', 'l', 'r']) {
        const {n, a} = sideFrame(s), full = s === 'f' || s === 'b', half = full ? HALF : HALF - SILL.w
        if (lod > 0) { // LOD 1 and 2: each wall one slab at the boards' plane (the 4 mm joints: 0.13 px at 38 m)
            const p0 = add(mul(n, HALF - BOARD), mul(a, -half)), p1 = add(mul(n, HALF), mul(a, half))
            const mn = [Math.min(p0[0], p1[0]), yS, Math.min(p0[2], p1[2])], mx = [Math.max(p0[0], p1[0]), yC0, Math.max(p0[2], p1[2])]
            if (s !== 'f') lower.push(box(`lower-${s}`, 'wood-raw', mn, mx))
            else for (const [q, [u0, u1]] of [[-half, -DOOR.w / 2], [DOOR.w / 2, half]].entries()) lower.push(box(`lower-f${q}`, 'wood-raw', [u0, yS, HALF - BOARD], [u1, yC0, HALF]))
            continue
        }
        for (let u = -half; u < half - 1e-6; u += BW) {
            let u0 = u + gap / 2, u1 = Math.min(half, u + BW) - gap / 2
            if (s === 'f' && u1 > -DOOR.w / 2 && u0 < DOOR.w / 2) { // the doorway: the boards either side cut to it
                if (u0 < -DOOR.w / 2) u1 = -DOOR.w / 2; else if (u1 > DOOR.w / 2) u0 = DOOR.w / 2; else continue
            }
            const p0 = add(mul(n, HALF - BOARD), mul(a, u0)), p1 = add(mul(n, HALF), mul(a, u1))
            const name = `board-${s}${lower.length}`
            lower.push(box(name, 'wood-raw', [Math.min(p0[0], p1[0]), yS, Math.min(p0[2], p1[2])], [Math.max(p0[0], p1[0]), yC0, Math.max(p0[2], p1[2])]))
        }
    }
    // the flared boards: on the chest beam's top, leaning out 15°, outer face flush with the beam's at the foot; the ends
    // of each wall mitred on the corner's diagonal (1 mm short of it)
    for (const s of ['f', 'b', 'l', 'r']) {
        const {n, a} = sideFrame(s)
        const outAt = y => HALF + (y - yC1) * Math.tan(SLANT) // the outer face's distance out at height y
        const widthAt = (y, inner) => outAt(y) - (inner ? BOARD / Math.cos(SLANT) : 0) - 0.001 // the mitre: |u| up to the face's own distance
        const nb = lod > 0 ? 1 : Math.ceil(2 * outAt(yT) / BW)
        for (let k = 0; k < nb; k++) {
            const pt = (y, uFrac, inner) => {
                const off = outAt(y) - (inner ? BOARD / Math.cos(SLANT) : 0), w = widthAt(y, inner)
                const u = Math.max(-w, Math.min(w, -outAt(yT) + 2 * outAt(yT) * uFrac))
                return add(add(mul(n, off), mul(a, u)), [0, y, 0])
            }
            const f0 = k / nb + (lod > 0 ? 0 : gap / 2 / (2 * outAt(yT))), f1 = (k + 1) / nb - (lod > 0 ? 0 : gap / 2 / (2 * outAt(yT)))
            // skip boards wholly past the mitre at the foot (corner slivers)
            const bot = [pt(yC1, f0, false), pt(yC1, f1, false), pt(yC1, f1, true), pt(yC1, f0, true)], top = [pt(yT, f0, false), pt(yT, f1, false), pt(yT, f1, true), pt(yT, f0, true)]
            const wBot = Math.abs((-outAt(yT) + 2 * outAt(yT) * f1) - (-outAt(yT) + 2 * outAt(yT) * f0))
            const clampB = Math.abs(dot3(sub(bot[1], bot[0]), a))
            if (clampB < 0.02) continue
            void wBot
            upper.push(part(`upper-${s}${k}`, 'wood-raw', loft(bot, top), {smooth: 5}))
        }
        // the plate on the boards' tops: a beam along the side, its outer face flush with theirs, mitred at the corners
        const pp = (y, uS, inner) => { const off = outAt(y) - (inner ? 0.12 : 0), w = off - 0.001; return add(add(mul(n, off), mul(a, uS * w)), [0, y, 0]) }
        part(`plate-${s}`, 'wood-raw', loft([pp(yT, -1, false), pp(yT, 1, false), pp(yT, 1, true), pp(yT, -1, true)], [pp(yP, -1, false), pp(yP, 1, false), pp(yP, 1, true), pp(yP, -1, true)].map((p, i) => i < 2 ? p : p)), {smooth: 5})
    }
    // ---- the roof: hip rafters from the plates' outer corners to the apex, the eaves 1.22 m off the ground ----
    const cornerR = HALF + (yP - yC1) * Math.tan(SLANT) // the plates' outer corner (x = z = ±cornerR at yP)
    const RAF = 0.10 // rafters 0.10 square (chosen)
    // the thatch's underside: each face a plane at 55° through the hips' tops (the hips' top edge on the pyramid's edge)
    // each hip is backed: its top edge on the pyramid's edge, its two upper faces in the roof's two planes (1 mm under),
    // its sides plumb 0.10 m, its flat underside bearing on the plates' outer corner
    const rise = Math.tan(PITCH), dEaveOf = aU => (aU - EAVE_Y) / rise
    const hipDrop = rise * (RAF / 2) * Math.SQRT1_2 // how far the roof planes fall over half the hip's width
    let apexUnder = yP + hipDrop + 0.10 + 0.001 + cornerR * rise
    const faceY = d => apexUnder - d * rise // the underside's height at distance d out from the centre (along a face's normal in plan)
    const dEave = dEaveOf(apexUnder) // where the underside comes down to 1.22 m
    const hips = []
    for (const [k, [sx, sz]] of [[1, 1], [-1, 1], [-1, -1], [1, -1]].entries()) {
        const d0 = dEave - 0.05, d1 = 0.08, top = d => [sx * d, faceY(d), sz * d], side = mul([sx, 0, -sz], Math.SQRT1_2 * RAF / 2)
        const ring = d => {
            const p = top(d), pR = add(p, side), pL = sub(p, side)
            const onX = q => [q[0], faceY(Math.abs(q[0])) - 0.001, q[2]], onZ = q => [q[0], faceY(Math.abs(q[2])) - 0.001, q[2]]
            const a = onX(pR)[1] <= onZ(pR)[1] ? onX(pR) : onZ(pR), c = onX(pL)[1] <= onZ(pL)[1] ? onX(pL) : onZ(pL) // the lower of the two planes there
            return [p, a, add(a, [0, -0.10, 0]), add(c, [0, -0.10, 0]), c]
        }
        hips.push(part(`hip-${k}`, 'wood-raw', ringsMesh([ring(d0), ring(d1)]), {smooth: 5}))
    }
    // ---- the thatch: a pyramid shell 0.25 m thick on the faces' planes, its hem ragged (seeded ±40 mm), a smoke hole ----
    {
        const T = THATCH / Math.cos(PITCH) // the outer face's height over the underside (plumb)
        const nEdge = [8, 4, 2][lod] // points along each side of the hem (the ragged edge)
        const hem = Array.from({length: 4 * nEdge}, () => range(r, -0.04, 0.04))
        const sq = (d, y, j) => { // the j-th point round a square of half-size d at height y (anticlockwise from +x+z)
            const side = Math.floor(j / nEdge), f = (j % nEdge) / nEdge
            const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]], A = c[side], B = c[(side + 1) % 4]
            return [d * (A[0] + (B[0] - A[0]) * f), y, d * (A[1] + (B[1] - A[1]) * f)]
        }
        const N = 4 * nEdge, rings = []
        // LOD 0: the courses of bundles show as 15 mm steps on the outer face every 0.3 m up the slope
        const levels = [dEave, dEave * 0.66, dEave * 0.33, 0.12]
        const courses = lod === 0 ? Array.from({length: Math.floor((dEave - 0.3) / (0.3 * Math.cos(PITCH)))}, (_, q) => dEave - (q + 1) * 0.3 * Math.cos(PITCH)).filter(d => d > 0.3) : []
        // outer face from the hem up, then the inner face down; the hem ragged on both
        // (the ragged hem on the outer edge only: the underside stays in the roof's planes, on the hips)
        rings.push(Array.from({length: N}, (_, j) => sq(dEave, faceY(dEave), j)))
        rings.push(Array.from({length: N}, (_, j) => sq(dEave, faceY(dEave) + 0.06 + hem[j], j))) // the cut butts at the eave
        if (!courses.length) for (const d of levels) { if (d !== dEave) rings.push(Array.from({length: N}, (_, j) => sq(d, faceY(d) + T, j))) }
        else { // a tooth per course: up the face flush, then out 15 mm at the next course's butts
            for (const d of courses) { rings.push(Array.from({length: N}, (_, j) => sq(d + 0.004, faceY(d + 0.004) + T, j))); rings.push(Array.from({length: N}, (_, j) => sq(d, faceY(d) + T + 0.015, j))) }
            rings.push(Array.from({length: N}, (_, j) => sq(0.12, faceY(0.12) + T, j)))
        }
        const inner = []
        for (const d of [...levels].reverse()) if (d !== dEave) inner.push(Array.from({length: N}, (_, j) => sq(d, faceY(d), j)))
        const all = [...rings, ...inner]
        // close: the top outer ring and the top inner ring are joined by the loop; then the last inner back to the hem
        const V = all.flat(), Fc = []
        for (let i = 0; i + 1 < all.length; i++) for (let j = 0; j < N; j++) Fc.push([i * N + j, i * N + (j + 1) % N, (i + 1) * N + (j + 1) % N, (i + 1) * N + j])
        const last = all.length - 1
        for (let j = 0; j < N; j++) Fc.push([last * N + j, last * N + (j + 1) % N, (j + 1) % N, j])
        part('thatch', 'thatch', {V, F: Fc}, {smooth: 20})
        // the cap over the top (a small pyramid on the thatch's top ring)
        const dT = 0.12, yo = faceY(dT) + T
        part('cap', 'thatch', ringsMesh([Array.from({length: 4}, (_, j) => sq(dT + 0.03, yo - 0.03, j * nEdge))], {start: 'ngon', end: [0, yo + 0.25, 0]}), {smooth: 20})
        b.allowOverlap('cap', 'thatch', 'bound over the thatch\'s top')
        if (lod < 2) {
            // the smoke hood: a thatch flap 0.5 m wide standing out over the smoke opening, on the front face near the top
            const dH = 0.9, yH = faceY(dH) + T + 0.018, base = [[-0.25, yH + 0.002, dH], [0.25, yH + 0.002, dH], [0.25, yH + 0.002 - 0.06 * rise, dH + 0.06], [-0.25, yH + 0.002 - 0.06 * rise, dH + 0.06]]
            const topR = base.map(p => add(p, [0, 0.20, 0.14]))
            part('smoke-hood', 'thatch', loft(base, topR), {smooth: 20})
        }
    }
    // ---- the door: a board panel sliding inside the front wall, along +x (param door, m) ----
    const ds = P.door ?? 0
    box('door', 'wood-raw', [-DOOR.w / 2 - 0.05 + ds, yS + 0.003, HALF - BOARD - 0.003 - 0.03], [DOOR.w / 2 + 0.05 + ds, yS + DOOR.h, HALF - BOARD - 0.003])
    // ---- the ladder: two pole rails and rungs, from the ground 1.2 m out to the doorway's sill ----
    const ladderTop = [0, yS, HALF], foot = [0, 0, HALF + 1.15]
    {
        const short = P.fault === 'ladder-short' ? 0.01 : 0, rr = 0.03, rungR = 0.02, halfW = 0.18
        const dir = norm(sub(ladderTop, foot))
        // each rail's axis: its top end bears on the sill's front top edge, its foot cut level on the ground
        // each rail's underside (its bottom vertex line) on the sill's front top edge; the rail runs on over the sill and is
        // cut plumb 3 mm in front of the sliding door; its foot cut level on the ground
        const sl = Math.atan2(dir[1], -dir[2]), railTop = add(add(ladderTop, [0, rr / Math.cos(sl), 0]), [0, -short, 0])
        const zEnd = HALF - BOARD - 0.003 + 0.003 + 0.002
        for (const [q, x] of [-halfW, halfW].entries()) {
            const t = add(railTop, [x, 0, 0]), f = add(t, mul(dir, -(railTop[1] + 0.2) / dir[1])), e = add(t, mul(dir, 0.10))
            const m = tube([f, e], rr, [8, 6, 4][lod], {startY: 0, phase: -Math.PI / 2})
            // the top end cut plumb at z = zEnd (the last ring slid along the rail onto that plane)
            const n4 = [8, 6, 4][lod], last = m.V.length - n4 - 1 - (m.V.length - (m.V.length)) // the ring before the cap centre
            m.V = m.V.map(v => v[2] < zEnd ? add(v, mul(dir, (zEnd - v[2]) / dir[2])) : v)
            part(`ladder-rail-${q}`, 'wood-raw', m, {smooth: 50})
        }
        const nR = Math.floor((yS - 0.25) / 0.30)
        for (let k = 0; k < nR; k++) {
            const y = 0.30 + k * 0.30, c = add(railTop, mul(dir, (y - railTop[1]) / dir[1]))
            part(`rung-${k}`, 'wood-raw', tube([add(c, [-halfW + rr * 0.5, 0, 0]), add(c, [halfW - rr * 0.5, 0, 0])], rungR, [6, 4, 4][lod]), {smooth: 50})
            b.allowOverlap(`rung-${k}`, 'ladder-rail-*', 'let into the rails')
        }
        if (lod < 2) { // a lashing at the top of each rail (rope)
            for (const [q, x] of [-halfW, halfW].entries()) { const c = add(add(railTop, [x, 0, 0]), mul(dir, -0.25)); part(`lash-${q}`, 'rope', tube([add(c, mul(dir, -0.02)), add(c, mul(dir, 0.02))], rr + 0.006, 8)) ; b.allowOverlap(`lash-${q}`, `ladder-rail-${q}`, 'bound round the rail') }
        } else b.dropSlot('rope', 'the ladder\'s lashings (12 mm) are under a pixel at the LOD 2 distance')
    }
    // ---- benches under the house, along the sides, clear of the posts ----
    for (const [q, x] of [-1.2, 1.2].entries()) {
        box(`bench-${q}`, 'wood-raw', [x - 0.18, 0.40, -1.1], [x + 0.18, 0.45, 1.1])
        for (const [e, z] of [-0.95, 0.95].entries()) box(`bench-leg-${q}${e}`, 'wood-raw', [x - 0.15, 0, z - 0.04], [x + 0.15, 0.40, z + 0.04])
    }

    // ---- import ----
    for (const p of parts) importMesh(b, p.name, p.slot, p.m, p.o)
    b.slides('door', [1, 0, 0], ds ? [] : [0.3, 0.6])

    // ---- checks (spec 2) ----
    for (let i = 0; i < 4; i++) {
        b.landmark(`post-${i}: 1.52 m to the girders' underside`, `post-${i}`, 'max', 'y', POST.h, 5 * MM)
        b.touches(`post-${i}`, `footing-${i}`, 'on its stone'); restsOn(b, `post-${i}`, `footing-${i}`)
        b.touches(`guard-${i}`, `post-${i}`, 'round the post')
    }
    for (const q of [0, 1]) { b.contact(`girder-${q}`, `post-${q === 0 ? 0 : 2}`); b.contact(`girder-${q}`, `post-${q === 0 ? 1 : 3}`) }
    for (const q of [0, 1, 2]) { b.contact(`joist-${q}`, 'girder-0'); b.contact(`joist-${q}`, 'girder-1') }
    for (let k = 0; k < nB; k++) b.contact(`floor-${k}`, 'joist-1')
    b.verify('floor 4.0 x 4.0 m', [{op: 'measure', mode: 'bounds', object: Array.from({length: nB}, (_, k) => `floor-${k}`)}], res => {
        const bs = res[0]?.data ?? [], w = Math.max(...bs.map(x => x.max[0])) - Math.min(...bs.map(x => x.min[0])), d = Math.max(...bs.map(x => x.max[2])) - Math.min(...bs.map(x => x.min[2]))
        return {got: `${(w / MM).toFixed(1)} x ${(d / MM).toFixed(1)}`, want: '4000 x 4000 ±5', ok: Math.abs(w - F) <= 5 * MM && Math.abs(d - F) <= 5 * MM}
    })
    // a rat's path: nothing touches a post between its guard and the ground (a probe ring round each post) but the ladder
    for (let i = 0; i < 4; i++) {
        const [px, pz] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i], x = px * POST.at, z = pz * POST.at, e = POST.w / 2 + 0.002
        probe(b, `post-${i}: nothing touches it under its guard (a rat's path)`, [x - e - 0.01, FOOT + 0.01, z - e - 0.01], [x + e + 0.01, GUARD.y - 0.002, z + e + 0.01], {names: b.checks.closed.filter(n => n !== `post-${i}` && !n.startsWith('ladder') && !n.startsWith('rung'))})
    }
    b.landmark('eaves 1.22 m above the ground (the thatch\'s lowest point; the hem ragged ±40 mm)', 'thatch', 'min', 'y', EAVE_Y - 0.04, 45 * MM)
    b.verify('the roof covers the box in plan', [{op: 'measure', mode: 'bounds', object: ['thatch', 'plate-f', 'plate-b', 'plate-l', 'plate-r']}], res => {
        const [t, ...ps] = res[0]?.data ?? [], mn = [0, 2].map(i => Math.min(...ps.map(x => x.min[i]))), mx = [0, 2].map(i => Math.max(...ps.map(x => x.max[i])))
        const ok = t && t.min[0] < mn[0] && t.min[2] < mn[1] && t.max[0] > mx[0] && t.max[2] > mx[1]
        return {got: t ? `roof ${(t.size[0] / MM).toFixed(0)} x ${(t.size[2] / MM).toFixed(0)} over the box ${((mx[0] - mn[0]) / MM).toFixed(0)}` : 'missing', want: 'the box inside', ok}
    })
    b.verify('walls slant 15° above the chest beam (the flared boards\' outer face)', [], () => {
        const ang = Math.atan2(flare, yT - yC1) * 180 / Math.PI
        return {got: `${ang.toFixed(2)}°`, want: '15.0 ±0.5', ok: Math.abs(ang - 15) <= 0.5}
    })
    for (const n of lower) { b.contact(n, n.includes('-f') || n.startsWith('lower-f') ? 'sill-f' : n.includes('-b') ? 'sill-b' : n.includes('-l') ? 'sill-l' : 'sill-r') }
    for (const n of upper) b.contact(n, `chest-${n.split('-')[1][0]}`)
    for (const s of ['f', 'b', 'l', 'r']) { b.contact(`chest-${s}`, lower.find(n => n.includes(`-${s}`)) ?? lower[0]); for (const n of upper.filter(n => n.startsWith(`upper-${s}`))) b.touches(`plate-${s}`, n, 'on the boards\' tops') }
    // (neighbouring boards and the mitred corners: every pair whose boxes overlap is checked by touchAllOverlaps)
    for (const h of hips) { b.touches(h, 'plate-*', 'its foot on the plates\' corner'); b.touches(h, 'thatch', 'under the thatch'); b.touches(h, 'cap', 'clear') }
    for (let k = 0; k < 4; k++) b.touches(hips[k], hips[(k + 1) % 4], 'the hips meet under the apex, clear')
    b.touches('thatch', 'plate-*', 'clear'); b.touches('thatch', 'upper-*', 'clear')
    // the ladder: on the ground and on the sill (its rails)
    for (const q of [0, 1]) { b.landmark(`ladder rail ${q} on the ground`, `ladder-rail-${q}`, 'min', 'y', 0, 0.1 * MM); restsOn(b, `ladder-rail-${q}`, 'sill-f', [0, -1, 0], (lod === 2 ? 3 : 2) * MM); b.touches(`ladder-rail-${q}`, 'sill-f', 'its top on the sill'); b.touches(`ladder-rail-${q}`, 'floor-*', 'clear'); b.touches(`ladder-rail-${q}`, 'board-*', 'clear') }
    b.touches('door', 'board-*', 'sliding inside the wall, 3 mm clear'); b.touches('door', 'sill-f', 'on its groove, clear'); b.touches('door', 'chest-f', 'under the beam, clear')
    for (const q of [0, 1]) for (const e of [0, 1]) b.contact(`bench-${q}`, `bench-leg-${q}${e}`)
    touchAllOverlaps(b, parts) // every other pair whose boxes overlap: checked clear by real intersection
    finishProbes(b)
    b.budget([9000, 4000, 1400][lod])
    return b
}
const crossv = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]]
const dot3 = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2]
