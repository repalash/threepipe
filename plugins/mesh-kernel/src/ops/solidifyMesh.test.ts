import {describe, expect, it} from 'vitest'
import {MeshData} from '../MeshData'
import {AttrDomain, AttrName} from '../constants'
import {solidifyMeshData} from './solidifyMesh'

describe('solidifyMeshData sets corner edges as MOD_solidify_extrude does', () => {
    // A triangle with a seam on edge 0-1, and a wire edge 0-1 made after it.
    function seamAndWire(): {mesh: MeshData, seamEdge: number} {
        const mesh = MeshData.fromFaces({positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], faces: [[0, 1, 2]]})
        const seamEdge = mesh.cornerEdges[mesh.faceOffsets[0]]
        mesh.attributes.ensure(AttrName.uvSeam, AttrDomain.Edge, 'bool').data[seamEdge] = 1
        const e = mesh.edgesNum
        mesh.resize({edges: e + 1})
        mesh.edgeVerts[e * 2] = mesh.edgeVerts[seamEdge * 2]
        mesh.edgeVerts[e * 2 + 1] = mesh.edgeVerts[seamEdge * 2 + 1]
        return {mesh, seamEdge}
    }

    for (const shell of [true, false]) {
        it(`a face keeps its own edge next to a parallel wire (${shell ? 'shell' : 'rim only'})`, () => {
            const {mesh, seamEdge} = seamAndWire()
            const out = solidifyMeshData(mesh, {thickness: 0.1, ...shell ? {} : {useRimOnly: true}})
            expect(out.validate()).toEqual([])
            // The original face is face 0 with its corners first: its first corner still runs along the seam edge.
            expect(out.cornerEdges[out.faceOffsets[0]]).toBe(seamEdge)
            const seam = out.attributes.get(AttrName.uvSeam)!.data
            expect(seam[out.cornerEdges[out.faceOffsets[0]]]).toBe(1)
            // Every corner's edge joins that corner's vertex and the next one's.
            for (let f = 0; f < out.facesNum; f++) {
                const s = out.faceOffsets[f], n = out.faceOffsets[f + 1] - s
                for (let k = 0; k < n; k++) {
                    const a = out.cornerVerts[s + k], b = out.cornerVerts[s + (k + 1) % n], e = out.cornerEdges[s + k]
                    expect([out.edgeVerts[e * 2], out.edgeVerts[e * 2 + 1]].sort()).toEqual([a, b].sort())
                }
            }
        })
    }
})
