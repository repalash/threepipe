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
    const transmission = new TransmissionDenoisePass(renderManager as any).denoiser
    expect(transmission).toBeInstanceOf(tp.SpatioTemporalDenoiser)
    // the per-channel anti-lag for the glass, sampled at every pixel; not for the sparse SSGI signal
    expect(transmission.channelAntiLag).toBe(true)
    const ssgi = new SSGIPluginPass('ssgi', () => undefined).denoiser
    expect(ssgi).toBeInstanceOf(tp.SpatioTemporalDenoiser)
    expect(ssgi.channelAntiLag).toBe(false)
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
        // the per-channel history test is in the shader, off by default (SSGI, SSR)
        expect(d.temporalPass.material.fragmentShader).toContain('channelDisagreement')
        expect(d.channelAntiLag).toBe(false)
        d.dispose()
    }
})

test('TransmissionDenoisePass frees the history of a camera that stopped rendering (as SSGIPluginPass)', async() => {
    const {TransmissionDenoisePass} = await import('../../src/plugins/rendering/transmission/TransmissionDenoisePass')
    const renderManager = {createTarget: () => undefined, disposeTarget: () => undefined}
    const pass: any = new TransmissionDenoisePass(renderManager as any)
    const disposed: string[] = [], reset: string[] = []
    pass.denoiser.disposeView = (c: any) => disposed.push(typeof c === 'string' ? c : c.uuid)
    pass.denoiser.reset = (c: any) => reset.push(c.uuid)
    const main = {uuid: 'main'}, virtual = {uuid: 'virtual'}
    // a frame: the virtual camera renders before the main camera
    const frame = (withVirtual: boolean) => {
        if (withVirtual) pass._updateViews(virtual, main)
        pass._updateViews(main, main)
    }
    frame(true)
    frame(true)
    expect(disposed).toEqual([])
    frame(false) // the virtual camera did not render in the last cycle: its history targets are freed
    expect(disposed).toEqual(['virtual'])
    expect(pass._cameraCycles.has('virtual')).toBe(false)
    frame(true) // back: a new history, nothing to reset
    expect(reset).toEqual([])
    expect(pass._cameraCycles.has('virtual')).toBe(true)
    expect(disposed).toEqual(['virtual']) // the main camera is never freed
})
