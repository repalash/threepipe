/**
 * ExtendedRenderPass: what three's transmission render samples and the hook that wraps it (transmissionHook), with and
 * without RGBM, and the blending of the objects in the transparent layer. No WebGL: a renderer with the parts the pass and three's RenderPass use, which records each render.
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
            r.events.push({render: target})
        },
        setRenderTarget(t: any) { target = t },
        getRenderTarget: () => target,
        getClearColor: (c: any) => c,
        getClearAlpha: () => 0,
        setClearColor: () => undefined,
        setClearAlpha: () => undefined,
        clear: () => undefined,
        properties: {get: (t: any) => t?.__props ?? {}},
        state: {setScissorTest: () => undefined, bindFramebuffer: () => undefined, setMaterial: () => undefined, setBlending: () => undefined},
        getContext: () => ({READ_FRAMEBUFFER: 1, DRAW_FRAMEBUFFER: 2, COLOR_BUFFER_BIT: 4, NEAREST: 5, blitFramebuffer: (...a: number[]) => r.events.push({resolve: a})}),
        events: [] as any[],
    }
    return r
}

/** A target as three sets it up with MSAA: a multisampled framebuffer resolved into the framebuffer of the texture. */
function msaaTarget() {
    const t = new tp.WebGLRenderTarget(4, 4, {samples: 4})
    t.__props = {__webglMultisampledFramebuffer: {}, __webglFramebuffer: {}}
    return t
}

function pass(rgbm: boolean, msaa = false) {
    const blits: any[] = []
    const target = (o?: any) => o?.samples ? msaaTarget() : new tp.WebGLRenderTarget(4, 4)
    const renderManager: any = {
        rgbm, msaa, zPrepass: false, depthBuffer: true, gbufferTarget: undefined, maxHDRIntensity: 16,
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

    test('with MSAA, sceneSoFar resolves the drawn rectangle of the target the objects are drawn into', () => {
        const {p} = pass(rgbm, true)
        const r = renderer()
        const write = new tp.WebGLRenderTarget(4, 4), read = rgbm ? new tp.WebGLRenderTarget(4, 4) : msaaTarget()
        let drawn: any
        p.transmissionHook = {
            beforeTransmission: () => undefined,
            renderTransmission: (_: any, draw: () => void, sceneSoFar: (rect: any) => any) => {
                draw()
                drawn = rgbm ? p.transparentTarget : read
                r.events.length = 0
                sceneSoFar(new tp.Box2(new tp.Vector2(0.25, 0.25), new tp.Vector2(0.5, 0.5)))
            },
        }
        p.preserveTransparentTarget = true
        p.render(r, write, read)
        expect(drawn.samples).toBe(4)
        // pixels 1..2 of the 4x4 target, copied before anything reads it (with rgbm, the blend into write)
        expect(r.events[0]).toEqual({resolve: [1, 1, 2, 2, 1, 1, 2, 2, 4, 5]})
        if (rgbm) expect(r.events.slice(1).some((e: any) => e.render === write)).toBe(true)
    })
})

describe('ExtendedRenderPass, objects without blending in the transparent layer', () => {

    /** Renders with a renderer that sets up `material` for each render, and returns the blending it ends up with. */
    function blendings(material: any, rgbm: boolean, nested?: any) {
        const {p} = pass(rgbm)
        const r = renderer()
        const write = new tp.WebGLRenderTarget(4, 4), read = new tp.WebGLRenderTarget(4, 4)
        const out: {modes: any, blending: any[]}[] = []
        let current: any[] = []
        r.state.setBlending = (...args: any[]) => { current = args }
        // as three.js: NoBlending for an object that is not transparent
        r.state.setMaterial = (m: any) => r.state.setBlending(m.blending === tp.NormalBlending && !m.transparent ? tp.NoBlending : m.blending)
        const setMaterial = r.state.setMaterial
        const render = r.render
        r.render = () => {
            const layer = r.getRenderTarget()
            if (nested) r.setRenderTarget(nested) // an object that renders to its own target before it is drawn
            r.state.setMaterial(material, false)
            if (nested) r.setRenderTarget(layer)
            render()
            out.push({modes: r.renders[r.renders.length - 1].modes, blending: current})
        }
        p.render(r, write, read)
        expect(r.state.setMaterial).toBe(setMaterial) // put back
        return {
            opaque: out.filter(o => o.modes.opaqueRender && o.modes.shadowMapRender).map(o => o.blending),
            transmission: out.filter(o => o.modes.transmissionRender && !o.modes.opaqueRender).map(o => o.blending),
            transparent: out.filter(o => o.modes.transparentRender && !o.modes.opaqueRender).map(o => o.blending),
        }
    }
    const premultiplied = () => [tp.CustomBlending, tp.AddEquation, tp.SrcAlphaFactor, tp.ZeroFactor, tp.AddEquation, tp.OneFactor, tp.ZeroFactor]

    test('are written multiplied by their alpha: transmissive and not transparent, or NoBlending', () => {
        const ground = new tp.PhysicalMaterial({transmission: 0.05, transparent: false})
        const none = new tp.PhysicalMaterial({transparent: true, blending: tp.NoBlending})
        for (const m of [ground, none]) {
            const b = blendings(m, true)
            expect(b.transmission.map(a => a.slice(0, 7))).toEqual([premultiplied()])
            expect(b.transparent.map(a => a.slice(0, 7))).toEqual([premultiplied()])
            expect(b.opaque).toEqual([[tp.NoBlending]]) // the opaque objects as they were
        }
        expect(ground.blending).toBe(tp.NormalBlending) // the material is not changed
    })

    test('others keep their blending: blended, premultiplied by the material, without rgbm, or drawn to another target', () => {
        expect(blendings(new tp.PhysicalMaterial({transmission: 0.05, transparent: true}), true).transmission).toEqual([[tp.NormalBlending]])
        expect(blendings(new tp.PhysicalMaterial({transmission: 0.05, premultipliedAlpha: true}), true).transmission).toEqual([[tp.NoBlending]])
        expect(blendings(new tp.PhysicalMaterial({transmission: 0.05}), false).transmission).toEqual([[tp.NoBlending]])
        expect(blendings(new tp.PhysicalMaterial({transmission: 0.05}), true, new tp.WebGLRenderTarget(4, 4)).transmission).toEqual([[tp.NoBlending]])
    })
})
