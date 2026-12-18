import {describe, expect, it} from 'vitest'
import {Object3D, PhysicalMaterial} from 'threepipe'
import {ModellingPlugin} from '../src/ModellingPlugin'

/**
 * The document's material library (issues/open/modelling-tools/material-library.md): objects share named
 * materials through their mesh's slots, equal looks share on their own, and every change is one undo step.
 */
function makePlugin(): ModellingPlugin {
    const root = new Object3D()
    const viewer = {
        scene: {modelRoot: root, addObject: (o: Object3D) => root.add(o)},
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        forPlugin: () => undefined,
        assetManager: {registerGltfExtension: () => undefined, unregisterGltfExtension: () => undefined},
        setDirty: () => undefined,
        getPlugin: () => undefined,
        renderManager: {webglRenderer: undefined},
    }
    const plugin = new ModellingPlugin()
    plugin.onAdded(viewer as never)
    return plugin
}

async function must(plugin: ModellingPlugin, command: Record<string, unknown>) {
    const result = await plugin.run(command as never)
    expect(result.error).toBeUndefined()
    expect(result.ok).toBe(true)
    return result
}

const mat = (m: ModellingPlugin, name: string) => m.document.find(name)!.object.material as PhysicalMaterial
const library = (m: ModellingPlugin) => Object.keys(m.document.materials).sort()

describe('material library', () => {
    it('equal looks share one material without naming it; new grey primitives share the default', async() => {
        const m = makePlugin()
        for (let i = 0; i < 12; i++) await must(m, {op: 'primitive', type: 'cube', name: `bolt${i}`})
        expect(library(m)).toEqual(['material'])
        await must(m, {op: 'material', object: 'bolt*', preset: 'chrome'})
        expect(library(m)).toEqual(['chrome']) // the default lost its last user and went
        const first = mat(m, 'bolt0')
        for (let i = 1; i < 12; i++) expect(mat(m, `bolt${i}`)).toBe(first)
        expect(first.name).toBe('chrome')
        expect(first.metalness).toBe(1)
        // a second call giving the same look reuses it
        await must(m, {op: 'primitive', type: 'cube', name: 'late'})
        await must(m, {op: 'material', object: 'late', preset: 'chrome'})
        expect(mat(m, 'late')).toBe(first)
    })

    it('changing one object never changes another (copy-on-write); a name edits every user', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'a'})
        await must(m, {op: 'primitive', type: 'cube', name: 'b'})
        await must(m, {op: 'material', object: ['a', 'b'], preset: 'car-paint', color: '#1d4f91'})
        await must(m, {op: 'material', object: 'a', color: '#b3261e'})
        expect(mat(m, 'a')).not.toBe(mat(m, 'b'))
        expect(mat(m, 'b').color.getHexString()).toBe('1d4f91')
        expect(library(m)).toEqual(['car-paint', 'car-paint.001'])
        // edit by name: both objects of that material follow
        await must(m, {op: 'material', object: 'b', name: 'body-paint'})
        await must(m, {op: 'material', object: 'a', name: 'body-paint'})
        expect(mat(m, 'a')).toBe(mat(m, 'b'))
        await must(m, {op: 'material', name: 'body-paint', roughness: 0.2})
        expect(mat(m, 'a').roughness).toBe(0.2)
        expect(mat(m, 'a').clearcoat).toBe(1)
    })

    it('undo and redo of a library edit and of an assignment are exact, unused entries included', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'a'})
        await must(m, {op: 'material', object: 'a', preset: 'glass'})
        const glass = mat(m, 'a')
        await must(m, {op: 'material', object: 'a', preset: 'rubber'})
        expect(library(m)).toEqual(['rubber'])
        await must(m, {op: 'undo'})
        expect(library(m)).toEqual(['glass'])
        expect(mat(m, 'a').transmission).toBe(1)
        expect(mat(m, 'a')).toBe(glass) // the live material comes back, not a copy
        await must(m, {op: 'material', name: 'glass', ior: 1.33})
        await must(m, {op: 'undo'})
        expect(mat(m, 'a').ior).toBe(1.5)
        await must(m, {op: 'redo'})
        expect(mat(m, 'a').ior).toBe(1.33)
    })

    it('a duplicate shares the source material (metalness and roughness kept); delete prunes, undo restores', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'nut'})
        await must(m, {op: 'material', object: 'nut', preset: 'metal-satin'})
        await must(m, {op: 'duplicate', object: 'nut', move: [1, 0, 0], count: 2})
        const copies = m.document.entries.filter(e => e.name !== 'nut')
        expect(copies.length).toBe(2)
        for (const c of copies) expect(c.object.material).toBe(mat(m, 'nut'))
        await must(m, {op: 'delete', object: '*'})
        expect(library(m)).toEqual([])
        await must(m, {op: 'undo'})
        expect(library(m)).toEqual(['metal-satin'])
        expect(mat(m, 'nut').metalness).toBe(1)
    })

    it('join keeps both looks: two slots, two materials, two geometry groups', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'hub'})
        await must(m, {op: 'primitive', type: 'cube', name: 'tyre', position: [2, 0, 0]})
        await must(m, {op: 'material', object: 'hub', preset: 'chrome'})
        await must(m, {op: 'material', object: 'tyre', preset: 'tyre'})
        await must(m, {op: 'join', object: ['hub', 'tyre']})
        const hub = m.document.find('hub')!
        expect(hub.mesh.materials).toEqual(['chrome', 'tyre'])
        const mats = hub.object.material as unknown as PhysicalMaterial[]
        expect(Array.isArray(mats)).toBe(true)
        expect(mats.map(x => x.name)).toEqual(['chrome', 'tyre'])
        expect(hub.object.geometry!.groups.length).toBe(2)
        // one slot only
        await must(m, {op: 'material', object: 'hub', slot: 1, preset: 'rubber'})
        expect((hub.object.material as unknown as PhysicalMaterial[]).map(x => x.name)).toEqual(['chrome', 'rubber'])
    })

    it('inspect lists the library and each object\'s slots', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'a'})
        await must(m, {op: 'material', object: 'a', preset: 'chrome'})
        const all = (await must(m, {op: 'inspect'})).data as any
        expect(all.materials).toEqual([{name: 'chrome', users: ['a'], color: expect.any(String), metalness: 1, roughness: 0.23}])
        const one = (await must(m, {op: 'inspect', object: 'a'})).data as any
        expect(one.materials).toEqual(['chrome'])
    })

    it('display modes stay on through material edits and undo', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'a'})
        await must(m, {op: 'material', object: 'a', preset: 'accent-red'})
        await m.run({op: 'display', mode: 'solid'} as never)
        expect(mat(m, 'a').color.getHexString()).toBe('c8c8c8')
        await must(m, {op: 'material', name: 'accent-red', roughness: 0.1})
        expect(mat(m, 'a').color.getHexString()).toBe('c8c8c8')
        await must(m, {op: 'undo'})
        expect(mat(m, 'a').color.getHexString()).toBe('c8c8c8')
        await m.run({op: 'display', mode: 'material'} as never)
        expect(mat(m, 'a').color.getHexString()).not.toBe('c8c8c8')
    })

    it('an edit made on the material itself (the editor panel) becomes the library entry, for every user', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'a'})
        await must(m, {op: 'primitive', type: 'cube', name: 'b'})
        await must(m, {op: 'material', object: ['a', 'b'], preset: 'chrome'})
        const live = mat(m, 'a')
        live.roughness = 0.6
        live.setDirty()
        expect(m.document.materialSpec('chrome')!.roughness).toBe(0.6)
        // a later library change elsewhere keeps it
        await must(m, {op: 'primitive', type: 'cube', name: 'c'})
        await must(m, {op: 'material', object: 'c', preset: 'rubber'})
        expect(mat(m, 'b').roughness).toBe(0.6)
        // in solid display the grey is not taken for the material's colour
        await m.run({op: 'display', mode: 'solid'} as never)
        live.metalness = 0.5
        live.setDirty()
        expect(m.document.materialSpec('chrome')!.metalness).toBe(0.5)
        await m.run({op: 'display', mode: 'material'} as never)
        expect(live.color.getHexString()).not.toBe('c8c8c8')
    })

    it('a boolean keeps the target\'s slots: the cut faces take its material (Index Based), no stale cutter slot', async() => {
        const m = makePlugin()
        await must(m, {op: 'primitive', type: 'cube', name: 'a', size: 1})
        await must(m, {op: 'material', object: 'a', name: 'red', color: '#ff0000'})
        await must(m, {op: 'primitive', type: 'cube', name: 'c', size: 0.5, position: [0.5, 0.5, 0.5]})
        await must(m, {op: 'boolean', object: 'a', with: 'c'})
        expect(m.document.find('a')!.mesh.materials).toEqual(['red'])
        expect(Object.keys(m.document.materials)).toEqual(['red'])
    })
})
