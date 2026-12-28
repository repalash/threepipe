/**
 * Subdivision's Boundary Smooth. `subsurf-boundary-5.3.blend` (bpy 5.3): a 2 × 2 plane, Subdivision level 2 with
 * Boundary Smooth "All" (the default) and "Keep Corners", Limit Surface off (the importer doesn't project to the limit
 * surface). Blender's subdiv.cc maps All to OpenSubdiv's edge-only boundary (the corners round inward) and Keep Corners
 * to edge-and-corner (a single face's corners stay). The x coordinates are Blender's evaluated vertices.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {fixturePath, loadBlend} from './fixtures'
import {createMesh} from '../src/loader/mesh'
import {createCtx} from '../src/loader/ctx'

const FILE = fixturePath('subsurf-boundary-5.3.blend')

const blender: Record<string, number[]> = {
    All: [0.0625, 0.125, 0.3125, 0.53125, 0.5625, 0.625, 1, 1.375, 1.4375, 1.46875, 1.6875, 1.875, 1.9375],
    KeepCorners: [0, 0.5, 1, 1.5, 2],
}

describe.skipIf(!FILE)('Subdivision Boundary Smooth, as Blender 5.3', () => {
    it('rounds the corners with All and keeps them with Keep Corners', async() => {
        const blend = await loadBlend(FILE!)
        for (const name of Object.keys(blender)) {
            const o = (blend.objects.Object ?? []).find((x: any) => x.id?.name === 'OB' + name)
            const g = (createMesh(o, new WeakMap(), createCtx(THREE) as any) as any).geometry
            const xs = [...new Set(Array.from({length: g.attributes.position.count}, (_, v) => Math.round(g.attributes.position.getX(v) * 1e5) / 1e5))].sort((a, b) => a - b)
            expect({name, xs}).toEqual({name, xs: blender[name]})
        }
    })
})

describe('Catmull-Clark triangle budget', () => {
    it('subdivides nothing when one level is already over it', async() => {
        const {subdivideMesh} = await import('../src/loader/catmull')
        const {MeshData} = await import('@threepipe/mesh-kernel')
        // 3 quads: one level is 12 quads, 24 triangles
        const mesh = () => MeshData.fromFaces({positions: [0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0, 0, 1, 0, 1, 1, 0, 2, 1, 0, 3, 1, 0], faces: [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6]]})
        expect(subdivideMesh(mesh(), 2, {maxTriangles: 24})!.facesNum).toBe(12) // capped at one level
        expect(subdivideMesh(mesh(), 2, {maxTriangles: 23})).toBeNull()
    })
})
