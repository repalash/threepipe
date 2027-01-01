/**
 * MaterialConfiguratorBasePlugin: adding and removing variations by key.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

const material = (name: string) => {
    const m = new tp.PhysicalMaterial()
    m.name = name
    return m
}

describe('MaterialConfiguratorBasePlugin variations', () => {
    test('materials added with the same key go to one variation, with that key', () => {
        const plugin = new tp.MaterialConfiguratorBasePlugin()
        plugin.addVariation(material('leather'), 'strap')
        plugin.addVariation(material('rubber'), 'strap')
        expect(plugin.variations.map(v => [v.uuid, v.materials.map(m => m.name)])).toEqual([['strap', ['leather', 'rubber']]])
    })

    test('the uuid of a variation is a key for it, also with special characters in the name', () => {
        const plugin = new tp.MaterialConfiguratorBasePlugin()
        const variation = plugin.createVariation(material('Gold (18k)'))
        plugin.addVariation(material('silver'), variation.uuid)
        plugin.addVariation(material('Gold (18k)')) // without a key: by its name
        expect(plugin.variations).toEqual([variation])
        expect(variation.materials.map(m => m.name)).toEqual(['silver', 'Gold (18k)'])
    })

    test.each(['strap', 'Metal (1)', 'C++', 'a|b', '[x]', 'Fabric+('])('a key is the name of a material in the scene, not a pattern: %s', (name) => {
        const plugin = new tp.MaterialConfiguratorBasePlugin()
        const inScene = material(name)
        const manager = new tp.MaterialManager()
        manager.registerMaterial(inScene)
        ;(plugin as any)._viewer = {materialManager: manager}
        ;(plugin as any).refreshUi = () => undefined
        for (const added of ['leather', name]) {
            const m = material(added)
            m.color.set('#ff0000')
            plugin.addVariation(m, name)
        }
        expect(plugin.variations.length).toBe(1)
        expect(plugin.findVariation(name)).toBe(plugin.variations[0])
        expect(plugin.findVariation(name + '2')).toBeUndefined()
        inScene.color.set('#ffffff')
        expect(plugin.applyVariation(plugin.variations[0], 0)).toBe(true)
        expect(inScene.color.getHexString()).toBe('ff0000')
    })

    test('an empty key is no key', () => {
        const plugin = new tp.MaterialConfiguratorBasePlugin()
        plugin.addVariation(material('leather'), '')
        expect(plugin.findVariation('leather')).toBe(plugin.variations[0])
    })

    test('without a key, the name of the material is used, or its uuid', () => {
        const plugin = new tp.MaterialConfiguratorBasePlugin()
        const unnamed = material('')
        const variation = plugin.createVariation(material('a.b'))
        expect(plugin.findVariation('a.b')).toBe(variation)
        expect(plugin.findVariation('axb')).toBeUndefined() // the name, not a regex
        expect(plugin.createVariation(unnamed).uuid).toBe(unnamed.uuid)
    })

    test('removing a variation that is not in the list removes nothing', () => {
        const plugin = new tp.MaterialConfiguratorBasePlugin()
        const a = plugin.createVariation(material('a'))
        const b = plugin.createVariation(material('b'))
        plugin.removeVariation(a)
        plugin.removeVariation(a) // again
        expect(plugin.variations).toEqual([b])
    })
})
