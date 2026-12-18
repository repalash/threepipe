/**
 * A vertical welded storage tank after API 650 (11th ed., 2007) practice (farm-set.spec.md 1.7): 30 ft Ø x 32 ft, four
 * 96 in courses (Table A-3b), a self-supporting cone roof at 9.5° (5.10.5.1), a circumferential stairway wholly on the
 * shell (Table 5-18: ≤ 50°, ≥ 28 in wide, 2R + r = 610, handrail 30-34 in over the noses, posts ≤ 96 in, stringer
 * ends clear of the ground) to a roof-edge landing (Table 5-17: 42 in top rail, a midrail, 3 in toe board), a 24 in
 * shell manhole (5.7.5), a roof manhole, a vent, two nozzles; on a concrete ring wall.
 *
 * Frame: the tank's axis on y, the stair's landing at +x, y up from the grade.
 */
import {MM, IN} from '../lib.mjs'
import {FT, Near} from './farm.mjs'

export const D = 30 * FT, H = 32 * FT, COURSE = 96 * IN, ROOF_DEG = 9.5, RING = 0.3 // ring wall height (chosen)
const SHELL_T = 3 / 16 * IN, BOTTOM_T = 6 * MM, PROJ = 2 * IN // shell plate (the 5.6.1.1 minimum for D < 15 m: to check), bottom plate, its projection (chosen)
const ANGLE = [2.5 * IN, 0.25 * IN] // top angle L 2 1/2 x 2 1/2 x 1/4 (chosen)
const STAIR = {width: 28 * IN, gap: 80 * MM, stringer: [76 * MM, 254 * MM], tread: 32 * MM, nosing: 25 * MM}, RAIL_D = 42.4 * MM
export const DIAG = 19.5

export function buildTank(b) {
    const lod = b.lod, R = new Near(b), seg = [96, 40, 24][lod]
    const r = D / 2, yb = RING + BOTTOM_T, Yt = yb + H // the shell's bottom and top
    const rise = Math.tan(ROOF_DEG * Math.PI / 180)
    const ring = (name, slot, r0, r1, y0, y1, o = {}) => {
        b.lathe(name, slot, [[r0, y0], [r1, y0], [r1, y1], [r0, y1]], {segments: o.segments ?? seg, closed: true, ...(r0 <= 0 ? {} : {})})
        return R.add(name, [-r1, y0, -r1], [r1, y1, r1])
    }
    // ---- ring wall, bottom, shell courses, top angle, roof ----
    b.cyl('ringwall', 'concrete', [0, 0, 0], r + 0.3, RING, {segments: seg}); R.add('ringwall', [-r - 0.3, 0, -r - 0.3], [r + 0.3, RING, r + 0.3])
    b.cyl('bottom', 'steel-dark', [0, RING, 0], r + PROJ, BOTTOM_T, {segments: seg}); R.add('bottom', [-r - PROJ, RING, -r - PROJ], [r + PROJ, yb, r + PROJ])
    b.contact('bottom', 'ringwall')
    for (let i = 0; i < 4; i++) { ring(`course-${i}`, 'paint-white', r - SHELL_T, r, yb + i * COURSE, yb + (i + 1) * COURSE); b.contact(`course-${i}`, i ? `course-${i - 1}` : 'bottom') }
    b.lathe('top-angle', 'paint-white', [[r, Yt - ANGLE[0]], [r + ANGLE[1], Yt - ANGLE[0]], [r + ANGLE[1], Yt - ANGLE[1]], [r + ANGLE[0], Yt - ANGLE[1]], [r + ANGLE[0], Yt], [r, Yt]], {segments: seg, closed: true})
    R.add('top-angle', [-r - ANGLE[0], Yt - ANGLE[0], -r - ANGLE[0]], [r + ANGLE[0], Yt, r + ANGLE[0]])
    // the cone: its underside through the angle's outer top edge, 9.5° up to the apex; 25 mm past the angle
    const rE = r + ANGLE[0] + 25 * MM, yU = rr => Yt + (r + ANGLE[0] - rr) * rise, tR = 5 * MM / Math.cos(ROOF_DEG * Math.PI / 180)
    b.lathe('roof', 'paint-white', [[0, yU(0) + tR], [rE, yU(rE) + tR], [rE, yU(rE)], [0, yU(0)]], {segments: seg}) // an open profile from the axis to the axis
    R.add('roof', [-rE, yU(rE), -rE], [rE, yU(0) + tR, rE])
    // ---- the shell manhole (24 in) and two nozzles in the bottom course, facing -z and -x ----
    const neck = (name, dir, y, ri, ro, out) => { // a pipe through the shell along dir (+-x / +-z), a flange, a blind or cover
        const ax = dir[0] ? 'x' : 'z', s = dir[0] || dir[2], cut = `${name}-hole`
        const base = c => ax === 'x' ? [c, y, 0] : [0, y, c] // a point on the axis at coordinate c along it
        b.run({op: 'primitive', type: 'cylinder', name: cut, radius: ro, height: 0.4, axis: ax, segments: [32, 16, 12][lod], position: ax === 'x' ? [s * r, y, 0] : [0, y, s * r]})
        b.cut('course-0', [cut])
        const len = out + SHELL_T + 0.05, d0 = s > 0 ? r - SHELL_T - 0.05 : -(r - SHELL_T - 0.05) - len
        b.lathe(`${name}-neck`, 'paint-white', [[ri, 0], [ro, 0], [ro, len], [ri, len]], {axis: ax, center: base(d0), segments: [32, 16, 12][lod], closed: true})
        const fl = s > 0 ? r + out : -(r + out) - 0.03
        b.lathe(`${name}-flange`, 'paint-white', [[ri, 0], [ro + 0.06, 0], [ro + 0.06, 0.03], [ri, 0.03]], {axis: ax, center: base(fl), segments: [32, 16, 12][lod], closed: true})
        const cv = s > 0 ? r + out + 0.03 : -(r + out) - 0.06
        b.cyl(`${name}-cover`, 'paint-white', base(cv), ro + 0.06, 0.03, {axis: ax, segments: [32, 16, 12][lod]})
        const ext = ro + 0.07, a = ax === 'x' ? [Math.min(s * (r - 0.1), s * (r + out + 0.07)), y - ext, -ext] : [-ext, y - ext, Math.min(s * (r - 0.1), s * (r + out + 0.07))]
        const c = ax === 'x' ? [Math.max(s * (r - 0.1), s * (r + out + 0.07)), y + ext, ext] : [ext, y + ext, Math.max(s * (r - 0.1), s * (r + out + 0.07))]
        for (const p of ['neck', 'flange', 'cover']) R.add(`${name}-${p}`, a, c)
    }
    neck('manhole', [0, 0, -1], yb + 0.75, 12 * IN, 12 * IN + 10 * MM, 0.2) // 24 in, centred 750 mm up (chosen)
    if (lod < 2) { neck('nozzle-a', [-1, 0, 0], yb + 0.45, 3.2 * IN, 3.3125 * IN, 0.25); neck('nozzle-b', [1, 0, 0], yb + 0.45, 3.2 * IN, 3.3125 * IN, 0.25) } // 6 in nozzles (chosen)

    // ---- the circumferential stair, rising anticlockwise seen from above, ending at a landing on +x at the roof edge ----
    const N = Math.round((Yt - RING) / 0.19), Rs = (Yt - RING) / N, run = 0.61 - 2 * Rs // risers from the ring wall's top to the shell top; 2R + r = 610 mm
    const r1 = r + STAIR.gap, r2 = r1 + STAIR.width + 2 * STAIR.stringer[0], rm = (r1 + r2) / 2
    const da = run / rm // the turn per tread at the stair's centre line
    const aEnd = 0, a0 = aEnd - (N - 1) * da // tread i at a0 + i da, its top at (i + 1) Rs; the landing at N Rs = Yt
    const line = a => RING + Rs * (1 + (a - a0) / da) // the treads' top (the nosing line), from the ring wall's top
    const helix = (rad, dy, aa, n) => Array.from({length: n + 1}, (_, k) => { const a = aa[0] + (aa[1] - aa[0]) * k / n; return [rad * Math.cos(a), line(a) + dy, -rad * Math.sin(a)] })
    const nH = [48, 24, 12][lod]
    const rotBox = (nm, ra, rb, w, y0, y1, a) => { // the box of a part from radius ra to rb, w across, turned to angle a
        const c = [Math.cos(a), -Math.sin(a)], tz = [Math.sin(a), Math.cos(a)], pts = [ra, rb].flatMap(q => [-w / 2, w / 2].map(u => [q * c[0] + u * tz[0], q * c[1] + u * tz[1]]))
        return R.add(nm, [Math.min(...pts.map(p => p[0])), y0, Math.min(...pts.map(p => p[1]))], [Math.max(...pts.map(p => p[0])), y1, Math.max(...pts.map(p => p[1]))])
    }
    // a helical member as straight pieces, one per tread, each a parallelogram along its chord, turned to its angle, then
    // joined (the sweep's frame drifts on a helix: measured, the stringer twisted into the treads)
    const helixBar = (nm, ra, rb, dy, h, aa, slot) => {
        const parts = [], nseg = Math.max(1, Math.round((aa[1] - aa[0]) / da / [1, 2, 4][lod])) // a piece a tread; two, four at LOD 1, 2
        for (let k = 0; k < nseg; k++) {
            const am = aa[0] + (aa[1] - aa[0]) * (k + 0.5) / nseg, half = (aa[1] - aa[0]) / nseg / 2, L = 2 * ((ra + rb) / 2) * Math.sin(half) + 2 * MM, rise = Rs * 2 * half / da
            const y = line(am) + dy, pn = `${nm}-${k}`
            b.prismX(pn, slot, [[-L / 2, y + rise / 2 - h / 2], [L / 2, y - rise / 2 - h / 2], [L / 2, y - rise / 2 + h / 2], [-L / 2, y + rise / 2 + h / 2]], ra, rb) // a turn of +a goes towards -z at a = 0: the piece rises to -z
            b.run({op: 'transform', object: pn, angle: am - Math.PI / 2 * 0, axis: 'y', pivot: [0, 0, 0]}); b.run({op: 'applyTransform', object: pn})
            rotBox(pn, ra, rb, L, y - rise / 2 - h / 2, y + rise / 2 + h / 2, am)
            parts.push(pn)
        }
        return R.join(nm, parts)
    }
    const strA = [a0 + da / 2, aEnd - da / 2] // the stringers: from the first tread's front (clear of the ring wall) to the landing's edge
    helixBar('stringer-in', r1, r1 + STAIR.stringer[0], 0.04 - STAIR.stringer[1] / 2, STAIR.stringer[1], strA, 'steel-galv')
    helixBar('stringer-out', r2 - STAIR.stringer[0], r2, 0.04 - STAIR.stringer[1] / 2, STAIR.stringer[1], strA, 'steel-galv')
    const gp = [3, 7, 20][lod] * MM, tr = [r1 + STAIR.stringer[0] + gp, r2 - STAIR.stringer[0] - gp], td = run + STAIR.nosing // clear of the stringers' straight pieces (longer pieces bow more)
    if (lod < 2) for (let i = 0; i < N - 1; i++) {
        const nm = `tread-${i}`, a = a0 + i * da, y = RING + (i + 1) * Rs
        b.run({op: 'primitive', type: 'cube', name: nm, width: tr[1] - tr[0], height: STAIR.tread, depth: td, position: [(tr[0] + tr[1]) / 2, y - STAIR.tread / 2, 0]})
        b.run({op: 'transform', object: nm, angle: a, axis: 'y', pivot: [0, 0, 0]}); b.run({op: 'applyTransform', object: nm})
        b.add(nm, 'steel-galv')
        rotBox(nm, tr[0], tr[1], td, y - STAIR.tread, y, a)
    } else helixBar('treads', tr[0], tr[1], -STAIR.tread / 2, STAIR.tread, strA, 'steel-galv') // LOD 2: the treads as one helical band
    // brackets from the shell under the stringers, about every 1.5 m along the stair
    const nb = Math.max(3, Math.round((aEnd - a0) * rm / 1.5))
    if (lod < 2) for (let k = 0; k <= nb; k++) {
        const a = a0 + 1.5 * da + (aEnd - a0 - 1.5 * da) * k / nb, yTop = line(a) + 0.04 - STAIR.stringer[1] - 0.035, nm = `bracket-${k}` // under the stringers' low edge
        b.run({op: 'primitive', type: 'cube', name: nm, width: r2 - r, height: 0.08, depth: 0.06, position: [(r + r2) / 2, yTop - 0.04, 0]})
        b.run({op: 'transform', object: nm, angle: a, axis: 'y', pivot: [0, 0, 0]}); b.run({op: 'applyTransform', object: nm})
        b.add(nm, 'steel-galv')
        rotBox(nm, r, r2, 0.06, yTop - 0.08, yTop, a)
    }
    // handrail on the outer side: posts on the outer stringer's face (≤ 96 in apart), a top rail 0.81 m over the noses, a midrail
    const gq = [3, 9, 20][lod] * MM, rp = r2 + gq + 0.02, railY = 0.81, npost = Math.ceil((aEnd - a0) * rm / (2.0)) // posts 2.0 m apart along the run (< 2.4 m on the slope)
    if (lod < 2) for (let k = 0; k <= npost; k++) {
        const a = a0 + da / 2 + (aEnd - da - a0 - da / 2) * k / npost, nm = `post-${k}`, y0 = line(a) + 0.04 - STAIR.stringer[1] // along the stringer, short of the landing
        b.run({op: 'primitive', type: 'cube', name: nm, width: 0.04, height: railY + STAIR.stringer[1] - 0.04 - RAIL_D / 2 - 0.025, depth: 0.04, position: [r2 + gq + 0.02, y0 + (railY + STAIR.stringer[1] - 0.04 - RAIL_D / 2 - 0.025) / 2, 0]}) // its top 20 mm under the rail (the rail rises 33 mm over the post's 40 mm)
        b.run({op: 'transform', object: nm, angle: a, axis: 'y', pivot: [0, 0, 0]}); b.run({op: 'applyTransform', object: nm})
        b.add(nm, 'steel-galv'); rotBox(nm, r2 + gq, r2 + gq + 0.04, 0.04, y0, y0 + railY + STAIR.stringer[1] - 0.04 - RAIL_D / 2 - 0.025, a)
    }
    const railOpt = {d: RAIL_D, bendRadius: 0.05, bendSteps: 1, segments: [12, 6, 6][lod]} // a helix of 48 short runs: a bend of one step each
    if (lod < 2) { // rails and posts, 42 mm: under a pixel (150 mm) at the LOD 2 distance
    b.part('rail-top', 'steel-galv', 'structure/rail', {points: helix(rp, railY, [a0 + da / 2, aEnd - da / 2], 48), ...railOpt}); R.add('rail-top', [-rp - 0.05, line(a0) + railY - 0.05, -rp - 0.05], [rp + 0.05, Yt + railY + 0.05, rp + 0.05])
    b.part('rail-mid', 'steel-galv', 'structure/rail', {points: helix(rp + 0.02 + RAIL_D / 2 + 3 * MM, railY / 2, [a0 + da / 2, aEnd - da / 2], 48), ...railOpt}); R.add('rail-mid', [-rp - 0.1, line(a0) - 0.1, -rp - 0.1], [rp + 0.1, Yt + railY, rp + 0.1])
    }
    // the landing: a grating platform at the shell top on +x, from the top angle out past the stair, 1.2 m along
    const L0 = rE + 10 * MM, Lz = [-1.2, 0.02], LT = 70 * MM // a 70 mm frame and grating, clear of the roof's eave
    R.box('landing', 'steel-galv', [L0, Yt - LT, Lz[0]], [r2 + 0.1, Yt, Lz[1]])
    R.box('landing-toe', 'steel-galv', [r2 + 0.1 - 6 * MM, Yt, Lz[0]], [r2 + 0.1, Yt + 3 * IN, Lz[1]])
    const lp = [[r2 + 0.06, Lz[0]], [r2 + 0.06, Lz[1] - 0.04]]
    lp.forEach(([x, z], k) => R.box(`landing-post-${k}`, 'steel-galv', [x - 0.02, Yt, z], [x + 0.02, Yt + 42 * IN - RAIL_D / 2, z + 0.04]))
    b.part('landing-rail', 'steel-galv', 'structure/rail', {points: [[r2 + 0.06, Yt + 42 * IN, Lz[0] + 0.02], [r2 + 0.06, Yt + 42 * IN, Lz[1] - 0.02]], d: RAIL_D}); R.add('landing-rail', [r2, Yt + 1.0, Lz[0]], [r2 + 0.1, Yt + 1.1, Lz[1]])
    b.part('landing-mid', 'steel-galv', 'structure/rail', {points: [[r2 + 0.06 + 0.02 + RAIL_D / 2, Yt + 21 * IN, Lz[0] + 0.02], [r2 + 0.06 + 0.02 + RAIL_D / 2, Yt + 21 * IN, Lz[1] - 0.02]], d: RAIL_D}); R.add('landing-mid', [r2, Yt + 0.4, Lz[0]], [r2 + 0.2, Yt + 0.6, Lz[1]])
    for (let k = 0; k < 2; k++) { const z = [-0.9, -0.3][k]; R.box(`landing-bracket-${k}`, 'steel-galv', [r, Yt - LT - 0.12, z], [r2 + 0.1, Yt - LT, z + 0.06]) } // under the top angle (its foot at Yt - 64 mm)
    // ---- on the roof: the manhole (24 in) by the landing, a vent at the apex, a gauge hatch ----
    const mx = r - 0.75, my = yU(mx - 0.33) + tR // its neck stands on the roof's high side; the hole through the plate
    b.run({op: 'primitive', type: 'cylinder', name: 'roof-hole', radius: 0.305, height: 0.6, segments: [32, 16, 12][lod], position: [mx, yU(mx), 0]})
    b.cut('roof', ['roof-hole'])
    b.cyl('roof-manhole', 'paint-white', [mx, yU(mx + 0.305) - 0.01, 0], 0.305, my + 0.15 - (yU(mx + 0.305) - 0.01), {segments: [32, 16, 12][lod]})
    R.add('roof-manhole', [mx - 0.31, yU(mx + 0.305) - 0.01, -0.31], [mx + 0.31, my + 0.15, 0.31])
    b.cyl('roof-cover', 'paint-white', [mx, my + 0.15, 0], 0.36, 0.02, {segments: [32, 16, 12][lod]})
    R.add('roof-cover', [mx - 0.36, my + 0.15, -0.36], [mx + 0.36, my + 0.17, 0.36])
    b.moves('roof-cover', [mx + 0.36, my + 0.17, 0], 'z', [-60, -110]) // hinged on its +x edge, it lifts towards the landing
    b.run({op: 'primitive', type: 'cylinder', name: 'vent-hole', radius: 0.1, height: 0.6, segments: [24, 12, 8][lod], position: [0, yU(0), 0]}); b.cut('roof', ['vent-hole'])
    b.cyl('vent', 'paint-white', [0, yU(0.1) - 0.01, 0], 0.1, yU(0) + tR + 0.43 - (yU(0.1) - 0.01), {segments: [24, 12, 8][lod]}); R.add('vent', [-0.1, yU(0.1) - 0.01, -0.1], [0.1, yU(0) + tR + 0.43, 0.1])
    b.cyl('vent-cap', 'paint-white', [0, yU(0) + tR + 0.43, 0], 0.16, 0.05, {segments: [24, 12, 8][lod]}); R.add('vent-cap', [-0.16, yU(0) + tR + 0.43, -0.16], [0.16, yU(0) + tR + 0.48, 0.16])
    if (lod < 2) { const gx = r - 0.5, gz = -0.9; b.run({op: 'primitive', type: 'cylinder', name: 'gauge-hole', radius: 0.1, height: 0.6, segments: [16, 8][lod], position: [gx, yU(gx), gz]}); b.cut('roof', ['gauge-hole']); b.cyl('gauge-hatch', 'steel-dark', [gx, yU(gx + 0.1) - 0.01, gz], 0.1, 0.2, {segments: [16, 8][lod]}); R.add('gauge-hatch', [gx - 0.1, yU(gx + 0.1) - 0.01, gz - 0.1], [gx + 0.1, yU(gx + 0.1) + 0.19, gz + 0.1]) }
    R.allPairs('where two parts\' boxes overlap they may only touch (real intersection)')
    return {r, yb, Yt, N, Rs, run, rise, rm, r1, r2, mx, my, yU, line, a0}
}
