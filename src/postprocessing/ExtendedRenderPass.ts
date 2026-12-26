import {IPipelinePass} from './Pass'
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js'
import {
    AddEquation,
    Box2,
    Color,
    CustomBlending,
    HalfFloatType,
    LinearFilter,
    Material,
    NoBlending,
    NoColorSpace,
    NormalBlending,
    OneFactor,
    RenderTarget,
    RGBAFormat,
    SrcAlphaFactor,
    UnsignedByteType,
    WebGLRenderTarget,
    ZeroFactor,
} from 'three'
import {generateUiConfig, UiObjectConfig, uiToggle} from 'uiconfig.js'
import {serialize} from 'ts-browser-helpers'
import {GenericBlendTexturePass} from './GenericBlendTexturePass'
import {IRenderTarget} from '../rendering'
import {ICamera, IRenderManager, IScene, IWebGLRenderer} from '../core'
import {ViewerRenderManager} from '../viewer'
import {isPixelFormat} from '../three'

/**
 * A hook into the transmission render of {@link ExtendedRenderPass} (the objects with `transmission > 0`, drawn last),
 * set as {@link ExtendedRenderPass.transmissionHook}. Used by plugins that replace what three's transmission samples (a
 * filtered copy of the scene instead of its mipmaps) or draw the transmissive objects in their own order.
 */
export interface TransmissionRenderHook {
    /**
     * Called before the transmission render, every frame. `source` holds the scene drawn so far (opaque and
     * transparent objects).
     * Returns the target three's transmission shader samples (`transmissionSamplerMap`), or undefined to sample a copy
     * of `source` with its mipmaps, as without the hook.
     */
    beforeTransmission(renderer: IWebGLRenderer, source: WebGLRenderTarget): WebGLRenderTarget | undefined

    /**
     * Optional. Called instead of `draw`, which draws the transmissive objects (three's transmission render); the hook
     * calls it. `sceneSoFar(rect)`, called during `draw` (before a transmissive object is drawn, from a material's
     * `onBeforeRender` or `MaterialExtension.onObjectRender`), returns a target with the scene and the transmissive
     * objects drawn so far, up to date inside `rect` (uv, 0 to 1; empty: nothing new was drawn). It changes the
     * renderer's render target and scissor: the caller restores them before the object is drawn.
     */
    renderTransmission?(renderer: IWebGLRenderer, draw: () => void, sceneSoFar: (rect: Box2) => WebGLRenderTarget): void
}

/**
 * Runs `draw`, which draws objects into `target`, a layer that is composited as premultiplied colour.
 *
 * Blending multiplies the colour of an object by its alpha. three.js turns it off for `NoBlending`, and for
 * `NormalBlending` with `transparent: false` (a transmissive material, like a ground with some transmission that fades
 * out at its edges). These are written as they are, so with an alpha below 1 they would be added to the layer below with
 * their full colour. They are written multiplied by their alpha here, and still replace what is in `target`.
 *
 * Nothing changes on the materials, and not for what is drawn to other targets meanwhile (like a planar reflection).
 */
function premultiplyUnblended(renderer: IWebGLRenderer, target: IRenderTarget, draw: () => void) {
    const state = renderer.state
    const setMaterial = state.setMaterial
    // the types miss the blend colour and alpha
    const setBlending = state.setBlending as (...args: any[]) => void
    state.setMaterial = (...args) => {
        setMaterial.apply(state, args)
        const material = args[0]
        const unblended = material.blending === NoBlending || material.blending === NormalBlending && !material.transparent
        if (!unblended || material.premultipliedAlpha || renderer.getRenderTarget() !== target as any) return
        setBlending(CustomBlending, AddEquation, SrcAlphaFactor, ZeroFactor, AddEquation, OneFactor, ZeroFactor, material.blendColor, material.blendAlpha, false)
    }
    try {
        draw()
    } finally {
        state.setMaterial = setMaterial
    }
}

export class ExtendedRenderPass extends RenderPass implements IPipelinePass<'render'> {
    readonly isExtendedRenderPass = true

    @uiToggle('Enabled') @serialize() enabled = true
    readonly passId = 'render'

    private _blendPass: GenericBlendTexturePass
    readonly renderManager: ViewerRenderManager
    private _doTransmissionFix = true
    blurTransmissionTarget = true

    /**
     * A hook into the transmission render, see {@link TransmissionRenderHook}. Not serialized.
     */
    transmissionHook?: TransmissionRenderHook

    preserveTransparentTarget = false
    private _transparentTarget?: IRenderTarget
    private readonly _transparentClearColor = new Color(0, 0, 0)

    /**
     * A render target to render transparent, transmissive objects to.
     * Note that it is only used when {@link renderManager.rgbm} is true
     */
    get transparentTarget(): IRenderTarget {
        if (!this._transparentTarget) {
            const msaa = this.renderManager.msaa
            this._transparentTarget = this.renderManager.getTempTarget({
                sizeMultiplier: 1,
                samples: msaa ? typeof msaa !== 'number' ? ViewerRenderManager.DEFAULT_MSAA_SAMPLES : msaa : 0,
                stencilBuffer: this.renderManager.composerTarget.stencilBuffer,
                colorSpace: NoColorSpace,
                type: this.renderManager.renderer.extensions.has('EXT_color_buffer_half_float') ? HalfFloatType : UnsignedByteType,
                format: RGBAFormat,
                minFilter: LinearFilter,
                magFilter: LinearFilter,
                depthBuffer: false,
            })
        }
        return this._transparentTarget
    }

    private _releaseTransparentTarget() {
        if (this._transparentTarget)
            this.renderManager.releaseTempTarget(this._transparentTarget)
        this._transparentTarget = undefined
    }

    /**
     * Preserve the {@link opaqueTarget} after rendering.
     */
    /* readonly */ preserveOpaqueTarget = false
    private _opaqueTarget?: WebGLRenderTarget

    /**
     * Whether to render the scene background in this pass.
     * Not serialized
     */
    renderBackground = true

    /**
     * A render target to render opaque objects to.
     * Note that it is only used when {@link renderManager.msaa} is true
     */
    get opaqueTarget(): WebGLRenderTarget {
        if (!this._opaqueTarget) {
            const composerTarget = this.renderManager.composerTarget as WebGLRenderTarget
            const msaa = this.renderManager.msaa
            this._opaqueTarget = this.renderManager.getTempTarget({
                sizeMultiplier: 1,
                samples: msaa ? typeof msaa !== 'number' ? ViewerRenderManager.DEFAULT_MSAA_SAMPLES : msaa : 0,
                stencilBuffer: this.renderManager.composerTarget.stencilBuffer,
                colorSpace: composerTarget.texture.colorSpace,
                type: this.renderManager.rgbm ? UnsignedByteType : HalfFloatType,
                format: isPixelFormat(composerTarget.texture.format) ? composerTarget.texture.format : RGBAFormat,
                minFilter: composerTarget.texture.minFilter,
                magFilter: composerTarget.texture.magFilter,
                depthBuffer: composerTarget.depthBuffer,
                generateMipmaps: composerTarget.texture.generateMipmaps,
            })
            // console.log(this._opaqueTarget.samples)
        }
        return this._opaqueTarget
    }
    private _releaseOpaqueTarget() {
        if (this._opaqueTarget)
            this.renderManager.releaseTempTarget(this._opaqueTarget)
        this._opaqueTarget = undefined
    }

    constructor(renderManager: ViewerRenderManager, overrideMaterial?: Material, clearColor = new Color(0, 0, 0), clearAlpha = 0) {
        super(undefined, undefined, overrideMaterial, clearColor, clearAlpha)
        this.renderManager = renderManager
        // transparentTarget is cleared to 0 and objects are blended into it with their alpha, so its rgb is already
        // premultiplied (rgb * alpha): it is composited over the opaque layer with `over`, without multiplying by alpha again.
        this._blendPass = new GenericBlendTexturePass({}, 'c = vec4(a.rgb * (1. - b.a) + b.rgb, 1.);', '', undefined, renderManager.maxHDRIntensity)
        this.setDirty = this.setDirty.bind(this)
    }

    // names are incorrect. We read from `writeBuffer` and write to `readBuffer`. same in super class
    render(renderer: IWebGLRenderer, writeBuffer?: WebGLRenderTarget|null, readBuffer?: WebGLRenderTarget, deltaTime?: number, maskActive?: boolean) {
        if (!this.enabled) return
        let needsSwap = false

        renderer.userData.mainRenderPass = true
        if (!this._doTransmissionFix && !this.renderManager.rgbm) {
            super.render(renderer, writeBuffer || null, readBuffer, deltaTime, maskActive)
            this.needsSwap = needsSwap
            renderer.userData.mainRenderPass = undefined
            return
        }

        const ud = renderer.userData
        if (!ud) console.error('threejs is not patched. Use three-modded (npm install three@npm:three-modded) for this functionality.')

        const useGBufferDepth = (this.renderManager.zPrepass || !this.renderManager.depthBuffer) && this.renderManager.gbufferTarget
        let depthRenderBuffer: WebGLRenderbuffer | undefined = undefined

        if (useGBufferDepth) {

            const gbuffer = this.renderManager.gbufferTarget
            if (gbuffer) {
                const renderBufferProps = renderer.properties.get(gbuffer) as {__webglDepthRenderbuffer?: WebGLRenderbuffer, __webglDepthbuffer?: WebGLRenderbuffer}
                depthRenderBuffer = renderBufferProps.__webglDepthRenderbuffer || renderBufferProps.__webglDepthbuffer
            }
            if (!depthRenderBuffer) {
                console.warn('No depth/gbuffer present for zPrepass.')
            }

        }

        const lastReadBuffer = readBuffer

        // if msaa we need to create a new multi sampled target to render to

        // todo
        readBuffer = this.renderManager.msaa ? this.opaqueTarget : readBuffer
        // readBuffer = this.opaqueTarget
        // if(readBuffer?.samples !== gbuffer?.samples)
        //     console.error('ExtendedRenderPass - readBuffer and gbuffer samples are not same', readBuffer?.samples, gbuffer?.samples)

        let renderFn = ()=> {
            super.render(renderer, null, readBuffer, deltaTime, maskActive, depthRenderBuffer) // read is write in super.render (RenderPass)
        }

        if (!this.renderManager.rgbm) {

            // Opaque + Transparent
            {

                const curClear = this.clear
                const curClearDepth = renderer.autoClearDepth
                renderer.autoClearDepth = !useGBufferDepth
                this.clear = true

                renderer.renderWithModes({
                    shadowMapRender: true,
                    backgroundRender: this.renderBackground,
                    opaqueRender: true,
                    transparentRender: true,
                    transmissionRender: false,
                }, renderFn)

                this.clear = curClear
                renderer.autoClearDepth = curClearDepth

            }

            // Transmissive
            {
                const hookTarget = readBuffer ? this.transmissionHook?.beforeTransmission(renderer, readBuffer) : undefined
                const source = !readBuffer ? undefined : readBuffer.texture
                // todo: first check if any transmissive object is there to use this buffer
                if (!hookTarget) this.renderManager.blit(writeBuffer, {clear: true, source})
                // viewer.renderer.blit(writeBuffer.texture as any, readBuffer as any, {})
                // super.render(renderer, undefined as any, writeBuffer, deltaTime, maskActive); // copy read to write buffer

                const curClear = this.clear
                this.clear = false

                // don't need this clear is already false
                // const curClearDepth = renderer.autoClearDepth
                // renderer.autoClearDepth = false

                ud.transmissionRenderTarget = hookTarget ?? writeBuffer
                ud.blurTransmissionTarget = !hookTarget && this.blurTransmissionTarget && ud.transmissionRenderTarget.samples === 0 // todo: not working with msaa target. its fine now because writeBuffer is never multi sampled

                // the transmissive objects are drawn into readBuffer: resolve the changed rectangle when multisampled
                this._renderTransmission(renderer, renderFn, readBuffer ? rect => {
                    resolveMultisampleRect(renderer, readBuffer!, rect)
                    return readBuffer!
                } : undefined)

                ud.blurTransmissionTarget = undefined
                ud.transmissionRenderTarget = undefined

                // renderer.autoClearDepth = curClearDepth

                this.clear = curClear
            }

            needsSwap = false

        } else if (this.renderManager.rgbm) {

            needsSwap = false

            const renderToScreen = this.renderToScreen
            if (renderToScreen && !writeBuffer) {
                console.error('ExtendedRenderPass: renderToScreen is true but writeBuffer is not set, which is required for rgbm')
            }
            this.renderToScreen = false // for super RenderPass.render

            if (renderer.info && !renderer.info.autoReset)
                throw 'renderer.info.autoReset must be true' // it is required to check if any object is rendered in the scene, also frame count is maintained separately in the render manager, use that.


            // Opaque
            {
                const curClearDepth = renderer.autoClearDepth
                renderer.autoClearDepth = !useGBufferDepth

                renderer.renderWithModes({
                    shadowMapRender: true,
                    backgroundRender: this.renderBackground,
                    opaqueRender: true,
                    transparentRender: false,
                    transmissionRender: false,
                }, renderFn) // render to readBuffer

                renderer.autoClearDepth = curClearDepth

            }

            if (!useGBufferDepth && readBuffer) {
                const renderBufferProps2 = renderer.properties.get(readBuffer) as {__webglDepthRenderbuffer?: WebGLRenderbuffer, __webglDepthbuffer?: WebGLRenderbuffer}
                depthRenderBuffer = renderBufferProps2.__webglDepthRenderbuffer || renderBufferProps2.__webglDepthbuffer
            }

            // readBuffer has data

            renderFn = ()=> premultiplyUnblended(renderer, this.transparentTarget, () => {
                super.render(renderer, null, this.transparentTarget as any, deltaTime, maskActive, depthRenderBuffer)
            })

            // Transparent
            {
                const curClear = this.clear
                const curClearDepth = renderer.autoClearDepth
                const curClearColor = this.clearColor
                const curClearAlpha = this.clearAlpha
                renderer.autoClearDepth = false
                this.clear = true
                // the layer is composited as premultiplied colour, so pixels without objects must be (0, 0, 0, 0)
                // whatever the clear colour of the pass or the renderer
                this.clearColor = this._transparentClearColor
                this.clearAlpha = 0

                renderer.renderWithModes({
                    shadowMapRender: false,
                    backgroundRender: false,
                    opaqueRender: false,
                    transparentRender: true,
                    transmissionRender: false,
                }, renderFn) // render to transparentTarget

                this.clear = curClear
                this.clearColor = curClearColor
                this.clearAlpha = curClearAlpha
                renderer.autoClearDepth = curClearDepth
            }

            if (!renderer.info || renderer.info.render.calls > 0) {

                // writeBuffer = transparentTarget + readBuffer
                this._blendPass.uniforms.tDiffuse2.value = this.transparentTarget.texture
                this._blendPass.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive)
                needsSwap = true // writeBuffer has the data now.

            }

            // if needsSwap, writeBuffer has data, else readBuffer

            // Transmission
            {
                const curClear = this.clear
                this.clear = false // it is cleared in transparent pass above even if no object is rendered

                // const curClearDepth = renderer.autoClearDepth
                // renderer.autoClearDepth = false

                // if needsSwap, writeBuffer has current data, else readBuffer
                const source = needsSwap ? writeBuffer : readBuffer
                const hookTarget = source ? this.transmissionHook?.beforeTransmission(renderer, source) : undefined
                ud.transmissionRenderTarget = hookTarget ?? source
                ud.blurTransmissionTarget = !hookTarget && this.blurTransmissionTarget && ud.transmissionRenderTarget.samples === 0 // todo: not working with msaa

                // the transmissive objects are drawn into transparentTarget: the scene so far is the opaque scene
                // (readBuffer) blended with it into writeBuffer, as after this render below (writeBuffer already has
                // the whole blended scene when it is the source, or after the first call)
                let blended = source === writeBuffer
                this._renderTransmission(renderer, renderFn, writeBuffer && readBuffer ? rect => {
                    if (!blended || !rect.isEmpty()) {
                        // the objects drawn so far are still in the renderbuffer when multisampled
                        resolveMultisampleRect(renderer, this.transparentTarget, rect)
                        if (blended) setScissorUv(writeBuffer, rect)
                        this._blendPass.uniforms.tDiffuse2.value = this.transparentTarget.texture
                        // a full screen quad is an opaque object: drawn with every mode, not only transmission
                        renderer.renderWithModes({
                            sceneRender: true,
                            opaqueRender: true,
                            transparentRender: true,
                            transmissionRender: false,
                        }, () => this._blendPass.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive))
                        writeBuffer.scissorTest = false
                        blended = true
                    }
                    return writeBuffer
                } : undefined) // render to transparentTarget

                ud.blurTransmissionTarget = undefined
                ud.transmissionRenderTarget = undefined

                // renderer.autoClearDepth = curClearDepth

                this.clear = curClear
            }

            // console.log(renderer.info.render.calls)
            if (!renderer.info || renderer.info.render.calls > 0) {

                // console.log('missive blit', renderer.info.render.frame)

                // writeBuffer = transparentTarget + readBuffer. opaque will overwrite opaque pixels again
                this._blendPass.uniforms.tDiffuse2.value = this.transparentTarget.texture
                this._blendPass.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive)
                needsSwap = true // writeBuffer has the data now.

            }

            // if needsSwap, writeBuffer has data, else readBuffer

            if (renderToScreen) {
                this.renderToScreen = true
                const tex = needsSwap ? writeBuffer?.texture : readBuffer?.texture
                const source = Array.isArray(tex) ? tex[0] : tex
                source && this.renderManager.blit(undefined, {
                    source, respectColorSpace: true,
                })
                // needsSwap = false
            }

        }

        // todo no need to do this if renderToScreen is true
        // resolve msaa
        if (!needsSwap && lastReadBuffer !== readBuffer && readBuffer) {
            // copy from readBuffer to lastReadBuffer
            const source = Array.isArray(readBuffer.texture) ? readBuffer.texture[0] : readBuffer.texture
            source && this.renderManager.blit(lastReadBuffer, {
                source: source, clear: true,
            })
            readBuffer = lastReadBuffer
        }

        if (!this.preserveTransparentTarget)
            this._releaseTransparentTarget()
        if (!this.preserveOpaqueTarget)
            this._releaseOpaqueTarget()

        this.needsSwap = needsSwap
        renderer.userData.mainRenderPass = undefined
    }


    // Draws the transmissive objects (`renderFn` with only the transmission render), through
    // transmissionHook.renderTransmission when there is one (TransmissionRenderHook).
    private _renderTransmission(renderer: IWebGLRenderer, renderFn: () => void, sceneSoFar: ((rect: Box2) => WebGLRenderTarget) | undefined) {
        const draw = () => renderer.renderWithModes({
            shadowMapRender: false,
            backgroundRender: false,
            opaqueRender: false,
            transparentRender: false,
            transmissionRender: true,
        }, renderFn)
        const hook = this.transmissionHook
        if (hook?.renderTransmission && sceneSoFar) hook.renderTransmission(renderer, draw, sceneSoFar)
        else draw()
    }

    public onDirty: (()=>void)[] = []
    dispose() {
        this._releaseTransparentTarget()
        this.onDirty = []
        this.scene = undefined
        this.camera = undefined
        super.dispose?.()
    }

    setDirty() {
        this.onDirty.forEach(v=>v())
    }

    beforeRender(scene: IScene, camera: ICamera, _: IRenderManager): void {
        this.scene = scene
        this.camera = camera
    }

    uiConfig: UiObjectConfig = {
        label: 'Render Pass',
        type: 'folder',
        children: generateUiConfig(this),
    }


    // legacy

    /**
     * @deprecated renamed to {@link isExtendedRenderPass}
     */
    get isRenderPass2() {
        console.error('isRenderPass2 is deprecated, use isExtendedRenderPass instead')
        return true
    }

}

/**
 * @deprecated renamed to {@link ExtendedRenderPass}
 */
export class RenderPass2 extends ExtendedRenderPass {
    constructor(...args: ConstructorParameters<typeof ExtendedRenderPass>) {
        console.error('RenderPass2 is deprecated, use ExtendedRenderPass instead')
        super(...args)
    }
}

// Copies `rect` (uv, rounded out to pixels) of the multisampled renderbuffer of `target` to its texture, in the middle
// of a render into it. three's resolve (WebGLTextures.updateMultisampleRenderTarget, at the end of a render) also
// invalidates the renderbuffer after the copy, which would lose what was drawn so far; this one keeps it. Nothing to do
// without MSAA, or with WEBGL_multisampled_render_to_texture (three then has no separate renderbuffer).
function resolveMultisampleRect(renderer: IWebGLRenderer, target: RenderTarget, rect: Box2) {
    if (!target.samples || rect.isEmpty()) return
    const props = renderer.properties.get(target) as {__webglMultisampledFramebuffer?: WebGLFramebuffer, __webglFramebuffer?: WebGLFramebuffer}
    if (!props.__webglMultisampledFramebuffer || !props.__webglFramebuffer) return
    const gl = renderer.getContext() as WebGL2RenderingContext
    const x0 = Math.max(0, Math.floor(rect.min.x * target.width)), y0 = Math.max(0, Math.floor(rect.min.y * target.height))
    const x1 = Math.min(target.width, Math.ceil(rect.max.x * target.width)), y1 = Math.min(target.height, Math.ceil(rect.max.y * target.height))
    if (x1 <= x0 || y1 <= y0) return
    renderer.state.setScissorTest(false) // the blit is clipped by the scissor; the next setRenderTarget sets it again
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, props.__webglMultisampledFramebuffer)
    renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, props.__webglFramebuffer)
    gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.COLOR_BUFFER_BIT, gl.NEAREST)
}

// The scissor of `target` to `rect` (uv, rounded out to pixels).
function setScissorUv(target: RenderTarget, rect: Box2) {
    const x0 = Math.max(0, Math.floor(rect.min.x * target.width)), y0 = Math.max(0, Math.floor(rect.min.y * target.height))
    const x1 = Math.min(target.width, Math.ceil(rect.max.x * target.width)), y1 = Math.min(target.height, Math.ceil(rect.max.y * target.height))
    target.scissor.set(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0))
    target.scissorTest = true
}
