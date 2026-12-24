/**
 * symbios-shape 0.5.0 tests/offset_tests.rs and tests/polygon_tests.rs, ported one to one: the same cases and
 * expected values, for the TypeScript interpreter's `Offset` and `Polygon`.
 */
import {describe, expect, test} from 'vitest'
import {
    type DVec2, Interpreter, lit, type OffsetCase, type OffsetSelector, parseOps, type Terminal,
} from '../../../generators/src/lib/grammar/index.js'
import {box, errorKind, rc} from './helpers.js'

describe('tests/offset_tests.rs', () => {
    // A 2-D face scope (size.z = 0): Offset works on faces
    const faceScope = () => box([4, 3, 0])
    const kase = (selector: OffsetSelector, rule: string): OffsetCase => ({selector, rule: rc(rule)})
    const runOffset = (distance: number, cases: OffsetCase[]): Terminal[] => {
        const interp = new Interpreter()
        interp.addRule('R', [{Offset: {distance: lit(distance), cases}}])
        return interp.derive(faceScope(), 'R').terminals
    }

    // Inset (negative distance)
    test('offset_inset_produces_inside_and_four_border_strips', () => {
        const t = runOffset(-0.5, [kase('Inside', 'Glass'), kase('Border', 'Frame')])
        expect(t.filter(x => x.mesh_id === 'Glass')).toHaveLength(1)
        expect(t.filter(x => x.mesh_id === 'Frame')).toHaveLength(4)
    })

    test('offset_inside_dimensions_match_inset', () => {
        const t = runOffset(-0.5, [kase('Inside', 'Glass')])
        expect(t).toHaveLength(1)
        // 4 × 3 inset by 0.5 on every side: 3 × 2, the origin moved by the inset
        expect(Math.abs(t[0].scope.size[0] - 3)).toBeLessThan(1e-9)
        expect(Math.abs(t[0].scope.size[1] - 2)).toBeLessThan(1e-9)
        expect(Math.abs(t[0].scope.position[0] - 0.5)).toBeLessThan(1e-9)
        expect(Math.abs(t[0].scope.position[1] - 0.5)).toBeLessThan(1e-9)
    })

    test('offset_border_strips_cover_perimeter', () => {
        const t = runOffset(-0.5, [kase('Border', 'Frame')])
        expect(t).toHaveLength(4)
        const inset = 0.5, sx = 4, sy = 3
        let bottom = false, top = false, left = false, right = false
        for (const term of t) {
            const p = term.scope.position, s = term.scope.size
            if (Math.abs(p[1] - 0) < 1e-9 && Math.abs(s[0] - sx) < 1e-9 && Math.abs(s[1] - inset) < 1e-9) bottom = true
            else if (Math.abs(p[1] - (sy - inset)) < 1e-9 && Math.abs(s[0] - sx) < 1e-9 && Math.abs(s[1] - inset) < 1e-9) top = true
            else if (Math.abs(p[0] - 0) < 1e-9 && Math.abs(s[0] - inset) < 1e-9) left = true
            else if (Math.abs(p[0] - (sx - inset)) < 1e-9 && Math.abs(s[0] - inset) < 1e-9) right = true
        }
        expect(bottom && top && left && right).toBe(true)
    })

    test('offset_only_inside_drops_borders', () => {
        expect(runOffset(-0.5, [kase('Inside', 'Glass')])).toHaveLength(1)
    })

    test('offset_only_border_drops_inside', () => {
        expect(runOffset(-0.5, [kase('Border', 'Frame')])).toHaveLength(4)
    })

    test('offset_all_selector_routes_both_kinds', () => {
        // 1 inside + 4 border, all "Both" through the All fallback
        expect(runOffset(-0.5, [kase('All', 'Both')]).filter(x => x.mesh_id === 'Both')).toHaveLength(5)
    })

    // Edge cases
    test('offset_zero_distance_rejected', () => {
        expect(errorKind(() => runOffset(0, [kase('Inside', 'G')]))).toBe('InvalidNumericValue')
    })

    test('offset_positive_distance_is_an_outset', () => {
        // A positive distance grows Inside 0.2 past every edge of the 4 × 3 face
        const t = runOffset(0.2, [kase('Inside', 'G')])
        expect(t).toHaveLength(1)
        expect(Math.abs(t[0].scope.size[0] - 4.4)).toBeLessThan(1e-9)
        expect(Math.abs(t[0].scope.size[1] - 3.4)).toBeLessThan(1e-9)
        expect(errorKind(() => runOffset(0, [kase('Inside', 'G')]))).toBe('InvalidNumericValue')
    })

    test('offset_inset_too_large_rejected', () => {
        // An inset of 2 on 4 × 3: height left 3 − 4 = −1
        expect(errorKind(() => runOffset(-2, [kase('Inside', 'G')]))).toBe('OffsetTooLarge')
    })

    test('offset_nan_distance_rejected', () => {
        // Non-finite argument values are caught by expression evaluation
        expect(errorKind(() => runOffset(NaN, [kase('Inside', 'G')]))).toBe('ExprEval')
    })

    test('offset_infinite_distance_rejected', () => {
        expect(errorKind(() => runOffset(Infinity, [kase('Inside', 'G')]))).toBe('ExprEval')
    })

    test('offset_inset_exactly_half_dimension_accepted_as_zero_inside', () => {
        // Exactly half the height: the height left is 0, still accepted
        expect(runOffset(-1.5, [kase('Border', 'Frame')])).toHaveLength(4)
    })

    // Grammar surface
    test('offset_via_grammar', () => {
        const interp = new Interpreter()
        interp.addRule('R', parseOps('Offset(-0.5) { Inside: Glass | Border: Frame }'))
        const model = interp.derive(faceScope(), 'R')
        expect(model.terminals.filter(t => t.mesh_id === 'Glass')).toHaveLength(1)
        expect(model.terminals.filter(t => t.mesh_id === 'Frame')).toHaveLength(4)
    })
})

describe('tests/polygon_tests.rs', () => {
    const footprint = () => box([4, 1, 4])
    const near = (a: DVec2, b: DVec2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9

    // Parser surface
    test('parser_accepts_l_shape_polygon', () => {
        const ops = parseOps('Polygon((0,0), (4,0), (4,2), (2,2), (2,4), (0,4)) I("Mass")')
        expect(ops).toHaveLength(2)
        const op = ops[0]
        if (typeof op === 'string' || !('Polygon' in op)) throw new Error('expected Polygon')
        expect(op.Polygon).toHaveLength(6)
        expect(near(op.Polygon[0], [0, 0])).toBe(true)
        expect(near(op.Polygon[3], [2, 2])).toBe(true)
    })

    test('parser_accepts_three_vertex_minimum', () => {
        const op = parseOps('Polygon((0,0), (1,0), (0,1)) I("Tri")')[0]
        expect(typeof op !== 'string' && 'Polygon' in op && op.Polygon.length === 3).toBe(true)
    })

    test('parser_rejects_two_vertex_polygon', () => {
        expect(() => parseOps('Polygon((0,0), (1,0)) I("X")')).toThrow()
    })

    test('parser_rejects_single_vertex_polygon', () => {
        expect(() => parseOps('Polygon((0,0)) I("X")')).toThrow()
    })

    test('parser_rejects_empty_polygon', () => {
        expect(() => parseOps('Polygon() I("X")')).toThrow()
    })

    test('parser_rejects_non_finite_vertex', () => {
        // finite_float rejects inf and NaN when parsing
        expect(() => parseOps('Polygon((0,0), (1,0), (inf,1)) I("X")')).toThrow()
    })

    // Interpreter wiring
    const profileOf = (src: string) => {
        const interp = new Interpreter()
        interp.addRule('R', parseOps(src))
        return interp.derive(footprint(), 'R')
    }

    test('polygon_op_stamps_face_profile_on_terminal', () => {
        const model = profileOf('Polygon((0,0), (4,0), (4,2), (2,2), (2,4), (0,4)) I("Mass")')
        expect(model.terminals).toHaveLength(1)
        const p = model.terminals[0].face_profile
        expect(typeof p !== 'string' && 'Polygon' in p && p.Polygon.length === 6).toBe(true)
    })

    test('polygon_op_overrides_taper', () => {
        // Taper first, then Polygon: Polygon wins
        const p = profileOf('Taper(0.5) Polygon((0,0), (1,0), (0,1)) I("X")').terminals[0].face_profile
        expect(typeof p !== 'string' && 'Polygon' in p).toBe(true)
    })

    test('polygon_op_propagates_through_implicit_terminal', () => {
        // An unknown rule: the implicit terminal carries the polygon
        const model = profileOf('Polygon((0,0), (2,0), (2,2), (0,2)) Floor')
        expect(model.terminals).toHaveLength(1)
        expect(model.terminals[0].mesh_id).toBe('Floor')
        const p = model.terminals[0].face_profile
        expect(typeof p !== 'string' && 'Polygon' in p).toBe(true)
    })

    // A polygon profile gives the right mass properties
    test('polygon_op_then_density_yields_mass_properties', () => {
        // Y = 1: 16 · 1 · 2400 = 38 400 kg
        const mp = profileOf('Mat("Concrete", 2400) Polygon((0,0), (4,0), (4,4), (0,4)) I("Slab")').terminals[0].mass_properties
        expect(mp).not.toBeNull()
        expect(Math.abs(mp!.mass - 38400)).toBeLessThan(1e-6)
    })

    // Direct construction (the genetic mutation path)
    test('direct_shape_op_polygon_construction', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Polygon: [[0, 0], [2, 0], [2, 2], [0, 2]]}, {I: 'Mass'}])
        const p = interp.derive(footprint(), 'R').terminals[0].face_profile
        expect(typeof p !== 'string' && 'Polygon' in p && p.Polygon.length === 4).toBe(true)
    })
})
