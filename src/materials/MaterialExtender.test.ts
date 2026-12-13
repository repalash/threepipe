import {beforeAll, expect, test} from 'vitest'
import type {MaterialExtension} from './MaterialExtension'

let tp: any
beforeAll(async() => {
    // through the package entry: importing the material modules alone runs into an import cycle
    tp = await import('../index')
}, 60_000)

// three recompiles a material only when its version changes (needsUpdate), so removing an extension must bump it,
// or the program keeps the extension's shader changes
test('UnregisterExtensions sets needsUpdate and calls onUnregister when it removes an extension, not when it removes none', () => {
    const material = new tp.PhysicalMaterial()
    let unregistered = 0
    const ext: MaterialExtension = {parsFragmentSnippet: '', isCompatible: () => true, onUnregister: () => unregistered++}
    material.registerMaterialExtensions([ext])
    expect(material.materialExtensions).toContain(ext)

    let version = material.version
    material.unregisterMaterialExtensions([ext])
    expect(material.materialExtensions).not.toContain(ext)
    expect(material.version).toBeGreaterThan(version)
    expect(unregistered).toBe(1)

    version = material.version
    material.unregisterMaterialExtensions([ext]) // not registered any more
    expect(material.version).toBe(version)
    expect(unregistered).toBe(1)
})

// A removed extension's defines would stay on the material, and its shader would compile with them although the code
// that reads them is gone (an SSGI define kept GIComposer from applying its occlusion after SSGI was removed).
test('UnregisterExtensions removes the extension\'s extraDefines keys and ownedDefines, not the ones another extension lists', () => {
    const material = new tp.PhysicalMaterial()
    const a: MaterialExtension = {
        isCompatible: () => true,
        extraDefines: {A_ENABLED: 1, SHARED: 1},
        ownedDefines: ['A_SET_BY_HAND'],
        onObjectRender: (_o, m) => { m.defines!.A_SET_BY_HAND = 1 },
    }
    const b: MaterialExtension = {isCompatible: () => true, ownedDefines: () => ['SHARED', 'B_OWN']}
    material.registerMaterialExtensions([a, b])
    Object.assign(material.defines, {A_ENABLED: 1, SHARED: 1, A_SET_BY_HAND: 1, B_OWN: 1, MATERIAL_OWN: 1})

    // onUnregister still sees the defines
    let seen: any
    a.onUnregister = m => { seen = {...m.defines} }
    material.unregisterMaterialExtensions([a])
    expect(seen.A_SET_BY_HAND).toBe(1)
    expect(material.defines.A_ENABLED).toBeUndefined()
    expect(material.defines.A_SET_BY_HAND).toBeUndefined()
    // b still lists SHARED; defines no extension lists stay
    expect(material.defines.SHARED).toBe(1)
    expect(material.defines.MATERIAL_OWN).toBe(1)

    material.unregisterMaterialExtensions([b])
    expect(material.defines.SHARED).toBeUndefined()
    expect(material.defines.B_OWN).toBeUndefined()
    expect(material.defines.MATERIAL_OWN).toBe(1)
})
