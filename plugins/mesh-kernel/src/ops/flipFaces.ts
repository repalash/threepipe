/**
 * Reverse the winding of faces, in place: Blender's `bke::mesh_flip_faces` (blenkernel/intern/mesh_flip_faces.cc).
 *
 * Each face keeps its first corner and reverses the rest, so the face's normal turns over while its first vertex
 * stays first. `corner_vert` and `corner_edge` are swapped as Blender swaps them (the edge of corner `a - 1` with
 * the edge of corner `b`, which keeps every corner's edge running to the next corner), and every other corner
 * attribute (UVs, custom data) is reversed the same way, after its first corner.
 *
 * Used where a transform with a negative determinant has mirrored a mesh: Blender's Apply Transform calls it
 * (`corrective_flip_normals`, object_transform.cc), so a mirrored solid stays closed and outward-facing.
 */
import {ATTR_TYPE_INFO, AttrDomain, AttrName} from '../constants'
import {MeshData} from '../MeshData'

/** Flip `faces` (every face when omitted) of `mesh`, in place. */
export function meshFlipFaces(mesh: MeshData, faces?: ArrayLike<number> | null): void {
    const facesNum = mesh.facesNum
    if (!facesNum) return
    const selection = faces ?? Array.from({length: facesNum}, (_, i) => i)
    if (!selection.length) return
    const fo = mesh.faceOffsets
    const cornerVerts = mesh.cornerVerts
    const cornerEdges = mesh.cornerEdges

    for (let k = 0; k < selection.length; k++) {
        const f = selection[k]
        const start = fo[f], size = fo[f + 1] - start, last = start + size - 1
        for (let j = 0; j < (size >> 1); j++) {
            const a = start + j + 1
            const b = last - j
            let t = cornerVerts[a]; cornerVerts[a] = cornerVerts[b]; cornerVerts[b] = t
            t = cornerEdges[a - 1]; cornerEdges[a - 1] = cornerEdges[b]; cornerEdges[b] = t
        }
    }

    // flip_corner_data: every other corner layer reverses its values after the first corner of each face
    for (const layer of mesh.attributes.layers()) {
        if (layer.domain !== AttrDomain.Corner) continue
        if (layer.name === AttrName.cornerVert || layer.name === AttrName.cornerEdge) continue
        const n = ATTR_TYPE_INFO[layer.type].components
        const data = layer.data as unknown as {[i: number]: number}
        for (let k = 0; k < selection.length; k++) {
            const f = selection[k]
            let lo = fo[f] + 1, hi = fo[f + 1] - 1
            while (lo < hi) {
                for (let c = 0; c < n; c++) {
                    const t = data[lo * n + c]; data[lo * n + c] = data[hi * n + c]; data[hi * n + c] = t
                }
                lo++; hi--
            }
        }
    }
}
