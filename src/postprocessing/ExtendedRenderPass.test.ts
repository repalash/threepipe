/**
 * ExtendedRenderPass.transmissionHook: what three's transmission render samples, and the hook that wraps it, with and
 * without RGBM. No WebGL: a renderer with the parts the pass and three's RenderPass use, which records each render.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: any

// a cold import of the package entry can take longer than the default 10 s hook timeout
const timeout = 60_000

beforeAll(async() => {
    // through the package entry: importing the pass module alone runs into an import cycle
    tp = await import('../index')
}, timeout)

/** A renderer that records, for each render, the modes and the target three's transmission samples. */
function renderer() {
    const renders: {modes: any, target: any, transmissionTarget: any, blur: any}[] = []
    let modes: any = {}
    let target: any = null
    const r: any = {
        userData: {},
        autoClear: true,
        autoClearDepth: true,
        info: {autoReset: true, render: {calls: 1}},
        renders,
        renderWithModes(m: any, fn: () => void) {
            const last = modes
            modes = {...modes, ...m}
            fn()
            modes = last
        },
        render() {
            renders.push({modes, target, transmissionTarget: r.userData.transmissionRenderTarget, blur: r.userData.blurTransmissionTarget})
        },
        setRenderTarget(t: any) { target = t },
        getRenderTarget: () => target,
        getClearColor: (c: any) => c,
        getClearAlpha: () => 0,
        setClearColor: () => undefined,
        setClearAlpha: () => undefined,
        clear: () => undefined,
        properties: {get: () => ({})},
    }
    return r
}

function pass(rgbm: boolean) {
    const blits: any[] = []
    const target = () => new tp.WebGLRenderTarget(4, 4)
    const renderManager: any = {
        rgbm, msaa: false, zPrepass: false, depthBuffer: true, gbufferTarget: undefined, maxHDRIntensity: 16,
        composerTarget: target(),
        renderer: {extensions: {has: () => true}},
        getTempTarget: target,
        releaseTempTarget: () => undefined,
        blit: (destination: any, options: any) => blits.push({destination, options}),
    }
    const p = new tp.ExtendedRenderPass(renderManager)
    p.scene = new tp.Scene()
    p.camera = new tp.PerspectiveCamera()
    return {p, blits}
}

const transmissionRenders = (r: any) => r.renders.filter((x: any) => x.modes.transmissionRender && !x.modes.opaqueRender)

describe.each([false, true])('ExtendedRenderPass.transmissionHook (rgbm: %s)', (rgbm) => {

    test('without a hook three samples a copy with its mipmaps', () => {
        const {p, blits} = pass(rgbm)
        const r = renderer()
        const write = new tp.WebGLRenderTarget(4, 4), read = new tp.WebGLRenderTarget(4, 4)
        p.render(r, write, read)
        const t = transmissionRenders(r)
        expect(t.length).toBe(1)
        expect(t[0].transmissionTarget).toBe(write) // rgbm: the blended scene; else the copy of read
        expect(t[0].blur).toBe(true)
        if (!rgbm) expect(blits.some(b => b.destination === write && b.options.source === read.texture)).toBe(true)
        expect(r.userData.transmissionRenderTarget).toBeUndefined()
    })

    test('beforeTransmission gets the scene so far and its target is sampled, without mipmaps', () => {
        const {p, blits} = pass(rgbm)
        const r = renderer()
        const write = new tp.WebGLRenderTarget(4, 4), read = new tp.WebGLRenderTarget(4, 4)
        const filtered = new tp.WebGLRenderTarget(4, 4)
        const sources: any[] = []
        p.transmissionHook = {beforeTransmission: (_: any, source: any) => (sources.push(source), filtered)}
        p.render(r, write, read)
        expect(sources).toEqual([rgbm ? write : read])
        const t = transmissionRenders(r)
        expect(t.length).toBe(1)
        expect(t[0].transmissionTarget).toBe(filtered)
        expect(t[0].blur).toBe(false)
        if (!rgbm) expect(blits.some(b => b.destination === write)).toBe(false) // no copy for the mipmaps
    })

    test('beforeTransmission returning undefined keeps the default', () => {
        const {p} = pass(rgbm)
        const r = renderer()
        const write = new tp.WebGLRenderTarget(4, 4), read = new tp.WebGLRenderTarget(4, 4)
        p.transmissionHook = {beforeTransmission: () => undefined}
        p.render(r, write, read)
        const t = transmissionRenders(r)
        expect(t[0].transmissionTarget).toBe(write)
        expect(t[0].blur).toBe(true)
    })

    test('renderTransmission wraps the draw, and sceneSoFar returns the scene with the drawn objects', () => {
        const {p} = pass(rgbm)
        const r = renderer()
        const write = new tp.WebGLRenderTarget(4, 4), read = new tp.WebGLRenderTarget(4, 4)
        const calls: string[] = []
        let scene: any
        p.transmissionHook = {
            beforeTransmission: () => undefined,
            renderTransmission: (_: any, draw: () => void, sceneSoFar: (rect: any) => any) => {
                calls.push('before')
                draw()
                const rect = new tp.Box2(new tp.Vector2(0.25, 0.25), new tp.Vector2(0.5, 0.5))
                scene = sceneSoFar(rect)
                calls.push('after')
            },
        }
        p.render(r, write, read)
        expect(calls).toEqual(['before', 'after'])
        expect(transmissionRenders(r).length).toBe(1)
        // without rgbm the objects are drawn into read; with rgbm into the transparent target, blended into write
        expect(scene).toBe(rgbm ? write : read)
        expect(write.scissorTest).toBe(false)
    })
})
