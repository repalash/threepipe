/**
 * symbios-shape 0.5.0 tests/align_tests.rs and tests/attach_tests.rs, ported one to one: the same cases and expected
 * values, for the TypeScript interpreter's `Align` and `Attach`.
 */
import {describe, expect, test} from 'vitest'
import {
    type Axis, Interpreter, parseOps, type Quat, QUAT_IDENTITY, quatFromAxisAngle, quatMul, quatMulVec3, type Terminal,
    type Vec3, VEC3_NEG_X, VEC3_NEG_Y, VEC3_NEG_Z, VEC3_X, VEC3_Y, VEC3_Z, vec3Normalize,
} from '../../../generators/src/lib/grammar/index.js'
import {box, dist, errorKind, rc} from './helpers.js'

describe('tests/align_tests.rs', () => {
    const scopeWithRot = (r: Quat) => box([2, 3, 4], [0, 0, 0], r)
    const runAlign = (localAxis: Axis, target: Vec3, startRot: Quat): Quat => {
        const interp = new Interpreter()
        interp.addRule('R', [{Align: {local_axis: localAxis, target}}, {I: 'Mesh'}])
        return interp.derive(scopeWithRot(startRot), 'R').terminals[0].scope.rotation
    }
    const localAxisInWorld = (r: Quat, axis: Axis) => quatMulVec3(r, axis === 'X' ? VEC3_X : axis === 'Y' ? VEC3_Y : VEC3_Z)

    // Each cardinal direction × each local axis
    test('align_y_to_up_keeps_identity', () => {
        expect(dist(localAxisInWorld(runAlign('Y', VEC3_Y, QUAT_IDENTITY), 'Y'), VEC3_Y)).toBeLessThan(1e-9)
    })

    test('align_y_to_world_x_rotates_90_degrees', () => {
        expect(dist(localAxisInWorld(runAlign('Y', VEC3_X, QUAT_IDENTITY), 'Y'), VEC3_X)).toBeLessThan(1e-9)
    })

    test('align_z_to_forward_rotates_into_negative_z_world', () => {
        expect(dist(localAxisInWorld(runAlign('Z', VEC3_NEG_Z, QUAT_IDENTITY), 'Z'), VEC3_NEG_Z)).toBeLessThan(1e-9)
    })

    test('align_x_to_world_y', () => {
        expect(dist(localAxisInWorld(runAlign('X', VEC3_Y, QUAT_IDENTITY), 'X'), VEC3_Y)).toBeLessThan(1e-9)
    })

    // Antiparallel: the shortest arc is undefined, a 180° rotation is expected
    test('align_y_to_down_does_full_180', () => {
        expect(dist(localAxisInWorld(runAlign('Y', VEC3_NEG_Y, QUAT_IDENTITY), 'Y'), VEC3_NEG_Y)).toBeLessThan(1e-9)
    })

    test('align_z_to_back_does_full_180', () => {
        expect(dist(localAxisInWorld(runAlign('Z', VEC3_Z, QUAT_IDENTITY), 'Z'), VEC3_Z)).toBeLessThan(1e-9)
    })

    // Arbitrary direction
    test('align_y_to_diagonal_target', () => {
        // The target need not be normalized
        const target: Vec3 = [1, 1, 1]
        expect(dist(localAxisInWorld(runAlign('Y', target, QUAT_IDENTITY), 'Y'), vec3Normalize(target))).toBeLessThan(1e-9)
    })

    // Composition with a prior rotation
    test('align_re_aligns_after_arbitrary_rotation', () => {
        const prior = quatMul(quatFromAxisAngle(VEC3_X, 0.7), quatFromAxisAngle(VEC3_Z, 0.4))
        expect(dist(localAxisInWorld(runAlign('Y', VEC3_Y, prior), 'Y'), VEC3_Y)).toBeLessThan(1e-9)
    })

    // Error paths
    test('align_with_zero_target_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Align: {local_axis: 'Y', target: [0, 0, 0]}}])
        expect(errorKind(() => interp.derive(scopeWithRot(QUAT_IDENTITY), 'R'))).toBe('InvalidAlignTarget')
    })

    test('align_with_nan_target_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Align: {local_axis: 'Y', target: [NaN, 0, 0]}}])
        expect(errorKind(() => interp.derive(scopeWithRot(QUAT_IDENTITY), 'R'))).toBe('InvalidAlignTarget')
    })

    test('align_with_infinite_target_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Align: {local_axis: 'Y', target: [Infinity, 0, 0]}}])
        expect(errorKind(() => interp.derive(scopeWithRot(QUAT_IDENTITY), 'R'))).toBe('InvalidAlignTarget')
    })

    // Grammar surface
    test('align_via_grammar_named_directions', () => {
        const interp = new Interpreter()
        interp.addRule('R', parseOps('Align(Y, Up) I("Mesh")'))
        const model = interp.derive(box([2, 3, 4], [0, 0, 0], quatFromAxisAngle(VEC3_Z, 0.5)), 'R')
        expect(dist(localAxisInWorld(model.terminals[0].scope.rotation, 'Y'), VEC3_Y)).toBeLessThan(1e-9)
    })
})

describe('tests/attach_tests.rs', () => {
    const parentScope = () => box([2, 4, 6])
    const runAttach = (worldAxis: Vec3): Terminal[] => {
        const interp = new Interpreter()
        interp.addRule('R', [{Attach: {world_axis: worldAxis, cases: [{selector: 'Surface', rule: rc('Dormer')}]}}])
        return interp.derive(parentScope(), 'R').terminals
    }
    const newY = (t: Terminal) => quatMulVec3(t.scope.rotation, VEC3_Y)

    // Surface scope orientation
    test('attach_up_aligns_local_y_with_world_up', () => {
        const t = runAttach(VEC3_Y)
        expect(t).toHaveLength(1)
        expect(dist(newY(t[0]), VEC3_Y)).toBeLessThan(1e-9)
    })

    test('attach_down_aligns_local_y_with_world_down', () => {
        const t = runAttach(VEC3_NEG_Y)
        expect(t).toHaveLength(1)
        expect(dist(newY(t[0]), VEC3_NEG_Y)).toBeLessThan(1e-9)
    })

    test('attach_forward_aligns_local_y_with_negative_z', () => {
        expect(dist(newY(runAttach(VEC3_NEG_Z)[0]), VEC3_NEG_Z)).toBeLessThan(1e-9)
    })

    test('attach_back_aligns_local_y_with_positive_z', () => {
        expect(dist(newY(runAttach(VEC3_Z)[0]), VEC3_Z)).toBeLessThan(1e-9)
    })

    test('attach_right_aligns_local_y_with_positive_x', () => {
        expect(dist(newY(runAttach(VEC3_X)[0]), VEC3_X)).toBeLessThan(1e-9)
    })

    test('attach_left_aligns_local_y_with_negative_x', () => {
        expect(dist(newY(runAttach(VEC3_NEG_X)[0]), VEC3_NEG_X)).toBeLessThan(1e-9)
    })

    test('attach_arbitrary_axis_normalizes_internally', () => {
        expect(dist(newY(runAttach([2, 2, 0])[0]), vec3Normalize([2, 2, 0]))).toBeLessThan(1e-9)
    })

    // Surface scope dimensions
    test('attach_surface_inherits_xy_size_and_zero_z', () => {
        // The parent is (2, 4, 6): the surface keeps X and Y, Z drops to 0
        const s = runAttach(VEC3_Y)[0].scope.size
        expect(Math.abs(s[0] - 2)).toBeLessThan(1e-9)
        expect(Math.abs(s[1] - 4)).toBeLessThan(1e-9)
        expect(Math.abs(s[2])).toBeLessThan(1e-9)
    })

    test('attach_surface_origin_matches_parent', () => {
        expect(dist(runAttach(VEC3_Y)[0].scope.position, [0, 0, 0])).toBeLessThan(1e-9)
    })

    // Selector dispatch
    test('attach_with_no_matching_case_emits_nothing', () => {
        // No Surface and no All: nothing matches
        const interp = new Interpreter()
        interp.addRule('R', [{Attach: {world_axis: VEC3_Y, cases: []}}])
        expect(interp.derive(parentScope(), 'R').terminals).toHaveLength(0)
    })

    test('attach_all_selector_falls_through_to_surface', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Attach: {world_axis: VEC3_Y, cases: [{selector: 'All', rule: rc('Dormer')}]}}])
        const model = interp.derive(parentScope(), 'R')
        expect(model.terminals).toHaveLength(1)
        expect(model.terminals[0].mesh_id).toBe('Dormer')
    })

    // Error paths
    test('attach_zero_axis_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Attach: {world_axis: [0, 0, 0], cases: [{selector: 'Surface', rule: rc('X')}]}}])
        expect(errorKind(() => interp.derive(parentScope(), 'R'))).toBe('InvalidAlignTarget')
    })

    test('attach_nan_axis_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Attach: {world_axis: [NaN, 1, 0], cases: [{selector: 'Surface', rule: rc('X')}]}}])
        expect(errorKind(() => interp.derive(parentScope(), 'R'))).toBe('InvalidAlignTarget')
    })

    // Grammar surface
    test('attach_via_grammar_with_named_axis', () => {
        const interp = new Interpreter()
        interp.addRule('R', parseOps('Attach(Up) { Surface: Dormer }'))
        const model = interp.derive(parentScope(), 'R')
        expect(model.terminals).toHaveLength(1)
        expect(model.terminals[0].mesh_id).toBe('Dormer')
    })
})
