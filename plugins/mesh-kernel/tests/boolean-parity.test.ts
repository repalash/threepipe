/**
 * Manifold boolean against Blender 5.2.2's Boolean modifier, solver MANIFOLD (`fixtures/boolean.json`, written by
 * `gen-boolean-fixtures.py`).
 *
 * Vertices are paired by position; faces compared as cyclic vertex sequences through that pairing (winding
 * included); then the attributes: `w` (point) per paired vertex, `fw` and `material_index` (face) per paired face,
 * and the UV map per paired corner. Materials use the modifier's Index Based mode (target slots A, B; operands B).
 */

import {beforeAll, describe, expect, it} from 'vitest'
import Module from 'manifold-3d'
import {MeshData} from '../src/MeshData'
import {AttrDomain, AttrName} from '../src/constants'
import {Mat4} from '../src/math'
import {ManifoldApi, materialRemapIndexBased, meshBooleanManifold} from '../src/boolean/manifoldBoolean'
import {loadFixture} from './parity-util'
import {tessellatePolygon} from '../src/bake'

interface InputMesh { positions: number[][], faces: number[][], material: number, location: number[], rotation: number[], scale: number[] }
interface BooleanCase {
    name: string
    operation: 'DIFFERENCE' | 'UNION' | 'INTERSECT'
    target: InputMesh
    operands: InputMesh[]
    positions: number[][]
    faces: number[][]
    edges: number[][]
    material_index?: number[]
    fw?: number[]
    materials: (string | null)[]
    w?: number[]
    uv?: number[][]
}

const fixture = loadFixture<BooleanCase>('boolean.json')
const TOL = 1e-5

let api: ManifoldApi
beforeAll(async() => {
    const wasm = await Module()
    wasm.setup()
    api = wasm as unknown as ManifoldApi
})

/** The generator's input mesh with its attributes (same formulas as `make()` there). */
function build(m: InputMesh): MeshData {
    const mesh = MeshData.fromFaces({positions: m.positions.flat(), faces: m.faces})
    mesh.materials = m.material === 0 ? ['A', 'B'] : ['B']
    const mat = mesh.attributes.ensure(AttrName.materialIndex, AttrDomain.Face, 'int32').data
    for (let f = 0; f < mesh.facesNum; f++) mat[f] = m.material === 0 ? f % 2 : 0
    const fw = mesh.attributes.ensure('fw', AttrDomain.Face, 'float').data
    for (let f = 0; f < mesh.facesNum; f++) fw[f] = Math.fround(m.material + 0.01 * f)
    const w = mesh.attributes.ensure('w', AttrDomain.Point, 'float').data
    for (let v = 0; v < mesh.vertsNum; v++) w[v] = Math.fround(0.1 * m.material + 0.01 * v)
    const uv = mesh.attributes.ensure('UVMap', AttrDomain.Corner, 'float2').data
    for (let f = 0; f < mesh.facesNum; f++) {
        const s = mesh.faceOffsets[f], n = mesh.faceOffsets[f + 1] - s
        for (let k = 0; k < n; k++) {
            const a = 2 * Math.PI * k / n
            uv[2 * (s + k)] = 0.5 + 0.5 * Math.cos(a)
            uv[2 * (s + k) + 1] = 0.5 + 0.5 * Math.sin(a)
        }
    }
    return mesh
}

/** Blender's object matrix: T * R * S, with an XYZ Euler meaning R = Rz * Ry * Rx (column-major Mat4). */
function objectMatrix(m: InputMesh): Mat4 {
    const [x, y, z] = m.rotation
    const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z)
    const r = [
        [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz],
        [cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz],
        [-sy, sx * cy, cx * cy],
    ]
    const [a, b, c] = m.scale
    return [
        r[0][0] * a, r[1][0] * a, r[2][0] * a, 0,
        r[0][1] * b, r[1][1] * b, r[2][1] * b, 0,
        r[0][2] * c, r[1][2] * c, r[2][2] * c, 0,
        m.location[0], m.location[1], m.location[2], 1,
    ]
}

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/**
 * Cases whose topology differs from Blender 5.2.2's on purpose. Blender pins Manifold v3.5.2; the kernel uses
 * `manifold-3d@4.0.0`, because 3.5.x moved a closed mesh's geometry while building it (`manifoldBoolean.ts`).
 * 4.0.0 gives these the same solid - every vertex on Blender's surface, the same volume and area - but keeps other
 * vertices on straight edges, or splits a face along other diagonals, so the faces do not pair.
 */
const MANIFOLD_4_TOPOLOGY: Record<string, string> = {
    'box-union-box-side': 'keeps the target\'s corners on the long edges (x = 1) where Blender keeps the operand\'s (x = 0)',
    'box-minus-two-cylinders': 'keeps 4 fewer vertices on straight edges',
    'box-drilled-by-cylinder': 'splits faces along other diagonals',
    'box-recess-by-cylinder': 'splits faces along other diagonals',
    'box-union-three': 'splits faces along other diagonals',
}

/** Volume and area through the face tessellation (a fan is wrong for the concave faces a Boolean makes). */
function volumeArea(positions: ArrayLike<number>, faces: number[][]): [number, number] {
    let v = 0, area = 0
    for (const f of faces) {
        const pts: number[] = []
        for (const i of f) pts.push(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2])
        const t: number[] = []
        tessellatePolygon(pts, t)
        for (let k = 0; k < t.length; k += 3) {
            const [a, b, c] = [3 * t[k], 3 * t[k + 1], 3 * t[k + 2]]
            v += pts[a] * (pts[b + 1] * pts[c + 2] - pts[b + 2] * pts[c + 1]) - pts[a + 1] * (pts[b] * pts[c + 2] - pts[b + 2] * pts[c]) + pts[a + 2] * (pts[b] * pts[c + 1] - pts[b + 1] * pts[c])
            const e1 = [pts[b] - pts[a], pts[b + 1] - pts[a + 1], pts[b + 2] - pts[a + 2]], e2 = [pts[c] - pts[a], pts[c + 1] - pts[a + 1], pts[c + 2] - pts[a + 2]]
            area += Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2
        }
    }
    return [v / 6, area]
}

/** Is `p` on one of the triangles of `faces` (tessellated), within `tol`? */
function onSurface(p: number[], positions: ArrayLike<number>, faces: number[][], tol: number): boolean {
    for (const f of faces) {
        const pts: number[] = []
        for (const i of f) pts.push(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2])
        const t: number[] = []
        tessellatePolygon(pts, t)
        for (let k = 0; k < t.length; k += 3) {
            const a = pts.slice(3 * t[k], 3 * t[k] + 3), b = pts.slice(3 * t[k + 1], 3 * t[k + 1] + 3), c = pts.slice(3 * t[k + 2], 3 * t[k + 2] + 3)
            const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]
            const uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], uv = u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
            const wu = w[0] * u[0] + w[1] * u[1] + w[2] * u[2], wv = w[0] * v[0] + w[1] * v[1] + w[2] * v[2]
            const d = uu * vv - uv * uv
            if (d <= 0) continue
            const s1 = (vv * wu - uv * wv) / d, s2 = (uu * wv - uv * wu) / d
            if (s1 < -1e-6 || s2 < -1e-6 || s1 + s2 > 1 + 1e-6) continue
            const q = [a[0] + s1 * u[0] + s2 * v[0] - p[0], a[1] + s1 * u[1] + s2 * v[1] - p[1], a[2] + s1 * u[2] + s2 * v[2] - p[2]]
            if (Math.hypot(q[0], q[1], q[2]) < tol) return true
        }
    }
    return false
}

/**
 * The same solid as Blender's: valid, every vertex on the surface of Blender's result, the same volume, area and
 * material slots. Which extra vertices sit on a straight edge, and how a face is split, may differ.
 */
function expectSameShape(m: MeshData, c: BooleanCase): void {
    expect(m.validate()).toEqual([])
    const P = m.positions, B = c.positions.flat()
    const off: string[] = []
    for (let v = 0; v < m.vertsNum; v++) {
        const p = [P[3 * v], P[3 * v + 1], P[3 * v + 2]]
        if (!onSurface(p, B, c.faces, TOL)) off.push(`v${v} [${p}]`)
    }
    expect(off).toEqual([])
    const [ov, oa] = volumeArea(P, Array.from({length: m.facesNum}, (_, f) => m.faceVerts(f)))
    const [bv, ba] = volumeArea(B, c.faces)
    expect(Math.abs(ov - bv)).toBeLessThan(1e-5)
    expect(Math.abs(oa - ba)).toBeLessThan(1e-5)
    expect(m.materials).toEqual(c.materials)
}

describe(`boolean parity with Blender ${fixture.blender} (Manifold solver)`, () => {
    for (const c of fixture.cases) {
        it(c.name, () => {
            // the target sits at the origin in every case, so operand transforms are already target-relative
            expect(c.target.location).toEqual([0, 0, 0])
            const inputs = [build(c.target), ...c.operands.map(build)]
            const remaps = [[], ...inputs.slice(1).map(m => materialRemapIndexBased(inputs[0].materials, m.materials))]
            const r = meshBooleanManifold(api, inputs, c.operation, [IDENTITY, ...c.operands.map(objectMatrix)], remaps)
            if (c.name === 'box-non-manifold-operand') {
                // Blender reports the error and leaves the target as it was
                expect(r.error).toBe('NON_MANIFOLD')
                expect(r.nonManifoldMeshIndices).toEqual([1])
                expect(c.positions).toEqual(c.target.positions)
                return
            }
            expect(r.error).toBe('NONE')
            const m = r.mesh!
            if (c.name in MANIFOLD_4_TOPOLOGY) {
                expectSameShape(m, c)
                return
            }
            expect([m.vertsNum, m.facesNum, m.edgesNum]).toEqual([c.positions.length, c.faces.length, c.edges.length])

            // vertices by position
            const map: number[] = []
            const used = new Uint8Array(m.vertsNum)
            const P = m.positions
            const missing: string[] = []
            c.positions.forEach((p, i) => {
                let j = -1
                for (let v = 0; v < m.vertsNum; v++) {
                    if (!used[v] && Math.abs(P[3 * v] - p[0]) < TOL && Math.abs(P[3 * v + 1] - p[1]) < TOL && Math.abs(P[3 * v + 2] - p[2]) < TOL) { j = v; break }
                }
                if (j < 0) missing.push(`[${p.map(x => x.toFixed(6))}]`)
                else { used[j] = 1; map[i] = j }
            })
            expect(missing).toEqual([])

            // faces as cyclic sequences, through the pairing
            const cyclic = (f: number[]) => {
                let best = 0
                for (let i = 1; i < f.length; i++) if (f[i] < f[best]) best = i
                return [...f.slice(best), ...f.slice(0, best)]
            }
            const ours = new Map<string, number>()
            for (let f = 0; f < m.facesNum; f++) ours.set(cyclic(Array.from(m.cornerVerts.subarray(m.faceOffsets[f], m.faceOffsets[f + 1]))).join(','), f)
            const faceMap: number[] = []
            const badFaces: string[] = []
            c.faces.forEach((f, i) => {
                const k = cyclic(f.map(v => map[v])).join(',')
                const of = ours.get(k)
                if (of === undefined) badFaces.push(`face ${i} [${f}]`)
                else faceMap[i] = of
            })
            expect(badFaces).toEqual([])

            const w = m.attributes.get('w')!.data
            const badW = c.w!.flatMap((v, i) => Math.abs(w[map[i]] - v) > 1e-6 ? [`v${i}: ${w[map[i]]} vs ${v}`] : [])
            expect(badW).toEqual([])
            expect(m.materials).toEqual(c.materials)
            const mat = m.attributes.get(AttrName.materialIndex)!.data
            expect(c.material_index!.map((_, i) => mat[faceMap[i]])).toEqual(c.material_index)
            const fw = m.attributes.get('fw')!.data
            expect(c.fw!.map((_, i) => fw[faceMap[i]])).toEqual(c.fw!.map(Math.fround))
            const uv = m.attributes.get('UVMap')!.data
            const badUV: string[] = []
            let corner = 0
            c.faces.forEach((f, i) => {
                const of = faceMap[i]
                const s = m.faceOffsets[of]
                const verts = Array.from(m.cornerVerts.subarray(s, m.faceOffsets[of + 1]))
                for (const v of f) {
                    const ck = s + verts.indexOf(map[v])
                    const want = c.uv![corner++]
                    if (Math.abs(uv[2 * ck] - want[0]) > 1e-5 || Math.abs(uv[2 * ck + 1] - want[1]) > 1e-5) badUV.push(`face ${i} v${v}: [${uv[2 * ck]}, ${uv[2 * ck + 1]}] vs [${want}]`)
                }
            })
            expect(badUV).toEqual([])
        })
    }
})
