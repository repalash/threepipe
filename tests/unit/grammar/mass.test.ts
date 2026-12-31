/**
 * symbios-shape 0.5.0 tests/mass_tests.rs, ported one to one: the same cases and expected values, for the
 * TypeScript port's mass properties (model.ts) and their propagation by the interpreter. A DMat3 is column-major:
 * `x_axis.x` is index 0, `x_axis.y` 1, `x_axis.z` 2, `y_axis.x` 3, …, `z_axis.z` 8.
 */
import {describe, expect, test} from 'vitest'
import {
    computeMassProperties, type FaceProfile, Interpreter, lit, materialNew, materialWithDensity, parseOps,
    quatFromAxisAngle, splitSizeAbs, VEC3_Y,
} from '../../../generators/src/lib/grammar/index.js'
import {box, dist, rc} from './helpers.js'

const unitBoxScope = () => box([2, 3, 4])

describe('tests/mass_tests.rs', () => {
    // Material plumbing
    test('mat_without_density_leaves_mass_properties_none', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Mat: materialNew('Brick')}, {I: 'Wall'}])
        const t = interp.derive(unitBoxScope(), 'R').terminals[0]
        expect(t.mass_properties).toBeNull()
        expect(t.material).toEqual(materialNew('Brick'))
    })

    test('mat_with_density_populates_mass_and_centroid', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Mat: materialWithDensity('Brick', 1800)}, {I: 'Wall'}])
        const mp = interp.derive(unitBoxScope(), 'R').terminals[0].mass_properties!
        // 2 × 3 × 4 = 24 m³ × 1800 = 43 200 kg, centroid (1, 1.5, 2)
        expect(Math.abs(mp.mass - 43200)).toBeLessThan(1e-6)
        expect(dist(mp.centroid, [1, 1.5, 2])).toBeLessThan(1e-9)
    })

    test('mat_with_density_via_grammar', () => {
        const interp = new Interpreter()
        interp.addRule('R', parseOps('Mat("Brick", 1800) I("Wall")'))
        expect(Math.abs(interp.derive(unitBoxScope(), 'R').terminals[0].mass_properties!.mass - 43200)).toBeLessThan(1e-6)
    })

    // Box (Rectangle) inertia
    test('box_inertia_matches_closed_form', () => {
        const mp = computeMassProperties(box([2, 3, 4]), 'Rectangle', 1000)!
        const m = mp.mass
        const i = mp.inertia!
        expect(Math.abs(i[0] - m * (3 * 3 + 4 * 4) / 12)).toBeLessThan(1e-6)
        expect(Math.abs(i[4] - m * (2 * 2 + 4 * 4) / 12)).toBeLessThan(1e-6)
        expect(Math.abs(i[8] - m * (2 * 2 + 3 * 3) / 12)).toBeLessThan(1e-6)
        // No off-diagonals for an axis-aligned box
        expect(Math.abs(i[1])).toBeLessThan(1e-9)
        expect(Math.abs(i[2])).toBeLessThan(1e-9)
    })

    test('box_inertia_rotates_into_world_frame', () => {
        // 90° about Y swaps the X and Z entries
        const mp = computeMassProperties(box([2, 3, 4], [0, 0, 0], quatFromAxisAngle(VEC3_Y, Math.PI / 2)), 'Rectangle', 1000)!
        const i = mp.inertia!
        const m = mp.mass
        expect(Math.abs(i[0] - m * (2 * 2 + 3 * 3) / 12)).toBeLessThan(1e-6)
        expect(Math.abs(i[8] - m * (3 * 3 + 4 * 4) / 12)).toBeLessThan(1e-6)
    })

    // Triangle / Trapezoid / Polygon
    test('triangle_volume_is_half_box', () => {
        const mp = computeMassProperties(box([2, 3, 4]), {Triangle: {peak_offset: 0.5}}, 1000)!
        // Area 0.5 · 2 · 3 = 3, volume 12, mass 12 000; centroid (sx/2, sy/3, sz/2)
        expect(Math.abs(mp.mass - 12000)).toBeLessThan(1e-6)
        expect(dist(mp.centroid, [1, 1, 2])).toBeLessThan(1e-9)
        expect(mp.inertia).not.toBeNull()
    })

    test('triangle_inertia_diagonal_for_symmetric_triangle', () => {
        const mp = computeMassProperties(box([4, 6, 2]), {Triangle: {peak_offset: 0.5}}, 1)!
        // A symmetric triangle has no product of inertia about its centroid
        expect(Math.abs(mp.inertia![1])).toBeLessThan(1e-9)
    })

    test('trapezoid_volume_matches_average_width_formula', () => {
        const mp = computeMassProperties(box([2, 3, 4]), {Trapezoid: {top_width: 0.5, offset_x: 0.25}}, 1000)!
        // Area 2 · 3 · (1 + 0.5) / 2 = 4.5, volume 18, mass 18 000
        expect(Math.abs(mp.mass - 18000)).toBeLessThan(1e-6)
    })

    test('polygon_volume_matches_shoelace_area_times_height', () => {
        const mp = computeMassProperties(box([0, 5, 0]), {Polygon: [[0, 0], [2, 0], [2, 2], [0, 2]]}, 1000)!
        // Area 4 · 5 = 20, mass 20 000, centroid (1, 2.5, 1)
        expect(Math.abs(mp.mass - 20000)).toBeLessThan(1e-6)
        expect(dist(mp.centroid, [1, 2.5, 1])).toBeLessThan(1e-9)
    })

    test('polygon_l_shape_centroid_offset_from_bbox_center', () => {
        // A 2×2 square with a 1×1 bite: area 3, centroid toward the heavier side
        const mp = computeMassProperties(box([0, 1, 0]), {Polygon: [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]]}, 1)!
        expect(Math.abs(mp.mass - 3)).toBeLessThan(1e-9)
        expect(mp.centroid[0]).toBeLessThan(1)
        expect(mp.centroid[2]).toBeLessThan(1)
    })

    // Taper (mass and centroid, no inertia)
    test('taper_full_pyramid_centroid_at_quarter_height', () => {
        const mp = computeMassProperties(box([2, 4, 2]), {Taper: 1}, 1000)!
        // The centroid at h/4 = 1; volume (1/3) · 2 · 2 · 4 = 16/3
        expect(Math.abs(mp.centroid[1] - 1)).toBeLessThan(1e-6)
        expect(Math.abs(mp.mass - 16 / 3 * 1000)).toBeLessThan(1e-6)
        expect(mp.inertia).toBeNull()
    })

    test('taper_zero_equals_box', () => {
        const boxMp = computeMassProperties(box([2, 3, 4]), 'Rectangle', 1000)!
        const taperMp = computeMassProperties(box([2, 3, 4]), {Taper: 0}, 1000)!
        expect(Math.abs(boxMp.mass - taperMp.mass)).toBeLessThan(1e-9)
        expect(dist(boxMp.centroid, taperMp.centroid)).toBeLessThan(1e-9)
    })

    // Propagation through branching ops
    test('mass_propagates_through_split', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Mat: materialWithDensity('Brick', 2000)}, {Split: {axis: 'Y', entries: [
            {Slot: {size: splitSizeAbs(2), rule: rc('Floor')}}, {Slot: {size: splitSizeAbs(3), rule: rc('Floor')}},
        ], snap: null}}])
        interp.addRule('Floor', [{I: 'Slab'}])
        const model = interp.derive(box([2, 5, 4]), 'R')
        expect(model.terminals).toHaveLength(2)
        const masses = model.terminals.map(t => t.mass_properties!.mass)
        // 2 · 5 · 4 × 2000 = 80 000, as 32 000 and 48 000
        expect(Math.abs(masses.reduce((a, b) => a + b, -0) - 80000)).toBeLessThan(1e-6)
        expect(Math.abs(masses[0] - 32000)).toBeLessThan(1e-6)
        expect(Math.abs(masses[1] - 48000)).toBeLessThan(1e-6)
    })

    test('mass_propagates_through_comp', () => {
        const interp = new Interpreter()
        interp.addRule('R', parseOps('Mat("Stone", 2500) Comp(Faces) { All: Wall }'))
        interp.addRule('Wall', [{I: 'Panel'}])
        const model = interp.derive(box([4, 3, 2]), 'R')
        // 6 Stone panels; flat (size.z = 0), so no mass properties
        expect(model.terminals).toHaveLength(6)
        for (const t of model.terminals) {
            expect(t.material!.id).toBe('Stone')
            expect(t.mass_properties).toBeNull()
        }
    })

    test('mass_propagates_through_repeat', () => {
        const interp = new Interpreter()
        interp.addRule('R', [{Mat: materialWithDensity('Wood', 700)}, {Repeat: {axis: 'X', tile_sizes: [lit(1)], rule: rc('Tile')}}])
        interp.addRule('Tile', [{I: 'Plank'}])
        const model = interp.derive(box([5, 1, 2]), 'R')
        expect(model.terminals).toHaveLength(5)
        // 5 · 1 · 2 × 700 = 7000
        expect(Math.abs(model.terminals.reduce((n, t) => n + t.mass_properties!.mass, -0) - 7000)).toBeLessThan(1e-6)
    })

    // Zero and negative densities, degenerate scopes
    test('zero_density_returns_none', () => {
        expect(computeMassProperties(unitBoxScope(), 'Rectangle', 0)).toBeNull()
    })

    test('negative_density_returns_none', () => {
        expect(computeMassProperties(unitBoxScope(), 'Rectangle', -100)).toBeNull()
    })

    test('collinear_polygon_returns_none', () => {
        expect(computeMassProperties(box([0, 1, 0]), {Polygon: [[0, 0], [1, 0], [2, 0]]}, 1)).toBeNull()
    })

    // The inertia tensor is symmetric
    test('inertia_tensor_is_symmetric_for_all_supported_profiles', () => {
        const scope = box([2, 3, 4], [1, 2, 3], quatFromAxisAngle(VEC3_Y, 0.7))
        const profiles: FaceProfile[] = [
            'Rectangle', {Triangle: {peak_offset: 0.4}}, {Trapezoid: {top_width: 0.6, offset_x: 0.2}},
            {Polygon: [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]]},
        ]
        for (const p of profiles) {
            const i = computeMassProperties(scope, p, 1234)!.inertia!
            expect(Math.abs(i[1] - i[3]), JSON.stringify(p)).toBeLessThan(1e-6)
            expect(Math.abs(i[2] - i[6])).toBeLessThan(1e-6)
            expect(Math.abs(i[5] - i[7])).toBeLessThan(1e-6)
        }
    })
})
