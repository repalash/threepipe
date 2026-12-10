/**
 * The uv origin of geometries (IGeometryUserData.uvOrigin): `top-left` on the geometries GLTFLoader2 loads (the glTF
 * convention), kept when saved, and `bottom-left` written by GLTFExporter2 for a geometry with uvs that does not have it
 * (a three.js geometry), so it is not read as `top-left` when loaded again.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {LoadingManager} from 'three'

// Deferred import — threepipe core has circular static-init dependencies that only resolve once the graph is fully loaded.
let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

async function exportJson(root: any) {
    const exporter = new tp.GLTFExporter2()
    for (const ext of tp.GLTFExporter2.ExportExtensions) exporter.register(ext)
    return new Promise<any>((resolve, reject) => exporter.parse(root, resolve as any, reject as any, {}))
}

async function importJson(json: any) {
    const loader = new tp.GLTFLoader2(new LoadingManager())
    for (const ext of tp.GLTFLoader2.ImportExtensions) loader.register(ext)
    return loader.parseAsync(JSON.stringify(json), '')
}

function scene() {
    const root = new tp.Object3D2()
    const box = new tp.Mesh2(new tp.BoxGeometry(), new tp.PhysicalMaterial()) // a three.js geometry: bottom-left
    box.name = 'box'
    const gltf = new tp.Mesh2(new tp.BoxGeometry(), new tp.PhysicalMaterial())
    gltf.geometry.userData.uvOrigin = 'top-left'
    gltf.name = 'gltf'
    const noUv = new tp.Mesh2(new tp.BoxGeometry(), new tp.PhysicalMaterial())
    noUv.geometry.deleteAttribute('uv')
    noUv.name = 'noUv'
    root.add(box, gltf, noUv)
    return root
}

const extrasOf = (json: any, name: string) => json.meshes[json.nodes.find((n: any) => n.name === name).mesh].primitives[0].extras

describe('uv origin of geometries', () => {
    test('export writes bottom-left for a geometry with uvs and no uv origin, and the uv origin of the others', async() => {
        const json = await exportJson(scene())
        expect(extrasOf(json, 'box')?.uvOrigin).toBe('bottom-left')
        expect(extrasOf(json, 'gltf')?.uvOrigin).toBe('top-left')
        expect(extrasOf(json, 'noUv')?.uvOrigin).toBeUndefined()
    })

    test('import keeps the saved uv origin and sets top-left on the others', async() => {
        const json = await exportJson(scene())
        const loaded = await importJson(json)
        const origin = (name: string) => (loaded.scene.getObjectByName(name) as any).geometry.userData.uvOrigin
        expect(origin('box')).toBe('bottom-left')
        expect(origin('gltf')).toBe('top-left')
        expect(origin('noUv')).toBe('top-left')

        // a glTF file from elsewhere (no extras): top-left
        for (const mesh of json.meshes) for (const p of mesh.primitives) delete p.extras
        const other = await importJson(json)
        expect((other.scene.getObjectByName('box') as any).geometry.userData.uvOrigin).toBe('top-left')
    })
})
