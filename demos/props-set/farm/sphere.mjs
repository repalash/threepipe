/**
 * A spherical pressure tank on legs (farm-set.spec.md 1.8): 12.4 m Ø (1000 m³; a maker's capacity table, secondary),
 * legs at the equator braced in pairs by crossed rods, the legs fireproofed with concrete (Wikipedia "Horton sphere",
 * secondary); 8 legs, the bottom 2.0 m over the grade, a stair tower in switchback flights to a bridge onto a top
 * platform with 42 in rails, relief valves on it, a bottom nozzle (all chosen).
 *
 * Frame: the sphere's axis on y, the stair tower on +x, y up from the grade.
 */
import {MM, IN} from '../lib.mjs'
import {FT, Near} from './farm.mjs'

export const D = 12.4, LEGS = 8, CLEAR = 2.0
export const DIAG = 25.8
const LEG = {r: 0.3, fire: 0.05}, ROD = 0.04, RAIL = 42 * IN

export function buildSphere(b) {
    const lod = b.lod, R = new Near(b)
    const r = D / 2, yc = CLEAR + r, yTop = yc + r, seg = [64, 32, 16][lod]
    // ---- the shell: a solid of revolution, axis to axis ----
    const n = [32, 16, 8][lod], prof = Array.from({length: n + 1}, (_, i) => { const t = Math.PI * i / n; return [r * Math.sin(t), yc + r * Math.cos(t)] })
    prof[0] = [0, yTop]; prof[n] = [0, yc - r]
    b.lathe('shell', 'paint-white', prof, {segments: seg}); R.add('shell', [-r, yc - r, -r], [r, yTop, r])
    // ---- legs: steel pipes tangent to the shell at the equator, a concrete jacket up to 1.0 m under it, pads ----
    const rl = r + LEG.r, legA = k => 2 * Math.PI * (k + 0.5) / LEGS // the legs between the axes: the tower's bridge passes between two
    const legP = k => [rl * Math.cos(legA(k)), -rl * Math.sin(legA(k))]
    for (let k = 0; k < LEGS; k++) {
        const [x, z] = legP(k)
        R.box(`pad-${k}`, 'concrete', [x - 0.6, 0, z - 0.6], [x + 0.6, 0.3, z + 0.6])
        b.cyl(`leg-${k}`, 'paint-white', [x, 0.3, z], LEG.r, yc - 0.3, {segments: [24, 12, 8][lod]}); R.add(`leg-${k}`, [x - LEG.r, 0.3, z - LEG.r], [x + LEG.r, yc, z + LEG.r])
        b.contact(`leg-${k}`, `pad-${k}`)
        b.lathe(`fire-${k}`, 'concrete', [[LEG.r, 0.3], [LEG.r + LEG.fire, 0.3], [LEG.r + LEG.fire, yc - 1.0], [LEG.r, yc - 1.0]], {center: [x, 0, z], segments: [24, 12, 8][lod], closed: true})
        R.add(`fire-${k}`, [x - LEG.r - LEG.fire, 0.3, z - LEG.r - LEG.fire], [x + LEG.r + LEG.fire, yc - 1.0, z + LEG.r + LEG.fire])
        b.contact(`fire-${k}`, `pad-${k}`)
    }
    // ---- braces: two rods across each bay, from low on one leg to high on the next; one passes 60 mm outside the other ----
    if (lod === 2) b.dropSlot('steel-dark', 'the brace rods (40 mm) and valves: under a pixel (200 mm) at the LOD 2 distance (232 m)')
    if (lod < 2) for (let k = 0; k < LEGS; k++) {
        const A = legP(k), B = legP((k + 1) % LEGS), d = [B[0] - A[0], B[1] - A[1]], L = Math.hypot(...d), u = [d[0] / L, d[1] / L]
        const out = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], ol = Math.hypot(...out), on = [out[0] / ol, out[1] / ol] // outward, across the bay
        const off = LEG.r + LEG.fire + 40 * MM, y0 = 1.2, y1 = yc - 1.3 // the rods' ends 40 mm off the jackets (on clevis plates, not drawn)
        for (const [j, ya, yb, o] of [[0, y0, y1, -0.03], [1, y1, y0, 0.03]]) {
            const p0 = [A[0] + u[0] * off + on[0] * o, ya, A[1] + u[1] * off + on[1] * o], p1 = [B[0] - u[0] * off + on[0] * o, yb, B[1] - u[1] * off + on[1] * o]
            const nm = `brace-${k}-${j}`
            b.part(nm, 'steel-dark', 'structure/rail', {points: [p0, p1], d: ROD})
            R.add(nm, [Math.min(p0[0], p1[0]) - ROD, Math.min(ya, yb) - ROD, Math.min(p0[2], p1[2]) - ROD], [Math.max(p0[0], p1[0]) + ROD, Math.max(ya, yb) + ROD, Math.max(p0[2], p1[2]) + ROD])
        }
    }
    // ---- the stair tower on +x: 8 switchback flights of 10 risers to the top, landings at the ends, posts, a bridge ----
    const H = yTop + 0.15, nF = 8, nR = 10, rise = H / (nF * nR), run = 0.25 // 0.18 m risers, 36° (OSHA 1910.25: 30 to 50°)
    const W = 1.0, gap = 0.2, xt0 = rl + LEG.r + LEG.fire + 0.6, xt1 = xt0 + 2 * W + gap, flightL = nR * run, zA = -flightL / 2, zB = flightL / 2, LD = 1.0
    const postAt = [[xt0, zA - LD], [xt1, zA - LD], [xt0, zB + LD], [xt1, zB + LD], [xt0, 0], [xt1, 0]]
    postAt.forEach(([x, z], k) => R.box(`tpost-${k}`, 'steel-galv', [x - 0.05, 0, z - 0.05], [x + 0.05, H + RAIL, z + 0.05]))
    for (let f = 0; f < nF; f++) {
        const up = f % 2 === 0, lane = up ? [xt0 + 0.05, xt0 + 0.05 + W] : [xt1 - 0.05 - W, xt1 - 0.05], y0 = f * nR * rise
        if (lod < 2) for (let i = 1; i < nR; i++) { // treads (the last riser lands on the landing)
            const z = up ? zA + i * run : zB - i * run, y = y0 + i * rise
            R.box(`tread-${f}-${i}`, 'steel-galv', [lane[0] + 0.03, y - 0.03, up ? z - 0.025 : z - run], [lane[1] - 0.03, y, up ? z + run : z + 0.025])
        }
        // stringers: sloped bands on both sides of the lane
        for (const [s, x0] of [['a', lane[0]], ['b', lane[1] - 0.03]]) {
            const za = up ? zA : zB, zb = up ? zB : zA, ya = y0, yb = y0 + nR * rise
            R.prismX(`stringer-${f}${s}`, 'steel-galv', [[za, ya - 0.2], [zb, yb - 0.2], [zb, yb + 0.02], [za, ya + 0.02]].map(([z, y]) => [z, Math.max(0, y)]), x0, x0 + 0.03)
        }
        // the landing at the flight's top, across both lanes
        const yl = y0 + nR * rise, zl = up ? [zB, zB + LD] : [zA - LD, zA]
        R.box(`landing-${f}`, 'steel-galv', [xt0 + 0.05, yl - 0.05, zl[0]], [xt1 - 0.05, yl, zl[1]])
    }
    // the bridge from the top landing onto the top platform, and the platform on the crown (on short legs)
    const yB = H, top = [-1.2, 1.2], pz = [zA - LD - 0.05, 1.2], bz = [zA - LD + 0.05, zA] // the bridge meets the top landing (at the -z end)
    R.box('bridge', 'steel-galv', [top[1], yB - 0.3, bz[0]], [xt0 + 0.05, yB, bz[1]])
    R.box('platform', 'steel-galv', [top[0], yB - 0.1, pz[0]], [top[1], yB, pz[1]])
    for (const [k, [x, z]] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]].entries()) {
        const ys = yc + Math.sqrt(r * r - x * x - z * z) // the shell under the post's centre
        R.box(`pf-leg-${k}`, 'steel-galv', [x - 0.05, ys + 0.01, z - 0.05], [x + 0.05, yB - 0.1, z + 0.05])
    }
    // rails at 42 in round the platform and along the bridge (LOD 0, 1: 50 mm members, under a pixel at the LOD 2 distance)
    if (lod < 2) {
        const rail = (nm, a, c) => { b.part(nm, 'steel-galv', 'structure/rail', {points: [a, c], d: 42.4 * MM}); R.add(nm, a.map((v, i) => Math.min(v, c[i]) - 0.03), a.map((v, i) => Math.max(v, c[i]) + 0.03)) }
        const yr = yB + RAIL - 0.0212
        rail('prail-w', [top[0] + 0.03, yr, pz[0] + 0.03], [top[0] + 0.03, yr, pz[1] - 0.03]); rail('prail-n', [top[0] + 0.1, yr, pz[0] + 0.03], [top[1] - 0.03, yr, pz[0] + 0.03]); rail('prail-s', [top[0] + 0.1, yr, pz[1] - 0.03], [top[1] - 0.03, yr, pz[1] - 0.03])
        rail('prail-e', [top[1] - 0.03, yr, bz[1] + 0.1], [top[1] - 0.03, yr, pz[1] - 0.1])
        for (const [k, [x, z]] of [[top[0] + 0.03, pz[0] + 0.03], [top[0] + 0.03, pz[1] - 0.03], [top[1] - 0.03, pz[0] + 0.03], [top[1] - 0.03, pz[1] - 0.03]].entries()) R.box(`prail-post-${k}`, 'steel-galv', [x - 0.02, yB, z - 0.02], [x + 0.02, yr - 0.0212, z + 0.02])
        rail('brail-a', [top[1] + 0.05, yr, bz[0] + 0.03], [xt0 - 0.06, yr, bz[0] + 0.03]); rail('brail-b', [top[1] + 0.05, yr, bz[1] - 0.03], [xt0 - 0.06, yr, bz[1] - 0.03])
        for (const [k, x] of [top[1] + 0.05, (top[1] + xt0) / 2, xt0 - 0.08].entries()) for (const z of [bz[0] + 0.03, bz[1] - 0.03]) R.box(`brail-post-${k}-${z > bz[0] + 0.1 ? 'b' : 'a'}`, 'steel-galv', [x - 0.02, yB, z - 0.02], [x + 0.02, yr - 0.0212, z + 0.02])
        if (lod === 0) for (const [k, x] of [-0.5, 0.5].entries()) { b.cyl(`valve-${k}`, 'steel-dark', [x, yB, 0.3], 0.08, 0.5, {segments: 16}); R.add(`valve-${k}`, [x - 0.08, yB, 0.22], [x + 0.08, yB + 0.5, 0.38]) }
    }
    // the bottom nozzle: a pipe from the shell's bottom down, with a flange
    b.cyl('nozzle', 'paint-white', [0, 0.8, 0], 0.1, yc - r - 0.8, {segments: [24, 12, 8][lod]}); R.add('nozzle', [-0.1, 0.8, -0.1], [0.1, yc - r, 0.1]) // up to the shell's bottom point
    b.cyl('nozzle-flange', 'paint-white', [0, 0.77, 0], 0.18, 0.03, {segments: [24, 12, 8][lod]}); R.add('nozzle-flange', [-0.18, 0.77, -0.18], [0.18, 0.8, 0.18])
    if (lod === 0) { R.join('treads', b.objects.filter(n => n.startsWith('tread-'))) }
    R.allPairs('where two parts\' boxes overlap they may only touch (real intersection)')
    return {r, yc, yTop, H, rise, run}
}
