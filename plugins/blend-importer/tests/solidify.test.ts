/**
 * The Solidify modifier (Simple mode), checked against Blender's MOD_solidify_extrude.cc: which shell takes which
 * offset, the rim only on open edges of the mesh (not at UV seams), rim winding and UVs, normals kept.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {solidifyGeometry} from '../src/loader/solidify'
import {createCtx} from '../src/loader/ctx'
import {buildGeometry, MeshSource} from '../src/loader/meshBuilder'
import {mirrorGeometry, MOD_MIR_AXIS_X as MIR_X, MOD_MIR_MIRROR_U as MIR_U, MOD_MIR_MIRROR_UDIM as MIR_UDIM, MOD_MIR_NO_MERGE as MIR_NO_MERGE} from '../src/loader/mirror'
import {arrayGeometry} from '../src/loader/array'
import {createMesh} from '../src/loader/mesh'
import {createBufferGeometry} from '../src/loader/geometry'
import {fixturePath, loadBlend} from './fixtures'

const ctx = createCtx(THREE)
const RIM = 1, FLIP = 1 << 5, NOSHELL = 1 << 6

// A unit quad at z = 0 facing +z, split along x = 0.5 into two quads; `seam` splits the middle vertices (a UV seam).
function plane(seam = false) {
    const p = [0, 0, 0, 0.5, 0, 0, 0.5, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0]
    const uv = [0, 0, 0.5, 0, 0.5, 1, 0, 1, 1, 0, 1, 1]
    let index = [0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2]
    if (seam) { // copies of 1 and 2 (6 and 7) for the right half, with other UVs
        p.push(0.5, 0, 0, 0.5, 1, 0)
        uv.push(0.6, 0, 0.6, 1)
        index = [0, 1, 2, 0, 2, 3, 6, 4, 5, 6, 5, 7]
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.length).map((_, i) => i % 3 === 2 ? 1 : 0), 3))
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2))
    g.setIndex(index)
    return g
}

function triangles(g: any, from = 0, to = g.index.count) {
    const out: {c: THREE.Vector3, n: THREE.Vector3, v: number[]}[] = []
    const p = (i: number) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i)
    for (let t = from; t < to; t += 3) {
        const v = [g.index.array[t], g.index.array[t + 1], g.index.array[t + 2]]
        const [a, b, c] = v.map(p)
        out.push({c: a.clone().add(b).add(c).divideScalar(3), n: b.clone().sub(a).cross(c.clone().sub(a)).normalize(), v})
    }
    return out
}

describe('Solidify', () => {
    it('moves the copy back by the thickness, the mesh stays (offset -1)', () => {
        const out = solidifyGeometry(plane(), {offset: 0.1, offset_fac: -1, flag: RIM}, ctx)
        const z = out.attributes.position.array
        expect(z[2]).toBeCloseTo(0) // shell A: the mesh
        expect(z[6 * 3 + 2]).toBeCloseTo(-0.1) // shell B: its copy
    })

    it('makes a closed solid facing out, rim included', () => {
        const out = solidifyGeometry(plane(), {offset: 0.1, offset_fac: -1, flag: RIM}, ctx)
        const center = new THREE.Vector3(0.5, 0.5, -0.05)
        const tris = triangles(out)
        expect(tris).toHaveLength(8 + 6 * 2) // two shells of 4 triangles, 6 open edges
        for (const t of tris) expect(t.n.dot(t.c.clone().sub(center))).toBeGreaterThan(0)
        // the rim's flat normals are the face normals
        const rim = triangles(out, 24)
        for (const t of rim) {
            const n = new THREE.Vector3().fromBufferAttribute(out.attributes.normal, t.v[0])
            expect(n.dot(t.n)).toBeCloseTo(1, 5)
        }
    })

    it('faces in with Flip Normals', () => {
        const out = solidifyGeometry(plane(), {offset: 0.1, offset_fac: -1, flag: RIM | FLIP}, ctx)
        expect(out.attributes.position.array[2]).toBeCloseTo(-0.1) // the mesh takes ofs_orig
        const center = new THREE.Vector3(0.5, 0.5, -0.05)
        for (const t of triangles(out)) expect(t.n.dot(t.c.clone().sub(center))).toBeLessThan(0)
    })

    it('puts no rim at a UV seam, and gives the rim the UVs of its edge', () => {
        const out = solidifyGeometry(plane(true), {offset: 0.1, offset_fac: -1, flag: RIM}, ctx)
        const n = 8
        expect((out.index.count - 2 * 12) / 6).toBe(6) // the seam edge isn't open
        const rim = triangles(out, 24)
        const uv = (v: number) => [out.attributes.uv.array[v * 2], out.attributes.uv.array[v * 2 + 1]]
        // every rim vertex has the UV of the shell vertex at its place
        for (const t of rim) for (const v of t.v) {
            const p = new THREE.Vector3().fromBufferAttribute(out.attributes.position, v)
            const src = [...Array(2 * n).keys()].filter(s => new THREE.Vector3().fromBufferAttribute(out.attributes.position, s).distanceTo(p) < 1e-6)
            expect(src.some(s => uv(s)[0] === uv(v)[0] && uv(s)[1] === uv(v)[1])).toBe(true)
        }
    })

    it('keeps the input normals, reversed on the copy', () => {
        const out = solidifyGeometry(plane(), {offset: 0.1, offset_fac: -1, flag: RIM}, ctx)
        expect(out.attributes.normal.array[2]).toBe(1)
        expect(out.attributes.normal.array[6 * 3 + 2]).toBe(-1)
    })

    it('makes only the rim with Only Rim', () => {
        const out = solidifyGeometry(plane(), {offset: 0.1, offset_fac: -1, flag: RIM | NOSHELL}, ctx)
        expect(out.index.count).toBe(6 * 6)
    })

    it('centres the solid on the mesh with offset 0', () => {
        const out = solidifyGeometry(plane(), {offset: 0.2, offset_fac: 0, flag: RIM}, ctx)
        const z = [out.attributes.position.array[2], out.attributes.position.array[6 * 3 + 2]].sort()
        expect(z[0]).toBeCloseTo(-0.1)
        expect(z[1]).toBeCloseTo(0.1)
    })
})

// Topology from the mesh, not from positions: Blender's Solidify sees mesh vertices, so faces that only touch keep
// their own edges, and Mirror and Array copies join only where those modifiers merge them.
describe('Solidify topology', () => {
    // Quads in Blender space (z up) facing +z, given as rows of [x0, x1]; `shared` joins neighbours at their edge.
    function quads(spans: [number, number][], shared: boolean): MeshSource {
        const positions: number[] = [], cornerVerts: number[] = [], faceOffsets = [0]
        const vert = (x: number, y: number) => {
            if (shared) for (let v = 0; v < positions.length / 3; v++)
                if (positions[v * 3] === x && positions[v * 3 + 1] === y) return v
            positions.push(x, y, 0)
            return positions.length / 3 - 1
        }
        for (const [x0, x1] of spans) {
            cornerVerts.push(vert(x0, 0), vert(x1, 0), vert(x1, 1), vert(x0, 1))
            faceOffsets.push(cornerVerts.length)
        }
        return {positions, vertCount: positions.length / 3, cornerVerts, faceOffsets, faceCount: spans.length, materialSlots: 1, normalMode: 'vertex'}
    }
    const rimEdges = (out: any, input: any) => (out.index.count - 2 * input.index.count) / 6
    const solid = (g: any) => solidifyGeometry(g, {offset: 0.1, offset_fac: -1, flag: RIM}, ctx)

    it('keeps the edges of faces that only touch', () => {
        const joined = buildGeometry(quads([[0, 1], [1, 2]], true), 'joined', ctx)
        const apart = buildGeometry(quads([[0, 1], [1, 2]], false), 'apart', ctx)
        expect(joined.attributes.position.count).toBe(apart.attributes.position.count - 2) // same positions, 2 more vertices
        expect(rimEdges(solid(joined), joined)).toBe(6)
        expect(rimEdges(solid(apart), apart)).toBe(8) // a rim between them too, as in Blender
    })

    it('joins Mirror copies on the plane only when merging', () => {
        const half = buildGeometry(quads([[0, 1]], true), 'half', ctx)
        const merged = mirrorGeometry(half, {flag: MIR_X, tolerance: 0.001}, ctx)
        const apart = mirrorGeometry(half, {flag: MIR_X | MIR_NO_MERGE, tolerance: 0.001}, ctx)
        expect(rimEdges(solid(merged), merged)).toBe(6)
        expect(rimEdges(solid(apart), apart)).toBe(8)
    })

    it('keeps a mirrored UV apart on the plane, one mesh vertex for the topology', () => {
        // UVs u = x / 2: the vertex on the plane has u 0, its flipped copy u 1 (mesh_mirror.cc: 1 - u + offset)
        const src = quads([[0, 1]], true)
        src.cornerUVs = [0, 0, 0.5, 0, 0.5, 1, 0, 1]
        const half = buildGeometry(src, 'half', ctx)
        const out = mirrorGeometry(half, {flag: MIR_X | MIR_U, tolerance: 0.001}, ctx)
        const uvAt = (x: number) => {
            const us = new Set<number>()
            for (let v = 0; v < out.attributes.position.count; v++)
                if (Math.abs(out.attributes.position.getX(v) - x) < 1e-6) us.add(out.attributes.uv.getX(v))
            return [...us].sort()
        }
        expect(uvAt(0)).toEqual([0, 1]) // two render vertices on the plane
        expect(uvAt(-1)).toEqual([0.5]) // the copy of u 0.5: 1 - 0.5
        expect(rimEdges(solid(out), out)).toBe(6) // still joined on the plane
        // uv_offset_copy moves every copied UV; MIRROR_UDIM flips within the tile (u 1.25 -> 1.75)
        const tile = buildGeometry({...src, cornerUVs: [1.25, 0, 1.5, 0, 1.5, 1, 1.25, 1]}, 'tile', ctx)
        const udim = mirrorGeometry(tile, {flag: MIR_X | MIR_U | MIR_UDIM | MIR_NO_MERGE, uv_offset_copy: [2, 0]}, ctx)
        const us = [...new Set(Array.from({length: udim.attributes.uv.count}, (_, v) => udim.attributes.uv.getX(v)))].sort()
        expect(us).toEqual([1.25, 1.5, 3.5, 3.75])
    })

    it('makes a big rim (more edges than a function call takes arguments)', () => {
        // 40 000 separate triangles: 120 000 rim edges, 720 000 rim indices
        const count = 40000, p = new Float32Array(count * 9), idx = new Uint32Array(count * 3)
        for (let t = 0; t < count; t++) {
            p.set([t * 2, 0, 0, t * 2 + 1, 0, 0, t * 2, 1, 0], t * 9)
            idx.set([t * 3, t * 3 + 1, t * 3 + 2], t * 3)
        }
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.BufferAttribute(p, 3))
        g.setIndex(new THREE.BufferAttribute(idx, 1))
        expect(rimEdges(solid(g), g)).toBe(count * 3)
    })

    it('joins Array copies only with Merge, as MOD_array does', () => {
        const one = buildGeometry(quads([[0, 1]], true), 'one', ctx)
        const array = (flags: number) => arrayGeometry(one, {count: 3, offset_type: 1 << 1, scale: [1, 0, 0], flags, merge_dist: 0.01}, ctx)
        expect(rimEdges(solid(array(0)), array(0))).toBe(12)
        expect(rimEdges(solid(array(1)), array(1))).toBe(8) // a 3 × 1 strip
        // First Last: the first copy joins the last. Quads at x 0..1 and 3..4, three copies 1.5 apart: the last
        // copy's 0..1 quad lands on the first copy's 3..4 one, and only First Last joins them; the merge then drops
        // the duplicate face (mesh_merge_verts), as Blender 5.3 does: 5 faces, 20 open edges (solidify-topology-5.3.blend).
        const two = buildGeometry(quads([[0, 1], [3, 4]], true), 'two', ctx)
        const spaced = (flags: number) => arrayGeometry(two, {count: 3, offset_type: 1, offset: [1.5, 0, 0], flags, merge_dist: 0.01}, ctx)
        expect(rimEdges(solid(spaced(1)), spaced(1))).toBe(24)
        expect(spaced(3).index.count).toBe(spaced(1).index.count - 6)
        expect(rimEdges(solid(spaced(3)), spaced(3))).toBe(20)
    })
})

// solidify-topology-5.3.blend (bpy 5.3): Solidify after touching faces, Mirror, Array and Subdivision, with and without merging.
// The triangle counts are Blender's own evaluated meshes (`mesh.loop_triangles`), printed when the file was made.
const TOPOLOGY = fixturePath('solidify-topology-5.3.blend')
function listToArray(lb: any): any[] {
    const out: any[] = []
    for (let n = lb?.first, i = 0; n && i < 256; n = n.next, i++) out.push(n)
    return out
}
describe.skipIf(!TOPOLOGY)('Solidify topology, as Blender 5.3 evaluates it', () => {
    const blender: Record<string, number> = {
        Touching: 24, Joined: 20, MirrorMerge: 20, MirrorApart: 24,
        ArrayMerge: 28, ArrayApart: 36, ArrayNoFinal: 72, ArrayFinal: 60, ArrayGapMerge: 28,
        SubsurfTouching: 64, SubsurfJoined: 56, // Subdivision (level 1) before Solidify keeps the faces apart too
    }
    it('makes the same number of triangles', async() => {
        const blend = await loadBlend(TOPOLOGY!)
        const got: Record<string, number> = {}
        for (const name of Object.keys(blender)) {
            const o = (blend.objects.Object ?? []).find((x: any) => x.id?.name === 'OB' + name)
            got[name] = (createMesh(o, new WeakMap(), createCtx(THREE) as any) as any).geometry.index.count / 3
        }
        expect(got).toEqual(blender)
    })

    it('moves merged Array vertices onto the ones they merge into', async() => {
        // copies 1.005 apart, Merge distance 0.01: Blender's evaluated x (Solidify off) are 0, 1, 2.005 and 3.01
        const blend = await loadBlend(TOPOLOGY!)
        const o = (blend.objects.Object ?? []).find((x: any) => x.id?.name === 'OBArrayGapMerge')
        const array = listToArray(o.modifiers).find((m: any) => m.modifier?.type === 12)
        const g = arrayGeometry(createBufferGeometry(o.data, ctx), array, ctx)
        const xs = [...new Set(Array.from({length: g.attributes.position.count}, (_, v) => Math.round(g.attributes.position.getX(v) * 1e4) / 1e4))].sort((a, b) => a - b)
        expect(xs).toEqual([0, 1, 2.005, 3.01])
    })
})
