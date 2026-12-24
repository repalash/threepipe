/**
 * The tests of symbios-shape 0.5.0 src/interpreter.rs (its `#[cfg(test)] mod tests`), ported one to one: the same
 * cases and expected values, for the TypeScript port (generators/src/lib/grammar/interpreter.ts, comp.ts).
 */
import {describe, expect, test} from 'vitest'
import {
    type Expr, Interpreter, lit, materialNew, quatFromAxisAngle, quatLengthSquared, roofConfigNew, roofSpecFromConfig,
    type ShapeOp, splitSizeAbs, splitSizeFloat, type Vec3, VEC3_NEG_X, VEC3_NEG_Y, VEC3_NEG_Z, VEC3_X, VEC3_Y, VEC3_Z,
    vec3Length, vec3Sub,
} from '../../../generators/src/lib/grammar/index.js'
import {type ResolvedSize, resolveSplitSizes} from '../../../generators/src/lib/grammar/comp.js'
import {box, dist, errorKind, qexpr, rc, rot, scopeUnit, slot} from './helpers.js'

const F64_MAX = Number.MAX_VALUE
const F64_MIN_POSITIVE = 2.2250738585072014e-308

/** Literal-only slot sizes, evaluated, for the resolver tests */
function resolved(slots: ReturnType<typeof slot>[]): ResolvedSize[] {
    return slots.map(s => {
        const sz = s.size
        if ('Absolute' in sz) return {Absolute: (sz.Absolute as {Lit: number}).Lit}
        if ('Relative' in sz) return {Relative: (sz.Relative as {Lit: number}).Lit}
        return {Floating: (sz.Floating as {Lit: number}).Lit}
    })
}

const I = (id: string): ShapeOp => ({I: id})

describe('interpreter.rs tests', () => {
    test('test_resolve_split_absolute', () => {
        const sizes = resolveSplitSizes(resolved([slot(splitSizeAbs(3), 'A'), slot(splitSizeAbs(7), 'B')]), 10)
        expect(Math.abs(sizes[0] - 3)).toBeLessThan(1e-9)
        expect(Math.abs(sizes[1] - 7)).toBeLessThan(1e-9)
    })

    test('test_resolve_split_floating_equal', () => {
        const sizes = resolveSplitSizes(resolved([slot(splitSizeFloat(1), 'A'), slot(splitSizeFloat(1), 'B')]), 10)
        expect(Math.abs(sizes[0] - 5)).toBeLessThan(1e-9)
        expect(Math.abs(sizes[1] - 5)).toBeLessThan(1e-9)
    })

    test('test_resolve_split_mixed', () => {
        const sizes = resolveSplitSizes(resolved([slot(splitSizeAbs(2), 'Base'), slot(splitSizeFloat(1), 'A'), slot(splitSizeFloat(1), 'B')]), 10)
        expect(Math.abs(sizes[0] - 2)).toBeLessThan(1e-9)
        expect(Math.abs(sizes[1] - 4)).toBeLessThan(1e-9)
        expect(Math.abs(sizes[2] - 4)).toBeLessThan(1e-9)
    })

    test('test_resolve_split_overflow_rejected', () => {
        expect(errorKind(() => resolveSplitSizes(resolved([slot(splitSizeAbs(6), 'A'), slot(splitSizeAbs(6), 'B')]), 10))).toBe('SplitOverflow')
    })

    test('test_derive_extrude_then_terminal', () => {
        const interp = new Interpreter()
        interp.addRule('Lot', [{Extrude: lit(10)}, I('Building')])
        const model = interp.derive(scopeUnit(), 'Lot')
        expect(model.terminals).toHaveLength(1)
        expect(model.terminals[0].mesh_id).toBe('Building')
        expect(Math.abs(model.terminals[0].scope.size[1] - 10)).toBeLessThan(1e-9)
    })

    test('test_derive_split_y_three_floors', () => {
        const interp = new Interpreter()
        interp.addRule('Building', [{Split: {axis: 'Y', entries: [
            {Slot: slot(splitSizeAbs(2), 'Ground')}, {Slot: slot(splitSizeFloat(1), 'Upper')}, {Slot: slot(splitSizeAbs(1.5), 'Roof')},
        ], snap: null}}])
        const model = interp.derive(box([10, 10, 10]), 'Building')
        expect(model.terminals).toHaveLength(3)
        expect(Math.abs(model.terminals[0].scope.size[1] - 2)).toBeLessThan(1e-9)
        expect(Math.abs(model.terminals[1].scope.size[1] - 6.5)).toBeLessThan(1e-9)
        expect(Math.abs(model.terminals[2].scope.size[1] - 1.5)).toBeLessThan(1e-9)
    })

    test('test_derive_depth_limit', () => {
        const interp = new Interpreter()
        interp.addRule('A', [{Rule: rc('A')}])
        interp.max_depth = 5
        expect(errorKind(() => interp.derive(scopeUnit(), 'A'))).toBe('DepthLimitExceeded')
    })

    test('test_derive_comp_faces', () => {
        const interp = new Interpreter()
        interp.addRule('Box', [{Comp: {Faces: [
            {selector: 'Top', rule: rc('Roof')}, {selector: 'Side', rule: rc('Wall')}, {selector: 'Bottom', rule: rc('Base')},
        ]}}])
        expect(interp.derive(box([5, 3, 5]), 'Box').terminals).toHaveLength(6)
    })

    test('test_derive_repeat', () => {
        const interp = new Interpreter()
        interp.addRule('Facade', [{Repeat: {axis: 'X', tile_sizes: [lit(2)], rule: rc('Window')}}])
        // 10 / 2 = 5 tiles, each exactly 2 m
        expect(interp.derive(box([10, 4, 0]), 'Facade').terminals).toHaveLength(5)
    })

    test('test_derive_mat_propagates', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Mat: materialNew('Brick')}, I('Wall')])
        expect(interp.derive(scopeUnit(), 'R').terminals[0].material).toEqual(materialNew('Brick'))
    })

    // Issue 1: empty-variants panic
    test('test_empty_variants_discards_shape', () => {
        const interp = new Interpreter()
        // An empty variant list must not panic: the scope is discarded (CGA "delete shape")
        interp.addWeightedRules('Empty', [])
        expect(interp.derive(scopeUnit(), 'Empty').terminals).toHaveLength(0)
    })

    // Issue 1 (review #10): n_tiles INFINITY cast
    test('test_repeat_tiny_tile_size_rejected', () => {
        // total / MIN_POSITIVE overflows to infinity: CapacityOverflow
        const interp = new Interpreter()
        interp.addRule('R', [{Repeat: {axis: 'X', tile_sizes: [lit(F64_MIN_POSITIVE)], rule: rc('Tile')}}])
        expect(errorKind(() => interp.derive(box([1, 1, 1]), 'R'))).toBe('CapacityOverflow')
    })

    // Issue 3 (review #10): Scale multiplication overflow
    test('test_scale_multiply_overflow_to_infinity_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Scale: [lit(1e200), lit(1), lit(1)]}, {Scale: [lit(1e200), lit(1), lit(1)]}, I('Mesh')])
        expect(errorKind(() => interp.derive(box([1, 1, 1]), 'R'))).toBe('InvalidNumericValue')
    })

    test('test_split_absolute_sum_overflow_rejected', () => {
        expect(errorKind(() => resolveSplitSizes(resolved([slot(splitSizeAbs(F64_MAX), 'A'), slot(splitSizeAbs(F64_MAX), 'B')]), F64_MAX))).toBe('InvalidNumericValue')
    })

    // Issue 3: queue capacity accounting
    test('test_repeat_respects_combined_queue_limit', () => {
        // 1e10 / 0.1 = 1e11 tiles, far over MAX_QUEUE
        const interp = new Interpreter()
        interp.addRule('Big', [{Repeat: {axis: 'X', tile_sizes: [lit(1e-1)], rule: rc('Tile')}}])
        expect(errorKind(() => interp.derive(box([1e10, 1, 1]), 'Big'))).toBe('CapacityOverflow')
    })

    // Issue 4: negative scale via API
    test('test_api_negative_scale_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Scale: [lit(-1), lit(1), lit(1)]}, I('Mesh')])
        expect(errorKind(() => interp.derive(scopeUnit(), 'R'))).toBe('InvalidNumericValue')
    })

    test('test_api_zero_scale_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Scale: [lit(0), lit(1), lit(1)]}, I('Mesh')])
        expect(errorKind(() => interp.derive(scopeUnit(), 'R'))).toBe('InvalidNumericValue')
    })

    // Issue 1 (review #14): intermediate product overflow in floating split
    test('test_split_floating_large_remaining_no_overflow', () => {
        // remaining ≈ 1e308, w = 2, total weight 3: 1e308 · (2/3) is finite
        const sizes = resolveSplitSizes(resolved([slot(splitSizeFloat(2), 'A'), slot(splitSizeFloat(1), 'B')]), 1e308)
        expect(Number.isFinite(sizes[0])).toBe(true)
        expect(Number.isFinite(sizes[1])).toBe(true)
        expect(Math.abs(sizes[0] / sizes[1] - 2)).toBeLessThan(1e-6)
    })

    // Issue 5: float_weight_total overflow
    test('test_split_floating_weight_overflow_rejected', () => {
        expect(errorKind(() => resolveSplitSizes(resolved([slot(splitSizeFloat(F64_MAX), 'A'), slot(splitSizeFloat(F64_MAX), 'B')]), 10))).toBe('InvalidNumericValue')
    })

    test('test_stochastic_rule_deterministic_with_seed', () => {
        const interp = new Interpreter()
        interp.addWeightedRules('Facade', [[70, [I('Brick')]], [30, [I('Glass')]]])
        interp.seed = 42
        const m1 = interp.derive(scopeUnit(), 'Facade')
        const m2 = interp.derive(scopeUnit(), 'Facade')
        expect(m1.terminals[0].mesh_id).toBe(m2.terminals[0].mesh_id)
    })

    test('test_face_comp_orientations', () => {
        // Each face's rotation applied to +Z gives its outward normal
        const interp = new Interpreter()
        interp.addRule('Box', [{Comp: {Faces: [{selector: 'All', rule: rc('Face')}]}}])
        const model = interp.derive(box([4, 3, 2]), 'Box')
        expect(model.terminals).toHaveLength(6)
        const normals = model.terminals.map(t => rot(t, VEC3_Z))
        // One terminal in each of the 6 cardinal directions: Bottom, Top, Front, Back, Left, Right
        for (const exp of [VEC3_NEG_Y, VEC3_Y, VEC3_NEG_Z, VEC3_Z, VEC3_NEG_X, VEC3_X]) {
            expect(normals.some(n => dist(n, exp) < 1e-6), `missing normal ${exp}`).toBe(true)
        }
        // face_descs order is Bottom, Top, Front, Back, Left, Right; the origins lie on the parent's faces
        const pos = (i: number) => model.terminals[i].scope.position
        expect(dist(pos(0), [0, 0, 0])).toBeLessThan(1e-6) // Bottom, y = 0
        expect(dist(pos(1), [0, 3, 2])).toBeLessThan(1e-6) // Top, (0, sy, sz)
        expect(dist(pos(2), [4, 0, 0])).toBeLessThan(1e-6) // Front, (sx, 0, 0)
        expect(dist(pos(3), [0, 0, 2])).toBeLessThan(1e-6) // Back, z = sz
        expect(dist(pos(4), [0, 0, 0])).toBeLessThan(1e-6) // Left, x = 0
        expect(dist(pos(5), [4, 0, 2])).toBeLessThan(1e-6) // Right, (sx, 0, sz)
    })

    // Issue 4 (review #14): negative scope size rejected by validate()
    test('test_negative_scope_size_rejected', () => {
        expect(errorKind(() => new Interpreter().derive(box([-1, 1, 1]), 'Anything'))).toBe('InvalidNumericValue')
    })

    test('test_zero_scope_size_accepted', () => {
        // A footprint with Y = 0 is valid; an unknown rule is an implicit terminal
        expect(new Interpreter().derive(box([10, 0, 10]), 'Footprint').terminals).toHaveLength(1)
    })

    // Issue 1 (review #11): unnormalized quaternion in root scope
    test('test_unnormalized_root_quat_rejected', () => {
        expect(errorKind(() => new Interpreter().derive(box([1, 1, 1], [0, 0, 0], [0, 0, 0, 2]), 'Anything'))).toBe('InvalidNumericValue')
    })

    test('test_degenerate_rotate_op_rejected', () => {
        const zero: [Expr, Expr, Expr, Expr] = [lit(0), lit(0), lit(0), lit(0)]
        const interp = new Interpreter()
        interp.addRule('R', [{Rotate: zero}, I('M')])
        expect(errorKind(() => interp.derive(scopeUnit(), 'R'))).toBe('InvalidNumericValue')
    })

    test('test_scaled_rotate_op_normalized', () => {
        // A quaternion of length 2 is normalized, not rejected
        const interp = new Interpreter()
        interp.addRule('R', [{Rotate: qexpr([0, 0, 0, 2])}, I('M')])
        const model = interp.derive(scopeUnit(), 'R')
        expect(model.terminals).toHaveLength(1)
        expect(Math.abs(quatLengthSquared(model.terminals[0].scope.rotation) - 1)).toBeLessThan(1e-9)
    })

    // Issue 2 (review #12): invalid weights in add_weighted_rules
    test('test_nan_weight_rejected', () => {
        expect(errorKind(() => new Interpreter().addWeightedRules('R', [[NaN, [I('M')]]]))).toBe('InvalidNumericValue')
    })

    test('test_infinite_weight_rejected', () => {
        expect(errorKind(() => new Interpreter().addWeightedRules('R', [[Infinity, [I('M')]]]))).toBe('InvalidNumericValue')
    })

    test('test_negative_weight_rejected', () => {
        expect(errorKind(() => new Interpreter().addWeightedRules('R', [[-1, [I('M')]]]))).toBe('InvalidNumericValue')
    })

    // Feature: Align
    test('test_align_y_to_world_up_when_rotated', () => {
        // 90° about Z (Y → −X), then Align(Y, Up) restores Y = +Y
        const interp = new Interpreter()
        interp.addRule('R', [{Rotate: qexpr(quatFromAxisAngle(VEC3_Z, Math.PI / 2))}, {Align: {local_axis: 'Y', target: VEC3_Y}}, I('M')])
        const model = interp.derive(scopeUnit(), 'R')
        expect(model.terminals).toHaveLength(1)
        expect(dist(rot(model.terminals[0], VEC3_Y), VEC3_Y)).toBeLessThan(1e-6)
    })

    test('test_align_already_aligned_is_noop', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Align: {local_axis: 'Y', target: VEC3_Y}}, I('M')])
        const t = interp.derive(scopeUnit(), 'R').terminals[0]
        expect(Math.abs(quatLengthSquared(t.scope.rotation) - 1)).toBeLessThan(1e-9)
        expect(dist(rot(t, VEC3_Y), VEC3_Y)).toBeLessThan(1e-6)
    })

    test('test_align_zero_target_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Align: {local_axis: 'Y', target: [0, 0, 0]}}, I('M')])
        expect(errorKind(() => interp.derive(scopeUnit(), 'R'))).toBe('InvalidAlignTarget')
    })

    // Feature: Offset
    test('test_offset_inset_produces_inside_and_border', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Offset: {distance: lit(-0.5), cases: [{selector: 'Inside', rule: rc('Glass')}, {selector: 'Border', rule: rc('Frame')}]}}])
        const model = interp.derive(box([4, 3, 0]), 'R')
        // 1 Inside + 4 Border strips
        expect(model.terminals).toHaveLength(5)
        // Inside: size (3, 2, 0) at (0.5, 0.5, 0)
        const inside = model.terminals.find(t => t.mesh_id === 'Glass')!
        expect(Math.abs(inside.scope.size[0] - 3)).toBeLessThan(1e-9)
        expect(Math.abs(inside.scope.size[1] - 2)).toBeLessThan(1e-9)
        expect(vec3Length(vec3Sub(inside.scope.position, [0.5, 0.5, 0]))).toBeLessThan(1e-9)
    })

    test('test_offset_too_large_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Offset: {distance: lit(-2), cases: [{selector: 'Inside', rule: rc('A')}]}}]) // 2·2 = 4 > 3 (sy)
        expect(errorKind(() => interp.derive(box([4, 3, 0]), 'R'))).toBe('OffsetTooLarge')
    })

    test('test_offset_positive_distance_is_an_outset', () => {
        // A positive distance grows the face: Inside extends 0.2 past every edge of a 4×3 face
        const interp = new Interpreter()
        interp.addRule('R', [{Offset: {distance: lit(0.2), cases: [{selector: 'Inside', rule: rc('A')}]}}])
        const model = interp.derive(box([4, 3, 0]), 'R')
        expect(model.terminals).toHaveLength(1)
        const t = model.terminals[0]
        expect(Math.abs(t.scope.size[0] - 4.4)).toBeLessThan(1e-9)
        expect(Math.abs(t.scope.size[1] - 3.4)).toBeLessThan(1e-9)
        expect(Math.abs(t.scope.position[0] - -0.2)).toBeLessThan(1e-9)
        expect(Math.abs(t.scope.position[1] - -0.2)).toBeLessThan(1e-9)
        // Zero distance stays rejected
        const i2 = new Interpreter()
        i2.addRule('R', [{Offset: {distance: lit(0), cases: [{selector: 'Inside', rule: rc('A')}]}}])
        expect(errorKind(() => i2.derive(scopeUnit(), 'R'))).toBe('InvalidNumericValue')
    })

    // Feature: Roof
    test('test_roof_shed_produces_one_slope', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Roof: {spec: roofSpecFromConfig(roofConfigNew('Shed', 30)), cases: [{selector: 'Slope', rule: rc('Tiles')}]}}])
        const model = interp.derive(box([10, 5, 8]), 'R')
        expect(model.terminals).toHaveLength(1)
        expect(model.terminals[0].mesh_id).toBe('Tiles')
        // At the base of the roof scope (local Y = 0)
        expect(Math.abs(model.terminals[0].scope.position[1] - 0)).toBeLessThan(1e-6)
    })

    test('test_roof_gable_produces_four_panels', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Roof: {spec: roofSpecFromConfig(roofConfigNew('Gable', 30)), cases: [
            {selector: 'Slope', rule: rc('Tiles')}, {selector: 'GableEnd', rule: rc('Bricks')},
        ]}}])
        const model = interp.derive(box([10, 5, 8]), 'R')
        // 2 slopes + 2 gable ends
        expect(model.terminals).toHaveLength(4)
        expect(model.terminals.filter(t => t.mesh_id === 'Tiles')).toHaveLength(2)
        expect(model.terminals.filter(t => t.mesh_id === 'Bricks')).toHaveLength(2)
    })

    test('test_roof_hip_produces_four_slopes', () => {
        const interp = new Interpreter()
        const c = roofConfigNew('Hip', 45)
        c.overhang = 0.3
        interp.addRule('R', [{Roof: {spec: roofSpecFromConfig(c), cases: [{selector: 'Slope', rule: rc('Tiles')}]}}])
        expect(interp.derive(box([10, 4, 8]), 'R').terminals).toHaveLength(4)
    })

    test('test_roof_pyramid_produces_four_tapered_slopes', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Roof: {spec: roofSpecFromConfig(roofConfigNew('Pyramid', 40)), cases: [{selector: 'Slope', rule: rc('Tiles')}]}}])
        const model = interp.derive(box([6, 3, 6]), 'R')
        expect(model.terminals).toHaveLength(4)
        // Every pyramid panel is a Triangle{peak_offset = 0.5}
        for (const t of model.terminals) {
            const p = t.face_profile
            expect(typeof p !== 'string' && 'Triangle' in p && Math.abs(p.Triangle.peak_offset - 0.5) < 1e-9, JSON.stringify(p)).toBe(true)
        }
    })

    test('test_roof_slope_normals_outward', () => {
        // The four hip slopes' local Z point away from the building: front (0, cos α, −sin α), back (0, cos α, sin α),
        // left (−sin α, cos α, 0), right (sin α, cos α, 0)
        const alpha = 30 * (Math.PI / 180)
        const cosA = Math.cos(alpha), sinA = Math.sin(alpha)
        const interp = new Interpreter()
        interp.addRule('R', [{Roof: {spec: roofSpecFromConfig(roofConfigNew('Hip', 30)), cases: [{selector: 'Slope', rule: rc('S')}]}}])
        const model = interp.derive(box([10, 4, 8]), 'R')
        expect(model.terminals).toHaveLength(4)
        const normals = model.terminals.map(t => rot(t, VEC3_Z))
        const expected: Vec3[] = [[0, cosA, -sinA], [0, cosA, sinA], [-sinA, cosA, 0], [sinA, cosA, 0]]
        for (const exp of expected) expect(normals.some(n => dist(n, exp) < 1e-6), `missing normal ${exp}`).toBe(true)
        // All point upward
        for (const n of normals) expect(n[1]).toBeGreaterThan(0)
    })

    test('test_align_antiparallel_fallback_no_nan', () => {
        // Local Y = −Y (antiparallel to Up), then Align(Y, Up): the 180° fallback gives a unit quaternion
        const interp = new Interpreter()
        interp.addRule('R', [{Rotate: qexpr(quatFromAxisAngle(VEC3_Z, Math.PI))}, {Align: {local_axis: 'Y', target: VEC3_Y}}, I('M')])
        const t = interp.derive(scopeUnit(), 'R').terminals[0]
        expect(dist(rot(t, VEC3_Y), VEC3_Y)).toBeLessThan(1e-6)
        expect(Math.abs(quatLengthSquared(t.scope.rotation) - 1)).toBeLessThan(1e-9)
    })

    test('test_roof_invalid_angle_rejected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Roof: {spec: roofSpecFromConfig(roofConfigNew('Shed', 0)), cases: []}}])
        expect(errorKind(() => interp.derive(scopeUnit(), 'R'))).toBe('InvalidRoofAngle')
    })
})
