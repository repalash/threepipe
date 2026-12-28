/**
 * The Solidify and Array modifiers in the importer (`loader/modifiers.ts`, on polygon meshes). Their algorithms are the
 * kernel's ports, checked against Blender 5.3's evaluated meshes in `@threepipe/mesh-kernel`'s
 * `tests/modifier-parity.test.ts`; here, whole objects from a Blender file and the size the importer has to handle.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {MeshData} from '@threepipe/mesh-kernel'
import {createCtx} from '../src/loader/ctx'
import {arrayMesh, MAX_ARRAY_COPIES, solidifyMesh} from '../src/loader/modifiers'
import {meshDataFromSource} from '../src/loader/meshStack'
import {createMesh} from '../src/loader/mesh'
import {createBufferGeometry} from '../src/loader/geometry'
import {fixturePath, loadBlend} from './fixtures'

const ctx = createCtx(THREE) as any

describe('Solidify on a large open mesh', () => {
    it('makes a rim on 40 000 separate triangles (more edges than a function call takes arguments)', () => {
        const count = 40000, positions = new Float32Array(count * 9), faces: number[][] = []
        for (let t = 0; t < count; t++) {
            positions.set([t * 2, 0, 0, t * 2 + 1, 0, 0, t * 2, 1, 0], t * 9)
            faces.push([t * 3, t * 3 + 1, t * 3 + 2])
        }
        const out = solidifyMesh(MeshData.fromFaces({positions, faces}), {offset: 0.1, offset_fac: -1, flag: 1}, () => {})
        expect(out.facesNum).toBe(count * 2 + count * 3) // the triangles, their copies, a rim quad per edge
    })
})

describe('Array on a long Fit Length', () => {
    it('makes at most MAX_ARRAY_COPIES copies (the kernel computes the fitted count; it ignores count)', () => {
        const quad = MeshData.fromFaces({positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], faces: [[0, 1, 2, 3]]})
        // fit_type 1 (Fit Length), length 100 000, a constant offset of 1 (offset_type 1): 100 001 copies unlimited
        const out = arrayMesh(quad, {fit_type: 1, length: 100000, offset_type: 1, offset: [1, 0, 0], count: 2}, () => {})
        expect(out.facesNum).toBe(MAX_ARRAY_COPIES)
    })
})

// solidify-topology-5.3.blend (bpy 5.3): Solidify after touching faces, Mirror, Array and Subdivision, with and without merging.
// The triangle counts are Blender's own evaluated meshes (`mesh.loop_triangles`), printed when the file was made.
const TOPOLOGY = fixturePath('solidify-topology-5.3.blend')
function listToArray(lb: any): any[] {
    const out: any[] = []
    for (let n = lb?.first, i = 0; n && i < 256; n = n.next, i++) out.push(n)
    return out
}
describe.skipIf(!TOPOLOGY)('Solidify topology, as Blender 5.3 evaluates it', () => {
    const blender: Record<string, number> = {
        Touching: 24, Joined: 20, MirrorMerge: 20, MirrorApart: 24,
        ArrayMerge: 28, ArrayApart: 36, ArrayNoFinal: 72, ArrayFinal: 60, ArrayGapMerge: 28,
        SubsurfTouching: 64, SubsurfJoined: 56, // Subdivision (level 1) before Solidify keeps the faces apart too
    }
    it('makes the same number of triangles', async() => {
        const blend = await loadBlend(TOPOLOGY!)
        const got: Record<string, number> = {}
        for (const name of Object.keys(blender)) {
            const o = (blend.objects.Object ?? []).find((x: any) => x.id?.name === 'OB' + name)
            got[name] = (createMesh(o, new WeakMap(), createCtx(THREE) as any) as any).geometry.index.count / 3
        }
        expect(got).toEqual(blender)
    })

    it('moves merged Array vertices onto the ones they merge into', async() => {
        // copies 1.005 apart, Merge distance 0.01: Blender's evaluated x (Solidify off) are 0, 1, 2.005 and 3.01
        const blend = await loadBlend(TOPOLOGY!)
        const o = (blend.objects.Object ?? []).find((x: any) => x.id?.name === 'OBArrayGapMerge')
        const array = listToArray(o.modifiers).find((m: any) => m.modifier?.type === 12)
        const base = createBufferGeometry(o.data, ctx)
        const mesh = arrayMesh(meshDataFromSource(ctx.meshSources!.get(base)), array, () => {})
        const p = mesh.positions
        const xs = [...new Set(Array.from({length: mesh.vertsNum}, (_, v) => Math.round(p[v * 3] * 1e4) / 1e4))].sort((a, b) => a - b)
        expect(xs).toEqual([0, 1, 2.005, 3.01])
    })
})
