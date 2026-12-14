import {AttrDomain, AttrName, MeshData} from '@threepipe/mesh-kernel'
import type {MeshSource} from './meshBuilder'

/**
 * The modifier stack runs on polygon meshes, as Blender's does: the mesh as read from the file (a {@link MeshSource})
 * becomes a `MeshData` (`@threepipe/mesh-kernel`), each modifier makes a new one, and the result goes back to a
 * `MeshSource` for the geometry builder, which triangulates it and computes Blender's corner normals on the final
 * faces. Running the modifiers on the triangulated render geometry lost the faces (Subdivision after Mirror, Array or
 * Solidify had no polygons to subdivide) and the normals had to be carried through instead of computed on the result.
 *
 * Positions stay in Blender's space (Z up) until the builder: the modifiers' axes and offsets are Blender's.
 */

/** The UV map's name on a `MeshData` here (the importer reads one UV map, the active one). */
export const UV_MAP = 'UVMap'

/** The faces of a source with at least three valid corners, as vertex lists, with the source face of each. */
function validFaces(src: MeshSource): {faces: number[][], of: number[]} {
    const {cornerVerts: cv, faceOffsets: fo, vertCount} = src
    const faces: number[][] = [], of: number[] = []
    for (let f = 0; f < src.faceCount; f++) {
        const face: number[] = []
        for (let c = fo[f]; c < fo[f + 1]; c++) {
            const v = cv[c]
            if (v >= 0 && v < vertCount) face.push(v)
        }
        if (face.length < 3) continue
        faces.push(face)
        of.push(f)
    }
    return {faces, of}
}

/**
 * A mesh as read from the file, as a `MeshData`: positions, n-gon faces, and the attributes the importer carries:
 * the UV map (corner), `material_index` and `sharp_face` (face), `sharp_edge` (edge), named as Blender names them.
 * Corners with an invalid vertex are dropped, and faces left with fewer than three corners, as the builder does.
 */
export function meshDataFromSource(src: MeshSource): MeshData {
    const {faces, of} = validFaces(src)
    const positions = Float32Array.from({length: src.vertCount * 3}, (_, i) => src.positions[i])
    const materialIndices = src.faceMat ? of.map(f => src.faceMat![f] || 0) : undefined
    const mesh = MeshData.fromFaces({positions, faces, materialIndices})
    mesh.materials = Array.from({length: Math.max(1, src.materialSlots)}, (_, i) => `slot ${i}`)

    if (src.cornerUVs && src.cornerUVs.length >= src.cornerVerts.length * 2) {
        const uv = mesh.attributes.add({name: UV_MAP, domain: AttrDomain.Corner, type: 'float2'})
        const out = uv.data as Float32Array
        let c = 0
        for (const f of of) {
            for (let k = src.faceOffsets[f]; k < src.faceOffsets[f + 1]; k++) {
                const v = src.cornerVerts[k]
                if (!(v >= 0 && v < src.vertCount)) continue
                out[c * 2] = src.cornerUVs[k * 2]
                out[c * 2 + 1] = src.cornerUVs[k * 2 + 1]
                c++
            }
        }
    }
    if (src.faceFlat) {
        const flat = mesh.attributes.add({name: AttrName.sharpFace, domain: AttrDomain.Face, type: 'bool'})
        of.forEach((f, i) => { flat.data[i] = src.faceFlat![f] ? 1 : 0 })
    }
    if (src.sharpEdges && src.sharpEdges.length) {
        const index = new Map<string, number>()
        const ev = mesh.edgeVerts
        for (let e = 0; e < mesh.edgesNum; e++) {
            const a = ev[e * 2], b = ev[e * 2 + 1]
            index.set(a < b ? a + ',' + b : b + ',' + a, e)
        }
        const sharp = mesh.attributes.add({name: AttrName.sharpEdge, domain: AttrDomain.Edge, type: 'bool'})
        for (let i = 0; i + 1 < src.sharpEdges.length; i += 2) {
            const a = src.sharpEdges[i], b = src.sharpEdges[i + 1]
            const e = index.get(a < b ? a + ',' + b : b + ',' + a)
            if (e !== undefined) sharp.data[e] = 1
        }
    }
    return mesh
}

/**
 * A `MeshData` back as a {@link MeshSource} for the geometry builder. The normal rules (`normalMode`,
 * `autoSmoothAngle`) and the material slot count are the mesh's own, from `base`: the modifiers don't change them.
 */
export function sourceFromMeshData(mesh: MeshData, base: Pick<MeshSource, 'normalMode' | 'autoSmoothAngle' | 'materialSlots'>): MeshSource {
    const uv = mesh.attributes.get(UV_MAP)
    const mat = mesh.attributes.get(AttrName.materialIndex)
    const flat = mesh.attributes.get(AttrName.sharpFace)
    const sharp = mesh.attributes.get(AttrName.sharpEdge)
    let sharpEdges: number[] | null = null
    if (sharp) {
        sharpEdges = []
        const ev = mesh.edgeVerts
        for (let e = 0; e < mesh.edgesNum; e++) if (sharp.data[e]) sharpEdges.push(ev[e * 2], ev[e * 2 + 1])
    }
    return {
        positions: mesh.positions,
        vertCount: mesh.vertsNum,
        faceOffsets: mesh.faceOffsets,
        faceCount: mesh.facesNum,
        cornerVerts: mesh.cornerVerts,
        cornerUVs: uv ? uv.data as Float32Array : null,
        faceMat: mat ? mat.data as Int32Array : null,
        materialSlots: base.materialSlots,
        faceFlat: flat ? flat.data as Uint8Array : null,
        sharpEdges,
        normalMode: base.normalMode,
        autoSmoothAngle: base.autoSmoothAngle,
    }
}
