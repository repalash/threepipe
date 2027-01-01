/**
 * Objects marked `userData.excludeFromExport` are left out of the glTF file, with their children, not written hidden.
 */
import {beforeAll, describe, expect, it} from 'vitest'
import {BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

function exportJson(obj: Object3D) {
    const writer = new tp.GLTFWriter2()
    return new Promise<any>((resolve) => {
        writer.write(obj, (json) => resolve(json), {binary: false, exporterOptions: {}} as any)
    })
}

const box = (name: string) => Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial()), {name})

describe('excludeFromExport', () => {
    it('leaves the object and its children out of the file, and keeps the rest', async() => {
        const root = new Group(); root.name = 'root'
        const kept = box('kept')
        const helper = box('helper'); helper.userData.excludeFromExport = true
        helper.add(box('helper-child'))
        root.add(kept, helper)
        const json = await exportJson(root)
        const names = (json.nodes ?? []).map((n: any) => n.name)
        expect(names).toContain('kept')
        expect(names).not.toContain('helper')
        expect(names).not.toContain('helper-child')
        expect(json.meshes.length).toBe(1)
        expect(helper.visible).toBe(true)
    })

    it('writes an excluded object when it is itself the object exported', async() => {
        const helper = box('helper'); helper.userData.excludeFromExport = true
        const json = await exportJson(helper)
        expect(json.nodes.map((n: any) => n.name)).toContain('helper')
    })

    it('leaves it out of a scene model root export too', async() => {
        const root = new Group(); root.name = 'scene'; root.userData.rootSceneModelRoot = true
        const helper = box('helper'); helper.userData.excludeFromExport = true
        root.add(box('kept'), helper)
        const json = await exportJson(root)
        const names = (json.nodes ?? []).map((n: any) => n.name)
        expect(names).toContain('kept')
        expect(names).not.toContain('helper')
    })
})
