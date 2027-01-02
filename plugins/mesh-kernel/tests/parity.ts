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
import {AttrDomain, AttrName, ElemFlag} from '../src/constants'

/**
 * A mesh as the fixtures write it. `edges`: every edge as a vertex pair, in Blender's order; `uvs`: per face, the UV of
 * each corner in face order; `materials`: per face; `sharpFaces`: per face, flat shaded (`sharp_face`); `sharpEdges`:
 * the sharp edges (`sharp_edge`) and `seams` (`uv_seam`) as vertex pairs; `creases` / `bevelWeights`: per edge in `edges` order (`crease_edge`,
 * `bevel_weight_edge`), `vertBevelWeights` per vertex (`bevel_weight_vert`), when the mesh has them.
 */
export interface MeshArrays {
    positions: number[][], faces: number[][], edges?: number[][], uvs?: number[][][], materials?: number[]
    sharpFaces?: boolean[], sharpEdges?: number[][], seams?: number[][]
    creases?: number[], bevelWeights?: number[], vertBevelWeights?: number[]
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
    for (const [key, what] of [['sharpEdges', 'sharp'], ['seams', 'a seam']] as const) {
        const w = want[key], g = got[key]
        if (!w || !g) continue
        const pair = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`
        const gotSet = new Set(g.map(([a, b]) => pair(a, b)))
        const wantSet = new Set(w.map(([a, b]) => pair(map[a], map[b])))
        for (const [a, b] of w) if (!gotSet.has(pair(map[a], map[b]))) problems.push(`edge [${a}, ${b}] is ${what} in Blender, not here`)
        for (const k of gotSet) if (!wantSet.has(k)) problems.push(`edge (${k}, received indices) is ${what} here, not in Blender`)
    }
    // per-edge values, matched by vertex pair (a mesh without the attribute reads 0)
    for (const key of ['creases', 'bevelWeights'] as const) {
        const w = want[key]
        if (!w || !want.edges || !got.edges) continue
        const g = got[key]
        const pair = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`
        const gotValue = new Map(got.edges.map(([a, b], i) => [pair(a, b), g ? g[i] : 0]))
        want.edges.forEach(([a, b], i) => {
            const v = gotValue.get(pair(map[a], map[b]))
            if (v === undefined) problems.push(`no edge between Blender's ${a} and ${b}`)
            else if (Math.abs(v - w[i]) > TOL) problems.push(`edge [${a}, ${b}] ${key}: ${v}, Blender ${w[i]}`)
        })
    }
    return problems
}

export function meshOf(bm: BMesh): MeshArrays {
    const all = [...bm.verts]
    const index = new Map(all.map((v, i) => [v, i]))
    const uv = bm.ldata.layers.find(l => l.name === UV_MAP)
    const crease = bm.edata.layers.find(l => l.name === AttrName.creaseEdge)
    const bevel = bm.edata.layers.find(l => l.name === AttrName.bevelWeightEdge)
    return {
        positions: all.map(v => [v.x, v.y, v.z]),
        edges: [...bm.edges].map(e => [index.get(e.v1)!, index.get(e.v2)!]),
        ...crease ? {creases: [...bm.edges].map(e => getComponent(e, crease, 0))} : {},
        ...bevel ? {bevelWeights: [...bm.edges].map(e => getComponent(e, bevel, 0))} : {},
        faces: [...bm.faces].map(f => f.verts().map(v => index.get(v)!)),
        materials: [...bm.faces].map(f => f.matNr),
        sharpFaces: [...bm.faces].map(f => !(f.hflag & ElemFlag.Smooth)),
        sharpEdges: [...bm.edges].filter(e => !(e.hflag & ElemFlag.Smooth)).map(e => [index.get(e.v1)!, index.get(e.v2)!]),
        seams: [...bm.edges].filter(e => e.hflag & ElemFlag.Seam).map(e => [index.get(e.v1)!, index.get(e.v2)!]),
        ...uv ? {uvs: [...bm.faces].map(f => [...f.eachLoop()].map(l => [getComponent(l, uv, 0), getComponent(l, uv, 1)]))} : {},
    }
}

/**
 * The input of a fixture case as a BMesh through `MeshData` (as an importer builds it): {@link buildMeshData}, converted.
 */
export function buildMesh(input: MeshArrays, slots = 3) {
    const bm = bmFromMesh(buildMeshData(input, slots))
    return {bm, faces: [...bm.faces]}
}

/**
 * The input of a fixture case as a `MeshData` alone (for the ports that work on its arrays): the same UV map and
 * material slots as {@link buildMesh}, with the shading flags as Blender stores them, `sharp_face` and `sharp_edge`.
 */
export function buildMeshData(input: MeshArrays, slots = 3): MeshData {
    const mesh = MeshData.fromFaces({positions: input.positions.flat(), faces: input.faces, materialIndices: input.materials})
    if (input.edges) {
        // Blender's edge order rather than the one `fromFaces` derives (the same edges)
        if (input.edges.length !== mesh.edgesNum) throw new Error(`${input.edges.length} edges, the faces make ${mesh.edgesNum}`)
        mesh.edgeVerts.set(input.edges.flat())
        mesh.calculateCornerEdges()
    }
    if (input.materials) mesh.materials = Array.from({length: slots}, (_, i) => `M${i}`)
    if (input.uvs) {
        const uv = mesh.attributes.add({name: UV_MAP, domain: AttrDomain.Corner, type: 'float2'})
        uv.data.set(input.uvs.flat(2))
    }
    if (input.sharpFaces?.some(Boolean)) {
        const sharp = mesh.attributes.add({name: AttrName.sharpFace, domain: AttrDomain.Face, type: 'bool'})
        input.sharpFaces.forEach((v, i) => { sharp.data[i] = v ? 1 : 0 })
    }
    if (input.sharpEdges?.length) {
        const sharp = mesh.attributes.add({name: AttrName.sharpEdge, domain: AttrDomain.Edge, type: 'bool'})
        const ev = mesh.edgeVerts
        const key = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`
        const want = new Set(input.sharpEdges.map(([a, b]) => key(a, b)))
        for (let e = 0; e < mesh.edgesNum; e++) if (want.has(key(ev[2 * e], ev[2 * e + 1]))) sharp.data[e] = 1
    }
    if (input.seams?.length) {
        const seam = mesh.attributes.add({name: AttrName.uvSeam, domain: AttrDomain.Edge, type: 'bool'})
        const ev = mesh.edgeVerts
        const key = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`
        const want = new Set(input.seams.map(([a, b]) => key(a, b)))
        for (let e = 0; e < mesh.edgesNum; e++) if (want.has(key(ev[2 * e], ev[2 * e + 1]))) seam.data[e] = 1
    }
    // per-edge values are in Blender's edge order, so they need `edges`
    if (input.edges && input.creases) mesh.attributes.add({name: AttrName.creaseEdge, domain: AttrDomain.Edge, type: 'float'}).data.set(input.creases)
    if (input.edges && input.bevelWeights) mesh.attributes.add({name: AttrName.bevelWeightEdge, domain: AttrDomain.Edge, type: 'float'}).data.set(input.bevelWeights)
    if (input.vertBevelWeights) mesh.attributes.add({name: AttrName.bevelWeightVert, domain: AttrDomain.Point, type: 'float'}).data.set(input.vertBevelWeights)
    return mesh
}

/** {@link meshOf} for a `MeshData`, read from its arrays and attributes. */
export function meshDataOf(mesh: MeshData): MeshArrays {
    const p = mesh.positions, ev = mesh.edgeVerts
    const mat = mesh.attributes.get(AttrName.materialIndex)
    const sf = mesh.attributes.get(AttrName.sharpFace)
    const se = mesh.attributes.get(AttrName.sharpEdge)
    const uv = mesh.attributes.get(UV_MAP)
    const cr = mesh.attributes.get(AttrName.creaseEdge), bw = mesh.attributes.get(AttrName.bevelWeightEdge)
    const faces = Array.from({length: mesh.facesNum}, (_, f) => mesh.faceVerts(f))
    const sharpEdges: number[][] = []
    if (se) for (let e = 0; e < mesh.edgesNum; e++) if (se.data[e]) sharpEdges.push([ev[2 * e], ev[2 * e + 1]])
    return {
        positions: Array.from({length: mesh.vertsNum}, (_, v) => [p[3 * v], p[3 * v + 1], p[3 * v + 2]]),
        faces,
        edges: Array.from({length: mesh.edgesNum}, (_, e) => [ev[2 * e], ev[2 * e + 1]]),
        ...cr ? {creases: Array.from(cr.data as ArrayLike<number>)} : {},
        ...bw ? {bevelWeights: Array.from(bw.data as ArrayLike<number>)} : {},
        materials: faces.map((_, f) => mat ? mat.data[f] : 0),
        sharpFaces: faces.map((_, f) => sf ? !!sf.data[f] : false),
        sharpEdges,
        ...uv ? {uvs: faces.map((_, f) => {
            const start = mesh.faceStart(f)
            return faces[f].map((__, i) => [uv.data[2 * (start + i)], uv.data[2 * (start + i) + 1]])
        })} : {},
    }
}
