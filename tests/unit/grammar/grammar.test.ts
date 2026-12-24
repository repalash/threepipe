/**
 * The tests of symbios-shape 0.5.0 src/grammar.rs (its `#[cfg(test)] mod tests`) and tests/grammar_tests.rs, ported
 * one to one: the same cases and expected values, for the TypeScript port (generators/src/lib/grammar/grammar.ts).
 */
import {describe, expect, test} from 'vitest'
import {
    exprAsLit, type GrammarRule, grammarRuleOps, isShapeError, lit, materialNew, materialWithDensity, MAX_VARIANTS,
    parseOps, parseRule, ruleCallIs, ruleCallNew, ruleVariantWeight, type ShapeOp, ShapeError, splitEntryAsSlot,
    splitSizeAbs, splitSizeFloat, splitSizeRel, vec3Length, vec3Sub,
} from '../../../generators/src/lib/grammar/index.js'

/** The data of an op of variant `key` (a test failure for another variant) */
function as<K extends string>(op: ShapeOp, key: K): Extract<ShapeOp, Record<K, unknown>>[K] {
    if (typeof op === 'string' || !(key in op)) throw new Error(`expected ${key}, got ${JSON.stringify(op)}`)
    return (op as Record<K, never>)[key]
}

function weight(rule: GrammarRule, i: number): number {
    return ruleVariantWeight(rule.variants[i])!
}

function errorKind(f: () => unknown): string {
    try {
        f()
    } catch (e) {
        if (isShapeError(e)) return e.kind
        throw e
    }
    throw new Error('expected a ShapeError')
}

describe('grammar.rs tests', () => {
    test('test_parse_extrude', () => {
        const ops = parseOps('Extrude(10)')
        expect(ops).toHaveLength(1)
        expect(ops[0]).toEqual({Extrude: lit(10)})
    })

    test('test_parse_taper', () => {
        expect(parseOps('Taper(0.5)')[0]).toEqual({Taper: lit(0.5)})
    })

    test('test_parse_split_y', () => {
        const ops = parseOps('Split(Y) { ~1.0: Floor | ~1.0: Floor | 2.0: Roof }')
        expect(ops).toHaveLength(1)
        const {axis, entries} = as(ops[0], 'Split')
        const slots = entries.map(splitEntryAsSlot).filter(s => s !== undefined)
        expect(axis).toBe('Y')
        expect(slots).toHaveLength(3)
        expect(slots[0].size).toEqual(splitSizeFloat(1))
        expect(ruleCallIs(slots[0].rule, 'Floor')).toBe(true)
        expect(slots[2].size).toEqual(splitSizeAbs(2))
        expect(ruleCallIs(slots[2].rule, 'Roof')).toBe(true)
    })

    test('test_parse_split_relative', () => {
        const {entries} = as(parseOps('Split(X) { \'0.3: Left | \'0.7: Right }')[0], 'Split')
        const slots = entries.map(splitEntryAsSlot).filter(s => s !== undefined)
        expect(slots[0].size).toEqual(splitSizeRel(0.3))
        expect(slots[1].size).toEqual(splitSizeRel(0.7))
    })

    test('test_parse_comp_faces', () => {
        const ops = parseOps('Comp(Faces) { Top: Roof | Side: Facade | Bottom: Foundation }')
        expect(ops).toHaveLength(1)
        const target = as(ops[0], 'Comp')
        if (!('Faces' in target)) throw new Error('expected Comp(Faces)')
        expect(target.Faces).toHaveLength(3)
        expect(target.Faces[0].selector).toBe('Top')
        expect(ruleCallIs(target.Faces[0].rule, 'Roof')).toBe(true)
    })

    test('test_parse_instance', () => {
        expect(parseOps('I("Window")')[0]).toEqual({I: 'Window'})
    })

    test('test_parse_mat', () => {
        expect(parseOps('Mat("Brick")')[0]).toEqual({Mat: materialNew('Brick')})
        expect(parseOps('Mat(Stone)')[0]).toEqual({Mat: materialNew('Stone')})
    })

    test('test_parse_mat_with_density', () => {
        expect(parseOps('Mat("Brick", 1800)')[0]).toEqual({Mat: materialWithDensity('Brick', 1800)})
    })

    test('test_parse_mat_zero_density_rejected', () => {
        expect(() => parseOps('Mat(Stone, 0)')).toThrow(ShapeError)
    })

    test('test_parse_mat_negative_density_rejected', () => {
        expect(() => parseOps('Mat(Stone, -5)')).toThrow(ShapeError)
    })

    test('test_parse_rule_ref', () => {
        expect(parseOps('Floor')[0]).toEqual({Rule: ruleCallNew('Floor')})
    })

    test('test_parse_multiple_ops', () => {
        expect(parseOps('Extrude(10) Split(Y) { 2.0: Ground | ~1.0: Upper | 3.0: Roof }')).toHaveLength(2)
    })

    test('test_parse_grammar_rule_deterministic', () => {
        const rule = parseRule('Lot --> Extrude(10) Split(Y) { ~1: Floor | 2: Roof }')
        expect(rule.name).toBe('Lot')
        expect(rule.variants).toHaveLength(1)
        expect(Math.abs(weight(rule, 0) - 1)).toBeLessThan(1e-9)
        expect(rule.variants[0].ops).toHaveLength(2)
    })

    test('test_parse_grammar_rule_stochastic', () => {
        const rule = parseRule('Facade --> 70% BrickWall | 30% GlassCurtain')
        expect(rule.name).toBe('Facade')
        expect(rule.variants).toHaveLength(2)
        expect(Math.abs(weight(rule, 0) - 0.70)).toBeLessThan(1e-9)
        expect(rule.variants[0].ops).toEqual([{Rule: ruleCallNew('BrickWall')}])
        expect(Math.abs(weight(rule, 1) - 0.30)).toBeLessThan(1e-9)
        expect(rule.variants[1].ops).toEqual([{Rule: ruleCallNew('GlassCurtain')}])
    })

    test('test_parse_stochastic_with_complex_ops', () => {
        // `|` inside braces must not split the alternative
        const rule = parseRule('R --> 50% Split(X) { ~1: A | ~1: B } | 50% I(Solid)')
        expect(rule.variants).toHaveLength(2)
        expect(rule.variants[0].ops).toHaveLength(1) // the Split op
        expect(rule.variants[1].ops).toHaveLength(1) // I(Solid)
    })

    test('test_extrude_zero_rejected', () => {
        expect(() => parseOps('Extrude(0)')).toThrow(ShapeError)
    })

    test('test_taper_out_of_range_rejected', () => {
        expect(() => parseOps('Taper(1.5)')).toThrow(ShapeError)
    })

    test('test_comments_ignored', () => {
        expect(parseOps('// comment\nExtrude(5) /* block */ Taper(0.2)')).toHaveLength(2)
    })

    // Issue 5 (review #10): GrammarRule::ops() safe on empty variants
    test('test_grammar_rule_ops_empty_variants_returns_empty', () => {
        const rule: GrammarRule = {name: 'Empty', params: [], variants: []}
        expect(grammarRuleOps(rule)).toEqual([])
    })

    // Issue 2: quaternion overflow bypass
    test('test_rotate_overflow_components_rejected', () => {
        // Each component is finite, but squaring overflows to infinity: the len_sq check must reject it
        expect(() => parseOps('Rotate(1e160, 0, 0, 0)')).toThrow(ShapeError)
        expect(() => parseOps('Rotate(1, 1e200, 0, 0)')).toThrow(ShapeError)
    })

    // Issue 1: split_top_level_pipe must ignore `|` inside quoted strings
    test('test_pipe_in_quoted_mesh_id_not_split', () => {
        const rule = parseRule('Lot --> I("Wall|Door")')
        expect(rule.variants).toHaveLength(1)
        expect(rule.variants[0].ops).toEqual([{I: 'Wall|Door'}])
    })

    test('test_block_comment_with_brace_does_not_confuse_depth', () => {
        // `/* { */` must not raise the brace depth, so the top-level `|` is still found
        const rule = parseRule('Facade --> 50% Extrude(10) /* { */ | 50% I(Solid)')
        expect(rule.variants).toHaveLength(2)
        expect(Math.abs(weight(rule, 0) - 0.50)).toBeLessThan(1e-9)
        expect(Math.abs(weight(rule, 1) - 0.50)).toBeLessThan(1e-9)
    })

    // Issue 2: unreachable ops after a terminal or branching op are rejected
    test('test_ops_after_instance_rejected', () => {
        expect(() => parseOps('I("Wall") Scale(2, 2, 2)')).toThrow(ShapeError)
    })

    test('test_ops_after_rule_ref_rejected', () => {
        expect(() => parseOps('Floor Scale(2, 2, 2)')).toThrow(ShapeError)
    })

    test('test_ops_after_split_rejected', () => {
        expect(() => parseOps('Split(Y) { ~1: A | ~1: B } Scale(1, 2, 1)')).toThrow(ShapeError)
    })

    // Issue 3 (review #14): MAX_VARIANTS cap in stochastic rule parsing
    test('test_too_many_variants_rejected', () => {
        const variants = Array.from({length: MAX_VARIANTS + 1}, (_, i) => `1% I(M${i})`)
        expect(errorKind(() => parseRule(`R --> ${variants.join(' | ')}`))).toBe('CapacityOverflow')
    })

    test('test_max_variants_boundary_accepted', () => {
        const variants = Array.from({length: MAX_VARIANTS}, (_, i) => `1% I(M${i})`)
        expect(parseRule(`R --> ${variants.join(' | ')}`).variants).toHaveLength(MAX_VARIANTS)
    })

    // Issue 2 (review #14): cut prevents backtracking on malformed op args
    test('test_translate_wrong_arg_count_rejected', () => {
        // Without cut, "Translate" would backtrack to a rule reference and give a misleading "unreachable
        // operations" error; with it, it fails as soon as the keyword is consumed
        expect(() => parseOps('Translate(1.0, 2.0)')).toThrow(ShapeError)
    })

    test('test_extrude_missing_arg_rejected', () => {
        expect(() => parseOps('Extrude()')).toThrow(ShapeError)
    })

    test('test_split_missing_brace_rejected', () => {
        // "Split(Y)" without a body is a fatal parse error, not a rule reference
        expect(() => parseOps('Split(Y)')).toThrow(ShapeError)
    })

    // Issue 3: single-variant stochastic rule (100% prefix)
    test('test_single_variant_with_weight_prefix', () => {
        const rule = parseRule('Lot --> 100% Extrude(10)')
        expect(rule.variants).toHaveLength(1)
        expect(Math.abs(weight(rule, 0) - 1)).toBeLessThan(1e-9)
        expect(rule.variants[0].ops).toEqual([{Extrude: lit(10)}])
    })

    // Issue 5: non-positive scale values are rejected
    test('test_scale_negative_rejected', () => {
        expect(() => parseOps('Scale(-1, 1, 1)')).toThrow(ShapeError)
    })

    test('test_scale_zero_rejected', () => {
        expect(() => parseOps('Scale(0, 1, 1)')).toThrow(ShapeError)
    })

    test('test_scale_positive_accepted', () => {
        expect(parseOps('Scale(0.5, 2, 1)')).toHaveLength(1)
    })

    // Feature: Align
    test('test_parse_align_basic', () => {
        const ops = parseOps('Align(Y, Up)')
        expect(ops).toHaveLength(1)
        const {local_axis, target} = as(ops[0], 'Align')
        expect(local_axis).toBe('Y')
        expect(vec3Length(vec3Sub(target, [0, 1, 0]))).toBeLessThan(1e-9)
    })

    test('test_parse_align_world_prefix', () => {
        const {local_axis, target} = as(parseOps('Align(Z, World.Forward)')[0], 'Align')
        expect(local_axis).toBe('Z')
        expect(vec3Length(vec3Sub(target, [0, 0, -1]))).toBeLessThan(1e-9)
    })

    test('test_parse_align_unknown_target_rejected', () => {
        expect(() => parseOps('Align(Y, Sideways)')).toThrow(ShapeError)
    })

    // Feature: Offset
    test('test_parse_offset_basic', () => {
        const ops = parseOps('Offset(-0.2) { Inside: Glass | Border: Frame }')
        expect(ops).toHaveLength(1)
        const {distance, cases} = as(ops[0], 'Offset')
        expect(Math.abs(exprAsLit(distance)! - -0.2)).toBeLessThan(1e-9)
        expect(cases).toHaveLength(2)
        expect(cases[0].selector).toBe('Inside')
        expect(ruleCallIs(cases[0].rule, 'Glass')).toBe(true)
        expect(cases[1].selector).toBe('Border')
        expect(ruleCallIs(cases[1].rule, 'Frame')).toBe(true)
    })

    test('test_parse_offset_is_terminating', () => {
        expect(() => parseOps('Offset(-0.1) { Inside: A } Scale(1, 2, 1)')).toThrow(ShapeError)
    })

    // Feature: Roof
    test('test_parse_roof_gable_no_overhang', () => {
        const ops = parseOps('Roof(Gable, 30) { Slope: Tiles | GableEnd: Bricks }')
        expect(ops).toHaveLength(1)
        const {spec, cases} = as(ops[0], 'Roof')
        expect(spec.roof_type).toBe('Gable')
        expect(Math.abs(exprAsLit(spec.pitch)! - 30)).toBeLessThan(1e-9)
        expect(Math.abs(exprAsLit(spec.overhang)!)).toBeLessThan(1e-9)
        expect(cases).toHaveLength(2)
        expect(cases[0].selector).toBe('Slope')
        expect(cases[1].selector).toBe('GableEnd')
    })

    test('test_parse_roof_hip_with_overhang', () => {
        const {spec} = as(parseOps('Roof(Hip, 45, 0.5) { Slope: Tiles }')[0], 'Roof')
        expect(spec.roof_type).toBe('Hip')
        expect(Math.abs(exprAsLit(spec.pitch)! - 45)).toBeLessThan(1e-9)
        expect(Math.abs(exprAsLit(spec.overhang)! - 0.5)).toBeLessThan(1e-9)
    })

    test('test_parse_roof_angle_out_of_range_rejected', () => {
        expect(() => parseOps('Roof(Gable, 0) { Slope: Tiles }')).toThrow(ShapeError)
        expect(() => parseOps('Roof(Gable, 90) { Slope: Tiles }')).toThrow(ShapeError)
    })

    test('test_parse_roof_is_terminating', () => {
        expect(() => parseOps('Roof(Shed, 30) { Slope: Tiles } Scale(1, 2, 1)')).toThrow(ShapeError)
    })
})

describe('tests/grammar_tests.rs', () => {
    // Extrude
    test('parse_extrude_integer', () => {
        expect(parseOps('Extrude(5)')).toEqual([{Extrude: lit(5)}])
    })

    test('parse_extrude_float', () => {
        expect(parseOps('Extrude(3.75)')).toEqual([{Extrude: lit(3.75)}])
    })

    test('parse_extrude_zero_rejected', () => {
        expect(() => parseOps('Extrude(0)')).toThrow(ShapeError)
    })

    test('parse_extrude_negative_rejected', () => {
        expect(() => parseOps('Extrude(-1)')).toThrow(ShapeError)
    })

    // Taper
    test('parse_taper_boundary_values', () => {
        expect(() => parseOps('Taper(0.0)')).not.toThrow()
        expect(() => parseOps('Taper(1.0)')).not.toThrow()
    })

    test('parse_taper_out_of_range', () => {
        expect(() => parseOps('Taper(1.1)')).toThrow(ShapeError)
        expect(() => parseOps('Taper(-0.1)')).toThrow(ShapeError)
    })

    // Split
    test('parse_split_x_absolute', () => {
        const {axis, entries} = as(parseOps('Split(X) { 3.0: Left | 7.0: Right }')[0], 'Split')
        const slots = entries.map(splitEntryAsSlot).filter(s => s !== undefined)
        expect(axis).toBe('X')
        expect(slots[0].size).toEqual(splitSizeAbs(3))
        expect(ruleCallIs(slots[0].rule, 'Left')).toBe(true)
        expect(slots[1].size).toEqual(splitSizeAbs(7))
        expect(ruleCallIs(slots[1].rule, 'Right')).toBe(true)
    })

    test('parse_split_z_floating', () => {
        const {axis, entries} = as(parseOps('Split(Z) { ~2.0: Front | ~1.0: Back }')[0], 'Split')
        const slots = entries.map(splitEntryAsSlot).filter(s => s !== undefined)
        expect(axis).toBe('Z')
        expect(slots[0].size).toEqual(splitSizeFloat(2))
        expect(slots[1].size).toEqual(splitSizeFloat(1))
    })

    test('parse_split_relative_sizes', () => {
        const {entries} = as(parseOps('Split(Y) { \'0.25: A | \'0.75: B }')[0], 'Split')
        const slots = entries.map(splitEntryAsSlot).filter(s => s !== undefined)
        expect(slots[0].size).toEqual(splitSizeRel(0.25))
        expect(slots[1].size).toEqual(splitSizeRel(0.75))
    })

    test('parse_split_trailing_pipe_allowed', () => {
        // A trailing `|` is not a parse error
        expect(() => parseOps('Split(Y) { ~1: A | ~1: B | }')).not.toThrow()
    })

    test('parse_split_quoted_rule_name', () => {
        const {entries} = as(parseOps('Split(Y) { 3.0: "Ground Floor" | ~1.0: Upper }')[0], 'Split')
        const slots = entries.map(splitEntryAsSlot).filter(s => s !== undefined)
        expect(ruleCallIs(slots[0].rule, 'Ground Floor')).toBe(true)
    })

    // Repeat
    test('parse_repeat_x', () => {
        expect(parseOps('Repeat(X, 2.5) { Window }')[0]).toEqual({Repeat: {axis: 'X', tile_sizes: [lit(2.5)], rule: ruleCallNew('Window')}})
    })

    test('parse_repeat_zero_tile_rejected', () => {
        expect(() => parseOps('Repeat(Y, 0) { Floor }')).toThrow(ShapeError)
    })

    test('parse_repeat_tile_size_list', () => {
        expect(parseOps('Repeat(X, [2, 1.5, 3]) { Window }')[0]).toEqual({
            Repeat: {axis: 'X', tile_sizes: [lit(2), lit(1.5), lit(3)], rule: ruleCallNew('Window')},
        })
    })

    test('parse_repeat_single_element_list', () => {
        expect(parseOps('Repeat(Y, [4.0]) { Floor }')[0]).toEqual({Repeat: {axis: 'Y', tile_sizes: [lit(4)], rule: ruleCallNew('Floor')}})
    })

    test('parse_repeat_empty_list_rejected', () => {
        expect(() => parseOps('Repeat(X, []) { Window }')).toThrow(ShapeError)
    })

    test('parse_repeat_list_with_zero_rejected', () => {
        expect(() => parseOps('Repeat(X, [2, 0, 3]) { Window }')).toThrow(ShapeError)
    })

    test('parse_repeat_list_with_negative_rejected', () => {
        expect(() => parseOps('Repeat(X, [2, -1, 3]) { Window }')).toThrow(ShapeError)
    })

    // Comp
    test('parse_comp_faces_all_six', () => {
        const target = as(parseOps('Comp(Faces) { Top: Roof | Bottom: Base | Front: Wall | Back: Wall | Left: Wall | Right: Wall }')[0], 'Comp')
        if (!('Faces' in target)) throw new Error('expected Comp(Faces)')
        expect(target.Faces).toHaveLength(6)
        expect(target.Faces[0].selector).toBe('Top')
        expect(ruleCallIs(target.Faces[0].rule, 'Roof')).toBe(true)
    })

    test('parse_comp_faces_side_shorthand', () => {
        const target = as(parseOps('Comp(Faces) { Top: Roof | Side: Facade }')[0], 'Comp')
        if (!('Faces' in target)) throw new Error('expected Comp(Faces)')
        expect(target.Faces[1].selector).toBe('Side')
        expect(ruleCallIs(target.Faces[1].rule, 'Facade')).toBe(true)
    })

    test('parse_comp_unknown_selector_rejected', () => {
        expect(() => parseOps('Comp(Faces) { Banana: Roof }')).toThrow(ShapeError)
    })

    // I (instance)
    test('parse_instance_quoted', () => {
        expect(parseOps('I("PillarMesh")')[0]).toEqual({I: 'PillarMesh'})
    })

    test('parse_instance_unquoted', () => {
        expect(parseOps('I(Window)')[0]).toEqual({I: 'Window'})
    })

    // Rule reference
    test('parse_rule_ref_simple', () => {
        expect(parseOps('Facade')[0]).toEqual({Rule: ruleCallNew('Facade')})
    })

    // Named grammar rule
    test('parse_named_rule_round_trip', () => {
        const rule = parseRule('Lot --> Extrude(10) Split(Y) { ~1: Floor | 2: Roof }')
        expect(rule.name).toBe('Lot')
        expect(grammarRuleOps(rule)).toHaveLength(2)
        expect(grammarRuleOps(rule)[0]).toEqual({Extrude: lit(10)})
    })

    // Multi-op sequences
    test('parse_transform_chain', () => {
        expect(parseOps('Extrude(5) Scale(1.0, 0.9, 1.0) Taper(0.5)')).toHaveLength(3)
    })

    test('parse_empty_input', () => {
        expect(parseOps('')).toEqual([])
    })

    test('parse_whitespace_only', () => {
        expect(parseOps('   \n\t  ')).toEqual([])
    })

    test('parse_block_comment_between_ops', () => {
        expect(parseOps('Extrude(8) /* sets height */ I("Mass")')).toHaveLength(2)
    })
})
