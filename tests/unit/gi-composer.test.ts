/**
 * GIComposer: the material extension is registered with the first provider and removed with the last; the shader
 * takes the environment light providers by priority and the minimum of the occlusion providers; providers apply to the
 * materials they accept; the cache key follows their flags; and the declarations that SSGI's patch reads are added
 * whenever the define is set.
 */
import {beforeAll, expect, test, vi} from 'vitest'

let GIComposer: any, tp: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index')
    GIComposer = (await import('../../plugins/webgi-plugins/src/utils/GIComposer')).GIComposer
}, 60_000)

function mockViewer() {
    return {
        assetManager: {materials: {registerMaterialExtension: vi.fn(), unregisterMaterialExtension: vi.fn()}},
        setDirty: vi.fn(),
    }
}

function envProvider(id: string, priority: number, extra: any = {}) {
    return {
        id, priority, isActive: () => true, fragmentPars: `uniform float ${id}Scale;`,
        fragmentSample: `giEnvSample = vec4(iblIrradiance * ${id}Scale, 1.0);`, ...extra,
    }
}

function occProvider(id: string, extra: any = {}) {
    return {id, priority: 0, isActive: () => true, fragmentOcclusion: `giOccSample = vec2(0.5, 0.25); // ${id}occ`, ...extra}
}

const shader = (defines: any = {GI_COMPOSER: 1}) => ({
    defines,
    vertexShader: 'void main() {\n#include <uv_vertex>\n}',
    fragmentShader: 'void main() {\n#include <lights_fragment_maps>\n#include <lights_fragment_end>\n#include <aomap_fragment>\nvec3 totalDiffuse = vec3(0.0);\n}',
})

test('one composer per viewer; the extension comes with the first provider and goes with the last', () => {
    const viewer = mockViewer()
    const c = GIComposer.Get(viewer)
    expect(GIComposer.Get(viewer)).toBe(c)
    expect(GIComposer.Get(mockViewer())).not.toBe(c)
    const materials = viewer.assetManager.materials
    const a = envProvider('a', 1), b = envProvider('b', 2)
    c.register(a)
    c.register(b)
    c.register(a)
    // once per new provider (MaterialManager ignores a second registration), so it comes back after clearExtensions
    expect(materials.registerMaterialExtension).toHaveBeenCalledTimes(2)
    expect(materials.registerMaterialExtension.mock.calls.every((call: any[]) => call[0] === c.materialExtension)).toBe(true)
    expect(c.providers).toEqual([b, a])
    c.unregister(a)
    expect(materials.unregisterMaterialExtension).not.toHaveBeenCalled()
    c.unregister(b)
    expect(materials.unregisterMaterialExtension).toHaveBeenCalledTimes(1)
    expect(c.providers).toEqual([])
})

test('environment light by priority, occlusion as the minimum; the define and the cache key follow the providers', () => {
    const c = GIComposer.Get(mockViewer())
    const ext = c.materialExtension
    const a = envProvider('a', 1, {includesOcclusion: () => true})
    const b = envProvider('b', 2, {specularOcclusion: () => true})
    const off = envProvider('off', 3, {isActive: () => false})
    const v = occProvider('v')
    for (const p of [a, b, off, v]) c.register(p)
    expect(ext.extraDefines.GI_COMPOSER()).toBe(1)
    const material = {}
    expect(ext.computeCacheKey(material)).toBe('gic[["b","se",""],["a","oe",""],["v","v",""]]')
    // an id that ends like a flag gives another key than the same letters as id and flags
    c.register(envProvider('ao', 0))
    expect(ext.computeCacheKey(material)).not.toContain('"aoe"')
    expect(ext.computeCacheKey(material)).toContain('["ao","e",""]')
    c.unregister(c.providers.find((p: any) => p.id === 'ao'))

    const s = shader()
    ext.shaderExtender(s, material)
    const f = s.fragmentShader
    expect(f).toContain('uniform float aScale;')
    expect(f).not.toContain('offScale')
    // b (priority 2) is tried before a; the occlusion is not applied where a's light includes it
    expect(f.indexOf('{ // b')).toBeLessThan(f.indexOf('{ // a'))
    expect(f).toContain('giEnvOwned = 1.0;')
    expect(f).toMatch(/if \(giEnvOwned < 0\.5\) \{\s*\{ \/\/ v/)
    // the flags are globals; the block goes in between the environment light and its use
    expect(f.indexOf('float giEnvOwned')).toBeLessThan(f.indexOf('void main()'))
    expect(f.indexOf('#include <lights_fragment_maps>')).toBeLessThan(f.indexOf('{ // b'))
    expect(f.indexOf('{ // v')).toBeLessThan(f.indexOf('#include <lights_fragment_end>'))
    // without SSGI, the occlusion applies after the AO map
    expect(f.indexOf('#include <aomap_fragment>')).toBeLessThan(f.indexOf('reflectedLight.indirectDiffuse *= giOcclusion;'))
    expect(f.indexOf('reflectedLight.indirectDiffuse *= giOcclusion;')).toBeLessThan(f.indexOf('vec3 totalDiffuse'))
    expect(f).toContain('#if !defined(SSRTAO_ENABLED) || SSRTAO_ENABLED < 1')
    // also without an environment map (a provider can give its own light)
    expect(f).toContain('#if defined( RE_IndirectDiffuse )\n{')
    expect(f).not.toContain('USE_ENVMAP')
    // the clearcoat is a reflection lobe: the reflection visibility
    expect(f).toContain('clearcoatSpecularIndirect *= giSpecVisibility;')

    for (const p of [a, b, off]) c.unregister(p)
    // no occlusion block without an occlusion provider
    c.unregister(v)
    c.register(envProvider('e', 1))
    const s2 = shader()
    ext.shaderExtender(s2, material)
    expect(s2.fragmentShader).not.toContain('*= giOcclusion')
    c.unregister(c.providers[0])
    expect(ext.extraDefines.GI_COMPOSER()).toBe(undefined)
})

test('the block goes in also when another extension expanded lights_fragment_maps (AnisotropyPlugin)', () => {
    const c = GIComposer.Get(mockViewer())
    c.register(envProvider('a', 1))
    const s = shader()
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', 'iblIrradiance += vec3(1.0); // expanded')
    c.materialExtension.shaderExtender(s, {})
    expect(s.fragmentShader.indexOf('// expanded')).toBeLessThan(s.fragmentShader.indexOf('{ // a'))
    expect(s.fragmentShader.indexOf('{ // a')).toBeLessThan(s.fragmentShader.indexOf('#include <lights_fragment_end>'))
})

test('a provider applies only to the materials it accepts', () => {
    const c = GIComposer.Get(mockViewer())
    const ext = c.materialExtension
    const onObjectRender = vi.fn()
    const p = envProvider('opaque', 1, {appliesTo: (m: any) => !m.transparent, onObjectRender})
    c.register(p)
    const opaque = {transparent: false}, glass = {transparent: true}
    expect(ext.computeCacheKey(opaque)).toBe('gic[["opaque","e",""]]')
    expect(ext.computeCacheKey(glass)).toBe('gic[]')
    const s = shader()
    ext.shaderExtender(s, glass)
    expect(s.fragmentShader).not.toContain('opaqueScale')
    // the declarations that SSGI's patch reads are there all the same
    expect(s.fragmentShader).toContain('float giEnvOwned = 0.0, giBounceOwned = 0.0, giOcclusion = 1.0, giSpecVisibility = 1.0;')
    ext.onObjectRender({}, glass, {})
    expect(onObjectRender).not.toHaveBeenCalled()
    ext.onObjectRender({}, opaque, {})
    expect(onObjectRender).toHaveBeenCalledTimes(1)
})

test('with the define set and no active provider, the declarations are still added; without the define nothing', () => {
    const c = GIComposer.Get(mockViewer())
    c.register(envProvider('a', 1, {isActive: () => false}))
    const s = shader()
    c.materialExtension.shaderExtender(s, {})
    expect(s.fragmentShader).toContain('float giEnvOwned = 0.0')
    const none = shader({})
    c.materialExtension.shaderExtender(none, {})
    expect(none.fragmentShader).not.toContain('giEnvOwned')
})

// MaterialExtension.ownedDefines and extraDefines: the core removes them with the extension
test('removing the composer\'s extension removes its define from a material', () => {
    const c = GIComposer.Get(mockViewer())
    const material = new tp.PhysicalMaterial()
    material.registerMaterialExtensions([c.materialExtension])
    material.defines.GI_COMPOSER = 1
    material.unregisterMaterialExtensions([c.materialExtension])
    expect(material.defines.GI_COMPOSER).toBeUndefined()
})

test('removing SSGI removes its defines, so the composer applies the occlusion itself again', async() => {
    const {SSGIPluginPass} = await import('../../plugins/webgi-plugins/src/plugins/postprocessing/SSGIPlugin')
    const pass = new SSGIPluginPass('ssgi', () => undefined)
    const material = new tp.PhysicalMaterial()
    material.registerMaterialExtensions([pass.materialExtension])
    Object.assign(material.defines, {SSRTAO_ENABLED: 1, SSGI_ENABLED: 1, OTHER: 1})
    material.unregisterMaterialExtensions([pass.materialExtension])
    expect(material.defines.SSRTAO_ENABLED).toBeUndefined()
    expect(material.defines.SSGI_ENABLED).toBeUndefined()
    expect(material.defines.OTHER).toBe(1)
})

test('setDirty re-sorts by priority and rebuilds the uniforms from the providers registered now', () => {
    const c = GIComposer.Get(mockViewer())
    const uniforms = c.materialExtension.extraUniforms
    const a = envProvider('a', 1, {uniforms: {aScale: {value: 1}, shared: {value: 'a'}}})
    const b = envProvider('b', 2, {uniforms: {bScale: {value: 2}}})
    c.register(a)
    c.register(b)
    expect(c.providers).toEqual([b, a])
    expect(Object.keys(uniforms).sort()).toEqual(['aScale', 'bScale', 'shared'])
    a.priority = 3
    a.uniforms.late = {value: 0}
    c.setDirty()
    expect(c.providers).toEqual([a, b])
    expect(uniforms.late).toBe(a.uniforms.late)
    c.unregister(a)
    expect(Object.keys(uniforms)).toEqual(['bScale'])
    c.unregister(b)
})
