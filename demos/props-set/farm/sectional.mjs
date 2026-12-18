/**
 * A sectional overhead door (farm-set.spec.md 1.10): steel sections hinged on their inside face, rollers at the hinges
 * running in two tracks (straight up, a 12 in radius, then back under the ceiling), a torsion spring tube over the
 * opening, the tracks' rear ends hung from the ceiling.
 *
 * Frame: centred on the opening, on the floor; z = 0 is the inside face of the host wall, the door hangs in -z behind
 * the opening and runs back into the building along -z. `open` (0..1) moves every section along the real track: each
 * section is rigid and its two rollers lie on the track's centre line (the hinge line), so a section on the curve is a
 * chord of it, and the sections fold about their inside-face hinges.
 *
 * Sizes: Clopay and Amarr (opening = door size; 12 in radius, 12 in headroom, 3 3/4 in side room, backroom door height
 * + 18 in). Section count and thickness are chosen (spec 1.10).
 */
import {MM, IN} from '../lib.mjs'
import {FT} from './farm.mjs'

export const T_LEAF = 2 * IN // (chosen) an insulated steel section
export const GAP = 6 * MM // (chosen) the leaf's outside face behind the wall's inside face
export const R = 12 * IN // track radius (Clopay)
const TOP_ROLLER = 50 * MM, BOTTOM_ROLLER = 60 * MM // (chosen) roller brackets below the top and above the bottom
const ROLLER = [22 * MM, 16 * MM], STEM = 6 * MM // roller radius and width, stem radius (chosen: a 2 in track)
const TRACK = {x0: 8 * MM, web: [28 * MM, 32 * MM], flange: [24 * MM, 27 * MM]} // offsets from the leaf's edge (chosen)
const FLAG = [32 * MM, 75 * MM] // the jamb angle from the track web to the side room's edge: 75 mm < 95 (3 3/4 in)
const SEAL = 12 * MM, JOINT = 1 * MM // bottom seal height; half the reveal between sections

export function sectionsFor(height) { return height <= 7.5 * FT ? 4 : 5 }

/** the track centre line (the hinge path) in (y, z) at arc length p; y1 is where the straight run ends */
export function trackPoint(p, y1, zi) {
    if (p <= y1) return [p, zi]
    const a = (p - y1) / R
    if (a <= Math.PI / 2) return [y1 + R * Math.sin(a), zi - R + R * Math.cos(a)]
    return [y1 + R, zi - R - (p - y1 - Math.PI / 2 * R)]
}

/** the arc length further along the path where the chord from `p` is `c` long (bisection) */
function chordAhead(p, c, y1, zi) {
    const [y0, z0] = trackPoint(p, y1, zi)
    let lo = p, hi = p + c * 2
    for (let i = 0; i < 60; i++) {
        const m = (lo + hi) / 2, [y, z] = trackPoint(m, y1, zi)
        if (Math.hypot(y - y0, z - z0) < c) lo = m; else hi = m
    }
    return (lo + hi) / 2
}

export function buildSectional(b, {width, height, open = 0, ceiling, color} = {}) {
    const lod = b.lod
    const W = width, H = height, n = sectionsFor(H), hs = H / n
    const t = T_LEAF, zo = -GAP, zi = zo - t // the leaf's outside and inside (hinge) faces when shut
    const y1 = H - TOP_ROLLER // the straight track ends at the top roller; the 12 in radius starts there
    const Lh = H + 0.03 // the horizontal run: the open door (its top end H - 10 mm past the curve) and 40 mm to the end
    const sMax = y1 + Math.PI / 2 * R + 0.05 - BOTTOM_ROLLER // open: the bottom roller 50 mm past the end of the curve
    const ceil = ceiling ?? H + 0.6
    const xe = W / 2 // the leaf's edges
    const seg = [24, 12, 8][lod]

    // ---- the sections, built shut, then placed on the track ----
    // section j: its lower roller (or hinge) at L, its upper at U, its body from A to B (all heights when shut)
    const secs = []
    for (let j = 0; j < n; j++) {
        const L = j === 0 ? BOTTOM_ROLLER : j * hs, U = j === n - 1 ? H - TOP_ROLLER : (j + 1) * hs
        const A = j === 0 ? SEAL : j * hs + JOINT, B = j === n - 1 ? H : (j + 1) * hs - JOINT
        secs.push({j, L, U, A, B, name: `section-${j}`, kids: []})
    }
    // where each roller is for this `open`: the bottom one moved s along the path, each next one a chord further
    const s = Math.max(0, Math.min(1, open)) * sMax
    let p = BOTTOM_ROLLER + s
    for (const sec of secs) {
        sec.pL = p
        sec.PL = trackPoint(p, y1, zi)
        p = chordAhead(p, sec.U - sec.L, y1, zi)
        sec.PU = trackPoint(p, y1, zi)
        sec.angle = Math.atan2(sec.PU[1] - sec.PL[1], sec.PU[0] - sec.PL[0]) // from +y towards +z (negative: back)
    }
    for (const sec of secs) {
        const {j, A, B, name} = sec
        b.box(name, 'paint-white', [-xe, A, zi], [xe, B, zo])
        if (lod === 0) { // long recessed panels pressed into the outside face, 5 mm deep (chosen: a generic long panel)
            const k = Math.max(2, Math.round(W / (4.5 * FT))), m = 75 * MM, gap = 60 * MM
            const pw = (W - 2 * m - (k - 1) * gap) / k, y0 = A + (B - A) * 0.22, yb = B - (B - A) * 0.22
            const cuts = []
            for (let i = 0; i < k; i++) {
                const x0 = -xe + m + i * (pw + gap), c = `${name}-recess-${i}`
                b.run({op: 'primitive', type: 'cube', name: c, width: pw, height: yb - y0, depth: 10 * MM, position: [x0 + pw / 2, (y0 + yb) / 2, zo]})
                cuts.push(c)
            }
            b.cut(name, cuts)
        }
        b.separate.add(name)
        // rollers at the lower roller point, both edges (the top section also carries the top rollers)
        const rollerAt = (tag, y) => {
            for (const [side, sx] of [['l', -1], ['r', 1]]) {
                const st = `${name}-stem-${tag}${side}`, ro = `${name}-roller-${tag}${side}`
                const x0 = sx > 0 ? xe : -xe - TRACK.x0 - 2 * MM
                if (lod < 2) {
                    b.cyl(st, 'steel-dark', [x0, y, zi], STEM, TRACK.x0 + 2 * MM, {axis: 'x', segments: [10, 6][lod]})
                    const rx = sx > 0 ? xe + TRACK.x0 + 2 * MM : -xe - TRACK.x0 - 2 * MM - ROLLER[1]
                    b.cyl(ro, 'steel-dark', [rx, y, zi], ROLLER[0], ROLLER[1], {axis: 'x', segments: [16, 8][lod]})
                    sec.kids.push(st, ro)
                    b.touches(st, name, 'the stem is fixed to the section\'s edge'); b.touches(ro, st, 'the roller turns on its stem')
                }
            }
        }
        rollerAt('lo', sec.L)
        if (j === n - 1) rollerAt('hi', sec.U)
        // hinge leaves on the inside face, each leaf on its own section, 8 mm clear of the joint (LOD 0)
        if (lod === 0) {
            const xs = [-xe + 0.05, xe - 0.10, ...(W > 3 ? [-0.025] : [])]
            for (const [tag, y0, y1h] of [...(j > 0 ? [['lo', A + 8 * MM, A + 60 * MM]] : []), ...(j < n - 1 ? [['hi', B - 60 * MM, B - 8 * MM]] : [])]) {
                xs.forEach((x, i) => {
                    const h = `${name}-hinge-${tag}${i}`
                    b.box(h, 'steel-galv', [x, y0, zi - 2 * MM], [x + 0.05, y1h, zi])
                    b.touches(h, name, 'screwed to the inside face'); sec.kids.push(h)
                })
            }
        }
        if (j === 0) {
            b.box(`${name}-seal`, 'rubber', [-xe, 0, zi + 5 * MM], [xe, SEAL, zo - 5 * MM])
            b.touches(`${name}-seal`, name, 'the seal in its retainer under the section'); sec.kids.push(`${name}-seal`)
            if (lod < 2) { // a lift handle on the outside face (it sets the bounds' front: kept at LOD 1)
                b.box(`${name}-handle`, 'steel-dark', [-0.08, 0.30, zo], [0.08, 0.33, zo + 25 * MM])
                b.touches(`${name}-handle`, name, 'bolted to the outside face'); sec.kids.push(`${name}-handle`)
            }
        }
        for (const k of sec.kids) b.attach(k, name)
        // place the section: turn it about its lower roller as it stood shut, then move that point onto the track
        const objs = [name, ...sec.kids]
        if (Math.abs(sec.angle) > 1e-9) b.run({op: 'transform', object: objs, angle: sec.angle, axis: 'x', pivot: [0, sec.L, zi]})
        const dv = [0, sec.PL[0] - sec.L, sec.PL[1] - zi]
        if (Math.hypot(...dv) > 1e-9) b.run({op: 'transform', object: objs, move: dv})
    }

    // ---- tracks: a C (web and two flanges) swept along the hinge path, one each side ----
    const path = [[0, 0, zi], [0, y1, zi]]
    const arcN = [12, 6, 4][lod]
    for (let i = 1; i <= arcN; i++) { const a = Math.PI / 2 * i / arcN; path.push([0, y1 + R * Math.sin(a), zi - R + R * Math.cos(a)]) }
    path.push([0, y1 + R, zi - R - Lh])
    for (const [side, sx] of [['l', -1], ['r', 1]]) {
        const parts = lod < 2 ? [['web', TRACK.web[0], TRACK.web[1], -TRACK.flange[1], TRACK.flange[1]],
            ['fa', TRACK.x0, TRACK.web[0], TRACK.flange[0], TRACK.flange[1]], ['fb', TRACK.x0, TRACK.web[0], -TRACK.flange[1], -TRACK.flange[0]]]
            : [['web', TRACK.x0, TRACK.web[1], -TRACK.flange[1], TRACK.flange[1]]] // LOD 2: one bar (the rollers are gone)
        for (const [tag, u0, u1, v0, v1] of parts) {
            const nm = `track-${side}-${tag}`
            const xs = [xe + u0, xe + u1].map(x => sx * x).sort((a, c) => a - c)
            // the sweep maps profile x to world x and profile y to the path's normal (measured: -z at the start)
            b.run({op: 'sweep', name: nm, path: path.map(q => [0, q[1], q[2]]), profile: [[xs[0], v0], [xs[1], v0], [xs[1], v1], [xs[0], v1]], capEnds: true})
            b.add(nm, 'steel-galv')
        }
        if (lod < 2) { b.touches(`track-${side}-fa`, `track-${side}-web`, 'one formed track'); b.touches(`track-${side}-fb`, `track-${side}-web`, 'one formed track'); b.touches(`track-${side}-fa`, `track-${side}-fb`, 'the two flanges of the C (boxes overlap on the curve)') }
        // the jamb angle: from the track's web to the wall's inside face, up the straight run
        const fx = [xe + FLAG[0], xe + FLAG[1]].map(x => sx * x).sort((a, c) => a - c)
        b.box(`flag-${side}`, 'steel-galv', [fx[0], 0, zi - TRACK.flange[1]], [fx[1], y1, 0])
        b.touches(`flag-${side}`, `track-${side}-web`, 'bolted to the track')
        // the rear hanger: the track's end up to the ceiling
        const zr = zi - R - Lh
        b.box(`hanger-${side}`, 'steel-galv', [fx[0], y1 + R + TRACK.flange[1], zr], [fx[1], ceil, zr + 40 * MM])
        b.touches(`hanger-${side}`, `track-${side}-web`, 'bolted on the track\'s end')
    }
    // ---- the torsion spring: a tube over the opening on a centre bracket and two end bearing plates ----
    const ty = H + 0.23, tz = -0.04, tr = 0.5 * IN // (chosen) in the 12 in headroom, above the top section's path
    b.cyl('spring-tube', 'steel-dark', [-xe - FLAG[0], ty, tz], tr, W + 2 * FLAG[0], {axis: 'x', segments: seg})
    for (const [side, sx] of [['l', -1], ['r', 1]]) {
        const fx = [xe + FLAG[0], xe + FLAG[1]].map(x => sx * x).sort((a, c) => a - c)
        b.box(`bearing-${side}`, 'steel-galv', [fx[0], ty - 0.06, tz - 0.03], [fx[1], ty + 0.06, 0])
        b.touches('spring-tube', `bearing-${side}`, 'the tube runs in the bearing')
        if (lod < 2) {
            const dx = sx > 0 ? xe + FLAG[0] - 0.06 : -xe - FLAG[0]
            b.lathe(`drum-${side}`, 'steel-dark', [[tr, 0], [0.04, 0], [0.04, 0.06], [tr, 0.06]], {axis: 'x', center: [dx, ty, tz], segments: seg, closed: true}) // a cable drum on the tube
            b.touches(`drum-${side}`, 'spring-tube', 'clamped on the tube')
        }
    }
    b.box('centre-bracket', 'steel-galv', [-0.06, ty - 0.06, tz - 0.03], [0.06, ty + 0.06, 0])
    b.run({op: 'primitive', type: 'cylinder', name: 'centre-bracket-bore', radius: tr, height: 0.2, axis: 'x', segments: seg, position: [0, ty, tz]})
    b.cut('centre-bracket', ['centre-bracket-bore'])
    b.touches('spring-tube', 'centre-bracket', 'the centre bearing')
    if (lod === 0) {
        b.lathe('spring', 'steel-dark', [[tr, 0], [0.03, 0], [0.03, 0.6], [tr, 0.6]], {axis: 'x', center: [-0.66, ty, tz], segments: seg, closed: true}) // the coil round the tube
        b.touches('spring', 'spring-tube', 'the spring is wound on the tube'); b.touches('spring', 'centre-bracket', 'anchored to the centre bracket')
    }
    // the moving sections against the hardware they pass: real intersections, in every pose
    for (const hw of ['track-*', 'flag-*', 'hanger-*', 'bearing-*', 'drum-*', 'spring*', 'centre-bracket']) b.touches('section-*', hw, 'the door passes it (clear)')
    for (const hw of ['drum-*', 'spring*']) b.touches(hw, 'track-*', 'clear of the curve')
    for (let j = 0; j + 1 < n; j++) b.touches(`section-${j}`, `section-${j + 1}`, 'neighbours fold about their hinge (boxes overlap on the curve)')
    if (color) b.colors = {...(b.colors ?? {}), 'paint-white': color}
    return {n, hs, y1, Lh, zi, zo, ty, tz, backroom: -(zi - R - Lh), headroom: y1 + R + TRACK.flange[1] - H, sideRoom: FLAG[1], secs}
}
