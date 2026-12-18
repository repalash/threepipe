/**
 * One SpatioTemporalDenoiser, in threepipe: TransmissionPlugin's denoise pass and webgi-plugins' SSGI and SSR passes
 * use the same class (they had two copies). The surface it follows is the normalDepth texture given to render(): each
 * pass that reads depth and normals declares tNormalDepth itself, without the G-buffer's material extension. No WebGL.
 */
import {beforeAll, expect, test} from 'vitest'

let tp: any, SSGIPluginPass: any, SSReflectionPluginPass: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index')
    SSGIPluginPass = (await import('../../plugins/webgi-plugins/src/plugins/postprocessing/SSGIPlugin')).SSGIPluginPass
    SSReflectionPluginPass = (await import('../../plugins/webgi-plugins/src/plugins/postprocessing/SSReflectionPlugin')).SSReflectionPluginPass
}, 60_000)

test('TransmissionPlugin, SSGI and SSR use threepipe\'s SpatioTemporalDenoiser', async() => {
    const {TransmissionDenoisePass} = await import('../../src/plugins/rendering/transmission/TransmissionDenoisePass')
    const renderManager = {createTarget: () => undefined, disposeTarget: () => undefined}
    expect(new TransmissionDenoisePass(renderManager as any).denoiser).toBeInstanceOf(tp.SpatioTemporalDenoiser)
    expect(new SSGIPluginPass('ssgi', () => undefined).denoiser).toBeInstanceOf(tp.SpatioTemporalDenoiser)
    expect(new SSReflectionPluginPass('ssrefl', () => undefined, false).denoiser).toBeInstanceOf(tp.SpatioTemporalDenoiser)
})

test('the passes that read depth and normals declare tNormalDepth and unpack it themselves', () => {
    for (const reflection of [false, true]) {
        const d = new tp.SpatioTemporalDenoiser(tp.HalfFloatType, 1, reflection)
        const passes = [d.temporalPass, d.atrousPass, ...reflection ? [d.prefilterPass] : []]
        for (const pass of passes) {
            expect(pass.material.uniforms.tNormalDepth, `reflection: ${reflection}`).toBeDefined()
            expect(pass.material.fragmentShader).toContain('void getDepthNormal(')
        }
        expect(d.setGBufferUnpackExtension).toBeUndefined()
        // the per-channel history test is in the shader for the non-reflection mode (GI, transmission)
        expect(d.temporalPass.material.fragmentShader).toContain('channelDisagreement')
        d.dispose()
    }
})
