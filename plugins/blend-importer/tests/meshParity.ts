/**
 * Comparing a `MeshData` with a mesh Blender evaluated, for the modifier parity tests. As in the kernel's
 * `tests/parity.ts`: element order is not reproducible, so vertices are paired by position (within {@link TOL}) and
 * faces compared as cyclic vertex sequences (which checks winding), then per face its material slot, flat shading and
 * the UV of each corner, and the sharp edges as vertex pairs.
 */
import {AttrDomain, AttrName, MeshData} from '@threepipe/mesh-kernel'
import {UV_MAP} from '../src/loader/meshStack'

export interface MeshArrays {
    positions: number[][], faces: number[][], uvs?: number[][][], materials?: number[]
    sharpFaces?: boolean[], sharpEdges?: number[][]
}

/** Blender works in float32 and the fixtures are rounded to 6 places. */
export const TOL = 1e-4

/** A fixture's input as a `MeshData` with the importer's attributes, and `slots` material slots. */
export function meshFromArrays(m: MeshArrays, slots = 3): MeshData {
    const mesh = MeshData.fromFaces({positions: m.positions.flat(), faces: m.faces, materialIndices: m.materials})
    mesh.materials = Array.from({length: slots}, (_, i) => `slot ${i}`)
    if (m.uvs) mesh.attributes.add({name: UV_MAP, domain: AttrDomain.Corner, type: 'float2'}).data.set(m.uvs.flat(2))
    if (m.sharpFaces) mesh.attributes.add({name: AttrName.sharpFace, domain: AttrDomain.Face, type: 'bool'}).data.set(m.sharpFaces.map(Number))
    if (m.sharpEdges) {
        const sharp = mesh.attributes.add({name: AttrName.sharpEdge, domain: AttrDomain.Edge, type: 'bool'}).data
        const ev = mesh.edgeVerts
        const key = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`
        const want = new Set(m.sharpEdges.map(([a, b]) => key(a, b)))
        for (let e = 0; e < mesh.edgesNum; e++) if (want.has(key(ev[e * 2], ev[e * 2 + 1]))) sharp[e] = 1
    }
    return mesh
}

export function arraysOf(mesh: MeshData): MeshArrays {
    const p = mesh.positions
    const uv = mesh.attributes.get(UV_MAP), mat = mesh.attributes.get(AttrName.materialIndex)
    const flat = mesh.attributes.get(AttrName.sharpFace), sharp = mesh.attributes.get(AttrName.sharpEdge)
    const faces: number[][] = [], uvs: number[][][] = []
    for (let f = 0; f < mesh.facesNum; f++) {
        faces.push(mesh.faceVerts(f))
        const fu: number[][] = []
        for (let c = mesh.faceOffsets[f]; c < mesh.faceOffsets[f + 1]; c++) fu.push(uv ? [uv.data[c * 2], uv.data[c * 2 + 1]] : [0, 0])
        uvs.push(fu)
    }
    const sharpEdges: number[][] = []
    const ev = mesh.edgeVerts
    if (sharp) for (let e = 0; e < mesh.edgesNum; e++) if (sharp.data[e]) sharpEdges.push([ev[e * 2], ev[e * 2 + 1]])
    return {
        positions: Array.from({length: mesh.vertsNum}, (_, v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]),
        faces, uvs,
        materials: Array.from({length: mesh.facesNum}, (_, f) => mat ? mat.data[f] : 0),
        sharpFaces: Array.from({length: mesh.facesNum}, (_, f) => !!(flat && flat.data[f])),
        sharpEdges,
    }
}

/** The differences between `got` and Blender's `want`, empty when they are the same mesh. */
export function compare(got: MeshArrays, want: MeshArrays): string[] {
    const problems: string[] = []
    if (got.positions.length !== want.positions.length) problems.push(`vertex count ${got.positions.length}, Blender ${want.positions.length}`)
    if (got.faces.length !== want.faces.length) problems.push(`face count ${got.faces.length}, Blender ${want.faces.length}`)
    if (problems.length) return problems
    const used = new Array(got.positions.length).fill(false)
    const map: number[] = []
    want.positions.forEach((w, i) => {
        const j = got.positions.findIndex((g, k) => !used[k] && Math.abs(g[0] - w[0]) < TOL && Math.abs(g[1] - w[1]) < TOL && Math.abs(g[2] - w[2]) < TOL)
        if (j < 0) problems.push(`no vertex at Blender's [${w.join(', ')}]`)
        else { used[j] = true; map[i] = j }
    })
    if (problems.length) return problems
    const rotation = (f: number[]) => {
        let at = 0
        for (let i = 1; i < f.length; i++) if (f[i] < f[at]) at = i
        return {key: [...f.slice(at), ...f.slice(0, at)].join(','), at}
    }
    const gotFaces = new Map<string, {face: number, at: number}[]>()
    got.faces.forEach((f, face) => { const {key, at} = rotation(f); gotFaces.set(key, [...gotFaces.get(key) ?? [], {face, at}]) })
    want.faces.forEach((f, wi) => {
        const {key, at} = rotation(f.map(i => map[i]))
        const m = gotFaces.get(key)?.shift()
        if (!m) { problems.push(`no face matching Blender's [${f.join(', ')}] (same winding)`); return }
        if (want.materials && got.materials![m.face] !== want.materials[wi]) problems.push(`face [${f}]: material ${got.materials![m.face]}, Blender ${want.materials[wi]}`)
        if (want.sharpFaces && got.sharpFaces![m.face] !== want.sharpFaces[wi]) problems.push(`face [${f}]: flat ${got.sharpFaces![m.face]}, Blender ${want.sharpFaces[wi]}`)
        if (want.uvs) {
            for (let i = 0; i < f.length; i++) {
                const w = want.uvs[wi][(at + i) % f.length], g = got.uvs![m.face][(m.at + i) % f.length]
                if (Math.abs(w[0] - g[0]) > TOL || Math.abs(w[1] - g[1]) > TOL) problems.push(`face [${f}] corner of vertex ${f[(at + i) % f.length]}: UV [${g}], Blender [${w}]`)
            }
        }
    })
    if (want.sharpEdges) {
        const key = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`
        const g = new Set(got.sharpEdges!.map(([a, b]) => key(a, b)))
        const w = new Set(want.sharpEdges.map(([a, b]) => key(map[a], map[b])))
        for (const [a, b] of want.sharpEdges) if (!g.has(key(map[a], map[b]))) problems.push(`edge [${a}, ${b}] is sharp in Blender, not here`)
        for (const k of g) if (!w.has(k)) problems.push(`edge (${k}) is sharp here, not in Blender`)
    }
    return problems
}
