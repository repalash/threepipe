/**
 * Which image a material takes through the nodes between it and the shader, and per-node UV transforms of a
 * shared packed image.
 *
 * `texture-nodes-5.3.blend` (Blender 5.3, `bpy`):
 * - NormalMapTri: a Normal Map node with `//tex/mask.png` into its Strength (linked first) and `//tex/normal.png`
 *   into its Color; a Mix (Color) node with `//tex/factor.png` into its Factor (linked first) and `//tex/a.png` into
 *   A, into Base Color.
 * - PackedTri: one packed image in two Image Texture nodes: one through a Mapping node of scale (2, 3) into Base
 *   Color, one on plain UVs into Emission Color.
 */
import {afterAll, beforeAll, describe, expect, it} from 'vitest'
import {readFileSync} from 'node:fs'
import * as THREE from 'three'
import * as TP from 'threepipe'
import {fixturePath, loadBlend} from './fixtures'
import {BlendLoader} from '../src/threejs'
import {createObjects} from '../src/loader'
import {createCtx} from '../src/loader/ctx'

const FILE = fixturePath('texture-nodes-5.3.blend')

function materialOf(root: any, name: string) {
    let m: any
    root.traverse((o: any) => { if (o.isMesh && o.name === name) m = o.material })
    return m
}

describe.skipIf(!FILE)('images through nodes', () => {
    it('a Normal Map node gives the image of its Color, a Mix node not its Factor', async() => {
        const bytes = readFileSync(FILE!)
        const loader = new BlendLoader().setTextureLoader(async(url) => {
            const t = new THREE.DataTexture(new Uint8Array(4), 1, 1)
            t.name = url.split('/').pop()!
            return t
        })
        const {scene} = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 'https://example.com/')
        const m = materialOf(scene, 'NormalMapTri')
        expect(m.normalMap?.name).toBe('normal.png')
        expect(m.map?.name).toBe('a.png')
    })
})

describe.skipIf(!FILE)('a packed image in two nodes', () => {
    // Node has no Image element: a stand-in, never loaded, so the textures are made (their images don't matter here)
    const g = globalThis as any
    let image: any
    beforeAll(() => { image = g.Image; g.Image = class { onload: any; onerror: any; src = '' } })
    afterAll(() => { g.Image = image })

    it('gives each node its own UV transform', async() => {
        const roots = await createObjects(await loadBlend(FILE!), createCtx(TP))
        const root = new TP.Object3D()
        root.add(...roots)
        const m = materialOf(root, 'PackedTri')
        expect(m.map.repeat.toArray()).toEqual([2, 3])
        expect(m.emissiveMap.repeat.toArray()).toEqual([1, 1]) // plain UVs, not the Mapping of the other node
        expect(m.emissiveMap.source).toBe(m.map.source) // decoded once
    })
})
