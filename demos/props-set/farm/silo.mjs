/**
 * A concrete stave tower silo (farm-set.spec.md 1.5): 20 ft inside Ø, 72 courses of 10 in staves (60 ft), staves
 * 3 5/8 in thick (UFGS 15501N) laid in running bond, 25 flat staves a course; outside hoops (round rods ≥ 9/16 in, here
 * 5/8 in) with lugs, one a course in the upper two thirds and two a course below (the UMN 1937 schedule's pattern);
 * a column of doors every 30 in (Purdue AE-93: a heavy hoop at each door sill) behind a steel chute; a galvanized dome;
 * on a concrete footing. The door, chute and dome sizes are chosen.
 *
 * Frame: the silo's axis on y, the chute facing +z, y up from the grade.
 */
import {MM, IN} from '../lib.mjs'
import {FT, Near} from './farm.mjs'

export const DI = 20 * FT, COURSES = 72, COURSE = 10 * IN, STAVE_T = 3.625 * IN, STAVES = 25, FOOT = 8 * IN
export const DIAG = 22.0
const ROD = 5 / 8 * IN, DOOR = {w: 20 * IN, h: 24 * IN, pitch: 30 * IN}, CHUTE = {w: 30 * IN, d: 0.45, t: 2 * MM}

export function buildSilo(b) {
    const lod = b.lod, R = new Near(b)
    const ri = DI / 2, ap = ri + STAVE_T // the staves' inside radius, the outer faces' distance from the axis (the apothem)
    const cosH = Math.cos(Math.PI / STAVES), rv = ap / cosH, riv = ri / cosH // the polygon's vertices (outside, inside)
    const yTop = FOOT + COURSES * COURSE, half = Math.PI / STAVES
    // ---- footing ----
    const rf = rv + 0.7 // (chosen) the footing carries the chute too
    b.cyl('footing', 'concrete', [0, 0, 0], rf, FOOT, {segments: [64, 32, 16][lod]}); R.add('footing', [-rf, 0, -rf], [rf, FOOT, rf])
    // ---- the stave courses: 25-gons, every other one turned half a stave (running bond); LOD 1, 2 in blocks ----
    const block = [1, 12, COURSES][lod] // courses a block: at LOD 1 the half-stave step is 0.4 px (24 mm at 66 m)
    const turn = k => (k % 2) * half // a face's centre direction (from +z): a face on +z for even courses (the door column), a joint for odd
    const rot = k => turn(k) + half / 2 // the lathe's 25-gon has a face centred at -3.6° (measured): turn it there
    for (let k = 0; k < COURSES; k += block) {
        const nm = `course-${k}`, y0 = FOOT + k * COURSE, y1 = y0 + block * COURSE
        b.lathe(nm, 'concrete', [[riv, y0], [rv, y0], [rv, y1], [riv, y1]], {segments: STAVES, closed: true, smooth: 1})
        // a lathe's first vertex lies on +x; turn so the course's faces sit as the bond wants
        b.run({op: 'transform', object: nm, angle: rot(k), axis: 'y', pivot: [0, 0, 0]}); b.run({op: 'applyTransform', object: nm})
        R.add(nm, [-rv, y0, -rv], [rv, y1, rv])
        b.contact(nm, k ? `course-${k - block}` : 'footing')
    }
    // ---- the door column (LOD 0): openings every 30 in, steel frames, wood door panels inside ----
    const nD = Math.floor((COURSES * COURSE - 0.3) / DOOR.pitch)
    const doorY = i => FOOT + 0.076 + i * DOOR.pitch
    if (lod === 0) {
        const F = 40 * MM
        for (let i = 0; i < nD; i++) {
            const y0 = doorY(i), y1 = y0 + DOOR.h
            const cut = `door-cut-${i}`
            b.run({op: 'primitive', type: 'cube', name: cut, width: DOOR.w + 2 * F, height: DOOR.h + 2 * F, depth: 0.4, position: [0, (y0 + y1) / 2, ap]})
            // the courses it crosses
            const ks = []; for (let k = 0; k < COURSES; k++) { const ya = FOOT + k * COURSE; if (ya < y1 + F && ya + COURSE > y0 - F) ks.push(k) }
            for (const k of ks) { const c2 = `${cut}-${k}`; b.run({op: 'duplicate', object: cut, name: c2}); b.cut(`course-${k}`, [c2]) }
            b.run({op: 'delete', object: cut})
            const z0 = ri - 0.01, z1 = ap - 0.02 // the frame through the wall, its face 20 mm in: the hoops pass across it (UFGS: rods through door openings are tied to the frames)
            for (const [k, mn, mx] of [['l', [-DOOR.w / 2 - F, y0 - F, z0], [-DOOR.w / 2, y1 + F, z1]], ['r', [DOOR.w / 2, y0 - F, z0], [DOOR.w / 2 + F, y1 + F, z1]],
                ['b', [-DOOR.w / 2, y0 - F, z0], [DOOR.w / 2, y0, z1]], ['t', [-DOOR.w / 2, y1, z0], [DOOR.w / 2, y1 + F, z1]]]) R.box(`dframe-${i}-${k}`, 'steel-dark', mn, mx)
            R.box(`dpanel-${i}`, 'wood-raw', [-DOOR.w / 2, y0, ri + 0.01], [DOOR.w / 2, y1, ri + 0.06]) // the door boards, set in from the inside
        }
    }
    // ---- hoops (LOD 0): 25-gon rods on the faces, one a course above a third of the height, two below; 3 lugs each ----
    const hoops = []
    if (lod === 0) for (let k = 0; k < COURSES; k++) {
        const ya = FOOT + k * COURSE, ys = k < COURSES / 3 ? [ya + COURSE * 0.3, ya + COURSE * 0.7] : [ya + COURSE / 2]
        for (const [j, y] of ys.entries()) {
            const nm = `hoop-${k}-${j}`
            b.lathe(nm, 'steel-galv', [[rv, y - ROD / 2], [rv + ROD / cosH, y - ROD / 2], [rv + ROD / cosH, y + ROD / 2], [rv, y + ROD / 2]], {segments: STAVES, closed: true, smooth: 1})
            b.run({op: 'transform', object: nm, angle: rot(k), axis: 'y', pivot: [0, 0, 0]}); b.run({op: 'applyTransform', object: nm})
            R.add(nm, [-rv - 0.02, y - ROD / 2, -rv - 0.02], [rv + 0.02, y + ROD / 2, rv + 0.02])
            hoops.push(nm)
            // lugs on three faces (the lug lines), clear of the chute
            for (const [m, f] of [[0, 4], [1, 12], [2, 20]].entries()) {
                const a = turn(k) + f[1] * 2 * half, ln = `${nm}-lug${f[0]}`, c = [Math.sin(a), Math.cos(a)] // the face's centre direction, from +z
                const x = c[0] * (ap + ROD), z = c[1] * (ap + ROD)
                b.run({op: 'primitive', type: 'cube', name: ln, width: 0.06, height: 0.03, depth: 0.025, position: [0, y, ap + ROD + 0.0125]})
                b.run({op: 'transform', object: ln, angle: a, axis: 'y', pivot: [0, 0, 0]}); b.run({op: 'applyTransform', object: ln})
                b.add(ln, 'steel-dark'); R.add(ln, [x - 0.05, y - 0.015, z - 0.05], [x + 0.05, y + 0.015, z + 0.05])
            }
        }
    }
    // ---- the chute: three sheet sides round the door column (front and sides), from the footing to the top course ----
    const xs = CHUTE.w / 2
    // where the faces lie at x = ±xs: on an even course's face (z = ap) or near an odd course's joint
    const faceZ = (k, x) => { const a = turn(k), n = Math.round((Math.atan2(x, ap) - a) / (2 * half)), fa = a + n * 2 * half; return (ap - x * Math.sin(fa)) / Math.cos(fa) }
    const zIn = Math.max(...[0, 1].flatMap(k => [-xs, xs].map(x => faceZ(k, x)))) + ROD / cosH + 5 * MM // the chute's back edge outside the hoops (on brackets)
    const zOut = zIn + CHUTE.d, yC0 = FOOT, yC1 = yTop
    R.box('chute-l', 'steel-galv', [-xs - CHUTE.t, yC0, zIn], [-xs, yC1, zOut]); R.box('chute-r', 'steel-galv', [xs, yC0, zIn], [xs + CHUTE.t, yC1, zOut])
    R.box('chute-f', 'steel-galv', [-xs - CHUTE.t, yC0, zOut], [xs + CHUTE.t, yC1, zOut + CHUTE.t])
    R.box('chute-cap', 'steel-galv', [-xs - CHUTE.t - 0.02, yC1, Math.max(zIn, rv + 7 * MM)], [xs + CHUTE.t + 0.02, yC1 + 0.05, zOut + CHUTE.t + 0.03]) // clear of the dome's rim
    b.contact('chute-l', 'footing'); b.contact('chute-r', 'footing'); b.contact('chute-f', 'footing')
    // brackets from the chute's sides to the staves every 2 m (LOD 0, 1)
    if (lod < 2) for (let yy = yC0 + 1.0, i = 0; yy < yC1 - 0.2; yy += 2.0, i++) for (const [s, sx] of [['l', -1], ['r', 1]]) {
        const kk = Math.floor((yy - FOOT) / COURSE), y = FOOT + kk * COURSE + (kk < COURSES / 3 ? 0.105 : 0.03) // between the hoops
        const k0 = Math.floor((y - FOOT) / COURSE), ks = [k0, Math.floor((y + 0.04 - FOOT) / COURSE)].map(k => Math.floor(k / block) * block) // the courses (blocks) it reaches
        const zf = Math.max(...ks.flatMap(k => [xs + CHUTE.t, xs + CHUTE.t + 0.06].map(x => faceZ(k, sx * x)))) // the faces' highest point under it
        R.box(`chute-bracket-${s}${i}`, 'steel-galv', [sx > 0 ? xs + CHUTE.t : -xs - CHUTE.t - 0.06, y, zf + 0.001], [sx > 0 ? xs + CHUTE.t + 0.06 : -xs - CHUTE.t, y + 0.03, zIn + 0.1])
    }
    // ---- the dome: a galvanized spherical cap, a quarter of the diameter high, on the top course; a hatch at the top ----
    const rb = rv + 5 * MM, hd = DI / 4, Rs = (rb * rb + hd * hd) / (2 * hd), yc = yTop + hd - Rs, n = [24, 12, 6][lod]
    const outer = Array.from({length: n + 1}, (_, i) => { const t = Math.asin(rb / Rs) * (1 - i / n); return [Rs * Math.sin(t), yc + Rs * Math.cos(t)] })
    const inner = outer.slice().reverse().map(([x, y]) => { const d = Math.hypot(x, y - yc); return [x * (d - 3 * MM) / d, yc + (y - yc) * (d - 3 * MM) / d] })
    // open, from the axis to the axis: the outer surface from its apex down to the rim, then the inner one back up
    const inn = inner.slice(1).reverse(); inn[0] = [inn[0][0], yTop] // the inner rim on the top course too (offsetting it dipped 2 mm into it)
    const prof = [[0, outer.at(-1)[1]], ...outer.slice(0, -1).reverse(), ...inn, [0, inner[0][1]]]
    b.lathe('dome', 'steel-galv', prof.map(([x, y]) => [Math.max(0, x), y]), {segments: [48, 24, 16][lod]})
    R.add('dome', [-rb, yTop, -rb], [rb, yTop + hd, rb])
    if (lod < 2) {
        R.box('hatch', 'steel-galv', [-0.3, yTop + hd, -0.3], [0.3, yTop + hd + 0.02, 0.3])
        b.moves('hatch', [0, yTop + hd + 0.02, 0.3], 'x', [60, 100]) // hinged on its +z edge, it lifts
    }
    // one object per row (hoops, lugs, door frames, panels), then real intersections for every overlapping pair
    if (lod > 0) { b.dropSlot('steel-dark', 'the door frames and hoop lugs: the doors are behind the chute (seen only inside the closed silo); lugs 30 mm, under a pixel at 66 m'); b.dropSlot('wood-raw', 'the door boards, behind the chute') }
    if (lod === 0) { R.join('hoops', hoops); R.join('lugs', b.objects.filter(n => /-lug\d$/.test(n))); R.join('door-frames', b.objects.filter(n => n.startsWith('dframe-'))); R.join('door-panels', b.objects.filter(n => n.startsWith('dpanel-'))) }
    R.allPairs('where two parts\' boxes overlap they may only touch (real intersection)')
    return {ri, ap, rv, yTop, hd, nD, zIn}
}
