/**
 * castle: the test castle (medieval-set.spec.md 2.1), the castle kit's four pieces assembled with `b.place` at LOD 0,
 * to check that they fit: every join type (wall to wall, wall to a tower's stub, wall to the corner piece, the gatehouse
 * in the line), the walk continuous round the whole circuit, and the gate passing a cart only when it is open.
 *
 *     node demos/props-set/run.mjs castle
 *
 * Plan (metres; the front +z is the field side): the front line z = 0 with corner towers at x = ±14 and the gatehouse
 * in the middle; the sides x = ±14; the back line z = -20 with a tower in the middle, a tower at the right corner and
 * the corner piece at the left. Every piece's footprint edge is 4 m from its centre, so walls of 6 m fill the gaps.
 * A real circuit is larger (towers every 45 to 64 m at Conwy and Caernarfon): this is a test, and a game layout.
 */
import {MM} from '../lib.mjs'
import {WALK, WALK_Z, TOWER_UP, FOOT} from './kit.mjs'
import {probe, finishProbes} from './kit.mjs'
import * as wall from '../curtain-wall/curtain-wall.mjs'
import * as corner from '../curtain-wall-corner/curtain-wall-corner.mjs'
import * as tower from '../castle-tower/castle-tower.mjs'
import * as gate from '../gatehouse/gatehouse.mjs'

const X = 14, Z = -20

export const meta = {id: 'castle', label: 'Test castle (the castle kit assembled)', lods: [0], originPart: 'G/parapet',
    colors: {'wood-raw': '#6f5d48'}, poses: [{label: 'gate open', params: {gate: 'open'}}]}

export function build(b) {
    const open = b.params.gate === 'open'
    const P = (mod, name, rotY, move, params) => b.place(mod, name, {rotY, move, params})
    // the front (outside +z)
    P(tower, 'T1', 0, [-X, 0, 0], {walls: [['+x', '+z'], ['-z', '-x']]})
    P(wall, 'W1', 0, [-7, 0, 0])
    P(gate, 'G', 0, [0, 0, 0], open ? {portcullis: 4.2, doors: 90} : {})
    P(wall, 'W2', 0, [7, 0, 0])
    P(tower, 'T2', 0, [X, 0, 0], {walls: [['-x', '+z'], ['-z', '+x']]})
    // the left side (outside -x: three quarter turns) and the right side (outside +x: one quarter turn)
    P(wall, 'W3', 3, [-X, 0, -7]); P(wall, 'W4', 3, [-X, 0, -13])
    P(wall, 'W5', 1, [X, 0, -7]); P(wall, 'W6', 1, [X, 0, -13])
    // the back (outside -z: two quarter turns)
    P(corner, 'C', 3, [-X, 0, Z])
    P(wall, 'W7', 2, [-7, 0, Z])
    P(tower, 'T4', 0, [0, 0, Z], {walls: [['-x', '-z'], ['+x', '-z']]})
    P(wall, 'W8', 2, [7, 0, Z])
    P(tower, 'T3', 0, [X, 0, Z], {walls: [['-x', '-z'], ['+z', '+x']]})
    const walls = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8']
    // the walk: every wall's slab and the corner's at 7.0, every tower platform at 11.0
    for (const w of walls) b.landmark(`${w}: walk at 7.0 m`, `${w}/slab`, 'max', 'y', WALK)
    b.landmark('C: walk at 7.0 m', 'C/slab-x', 'max', 'y', WALK)
    for (const t of ['T1', 'T2', 'T3', 'T4', 'G']) b.landmark(`${t}: platform at 11.0 m`, `${t}/platform`, 'max', 'y', WALK + TOWER_UP)
    // joins flush: on each join plane, the walls' bodies and slabs below the walk fill the same section on both sides
    // (a 0.5 mm slice each side of the plane, measured by Manifold: area = volume / 0.5 mm)
    const joins = [ // [plane axis, plane value, the line's other coordinate, piece a, piece b]
        ['x', -10, 0, 'T1', 'W1'], ['x', -4, 0, 'W1', 'G'], ['x', 4, 0, 'G', 'W2'], ['x', 10, 0, 'W2', 'T2'],
        ['z', -4, -X, 'T1', 'W3'], ['z', -10, -X, 'W3', 'W4'], ['z', -16, -X, 'W4', 'C'],
        ['z', -4, X, 'T2', 'W5'], ['z', -10, X, 'W5', 'W6'], ['z', -16, X, 'W6', 'T3'],
        ['x', -10, Z, 'C', 'W7'], ['x', -4, Z, 'W7', 'T4'], ['x', 4, Z, 'T4', 'W8'], ['x', 10, Z, 'W8', 'T3']]
    const h = 0.5 * MM
    for (const [ax, v, c, a, bb] of joins) {
        const box = side => {
            const lo = side < 0 ? v - h : v, hi = side < 0 ? v : v + h
            return ax === 'x' ? [[lo, 0.001, c - 2], [hi, WALK - 0.001, c + 2]] : [[c - 2, 0.001, lo], [c + 2, WALK - 0.001, hi]]
        }
        const names = n => b.objects.filter(o => o.startsWith(`${n}/`) && b.checks.closed.includes(o))
        // the low and high sides: for x planes the first-named piece is at lower x; for z planes (running -z) at higher z
        const [lowP, highP] = ax === 'x' ? [a, bb] : [bb, a]
        for (const [side, piece] of [[-1, lowP], [1, highP]]) {
            const [mn, mx] = box(side)
            probe(b, `join ${a}|${bb} (${ax} = ${v}): ${piece} fills its side`, mn, mx, {clear: false, names: names(piece)})
        }
    }
    // the walk probe: a figure-sized box (0.6 x 1.8 m) along the walk's centre round the whole circuit, through the
    // towers' and the gatehouse's walk doors and rooms; the corners overlap by the box's width
    const w = 0.3, y0 = WALK + 0.001, y1 = WALK + 1.8
    const zf = WALK_Z, zb = Z - WALK_Z, xl = -X - WALK_Z, xr = X + WALK_Z // the walk centre lines (WALK_Z is inward, negative)
    probe(b, 'walk round the circuit: front', [xl - w, y0, zf - w], [xr + w, y1, zf + w])
    probe(b, 'walk round the circuit: back', [xl - w, y0, zb - w], [xr + w, y1, zb + w])
    probe(b, 'walk round the circuit: left side', [xl - w, y0, zb - w], [xl + w, y1, zf + w])
    probe(b, 'walk round the circuit: right side', [xr - w, y0, zb - w], [xr + w, y1, zf + w])
    // the gate: a cart (2.5 x 3.0 m) from the bailey out through the passage
    probe(b, open ? 'a cart passes through the open gate' : 'the shut gate stops a cart', [-1.25, 0.01, -FOOT - 2], [1.25, 3.0, FOOT + 1], {clear: open})
    finishProbes(b)
    // the joins' sections: compare the two sides' areas (each probe row reports its volume; this row compares them)
    const rows = b.checks.verify.filter(v => v.label.startsWith('join '))
    b.verify('joins: both sides of every join fill the same wall section (areas within 1%)', [], () => {
        const out = []
        for (let i = 0; i < rows.length; i += 2) {
            const va = rows[i]._vol, vb = rows[i + 1]._vol
            const A = va / (0.5 * MM), B = vb / (0.5 * MM)
            out.push({label: rows[i].label.split(':')[0], got: `${A.toFixed(3)} / ${B.toFixed(3)} m²`, want: 'equal, 14.56 m² (wall body and slab)', ok: Math.abs(A - B) / Math.max(A, B) < 0.01 && Math.abs(A - 14.56) < 0.05})
        }
        return out
    })
    // keep each join probe's measured volume for the comparison (the probe's fn runs first, in order)
    for (const r of rows) { const fn = r.fn; r.fn = res => { const v0 = res[3]?.data?.[0]?.volume ?? 0, v1 = res[4]?.data?.[0]?.volume ?? 0; r._vol = v0 - v1; return fn(res) } }
    b.envelope([2 * X + 2 * FOOT, WALK + TOWER_UP + 2, -Z + 2 * FOOT], 2 * MM)
    return b
}
