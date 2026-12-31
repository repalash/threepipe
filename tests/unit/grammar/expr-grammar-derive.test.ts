/**
 * symbios-shape 0.5.0 tests/expr_grammar_tests.rs (the derivations: expression arguments from grammar text through
 * parsing, evaluation and derivation) and tests/rng_stream_tests.rs, ported one to one: the same cases and expected
 * values. `mutated_feature_soup_never_panics` needs genetics.rs (ShapeGenotype), which is not ported: it is a todo.
 */
import {describe, expect, test} from 'vitest'
import {
    Interpreter, parseOps, parseRule, parseStatement, type ShapeModel, stringifyJson, type Terminal,
} from '../../../generators/src/lib/grammar/index.js'
import {byNumber, count, errorKind, footprint, withId} from './helpers.js'

function interpFrom(lines: string[], seed = 0): Interpreter {
    const interp = new Interpreter()
    for (const line of lines) interp.addGrammarRule(parseRule(line))
    interp.seed = seed
    return interp
}

describe('tests/expr_grammar_tests.rs (derivations)', () => {
    test('rand_extrude_is_in_range_and_seed_deterministic', () => {
        const interp = interpFrom(['Lot --> Extrude(rand(8, 14)) I("Mass")'])
        interp.seed = 7
        const a = interp.derive(footprint(10, 10), 'Lot')
        const b = interp.derive(footprint(10, 10), 'Lot')
        const h = a.terminals[0].scope.size[1]
        expect(h >= 8 && h < 14, `height ${h} outside the range`).toBe(true)
        expect(b.terminals[0].scope.size[1], 'the same seed, the same height').toBe(h)
        interp.seed = 8
        expect(interp.derive(footprint(10, 10), 'Lot').terminals[0].scope.size[1], 'another seed, another height').not.toBe(h)
    })

    test('scope_dependent_split_sizes', () => {
        // Base takes a quarter of the extruded height
        const model = interpFrom(['Lot --> Extrude(12) Body', 'Body --> Split(Y) { scope.y / 4: Base | ~1: Rest }']).derive(footprint(10, 10), 'Lot')
        expect(model.terminals).toHaveLength(2)
        expect(Math.abs(withId(model, 'Base')[0].scope.size[1] - 3), '12 / 4 = 3').toBeLessThan(1e-9)
    })

    test('host_attributes_parameterize_a_grammar', () => {
        const interp = interpFrom(['Lot --> Extrude(Floors * FloorH) I("Mass")'])
        interp.setAttr('Floors', 5)
        interp.setAttr('FloorH', 3.2)
        expect(Math.abs(interp.derive(footprint(8, 8), 'Lot').terminals[0].scope.size[1] - 16)).toBeLessThan(1e-9)
        // Another override: the same grammar, new massing
        interp.setAttr('Floors', 2)
        expect(Math.abs(interp.derive(footprint(8, 8), 'Lot').terminals[0].scope.size[1] - 6.4)).toBeLessThan(1e-9)
    })

    test('unknown_identifier_surfaces_as_error', () => {
        const interp = interpFrom(['Lot --> Extrude(MissingKnob) I("Mass")'])
        try {
            interp.derive(footprint(8, 8), 'Lot')
            throw new Error('expected UnknownIdentifier')
        } catch (e) {
            expect((e as {kind: string}).kind).toBe('UnknownIdentifier')
            expect((e as {value: string}).value).toBe('MissingKnob')
        }
    })

    test('expression_scale_reads_current_scope', () => {
        // scope.* reads the current (changed) scope at each op: 10 → 5, then × 5/10 → 2.5
        const model = interpFrom(['Lot --> Extrude(4) Scale(0.5, 1, 1) Scale(scope.x / 10, 1, 1) I("Mass")']).derive(footprint(10, 10), 'Lot')
        expect(Math.abs(model.terminals[0].scope.size[0] - 2.5)).toBeLessThan(1e-9)
    })

    test('division_by_zero_is_a_derivation_error', () => {
        // A footprint has scope.y == 0
        expect(errorKind(() => interpFrom(['Lot --> Extrude(4 / (scope.y)) I("Mass")']).derive(footprint(8, 8), 'Lot'))).toBe('ExprEval')
    })

    test('rule_call_arguments_bind_to_parameters', () => {
        const interp = new Interpreter()
        interp.addRuleDef('Box', ['h'], [[1, parseOps('Extrude(h) I("Mass")')]])
        interp.addRule('Lot', parseOps('Box(scope.x / 2)'))
        expect(Math.abs(interp.derive(footprint(9, 5), 'Lot').terminals[0].scope.size[1] - 4.5)).toBeLessThan(1e-9)
    })

    test('arity_mismatch_is_a_derivation_error', () => {
        const interp = new Interpreter()
        interp.addRuleDef('Box', ['h'], [[1, parseOps('Extrude(h) I("Mass")')]])
        interp.addRule('Lot', parseOps('Box(1, 2)'))
        expect(errorKind(() => interp.derive(footprint(9, 5), 'Lot'))).toBe('ArityMismatch')
    })

    test('split_index_vars_differentiate_first_and_last_bays', () => {
        // Each tile scales Y by 1 + split.i: tile 0 stays 2, tile 1 becomes 4
        const model = interpFrom(['Lot --> Extrude(2) Row', 'Row --> Repeat(X, 5) { Bay }', 'Bay --> Scale(1, 1 + split.i, 1) I("Bay")'])
            .derive(footprint(10, 4), 'Lot')
        expect(model.terminals).toHaveLength(2)
        const heights = model.terminals.map(t => t.scope.size[1]).sort(byNumber)
        expect(Math.abs(heights[0] - 2)).toBeLessThan(1e-9)
        expect(Math.abs(heights[1] - 4)).toBeLessThan(1e-9)
    })

    test('text_level_parameterized_recursion_with_guards', () => {
        // A spire: each tier 60% of what is left, three tiers, ended by a guard on the counter
        const model = interpFrom([
            'Lot --> Extrude(8) Spire(3)',
            'Spire(n) --> when(n == 0): I("Finial") | else: Split(Y) { \'0.6: Body | ~1: Next(n) }',
            'Body --> I("Tier")',
            'Next(n) --> Spire(n - 1)',
        ]).derive(footprint(6, 6), 'Lot')
        expect(count(model, 'Tier'), 'three guarded steps').toBe(3)
        expect(count(model, 'Finial'), 'the base case once').toBe(1)
    })

    test('guards_read_scope_dimensions', () => {
        // Narrow scopes get a wall, wide ones a window
        const lines = ['Lot --> Extrude(3) Face', 'Face --> when(scope.x < 4): I("Wall") | else: I("Window")']
        expect(interpFrom(lines).derive(footprint(3, 3), 'Lot').terminals[0].mesh_id).toBe('Wall')
        expect(interpFrom(lines).derive(footprint(9, 3), 'Lot').terminals[0].mesh_id).toBe('Window')
    })

    test('nil_vanishes_in_slots_and_variants', () => {
        // A NIL slot: the middle third emits nothing
        const model = interpFrom(['Lot --> Extrude(2) Split(X) { ~1: Solid | ~1: NIL | ~1: Solid }', 'Solid --> I("Wall")']).derive(footprint(9, 3), 'Lot')
        expect(model.terminals, 'the NIL slot does not emit').toHaveLength(2)
        // A NIL variant: stochastic omission as a branch
        let hit = 0, miss = 0
        for (let seed = 0; seed < 40; seed++) {
            const m = interpFrom(['Lot --> Extrude(2) Maybe', 'Maybe --> 50% I("Thing") | 50% NIL'], seed).derive(footprint(4, 4), 'Lot')
            if (m.terminals.length === 1) hit++
            else {
                expect(m.terminals).toHaveLength(0)
                miss++
            }
        }
        expect(hit > 5 && miss > 5, `both branches: ${hit} vs ${miss}`).toBe(true)
    })

    test('defining_nil_is_rejected', () => {
        const rule = parseRule('NIL --> I("X")')
        expect(() => new Interpreter().addGrammarRule(rule)).toThrow()
    })

    test('rhythm_split_repeats_pattern_between_bookends', () => {
        // 1.2 m corners around (0.5 pier | 1.5 window): 12 − 2.4 = 9.6, 4 copies of 2 m stretched to fill
        const model = interpFrom(['Lot --> Extrude(3) Face', 'Face --> Split(X) { 1.2: Corner | { 0.5: Pier | 1.5: Win }* | 1.2: Corner }'])
            .derive(footprint(12, 3), 'Lot')
        expect(count(model, 'Corner')).toBe(2)
        expect(count(model, 'Pier'), 'four whole copies').toBe(4)
        expect(count(model, 'Win')).toBe(4)
        // The width is kept exactly (the copies stretch)
        const total = model.terminals.reduce((n, t) => n + t.scope.size[0], -0)
        expect(Math.abs(total - 12), `no gap, no overshoot: ${total}`).toBeLessThan(1e-6)
    })

    test('rhythm_split_leftover_goes_to_floats', () => {
        // With a float outside, copies stay nominal: 3 copies of 3 = 9, the float gets 1
        const model = interpFrom(['Lot --> Extrude(3) Face', 'Face --> Split(X) { { 3: Bay }* | ~1: End }']).derive(footprint(10, 3), 'Lot')
        expect(Math.abs(withId(model, 'End')[0].scope.size[0] - 1), 'the float absorbs the leftover').toBeLessThan(1e-6)
        expect(count(model, 'Bay')).toBe(3)
    })

    test('fit_takes_the_first_candidate_that_fits', () => {
        const lines = ['Lot --> Extrude(3) Face', 'Face --> Fit(X) { 5: Wide | 2: Medium | 0: Narrow }']
        expect(interpFrom(lines).derive(footprint(6, 3), 'Lot').terminals[0].mesh_id).toBe('Wide')
        expect(interpFrom(lines).derive(footprint(3, 3), 'Lot').terminals[0].mesh_id).toBe('Medium')
        expect(interpFrom(lines).derive(footprint(1, 3), 'Lot').terminals[0].mesh_id).toBe('Narrow')
    })

    test('split_area_divides_by_target_areas', () => {
        // 12 × 5 = 60 m²; a 20 m² parcel along X is 4 m long
        const model = interpFrom(['Lot --> SplitArea(X) { 20: Parcel | ~1: Rest }']).derive(footprint(12, 5), 'Lot')
        expect(Math.abs(withId(model, 'Parcel')[0].scope.size[0] - 4), '20 m² / 5 m = 4 m').toBeLessThan(1e-9)
        // SplitArea(Y) is rejected when parsing
        expect(() => parseOps('SplitArea(Y) { 20: A | ~1: B }')).toThrow()
    })

    test('shape_l_carves_two_boxes_and_a_remainder', () => {
        const model = interpFrom(['Lot --> ShapeL(4, 3) { Shape: Wing | Remainder: Court }', 'Wing --> Extrude(6) I("Wing")', 'Court --> I("Court")'])
            .derive(footprint(10, 12), 'Lot')
        const wings = withId(model, 'Wing'), courts = withId(model, 'Court')
        expect(wings, 'an L: the front bar and the side leg').toHaveLength(2)
        expect(courts).toHaveLength(1)
        // The front bar 10 × 4, the side leg 3 × 8, the remainder 7 × 8
        const foot = wings.map(t => [t.scope.size[0], t.scope.size[2]]).sort((a, b) => a[0] - b[0])
        expect(Math.abs(foot[0][0] - 3) < 1e-9 && Math.abs(foot[0][1] - 8) < 1e-9).toBe(true)
        expect(Math.abs(foot[1][0] - 10) < 1e-9 && Math.abs(foot[1][1] - 4) < 1e-9).toBe(true)
        expect(Math.abs(courts[0].scope.size[0] - 7) < 1e-9 && Math.abs(courts[0].scope.size[2] - 8) < 1e-9).toBe(true)
    })

    test('shape_u_carves_three_boxes_around_a_court', () => {
        const model = interpFrom(['Lot --> ShapeU(3, 2, 2) { Shape: Range | Remainder: Court }']).derive(footprint(10, 9), 'Lot')
        expect(count(model, 'Range'), 'a U: the front bar and two legs').toBe(3)
        const court = withId(model, 'Court')[0]
        expect(Math.abs(court.scope.size[0] - 6)).toBeLessThan(1e-9)
        expect(Math.abs(court.scope.size[2] - 6)).toBeLessThan(1e-9)
    })

    test('size_and_center_place_a_fixed_size_centred_box', () => {
        // A 2×2 pad centred on a 10×6 footprint
        const t = interpFrom(['Lot --> Size(2, 1, 2) Center(XZ) Extrude(1) I("Pad")']).derive(footprint(10, 6), 'Lot').terminals[0]
        expect(Math.abs(t.scope.size[0] - 2)).toBeLessThan(1e-9)
        expect(Math.abs(t.scope.position[0] - 4), 'centred: (10 − 2) / 2').toBeLessThan(1e-9)
        expect(Math.abs(t.scope.position[2] - 2), 'centred: (6 − 2) / 2').toBeLessThan(1e-9)
    })

    test('mirror_flips_the_pending_polygon_profile', () => {
        const p = interpFrom(['Lot --> Extrude(4) Polygon((0, 0), (1, 0), (1, 0.25)) Mirror(X) I("Ramp")']).derive(footprint(8, 8), 'Lot').terminals[0].face_profile
        if (typeof p === 'string' || !('Polygon' in p)) throw new Error('expected a polygon profile')
        // x → 1 − x on every vertex
        expect(Math.abs(p.Polygon[0][0] - 1)).toBeLessThan(1e-9)
        expect(Math.abs(p.Polygon[1][0] - 0)).toBeLessThan(1e-9)
        expect(Math.abs(p.Polygon[2][0] - 0) < 1e-9 && Math.abs(p.Polygon[2][1] - 0.25) < 1e-9).toBe(true)
    })

    test('comp_edges_yields_corner_posts_and_rings', () => {
        // Quoins: 4 vertical posts thickened to 0.3 × 0.3
        const model = interpFrom([
            'Lot --> Extrude(6) Frame', 'Frame --> Comp(Edges) { Vertical: Post | Top: Coping }',
            'Post --> Size(scope.x, 0.3, 0.3) I("Post")', 'Coping --> Size(scope.x, 0.2, 0.2) I("Coping")',
        ]).derive(footprint(8, 5), 'Lot')
        const posts = withId(model, 'Post')
        expect(posts, 'four vertical corner posts').toHaveLength(4)
        expect(count(model, 'Coping'), 'the top ring only (Bottom unmapped)').toBe(4)
        // A post's length is the height, along its local X
        expect(Math.abs(posts[0].scope.size[0] - 6)).toBeLessThan(1e-9)
        expect(Math.abs(posts[0].scope.size[1] - 0.3)).toBeLessThan(1e-9)
    })

    test('ridge_override_turns_the_gable', () => {
        // 10×4: the ridge runs along X (the long axis); ridge=Z turns it
        const widths = (m: ShapeModel) => withId(m, 'S').map(t => t.scope.size[0]).sort(byNumber)
        const auto = interpFrom(['Lot --> Extrude(3) Cap', 'Cap --> Roof(Gable, 35) { Slope: S | GableEnd: G }']).derive(footprint(10, 4), 'Lot')
        const forced = interpFrom(['Lot --> Extrude(3) Cap', 'Cap --> Roof(Gable, 35, ridge=Z) { Slope: S | GableEnd: G }']).derive(footprint(10, 4), 'Lot')
        // Auto: the slopes are as long as the X ridge (10); ridge Z: 4
        expect(Math.abs(widths(auto)[0] - 10)).toBeLessThan(1e-9)
        expect(Math.abs(widths(forced)[0] - 4)).toBeLessThan(1e-9)
    })

    test('shed_back_wall_supports_northlights', () => {
        const model = interpFrom(['Lot --> Extrude(4) Saw', 'Saw --> Repeat(X, 3) { Tooth }', 'Tooth --> Roof(Shed, 40) { Slope: Metal | Back: NorthLight }'])
            .derive(footprint(9, 6), 'Lot')
        expect(count(model, 'NorthLight'), 'one glazed back face per tooth').toBe(3)
    })

    test('roof_by_height_aligns_mixed_width_wings', () => {
        // Two wings of different widths, both height=2.5, reach the same ridge height
        const model = interpFrom([
            'Lot --> Split(X) { 8: WideWing | 4: NarrowWing }',
            'WideWing --> Extrude(3) Roof(Gable, height=2.5) { Slope: S | GableEnd: G }',
            'NarrowWing --> Extrude(3) Roof(Gable, height=2.5) { Slope: S | GableEnd: G }',
        ]).derive(footprint(12, 6), 'Lot')
        // The ridge height is the GableEnd triangles' height
        const ends = withId(model, 'G').map(t => t.scope.size[1]).sort(byNumber)
        expect(ends.length).toBeGreaterThanOrEqual(2)
        expect(Math.abs(ends[0] - 2.5) < 1e-6 && Math.abs(ends[ends.length - 1] - 2.5) < 1e-6, `${ends}`).toBe(true)
    })

    test('labelled_occlusion_filters_by_class', () => {
        // A labelled chimney over the left half; the probe on the right passes IfClear("chimneys") even with an
        // unlabelled Filler there
        const model = interpFrom([
            'Lot --> Extrude(4) Split(X) { 4: BlockerZone | 4: FreeZone }', 'BlockerZone --> Blocker',
            'Blocker --> Label("chimneys") I("Chimney")', 'FreeZone --> Split(Y) { 2: Filler | ~1: Probe }', 'Filler --> I("Filler")',
            // Shrunk away from the chimney's shared face (contact counts as overlap)
            'Probe --> Size(2, 1, 2) Center(XZ) Probe2', 'Probe2 --> IfClear("chimneys") { Win }', 'Win --> I("Win")',
        ]).derive(footprint(8, 4), 'Lot')
        expect(count(model, 'Win'), 'unlabelled terminals do not block a labelled IfClear').toBe(1)
    })

    test('if_inside_and_if_touches_grade_the_overlap', () => {
        // A probe inside the labelled mass fires IfInside; a probe sharing only a face fires IfTouches
        const model = interpFrom([
            'Lot --> Split(X) { 6: MassZone | 2: SideProbe }', 'MassZone --> Extrude(6) Mass',
            'Mass --> Label("mass") Split(Y) { ~1: MassBody | 2: InnerProbe }', 'MassBody --> I("Mass")',
            'InnerProbe --> Size(2, 1, 2) Translate(1, -3, 1) Inner', 'Inner --> IfInside("mass") { Core }', 'Core --> I("Core")',
            // Two hops of indirection: the conditional pops after the mass's terminal (the BFS-order idiom)
            'SideProbe --> Extrude(6) Side', 'Side --> SideWait', 'SideWait --> SideWait2', 'SideWait2 --> IfTouches("mass") { Skin }',
            'Skin --> I("Skin")',
        ]).derive(footprint(8, 4), 'Lot')
        expect(count(model, 'Core'), 'inside the mass: IfInside').toBe(1)
        expect(count(model, 'Skin'), 'face contact: IfTouches').toBe(1)
    })

    test('scatter_is_seed_stable_and_sized_by_rule', () => {
        const lines = ['Lot --> Scatter(Top, 8) { Bush }', 'Bush --> Size(0.4, 0.6, 0.4) I("Bush")']
        const a = interpFrom(lines, 5).derive(footprint(10, 10), 'Lot')
        const b = interpFrom(lines, 5).derive(footprint(10, 10), 'Lot')
        expect(a.terminals).toHaveLength(8)
        const xs = (m: ShapeModel) => m.terminals.map(t => t.scope.position[0]).sort(byNumber)
        expect(xs(a), 'the same seed, the same scatter').toEqual(xs(b))
        expect(Math.abs(a.terminals[0].scope.size[1] - 0.6), 'Size gave the extent').toBeLessThan(1e-9)
    })

    test('pick_agrees_across_the_whole_derivation', () => {
        // Ten bays Pick the same key: all land on one variant, for any seed
        for (let seed = 0; seed < 12; seed++) {
            const model = interpFrom([
                'Lot --> Extrude(3) Row', 'Row --> Repeat(X, 2) { Bay }', 'Bay --> Pick("win") { 50% WinA | 50% WinB }',
                'WinA --> I("A")', 'WinB --> I("B")',
            ], seed).derive(footprint(20, 3), 'Lot')
            const a = count(model, 'A'), b = count(model, 'B')
            expect(a * b, `seed ${seed}: mixed picks`).toBe(0)
            expect(a + b).toBe(10)
        }
    })

    test('statements_declare_attrs_consts_and_styles', () => {
        const interp = new Interpreter()
        for (const line of ['const FloorH = 3.2', 'attr Floors = 4', 'style Poor { Floors = 2 }', 'style Rich extends Poor { Floors = 6 }',
            'Lot --> Extrude(Floors * FloorH) I("Mass")']) interp.addStatement(parseStatement(line))
        const h = (i: Interpreter) => i.derive(footprint(8, 8), 'Lot').terminals[0].scope.size[1]
        expect(Math.abs(h(interp) - 12.8), 'the attr default: 4 floors').toBeLessThan(1e-9)
        interp.setStyle('Poor')
        expect(Math.abs(h(interp) - 6.4), 'the style: 2 floors').toBeLessThan(1e-9)
        interp.setStyle('Rich')
        expect(Math.abs(h(interp) - 19.2), 'the extends chain: 6 floors').toBeLessThan(1e-9)
        interp.setAttr('Floors', 1)
        expect(Math.abs(h(interp) - 3.2), 'the host beats the style').toBeLessThan(1e-9)
        expect(() => interp.setStyle('NoSuch')).toThrow()
        // Declarations must be constant
        expect(() => parseStatement('attr Bad = scope.x')).toThrow()
        expect(() => parseStatement('attr Bad = rand(1, 2)')).toThrow()
    })

    test.todo('mutated_feature_soup_never_panics: needs genetics.rs (ShapeGenotype), not ported yet')

    test('terminal_label_serde_round_trips_and_defaults', () => {
        const model = interpFrom(['Lot --> Extrude(2) Label("cls") I("M")']).derive(footprint(4, 4), 'Lot')
        const back: ShapeModel = JSON.parse(stringifyJson(model))
        expect(back.terminals[0].label).toBe('cls')
        // A pre-0.3 terminal without the field still reads
        const legacy = '{"scope":{"position":[0.0,0.0,0.0],"rotation":[0.0,0.0,0.0,1.0],"size":[1.0,1.0,1.0]},"mesh_id":"M","face_profile":"Rectangle","material":null,"mass_properties":null}'
        const t: Terminal = JSON.parse(legacy)
        expect(t.label).toBeUndefined()
    })
})

describe('tests/rng_stream_tests.rs', () => {
    const heightsOf = (model: ShapeModel, id: string) =>
        withId(model, id).map(t => [t.scope.position[0], t.scope.size[1]] as const).sort((a, b) => a[0] - b[0]).map(([, h]) => h)

    test('editing_one_subtree_leaves_the_sibling_untouched', () => {
        const base = ['Lot --> Split(X) { ~1: AWing | ~1: BWing }', 'AWing --> Extrude(rand(5, 9)) I("A")', 'BWing --> Extrude(rand(20, 30)) I("B")']
        const edited = ['Lot --> Split(X) { ~1: AWing | ~1: BWing }', 'AWing --> Extrude(rand(5, 9)) I("A")', 'BWing --> 50% Extrude(1) I("B") | 50% Extrude(2) I("B")']
        const m1 = interpFrom(base, 42).derive(footprint(10, 6), 'Lot')
        const m2 = interpFrom(edited, 42).derive(footprint(10, 6), 'Lot')
        expect(heightsOf(m1, 'A')).toEqual(heightsOf(m2, 'A'))
        expect(heightsOf(m1, 'B')).not.toEqual(heightsOf(m2, 'B'))
    })

    test('repeat_tiles_draw_independently_and_reproducibly', () => {
        const lines = ['Lot --> Extrude(2) Row', 'Row --> Repeat(X, 2) { Bay }', 'Bay --> Scale(1, rand(1, 3), 1) I("Bay")']
        const h1 = heightsOf(interpFrom(lines, 7).derive(footprint(10, 4), 'Lot'), 'Bay')
        expect(h1).toHaveLength(5)
        expect(h1).toEqual(heightsOf(interpFrom(lines, 7).derive(footprint(10, 4), 'Lot'), 'Bay'))
        expect(h1).not.toEqual(heightsOf(interpFrom(lines, 8).derive(footprint(10, 4), 'Lot'), 'Bay'))
        const allEqual = h1.every((v, i) => i === 0 || Math.abs(h1[i - 1] - v) < 1e-12)
        expect(allEqual, `every tile drew the same height: ${h1}`).toBe(false)
    })

    test('variant_choice_is_per_shape_not_per_pop_order', () => {
        const base = ['Lot --> Split(X) { ~1: C | ~1: D }', 'C --> Chain1', 'Chain1 --> Chain2',
            'Chain2 --> 50% Extrude(3) I("C") | 50% Extrude(7) I("C")', 'D --> 50% Extrude(11) I("D") | 50% Extrude(19) I("D")']
        const flat = ['Lot --> Split(X) { ~1: C | ~1: D }', 'C --> 50% Extrude(3) I("C") | 50% Extrude(7) I("C")',
            'D --> 50% Extrude(11) I("D") | 50% Extrude(19) I("D")']
        for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
            const m1 = interpFrom(base, seed).derive(footprint(8, 8), 'Lot')
            const m2 = interpFrom(flat, seed).derive(footprint(8, 8), 'Lot')
            expect(heightsOf(m1, 'D'), `seed ${seed}: D re-rolled because C's structure changed`).toEqual(heightsOf(m2, 'D'))
        }
    })
})
