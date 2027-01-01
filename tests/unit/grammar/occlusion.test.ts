/**
 * symbios-shape 0.5.0 tests/occlusion_tests.rs, ported one to one: the same cases and expected values, for the
 * TypeScript port's OBB overlap test, model queries and the `IfClear` / `IfOccluded` ops.
 */
import {describe, expect, test} from 'vitest'
import {
    Interpreter, lit, obbOverlap, parseOps, quatFromAxisAngle, type ShapeOp, shapeModelNew, terminalNew,
    terminalQuery, ruleCallIs, VEC3_Y,
} from '../../../generators/src/lib/grammar/index.js'
import {box, rc} from './helpers.js'

describe('tests/occlusion_tests.rs', () => {
    // OBB overlap (low level)
    test('obb_axis_aligned_disjoint_returns_false', () => {
        expect(obbOverlap(box([1, 1, 1]), box([1, 1, 1], [2, 0, 0]))).toBe(false)
    })

    test('obb_axis_aligned_touching_returns_true', () => {
        expect(obbOverlap(box([1, 1, 1]), box([1, 1, 1], [0.999, 0, 0]))).toBe(true)
    })

    test('obb_axis_aligned_overlapping_returns_true', () => {
        expect(obbOverlap(box([2, 2, 2]), box([2, 2, 2], [1, 1, 1]))).toBe(true)
    })

    test('obb_rotated_disjoint', () => {
        // Rotated 45° about Y, far away
        expect(obbOverlap(box([1, 1, 1]), box([1, 1, 1], [5, 0, 0], quatFromAxisAngle(VEC3_Y, Math.PI / 4)))).toBe(false)
    })

    test('obb_rotated_overlapping', () => {
        // Rotated 45° about Y, its centre inside A
        expect(obbOverlap(box([2, 2, 2]), box([1, 1, 1], [0.5, 0.5, 0.5], quatFromAxisAngle(VEC3_Y, Math.PI / 4)))).toBe(true)
    })

    test('obb_sat_finds_separating_axis_for_rotated_pair', () => {
        // Overlapping AABBs, disjoint OBBs: the SAT answer is false
        expect(obbOverlap(box([1, 1, 1]), box([1, 1, 1], [1.5, 0, 1.5], quatFromAxisAngle(VEC3_Y, Math.PI / 4)))).toBe(false)
    })

    test('obb_thin_face_scope_still_works', () => {
        // A face scope (size.z = 0) still gives a finite test
        expect(obbOverlap(box([2, 2, 0]), box([0.5, 0.5, 0.5], [0.5, 0.5, 0]))).toBe(true)
    })

    // ShapeModel::query()
    test('query_overlaps_returns_true_for_overlapping_terminal', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{I: 'Box'}])
        const model = interp.derive(box([2, 2, 2]), 'R')
        expect(terminalQuery(model).overlaps(box([2, 2, 2], [1, 1, 1]))).toBe(true)
    })

    test('query_overlaps_returns_false_for_disjoint_scope', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{I: 'Box'}])
        const model = interp.derive(box([2, 2, 2]), 'R')
        expect(terminalQuery(model).overlaps(box([1, 1, 1], [10, 0, 0]))).toBe(false)
    })

    test('query_overlapping_iterator_returns_correct_subset', () => {
        // Three boxes at X = 0, 5, 10
        const model = shapeModelNew()
        for (const x of [0, 5, 10]) model.terminals.push(terminalNew(box([1, 1, 1], [x, 0, 0]), 'Box'))
        const hits = terminalQuery(model).overlapping(box([1, 1, 1], [0.5, 0, 0]))
        expect(hits).toHaveLength(1)
        expect(Math.abs(hits[0].scope.position[0])).toBeLessThan(1e-9)
    })

    // IfClear / IfOccluded grammar ops
    test('if_clear_emits_when_no_terminal_overlaps', () => {
        // No terminals: IfClear emits
        const interp = new Interpreter()
        interp.addRule('R', [{IfClear: {rule: rc('Window')}}])
        interp.addRule('Window', [{I: 'Window'}])
        const model = interp.derive(box([1, 1, 1]), 'R')
        expect(model.terminals).toHaveLength(1)
        expect(model.terminals[0].mesh_id).toBe('Window')
    })

    const maybe = (op: ShapeOp): ShapeOp[] => [{Translate: [lit(0), lit(-2), lit(0)]}, op]

    test('if_clear_skips_when_overlapping_terminal_exists', () => {
        // The Pillar is queued before the IfClear slot; Maybe moves down 2 so the two clearly overlap
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Split(Y) { 5: Pillar | 5: Maybe }'))
        interp.addRule('Pillar', [{I: 'Pillar'}])
        interp.addRule('Maybe', maybe({IfClear: {rule: rc('Window')}}))
        interp.addRule('Window', [{I: 'Window'}])
        const model = interp.derive(box([2, 10, 2]), 'Lot')
        expect(model.terminals.filter(t => t.mesh_id === 'Pillar')).toHaveLength(1)
        expect(model.terminals.filter(t => t.mesh_id === 'Window'), 'the Pillar overlaps: no Window').toHaveLength(0)
    })

    test('if_occluded_emits_when_overlapping_terminal_exists', () => {
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Split(Y) { 5: Pillar | 5: Maybe }'))
        interp.addRule('Pillar', [{I: 'Pillar'}])
        interp.addRule('Maybe', maybe({IfOccluded: {rule: rc('Patch')}}))
        interp.addRule('Patch', [{I: 'Patch'}])
        const model = interp.derive(box([2, 10, 2]), 'Lot')
        expect(model.terminals.filter(t => t.mesh_id === 'Patch'), 'occluded: the Patch emits').toHaveLength(1)
    })

    test('if_clear_via_grammar', () => {
        const op = parseOps('IfClear { Window }')[0]
        expect(typeof op !== 'string' && 'IfClear' in op && ruleCallIs(op.IfClear.rule, 'Window')).toBe(true)
    })

    test('if_occluded_via_grammar', () => {
        const op = parseOps('IfOccluded { Patch }')[0]
        expect(typeof op !== 'string' && 'IfOccluded' in op && ruleCallIs(op.IfOccluded.rule, 'Patch')).toBe(true)
    })

    test('if_clear_emits_when_only_disjoint_terminals_exist', () => {
        // Far | Gap | Near: the 1 m gap keeps Far and Near apart (touching would count as overlap)
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Split(X) { 1: Far | 1: Gap | 1: Near }'))
        interp.addRule('Far', [{I: 'Far'}])
        interp.addRule('Gap', [])
        interp.addRule('Near', [{IfClear: {rule: rc('Window')}}])
        interp.addRule('Window', [{I: 'Window'}])
        const model = interp.derive(box([3, 1, 1]), 'Lot')
        expect(model.terminals.filter(t => t.mesh_id === 'Far')).toHaveLength(1)
        expect(model.terminals.filter(t => t.mesh_id === 'Window'), 'Far does not overlap Near: IfClear emits').toHaveLength(1)
    })
})
