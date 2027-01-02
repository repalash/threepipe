/**
 * The role of a material (`material.userData.role`, website/guide/asset-rules.md): what it is for, `wall` or `bark`, so a
 * game can dress it. It has to be there after everything a model goes through on its way into a game.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {LoadingManager} from 'three'
import {NodeIO} from '@gltf-transform/core'
import {dedup, prune} from '@gltf-transform/functions'

// Deferred import — threepipe core has circular static-init dependencies that only resolve once the graph is fully loaded.
let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

/** Two walls and a roof: the materials are equal but for their role (and have no name). */
function house() {
    const root = new tp.Object3D2()
    for (const role of ['wall', 'roof']) {
        const mesh = new tp.Mesh2(new tp.BoxGeometry(), new tp.PhysicalMaterial({color: '#b8a58c'}))
        mesh.name = role
        mesh.material.userData.role = role
        root.add(mesh)
    }
    return root
}

async function exportGlb(root: any) {
    const exporter = new tp.GLTFExporter2()
    for (const ext of tp.GLTFExporter2.ExportExtensions) exporter.register(ext)
    return new Promise<ArrayBuffer>((resolve, reject) => exporter.parse(root, resolve as any, reject as any, {exportExt: 'glb'} as any))
}

async function importGlb(glb: ArrayBuffer) {
    const loader = new tp.GLTFLoader2(new LoadingManager())
    for (const ext of tp.GLTFLoader2.ImportExtensions) loader.register(ext)
    return (await loader.parseAsync(glb, '')).scene
}

const roles = (scene: any) => ['wall', 'roof'].map(n => scene.getObjectByName(n).material.userData.role)

describe('the role of a material', () => {
    test('is kept in a GLB, saved and loaded twice', async() => {
        const once = await importGlb(await exportGlb(house()))
        expect(roles(once)).toEqual(['wall', 'roof'])
        expect(roles(await importGlb(await exportGlb(once)))).toEqual(['wall', 'roof'])
    })

    test('is in the extras of the glTF material, where other software finds it', async() => {
        const doc = await new NodeIO().readBinary(new Uint8Array(await exportGlb(house())))
        expect(doc.getRoot().listMaterials().map(m => m.getExtras().role)).toEqual(['wall', 'roof'])
    })

    test('keeps equal materials apart when a file is optimized', async() => {
        const glb = new Uint8Array(await exportGlb(house()))
        // the uuid the exporter writes would keep them apart too: without it only the role does
        const optimized = async(withRole: boolean) => {
            const doc = await new NodeIO().readBinary(glb)
            for (const m of doc.getRoot().listMaterials()) m.setExtras(withRole ? {role: m.getExtras().role} : {})
            await doc.transform(dedup(), prune())
            return doc.getRoot().listMaterials().map(m => m.getExtras().role)
        }
        expect(await optimized(true)).toEqual(['wall', 'roof'])
        expect(await optimized(false)).toHaveLength(1)
    })

    test('is kept by a clone and by the JSON of a material', () => {
        const material = new tp.PhysicalMaterial()
        material.userData.role = 'bark'
        expect(material.clone().userData.role).toBe('bark')
        expect(new tp.PhysicalMaterial().fromJSON(material.toJSON(), undefined, true)?.userData.role).toBe('bark')
    })

    // `copy` and `setValues` of a material replace the userData, unless `setValues` is told to keep it
    test('is lost by copying another material onto it, and kept by setValues(look, undefined, false)', () => {
        const dressed = (dress: (wall: any, look: any) => void) => {
            const wall = new tp.PhysicalMaterial(), look = new tp.PhysicalMaterial({color: '#ff0000'})
            wall.userData.role = 'wall'
            dress(wall, look)
            expect(wall.color.getHexString()).toBe('ff0000')
            return wall.userData.role
        }
        expect(dressed((wall, look) => wall.copy(look))).toBeUndefined()
        expect(dressed((wall, look) => wall.setValues(look))).toBeUndefined()
        expect(dressed((wall, look) => wall.setValues(look, undefined, false))).toBe('wall')
    })

    test('lets a model be dressed again, as the guide does it', () => {
        const model = house()
        model.traverse((o: any) => { if (o.material) o.material.name = 'of ' + o.name })
        for (const color of ['ff0000', '00ff00']) {
            const look: Record<string, any> = {wall: new tp.PhysicalMaterial({color: '#' + color})}
            model.traverse((object: any) => {
                const material = object.material, dress = look[material?.userData.role]
                if (!dress) return
                const name = material.name
                material.setValues(dress, undefined, false)
                material.name = name
            })
            const of = (name: string) => (model.getObjectByName(name) as any).material
            expect(of('wall').color.getHexString()).toBe(color)
            expect(of('wall').name).toBe('of wall')
            expect(of('roof').color.getHexString()).toBe('b8a58c')
        }
        expect(roles(model)).toEqual(['wall', 'roof'])
    })
})
