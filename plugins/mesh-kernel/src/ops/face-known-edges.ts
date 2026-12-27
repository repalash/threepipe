/**
 * Building a face whose sides include edges the caller already holds: a source edge, its copy, a rim.
 *
 * `faceCreate` finds each side's edge by its two vertices (Blender's `BM_face_create_verts` with `create_edges`). BMesh
 * allows parallel edges between the same two vertices, and then that lookup can take the wrong one: the face lands on
 * an unrelated edge, the edge meant for it keeps no face, and its seam, sharp flag and custom data are lost to the
 * surface. Operators that rebuild faces on edges they know pass those edges here instead.
 */

import {BMesh} from '../bmesh/BMesh'
import {BMEdge, BMFace, BMVert} from '../bmesh/types'

/**
 * Create a face on `verts`. Each side uses the edge from `known` that joins its two vertices, so a known edge always
 * wins over a parallel one; any other side is found or made as `faceCreate` does.
 */
export function faceCreateKnownEdges(
    bm: BMesh, verts: BMVert[], known: readonly (BMEdge | null | undefined)[], example?: BMFace,
): BMFace {
    const n = verts.length
    const edges: BMEdge[] = new Array(n)
    for (let i = 0; i < n; i++) {
        const a = verts[i], b = verts[(i + 1) % n]
        edges[i] = known.find(e => !!e && ((e.v1 === a && e.v2 === b) || (e.v1 === b && e.v2 === a)))
            ?? bm.edgeCreate(a, b, undefined, {noDouble: true})
    }
    return bm.faceCreateWithEdges(verts, edges, example)
}
