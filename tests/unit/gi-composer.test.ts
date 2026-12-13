/**
 * GIComposer: the material extension is registered with the first provider and removed with the last, the shader
 * block takes the providers by priority, the cache key follows their flags, and the declarations that SSGI's patch reads
 * are added whenever the define is set.
 */
import {beforeAll, expect, test, vi} from 'vitest'

let GIComposer: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    await import('../../src/index')
    GIComposer = (await import('../../plugins/webgi-plugins/src/utils/GIComposer')).GIComposer
}, 60_000)

function mockViewer() {
    return {
        assetManager: {materials: {registerMaterialExtension: vi.fn(), unregisterMaterialExtension: vi.fn()}},
        setDirty: vi.fn(),
    }
}

function provider(id: string, priority: number, active = true, extra: any = {}) {
    return {
        id, priority, isActive: () => active, includesOcclusion: false, includesBounce: () => false,
        specularOcclusion: () => false, fragmentPars: `uniform float ${id}Scale;`,
        fragmentSample: `giEnvSample = vec4(iblIrradiance * ${id}Scale, 1.0);`, ...extra,
    }
}

const shader = () => ({
    defines: {GI_COMPOSER: 1} as any,
    vertexShader: 'void main() {\n#include <uv_vertex>\n}',
    fragmentShader: 'void main() {\n#include <lights_fragment_maps>\nvec3 totalDiffuse = vec3(0.0);\n}',
})

test('one composer per viewer; the extension comes with the first provider and goes with the last', () => {
    const viewer = mockViewer()
    const c = GIComposer.Get(viewer)
    expect(GIComposer.Get(viewer)).toBe(c)
    expect(GIComposer.Get(mockViewer())).not.toBe(c)
    const materials = viewer.assetManager.materials
    const a = provider('a', 1), b = provider('b', 2)
    c.register(a)
    c.register(b)
    c.register(a)
    expect(materials.registerMaterialExtension).toHaveBeenCalledTimes(1)
    expect(c.providers).toEqual([b, a])
    c.unregister(a)
    expect(materials.unregisterMaterialExtension).not.toHaveBeenCalled()
    c.unregister(b)
    expect(materials.unregisterMaterialExtension).toHaveBeenCalledTimes(1)
    expect(c.providers).toEqual([])
})

test('the shader takes the active providers by priority; the define and the cache key follow them', () => {
    const c = GIComposer.Get(mockViewer())
    const ext = c.materialExtension
    const a = provider('a', 1, true, {includesOcclusion: true})
    const b = provider('b', 2, true, {specularOcclusion: () => true})
    const off = provider('off', 3, false)
    c.register(a)
    c.register(b)
    c.register(off)
    expect(ext.extraDefines.GI_COMPOSER()).toBe(1)
    expect(ext.computeCacheKey()).toBe('gicbs,ao')

    const s = shader()
    ext.shaderExtender(s)
    const f = s.fragmentShader
    expect(f).toContain('uniform float aScale;')
    expect(f).not.toContain('offScale')
    // b (priority 2) is tried before a
    expect(f.indexOf('// b')).toBeLessThan(f.indexOf('// a'))
    expect(f.indexOf('#include <lights_fragment_maps>')).toBeLessThan(f.indexOf('float giEnvOwned'))
    expect(f.indexOf('float giEnvOwned')).toBeLessThan(f.indexOf('vec3 totalDiffuse'))

    c.unregister(a)
    c.unregister(b)
    expect(ext.extraDefines.GI_COMPOSER()).toBe(undefined)
    c.unregister(off)
})

test('with the define set and no active provider, the declarations that SSGI reads are still added', () => {
    const c = GIComposer.Get(mockViewer())
    c.register(provider('a', 1, false))
    const s = shader()
    c.materialExtension.shaderExtender(s)
    expect(s.fragmentShader).toContain('float giEnvOwned = 0.0, giBounceOwned = 0.0;')
    const none = shader()
    none.defines = {}
    c.materialExtension.shaderExtender(none)
    expect(none.fragmentShader).not.toContain('giEnvOwned')
})

test('removing the extension removes the define from a material', () => {
    const c = GIComposer.Get(mockViewer())
    const material = {defines: {GI_COMPOSER: 1} as any, needsUpdate: false}
    c.materialExtension.onUnregister(material)
    expect(material.defines.GI_COMPOSER).toBeUndefined()
    expect(material.needsUpdate).toBe(true)
})
