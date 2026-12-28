/**
 * Subdivision keeps the shading of the faces: Blender's subdiv_mesh.cc copies a coarse face's data (its sharp_face
 * flag too) to the faces made from it, so a flat-shaded cube with Subdivision is a rounded cube of flat facets.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {AttrDomain, AttrName, MeshData} from '@threepipe/mesh-kernel'
import {subdivideMesh} from '../src/loader/catmull'
import {createCtx} from '../src/loader/ctx'
import {sourceFromMeshData} from '../src/loader/meshStack'
import {buildGeometry} from '../src/loader/meshBuilder'

const ctx = createCtx(THREE)

// a unit cube around the origin, outward faces, `faceFlat` per face (sharp_face), as the mesh stack has it
function cube(faceFlat: boolean[] | null): MeshData {
    const mesh = MeshData.fromFaces({
        positions: [-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1],
        faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [0, 4, 7, 3], [1, 2, 6, 5]],
    })
    if (faceFlat) mesh.attributes.add({name: AttrName.sharpFace, domain: AttrDomain.Face, type: 'bool'}).data.set(faceFlat.map(Number))
    return mesh
}

// Subdivision, then the geometry builder (which computes the normals, as Blender computes them on the subdivided mesh)
const subdivided = (mesh: MeshData, levels: number) =>
    buildGeometry(sourceFromMeshData(subdivideMesh(mesh, levels)!, {normalMode: 'vertex', autoSmoothAngle: null, materialSlots: 1}), 'cube', ctx)

// the normals of each triangle's three corners
function triangleNormals(g: any) {
    const n = g.attributes.normal.array, idx = g.index.array, out: number[][][] = []
    for (let t = 0; t < idx.length; t += 3) out.push([0, 1, 2].map(k => [0, 1, 2].map(i => n[idx[t + k] * 3 + i])))
    return out
}
const same = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-5

describe('Catmull-Clark keeps flat shading', () => {
    it('gives each sub-face of a flat-shaded cube one normal', () => {
        const g = subdivided(cube(Array(6).fill(true)), 2)
        expect(g.index.count / 3).toBe(96 * 2) // 6 faces x 16 sub-faces
        for (const [a, b, c] of triangleNormals(g)) { expect(same(a, b)).toBe(true); expect(same(a, c)).toBe(true) }
    })

    it('keeps a smooth cube smooth', () => {
        const g = subdivided(cube(null), 2)
        expect(g.attributes.position.count).toBe(98) // the 98 points of a level-2 cube, shared
        expect(triangleNormals(g).some(([a, b]) => !same(a, b))).toBe(true)
    })

    it('mixes them per face, and keeps the smooth faces smooth', () => {
        // the top face (+Y, the 4th) flat, the rest smooth: at level 1 its 4 sub-faces are cells 12-15, triangles 24-31
        // the 4th face (+Y up in Blender's space is +Z in three's; this cube is axis-aligned, so its face is at y = 1,
        // which the builder turns into three's z = -1) flat: at level 1 its 4 sub-faces are faces 12-15, triangles 24-31
        const g = subdivided(cube([false, false, false, true, false, false]), 1)
        const tris = triangleNormals(g)
        tris.slice(24, 32).forEach(([a, b, c]) => { expect(same(a, b) && same(a, c)).toBe(true); expect(a[2]).toBeLessThan(-0.5) })
        expect(tris.filter((t, i) => (i < 24 || i >= 32) && !same(t[0], t[1])).length).toBeGreaterThan(0)
        // no smooth face shares a render vertex with the flat face: its corners are its own
        const idx = g.index.array
        const flatVerts = new Set(Array.from(idx).slice(24 * 3, 32 * 3))
        const smoothVerts = new Set([...Array.from(idx).slice(0, 24 * 3), ...Array.from(idx).slice(32 * 3)])
        expect([...flatVerts].filter(v => smoothVerts.has(v))).toEqual([])
    })
})
