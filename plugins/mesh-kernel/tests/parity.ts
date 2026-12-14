/**
 * Helpers for the suites that check a port against Blender's own output (`bmesh-ops-parity`, `modifier-parity`).
 *
 * Element *order* is not reproducible between the kernel and Blender, so a result is compared as geometry: the
 * multiset of vertex positions (paired within {@link TOL}) and the multiset of faces, each as a cyclic sequence of
 * those paired vertices, which also checks winding (a reversed face is a different cyclic sequence).
 */
import {BMesh} from '../src/bmesh/BMesh'
import {bmFromMesh} from '../src/bmesh/convert'
import {getComponent} from '../src/bmesh/customdata'
import {MeshData} from '../src/MeshData'
import {AttrDomain, ElemFlag} from '../src/constants'
import {diskEdgeExists} from '../src/bmesh/structure'

/**
 * A mesh as the fixtures write it. `uvs`: per face, the UV of each corner in face order; `materials`: per face;
 * `sharpFaces`: per face, flat shaded (`sharp_face`); `sharpEdges`: the sharp edges (`sharp_edge`) as vertex pairs.
 */
export interface MeshArrays {
    positions: number[][], faces: number[][], uvs?: number[][][], materials?: number[]
    sharpFaces?: boolean[], sharpEdges?: number[][]
}

/** The UV map the fixtures write (Blender's default name). */
export const UV_MAP = 'UVMap'

/** Blender works in float32 and the fixture is rounded to 6 places; 1e-4 is well inside both. */
export const TOL = 1e-4

export function build(input: MeshArrays) {
    const bm = new BMesh()
    const verts = input.positions.map(c => bm.vertCreate(c[0], c[1], c[2]))
    const faces = input.faces.map(f => bm.faceCreate(f.map(i => verts[i])))
    return {bm, faces}
}

/**
 * Pair every expected vertex with a distinct received vertex within {@link TOL}, then map every
 * expected face through that pairing and look for it, as a cyclic sequence, among the received faces.
 * Greedy matching is enough: no two vertices of any fixture are closer than a few hundredths.
 * Returns a list of problems, empty when the two meshes are the same geometry.
 */
export function compare(got: MeshArrays, want: MeshArrays): string[] {
    const problems: string[] = []
    if (got.positions.length !== want.positions.length) {
        problems.push(`vertex count ${got.positions.length}, Blender ${want.positions.length}`)
    }
    if (got.faces.length !== want.faces.length) {
        problems.push(`face count ${got.faces.length}, Blender ${want.faces.length}`)
    }
    if (problems.length) return problems

    const used = new Array(got.positions.length).fill(false)
    const map: number[] = []
    want.positions.forEach((w, i) => {
        const j = got.positions.findIndex((g, k) => !used[k]
            && Math.abs(g[0] - w[0]) < TOL && Math.abs(g[1] - w[1]) < TOL && Math.abs(g[2] - w[2]) < TOL)
        if (j < 0) problems.push(`no vertex at Blender's [${w.join(', ')}] (index ${i})`)
        else {
            used[j] = true
            map[i] = j
        }
    })
    if (problems.length) return problems

    // a face as its vertex cycle from the lowest vertex; `at` is where that rotation starts
    const rotation = (f: number[]) => {
        let at = 0
        for (let i = 1; i < f.length; i++) if (f[i] < f[at]) at = i
        return {key: [...f.slice(at), ...f.slice(0, at)].join(','), at}
    }
    const gotFaces = new Map<string, {face: number, at: number}[]>()
    got.faces.forEach((f, face) => {
        const {key, at} = rotation(f)
        gotFaces.set(key, [...gotFaces.get(key) ?? [], {face, at}])
    })
    want.faces.forEach((f, wi) => {
        const {key, at} = rotation(f.map(i => map[i]))
        const match = gotFaces.get(key)?.shift()
        if (!match) {
            problems.push(`no face matching Blender's [${f.join(', ')}] (with the same winding)`)
            return
        }
        if (want.materials && got.materials && got.materials[match.face] !== want.materials[wi]) {
            problems.push(`face [${f.join(', ')}]: material ${got.materials[match.face]}, Blender ${want.materials[wi]}`)
        }
        if (want.sharpFaces && got.sharpFaces && got.sharpFaces[match.face] !== want.sharpFaces[wi]) {
            problems.push(`face [${f.join(', ')}]: ${got.sharpFaces[match.face] ? 'flat' : 'smooth'}, Blender ${want.sharpFaces[wi] ? 'flat' : 'smooth'}`)
        }
        if (want.uvs && got.uvs) {
            const n = f.length
            for (let i = 0; i < n; i++) {
                const w = want.uvs[wi][(at + i) % n], g = got.uvs[match.face][(match.at + i) % n]
                if (Math.abs(w[0] - g[0]) > TOL || Math.abs(w[1] - g[1]) > TOL) {
                    problems.push(`face [${f.join(', ')}] corner of vertex ${f[(at + i) % n]}: UV [${g.join(', ')}], Blender [${w.join(', ')}]`)
                }
            }
        }
    })
    if (want.sharpEdges && got.sharpEdges) {
        const pair = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`
        const gotSharp = new Set(got.sharpEdges.map(([a, b]) => pair(a, b)))
        const wantSharp = new Set(want.sharpEdges.map(([a, b]) => pair(map[a], map[b])))
        for (const [a, b] of want.sharpEdges) if (!gotSharp.has(pair(map[a], map[b]))) problems.push(`edge [${a}, ${b}] is sharp in Blender, not here`)
        for (const k of gotSharp) if (!wantSharp.has(k)) problems.push(`edge (${k}, received indices) is sharp here, not in Blender`)
    }
    return problems
}

export function meshOf(bm: BMesh): MeshArrays {
    const all = [...bm.verts]
    const index = new Map(all.map((v, i) => [v, i]))
    const uv = bm.ldata.layers.find(l => l.name === UV_MAP)
    return {
        positions: all.map(v => [v.x, v.y, v.z]),
        faces: [...bm.faces].map(f => f.verts().map(v => index.get(v)!)),
        materials: [...bm.faces].map(f => f.matNr),
        sharpFaces: [...bm.faces].map(f => !(f.hflag & ElemFlag.Smooth)),
        sharpEdges: [...bm.edges].filter(e => !(e.hflag & ElemFlag.Smooth)).map(e => [index.get(e.v1)!, index.get(e.v2)!]),
        ...uv ? {uvs: [...bm.faces].map(f => [...f.eachLoop()].map(l => [getComponent(l, uv, 0), getComponent(l, uv, 1)]))} : {},
    }
}

/**
 * The input of a fixture case as a BMesh through `MeshData` (as an importer builds it): its UV map as a corner
 * attribute and its faces' material slots, with `slots` named slots (Solidify clamps its offsets to them).
 */
export function buildMesh(input: MeshArrays, slots = 3) {
    const mesh = MeshData.fromFaces({positions: input.positions.flat(), faces: input.faces, materialIndices: input.materials})
    if (input.materials) mesh.materials = Array.from({length: slots}, (_, i) => `M${i}`)
    if (input.uvs) {
        const uv = mesh.attributes.add({name: UV_MAP, domain: AttrDomain.Corner, type: 'float2'})
        uv.data.set(input.uvs.flat(2))
    }
    const bm = bmFromMesh(mesh)
    const faces = [...bm.faces]
    // shading flags on the BMesh (the fixture names sharp edges by vertex pair; MeshData derives its own edges)
    if (input.sharpFaces) faces.forEach((f, i) => { if (input.sharpFaces![i]) f.hflag &= ~ElemFlag.Smooth })
    if (input.sharpEdges) {
        const verts = [...bm.verts]
        for (const [a, b] of input.sharpEdges) diskEdgeExists(verts[a], verts[b])!.hflag &= ~ElemFlag.Smooth
    }
    return {bm, faces}
}
