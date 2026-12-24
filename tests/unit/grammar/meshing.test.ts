/**
 * bevy_symbios_shape 0.11.0's tests, ported (Node): src/mesh.rs, src/transform.rs, src/registry.rs, src/cache.rs,
 * src/spawner.rs, src/mass.rs, src/label.rs, src/snap.rs, src/events.rs (their `#[cfg(test)]` modules) and
 * tests/language_0_3.rs. The ECS parts become the port's data: an entity with `Mesh3d` is a spawned terminal with a
 * mesh, a component a field (spawn.ts); the observer of `SpawnShapeRequest` is `spawnShape`.
 */
import {describe, expect, test} from 'vitest'
import {
    buildPolygonFace, buildProfiledMesh, buildProfiledMeshWith, buildRoundPrism, buildTaperedCuboid, buildTrapezoidFace,
    buildTriangleFace, DEFAULT_MESH_CACHE_CAPACITY, DEFAULT_ROUND_SEGMENTS, earClip, f32Bits, type FaceProfile, Interpreter,
    isShapeError, type MeshCacheKey, meshCacheKeyBoxed, type MeshData, parseOps, parseStatement, profileKeyFromProfile,
    quatFromAxisAngle, type Scope, scopeNew, scopeToTransform, ShapeMeshCache, ShapeRegistry, snapPlaneFrom, snapPlanesByLabel,
    spawnShape, stringToHue, terminalLabelIs, terminalMassFrom, terminalQuery,
} from '../../../generators/src/lib/grammar/index.js'

type V3 = [number, number, number]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a: V3) => Math.sqrt(dot(a, a))
const norm = (a: V3): V3 => {
    const l = len(a)
    return [a[0] / l, a[1] / l, a[2] / l]
}

function positionsOf(m: MeshData): V3[] {
    return Array.from({length: m.positions.length / 3}, (_, i) => [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]])
}

function normalsOf(m: MeshData): V3[] {
    return Array.from({length: m.normals.length / 3}, (_, i) => [m.normals[3 * i], m.normals[3 * i + 1], m.normals[3 * i + 2]])
}

function uvsOf(m: MeshData): [number, number][] {
    return Array.from({length: m.uvs.length / 2}, (_, i) => [m.uvs[2 * i], m.uvs[2 * i + 1]])
}

/**
 * Every triangle's winding agrees with its vertex normals: `cross(v1 − v0, v2 − v0)` points as the normal (else the
 * solid renders inside out under backface culling, the failure that shipped in 0.6.0).
 */
function assertWindingMatchesNormals(m: MeshData, what: string) {
    const pos = positionsOf(m), normals = normalsOf(m)
    for (let t = 0; t < m.indices.length; t += 3) {
        const [i0, i1, i2] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]]
        const geometric = cross(sub(pos[i1], pos[i0]), sub(pos[i2], pos[i0]))
        if (dot(geometric, geometric) < 1e-12) continue // a degenerate sliver (a cone's apex)
        const shaded: V3 = [0, 1, 2].map(k => (normals[i0][k] + normals[i1][k] + normals[i2][k]) / 3) as V3
        expect(dot(norm(geometric), norm(shaded)), `${what}: triangle ${i0},${i1},${i2} is wound against its normal`).toBeGreaterThan(0)
    }
}

describe('mesh.rs', () => {
    // ── round cross-sections (0.6)
    test('round_prism_winding_faces_outward', () => {
        for (const [taper, what] of [[0, 'cylinder'], [0.35, 'frustum'], [1, 'cone']] as const) {
            assertWindingMatchesNormals(buildRoundPrism(taper, [2, 5, 1.2], false, 16), what)
        }
    })

    test('cuboid_winding_faces_outward', () => {
        for (const taper of [0, 0.5, 1]) assertWindingMatchesNormals(buildTaperedCuboid(taper, [2, 3, 1], false), 'cuboid')
    })

    test('round_prism_fits_the_unit_footprint', () => {
        for (const p of positionsOf(buildRoundPrism(0, [2, 5, 2], false, 24))) {
            // in the unit box, and the ring a circle in unit space (the scale makes it an ellipse)
            expect(Math.abs(p[0]) <= 0.5 + 1e-5 && Math.abs(p[2]) <= 0.5 + 1e-5).toBe(true)
            expect(Math.abs(p[1]) <= 0.5 + 1e-5).toBe(true)
            expect(Math.hypot(p[0], p[2])).toBeLessThanOrEqual(0.5 + 1e-5)
        }
    })

    test('round_prism_segment_count_drives_tessellation', () => {
        const coarse = positionsOf(buildRoundPrism(0, [1, 1, 1], false, 8))
        const fine = positionsOf(buildRoundPrism(0, [1, 1, 1], false, 64))
        expect(fine.length).toBeGreaterThan(coarse.length * 4)
        // the side ring is (segments + 1) seam-doubled pairs, the caps (1 centre + segments + 1 ring) each
        const seg = 8
        expect(coarse.length).toBe((seg + 1) * 2 + 2 * (seg + 2))
    })

    test('cone_collapses_the_top_ring_and_drops_the_top_cap', () => {
        const cyl = positionsOf(buildRoundPrism(0, [1, 1, 1], false, 16))
        const cone = positionsOf(buildRoundPrism(1, [1, 1, 1], false, 16))
        expect(cone.length).toBeLessThan(cyl.length)
        for (const p of cone.filter(q => q[1] > 0.49)) expect(Math.hypot(p[0], p[2])).toBeLessThan(1e-5)
    })

    test('frustum_top_radius_follows_taper', () => {
        const topR = Math.max(0, ...positionsOf(buildRoundPrism(0.5, [1, 1, 1], false, 16)).filter(p => p[1] > 0.49).map(p => Math.hypot(p[0], p[2])))
        // taper 0.5: top scale 0.5, radius 0.25 in unit space
        expect(Math.abs(topR - 0.25)).toBeLessThan(1e-5)
    })

    test('round_uvs_tile_in_world_space_and_stretch_on_demand', () => {
        // a 2 × 5 × 2 scope: a radius-1 circle's circumference is TAU
        const tiled = uvsOf(buildRoundPrism(0, [2, 5, 2], false, 32))
        expect(Math.abs(Math.max(0, ...tiled.map(uv => uv[0])) - 2 * Math.PI)).toBeLessThan(0.05)
        expect(Math.abs(Math.max(0, ...tiled.map(uv => uv[1])) - 5)).toBeLessThan(1e-4)
        const stretched = uvsOf(buildRoundPrism(0, [2, 5, 2], true, 32))
        expect(Math.abs(Math.max(0, ...stretched.map(uv => uv[0])) - 1)).toBeLessThan(1e-5)
        expect(Math.abs(Math.max(0, ...stretched.map(uv => uv[1])) - 1)).toBeLessThan(1e-5)
    })

    test('round_prism_indices_reference_real_vertices', () => {
        for (const taper of [0, 0.5, 1]) {
            const m = buildRoundPrism(taper, [1, 1, 1], false, 12)
            const n = m.positions.length / 3
            expect(m.indices.length).toBeGreaterThan(0)
            expect(m.indices.length % 3).toBe(0)
            expect(Array.from(m.indices).every(i => i < n), `taper ${taper}`).toBe(true)
        }
    })

    test('build_profiled_mesh_with_routes_round_only_for_volume_profiles', () => {
        expect(buildProfiledMeshWith('Rectangle', [1, 1, 1], false, 0).positions.length / 3).toBe(24)
        expect(buildProfiledMeshWith('Rectangle', [1, 1, 1], false, 24).positions.length / 3).toBeGreaterThan(24)
        // flat profiles ignore roundness: a roof panel stays a panel
        const tri: FaceProfile = {Triangle: {peak_offset: 0.5}}
        expect(buildProfiledMeshWith(tri, [1, 1, 1], false, 24).positions).toEqual(buildProfiledMeshWith(tri, [1, 1, 1], false, 0).positions)
        // fewer than 3 segments: the box
        expect(buildProfiledMeshWith('Rectangle', [1, 1, 1], false, 2).positions.length / 3).toBe(24)
    })

    test('box_has_correct_vertex_count', () => {
        expect(buildTaperedCuboid(0, [1, 1, 1], false).positions.length / 3).toBe(24)
    })

    test('box_has_correct_index_count', () => {
        expect(buildTaperedCuboid(0, [1, 1, 1], false).indices.length).toBe(36)
    })

    test('pyramid_has_same_structure', () => {
        expect(buildTaperedCuboid(1, [1, 1, 1], false).positions.length / 3).toBe(24)
    })

    test('winding_is_ccw_from_outside', () => {
        for (const taper of [0, 0.5, 1]) {
            const m = buildTaperedCuboid(taper, [1, 1, 1], false)
            const pos = positionsOf(m), normals = normalsOf(m)
            for (let t = 0; t < m.indices.length; t += 3) {
                const [i0, i1, i2] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]]
                const computed = cross(sub(pos[i1], pos[i0]), sub(pos[i2], pos[i0]))
                // degenerate triangles (taper 1 collapses the top face to a point)
                if (dot(computed, computed) < 1e-10) continue
                expect(dot(computed, normals[i0]), `CW winding at taper=${taper}: tri (${i0},${i1},${i2})`).toBeGreaterThan(0)
            }
        }
    })

    test('uvs_have_correct_orientation_and_scale', () => {
        const uvs = uvsOf(buildTaperedCuboid(0, [4, 3, 2], false)) // w=4, h=3, d=2
        // 0..4 bottom, 4..8 top, 8..12 front, 12..16 back, 16..20 left, 20..24 right
        expect(uvs[0]).toEqual([0, 0])
        expect(uvs[1]).toEqual([4, 0])
        expect(uvs[2]).toEqual([4, 2])
        expect(uvs[3]).toEqual([0, 2])
        expect(uvs[4]).toEqual([0, 0])
        expect(uvs[5]).toEqual([0, 2])
        expect(uvs[6]).toEqual([4, 2])
        expect(uvs[7]).toEqual([4, 0])
        // front: the camera looks along +Z, so right is −X
        expect(uvs[8]).toEqual([0, 3])
        expect(uvs[9]).toEqual([4, 3])
        expect(uvs[10]).toEqual([4, 0])
        expect(uvs[11]).toEqual([0, 0])
        // left: U→Z, V h at the bottom, 0 at the top
        expect(uvs[16]).toEqual([0, 3])
        expect(uvs[17]).toEqual([2, 3])
        expect(uvs[18]).toEqual([2, 0])
        expect(uvs[19]).toEqual([0, 0])
    })

    test('tapered_side_face_uvs_narrow_at_top', () => {
        const uvs = uvsOf(buildTaperedCuboid(1, [4, 3, 2], false)) // a pyramid: shrink 0.5
        // the front's top corners meet at the centre: U ∈ [s·w, (1 − s)·w] = [2, 2]
        expect(Math.abs(uvs[10][0] - 2)).toBeLessThan(1e-5)
        expect(Math.abs(uvs[11][0] - 2)).toBeLessThan(1e-5)
    })

    test('normals_are_unit_length', () => {
        for (const n of normalsOf(buildTaperedCuboid(0.5, [1, 1, 1], false))) expect(Math.abs(len(n) - 1)).toBeLessThan(1e-5)
    })

    // ── build_triangle_face
    test('triangle_face_vertex_count', () => {
        expect(buildTriangleFace(0.5, [4, 3, 0], false).positions.length / 3).toBe(6)
    })

    test('triangle_face_index_count', () => {
        expect(buildTriangleFace(0.5, [4, 3, 0], false).indices.length).toBe(6)
    })

    test('triangle_face_front_winding_is_ccw', () => {
        const p = positionsOf(buildTriangleFace(0.5, [1, 1, 1], false))
        expect(cross(sub(p[1], p[0]), sub(p[2], p[0]))[2]).toBeGreaterThan(0)
    })

    test('triangle_face_uvs_correct', () => {
        const uvs = uvsOf(buildTriangleFace(0.5, [4, 3, 0], false))
        expect(Math.abs(uvs[0][0])).toBeLessThan(1e-5)
        expect(Math.abs(uvs[0][1] - 3)).toBeLessThan(1e-5)
        expect(Math.abs(uvs[1][0] - 4)).toBeLessThan(1e-5)
        expect(Math.abs(uvs[2][0] - 2)).toBeLessThan(1e-5)
        expect(Math.abs(uvs[2][1])).toBeLessThan(1e-5)
    })

    test('triangle_face_normals_are_unit', () => {
        for (const n of normalsOf(buildTriangleFace(0.3, [5, 4, 0], false))) expect(Math.abs(len(n) - 1)).toBeLessThan(1e-5)
    })

    // ── build_trapezoid_face
    test('trapezoid_face_vertex_count', () => {
        expect(buildTrapezoidFace(0.5, 0.25, [10, 5, 0], false).positions.length / 3).toBe(8)
    })

    test('trapezoid_face_index_count', () => {
        expect(buildTrapezoidFace(0.5, 0.25, [10, 5, 0], false).indices.length).toBe(12)
    })

    test('trapezoid_face_front_winding_is_ccw', () => {
        const p = positionsOf(buildTrapezoidFace(0.5, 0.25, [1, 1, 1], false))
        expect(cross(sub(p[1], p[0]), sub(p[2], p[0]))[2]).toBeGreaterThan(0)
    })

    test('trapezoid_face_uvs_correct', () => {
        // top_width 0.5, offset_x 0.25: the top edge over [0.25, 0.75] of the width
        const uvs = uvsOf(buildTrapezoidFace(0.5, 0.25, [10, 5, 0], false))
        expect(Math.abs(uvs[0][0])).toBeLessThan(1e-5)
        expect(Math.abs(uvs[0][1] - 5)).toBeLessThan(1e-5)
        expect(Math.abs(uvs[1][0] - 10)).toBeLessThan(1e-5)
        expect(Math.abs(uvs[2][0] - 7.5)).toBeLessThan(1e-5)
        expect(Math.abs(uvs[2][1])).toBeLessThan(1e-5)
        expect(Math.abs(uvs[3][0] - 2.5)).toBeLessThan(1e-5)
        expect(Math.abs(uvs[3][1])).toBeLessThan(1e-5)
    })

    // ── ear_clip
    test('ear_clip_triangle', () => {
        expect(earClip([[0, 0], [1, 0], [0.5, 1]])).toEqual([[0, 1, 2]])
    })

    test('ear_clip_square_gives_two_triangles', () => {
        const tris = earClip([[0, 0], [1, 0], [1, 1], [0, 1]])
        expect(tris.length).toBe(2)
        for (const tri of tris) for (const i of tri) expect(i).toBeLessThan(4)
    })

    test('ear_clip_pentagon_gives_three_triangles', () => {
        const tau = Math.fround(Math.PI * 2)
        const verts = Array.from({length: 5}, (_, i) => {
            const t = Math.fround(Math.fround(tau * i) / 5)
            return [Math.fround(Math.cos(t)), Math.fround(Math.sin(t))] as [number, number]
        })
        expect(earClip(verts).length).toBe(3)
    })

    // ── build_profiled_mesh dispatch
    test('profiled_mesh_rectangle_matches_cuboid', () => {
        expect(buildProfiledMesh('Rectangle', [2, 3, 1], false).positions.length).toBe(buildTaperedCuboid(0, [2, 3, 1], false).positions.length)
    })

    test('profiled_mesh_triangle_has_six_verts', () => {
        expect(buildProfiledMesh({Triangle: {peak_offset: 0.5}}, [4, 3, 0], false).positions.length / 3).toBe(6)
    })

    test('profiled_mesh_trapezoid_has_eight_verts', () => {
        expect(buildProfiledMesh({Trapezoid: {top_width: 0.5, offset_x: 0.25}}, [10, 5, 0], false).positions.length / 3).toBe(8)
    })

    test('profiled_mesh_polygon_square_has_eight_verts', () => {
        const m = buildProfiledMesh({Polygon: [[0, 0], [1, 0], [1, 1], [0, 1]]}, [4, 4, 0], false)
        expect(m.positions.length / 3).toBe(8) // 4 front + 4 back
        expect(buildPolygonFace([[0, 0], [1, 0], [1, 1], [0, 1]], [4, 4, 0], false).positions).toEqual(m.positions)
    })
})

describe('transform.rs', () => {
    const scope = (p: V3, size: V3, rotation: [number, number, number, number] = [0, 0, 0, 1]): Scope => scopeNew(p, rotation, size)

    test('identity_scope_centroid_at_half_size', () => {
        const t = scopeToTransform(scope([0, 0, 0], [4, 6, 2]))
        expect(len(sub(t.translation, [2, 3, 1]))).toBeLessThan(1e-5)
        expect(len(sub(t.scale, [4, 6, 2]))).toBeLessThan(1e-5)
    })

    test('offset_scope_centroid_is_correct', () => {
        // at (10, 0, 0), size (2, 4, 2): the centroid at (11, 2, 1)
        expect(len(sub(scopeToTransform(scope([10, 0, 0], [2, 4, 2])).translation, [11, 2, 1]))).toBeLessThan(1e-5)
    })

    test('rotation_is_preserved', () => {
        const t = scopeToTransform(scope([0, 0, 0], [2, 2, 2], quatFromAxisAngle([0, 1, 0], Math.PI / 2)))
        // right-hand rule: +90° about Y takes +Z to +X
        const [x, y, z, w] = t.rotation
        const v: V3 = [0, 0, 1], u: V3 = [x, y, z]
        const c1 = cross(u, v), c2 = cross(u, c1)
        const forward: V3 = [0, 1, 2].map(k => v[k] + 2 * (w * c1[k] + c2[k])) as V3
        expect(len(sub(forward, [1, 0, 0]))).toBeLessThan(1e-5)
    })
})

describe('registry.rs', () => {
    test('register_and_retrieve_mesh', () => {
        const registry = new ShapeRegistry<object, unknown>()
        const scene = {}
        registry.registerMesh('Window', scene)
        expect(registry.getMesh('Window')).toBe(scene)
        expect(registry.getMesh('Door')).toBeUndefined()
    })

    test('round_opt_in_by_mesh_or_material', () => {
        const registry = new ShapeRegistry()
        expect(registry.roundSegmentsFor('Column', undefined)).toBe(0)
        registry.registerRoundMesh('Column')
        registry.registerRoundMaterial('Pipe')
        expect(registry.roundSegmentsFor('Column', undefined)).toBe(DEFAULT_ROUND_SEGMENTS)
        expect(registry.roundSegmentsFor('Anything', 'Pipe')).toBe(DEFAULT_ROUND_SEGMENTS)
        expect(registry.roundSegmentsFor('Wall', 'Brick')).toBe(0)
    })

    test('round_segments_are_clamped', () => {
        const registry = new ShapeRegistry()
        registry.registerRoundMesh('Silo')
        registry.setRoundSegments(1)
        expect(registry.roundSegments(), 'clamped up to the minimum').toBe(3)
        registry.setRoundSegments(9999)
        expect(registry.roundSegments(), 'clamped to the ceiling').toBe(256)
        expect(registry.roundSegmentsFor('Silo', undefined)).toBe(256)
    })

    test('resolve_material_falls_back_to_default', () => {
        const registry = new ShapeRegistry<unknown, string>()
        registry.defaultMaterial = 'default'
        expect(registry.resolveMaterial('Brick')).toBe('default')
        expect(registry.resolveMaterial(undefined)).toBe('default')
    })

    test('resolve_material_returns_registered_handle', () => {
        const registry = new ShapeRegistry<unknown, {color: number[]}>()
        const brick = {color: [0.8, 0.4, 0.2]}
        registry.registerMaterial('Brick', brick)
        registry.defaultMaterial = {color: [1, 1, 1]}
        expect(registry.resolveMaterial('Brick')).toBe(brick)
    })
})

describe('cache.rs', () => {
    const keyN = (n: number): MeshCacheKey => ({profile: 'Rectangle', size_x_bits: n, size_y_bits: 0, size_z_bits: 0, stretch_uvs: false, round_segments: 0})
    const handle = () => ({})

    test('key_round_trips_for_all_profiles', () => {
        const r = profileKeyFromProfile('Rectangle')
        const t = profileKeyFromProfile({Taper: 0.5})
        const tri = profileKeyFromProfile({Triangle: {peak_offset: 0.4}})
        const trap = profileKeyFromProfile({Trapezoid: {top_width: 0.6, offset_x: 0.2}})
        const poly = profileKeyFromProfile({Polygon: [[0, 0], [1, 0], [1, 1]]})
        expect(r).not.toEqual(t)
        expect(t).not.toEqual(tri)
        expect(tri).not.toEqual(trap)
        expect(trap).not.toEqual(poly)
        expect(tri).toEqual({Triangle: f32Bits(0.4)})
    })

    test('get_or_insert_increments_counters', () => {
        const cache = new ShapeMeshCache<object>()
        const key: MeshCacheKey = {profile: 'Rectangle', size_x_bits: f32Bits(1), size_y_bits: f32Bits(2), size_z_bits: f32Bits(3), stretch_uvs: false, round_segments: 0}
        const h1 = cache.getOrInsertWith(key, handle)
        const h2 = cache.getOrInsertWith({...key}, handle)
        expect(h2, 'same key should yield the same handle').toBe(h1)
        expect(cache.misses()).toBe(1)
        expect(cache.hits()).toBe(1)
        expect(cache.len()).toBe(1)
    })

    test('round_segments_participate_in_the_key', () => {
        const boxed = meshCacheKeyBoxed('Rectangle', [1, 1, 1], false)
        const round = {...boxed, round_segments: 24}
        expect(boxed, 'a round terminal must not reuse box geometry').not.toEqual(round)
        expect(boxed.round_segments).toBe(0)
    })

    test('lru_eviction_bounds_the_map_and_keeps_recent_entries', () => {
        const cache = ShapeMeshCache.withCapacity<object>(10)
        // fill to the ceiling, then touch key 0 so it is the most recent
        for (let n = 0; n < 10; n++) cache.getOrInsertWith(keyN(n), handle)
        expect(cache.len()).toBe(10)
        expect(cache.evictions()).toBe(0)
        cache.getOrInsertWith(keyN(0), handle)
        // one more insert evicts down to the 90% mark
        cache.getOrInsertWith(keyN(99), handle)
        expect(cache.len()).toBeLessThanOrEqual(10)
        expect(cache.evictions()).toBeGreaterThanOrEqual(1)
        expect(cache.get(keyN(0)), 'recently used entry evicted').toBeDefined()
        expect(cache.get(keyN(99)), 'newest entry evicted').toBeDefined()
        expect(cache.get(keyN(1)), 'LRU victim survived').toBeUndefined()
    })

    test('eviction_never_overshoots_under_sustained_churn', () => {
        const cache = ShapeMeshCache.withCapacity<object>(16)
        for (let n = 0; n < 500; n++) {
            cache.getOrInsertWith(keyN(n), handle)
            expect(cache.len(), `ceiling breached at n=${n}`).toBeLessThanOrEqual(16)
        }
        expect(cache.evictions()).toBeGreaterThan(0)
    })

    test('unbounded_cache_never_evicts', () => {
        const cache = ShapeMeshCache.unbounded<object>()
        expect(cache.capacity()).toBeUndefined()
        for (let n = 0; n < 200; n++) cache.getOrInsertWith(keyN(n), handle)
        expect(cache.len()).toBe(200)
        expect(cache.evictions()).toBe(0)
    })

    test('set_capacity_evicts_immediately', () => {
        const cache = ShapeMeshCache.unbounded<object>()
        for (let n = 0; n < 50; n++) cache.getOrInsertWith(keyN(n), handle)
        cache.setCapacity(10)
        expect(cache.len()).toBeLessThanOrEqual(10)
        // raising the ceiling again keeps what survived
        const survived = cache.len()
        cache.setCapacity(100)
        expect(cache.len()).toBe(survived)
    })

    test('default_cache_is_bounded', () => {
        expect(new ShapeMeshCache().capacity()).toBe(DEFAULT_MESH_CACHE_CAPACITY)
    })

    test('clear_drops_entries_but_keeps_stats', () => {
        const cache = new ShapeMeshCache<object>()
        cache.getOrInsertWith({profile: 'Rectangle', size_x_bits: 0, size_y_bits: 0, size_z_bits: 0, stretch_uvs: false, round_segments: 0}, handle)
        cache.clear()
        expect(cache.len()).toBe(0)
        expect(cache.misses()).toBe(1)
        cache.resetStats()
        expect(cache.misses()).toBe(0)
    })
})

/** A spawn of statement lines (the spawner tests' `spawn_grammar`) */
function spawnGrammar(lines: string[], root: string, footprint: Scope, registry = new ShapeRegistry<string, string>(), cache = new ShapeMeshCache<MeshData>()) {
    const interp = new Interpreter()
    for (const line of lines) interp.addStatement(parseStatement(line))
    return spawnShape(interp, footprint, root, registry, cache)
}

const unitFootprint = () => scopeNew([0, 0, 0], [0, 0, 0, 1], [2, 0, 2])

function spawnOps(ops: string, registry = new ShapeRegistry<string, string>(), cache = new ShapeMeshCache<MeshData>()) {
    const interp = new Interpreter()
    interp.addRule('Lot', parseOps(ops))
    return spawnShape(interp, unitFootprint(), 'Lot', registry, cache)
}

describe('spawner.rs', () => {
    test('string_to_hue_is_in_range', () => {
        for (const id of ['Window', 'Door', 'Roof', 'Ground', 'Wall', '']) {
            const h = stringToHue(id)
            expect(h >= 0 && h < 360, `hue ${h} out of range for '${id}'`).toBe(true)
        }
    })

    test('string_to_hue_is_stable', () => {
        expect(stringToHue('Building')).toBe(stringToHue('Building'))
    })

    test('label_component_mirrors_the_grammar_class', () => {
        const s = spawnGrammar([
            'Lot --> Split(X) { ~1: Tagged | ~1: Plain }', 'Tagged --> Extrude(2) Label("roof") I("Tile")', 'Plain --> Extrude(2) I("Wall")',
        ], 'Lot', unitFootprint())
        const labels = s.terminals.flatMap(t => t.label === undefined ? [] : [t.label])
        expect(labels, 'only the labelled branch should carry a TerminalLabel').toEqual(['roof'])
    })

    test('round_registration_changes_the_baked_mesh', () => {
        const grammar = ['Lot --> Extrude(3) Mat("Marble") I("Column")']
        const boxed = spawnGrammar(grammar, 'Lot', unitFootprint())
        const registry = new ShapeRegistry<string, string>()
        registry.registerRoundMesh('Column')
        const round = spawnGrammar(grammar, 'Lot', unitFootprint(), registry)
        const vertCount = (s: typeof boxed) => {
            const meshes = s.terminals.filter(t => t.mesh)
            expect(meshes.length, 'expected exactly one terminal').toBe(1)
            return meshes[0].mesh!.positions.length / 3
        }
        expect(vertCount(boxed), 'default stays a cuboid').toBe(24)
        expect(vertCount(round), 'registered round mesh must bake an elliptical prism').toBeGreaterThan(24)
    })

    test('mass_component_inserted_when_density_present', () => {
        const masses = spawnOps('Extrude(2) Mat("Stone", 1800) I("Wall")').terminals.flatMap(t => t.mass ? [t.mass.mass] : [])
        expect(masses.length).toBeGreaterThanOrEqual(1)
        expect(masses.every(m => m > 0 && Number.isFinite(m))).toBe(true)
    })

    test('snap_planes_resource_populated_after_spawn', () => {
        // RegSnap("walls") records the six face planes of the scope
        const planes = spawnOps('Extrude(2) RegSnap("walls") I("Wall")').snapPlanes
        expect(planes.length, 'RegSnap should record 6 face planes').toBe(6)
        expect(planes.every(p => p.label === 'walls')).toBe(true)
        expect(planes.every(p => len(p.normal) > 0.99), 'normals should be unit length').toBe(true)
    })

    test('last_derived_model_populated_and_overlaps_query_works', () => {
        const s = spawnOps('Extrude(2) I("Wall")')
        expect(s.model.terminals.length).toBeGreaterThan(0)
        const query = terminalQuery(s.model)
        expect(query.overlaps(scopeNew([0.5, 0.5, 0.5], [0, 0, 0, 1], [0.5, 0.5, 0.5])), 'near scope should overlap').toBe(true)
        expect(query.overlaps(scopeNew([100, 100, 100], [0, 0, 0, 1], [0.5, 0.5, 0.5])), 'far scope should not overlap').toBe(false)
    })

    test('snap_planes_resource_empty_when_no_regsnap', () => {
        expect(spawnOps('Extrude(2) I("Wall")').snapPlanes).toEqual([])
    })

    test('mesh_cache_reuses_handles_across_spawns', () => {
        const cache = new ShapeMeshCache<MeshData>()
        spawnOps('Extrude(2) I("Wall")', undefined, cache)
        const [hits, misses, size] = [cache.hits(), cache.misses(), cache.len()]
        expect(misses).toBeGreaterThanOrEqual(1)
        expect(hits).toBe(0)
        spawnOps('Extrude(2) I("Wall")', undefined, cache)
        expect(cache.misses(), 'second spawn must not miss').toBe(misses)
        expect(cache.hits(), 'second spawn must register hits').toBeGreaterThan(hits)
        expect(cache.len(), 'cache size should not grow on identical second spawn').toBe(size)
    })

    test('mass_component_absent_when_no_density', () => {
        expect(spawnOps('Extrude(2) I("Wall")').terminals.filter(t => t.mass).length).toBe(0)
    })
})

describe('mass.rs, label.rs, snap.rs', () => {
    test('from_upstream_box_mass_properties', () => {
        const c = terminalMassFrom({mass: 12.5, centroid: [1, 2, 3], inertia: [1, 0, 0, 0, 1, 0, 0, 0, 1]})
        expect(c.mass).toBe(12.5)
        expect(c.centroid).toEqual([1, 2, 3])
        expect(c.inertia).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1])
    })

    test('from_upstream_taper_no_inertia', () => {
        expect(terminalMassFrom({mass: 5, centroid: [0, 0, 0], inertia: null}).inertia).toBeUndefined()
    })

    test('class_matching_and_conversion', () => {
        expect(terminalLabelIs('roof', 'roof')).toBe(true)
        expect(terminalLabelIs('roof', 'walls')).toBe(false)
    })

    test('from_upstream_downcasts_f64_to_f32', () => {
        const plane = snapPlaneFrom({point: [1.5, 2.5, 3.5], normal: [0, 1, 0], label: 'bays'})
        expect(plane).toEqual({point: [1.5, 2.5, 3.5], normal: [0, 1, 0], label: 'bays'})
        expect(snapPlaneFrom({point: [0.1, 0, 0], normal: [0, 1, 0], label: ''}).point[0]).toBe(Math.fround(0.1))
    })

    test('by_label_filters', () => {
        const planes = [
            {point: [0, 0, 0] as V3, normal: [0, 1, 0] as V3, label: 'a'},
            {point: [0, 0, 0] as V3, normal: [1, 0, 0] as V3, label: 'b'},
            {point: [0, 0, 0] as V3, normal: [0, 0, 1] as V3, label: 'a'},
        ]
        expect(snapPlanesByLabel(planes, 'a').length).toBe(2)
        expect(snapPlanesByLabel(planes, 'b').length).toBe(1)
        expect(snapPlanesByLabel(planes, 'c').length).toBe(0)
    })
})

describe('events.rs (the observer of SpawnShapeRequest is spawnShape)', () => {
    test('observer_spawns_entity_on_request', () => {
        const s = spawnOps('Extrude(2) I("Wall")')
        expect(s.terminals.length).toBeGreaterThan(0)
        expect(s.model.terminals.length, 'LastDerivedModel should be populated').toBeGreaterThan(0)
    })

    test('observer_emits_failed_on_invalid_scope', () => {
        // an unknown root rule is an implicit terminal, so a NaN scope size makes derive() fail
        const interp = new Interpreter()
        interp.addRule('Lot', parseOps('Extrude(2) I("Wall")'))
        let err: unknown
        try {
            spawnShape(interp, scopeNew([0, 0, 0], [0, 0, 0, 1], [NaN, 0, 1]), 'Lot', new ShapeRegistry(), new ShapeMeshCache())
        } catch (e) {
            err = e
        }
        expect(isShapeError(err) && err.kind).toBe('InvalidNumericValue')
    })
})

describe('tests/language_0_3.rs', () => {
    // a grammar leaning on most of the 0.3 additions at once
    const GRAMMAR = [
        'const FloorH = 3.0', 'attr Floors = 3', 'style Tall { Floors = 6 }',
        'Lot     --> ShapeL(6, 5) { Shape: Wing | Remainder: Court }', 'Court   --> Scatter(Top, 4) { Shrub }',
        'Shrub   --> Size(0.6, 0.8, 0.6) I("Shrub")', 'Wing    --> Extrude(Floors * FloorH) Massing',
        'Massing --> Split(Y) { FloorH: Ground | ~1: Upper | 2: Cap }', 'Ground  --> Comp(Faces) { Side: Portico | Top: NIL | Bottom: NIL }',
        'Portico --> when(scope.x < 3): Wall | else: Split(X) { 0.5: Wall | { 0.6: Column | ~1: Gap }* | 0.5: Wall }',
        'Column  --> Extrude(0.5) Taper(0.15) I("Column")', 'Gap     --> Extrude(0.05) I("Gap")',
        'Upper   --> Comp(Faces) { Side: FloorBands | Top: NIL | Bottom: NIL }',
        // bands first, then bays: the storey count shows in the terminal count
        'FloorBands --> Repeat(Y, FloorH) { Facade }',
        'Facade  --> when(scope.x < 2.5): Wall | else: Repeat(X, 2.2) { Bay }', 'Bay     --> Pick("win") { 50% WinA | 50% WinB }',
        'WinA    --> Extrude(0.1) I("WinA")', 'WinB    --> Extrude(0.1) I("WinB")',
        'Cap     --> Roof(Hip, height=2, overhang=0.3) { Slope: Tiles | _: Wall }', 'Tiles   --> Label("roof") I("Tile")',
        'Wall    --> Extrude(0.3) I("Wall")',
    ]
    const footprint = () => scopeNew([0, 0, 0], [0, 0, 0, 1], [16, 0, 14])
    const buildInterpreter = (style: string | undefined, seed: number) => {
        const interp = new Interpreter()
        for (const line of GRAMMAR) interp.addStatement(parseStatement(line))
        if (style) interp.setStyle(style)
        interp.seed = seed
        return interp
    }
    const spawn = (interp: Interpreter, registry = new ShapeRegistry<string, string>(), cache = new ShapeMeshCache<MeshData>()) =>
        spawnShape(interp, footprint(), 'Lot', registry, cache)
    // entities with `Mesh3d`: the terminals with a procedural mesh
    const terminalCount = (s: ReturnType<typeof spawn>) => s.terminals.filter(t => t.mesh).length

    test('feature_soup_grammar_spawns_through_the_plugin', () => {
        expect(terminalCount(spawn(buildInterpreter(undefined, 3)))).toBeGreaterThan(20)
    })

    test('styles_change_the_massing_without_touching_the_grammar', () => {
        const plain = terminalCount(spawn(buildInterpreter(undefined, 3)))
        const tall = terminalCount(spawn(buildInterpreter('Tall', 3)))
        expect(tall, 'the Tall register should add storeys').toBeGreaterThan(plain)
    })

    test('host_attribute_override_beats_the_declared_default', () => {
        const interp = buildInterpreter(undefined, 3)
        interp.setAttr('Floors', 8)
        expect(terminalCount(spawn(interp)), 'set_attr must win over the attr default').toBeGreaterThan(terminalCount(spawn(buildInterpreter(undefined, 3))))
    })

    test('occlusion_labels_reach_the_ecs', () => {
        const s = spawn(buildInterpreter(undefined, 3))
        const roofs = s.terminals.filter(t => t.label !== undefined && terminalLabelIs(t.label, 'roof')).length
        expect(roofs).toBeGreaterThan(0)
        expect(s.terminals.filter(t => t.label !== undefined).length, 'only roof terminals should be labelled').toBe(roofs)
    })

    test('pick_keeps_one_window_variant_per_derivation', () => {
        for (let seed = 0; seed < 6; seed++) {
            spawn(buildInterpreter(undefined, seed))
            const model = buildInterpreter(undefined, seed).derive(footprint(), 'Lot')
            const a = model.terminals.filter(t => t.mesh_id === 'WinA').length
            const b = model.terminals.filter(t => t.mesh_id === 'WinB').length
            expect(a > 0 || b > 0, `seed ${seed}: no windows at all`).toBe(true)
            expect(a * b, `seed ${seed}: Pick produced mixed window variants`).toBe(0)
        }
    })

    test('round_registration_swaps_geometry_not_grammar', () => {
        const boxed = spawn(buildInterpreter(undefined, 3))
        const registry = new ShapeRegistry<string, string>()
        registry.registerRoundMesh('Column')
        const round = spawn(buildInterpreter(undefined, 3), registry)
        expect(terminalCount(round), 'round rendering must not change the derivation').toBe(terminalCount(boxed))
        const maxVerts = (s: typeof boxed) => Math.max(0, ...s.terminals.flatMap(t => t.mesh ? [t.mesh.positions.length / 3] : []))
        expect(maxVerts(round), 'columns should bake as tessellated prisms once registered round').toBeGreaterThan(maxVerts(boxed))
    })

    test('mesh_cache_stays_bounded_across_reseeds', () => {
        const cache = new ShapeMeshCache<MeshData>()
        cache.setCapacity(8)
        // every reseed gives fresh scatter sizes and split geometry: the keys grow without limit, the cache must not
        for (let seed = 0; seed < 12; seed++) {
            spawn(buildInterpreter(undefined, seed), undefined, cache)
            expect(cache.len(), `seed ${seed}: cache exceeded its ceiling`).toBeLessThanOrEqual(8)
        }
        expect(cache.evictions(), 'the bounded cache should have evicted under this churn').toBeGreaterThan(0)
    })
})
