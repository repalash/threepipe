/**
 * symbios-shape 0.5.0 tests/roof_tests.rs, ported one to one: the same cases and expected values, for the
 * TypeScript port's `Roof` (roof.ts): panel counts, slope normals, fascia bands and the Jerkinhead closure (#39).
 */
import {describe, expect, test} from 'vitest'
import {
    Interpreter, parseOps, quatMulVec3, type RoofCase, type RoofConfig, roofConfigNew, type RoofFaceSelector,
    roofSpecFromConfig, type Terminal, type Vec3, VEC3_Z, vec3Add,
} from '../../../generators/src/lib/grammar/index.js'
import {box, dist, rc} from './helpers.js'

// Y is the roof's volume height
const footprint = () => box([10, 5, 6])
const kase = (selector: RoofFaceSelector, rule: string): RoofCase => ({selector, rule: rc(rule)})
const runRoof = (config: RoofConfig, cases: RoofCase[]): Terminal[] => {
    const interp = new Interpreter()
    interp.addRule('Lot', [{Roof: {spec: roofSpecFromConfig(config), cases}}])
    return interp.derive(footprint(), 'Lot').terminals
}
const cfg = (t: Parameters<typeof roofConfigNew>[0], pitch: number, set: Partial<RoofConfig> = {}) => ({...roofConfigNew(t, pitch), ...set})
const n = (t: Terminal[], id: string) => t.filter(x => x.mesh_id === id).length
/** The world position of a normalized profile point of a flat panel */
const panelPoint = (t: Terminal, px: number, py: number): Vec3 =>
    vec3Add(t.scope.position, quatMulVec3(t.scope.rotation, [px * t.scope.size[0], py * t.scope.size[1], 0]))

describe('tests/roof_tests.rs', () => {
    // Panel count per roof type (no fascia)
    test('flat_roof_has_one_panel', () => {
        expect(runRoof(cfg('Flat', 30), [kase('All', 'Tile')])).toHaveLength(1)
    })

    test('shed_roof_has_four_panels', () => {
        // The slope, the high back wall (Back, for sawtooth northlights) and 2 triangular ends
        expect(runRoof(cfg('Shed', 30), [kase('All', 'Tile')])).toHaveLength(4)
    })

    test('gable_has_two_slopes_and_two_ends', () => {
        expect(runRoof(cfg('Gable', 35), [kase('All', 'Tile')])).toHaveLength(4)
    })

    test('open_gable_has_two_slopes_no_ends', () => {
        expect(runRoof(cfg('OpenGable', 35), [kase('All', 'Tile')])).toHaveLength(2)
    })

    test('box_gable_has_two_slopes_two_rect_ends', () => {
        expect(runRoof(cfg('BoxGable', 35), [kase('All', 'Tile')])).toHaveLength(4)
    })

    test('hip_roof_has_four_slopes', () => {
        expect(runRoof(cfg('Hip', 30), [kase('Slope', 'Tile')])).toHaveLength(4)
    })

    test('pyramid_has_four_slopes', () => {
        expect(runRoof(cfg('Pyramid', 40), [kase('Slope', 'Tile')])).toHaveLength(4)
    })

    test('pyramid_hip_has_four_slopes', () => {
        expect(runRoof(cfg('PyramidHip', 40), [kase('Slope', 'Tile')])).toHaveLength(4)
    })

    test('butterfly_has_two_valley_slopes', () => {
        expect(runRoof(cfg('Butterfly', 25), [kase('ValleySlope', 'Tile')])).toHaveLength(2)
    })

    test('m_shaped_has_outer_and_inner_slopes', () => {
        const t = runRoof(cfg('MShaped', 30), [kase('OuterSlope', 'Outer'), kase('InnerSlope', 'Inner')])
        expect(n(t, 'Outer')).toBe(2)
        expect(n(t, 'Inner')).toBe(2)
    })

    test('gambrel_has_lower_and_upper_slopes', () => {
        const t = runRoof(cfg('Gambrel', 60, {secondary_pitch: 25}), [kase('LowerSlope', 'Lower'), kase('UpperSlope', 'Upper'), kase('GableEnd', 'End')])
        expect(n(t, 'Lower')).toBe(2)
        expect(n(t, 'Upper')).toBe(2)
        expect(n(t, 'End')).toBeGreaterThan(0)
    })

    test('mansard_has_eight_slopes', () => {
        const t = runRoof(cfg('Mansard', 60, {secondary_pitch: 20}), [kase('LowerSlope', 'Lower'), kase('UpperSlope', 'Upper')])
        expect(n(t, 'Lower')).toBe(4)
        expect(n(t, 'Upper')).toBe(4)
    })

    test('saltbox_asymmetric_slopes', () => {
        const t = runRoof(cfg('Saltbox', 45, {ridge_offset: 0.3}), [kase('Slope', 'Slope'), kase('GableEnd', 'End')])
        expect(n(t, 'Slope')).toBe(2)
        expect(n(t, 'End')).toBe(2)
    })

    test('jerkinhead_has_slopes_ends_and_hip_caps', () => {
        const t = runRoof(cfg('Jerkinhead', 45, {tier_height: 0.3}), [kase('Slope', 'Slope'), kase('GableEnd', 'End'), kase('HipEnd', 'Hip')])
        expect(n(t, 'Slope')).toBe(2)
        expect(n(t, 'End')).toBe(2)
        expect(n(t, 'Hip')).toBe(2)
    })

    test('dutch_gable_has_lower_hip_and_upper_gable', () => {
        const t = runRoof(cfg('DutchGable', 45, {tier_height: 0.6}), [kase('Slope', 'Slope'), kase('GableEnd', 'End')])
        // 4 lower hip slopes + 2 upper gable slopes
        expect(n(t, 'Slope')).toBe(6)
        expect(n(t, 'End')).toBe(2)
    })

    // Slope normals point outward
    test('gable_slope_normals_point_outward', () => {
        const t = runRoof(cfg('Gable', 30), [kase('Slope', 'Tile')])
        // Front and back: opposite Z signs
        const normals = t.map(term => quatMulVec3(term.scope.rotation, VEC3_Z)[2])
        expect(normals).toHaveLength(2)
        expect(normals[0] * normals[1]).toBeLessThan(0)
    })

    test('hip_slope_normals_cover_all_four_directions', () => {
        const t = runRoof(cfg('Hip', 30), [kase('Slope', 'Tile')])
        expect(t).toHaveLength(4)
        let px = false, nx = false, pz = false, nz = false
        for (const term of t) {
            const v = quatMulVec3(term.scope.rotation, VEC3_Z)
            if (v[0] > 0.1) px = true
            if (v[0] < -0.1) nx = true
            if (v[2] > 0.1) pz = true
            if (v[2] < -0.1) nz = true
        }
        expect(px && nx && pz && nz).toBe(true)
    })

    // Fascia (#26)
    test('fascia_zero_depth_emits_no_fascia_panels', () => {
        const t = runRoof(cfg('Gable', 30), [kase('Slope', 'Tile'), kase('Fascia', 'Board')])
        expect(t.every(x => x.mesh_id !== 'Board')).toBe(true)
    })

    test('fascia_set_emits_one_band_per_perimeter_slope_on_gable', () => {
        const t = runRoof(cfg('Gable', 30, {fascia_depth: 0.3}), [kase('Slope', 'Tile'), kase('Fascia', 'Board')])
        // 2 slopes, 2 bands
        const boards = t.filter(x => x.mesh_id === 'Board')
        expect(boards).toHaveLength(2)
        for (const b of boards) {
            // A vertical band: Y the depth, Z zero, a horizontal normal, its top at the eave (y = 0, no overhang)
            expect(Math.abs(b.scope.size[1] - 0.3)).toBeLessThan(1e-9)
            expect(Math.abs(b.scope.size[2])).toBeLessThan(1e-9)
            expect(Math.abs(quatMulVec3(b.scope.rotation, VEC3_Z)[1])).toBeLessThan(1e-6)
            expect(Math.abs(b.scope.position[1] + 0.3)).toBeLessThan(1e-6)
        }
    })

    test('fascia_emits_four_bands_on_hip', () => {
        expect(n(runRoof(cfg('Hip', 30, {fascia_depth: 0.25}), [kase('Slope', 'Tile'), kase('Fascia', 'Board')]), 'Board')).toBe(4)
    })

    test('fascia_skipped_on_butterfly', () => {
        // No perimeter eave at the slope-panel level
        const t = runRoof(cfg('Butterfly', 25, {fascia_depth: 0.4}), [kase('ValleySlope', 'Tile'), kase('Fascia', 'Board')])
        expect(t.every(x => x.mesh_id !== 'Board')).toBe(true)
    })

    test('fascia_skipped_on_flat', () => {
        // A vertical normal: no horizontal fascia direction
        const t = runRoof(cfg('Flat', 30, {fascia_depth: 0.4}), [kase('All', 'Tile'), kase('Fascia', 'Board')])
        expect(t.every(x => x.mesh_id !== 'Board')).toBe(true)
    })

    test('fascia_emits_two_bands_on_outer_slopes_of_m_shaped', () => {
        // Only the outer slopes have perimeter eaves
        const t = runRoof(cfg('MShaped', 30, {fascia_depth: 0.2}), [kase('OuterSlope', 'Outer'), kase('InnerSlope', 'Inner'), kase('Fascia', 'Board')])
        expect(n(t, 'Board')).toBe(2)
    })

    test('fascia_only_on_lower_slopes_of_gambrel', () => {
        // sx >= sz: 2 lower slopes, 2 bands
        const t = runRoof(cfg('Gambrel', 60, {secondary_pitch: 25, fascia_depth: 0.2}),
            [kase('LowerSlope', 'Lower'), kase('UpperSlope', 'Upper'), kase('GableEnd', 'End'), kase('Fascia', 'Board')])
        expect(n(t, 'Board')).toBe(2)
    })

    test('fascia_via_grammar_named_param', () => {
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Roof(Hip, 30, fascia=0.3) { Slope: Tile | Fascia: Board }'))
        expect(n(interp.derive(footprint(), 'Lot').terminals, 'Board')).toBe(4)
    })

    // Jerkinhead closure (#39): the clipped slopes meet the hip-lets (a hexagon, no sliver gap)
    const hipPoints = (t: Terminal[]): Vec3[] => {
        const pts: Vec3[] = []
        for (const hip of t.filter(x => x.mesh_id === 'Hip')) {
            const p = hip.face_profile
            if (typeof p === 'string' || !('Triangle' in p)) throw new Error(`a hip-let must be a triangle, got ${JSON.stringify(p)}`)
            // Base corners (0,0) and (1,0), apex (peak, 1)
            pts.push(panelPoint(hip, 0, 0), panelPoint(hip, 1, 0), panelPoint(hip, p.Triangle.peak_offset, 1))
        }
        return pts
    }

    test('jerkinhead_slopes_close_onto_the_hip_lets', () => {
        const t = runRoof(cfg('Jerkinhead', 33, {tier_height: 0.28, overhang: 0.6}), [kase('Slope', 'Slope'), kase('GableEnd', 'End'), kase('HipEnd', 'Hip')])
        const hips = hipPoints(t)
        expect(hips).toHaveLength(6)
        const near = (p: Vec3) => hips.some(h => dist(h, p) < 1e-6)
        // Each slope is a hexagon whose four clip vertices land on hip-let geometry
        const slopes = t.filter(x => x.mesh_id === 'Slope')
        expect(slopes).toHaveLength(2)
        for (const slope of slopes) {
            const p = slope.face_profile
            if (typeof p === 'string' || !('Polygon' in p)) throw new Error('a clipped slope must be a hexagon polygon')
            expect(p.Polygon).toHaveLength(6)
            // Vertices 2..=5: (1, verge_y), (1 − inset, 1), (inset, 1), (0, verge_y)
            for (const v of p.Polygon.slice(2, 6)) expect(near(panelPoint(slope, v[0], v[1])), `hole at ${v}`).toBe(true)
        }
    })

    test('jerkinhead_closes_on_the_other_ridge_orientation_too', () => {
        // A deep footprint flips the ridge to Z
        const interp = new Interpreter()
        interp.addRule('Lot', [{Roof: {spec: roofSpecFromConfig(cfg('Jerkinhead', 33, {tier_height: 0.28, overhang: 0.5})),
            cases: [kase('Slope', 'Slope'), kase('HipEnd', 'Hip'), kase('All', 'X')]}}])
        const t = interp.derive(box([6, 5, 12]), 'Lot').terminals
        const hips = hipPoints(t)
        const near = (p: Vec3) => hips.some(h => dist(h, p) < 1e-6)
        for (const slope of t.filter(x => x.mesh_id === 'Slope')) {
            const p = slope.face_profile
            if (typeof p === 'string' || !('Polygon' in p)) throw new Error('a clipped slope must be a hexagon polygon')
            for (const v of p.Polygon.slice(2, 6)) expect(near(panelPoint(slope, v[0], v[1])), `hole at ${v}`).toBe(true)
        }
    })
})
