/**
 * symbios-shape 0.5.0 tests/expr_grammar_tests.rs, for the language half of the TypeScript port: the test that only
 * parses (`else_weight_sugar_takes_the_remaining_mass`) in full, and the parse-level assertions of four others. The
 * remaining 28 derive models with the interpreter, which is not ported yet: they are listed as todos (their grammar
 * text is in fixtures/grammar-golden.json, checked against the Rust parser).
 */
import {describe, expect, test} from 'vitest'
import {
    isShapeError, parseOps, parseRule, parseStatement, ruleVariantWeight, ShapeError, type Terminal,
} from '../../../generators/src/lib/grammar/index.js'

describe('tests/expr_grammar_tests.rs (parsing)', () => {
    test('else_weight_sugar_takes_the_remaining_mass', () => {
        const rule = parseRule('Pick --> 70% I("A") | else: I("B")')
        const weights = rule.variants.map(v => ruleVariantWeight(v)!)
        expect(Math.abs(weights[0] - 0.7)).toBeLessThan(1e-9)
        expect(Math.abs(weights[1] - 0.3)).toBeLessThan(1e-9)
        // No mass left: a parse error
        expect(() => parseRule('Pick --> 100% I("A") | else: I("B")')).toThrow(ShapeError)
        // Weights mixed with guards: a parse error
        expect(() => parseRule('Pick --> 70% I("A") | when(scope.x > 1): I("B")')).toThrow(ShapeError)
        // `else` not last: a parse error
        expect(() => parseRule('Pick --> when(scope.x > 1): I("A") | else: I("B") | when(scope.x > 2): I("C")')).toThrow(ShapeError)
    })

    test('split_area_divides_by_target_areas: SplitArea(Y) is rejected at parse time', () => {
        expect(() => parseOps('SplitArea(Y) { 20: A | ~1: B }')).toThrow(ShapeError)
        expect(() => parseRule('Lot --> SplitArea(X) { 20: Parcel | ~1: Rest }')).not.toThrow()
    })

    test('statements_declare_attrs_consts_and_styles: the statements parse; declarations must be constant', () => {
        expect(parseStatement('const FloorH = 3.2')).toEqual({Const: {name: 'FloorH', value: 3.2}})
        expect(parseStatement('attr Floors = 4')).toEqual({Attr: {name: 'Floors', value: 4}})
        expect(parseStatement('style Poor { Floors = 2 }')).toEqual({Style: {name: 'Poor', extends: null, overrides: [['Floors', 2]]}})
        expect(parseStatement('style Rich extends Poor { Floors = 6 }')).toEqual({Style: {name: 'Rich', extends: 'Poor', overrides: [['Floors', 6]]}})
        expect('Rule' in parseStatement('Lot --> Extrude(Floors * FloorH) I("Mass")')).toBe(true)
        expect(() => parseStatement('attr Bad = scope.x')).toThrow(ShapeError)
        expect(() => parseStatement('attr Bad = rand(1, 2)')).toThrow(ShapeError)
    })

    test('defining_nil_is_rejected: `NIL --> …` parses (the interpreter rejects it)', () => {
        expect(parseRule('NIL --> I("X")').name).toBe('NIL')
    })

    test('terminal_label_serde_round_trips_and_defaults: a pre-0.3 terminal reads with no label', () => {
        const legacy = '{"scope":{"position":[0.0,0.0,0.0],"rotation":[0.0,0.0,0.0,1.0],"size":[1.0,1.0,1.0]},"mesh_id":"M","face_profile":"Rectangle","material":null,"mass_properties":null}'
        const t: Terminal = JSON.parse(legacy)
        expect(t.label).toBeUndefined()
        const labelled: Terminal = {...t, label: 'cls'}
        expect((JSON.parse(JSON.stringify(labelled)) as Terminal).label).toBe('cls')
    })

    test('every grammar line of the file parses as upstream (the lines with a parse error upstream fail here too)', () => {
        // The rules the derive tests feed to `parse_rule`; all parse in Rust
        for (const line of [
            'Lot --> Extrude(rand(8, 14)) I("Mass")', 'Body --> Split(Y) { scope.y / 4: Base | ~1: Rest }',
            'Lot --> Extrude(MissingKnob) I("Mass")', 'Lot --> Extrude(4) Scale(0.5, 1, 1) Scale(scope.x / 10, 1, 1) I("Mass")',
            'Lot --> Extrude(4 / (scope.y)) I("Mass")', 'Row --> Repeat(X, 5) { Bay }', 'Bay --> Scale(1, 1 + split.i, 1) I("Bay")',
            'Spire(n) --> when(n == 0): I("Finial") | else: Split(Y) { \'0.6: Body | ~1: Next(n) }', 'Next(n) --> Spire(n - 1)',
            'Face --> when(scope.x < 4): I("Wall") | else: I("Window")', 'Lot --> Extrude(2) Split(X) { ~1: Solid | ~1: NIL | ~1: Solid }',
            'Maybe --> 50% I("Thing") | 50% NIL', 'Face --> Split(X) { 1.2: Corner | { 0.5: Pier | 1.5: Win }* | 1.2: Corner }',
            'Face --> Split(X) { { 3: Bay }* | ~1: End }', 'Face --> Fit(X) { 5: Wide | 2: Medium | 0: Narrow }',
            'Lot --> ShapeL(4, 3) { Shape: Wing | Remainder: Court }', 'Lot --> ShapeU(3, 2, 2) { Shape: Range | Remainder: Court }',
            'Lot --> Size(2, 1, 2) Center(XZ) Extrude(1) I("Pad")', 'Lot --> Extrude(4) Polygon((0, 0), (1, 0), (1, 0.25)) Mirror(X) I("Ramp")',
            'Frame --> Comp(Edges) { Vertical: Post | Top: Coping }', 'Post --> Size(scope.x, 0.3, 0.3) I("Post")',
            'Cap --> Roof(Gable, 35, ridge=Z) { Slope: S | GableEnd: G }', 'Tooth --> Roof(Shed, 40) { Slope: Metal | Back: NorthLight }',
            'WideWing --> Extrude(3) Roof(Gable, height=2.5) { Slope: S | GableEnd: G }', 'Blocker --> Label("chimneys") I("Chimney")',
            'Probe2 --> IfClear("chimneys") { Win }', 'Inner --> IfInside("mass") { Core }', 'SideWait2 --> IfTouches("mass") { Skin }',
            'Lot --> Scatter(Top, 8) { Bush }', 'Bay --> Pick("win") { 50% WinA | 50% WinB }',
            'Attic --> Roof(Gable, height=2, ridge=X) { Slope: Tile | GableEnd: Pier | _: NIL }',
            'Facade --> when(scope.x < 4.5): Pier | else: FacadeR',
            'Bay --> when(scope.x < 0.9): Pier | else: Pick("win") { 60% WinA | 40% WinB }',
        ]) {
            try {
                parseRule(line)
            } catch (e) {
                throw new Error(`${line}: ${isShapeError(e) ? e.message : e}`)
            }
        }
    })

    for (const name of [
        'rand_extrude_is_in_range_and_seed_deterministic', 'scope_dependent_split_sizes',
        'host_attributes_parameterize_a_grammar', 'unknown_identifier_surfaces_as_error',
        'expression_scale_reads_current_scope', 'division_by_zero_is_a_derivation_error',
        'rule_call_arguments_bind_to_parameters', 'arity_mismatch_is_a_derivation_error',
        'split_index_vars_differentiate_first_and_last_bays', 'text_level_parameterized_recursion_with_guards',
        'guards_read_scope_dimensions', 'nil_vanishes_in_slots_and_variants', 'defining_nil_is_rejected (the rejection)',
        'rhythm_split_repeats_pattern_between_bookends', 'rhythm_split_leftover_goes_to_floats',
        'fit_takes_the_first_candidate_that_fits', 'split_area_divides_by_target_areas (the derivation)',
        'shape_l_carves_two_boxes_and_a_remainder', 'shape_u_carves_three_boxes_around_a_court',
        'size_and_center_place_a_fixed_size_centred_box', 'mirror_flips_the_pending_polygon_profile',
        'comp_edges_yields_corner_posts_and_rings', 'ridge_override_turns_the_gable', 'shed_back_wall_supports_northlights',
        'roof_by_height_aligns_mixed_width_wings', 'labelled_occlusion_filters_by_class',
        'if_inside_and_if_touches_grade_the_overlap', 'scatter_is_seed_stable_and_sized_by_rule',
        'pick_agrees_across_the_whole_derivation', 'statements_declare_attrs_consts_and_styles (the derivations)',
        'mutated_feature_soup_never_panics', 'terminal_label_serde_round_trips_and_defaults (the derived model)',
    ]) test.todo(`${name}: needs the interpreter (stage 2)`)
})
