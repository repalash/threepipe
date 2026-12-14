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
