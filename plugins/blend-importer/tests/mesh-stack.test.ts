/**
 * The modifier stack's adapters (`loader/meshStack.ts`): a mesh read from the file, through `MeshData` and back, builds
 * exactly the geometry it builds directly. Every mesh of every fixture (all three layouts: MFace/MPoly, CustomData,
 * attribute_storage), every attribute compared value for value, so the stack starts from the same mesh the builder
 * was checked against Blender with.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {basename} from 'node:path'
import {listFixtures, loadBlend} from './fixtures'
import {createCtx} from '../src/loader/ctx'
import {createBufferGeometry} from '../src/loader/geometry'
import {buildGeometry} from '../src/loader/meshBuilder'
import {meshDataFromSource, sourceFromMeshData} from '../src/loader/meshStack'

const FILES = listFixtures()

function snapshot(g: any) {
    const attrs: Record<string, number[]> = {}
    for (const name of Object.keys(g.attributes).sort()) attrs[name] = Array.from(g.attributes[name].array as ArrayLike<number>)
    return {attrs, index: g.index ? Array.from(g.index.array as ArrayLike<number>) : null, groups: g.groups}
}

describe.skipIf(!FILES.length)('MeshSource -> MeshData -> MeshSource builds the same geometry', () => {
    const compared: number[] = []
    for (const file of FILES) {
        it(basename(file), async() => {
            const blend = await loadBlend(file)
            const meshes: any[] = blend.objects.Mesh ?? []
            const ctx = createCtx(THREE) as any
            let n = 0
            for (const me of meshes) {
                const direct = createBufferGeometry(me, ctx)
                const src = ctx.meshSources?.get(direct)
                if (!src) continue // no faces
                const round = buildGeometry(sourceFromMeshData(meshDataFromSource(src), src), direct.name, ctx)
                expect(snapshot(round), me.aname).toEqual(snapshot(direct))
                n++
            }
            compared.push(n)
        })
    }
    it('compared meshes from the fixtures (not only files without faces)', () => expect(compared.reduce((a, b) => a + b, 0)).toBeGreaterThan(20))
})
