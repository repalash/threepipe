import {beforeAll, expect, test, vi} from 'vitest'

let GIComposer: any, tp: any
beforeAll(async() => {
    // import the package first to avoid an import cycle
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
    expect(ext.computeCacheKey(material).replace(/^gic\d+/, 'gic')).toBe('gic[["b","se",""],["a","oe",""],["v","v",""]]')
    c.register(envProvider('ao', 0))
    expect(ext.computeCacheKey(material)).not.toContain('"aoe"')
    expect(ext.computeCacheKey(material)).toContain('["ao","e",""]')
    c.unregister(c.providers.find((p: any) => p.id === 'ao'))

    const s = shader()
    ext.shaderExtender(s, material)
    const f = s.fragmentShader
    expect(f).toContain('uniform float aScale;')
    expect(f).not.toContain('offScale')
    // priority
    expect(f.indexOf('{ // b')).toBeLessThan(f.indexOf('{ // a'))
    expect(f).toContain('giEnvOwned = 1.0;')
    expect(f).toMatch(/if \(giEnvOwned < 0\.5\) \{\s*\{ \/\/ v/)
    expect(f.indexOf('float giEnvOwned')).toBeLessThan(f.indexOf('void main()'))
    expect(f.indexOf('#include <lights_fragment_maps>')).toBeLessThan(f.indexOf('{ // b'))
    expect(f.indexOf('{ // v')).toBeLessThan(f.indexOf('#include <lights_fragment_end>'))
    expect(f.indexOf('#include <aomap_fragment>')).toBeLessThan(f.indexOf('reflectedLight.indirectDiffuse *= giOcclusion;'))
    expect(f.indexOf('reflectedLight.indirectDiffuse *= giOcclusion;')).toBeLessThan(f.indexOf('vec3 totalDiffuse'))
    expect(f).toContain('#if !defined(SSRTAO_ENABLED) || SSRTAO_ENABLED < 1')
    expect(f).toContain('#if defined( RE_IndirectDiffuse )\n{')
    expect(f).not.toContain('USE_ENVMAP')
    expect(f).toContain('clearcoatSpecularIndirect *= giSpecVisibility;')

    for (const p of [a, b, off]) c.unregister(p)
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
    expect(ext.computeCacheKey(opaque).replace(/^gic\d+/, 'gic')).toBe('gic[["opaque","e",""]]')
    expect(ext.computeCacheKey(glass).replace(/^gic\d+/, 'gic')).toBe('gic[]')
    const s = shader()
    ext.shaderExtender(s, glass)
    expect(s.fragmentShader).not.toContain('opaqueScale')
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

test('a new uniform object for a name changes the cache key, so the materials bind it', () => {
    const c = GIComposer.Get(mockViewer())
    const material = new tp.PhysicalMaterial()
    const ext = c.materialExtension
    const a = envProvider('a', 1, {uniforms: {aScale: {value: 1}}})
    c.register(a)
    const key = ext.computeCacheKey(material)
    expect(ext.extraUniforms.aScale).toBe(a.uniforms.aScale)
    c.setDirty()
    expect(ext.computeCacheKey(material)).toBe(key)
    a.uniforms.aScale = {value: 2}
    c.setDirty()
    expect(ext.computeCacheKey(material)).not.toBe(key)
    // the same provider again as a new instance
    const key2 = ext.computeCacheKey(material)
    c.unregister(a)
    c.register(envProvider('a', 1, {uniforms: {aScale: {value: 1}}}))
    expect(ext.computeCacheKey(material)).not.toBe(key2)
})

test('new shader code of a provider changes the cache key', () => {
    const c = GIComposer.Get(mockViewer())
    const material = new tp.PhysicalMaterial()
    const ext = c.materialExtension
    const a = envProvider('a', 1)
    c.register(a)
    const key = ext.computeCacheKey(material)
    c.setDirty()
    expect(ext.computeCacheKey(material)).toBe(key)
    a.fragmentSample = 'giEnvSample = vec4(vec3(1.0), 1.0);'
    c.setDirty()
    expect(ext.computeCacheKey(material)).not.toBe(key)
})

test('a uniform added to a provider changes the cache key', () => {
    const c = GIComposer.Get(mockViewer())
    const material = new tp.PhysicalMaterial()
    const ext = c.materialExtension
    const a: any = envProvider('a', 1, {uniforms: {}})
    c.register(a)
    const key = ext.computeCacheKey(material)
    a.uniforms.aScale = {value: 1}
    c.setDirty()
    expect(ext.computeCacheKey(material)).not.toBe(key)
})
