/**
 * Blender's delete contexts on a set of tagged elements, shared by the operators that end with one (split,
 * dissolve). Internal: not exported from the package.
 */
import {BMEdge, BMFace, BMVert} from '../bmesh/types'
import {BMesh} from '../bmesh/BMesh'

/**
 * `DEL_FACES` on tagged elements (`BMO_mesh_delete_oflag_context`, `bmesh_delete.cc`): the tagged faces, edges and
 * vertices, and the edges and vertices of the tagged faces, are tagged; a face that is not tagged untags its edges
 * and vertices, and an edge that stays untags its vertices. The tagged faces, edges and vertices are deleted.
 */
export function deleteTaggedFaces(bm: BMesh, faces: Iterable<BMFace>, edges: Iterable<BMEdge> = [], verts: Iterable<BMVert> = []): void {
    const tagF = new Set<BMFace>(faces), tagE = new Set<BMEdge>(edges), tagV = new Set<BMVert>(verts)
    for (const f of tagF) {
        for (const l of f.eachLoop()) {
            tagE.add(l.e!)
            tagV.add(l.v)
        }
    }
    for (const f of bm.faces) {
        if (tagF.has(f)) continue
        for (const l of f.eachLoop()) {
            tagE.delete(l.e!)
            tagV.delete(l.v)
        }
    }
    for (const e of bm.edges) {
        if (tagE.has(e)) continue
        tagV.delete(e.v1)
        tagV.delete(e.v2)
    }
    for (const f of tagF) bm.faceKill(f)
    for (const e of tagE) if (bm.edges.has(e) && !e.l) bm.edgeKill(e)
    for (const v of tagV) if (bm.verts.has(v) && v.e === null) bm.vertKill(v)
}
