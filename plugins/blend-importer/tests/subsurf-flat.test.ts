/**
 * Subdivision keeps the shading of the faces: Blender's subdiv_mesh.cc copies a coarse face's data (its sharp_face
 * flag too) to the faces made from it, so a flat-shaded cube with Subdivision is a rounded cube of flat facets.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {Cage, subdivideCage} from '../src/loader/catmull'
import {createCtx} from '../src/loader/ctx'

const ctx = createCtx(THREE)

// a unit cube around the origin, outward faces (three's Y-up, as cages are)
const cube = (faceFlat: boolean[] | null): Cage => ({
    positions: [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
    faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [0, 4, 7, 3], [1, 2, 6, 5]],
    uvs: null, faceFlat,
})

// the normals of each triangle's three corners
function triangleNormals(g: any) {
    const n = g.attributes.normal.array, idx = g.index.array, out: number[][][] = []
    for (let t = 0; t < idx.length; t += 3) out.push([0, 1, 2].map(k => [0, 1, 2].map(i => n[idx[t + k] * 3 + i])))
    return out
}
const same = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-5

describe('Catmull-Clark keeps flat shading', () => {
    it('gives each sub-face of a flat-shaded cube one normal', () => {
        const g = subdivideCage(cube(Array(6).fill(true)), ctx, 2)
        for (const [a, b, c] of triangleNormals(g)) { expect(same(a, b)).toBe(true); expect(same(a, c)).toBe(true) }
        expect(g.attributes.position.count).toBe(96 * 4) // 6 faces x 16 sub-faces, 4 corners each, none shared
    })

    it('keeps a smooth cube smooth', () => {
        const g = subdivideCage(cube(null), ctx, 2)
        expect(g.attributes.position.count).toBe(98) // the 98 points of a level-2 cube, shared
        expect(triangleNormals(g).some(([a, b]) => !same(a, b))).toBe(true)
    })

    it('mixes them per face, and keeps the smooth faces smooth', () => {
        // the top face (+Y, the 4th) flat, the rest smooth: at level 1 its 4 sub-faces are cells 12-15, triangles 24-31
        const g = subdivideCage(cube([false, false, false, true, false, false]), ctx, 1)
        const tris = triangleNormals(g)
        tris.slice(24, 32).forEach(([a, b, c]) => { expect(same(a, b) && same(a, c)).toBe(true); expect(a[1]).toBeGreaterThan(0.5) })
        expect(tris.filter((t, i) => (i < 24 || i >= 32) && !same(t[0], t[1])).length).toBeGreaterThan(0)
        // no smooth vertex takes the flat face's normal: its corners are its own
        // 26 points at level 1; the 25 that smooth faces use are shared, and the flat face's 4 sub-faces have their own
        // 16 corners (its centre point is only theirs)
        expect(g.attributes.position.count).toBe(25 + 16)
    })
})
