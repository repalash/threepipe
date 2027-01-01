import {beforeAll, describe, expect, it} from 'vitest'
import Module from 'manifold-3d'
import {MeshData} from '../MeshData'
import {AttrDomain, AttrName} from '../constants'
import {primitiveCube, primitiveCone} from '../generate/primitives'
import {ManifoldApi, meshBooleanManifold} from './manifoldBoolean'
import {readFileSync} from 'node:fs'
import {tessellatePolygon} from '../bake'

let api: ManifoldApi
beforeAll(async() => {
    const wasm = await Module()
    wasm.setup()
    api = wasm as unknown as ManifoldApi
})

const translate = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]
const scale = (s: number) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]
const volume = (m: MeshData) => {
    // divergence theorem over a fan triangulation of each face
    let v = 0
    const P = m.positions
    for (let f = 0; f < m.facesNum; f++) {
        const s = m.faceOffsets[f], e = m.faceOffsets[f + 1]
        const a = m.cornerVerts[s]
        for (let c = s + 1; c + 1 < e; c++) {
            const b = m.cornerVerts[c], d = m.cornerVerts[c + 1]
            v += P[3 * a] * (P[3 * b + 1] * P[3 * d + 2] - P[3 * b + 2] * P[3 * d + 1])
                - P[3 * a + 1] * (P[3 * b] * P[3 * d + 2] - P[3 * b + 2] * P[3 * d])
                + P[3 * a + 2] * (P[3 * b] * P[3 * d + 1] - P[3 * b + 1] * P[3 * d])
        }
    }
    return v / 6
}

describe('meshBooleanManifold (mesh_boolean_manifold.cc)', () => {
    it('difference of two cubes: an L-shaped solid, faces merged back to quads and n-gons, manifold', () => {
        const a = primitiveCube({size: 2}), b = primitiveCube({size: 2})
        const r = meshBooleanManifold(api, [a, b], 'DIFFERENCE', [undefined as never, translate(1, 1, 1)])
        expect(r.error).toBe('NONE')
        const m = r.mesh!
        expect(volume(m)).toBeCloseTo(8 - 1, 5)
        expect(m.validate()).toEqual([])
        // an L-block cut from a cube: 9 faces (3 untouched quads, 3 L-hexagons, 3 cut quads)
        expect(m.facesNum).toBe(9)
        const sizes = Array.from({length: m.facesNum}, (_, f) => m.faceOffsets[f + 1] - m.faceOffsets[f]).sort()
        expect(sizes).toEqual([4, 4, 4, 4, 4, 4, 6, 6, 6])
    })

    it('union and intersection volumes; intersecting edges separate the inputs', () => {
        const a = primitiveCube({size: 2}), b = primitiveCube({size: 2})
        const t = [undefined as never, translate(1, 0, 0)]
        const u = meshBooleanManifold(api, [a, b], 'UNION', t)
        const i = meshBooleanManifold(api, [a, b], 'INTERSECT', t)
        expect(volume(u.mesh!)).toBeCloseTo(12, 5)
        expect(volume(i.mesh!)).toBeCloseTo(4, 5)
        // coplanar sides: the seams between the parts of A and of B on the shared faces
        expect(u.intersectingEdges.length).toBeGreaterThan(0)
        const mat = (m: MeshData) => m.attributes.get(AttrName.materialIndex)
        expect(mat(u.mesh!)).toBeUndefined()
    })

    it('a cylinder through a cube: face attributes follow their source faces, point attributes their source points', () => {
        const a = primitiveCube({size: 2})
        a.materials = ['body']
        const cyl = primitiveCone({segments: 16, radiusBottom: 0.4, radiusTop: 0.4, depth: 4})
        cyl.materials = ['bore'] // realize_instances joins the slots: body 0, bore 1
        const w = a.attributes.ensure('w', AttrDomain.Point, 'float').data as Float32Array
        w.fill(0.5)
        const r = meshBooleanManifold(api, [a, cyl], 'DIFFERENCE')
        expect(r.error).toBe('NONE')
        const m = r.mesh!
        expect(volume(m)).toBeLessThan(8)
        expect(m.validate()).toEqual([])
        const om = Array.from(m.attributes.get(AttrName.materialIndex)!.data)
        expect(om.filter(x => x === 1).length).toBe(16) // the bore's 16 side faces come from the cylinder
        // original cube corners keep their value; new intersection points get the default
        const ow = m.attributes.get('w')!.data
        let kept = 0
        for (let v = 0; v < m.vertsNum; v++) if (ow[v] === 0.5) kept++
        expect(kept).toBe(8)
    })

    it('keeps a closed wall as it is: no face bends, no volume appears (manifold-3d 3.5.x moved it while building)', () => {
        // The town set's side wall after four window cuts (issues/open/modelling-boolean-false-clash). With 3.5.3,
        // building the Manifold flipped an edge between two faces that are not coplanar: a reveal bent by centimetres
        // and 4300 cm³ appeared, which a later INTERSECT reported as a clash in an empty window opening.
        const fx = JSON.parse(readFileSync(new URL('../../tests/fixtures/manifold-wall.json', import.meta.url), 'utf8')) as {positions: number[][], faces: number[][]}
        const wall = MeshData.fromFaces({positions: fx.positions.flat(), faces: fx.faces})
        // volume and flatness through the face tessellation, which is what a concave face needs (a fan is not)
        const exact = (m: MeshData) => {
            let v = 0, bent = 0
            const P = m.positions
            for (let f = 0; f < m.facesNum; f++) {
                const pts: number[] = []
                for (let c = m.faceOffsets[f]; c < m.faceOffsets[f + 1]; c++) pts.push(P[3 * m.cornerVerts[c]], P[3 * m.cornerVerts[c] + 1], P[3 * m.cornerVerts[c] + 2])
                const n = pts.length / 3
                let nx = 0, ny = 0, nz = 0
                for (let i = 0; i < n; i++) {
                    const a = 3 * i, b = 3 * ((i + 1) % n)
                    nx += (pts[a + 1] - pts[b + 1]) * (pts[a + 2] + pts[b + 2]); ny += (pts[a + 2] - pts[b + 2]) * (pts[a] + pts[b]); nz += (pts[a] - pts[b]) * (pts[a + 1] + pts[b + 1])
                }
                const l = Math.hypot(nx, ny, nz) || 1
                const d = (i: number) => (nx * pts[3 * i] + ny * pts[3 * i + 1] + nz * pts[3 * i + 2]) / l
                for (let i = 1; i < n; i++) bent = Math.max(bent, Math.abs(d(i) - d(0)))
                const t: number[] = []
                tessellatePolygon(pts, t)
                for (let k = 0; k < t.length; k += 3) {
                    const [a, b, c] = [3 * t[k], 3 * t[k + 1], 3 * t[k + 2]]
                    v += pts[a] * (pts[b + 1] * pts[c + 2] - pts[b + 2] * pts[c + 1]) - pts[a + 1] * (pts[b] * pts[c + 2] - pts[b + 2] * pts[c]) + pts[a + 2] * (pts[b] * pts[c + 1] - pts[b + 1] * pts[c])
                }
            }
            return {volume: v / 6, bent}
        }
        const before = exact(wall)
        expect(before.bent).toBeLessThan(1e-5)
        // a Boolean with a cube far away must give back the wall unchanged, plus the cube
        const r = meshBooleanManifold(api, [wall, primitiveCube({size: 1})], 'UNION', [undefined as never, translate(100, 0, 0)])
        expect(r.error).toBe('NONE')
        const after = exact(r.mesh!)
        expect(after.bent).toBeLessThan(1e-5) // 3.5.3: 0.031 m
        expect(Math.abs(after.volume - (before.volume + 1))).toBeLessThan(1e-6)
    })

    it('subtracting a plane trims (the TrimByPlane special case); a non-manifold operand is reported', () => {
        const a = primitiveCube({size: 2})
        const plane = MeshData.fromFaces({positions: [-3, -3, 0.5, 3, -3, 0.5, 3, 3, 0.5, -3, 3, 0.5], faces: [[0, 1, 2, 3]]})
        const r = meshBooleanManifold(api, [a, plane], 'DIFFERENCE')
        expect(r.error).toBe('NONE')
        expect(volume(r.mesh!)).toBeCloseTo(4 * 0.5, 5) // TrimByPlane keeps the half the quad's normal (+z) points into
        const open = MeshData.fromFaces({positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], faces: [[0, 1, 2]]})
        const bad = meshBooleanManifold(api, [a, open, a], 'UNION', [undefined as never, undefined as never, scale(0.5)])
        expect(bad.error).toBe('NON_MANIFOLD')
        expect(bad.nonManifoldMeshIndices).toEqual([1])
    })
})
