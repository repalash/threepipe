/**
 * The Mirror modifier keeps the geometry builder's normals: the originals as they are, the copies reflected, and
 * welded vertices on the plane get the average of a normal and its reflection. Flat corners on the plane keep
 * their crease. Blender's X axis is three's X (AXIS_TO_THREE_COMP), so the plane here is x = 0.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {mirrorGeometry, MOD_MIR_AXIS_X} from '../src/loader/mirror'
import {createCtx} from '../src/loader/ctx'
import {buildGeometry, MeshSource} from '../src/loader/meshBuilder'

const ctx = createCtx(THREE)

function geometry(pos: number[], nor: number[], index: number[]) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3))
    g.setIndex(index)
    return g
}

const normal = (g: any, v: number) => [0, 1, 2].map(i => g.attributes.normal.array[v * 3 + i])

describe('Mirror normals', () => {
    // A strip from x = 0 to x = 1 rising to the plane, shared (smooth) vertices: 0 and 1 on the plane.
    const s = Math.SQRT1_2
    const smooth = () => geometry(
        [0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 1],
        [0.5, 0.86, 0, 0.5, 0.86, 0, s, s, 0, s, s, 0], // the builder's normals, not the face normal
        [0, 1, 2, 2, 1, 3],
    )

    it('keeps the originals, reflects the copies', () => {
        const out = mirrorGeometry(smooth(), {flag: MOD_MIR_AXIS_X}, ctx)
        expect(out.attributes.position.count).toBe(6) // 0 and 1 welded
        expect(normal(out, 2)).toEqual([s, s, 0].map(Math.fround))
        expect(normal(out, 4)).toEqual([-s, s, 0].map(Math.fround)) // the copy of 2
    })

    it('averages a welded vertex with its reflection', () => {
        const out = mirrorGeometry(smooth(), {flag: MOD_MIR_AXIS_X}, ctx)
        expect(normal(out, 0)[0]).toBe(0)
        expect(normal(out, 0)[1]).toBeCloseTo(1, 6)
    })

    it('keeps the crease of a flat face at the plane', () => {
        // one flat triangle touching the plane at vertex 0; its corners have the face normal
        const f = [1, 1, 0].map(x => x / Math.SQRT2)
        const g = geometry([0, 1, 0, 1, 0, 1, 1, 0, 0], [...f, ...f, ...f], [0, 1, 2])
        const out = mirrorGeometry(g, {flag: MOD_MIR_AXIS_X}, ctx)
        expect(out.attributes.position.count).toBe(6) // vertex 0 not welded
        expect(normal(out, 3)[0]).toBeCloseTo(-f[0], 6)
        expect(normal(out, 0)[0]).toBeCloseTo(f[0], 6)
    })

    it('computes normals for a geometry without', () => {
        const g = smooth()
        g.deleteAttribute('normal')
        expect(mirrorGeometry(g, {flag: MOD_MIR_AXIS_X}, ctx).attributes.normal).toBeTruthy()
    })
})

describe('Mirror merge, as mesh_mirror.cc', () => {
    // Blender merges a vertex with its copy when the two are closer than the tolerance (len_squared_v3v3 <
    // tolerance_sq), so at less than half the tolerance from the plane, and moves both to their midpoint, on the plane.
    const strip = (x: number) => geometry(
        [x, 1, 0, x, 1, 1, 1, 0, 0, 1, 0, 1],
        [0.5, 0.86, 0, 0.5, 0.86, 0, Math.SQRT1_2, Math.SQRT1_2, 0, Math.SQRT1_2, Math.SQRT1_2, 0],
        [0, 1, 2, 2, 1, 3],
    )

    it('keeps a vertex whose copy is farther than the tolerance', () => {
        // x = 0.00075: 0.00075 from the plane, but 0.0015 from its copy
        const out = mirrorGeometry(strip(0.00075), {flag: MOD_MIR_AXIS_X, tolerance: 0.001}, ctx)
        expect(out.attributes.position.count).toBe(8)
    })

    it('merges a vertex whose copy is within the tolerance, on the plane', () => {
        const out = mirrorGeometry(strip(0.0004), {flag: MOD_MIR_AXIS_X, tolerance: 0.001}, ctx)
        expect(out.attributes.position.count).toBe(6)
        expect(out.attributes.position.array[0]).toBe(0) // moved to the midpoint of it and its copy
    })
})

describe('Mirror seams from the shading of the faces', () => {
    // A quad sloping from the plane (x = 0, z = 1) down to x = 1 (z = 0), in Blender's coordinates. Shaded smooth, its
    // vertex normals are its face normal, as for any flat-lying smooth patch: the seam is smooth all the same.
    const quad = (faceFlat: number[] | null): MeshSource => ({
        positions: [0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1],
        cornerVerts: [0, 1, 2, 3], faceOffsets: [0, 4], faceCount: 1, vertCount: 4,
        materialSlots: 1, faceFlat, normalMode: 'split',
    })

    it('averages the normals of a smooth seam whose normals equal its face normal', () => {
        const out = mirrorGeometry(buildGeometry(quad(null), 'roof', ctx), {flag: MOD_MIR_AXIS_X}, ctx)
        expect(out.attributes.position.count).toBe(6) // the two vertices on the plane are welded
        for (let v = 0; v < out.attributes.position.count; v++) {
            if (Math.abs(out.attributes.position.array[v * 3]) < 1e-6) expect(Math.abs(normal(out, v)[0])).toBeLessThan(1e-6)
        }
    })

    it('keeps the crease of a flat-shaded face at the seam', () => {
        const out = mirrorGeometry(buildGeometry(quad([1]), 'roof', ctx), {flag: MOD_MIR_AXIS_X}, ctx)
        expect(out.attributes.position.count).toBe(8)
        for (let v = 0; v < out.attributes.position.count; v++) expect(Math.abs(normal(out, v)[0])).toBeGreaterThan(0.5)
    })
})
