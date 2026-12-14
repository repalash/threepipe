import {describe, expect, test} from 'vitest'
import {MaterialExtension, MaterialManager, PhysicalMaterial} from 'threepipe'

// A plugin's material extension unregistered while a material is out of the scene (bug log T62): when the material
// comes back it must not keep the old extension next to the new instance's, or its shader declares everything twice.

const ext = (name: string): MaterialExtension => ({uuid: name, shaderExtender: () => undefined} as any)

describe('MaterialManager extensions and materials out of the scene', () => {
    test('an extension unregistered while the material was out of the scene comes off when it comes back', () => {
        const manager = new MaterialManager()
        const a = ext('ssgi-1'), b = ext('ssgi-2')
        manager.registerMaterialExtension(a)
        const mat = new PhysicalMaterial()
        manager.registerMaterial(mat)
        expect(mat.materialExtensions).toContain(a)
        manager.unregisterMaterial(mat) // its last mesh left the scene
        manager.unregisterMaterialExtension(a) // the plugin is removed meanwhile
        expect(mat.materialExtensions).toContain(a) // out of reach then
        manager.registerMaterialExtension(b) // a new instance of the plugin
        manager.registerMaterial(mat) // back in the scene
        expect(mat.materialExtensions).toContain(b)
        expect(mat.materialExtensions).not.toContain(a)
    })

    test('an extension the app added to the material itself stays, and a re-registered one is not doubled', () => {
        const manager = new MaterialManager()
        const own = ext('app'), a = ext('plugin')
        const mat = new PhysicalMaterial()
        mat.registerMaterialExtensions([own])
        manager.registerMaterialExtension(a)
        manager.registerMaterial(mat)
        manager.unregisterMaterial(mat)
        manager.registerMaterial(mat)
        expect(mat.materialExtensions).toContain(own)
        expect(mat.materialExtensions.filter(e => e === a)).toHaveLength(1)
    })
})
