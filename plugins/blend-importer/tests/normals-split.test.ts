/**
 * Corner normals in `split` mode around an edge used by more than two faces, as Blender's mesh_edges_sharp_tag
 * (mesh_normals.cc): every face counts as a user of the edge, flat ones too, and an edge with a flat face or with
 * more than two faces is sharp, so the smooth faces on it don't share their normals there.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {buildGeometry, MeshSource} from '../src/loader/meshBuilder'
import {createCtx} from '../src/loader/ctx'

const ctx = createCtx(THREE)

// The edge v0-v1 along Blender's Y, with two smooth faces folded up on either side (a V) and a flat face below it.
const source = (faceFlat: number[] | null, faces: number[][]): MeshSource => ({
    positions: [0, 0, 0, 0, 1, 0, 1, 0, 0.5, -1, 0, 0.5, 0, 0, -1],
    cornerVerts: faces.flat(),
    faceOffsets: faces.reduce((o, f) => [...o, o[o.length - 1] + f.length], [0]),
    faceCount: faces.length, vertCount: 5, materialSlots: 1, faceFlat, normalMode: 'split',
})
const A = [0, 1, 2], B = [1, 0, 3], C = [0, 4, 1]

// the render vertices at Blender vertex 0 (three's (0, 0, 0)) and their normals
function normalsAtOrigin(g: any) {
    const p = g.attributes.position.array, n = g.attributes.normal.array, out: number[][] = []
    for (let v = 0; v < g.attributes.position.count; v++)
        if (Math.hypot(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]) < 1e-9) out.push([n[v * 3], n[v * 3 + 1], n[v * 3 + 2]])
    return out
}

describe('split normals at an edge with a flat face', () => {
    it('joins the two smooth faces when the edge has only them', () => {
        expect(normalsAtOrigin(buildGeometry(source(null, [A, B]), 'v', ctx))).toHaveLength(1)
    })

    it('keeps the smooth faces apart when a flat face also uses the edge', () => {
        const g = buildGeometry(source([0, 0, 1], [A, B, C]), 'v', ctx)
        // A's own normal, B's own normal and C's face normal: three render vertices, none averaged
        expect(normalsAtOrigin(g)).toHaveLength(3)
    })
})
