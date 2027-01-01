/**
 * dwellings/lodge.mjs: the log cabin's variant `hunting-lodge` (dwellings-set.spec.md 1.1), the Rustic-style lodge.
 * Not a prop: log-cabin.mjs builds it when `params.type` is 'lodge'.
 *
 * Round logs Ø 0.35 to 0.40 m (chosen) with saddle notches scribed from the underside of the upper log (USDA 579), the
 * crowns sawn square and cut progressively shorter towards the top, a buttress at each corner (USFS App. E and PB 26:
 * "pronounced or exaggerated crowns that people sometimes cut progressively shorter toward the top of the wall"); 20 x
 * 28 ft inside (chosen); one and a half storeys: loft joists through the eave walls, three knee-wall courses over the
 * loft floor (chosen); the gables in logs carrying log purlins (PB 26) at 35 degrees (chosen); a porch along the front
 * eave side, 2.4 m deep (chosen), on round log columns (PB 26 fig. 5: "round log columns"), its shed roof hung from a
 * ledger on the loft joists' projecting ends; a stone chimney on the -x gable.
 *
 * Frame: x along the eaves (the gables face ±x), z front (+z, the porch and the door) to back, y up; the origin under
 * the centre of the inside. Every log is a computed mesh (dwellings/logs.mjs).
 */
import {MM} from '../lib.mjs'
import {rng, range, add, mul, ringsMesh, tube, importMesh, merge, boxMesh, loft, stone, xform, bounds, inspected, touchAllOverlaps} from './mesh.mjs'
import {makeLog, logMesh, fitCheck} from './logs.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

const FT = 0.3048, IN = 0.0254

export function buildLodge(b) {
    const lod = b.lod, P = b.params, r = rng(P.seed ?? 41)
    const W = 28 * FT, D = 20 * FT // inside 8.534 x 6.096 m (chosen)
    const RM = 0.1875, BAND = 0.05, H = 2 * RM + BAND // mid radius (Ø 0.375: 0.35 to 0.40 m); a course: a log and a 50 mm band
    const PIER = 0.25, Y0 = PIER + RM + 0.012 - 0.003
    const NC = 9, KJ = 6 // eave courses above the sills; the loft joists at the seventh gable course (the ground floor 2.3 m clear)
    const PITCH = 35 * Math.PI / 180, NQ = 5 // the roof (chosen); gable log courses over the top (the fifth purlin the ridge)
    const CR0 = 0.90, CR1 = 0.35 // crowns past the outer face: 0.90 m at the foot to 0.35 m at the top (chosen)
    const crown = k => CR0 + (CR1 - CR0) * k / NC
    const lsides = [10, 8, 6][lod], lstep = [1.4, 2.0, 3.2][lod], nRings = [8, 4, 2][lod]
    const logs = []
    const L = o => { const g = makeLog({seed: Math.floor(r() * 1e9), end0: 'square', end1: 'square', clear: 0.0003, ...o}); logs.push(g); return g }
    const rad = k => RM + 0.012 - 0.003 * k + range(r, -0.006, 0.006) // seeded, the larger at the bottom
    // ---- the corner courses: eave walls (logs along x at z = ±(D/2 + r)), the gables half a course up (along z) ----
    const eave = [], gab = []
    const rs = Array.from({length: NC + 2}, (_, k) => rad(Math.min(k, NC))), yE = [Y0]
    for (let k = 1; k <= NC + 1; k++) yE.push(yE[k - 1] + rs[k - 1] + rs[k] + BAND)
    for (let k = 0; k <= NC; k++) {
        const c = crown(k)
        eave.push([-1, 1].map(sz => { const rr = rs[k] + range(r, -0.004, 0.004), ext = W / 2 + 2 * rr + c; return L({name: `log-${sz < 0 ? 'b' : 'f'}-${k}`, axis: 'x', w: sz * (D / 2 + rr), y: yE[k], s0: -ext, s1: ext, r: rr, sill: k === 0, butt: k % 2 ? 1 : -1}) })) // (butts and tops alternate course to course, USDA 579: the wall stays level)
        const cg = crown(k + 0.5)
        gab.push([-1, 1].map(sx => { const rr = rad(k), ext = D / 2 + 2 * rr + cg; return L({name: `log-${sx < 0 ? 'l' : 'r'}-${k}`, axis: 'z', w: sx * (W / 2 + rr), y: (yE[k] + yE[k + 1]) / 2, s0: -ext, s1: ext, r: rr, butt: k % 2 ? 1 : -1}) }))
    }
    // ---- the loft joists: round logs along z at the seventh gable course's level, through both eave walls ----
    const NJ = 10, joists = []
    for (let q = 0; q < NJ; q++) {
        const x = -W / 2 + 0.55 + q * (W - 1.1) / (NJ - 1), rj = 0.12
        joists.push(L({name: `joist-${q}`, axis: 'z', w: x, y: gab[KJ][0].y, s0: -D / 2 - 2 * RM - 0.30, s1: D / 2 + 2 * RM + 0.70, r: rj, straight: true, stations: [-D / 2 + 0.03, D / 2 - 0.03]})) // (rings where the hewn top ends under the loft floor's edge)
    }
    for (let k = 0; k <= NC; k++) {
        for (const g of gab[k]) g.below.push(...eave[k])
        if (k > 0) for (const e of eave[k]) e.below.push(...gab[k - 1])
    }
    for (const j of joists) j.below.push(...eave[KJ])
    for (const e of eave[KJ + 1]) e.below.push(...joists)
    // ---- the roof's purlins (along x) and the gable logs (along z): as the default cabin, turned ----
    const NOTCH = 0.06, RP = 0.13
    const zE = D / 2 + RM, RAKE = 0.60, xR = W / 2 + 2 * RM + RAKE // the eave line; the rake overhang (chosen)
    const purl = []
    const eaveY = yE[NC + 1]
    purl.push([-1, 1].map(sz => L({name: `purlin-${sz < 0 ? 'b' : 'f'}-0`, axis: 'x', w: sz * zE, y: eaveY, s0: -xR, s1: xR, r: RP, straight: true})))
    for (const p of purl[0]) p.below.push(...gab[NC])
    const topOf = p => p.y + p.r / Math.cos(PITCH)
    const HG = (eaveY + RP / Math.cos(PITCH) + zE * Math.tan(PITCH) - RP / Math.cos(PITCH) - RM - RP + NOTCH - gab[NC][0].y) / NQ
    let gy = gab[NC][0].y + HG
    const plane = z => topOf(purl[0][1]) + (zE - Math.abs(z)) * Math.tan(PITCH)
    const gl = []
    for (let q = 1; q <= NQ; q++) {
        const pY = gy + RM + RP - NOTCH, zq = q === NQ ? 0 : zE - (pY + RP / Math.cos(PITCH) - topOf(purl[0][1])) / Math.tan(PITCH)
        const ext = Math.min(Math.abs(zq) + RP + 0.15, q === 1 ? zE - RP - 0.02 : Math.abs(purl.at(-1)[0].w) - RP - 0.02)
        gl.push([-1, 1].map(sx => L({name: `gable-${sx < 0 ? 'l' : 'r'}-${q}`, axis: 'z', w: sx * (W / 2 + RM), y: gy, s0: -ext, s1: ext, r: RM, straight: true})))
        const pair = q === NQ ? [L({name: 'ridge', axis: 'x', w: 0, y: pY, s0: -xR, s1: xR, r: RP, straight: true})]
            : [-1, 1].map(sz => L({name: `purlin-${sz < 0 ? 'b' : 'f'}-${q}`, axis: 'x', w: sz * zq, y: pY, s0: -xR, s1: xR, r: RP, straight: true}))
        for (const p of pair) p.below.push(...gl[q - 1])
        purl.push(pair)
        gy += HG
    }
    // ---- the porch: a ledger on the joists' front ends, pole rafters down to a beam on round log columns ----
    const zW = D / 2 + 2 * RM // the front wall's outer line
    const PD = 2.4, PP = 18 * Math.PI / 180 // porch 2.4 m deep (to the beam's outer face, chosen); its shed roof at 18 degrees (chosen)
    const RL = 0.11, RRf = 0.075, RB = 0.15, RC = 0.14, RPP = 0.055 // ledger, rafters, beam, columns, porch purlins (chosen)
    const zL = zW + 0.42, jTop = joists[0].y + joists[0].r
    const ledger = L({name: 'ledger', axis: 'x', w: zL, y: jTop + RL - 0.02, s0: -W / 2 + 0.1, s1: W / 2 - 0.1, r: RL, straight: true}) // (between the gables' crowns)
    ledger.below.push(...joists)
    const zB = zW + PD - RB, tP = Math.tan(PP)
    // the rafters' axis: on the ledger's top at zL, falling at PP to the beam; the beam under them
    const rafY = z => ledger.y + RL + RRf - 0.02 - (z - zL) * tP // (20 mm down: the scribed notch over the ledger)
    const beam = L({name: 'porch-beam', axis: 'x', w: zB, y: rafY(zB) - RRf - RB + 0.03, s0: -W / 2 - 2 * RM - 0.25, s1: W / 2 + 2 * RM + 0.25, r: RB, straight: true})
    const NRf = 9, rafters = []
    const rfX = Array.from({length: NRf}, (_, i) => -W / 2 + 0.25 + i * (W - 0.5) / (NRf - 1))
    // each rafter a pole from past the beam up onto the ledger (a short tail past it)
    for (const [i, x] of rfX.entries()) {
        const z0 = zB + RB + 0.30, z1 = zL - 0.20, g = makeLog({name: `porch-rafter-${i}`, axis: 'z', w: x, y: 0, s0: z1, s1: z0, r: RRf, straight: true, seed: 700 + i})
        g.centre = s => [rafY(s), x] // its axis along the pitch
        g.below.push(ledger, beam)
        rafters.push(g); logs.push(g)
    }
    // the porch purlins across the rafters, the shakes' nailers (0.60 m apart along the slope)
    const ppz = [], slopeL = (zB + RB + 0.3 - zL) / Math.cos(PP)
    for (let d = 0.15; d < slopeL - 0.05; d += 0.60) ppz.push(zL + d * Math.cos(PP))
    const pPurl = ppz.map((z, i) => { const g = makeLog({name: `porch-purlin-${i}`, axis: 'x', w: z, y: rafY(z) + RRf + RPP - 0.012, s0: -W / 2 - 2 * RM - 0.35, s1: W / 2 + 2 * RM + 0.35, r: RPP, straight: true, seed: 800 + i}); g.below.push(...rafters); logs.push(g); return g })

    // crowns under the main eaves: a gable log's crown cut back where its top would meet the shakes
    for (let k = 0; k <= NC; k++) for (const e of gab[k]) {
        const top = e.y + e.r + 0.01, zc = zE + (plane(0) - zE * Math.tan(PITCH) - top - 0.03) / Math.tan(PITCH)
        if (zc < e.s1) { e.s0 = -zc; e.s1 = zc }
    }
    // ---- meshes ----
    const parts = []
    const part = (name, slot, m, o = {}) => { parts.push({name, slot, m, o}); return name }
    const yFl0 = Math.max(...eave[0].map(g => g.y + g.r)) + 0.045 + 0.04
    for (const g of logs) {
        const m = logMesh(g, {sides: g.r < 0.1 ? [8, 6, 6][lod] : lsides, step: lstep, notchRings: nRings, wedgeLen: 0})
        if (P.fault === 'log-lifted' && g === eave[4][0]) m.V = m.V.map(v => [v[0], v[1] + 0.005, v[2]])
        if (g.sill) { const flat = g.y - g.r + 0.003; m.V = m.V.map(v => [v[0], Math.max(v[1], flat), v[2]]) }
        if (g.name.startsWith('joist-')) { const flat = g.y + g.r - 0.03; m.V = m.V.map(v => Math.abs(v[2]) < D / 2 - 0.03 + 1e-6 ? [v[0], Math.min(v[1], flat), v[2]] : v) } // hewn level inside for the loft floor
        part(g.name, 'wood-raw', m, {smooth: 60})
    }
    // ---- piers under the sills ----
    for (const [s, sz] of [['b', -1], ['f', 1]]) for (const [q, x] of [-W / 2, -W / 6, W / 6, W / 2].entries()) {
        const sl = eave[0][sz < 0 ? 0 : 1], z = sz * (D / 2 + sl.r), st = lod === 2 ? boxMesh([-0.2, 0, -0.2], [0.2, 0.5, 0.2]) : stone(600 + q * 2 + (sz > 0 ? 1 : 0), [0.45, 0.5, 0.42], {seg: [8, 6][lod]})
        const bb = bounds(st); xform(st, {move: [x, -bb.min[1], z]})
        const flat = sl.y - sl.r + 0.003; st.V = st.V.map(v => [v[0], Math.min(v[1], flat), v[2]])
        part(`pier-${s}${q}`, 'stone', st, {smooth: 50})
    }
    // ---- daub bands between the logs of each wall (sloped, set back 15 mm) ----
    const daubs = []
    const band = (lo, hi, a0, a1, name) => {
        const n = Math.max(2, Math.ceil((a1 - a0) / [1.0, 1.6, 3.0][lod]) + 1), ss = Array.from({length: n}, (_, i) => a0 + (a1 - a0) * i / (n - 1))
        const arc = [5, 2, 1][lod], rings = ss.map(s => {
            const [yl, wl] = lo.centre(s), [rl] = lo.radii(s), [yu, wu] = hi.centre(s), [ru] = hi.radii(s)
            const out = q => q * (Math.sign(lo.w) || 1), to = Math.min(rl, ru) - 0.015, pts = []
            const surfLo = t => yl + Math.sqrt(Math.max(0, rl * rl - t * t)), surfHi = t => yu - Math.sqrt(Math.max(0, ru * ru - t * t))
            for (let j = 0; j <= arc; j++) { const t = to - 2 * to * j / arc; pts.push([wl + out(t), surfLo(t) - 0.004]) }
            for (let j = 0; j <= arc; j++) { const t = -(to - 0.015) + 2 * (to - 0.015) * j / arc; pts.push([wu + out(t), surfHi(t) + 0.004]) }
            return pts.map(([u, v]) => lo.P(s, u, v))
        })
        return part(name, 'mortar', ringsMesh(rings), {smooth: 25})
    }
    for (let k = 0; k < NC; k++) for (const i of [0, 1]) {
        daubs.push(band(eave[k][i], eave[k + 1][i], -W / 2 + 0.002, W / 2 - 0.002, `daub-${i ? 'f' : 'b'}-${k}`))
        daubs.push(band(gab[k][i], gab[k + 1][i], -D / 2 + 0.002, D / 2 - 0.002, `daub-${i ? 'r' : 'l'}-${k}`))
    }
    for (const i of [0, 1]) { daubs.push(band(gab[NC][i], gl[0][i], -Math.min(D / 2, gl[0][i].s1) + 0.002, Math.min(D / 2, gl[0][i].s1) - 0.002, `daub-${i ? 'r' : 'l'}-g0`)); for (let q = 1; q < NQ; q++) daubs.push(band(gl[q - 1][i], gl[q][i], gl[q][i].s0 + 0.002, gl[q][i].s1 - 0.002, `daub-${i ? 'r' : 'l'}-g${q}`)) }
    // ---- floors: the ground floor's planks on pole joists on the sills (LOD 0), the loft's planks on the joists ----
    const floorJ = []
    if (lod === 0) for (let q = 0; q < 10; q++) {
        const x = -W / 2 + 0.35 + q * (W - 0.7) / 9, j = makeLog({name: `fjoist-${q}`, axis: 'z', w: x, y: yFl0 - 0.04 - 0.075 + 0.015, s0: -D / 2 - RM, s1: D / 2 + RM, r: 0.075, seed: 950 + q, straight: true})
        j.below.push(...eave[0])
        const m = logMesh(j, {sides: 10, step: 1.0, notchRings: 8}), flat = yFl0 - 0.04
        m.V = m.V.map(v => [v[0], Math.min(v[1], flat), v[2]])
        floorJ.push(part(j.name, 'wood-raw', m, {smooth: 40})); logs.push(j)
    }
    part('floor', 'wood-raw', boxMesh([-W / 2 + 0.03, yFl0 - 0.04, -D / 2 + 0.03], [W / 2 - 0.03, yFl0, D / 2 - 0.03]))
    const yFl1 = joists[0].y + joists[0].r - 0.03 + 0.04
    if (lod < 2) part('loft-floor', 'wood-raw', boxMesh([-W / 2 + 0.03, yFl1 - 0.04, -D / 2 + 0.03], [W / 2 - 0.03, yFl1, D / 2 - 0.03]))
    // ---- shakes: rows between the purlins (main roof, both slopes) and between the porch's nailers ----
    const shakeRows = []
    const IN6 = 6 * IN
    const shakeRoof = (pre, s, zs, pl, ang, zMin, xs) => { // zs: the eave edge, then the purlins' z (outward to inward); pl(z): the nailers' top plane
        const cosT = Math.cos(ang), sinT = Math.sin(ang)
        let prevTop = null
        for (let j = 0; j + 1 < zs.length; j++) {
            const zb = zs[j] + (j === 0 ? 0 : -IN6 * cosT * 0 + IN6 * cosT), zh = Math.max(zMin, zs[j + 1])
            // (the butt lifted over the row below where its staggered butts reach)
            const lift0 = j === 0 ? 0 : prevTop(zb + 2 * IN * cosT) + 0.001, liftAt = z => lift0 * (z - zh) / (zb - zh)
            const n = [0, cosT, s * sinT], sh = []
            const pt = (zz, x, up, zb2, tb) => { const t = (zb2 - zz) / (zb2 - zh); return add([x, pl(zz), s * zz], mul(n, liftAt(Math.min(zz, zb)) + (up ? tb + (0.006 - tb) * t : 0) + 0.0005)) }
            if (lod > 0) sh.push(loft([pt(zb, xs[0], 0, zb, IN), pt(zb, xs[1], 0, zb, IN), pt(zh, xs[1], 0, zb, IN), pt(zh, xs[0], 0, zb, IN)], [pt(zb, xs[0], 1, zb, IN), pt(zb, xs[1], 1, zb, IN), pt(zh, xs[1], 1, zb, IN), pt(zh, xs[0], 1, zb, IN)]))
            for (let x = xs[0]; lod === 0 && x < xs[1] - 0.05;) {
                const w = range(r, 6, 9) * IN, x0 = x + 0.0015, x1 = Math.min(xs[1], x + w) - 0.0015, off = j === 0 ? 0 : range(r, 0, 2 * IN)
                x += w
                if (x1 - x0 < 0.03) continue
                const tb = range(r, 0.75, 1.25) * IN, zb2 = zb + off * cosT
                sh.push(loft([pt(zb2, x0, 0, zb2, tb), pt(zb2, x1, 0, zb2, tb), pt(zh, x1, 0, zb2, tb), pt(zh, x0, 0, zb2, tb)], [pt(zb2, x0, 1, zb2, tb), pt(zb2, x1, 1, zb2, tb), pt(zh, x1, 1, zb2, tb), pt(zh, x0, 1, zb2, tb)]))
            }
            shakeRows.push(part(`${pre}-${j}`, 'shingle', merge(sh), {smooth: 5}))
            prevTop = z => { const t = Math.max(0, Math.min(1, (zb + 2 * IN * cosT - z) / (zb + 2 * IN * cosT - zh))); return liftAt(Math.min(z, zb)) + 1.25 * IN + (0.006 - 1.25 * IN) * t + 0.0015 }
        }
    }
    {
        const topFace = bounds(parts.find(p => p.name === eave[NC][1].name).m).max[2]
        const xsM = [-xR + 0.05, xR - 0.05]
        for (const s of [-1, 1]) shakeRoof(`shakes-${s < 0 ? 'b' : 'f'}`, s, [topFace + 0.46, ...purl.map(p => Math.abs(p[0].w))], z => plane(z), PITCH, 0.003, xsM)
        const topP = z => rafY(z) + RRf + RPP - 0.012 + RPP / Math.cos(PP) // the porch nailers' top plane (the purlins' tangent plane)
        shakeRoof('porch-shakes', 1, [zB + RB + 0.30, ...ppz.slice().reverse()], topP, PP, ppz[0] - 0.0, [-W / 2 - 2 * RM - 0.35, W / 2 + 2 * RM + 0.35])
    }
    // ---- the porch's columns on flagstones, the flagstone floor ----
    const colX = [-W / 2 + 0.25, -W / 6, W / 6, W / 2 - 0.25], colZ = zB
    // the deck at the door's floor (boards 50 mm, 20 mm under the floor) between the gables' crowns, on three sleeper logs, on flat stones
    const deckTop = yFl0 - 0.02, deckX = W / 2 - 0.02, RS = 0.10, sleepZ = [zW + 0.35, zW + PD / 2, zW + PD - 0.15]
    part('porch-floor', 'wood-raw', boxMesh([-deckX, deckTop - 0.05, zW + 0.03], [deckX, deckTop, zW + PD + 0.1]))
    sleepZ.forEach((z, i) => {
        part(`porch-sleeper-${i}`, 'wood-raw', tube([[-deckX + 0.1, deckTop - 0.05 - RS, z], [deckX - 0.1, deckTop - 0.05 - RS, z]], RS, [10, 8, 6][lod], {phase: Math.PI / 2}), {smooth: 40}) // (a vertex up under the deck, one down on the stones)
        for (const [q, x] of [-deckX + 0.4, -W / 6, W / 6, deckX - 0.4].entries()) {
            const yb = deckTop - 0.05 - 2 * RS, st = lod === 2 ? boxMesh([-0.17, 0, -0.17], [0.17, 0.5, 0.17]) : stone(650 + i * 4 + q, [0.36, 0.5, 0.34], {seg: [8, 6][lod]})
            const bb = bounds(st); xform(st, {move: [x, -bb.min[1], z]}); st.V = st.V.map(v => [v[0], Math.min(v[1], yb), v[2]])
            part(`porch-stone-${i}${q}`, 'stone', st, {smooth: 50})
        }
    })
    const columns = colX.map((x, i) => part(`porch-column-${i}`, 'wood-raw', tube([[x, deckTop, colZ], [x, beam.bottom(x, colZ) - 0.0005, colZ]], RC, lsides), {smooth: 40}))
    // ---- the door (front wall, under the porch) and windows (front and back); the chimney (-x gable) ----
    const DW = 36 * IN, DH = 80 * IN, SETTLE = 3 * IN, zF = D / 2, zFo = D / 2 + 2 * RM + 0.03
    part('jamb-l', 'wood-raw', boxMesh([-DW / 2 - 0.09, yFl0, zF - 0.002], [-DW / 2, yFl0 + DH + 0.09, zFo]))
    part('jamb-r', 'wood-raw', boxMesh([DW / 2, yFl0, zF - 0.002], [DW / 2 + 0.09, yFl0 + DH + 0.09, zFo]))
    part('door-head', 'wood-raw', boxMesh([-DW / 2, yFl0 + DH, zF - 0.002], [DW / 2, yFl0 + DH + 0.09, zFo]))
    const doorAng = (P.door ?? 0) * Math.PI / 180
    {
        const z0 = zF - 0.005 - 0.045, leaf = merge([boxMesh([-DW / 2 - 0.02, yFl0 + 0.003, z0], [DW / 2 + 0.02, yFl0 + DH + 0.02, zF - 0.005]),
            ...(lod < 2 ? [0.25, 1.0, 1.75].map(y => boxMesh([-DW / 2 + 0.04, yFl0 + y, z0 - 0.03], [DW / 2 - 0.04, yFl0 + y + 0.12, z0 - 0.0001])) : [])])
        const piv = [-DW / 2 - 0.02, 0, z0]
        const turn = m => { m.V = m.V.map(([x, y, z]) => { const dx = x - piv[0], dz = z - piv[2]; return [piv[0] + dx * Math.cos(doorAng) + dz * Math.sin(doorAng), y, piv[2] - dx * Math.sin(doorAng) + dz * Math.cos(doorAng)] }); return m }
        part('door', 'wood-raw', turn(leaf))
        if (lod < 2) for (const [q, y] of [0.12, 1.90].entries()) part(`hinge-${q}`, 'steel-dark', turn(boxMesh([-DW / 2 - 0.015, yFl0 + y, z0 - 0.006], [-DW / 2 + 0.40, yFl0 + y + 0.05, z0 - 0.0001])))
        if (lod === 2) b.dropSlot('steel-dark', 'the strap hinges (50 mm) are under a pixel at the LOD 2 distance (151 m: 130 mm a pixel)')
    }
    const wins = [[1, -2.4], [1, 2.4], [-1, -1.8], [-1, 1.8]], WIN = {w: 0.75, h: 1.0, sill: 0.85}
    wins.forEach(([s, x], q) => {
        const y0 = yFl0 + WIN.sill, zi = s * D / 2, zo = s * (D / 2 + 2 * RM + 0.03), z0 = Math.min(zi, zo), z1 = Math.max(zi, zo), w = WIN.w, h = WIN.h
        part(`window-${q}-sill`, 'wood-raw', boxMesh([x - w / 2 - 0.07, y0 - 0.07, z0], [x + w / 2 + 0.07, y0, z1]))
        part(`window-${q}-head`, 'wood-raw', boxMesh([x - w / 2 - 0.07, y0 + h, z0], [x + w / 2 + 0.07, y0 + h + 0.07, z1]))
        part(`window-${q}-jamb0`, 'wood-raw', boxMesh([x - w / 2 - 0.07, y0, z0], [x - w / 2, y0 + h, z1]))
        part(`window-${q}-jamb1`, 'wood-raw', boxMesh([x + w / 2, y0, z0], [x + w / 2 + 0.07, y0 + h, z1]))
        const zs = s * (D / 2 + RM)
        part(`glass-${q}`, 'glass', boxMesh([x - w / 2 + 0.003, y0 + 0.003, zs - 0.002], [x + w / 2 - 0.003, y0 + h - 0.003, zs + 0.002]))
        if (lod < 2) part(`sash-${q}`, 'wood-raw', merge([boxMesh([x - w / 2 + 0.003, y0 + h / 2 - 0.015, Math.min(zs - s * 0.02, zs - s * 0.003)], [x + w / 2 - 0.003, y0 + h / 2 + 0.015, Math.max(zs - s * 0.02, zs - s * 0.003)]),
            boxMesh([x - 0.015, y0 + 0.003, Math.min(zs - s * 0.02, zs - s * 0.003)], [x + 0.015, y0 + h / 2 - 0.016, Math.max(zs - s * 0.02, zs - s * 0.003)]),
            boxMesh([x - 0.015, y0 + h / 2 + 0.016, Math.min(zs - s * 0.02, zs - s * 0.003)], [x + 0.015, y0 + h - 0.003, Math.max(zs - s * 0.02, zs - s * 0.003)])]))
    })
    // the chimney: stone courses round a mortar core, its base against the -x gable's logs, its stack through the rake
    const ridgeTop = Math.max(...purl.at(-1).map(p => p.y + p.r)) + 0.08
    const CH = {base: {w: 1.9, d: 1.1, h: 2.4}, stack: {w: 1.0, d: 0.7, x0: 0.15}, shoulder: 3.3, top: ridgeTop + 0.9}
    const xW = -(W / 2 + 2 * (RM + 0.02)) - 0.01
    const outline = y => { const t = Math.max(0, Math.min(1, (y - CH.base.h) / (CH.shoulder - CH.base.h))); return [xW - CH.base.d + (CH.base.d - CH.stack.x0 - CH.stack.d) * t, xW - CH.stack.x0 * t, CH.base.w / 2 + (CH.stack.w / 2 - CH.base.w / 2) * t] }
    const cys = [0]
    for (let y = 0; y < CH.top - 0.3;) { y += range(r, 0.2, 0.3); cys.push(Math.min(y, CH.top)) }
    if (cys.at(-1) < CH.top) cys.push(CH.top)
    const ringAt = (y, dd) => { const [x0, x1, hw] = outline(y); return [[x0 + dd, y, -hw + dd], [x1 - dd, y, -hw + dd], [x1 - dd, y, hw - dd], [x0 + dd, y, hw - dd]] }
    const coreYs = [...new Set([0, CH.base.h, CH.shoulder, CH.top].map(v => +v.toFixed(5)))].sort((p, q) => p - q)
    const stones = []
    if (lod > 0) stones.push(part('chimney', 'stone', ringsMesh(coreYs.map(y => ringAt(y, 0)))))
    else part('chimney-core', 'mortar', ringsMesh(coreYs.map(y => ringAt(y, 0.015))))
    for (let c = 0; lod === 0 && c + 1 < cys.length; c++) {
        const y0 = cys[c] + 0.006, y1 = cys[c + 1] - 0.006, ym = (y0 + y1) / 2, [x0, x1, hw] = outline(ym), dep = 0.24, st = []
        const lay = (len, f) => { let a = 0; while (a < len - 0.05) { const l = Math.min(range(r, 0.3, 0.65), len - a); if (l > 0.1) f(a + 0.006, a + l - 0.006); a += l } }
        const swap = c % 2 === 0, inner = ym > CH.base.h
        for (const sz of [1, -1]) lay(x1 - x0 - (swap ? 0 : (inner ? 2 : 1) * dep), (a0, a1) => { const xa = x0 + (swap ? 0 : dep) + a0, xb = x0 + (swap ? 0 : dep) + a1; st.push(boxMesh([xa, y0, sz > 0 ? hw - dep : -hw], [xb, y1, sz > 0 ? hw : -hw + dep])) })
        for (const [xs, xf] of [[x0, 1], ...(inner ? [[x1, -1]] : [])]) lay(2 * hw - (swap ? 2 * dep : 0), (a0, a1) => { const za = -hw + (swap ? dep : 0) + a0, zb2 = -hw + (swap ? dep : 0) + a1; st.push(boxMesh([xf > 0 ? xs : xs - dep, y0, za], [xf > 0 ? xs + dep : xs, y1, zb2])) })
        stones.push(part(`chimney-${c}`, 'stone', merge(st)))
    }

    // ---- import; cuts: the flue, the chimney through the rake, the door, the windows, the joists through the bands ----
    for (const p of parts) importMesh(b, p.name, p.slot, p.m, p.o)
    const hit = (n, mn, mx) => { const p = parts.find(q => q.name === n), bb = bounds(p.m); return [0, 1, 2].every(i => bb.max[i] > mn[i] && bb.min[i] < mx[i]) }
    const cutBox = (pre, mn, mx, names) => names.forEach((n, k) => { b.box(`__${pre}-${k}`, null, mn, mx); b.cut(n, [`__${pre}-${k}`]) })
    { const [x0, x1] = outline(CH.top), xc = (x0 + x1) / 2, mn = [xc - 0.16, CH.top - 0.6, -0.16], mx = [xc + 0.16, CH.top + 0.05, 0.16]; cutBox('flue', mn, mx, [...(lod === 0 ? ['chimney-core'] : []), ...stones.filter(n => hit(n, mn, mx))]) }
    { const [x0, x1, hw] = outline(CH.top), mn = [x0 - 0.05, CH.shoulder, -hw - 0.05], mx = [x1 + 0.05, CH.top + 1, hw + 0.05]; cutBox('chim', mn, mx, [...shakeRows, ...logs.filter(g => g.name.startsWith('purlin') || g.name === 'ridge').map(g => g.name)].filter(n => hit(n, mn, mx))) }
    const front = logs.filter(g => g.axis === 'x' && g.w > 0 && Math.abs(g.w - (D / 2 + g.r)) < 0.03 && g.y - g.r < yFl0 + DH + 0.09 + SETTLE && g.y + g.r > yFl0)
    cutBox('door', [-DW / 2 - 0.092, yFl0 - 0.002, zF - 0.06], [DW / 2 + 0.092, yFl0 + DH + 0.09 + SETTLE, zFo + 0.05], [...front.map(g => g.name), ...daubs.filter(n => /^daub-f-\d+$/.test(n) && hit(n, [-DW / 2 - 0.092, yFl0, zF - 0.06], [DW / 2 + 0.092, yFl0 + DH + 0.09 + SETTLE, zFo + 0.05]))])
    wins.forEach(([s, x], q) => {
        const y0 = yFl0 + WIN.sill, mn = [x - WIN.w / 2 - 0.072, y0 - 0.072, s > 0 ? D / 2 - 0.05 : -D / 2 - 2 * RM - 0.1], mx = [x + WIN.w / 2 + 0.072, y0 + WIN.h + 0.072, s > 0 ? D / 2 + 2 * RM + 0.1 : -D / 2 + 0.05]
        cutBox(`win${q}`, mn, mx, [...logs.filter(g => g.axis === 'x' && Math.sign(g.w) === s && Math.abs(Math.abs(g.w) - (D / 2 + g.r)) < 0.03).map(g => g.name), ...daubs.filter(n => n.startsWith(`daub-${s > 0 ? 'f' : 'b'}-`))].filter(n => hit(n, mn, mx)))
    })
    for (const [i, s2] of [[0, 'b'], [1, 'f']]) joists.forEach((j, k) => { b.run({op: 'duplicate', object: j.name, name: `__jc-${s2}${k}`}); b.cut(`daub-${s2}-${KJ}`, [`__jc-${s2}${k}`]); void i })
    if (lod === 0) for (const s2 of ['b', 'f']) floorJ.forEach((j, k) => { b.run({op: 'duplicate', object: j, name: `__fc-${s2}${k}`}); b.cut(`daub-${s2}-0`, [`__fc-${s2}${k}`]) })
    b.moves('door', [-DW / 2 - 0.02, 0, zF - 0.05], 'y', P.door ? [] : [30, 60, 100])
    if (lod < 2) for (const q of [0, 1]) b.attach(`hinge-${q}`, 'door')

    // ---- checks (spec 2) ----
    const mid = 4
    b.verify('inside 8.534 x 6.096 m between the walls\' inner faces (mid-height course)', [{op: 'measure', mode: 'bounds', object: [gab[mid][0].name, gab[mid][1].name, eave[mid][0].name, eave[mid][1].name]}], res => {
        const [l, rr, bk, f] = res[0]?.data ?? []
        // the gable logs' inner faces between the eave walls (their crowns run past): measured as the logs' centre lines less the radii
        const w = (rr.min[0] + rr.max[0]) / 2 - (l.min[0] + l.max[0]) / 2 - gab[mid][0].r - gab[mid][1].r, d = (f.min[1] + f.max[1] > 0 ? (f.min[2] + f.max[2]) / 2 : 0) - (bk.min[2] + bk.max[2]) / 2 - eave[mid][0].r - eave[mid][1].r
        return [{label: 'across (x)', got: (w / MM).toFixed(0), want: `${(W / MM).toFixed(0)} ±30`, ok: Math.abs(w - W) <= 30 * MM}, {label: 'along (z)', got: (d / MM).toFixed(0), want: `${(D / MM).toFixed(0)} ±30`, ok: Math.abs(d - D) <= 30 * MM}]
    })
    for (const g of logs) for (const c of g.below) {
        restsOn(b, g.name, c.name, [0, -1, 0], (lod === 2 ? 3 : 1) * MM)
        if (lod === 0 && !g.name.startsWith('porch-rafter')) fitCheck(b, g.name, c.name, 2 * MM)
        b.allowOverlap(g.name, c.name, 'the saddle notch: scribed onto the log below (its fit checked within 2 mm at LOD 0)')
    }
    b.verify('crowns shorter each course up (the buttress): past the outer face, sawn square', [{op: 'measure', mode: 'bounds', object: eave.map(e => e[1].name)}], res => {
        const bs = res[0]?.data ?? [], c = bs.map((bb, k) => bb.max[0] - (W / 2 + gab[Math.max(0, k - 1)][1].r * 2))
        const ok = c.every((v, k) => k === 0 || v < c[k - 1] - 0.02)
        return {got: c.map(v => (v / MM).toFixed(0)).join(', '), want: 'each shorter than the one under it (900 to 350)', ok}
    })
    b.verify('roof pitch from the purlins\' tops: 35°', [{op: 'measure', mode: 'bounds', object: [purl[0][1].name, 'ridge']}], res => {
        const [e, rg] = res[0]?.data ?? [], ang = Math.atan2(rg.max[1] - e.max[1], (e.min[2] + e.max[2]) / 2) * 180 / Math.PI
        return {got: `${ang.toFixed(2)}°`, want: '35.00 ±0.3', ok: Math.abs(ang - 35) <= 0.3}
    })
    b.verify('porch 2.4 m deep (the front wall\'s line to the beam\'s outer face)', [{op: 'measure', mode: 'bounds', object: ['porch-beam']}], res => {
        const bb = res[0]?.data?.[0], d = (bb.min[2] + bb.max[2]) / 2 + RB - zW // (its axis plus its radius: the polygon's flats fall inside the round)
        return {got: (d / MM).toFixed(0), want: '2400 ±10', ok: Math.abs(d - PD) <= 0.01}
    })
    for (const c of columns) { restsOn(b, c, 'porch-floor'); b.touches(c, 'porch-beam', 'under the beam') }
    b.verify('the chimney stands 0.9 m over the ridge', [{op: 'measure', mode: 'bounds', object: [stones.at(-1), 'ridge']}], res => {
        const [c, rg] = res[0]?.data ?? [], d = c.max[1] - rg.max[1]
        return {got: (d / MM).toFixed(0), want: '>= 880', ok: d >= 0.88}
    })
    probe(b, 'door 2.03 m high: clear inside the frame', [-DW / 2 + 0.003, yFl0 + 0.003, zF + 0.005], [DW / 2 - 0.003, yFl0 + DH - 0.003, zFo - 0.01], {names: ['jamb-l', 'jamb-r', 'door-head', ...front.map(g => g.name)]})
    probe(b, 'door: 5 mm taller meets the head', [-0.1, yFl0 + 1.0, zF + 0.005], [0.1, yFl0 + DH + 0.005, zFo - 0.01], {clear: false, names: ['door-head']})
    const others = () => b.checks.closed.filter(n => n !== 'door' && !n.startsWith('hinge'))
    probe(b, 'a 1.8 m figure stands inside, passes the door and the porch', [-0.2, yFl0 + 0.01, -0.5], [0.2, yFl0 + 1.8, zW + PD + 0.3], {names: others().filter(n => n !== 'porch-floor')})
    probe(b, 'a 1.8 m figure stands on the porch under its beam', [-0.2, deckTop + 0.01, zB - 0.5], [0.2, deckTop + 1.81, zB + 0.1], {})
    sleepZ.forEach((_, i) => { restsOn(b, 'porch-floor', `porch-sleeper-${i}`); for (let q = 0; q < 4; q++) restsOn(b, `porch-sleeper-${i}`, `porch-stone-${i}${q}`) })
    probe(b, 'a 1.2 m knee wall: a figure kneels in the loft', [-0.2, yFl1 + 0.01, -0.3], [0.2, yFl1 + 1.8, 0.3], {})
    for (const n of daubs) b.allowOverlap(n, 'log-*', 'packed between the logs (4 mm into their curve)'), b.allowOverlap(n, 'gable-*', 'packed between the logs'), b.allowOverlap(n, 'joist-*', 'packed round the joists')
    b.allowOverlap('pier-*', 'log-*', 'checked below: the sill\'s hewn face on its pier'); for (const p of parts.filter(p => p.name.startsWith('pier-'))) b.touches(p.name, p.name.includes('-b') ? eave[0][0].name : eave[0][1].name, 'the sill on its pier')
    for (const n of floorJ) b.allowOverlap(n, 'log-*', 'notched into the sill logs')
    if (lod === 0) b.allowOverlap('chimney-*', 'chimney-core', 'the stones bedded in the mortar core')
    touchAllOverlaps(b, parts)
    finishProbes(b)
    b.budget([90000, 36000, 17000][lod]) // spec 3: 35k, 14k, 5k estimated; as built (spec 5)
    return b
}
