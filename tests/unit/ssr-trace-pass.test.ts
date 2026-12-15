/**
 * SSReflectionPlugin trace pass mode: the reflection denoiser and its defaults, which materials trace inline, the size
 * multiplier check, denoiser settings that ask for a new frame without recompiling, and the reflection-only settings
 * shown only in the UI of the reflection denoiser.
 */
import {beforeAll, expect, test, vi} from 'vitest'

let tp: any, SSReflectionPlugin: any, SSReflectionPluginPass: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index')
    const m = await import('../../plugins/webgi-plugins/src/plugins/postprocessing/SSReflectionPlugin')
    SSReflectionPlugin = m.SSReflectionPlugin
    SSReflectionPluginPass = m.SSReflectionPluginPass
}, 60_000)

test('the trace pass mode has a reflection denoiser and an upsample pass', () => {
    const pass = new SSReflectionPluginPass('ssrefl', () => undefined, false)
    const d = pass.denoiser
    expect(d.reflection).toBe(true)
    expect(d.prefilterPass).toBeDefined()
    expect(d.temporalPass.material.defines.REFLECTION_MODE).toBe(1)
    expect(d.atrousPass.material.defines.REFLECTION_MODE).toBe(1)
    expect([d.maxHistory, d.parallaxHistory, d.historyOnStop]).toEqual([16, 2, 4])
    expect(pass.upsamplePass).toBeDefined()

    // inline: the denoiser exists for its saved settings, nothing else
    const inline = new SSReflectionPluginPass('ssrefl', () => undefined, true)
    expect(inline.denoiser).toBeDefined()
    expect(inline.upsamplePass).toBeUndefined()
})

test('the reflection-only denoiser settings show in the UI of the reflection denoiser only', async() => {
    const {SpatioTemporalDenoiser} = await import('../../plugins/webgi-plugins/src/passes/SpatioTemporalDenoiser')
    const labels = ['History clamp (reflections)', 'Parallax history (reflections)', 'Prefilter radius (reflections)', 'Prefilter max radius (reflections)']
    const hiddenOf = (denoiser: any) => {
        const configs = tp.UiConfigMethods.GetChildren(denoiser.uiConfig)
        return labels.map(l => {
            const c = configs.find((x: any) => tp.UiConfigMethods.GetLabel(x) === l)
            expect(c, l).toBeDefined()
            return tp.UiConfigMethods.GetBaseProps(c).hidden
        })
    }
    const reflection = new SSReflectionPluginPass('ssrefl', () => undefined, false).denoiser
    expect(hiddenOf(reflection)).toEqual([false, false, false, false])
    // the SSGI denoiser: these settings do nothing there (REFLECTION_MODE code, no prefilter pass)
    expect(hiddenOf(new SpatioTemporalDenoiser())).toEqual([true, true, true, true])
    // History kept on stop works in both modes
    const onStop = tp.UiConfigMethods.GetChildren(new SpatioTemporalDenoiser().uiConfig).find((x: any) => tp.UiConfigMethods.GetLabel(x) === 'History kept on stop')
    expect(tp.UiConfigMethods.GetBaseProps(onStop).hidden).toBe(false)
})

test('in the trace pass mode, mirrors and materials that do not write the G-buffer trace inline', () => {
    const pass = new SSReflectionPluginPass('ssrefl', () => undefined, false)
    const renderer = {userData: {}}
    const inlineOf = (params: any, p = pass) => {
        const material = new tp.PhysicalMaterial(params)
        p.materialExtension.onObjectRender(new tp.Mesh(), material, renderer)
        return material.defines.SSR_INLINE
    }
    expect(inlineOf({roughness: 0.5})).toBe(0)
    expect(inlineOf({roughness: 0.05})).toBe(1) // below mirrorRoughness (0.1)
    expect(inlineOf({roughness: 0.5, transmission: 1})).toBe(1)
    expect(inlineOf({roughness: 0.5, transparent: true, opacity: 0.5})).toBe(1)
    // transparent but drawn as opaque: in the G-buffer, unless it is left out explicitly
    expect(inlineOf({roughness: 0.5, transparent: true, opacity: 1})).toBe(0)
    const leftOut = new tp.PhysicalMaterial({roughness: 0.5, transparent: true, opacity: 1})
    leftOut.userData.renderToGBuffer = false
    pass.materialExtension.onObjectRender(new tp.Mesh(), leftOut, renderer)
    expect(leftOut.defines.SSR_INLINE).toBe(1)
    pass.mirrorRoughness = 0
    expect(inlineOf({roughness: 0.05})).toBe(0)
    expect(inlineOf({roughness: 0.5}, new SSReflectionPluginPass('ssrefl', () => undefined, true))).toBe(1)
})

test('the trace pass mode needs sizeMultiplier 1', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(new SSReflectionPlugin(false, tp.HalfFloatType, 0.5).sizeMultiplier).toBe(1)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(new SSReflectionPlugin(true, tp.HalfFloatType, 0.5).sizeMultiplier).toBe(0.5)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
})

test('reflection denoiser settings ask for a new frame without recompiling the pass material', () => {
    const pass = new SSReflectionPluginPass('ssrefl', () => undefined, false)
    const dirty = vi.fn()
    pass.onDirty.push(dirty)
    const version = pass.material.version
    const d = pass.denoiser
    d.historyClamp = 1
    d.parallaxHistory = 4
    d.prefilterRadius = 1
    d.prefilterMaxRadius = 0.05
    d.historyOnStop = 8
    expect(dirty).toHaveBeenCalledTimes(5)
    expect(pass.material.version).toBe(version)
})

test('the G-buffer gets the roughness of the material of each draw, 1 where the trace pass does not trace', () => {
    const plugin = new SSReflectionPlugin(false)
    const renderer = {materials: {refreshTransformUniform: vi.fn()}}
    const flagX = (params: any, material = new tp.PhysicalMaterial(params)) => {
        const flags = new tp.Vector4(255, 255, 255, 255)
        plugin.updateGBufferFlags(flags, {material, renderer})
        return flags.x / 255
    }
    expect(flagX({roughness: 0.4})).toBeCloseTo(0.4)
    expect(flagX({roughness: 0.05})).toBeCloseTo(0.05) // no pass yet: no mirror threshold
    plugin._pass = {mirrorRoughness: 0.1} // the pass's default
    expect(flagX({roughness: 0.05})).toBe(1) // a mirror, traced inline
    expect(flagX(undefined, new tp.ShaderMaterial2())).toBe(1)

    const uniforms = plugin.gbufferRoughnessExtension.extraUniforms
    const map = new tp.Texture()
    flagX({roughness: 0.4, roughnessMap: map})
    expect(uniforms.ssrRoughnessMap.value).toBe(map)
    expect(uniforms.ssrRoughnessMapAmount.value).toBe(1)
    expect(renderer.materials.refreshTransformUniform).toHaveBeenCalledWith(map, uniforms.ssrRoughnessMapTransform)
    // a map on another uv set is not read, nor the map of a mirror
    const map1 = new tp.Texture()
    map1.channel = 1
    flagX({roughness: 0.4, roughnessMap: map1})
    expect(uniforms.ssrRoughnessMapAmount.value).toBe(0)
    flagX({roughness: 0.05, roughnessMap: map})
    expect(uniforms.ssrRoughnessMap.value).toBe(null)
})

test('removing SSR removes the defines it set on a material, SSR_INLINE included', () => {
    const pass = new SSReflectionPluginPass('ssrefl', () => undefined, false)
    const material = new tp.PhysicalMaterial({roughness: 0.5})
    material.registerMaterialExtensions([pass.materialExtension])
    pass.materialExtension.onObjectRender(new tp.Mesh(), material, {userData: {}})
    expect(material.defines.SSR_INLINE).toBe(0)
    expect(material.defines.SSREFL_ENABLED).toBe(1)
    material.unregisterMaterialExtensions([pass.materialExtension])
    expect(material.defines.SSR_INLINE).toBeUndefined()
    expect(material.defines.SSREFL_ENABLED).toBeUndefined()
})

test('the ray noise follows renderManager.stableNoise: fixed while moving with it, changing on every frame without it', () => {
    const pass = new SSReflectionPluginPass('ssrefl', () => undefined, false)
    const noop = {updateShaderProperties: () => undefined}
    const rm = (stableNoise: boolean, frameCount: number, totalFrameCount: number) => ({
        ...noop, stableNoise, frameCount, totalFrameCount,
        renderer: {extensions: {has: () => true}, capabilities: {isWebGL2: true}},
    })
    const seed = (r: any) => {
        pass.beforeRender(noop, {...noop, uuid: 'cam'}, r)
        return pass.uniforms.ssrFrameIndex.value
    }
    // moving frames (frameCount 0 after every change) with stableNoise: the same noise
    expect(seed(rm(true, 0, 100))).toBe(seed(rm(true, 0, 101)))
    expect(seed(rm(true, 5, 106))).toBe(5)
    // without stableNoise: the total frame count (bounded)
    expect(seed(rm(false, 0, 100))).not.toBe(seed(rm(false, 0, 101)))
    expect(seed(rm(false, 0, 4096 + 7))).toBe(7)
})

test('prefiltered roughness: a define for the pass and the materials, the blur chain of the last frame in its uniforms', () => {
    const pass = new SSReflectionPluginPass('ssrefl', () => undefined, true)
    expect(pass.material.defines.SSR_PREFILTERED).toBe('0')
    pass.prefilteredRoughness = true
    expect(pass.material.defines.SSR_PREFILTERED).toBe('1')
    expect(pass.materialExtension.extraDefines.SSR_PREFILTERED()).toBe('1')
    // the materials share the uniforms of the pass
    for (const k of ['tLastFrameBlur', 'ssrBlurStepVariance', 'ssrBlurMaxLod', 'ssrBlurScale'])
        expect(pass.materialExtension.extraUniforms[k]).toBe(pass.material.uniforms[k])
    pass.prefilteredBlurScale = 0.75
    expect(pass.material.uniforms.ssrBlurScale.value).toBe(0.75)

    // the chain of the last frame is written before the render, also for the inline trace
    const chain = {texture: {mipmaps: new Array(11)}}
    const blur = {render: vi.fn(() => chain), stepVariance: 1.3, dispose: vi.fn()}
    ;(pass as any).blurPass = blur
    const lastFrame = {}
    pass.lastFrameTarget = () => lastFrame
    pass.render({renderManager: {}}, undefined, undefined, 0, false)
    expect(blur.render).toHaveBeenCalledWith(expect.anything(), lastFrame)
    expect(pass.material.uniforms.tLastFrameBlur.value).toBe(chain.texture)
    expect(pass.material.uniforms.ssrBlurStepVariance.value).toBe(1.3)
    expect(pass.material.uniforms.ssrBlurMaxLod.value).toBe(10)
    // no chain (no last frame yet): the shader reads the last frame unblurred
    pass.lastFrameTarget = () => undefined
    pass.render({renderManager: {}}, undefined, undefined, 0, false)
    expect(pass.material.uniforms.ssrBlurMaxLod.value).toBe(-1)
})

test('denoiser: spatial false skips the reflection prefilter and the a-trous filter, and keeps the temporal filter', () => {
    const d = new SSReflectionPluginPass('ssrefl', () => undefined, false).denoiser
    const rm = {
        renderer: {extensions: {has: () => true}, capabilities: {isWebGL2: true}},
        createTarget: () => new tp.WebGLRenderTarget(4, 4, {count: 2}),
        blit: vi.fn(), frameCount: 1, totalFrameCount: 1,
    }
    const camera = new tp.PerspectiveCamera2()
    const passes = [d.prefilterPass, d.temporalPass, d.atrousPass]
    const spies = passes.map(p => vi.spyOn(p, 'render').mockImplementation(() => undefined))
    d.reflectionData = new tp.Texture()
    const raw = new tp.WebGLRenderTarget(4, 4, {count: 2}), output = new tp.WebGLRenderTarget(4, 4)
    d.render({renderManager: rm}, raw, output, new tp.Texture(), camera, false)
    expect(spies.map(s => s.mock.calls.length)).toEqual([1, 1, d.spatialIterations])
    // the prefiltered roughness of the trace pass: the temporal filter only
    d.render({renderManager: rm}, raw, output, new tp.Texture(), camera, false, false)
    expect(spies.map(s => s.mock.calls.length)).toEqual([1, 2, d.spatialIterations])
})
