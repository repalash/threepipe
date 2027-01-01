/**
 * symbios-shape 0.5.0 tests/snap_tests.rs, ported one to one: the same cases and expected values, for the
 * TypeScript port's `RegSnap` and snap-aware `Split` (query.ts, interpreter.ts).
 */
import {describe, expect, test} from 'vitest'
import {
    Interpreter, parseOps, type ShapeOp, type SnapBinding, splitSizeAbs,
} from '../../../generators/src/lib/grammar/index.js'
import {box, rc} from './helpers.js'

const unitScope = () => box([10, 10, 10])
const split = (axis: 'X' | 'Y', slots: [number, string][], snap: SnapBinding | null = null): ShapeOp =>
    ({Split: {axis, entries: slots.map(([s, r]) => ({Slot: {size: splitSizeAbs(s), rule: rc(r)}})), snap}})

/** Lot → Ground (5 | 5 bays, the left one registering "bays") and, one BFS step later, a snap split of Upper */
function snapSetup(upper: [number, string][], tolerance: number | null, names = ['GL', 'GR', 'UB']): Interpreter {
    const [gl, gr, ub] = names
    const interp = new Interpreter()
    interp.addRule('Lot', [split('Y', [[5, 'Ground'], [5, 'Upper']])])
    interp.addRule('Ground', [split('X', [[5, gl], [5, gr]])])
    // The left bay registers its face planes, the right edge X = 5 among them
    interp.addRule(gl, [{RegSnap: 'bays'}, {I: 'LeftFloor'}])
    interp.addRule(gr, [{I: 'RightFloor'}])
    // One rule of indirection: UpperImpl pops a BFS step later, after GL's RegSnap ran
    interp.addRule('Upper', [{Rule: rc('UpperImpl')}])
    interp.addRule('UpperImpl', [split('X', upper.map(([s]) => [s, ub]), {label: 'bays', tolerance})])
    interp.addRule(ub, [{I: 'Bay'}])
    return interp
}

describe('tests/snap_tests.rs', () => {
    // RegSnap registers six face planes
    test('reg_snap_registers_six_face_planes', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{RegSnap: 'bays'}, {I: 'Mass'}])
        expect(interp.derive(unitScope(), 'R').snap_planes.filter(p => p.label === 'bays')).toHaveLength(6)
    })

    test('reg_snap_world_planes_match_scope_faces', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{RegSnap: 'bays'}, {I: 'Mass'}])
        const model = interp.derive(box([10, 4, 6]), 'R')
        // The +X face: point.x = 10; the −Z face: point.z = 0
        const plusX = model.snap_planes.find(p => p.normal[0] > 0.99)!
        expect(Math.abs(plusX.point[0] - 10)).toBeLessThan(1e-9)
        const minusZ = model.snap_planes.find(p => p.normal[2] < -0.99)!
        expect(Math.abs(minusZ.point[2])).toBeLessThan(1e-9)
    })

    test('reg_snap_via_grammar', () => {
        const interp = new Interpreter()
        interp.addRule('R', parseOps('RegSnap("bays") I("Mass")'))
        expect(interp.derive(unitScope(), 'R').snap_planes.some(p => p.label === 'bays')).toBe(true)
    })

    // Snap-aware Split adjusts boundaries
    test('snap_split_aligns_to_registered_plane', () => {
        // Without snap the boundary is at X = 4.5; with snap="bays", tol=1 it moves to X = 5
        const model = snapSetup([[4.5, ''], [5.5, '']], 1, ['GroundLeft', 'GroundRight', 'UpperBay']).derive(unitScope(), 'Lot')
        const bays = model.terminals.filter(t => t.mesh_id === 'Bay')
        expect(bays).toHaveLength(2)
        expect(Math.abs(bays[0].scope.size[0] - 5)).toBeLessThan(1e-6)
        expect(Math.abs(bays[1].scope.size[0] - 5)).toBeLessThan(1e-6)
    })

    test('snap_split_does_nothing_when_outside_tolerance', () => {
        // tol = 0.1, under the 0.5 offset: the boundaries stay
        const bays = snapSetup([[4.5, ''], [5.5, '']], 0.1).derive(unitScope(), 'Lot').terminals.filter(t => t.mesh_id === 'Bay')
        expect(bays).toHaveLength(2)
        expect(Math.abs(bays[0].scope.size[0] - 4.5)).toBeLessThan(1e-6)
        expect(Math.abs(bays[1].scope.size[0] - 5.5)).toBeLessThan(1e-6)
    })

    test('snap_split_default_tolerance_is_5pct_of_axis', () => {
        // No tolerance: 5% of 10 = 0.5, so a 0.4 offset (4.6 vs 5) snaps
        const bays = snapSetup([[4.6, ''], [5.4, '']], null).derive(unitScope(), 'Lot').terminals.filter(t => t.mesh_id === 'Bay')
        expect(Math.abs(bays[0].scope.size[0] - 5)).toBeLessThan(1e-6)
    })

    test('snap_split_grammar_syntax', () => {
        const op = parseOps('Split(X, snap="bays", tol=1.0) { 4.5: A | 5.5: B }')[0]
        if (typeof op === 'string' || !('Split' in op)) throw new Error('expected Split')
        expect(op.Split.axis).toBe('X')
        expect(op.Split.entries).toHaveLength(2)
        expect(op.Split.snap).toEqual({label: 'bays', tolerance: 1})
    })

    test('snap_split_grammar_syntax_default_tol', () => {
        const op = parseOps('Split(X, snap="bays") { 4.5: A | 5.5: B }')[0]
        if (typeof op === 'string' || !('Split' in op)) throw new Error('expected Split')
        expect(op.Split.snap).toEqual({label: 'bays', tolerance: null})
    })

    test('snap_split_with_no_matching_label_leaves_boundaries_intact', () => {
        // Planes registered under another label than the split's
        const interp = new Interpreter()
        interp.addRule('R', [{RegSnap: 'ignored'}, split('X', [[4.5, 'A'], [5.5, 'B']], {label: 'bays', tolerance: 1})])
        const model = interp.derive(unitScope(), 'R')
        expect(Math.abs(model.terminals[0].scope.size[0] - 4.5)).toBeLessThan(1e-6)
        expect(Math.abs(model.terminals[1].scope.size[0] - 5.5)).toBeLessThan(1e-6)
    })

    test('snap_planes_cleared_between_derive_calls', () => {
        // Each derivation starts a new registry
        const interp = new Interpreter()
        interp.addRule('R', [{RegSnap: 'once'}, {I: 'Mass'}])
        expect(interp.derive(box([1, 1, 1]), 'R').snap_planes).toHaveLength(6)
        expect(interp.derive(box([1, 1, 1]), 'R').snap_planes).toHaveLength(6)
    })
})
