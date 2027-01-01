/**
 * roads: the roads and rail kit's test layout (roads-set.spec.md 2.1), its pieces placed with `b.place` (quarter turns
 * only) on the 4 m grid, road pieces on the road datum and rail pieces RAIL_Y (-0.420) below it, to prove the pieces
 * join: every join flush (a 0.5 mm slice each side fills the same section, and for roads the type's reference), a car
 * driving every road run clear with its wheel tracks on road surface everywhere, a train running every track clear with
 * its flanges' paths clear and its treads on rail head everywhere, the buffer stop stopping it.
 *
 *     node demos/props-set/run.mjs roads
 *
 * Built at LOD 1 (the clips gone): a layout of about 25 pieces (spec 2.1 allows it; written in the as-built).
 * Plan (x east, z south): the roundabout at the centre; west: two segments, a T (stem south), its stem two segments and
 * the 90° curve; the T's west arm a cobble segment and the road tunnel portal. South: a segment and a 4-lane-main T with
 * 4-lane segments both ways. East: a segment, the level crossing (track along z at x = 56), a segment, the crossroads
 * with a one-way segment east and segments north and south. Rail through the crossing: north, a track, the siding
 * turnout, a buffer stop on the siding, plain track, two 15° curve segments; south, a track, the crossover to a second
 * track 4.0 m off and the double-track portal on both.
 */
import {MM} from '../lib.mjs'
import {RAIL_Y, roadSectionArea, roadType, probe, finishProbes, KERB, FALL, LANE} from './kit.mjs'
import {railOffset, TRACKS, GAUGE} from './rail.mjs'
import * as seg from '../road-segment/road-segment.mjs'
import * as curve from '../road-curve/road-curve.mjs'
import * as jt from '../road-junction-t/road-junction-t.mjs'
import * as jx from '../road-junction-cross/road-junction-cross.mjs'
import * as rb from '../roundabout/roundabout.mjs'
import * as lc from '../level-crossing/level-crossing.mjs'
import * as portal from '../tunnel-portal/tunnel-portal.mjs'
import * as track from '../rail-track/rail-track.mjs'
import * as rcurve from '../rail-curve/rail-curve.mjs'
import * as turnout from '../rail-turnout/rail-turnout.mjs'
import * as bstop from '../buffer-stop/buffer-stop.mjs'
import * as sw from '../sidewalk/sidewalk.mjs'
import {edgeSections, sectionArea, fwEnd} from './kit.mjs'

export const meta = {id: 'roads', label: 'Roads and rail kit: test layout', lods: [1], ground: false, origin: 'route'}

export function build(b) {
    const P = (mod, name, rotY, move, params = {}) => { b.place(mod, name, {rotY, move, params}); return name }
    const R = RAIL_Y
    // ---- roads
    P(rb, 'RB', 0, [0, 0, 0])
    P(seg, 'W1', 0, [-30, 0, 0]); P(seg, 'W2', 0, [-42, 0, 0])
    P(jt, 'TW', 0, [-68, 0, 0]) // the T: main along x (-88 to -48), stem +z (south) to z = 20
    P(seg, 'TS1', 1, [-68, 0, 26]); P(seg, 'TS2', 1, [-68, 0, 38])
    P(curve, 'CV', 0, [-104, 0, 44]) // its start (R 36, 0) on z = 44 heading +z, at x = -68
    P(seg, 'CB', 0, [-94, 0, 0], {surface: 'setts'})
    P(portal, 'PR', 0, [-112, 0, 0]) // its front road x -112 to -100, the lining to the west
    P(seg, 'S1', 1, [0, 0, 30])
    P(jt, 'T4', 2, [0, 0, 56], {main: 4}) // stem toward the roundabout (north), its 4-lane main along x at z = 56
    P(seg, 'M4E', 0, [26, 0, 56], {lanes: 4}); P(seg, 'M4W', 0, [-26, 0, 56], {lanes: 4})
    P(seg, 'E1', 0, [30, 0, 0])
    P(lc, 'LC', 1, [56, 0, 0]) // the road along x through it, the track along z
    P(seg, 'E2', 0, [82, 0, 0])
    P(jx, 'X', 0, [108, 0, 0])
    P(seg, 'XE', 0, [134, 0, 0], {oneway: true}); P(seg, 'XN', 1, [108, 0, -26]); P(seg, 'XS', 1, [108, 0, 26])
    // ---- rail (y = RAIL_Y): along z at x = 56 through the crossing. North: a track, the buffer stop (facing the
    // crossing), two 15° curve segments. South: a track, the siding turnout (single to double: the siding 4.0 m east),
    // the crossover between the two, the double-track portal. (A quarter turn takes frame +x to world -z, three to +z;
    // the turnouts are right-handed so that their second track lies east, at x = 60.)
    P(track, 'RN1', 1, [56, R, -18])
    P(bstop, 'BS', 1, [56, R, -30])
    // the six 15° segments of the R 300 bend (all placed by the same arc centre), then the single-track rail portal on
    // the bend's end (x = 356, heading east)
    const RCS = [0, 1, 2, 3, 4, 5].map(k => P(rcurve, `RC${k}`, 2, [356, R, -36], {from: 15 * k}))
    P(portal, 'PRC', 2, [368, R, -336], {variant: 'rail'})
    // sidewalk pieces off the crossroads: a kerb return, a straight and a driveway on one kerb line (z = -32)
    P(sw, 'SWC', 0, [128, 0, -26], {variant: 'corner'})
    P(sw, 'SWS', 2, [134, 0, -32]); P(sw, 'SWD', 2, [146, 0, -32], {variant: 'driveway'})
    P(track, 'RS1', 1, [56, R, 18])
    P(turnout, 'SD', 3, [56, R, 24], {variant: 'siding', hand: 'right'}) // z 24 to 96
    P(turnout, 'XO', 3, [56, R, 96], {variant: 'crossover', hand: 'right'}) // z 96 to 168
    P(portal, 'PRR', 1, [58, R, 180], {variant: 'rail-double'}) // its tracks at x 56 and 60, front z 168 to 180
    // the two curve segments meet on a radial plane: their parts there only touch (Manifold)
    const cp = ['ballast', 'sleepers', 'pad-l', 'pad-r', 'rail-l', 'rail-r', 'head-l', 'head-r']
    for (let k = 0; k < 5; k++) for (const a of cp) for (const c of cp) b.touches(`RC${k}/${a}`, `RC${k + 1}/${c}`, 'consecutive curve segments meet on their 15° radial plane')
    // ---- joins: a 0.5 mm slice each side of every join plane, filled by each side's pieces alike
    const T2 = roadType(2), T4 = roadType(4), ref2 = roadSectionArea(T2), ref4 = roadSectionArea(T4), refC = roadSectionArea(T2, 'setts')
    const roadJoins = [ // [axis, value, the line's other coordinate, low piece, high piece, reference]
        ['x', -24, 0, 'W1', 'RB', ref2], ['x', -36, 0, 'W2', 'W1', ref2], ['x', -48, 0, 'TW', 'W2', ref2], ['x', -88, 0, 'CB', 'TW', null], ['x', -100, 0, 'PR', 'CB', null],
        ['z', 20, -68, 'TW', 'TS1', ref2], ['z', 32, -68, 'TS1', 'TS2', ref2], ['z', 44, -68, 'TS2', 'CV', ref2],
        ['z', 24, 0, 'RB', 'S1', ref2], ['z', 36, 0, 'S1', 'T4', ref2], ['x', 20, 56, 'T4', 'M4E', ref4], ['x', -20, 56, 'M4W', 'T4', ref4],
        ['x', 24, 0, 'RB', 'E1', ref2], ['x', 36, 0, 'E1', 'LC', ref2], ['x', 76, 0, 'LC', 'E2', ref2], ['x', 88, 0, 'E2', 'X', ref2],
        ['x', 128, 0, 'X', 'XE', ref2], ['z', -20, 108, 'XN', 'X', ref2], ['z', 20, 108, 'X', 'XS', ref2]]
    const h = 0.5 * MM, rows = []
    const of = (...ps) => n => ps.some(p => n.startsWith(`${p}/`)) && !n.includes('mark')
    for (const [ax, v, c, lo, hi, ref] of roadJoins) {
        const W = ref === ref4 ? T4.C : T2.C
        for (const [side, piece] of [[-1, lo], [1, hi]]) {
            const a = side < 0 ? v - h : v, e = side < 0 ? v : v + h
            const box = ax === 'x' ? [[a, -0.6, c - W - 0.01], [e, 0.5, c + W + 0.01]] : [[c - W - 0.01, -0.6, a], [c + W + 0.01, 0.5, e]]
            rows.push(probe(b, `join ${lo}|${hi} (${ax} = ${v}): ${piece}`, ...box, {names: of(piece), area: {ref: null, face: 1.1 * (2 * W + 0.02), h}}))
        }
        rows.at(-1).pair = rows.at(-2); rows.at(-1).ref = ref
    }
    // rail joins: the ballast and rails of each side alike (the plain track's section)
    const railJoins = [['x', 356, -336, 'RC5', 'PRC'], ['z', -12, 56, 'RN1', 'LC'], ['z', -24, 56, 'BS', 'RN1'], ['z', -36, 56, 'RC0', 'BS'], ['z', 12, 56, 'LC', 'RS1'], ['z', 24, 56, 'RS1', 'SD'], ['z', 96, 58, 'SD', 'XO'], ['z', 168, 58, 'XO', 'PRR']]
    for (const [ax, v, c, lo, hi] of railJoins) {
        const W = 7.0
        for (const [side, piece] of [[-1, lo], [1, hi]]) {
            const a = side < 0 ? v - h : v, e = side < 0 ? v : v + h
            const [mn, mx] = ax === 'z' ? [[c - W, R - 0.01, a], [c + W, R + 0.75, e]] : [[a, R - 0.01, c - W], [e, R + 0.75, c + W]]
            rows.push(probe(b, `rail join ${lo}|${hi} (${ax} = ${v}): ${piece}`, mn, mx, {names: n => n.startsWith(`${piece}/`) && !/shoe|strut|tie|post|beam|machine|plate|walk|lining|headwall|wing-[lr][0-9]/.test(n), area: {ref: null, face: 2 * W * 0.76, h}})) // the track's own section (not the stop's shoes)
        }
        rows.at(-1).pair = rows.at(-2); rows.at(-1).ref = null
    }
    const refSW = sectionArea(Object.values(edgeSections({fe: fwEnd(roadType(2))})))
    for (const [v, lo, hi] of [[128, 'SWC', 'SWS'], [140, 'SWS', 'SWD']]) {
        for (const [side, piece] of [[-1, lo], [1, hi]]) {
            const a = side < 0 ? v - h : v, e = side < 0 ? v : v + h
            rows.push(probe(b, `sidewalk join ${lo}|${hi} (x = ${v}): ${piece}`, [a, -0.6, -32 - 0.2], [e, 0.5, -32 + 2.6], {names: of(piece), area: {ref: null, face: 1.1 * 2.8, h}}))
        }
        rows.at(-1).pair = rows.at(-2); rows.at(-1).ref = refSW
    }
    b.verify('joins: both sides of every join fill the same section (within 0.1 %), roads the type\'s reference', [], () => rows.filter(r => r.pair).map(r => {
        const A = r.pair._A, B = r._A
        const ok = Math.abs(A - B) <= 0.001 * Math.max(A, B) && (!r.ref || Math.abs(B - r.ref) <= 0.001 * r.ref)
        return {label: r.label.split(':')[0], got: `${A.toFixed(4)} / ${B.toFixed(4)} m²`, want: r.ref ? `equal, ${r.ref.toFixed(4)}` : 'equal', ok}
    }))
    // ---- a car on every road run (both lanes), its wheel tracks on road surface
    const car = (label, x0, x1, z, along, pieces, y = 0.091 + 0.15) => {
        const [a, c] = [Math.min(x0, x1), Math.max(x0, x1)]
        const box = along === 'x' ? [[a, y, z - 0.92], [c, y + 1.45, z + 0.92]] : [[z - 0.92, y, a], [z + 0.92, y + 1.45, c]]
        probe(b, `car: ${label}`, ...box, {names: n => pieces.some(p => n.startsWith(`${p}/`)) && !n.includes('mark')})
        for (const wt of [-0.75, 0.75]) {
            const u = z + wt, hs = (LANE - Math.abs(u % 1e9 - (along === 'x' ? 0 : 0))) // the crown under the track (2-lane: the axis at the run's line)
            const off = Math.abs(wt + (z - Math.round(z / 4) * 4)) // distance from the route line (runs lie on grid lines)
            const hh = (LANE - Math.min(LANE, off + 0.1)) * FALL
            const yb = [hh - 0.025, hh - 0.005]
            const bx = along === 'x' ? [[a, yb[0], u - 0.1], [c, yb[1], u + 0.1]] : [[u - 0.1, yb[0], a], [u + 0.1, yb[1], c]]
            probe(b, `car: ${label}: wheel track at ${wt > 0 ? '+' : '-'}0.75 on road surface`, ...bx, {clear: false, fill: 0.99, names: n => pieces.some(p => n.startsWith(`${p}/`)) && n.endsWith('/surface')})
        }
    }
    for (const s of [1, -1]) {
        car(`west run, lane ${s}`, -24, -88, s * 1.825, 'x', ['RB', 'W1', 'W2', 'TW'])
        car(`stem run, lane ${s}`, 12, 44, -68 + s * 1.825, 'z', ['TW', 'TS1', 'TS2'])
        car(`south run, lane ${s}`, 24, 44, s * 1.825, 'z', ['RB', 'S1', 'T4'])
        car(`east run to the crossing, lane ${s}`, 24, 34, s * 1.825, 'x', ['RB', 'E1', 'LC'])
        car(`east run past the crossing, lane ${s}`, 76, 120, s * 1.825, 'x', ['LC', 'E2', 'X', 'XE'])
    }
    // through the crossing (the booms up) over its hump
    for (const s of [1, -1]) probe(b, `car over the level crossing, lane ${s}`, [36, 0.276 + 0.15, s * 1.825 - 0.92], [76, 0.276 + 1.60, s * 1.825 + 0.92], {names: of('LC', 'E1', 'E2')})
    // ---- a train on every track run: its body clear, its flanges' paths clear, its treads on rail head
    const {top} = railOffset(1), TOR = R + top
    const train = (label, z0, z1, x, pieces) => {
        const [a, c] = [Math.min(z0, z1), Math.max(z0, z1)], nm = n => pieces.some(p => n.startsWith(`${p}/`))
        probe(b, `train: ${label}: body (GC kinematic)`, [x - 1.575, TOR + 0.10, a], [x + 1.575, TOR + 4.70, c], {names: nm})
        for (const sg of [1, -1]) {
            const gf = x + sg * GAUGE / 2, f0 = gf - sg * 0.035, f1 = gf - sg * 0.0005
            probe(b, `train: ${label}: flange path ${sg > 0 ? 'east' : 'west'}`, [Math.min(f0, f1), TOR - 0.030, a], [Math.max(f0, f1), TOR - 0.002, c], {names: nm})
            const uc = railOffset(1).uc, hc = x + sg * (uc - 0.004) // the head's centre, leaning in
            probe(b, `train: ${label}: tread on the rail head ${sg > 0 ? 'east' : 'west'} (>= 95 % filled)`, [hc - 0.015, TOR - 0.006, a], [hc + 0.015, TOR - 0.003, c], {clear: false, fill: 0.95, names: n => nm(n) && /head/.test(n)})
        }
    }
    const face = -30 - 3.0 // the buffers' faces (the stop's frame x 3.0 turned to -z)
    train('north, through the crossing to the buffer stop', face + 0.0005, 24, 56, ['BS', 'RN1', 'LC', 'RS1'])
    for (const hd of ['BS/head-l', 'BS/head-r']) probe(b, `the train run 0.1 m on into the stop meets ${hd}`, [56 - 1.575, TOR + 0.10, face - 0.0005], [56 + 1.575, TOR + 4.70, face + 0.1], {clear: false, names: n => n === hd})
    train('south main through the siding turnout and the crossover', 24, 168, 56, ['SD', 'XO'])
    train('the second track, the crossover to the portal', 100, 168, 60, ['SD', 'XO'])
    const bend = (from, to, step) => { const out = []; for (let a = from; a < to - 1e-9; a += step) out.push(a); return out }
    const arcAt = s => { const th = s / 300; return {x: 356 - 300 * Math.cos(th), z: -36 - 300 * Math.sin(th), ang: th} } // the bend from (56, -36) heading -z, turning east
    const inBend = n => /^RC[0-5]\//.test(n) || n.startsWith('PRC/') || n.startsWith('BS/')
    for (const s0 of bend(0, 300 * Math.PI / 2, 6)) {
        const p = arcAt(s0 + 3), rot = p.ang // the track's direction: -z turned toward +x by the angle gone
        probe(b, `train on the bend at s ${s0.toFixed(0)}: body`, [p.x - 1.575, TOR + 0.10, p.z - 3], [p.x + 1.575, TOR + 4.70, p.z + 3], {rotY: -rot, names: inBend})
        for (const sg of [1, -1]) {
            const q = arcAt(s0 + 1), gfx = q.x + sg * (GAUGE / 2 - 0.0180) * Math.cos(q.ang), gfz = q.z + sg * (GAUGE / 2 - 0.0180) * Math.sin(q.ang)
            probe(b, `train on the bend at s ${(s0 + 1).toFixed(0)}: flange path ${sg > 0 ? 'inner' : 'outer'}`, [gfx - 0.0170, TOR - 0.030, gfz - 0.25], [gfx + 0.0170, TOR - 0.002, gfz + 0.25], {rotY: -q.ang, names: inBend})
            const uc = railOffset(1).uc, hx = q.x + sg * (uc - 0.004) * Math.cos(q.ang), hz = q.z + sg * (uc - 0.004) * Math.sin(q.ang)
            probe(b, `train on the bend at s ${(s0 + 1).toFixed(0)}: tread ${sg > 0 ? 'inner' : 'outer'} (>= 95 % filled)`, [hx - 0.015, TOR - 0.006, hz - 0.25], [hx + 0.015, TOR - 0.003, hz + 0.25], {clear: false, fill: 0.95, rotY: -q.ang, names: n => inBend(n) && /head/.test(n)})
        }
    }
    probe(b, 'train into the curve portal: body', [356, TOR + 0.10, -336 - 1.575], [380, TOR + 4.70, -336 + 1.575], {names: n => n.startsWith('PRC/')})
    train('into the double portal (main)', 168, 192, 56, ['PRR']); train('into the double portal (second)', 168, 192, 60, ['PRR'])
    // ---- datums
    b.landmark('a road\'s kerb at +0.125 (W1)', 'W1/l-kerb', 'max', 'y', KERB.up, 1 * MM)
    b.landmark('top of rail at +0.276 (RN1)', 'RN1/head-l', 'max', 'y', TOR, 1 * MM)
    finishProbes(b)
    return b
}
