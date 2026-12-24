/**
 * symbios-shape 0.5.0 tests/interpreter_tests.rs, ported one to one: the same cases and expected values, for the
 * TypeScript interpreter (generators/src/lib/grammar/interpreter.ts).
 */
import {describe, expect, test} from 'vitest'
import {
    Interpreter, lit, parseOps, roofConfigNew, roofSpecFromConfig, type ShapeOp, splitSizeAbs, splitSizeFloat,
} from '../../../generators/src/lib/grammar/index.js'
import {box, errorKind, rc, slot} from './helpers.js'

const F64_MAX = Number.MAX_VALUE
const I = (id: string): ShapeOp => ({I: id})
const unitScope = () => box([10, 10, 10])

describe('tests/interpreter_tests.rs', () => {
    // Terminal output
    test('single_terminal_direct', () => {
        const interp = new Interpreter()
        interp.addRule('Root', [I('Cube')])
        const model = interp.derive(unitScope(), 'Root')
        expect(model.terminals).toHaveLength(1)
        expect(model.terminals[0].mesh_id).toBe('Cube')
    })

    test('unknown_rule_becomes_implicit_terminal', () => {
        // No rules: "Foo" is a terminal with mesh_id "Foo"
        const model = new Interpreter().derive(unitScope(), 'Foo')
        expect(model.terminals).toHaveLength(1)
        expect(model.terminals[0].mesh_id).toBe('Foo')
    })

    test('empty_ops_produces_no_terminals', () => {
        const interp = new Interpreter()
        interp.addRule('Nil', [])
        expect(interp.derive(unitScope(), 'Nil').terminals).toHaveLength(0)
    })

    // Extrude
    test('extrude_sets_y_size', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Extrude: lit(7.5)}, I('Box')])
        expect(Math.abs(interp.derive(box([10, 0, 10]), 'R').terminals[0].scope.size[1] - 7.5)).toBeLessThan(1e-9)
    })

    test('extrude_on_face_scope_sets_z_size', () => {
        // A face scope (size.z == 0, size.y the height) is pushed out along its normal: z set, y kept
        const interp = new Interpreter()
        interp.addRule('R', [{Extrude: lit(0.2)}, I('Wall')])
        const t = interp.derive(box([4, 3, 0]), 'R').terminals[0]
        expect(Math.abs(t.scope.size[2] - 0.2)).toBeLessThan(1e-9)
        expect(Math.abs(t.scope.size[1] - 3)).toBeLessThan(1e-9)
    })

    // Taper
    test('taper_propagates_to_terminal', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Taper: lit(0.6)}, I('Cone')])
        const p = interp.derive(unitScope(), 'R').terminals[0].face_profile
        expect(typeof p !== 'string' && 'Taper' in p && Math.abs(p.Taper - 0.6) < 1e-9).toBe(true)
    })

    test('no_taper_defaults_to_zero', () => {
        const interp = new Interpreter()
        interp.addRule('R', [I('Box')])
        expect(interp.derive(unitScope(), 'R').terminals[0].face_profile).toBe('Rectangle')
    })

    // Scale
    test('scale_multiplies_size', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Scale: [lit(0.5), lit(2), lit(1)]}, I('S')])
        const s = interp.derive(box([4, 3, 2]), 'R').terminals[0].scope.size
        expect(Math.abs(s[0] - 2)).toBeLessThan(1e-9)
        expect(Math.abs(s[1] - 6)).toBeLessThan(1e-9)
        expect(Math.abs(s[2] - 2)).toBeLessThan(1e-9)
    })

    // Translate
    test('translate_moves_position', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Translate: [lit(1), lit(2), lit(3)]}, I('T')])
        const p = interp.derive(box([1, 1, 1]), 'R').terminals[0].scope.position
        expect(Math.abs(p[0] - 1)).toBeLessThan(1e-9)
        expect(Math.abs(p[1] - 2)).toBeLessThan(1e-9)
        expect(Math.abs(p[2] - 3)).toBeLessThan(1e-9)
    })

    // Split
    test('split_y_positions_are_sequential', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Split: {axis: 'Y', entries: [
            {Slot: slot(splitSizeAbs(3), 'A')}, {Slot: slot(splitSizeAbs(4), 'B')}, {Slot: slot(splitSizeAbs(3), 'C')},
        ], snap: null}}])
        const t = interp.derive(box([10, 10, 10]), 'R').terminals
        expect(t).toHaveLength(3)
        expect(Math.abs(t[0].scope.position[1] - 0)).toBeLessThan(1e-9)
        expect(Math.abs(t[1].scope.position[1] - 3)).toBeLessThan(1e-9)
        expect(Math.abs(t[2].scope.position[1] - 7)).toBeLessThan(1e-9)
        expect(Math.abs(t[0].scope.size[1] - 3)).toBeLessThan(1e-9)
        expect(Math.abs(t[1].scope.size[1] - 4)).toBeLessThan(1e-9)
        expect(Math.abs(t[2].scope.size[1] - 3)).toBeLessThan(1e-9)
    })

    test('split_floating_fills_remainder', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Split: {axis: 'Y', entries: [
            {Slot: slot(splitSizeAbs(2), 'Base')}, {Slot: slot(splitSizeFloat(3), 'Mid')}, {Slot: slot(splitSizeFloat(1), 'Top')},
        ], snap: null}}])
        const t = interp.derive(box([10, 10, 10]), 'R').terminals
        // 8 left after the absolute 2; 3:1 → 6 and 2
        expect(Math.abs(t[0].scope.size[1] - 2)).toBeLessThan(1e-9)
        expect(Math.abs(t[1].scope.size[1] - 6)).toBeLessThan(1e-9)
        expect(Math.abs(t[2].scope.size[1] - 2)).toBeLessThan(1e-9)
    })

    test('split_x_widths_correct', () => {
        // "Facade", not a slot name ("L", "R")
        const interp = new Interpreter()
        interp.addRule('Facade', [{Split: {axis: 'X', entries: [{Slot: slot(splitSizeFloat(1), 'L')}, {Slot: slot(splitSizeFloat(1), 'R')}], snap: null}}])
        const t = interp.derive(box([6, 4, 4]), 'Facade').terminals
        expect(Math.abs(t[0].scope.size[0] - 3)).toBeLessThan(1e-9)
        expect(Math.abs(t[1].scope.size[0] - 3)).toBeLessThan(1e-9)
        expect(Math.abs(t[1].scope.position[0] - 3)).toBeLessThan(1e-9)
    })

    // Repeat
    const repeat = (sizes: number[], rule: string): ShapeOp => ({Repeat: {axis: 'X', tile_sizes: sizes.map(lit), rule: rc(rule)}})

    test('repeat_tile_count_and_sizes', () => {
        const interp = new Interpreter()
        interp.addRule('R', [repeat([2], 'W')])
        const t = interp.derive(box([7, 3, 1]), 'R').terminals
        // floor(7/2) = 3 tiles, stretched to 7/3
        expect(t).toHaveLength(3)
        const actual = 7 / 3
        expect(Math.abs(t[0].scope.size[0] - actual)).toBeLessThan(1e-9)
        expect(Math.abs(t[2].scope.position[0] - 2 * actual)).toBeLessThan(1e-9)
    })

    test('repeat_zero_tiles_when_scope_too_small', () => {
        const interp = new Interpreter()
        interp.addRule('R', [repeat([5], 'W')])
        expect(interp.derive(box([4, 3, 1]), 'R').terminals).toHaveLength(0)
    })

    test('repeat_pattern_list_cycles_and_preserves_ratios', () => {
        // [2, 1.5, 3] (6.5) on 13: two whole cycles, an exact fit
        const interp = new Interpreter()
        interp.addRule('R', [repeat([2, 1.5, 3], 'Bay')])
        const t = interp.derive(box([13, 1, 1]), 'R').terminals
        expect(t).toHaveLength(6)
        const s = t.map(x => x.scope.size[0])
        for (const [i, v] of [2, 1.5, 3, 2, 1.5, 3].entries()) expect(Math.abs(s[i] - v)).toBeLessThan(1e-9)
        // Contiguous, no gap
        const p = t.map(x => x.scope.position[0])
        expect(Math.abs(p[1] - 2)).toBeLessThan(1e-9)
        expect(Math.abs(p[2] - 3.5)).toBeLessThan(1e-9)
        expect(Math.abs(p[5] - 10)).toBeLessThan(1e-9)
    })

    test('repeat_pattern_list_stretches_proportionally', () => {
        // [2, 1.5, 3] on 14: 6 tiles, scaled by 14/13
        const interp = new Interpreter()
        interp.addRule('R', [repeat([2, 1.5, 3], 'Bay')])
        const t = interp.derive(box([14, 1, 1]), 'R').terminals
        expect(t).toHaveLength(6)
        const scale = 14 / 13
        const s = t.map(x => x.scope.size[0])
        expect(Math.abs(s[0] - 2 * scale)).toBeLessThan(1e-9)
        expect(Math.abs(s[1] - 1.5 * scale)).toBeLessThan(1e-9)
        expect(Math.abs(s[2] - 3 * scale)).toBeLessThan(1e-9)
        expect(Math.abs(s.reduce((a, b) => a + b, -0) - 14)).toBeLessThan(1e-9)
    })

    test('repeat_pattern_list_partial_cycle_at_end', () => {
        // [2, 1.5, 3] on 9: 2 + 1.5 + 3 + 2 = 8.5 fits, + 1.5 does not; 4 tiles scaled by 9/8.5
        const interp = new Interpreter()
        interp.addRule('R', [repeat([2, 1.5, 3], 'Bay')])
        const t = interp.derive(box([9, 1, 1]), 'R').terminals
        expect(t).toHaveLength(4)
        const scale = 9 / 8.5
        const s = t.map(x => x.scope.size[0])
        expect(Math.abs(s[0] - 2 * scale)).toBeLessThan(1e-9)
        expect(Math.abs(s[3] - 2 * scale)).toBeLessThan(1e-9)
        expect(Math.abs(s.reduce((a, b) => a + b, -0) - 9)).toBeLessThan(1e-9)
    })

    // Comp
    test('comp_faces_emits_six_terminals', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Comp: {Faces: [{selector: 'All', rule: rc('Face')}]}}])
        expect(interp.derive(unitScope(), 'R').terminals).toHaveLength(6)
    })

    test('comp_faces_top_rule_selected', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Comp: {Faces: [{selector: 'Top', rule: rc('Roof')}, {selector: 'All', rule: rc('Wall')}]}}])
        const model = interp.derive(unitScope(), 'R')
        // Top → Roof, the others → Wall
        expect(model.terminals.filter(t => t.mesh_id === 'Roof')).toHaveLength(1)
        expect(model.terminals.filter(t => t.mesh_id === 'Wall')).toHaveLength(5)
    })

    test('comp_faces_side_matches_four_walls', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Comp: {Faces: [
            {selector: 'Top', rule: rc('Top')}, {selector: 'Bottom', rule: rc('Bot')}, {selector: 'Side', rule: rc('Side')},
        ]}}])
        expect(interp.derive(unitScope(), 'R').terminals.filter(t => t.mesh_id === 'Side')).toHaveLength(4)
    })

    test('comp_faces_unmapped_face_skipped', () => {
        // Only Top mapped: the bottom and the sides have no rule
        const interp = new Interpreter()
        interp.addRule('R', [{Comp: {Faces: [{selector: 'Top', rule: rc('Roof')}]}}])
        expect(interp.derive(unitScope(), 'R').terminals).toHaveLength(1)
    })

    // Rule delegation
    test('rule_delegates_to_subrule', () => {
        const interp = new Interpreter()
        interp.addRule('A', [{Rule: rc('B')}])
        interp.addRule('B', [I('Leaf')])
        const model = interp.derive(unitScope(), 'A')
        expect(model.terminals).toHaveLength(1)
        expect(model.terminals[0].mesh_id).toBe('Leaf')
    })

    // Safety limits
    test('depth_limit_enforced', () => {
        const interp = new Interpreter()
        interp.addRule('A', [{Rule: rc('A')}])
        interp.max_depth = 10
        expect(errorKind(() => interp.derive(unitScope(), 'A'))).toBe('DepthLimitExceeded')
    })

    test('terminal_limit_enforced', () => {
        // 100 tiles, capped at 5 terminals
        const interp = new Interpreter()
        interp.addRule('R', [repeat([1], 'T')])
        interp.max_terminals = 5
        expect(errorKind(() => interp.derive(box([100, 1, 1]), 'R'))).toBe('CapacityOverflow')
    })

    test('invalid_scope_rejected', () => {
        expect(errorKind(() => new Interpreter().derive(box([1, 1, 1], [NaN, 0, 0]), 'R'))).toBe('InvalidNumericValue')
    })

    // Parser + interpreter round trip
    test('parse_and_derive_building', () => {
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Extrude(12) Split(Y) { 3: Ground | ~1: Upper | 2: Roof }'))
        interp.addRule('Ground', parseOps('I("GroundFloor")'))
        interp.addRule('Upper', parseOps('I("Floor")'))
        interp.addRule('Roof', parseOps('Taper(0.8) I("Roof")'))
        const model = interp.derive(box([10, 0, 10]), 'Lot')
        expect(model.terminals).toHaveLength(3)
        expect(model.terminals[0].mesh_id).toBe('GroundFloor')
        expect(Math.abs(model.terminals[0].scope.size[1] - 3)).toBeLessThan(1e-9)
        expect(model.terminals[2].mesh_id).toBe('Roof')
        const p = model.terminals[2].face_profile
        expect(typeof p !== 'string' && 'Taper' in p && Math.abs(p.Taper - 0.8) < 1e-9).toBe(true)
    })

    // Infinity / NaN propagation guards
    test('translate_overflow_to_infinity_rejected', () => {
        // MAX + MAX = Infinity, caught
        const interp = new Interpreter()
        interp.addRule('R', [{Translate: [lit(F64_MAX), lit(0), lit(0)]}, {Translate: [lit(F64_MAX), lit(0), lit(0)]}, I('Leaf')])
        expect(errorKind(() => interp.derive(unitScope(), 'R'))).toBe('InvalidNumericValue')
    })

    test('align_large_target_length_sq_overflow_rejected', () => {
        // (1e200, 1e200, 1e200): finite components, length² = Infinity
        const interp = new Interpreter()
        interp.addRule('R', [{Align: {local_axis: 'Y', target: [1e200, 1e200, 1e200]}}, I('Leaf')])
        expect(errorKind(() => interp.derive(unitScope(), 'R'))).toBe('InvalidAlignTarget')
    })

    test('roof_trig_overflow_large_scope_rejected', () => {
        // 89° and sz = 1e307: (sz/2) / cos(89°) overflows to Infinity
        const interp = new Interpreter()
        interp.addRule('R', [{Roof: {spec: roofSpecFromConfig(roofConfigNew('Gable', 89)), cases: [{selector: 'Slope', rule: rc('Tiles')}]}}])
        expect(errorKind(() => interp.derive(box([10, 0, 1e307]), 'R'))).toBe('InvalidNumericValue')
    })

    test('roof_large_overhang_overflow_rejected', () => {
        // overhang = MAX · 0.9: / cos(45°) overflows
        const interp = new Interpreter()
        const c = roofConfigNew('Pyramid', 45)
        c.overhang = F64_MAX * 0.9
        interp.addRule('R', [{Roof: {spec: roofSpecFromConfig(c), cases: [{selector: 'Slope', rule: rc('Tiles')}]}}])
        expect(errorKind(() => interp.derive(unitScope(), 'R'))).toBe('InvalidNumericValue')
    })

    test('repeat_non_finite_total_rejected', () => {
        // An infinite X size fails validate() first, which is fine: the guard fires
        const interp = new Interpreter()
        interp.addRule('R', [repeat([1], 'Leaf')])
        expect(() => interp.derive(box([Infinity, 1, 1]), 'R')).toThrow()
    })

    test('offset_nan_scope_size_rejected', () => {
        // validate() catches the NaN size before Offset: an error either way
        const interp = new Interpreter()
        interp.addRule('R', [{Offset: {distance: lit(-0.2), cases: [{selector: 'Inside', rule: rc('Leaf')}]}}])
        expect(() => interp.derive(box([NaN, 1, 1]), 'R')).toThrow()
    })
})

describe('not upstream: the bound on Repeat\'s packing', () => {
    // interpreter.rs's Repeat counts floor(total / min) tiles in its capacity check, but packs up to total + 1e-12:
    // with tiles below 1e-12 that is ~1e11 here, which upstream packs until its allocation fails; the port ends it
    // with CapacityOverflow past MAX_QUEUE + 1 tiles, the error upstream's queue would give
    test('tiles far below the 1e-12 slack: CapacityOverflow, at once', () => {
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Size(0.00000000000000000001, 1, 1) Repeat(X, 0.00000000000000000000001) { Leaf }'))
        const t = Date.now()
        expect(errorKind(() => interp.derive(box([1, 0, 1]), 'Lot'))).toBe('CapacityOverflow')
        expect(Date.now() - t).toBeLessThan(2000)
    })

    test('within the bound, as upstream: the slack packs one tile more than floor(total / tile)', () => {
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Size(3 - 0.0000000000001, 1, 1) Repeat(X, 1) { Leaf }'))
        expect(interp.derive(box([1, 0, 1]), 'Lot').terminals.length).toBe(3)
    })
})
