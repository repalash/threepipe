import {
    ExtendedShaderPass,
    GBufferPlugin,
    getOrCall,
    getTexelDecoding,
    glsl,
    GLSL3,
    HalfFloatType,
    ICamera,
    IMaterial,
    IPassID,
    IPipelinePass,
    IRenderManager,
    IScene,
    IWebGLRenderer,
    LinearSRGBColorSpace,
    matDefine,
    matDefineBool,
    MaterialExtension,
    Matrix4,
    onChange2,
    PhysicalMaterial,
    PipelinePassPlugin,
    ProgressivePlugin,
    serialize,
    shaderReplaceString,
    shaderUtils,
    SSAAPlugin,
    SSAOPlugin,
    Texture,
    TextureDataType,
    ThreeViewer,
    uiConfig,
    uiConfigMaterialExtension,
    uiFolderContainer,
    uiImage,
    uiSlider,
    uiToggle,
    uniform,
    UnsignedByteType,
    ValOrFunc,
    Vector2,
    Vector3,
    WebGLRenderTarget,
} from 'threepipe'
import samplePointHelpers from './shaders/samplePointHelpers.glsl'
import ssgiTrace from './shaders/ssgiTrace.glsl'
import ssgiPatch from './shaders/giPatch.glsl'
import {SpatioTemporalDenoiser} from '../../passes/SpatioTemporalDenoiser'
import {VelocityBufferPlugin} from '../buffer/VelocityBufferPlugin'
import {renderableHdrType} from '../../utils/renderableHdrType'

export type SSGIPluginTarget = WebGLRenderTarget

const passId = 'ssrtgi'
type SSGIPassId = typeof passId

/**
 * SSGI Plugin
 *
 * Adds screen space global illumination (one bounce per frame, so light bounces accumulate over frames) and
 * ambient occlusion to physical materials. Each frame traces a few rays per pixel, then a spatiotemporal
 * denoiser reprojects the history (with the {@link VelocityBufferPlugin} when present) and filters the result,
 * so the GI stays stable while the camera and objects move.
 * @category Plugins
 */
@uiFolderContainer('SSGI Plugin')
export class SSGIPlugin
    extends PipelinePassPlugin<SSGIPluginPass, SSGIPassId> {

    readonly passId = passId
    public static readonly PluginType = 'SSGIPlugin'
    public static readonly OldPluginType = 'SSGI'

    dependencies = [GBufferPlugin, SSAAPlugin]

    /**
     * Denoised GI (rgb) and occlusion (a), read by the materials.
     */
    target?: SSGIPluginTarget
    /**
     * Raw trace output of the current frame: the noisy signal and its temporal gradient (always half float).
     */
    rawTarget?: SSGIPluginTarget
    @uiImage('SSGI Buffer', {readOnly: true}) texture?: Texture

    @uiConfig(undefined, {unwrapContents: true}) declare protected _pass?: SSGIPluginPass

    // @onChange2(SSGIPlugin.prototype._createTarget)
    // @uiDropdown('Buffer Type', threeConstMappings.TextureDataType.uiConfig)
    readonly bufferType: TextureDataType // cannot be changed after creation (for now)

    // @onChange2(SSGIPlugin.prototype._createTarget)
    // @uiSlider('Buffer Size Multiplier', [0.25, 2.0], 0.25)
    readonly sizeMultiplier: number // cannot be changed after creation (for now)


    constructor(
        bufferType: TextureDataType = HalfFloatType,
        sizeMultiplier = 1,
        enabled = true,
    ) {
        super()
        this.enabled = enabled
        this.bufferType = bufferType
        this.sizeMultiplier = sizeMultiplier
    }

    protected _createTarget(recreate = true) {
        if (!this._viewer) return
        if (recreate) this._disposeTarget()
        const options = {
            depthBuffer: false,
            // half float when the device can render to it, else 8 bits
            type: this.bufferType === HalfFloatType ? renderableHdrType(this._viewer.renderManager.renderer) : this.bufferType,
            sizeMultiplier: this.sizeMultiplier,
            colorSpace: LinearSRGBColorSpace,
            generateMipmaps: false,
        }
        if (!this.target)
            this.target = this._viewer.renderManager.createTarget<SSGIPluginTarget>(options)
        // 2 textures: the traced signal and its temporal gradient (see ssgiTrace.glsl). Half float whatever the GI buffer
        // type: the gradient is signed, and an 8-bit target would drop every decrease of the light. A device that cannot
        // render half float gets 8 bits, and the gradient is not used.
        if (!this.rawTarget)
            this.rawTarget = this._viewer.renderManager.createTarget<SSGIPluginTarget>({...options, type: renderableHdrType(this._viewer.renderManager.renderer), textureCount: 2})
        this.texture = this.target.texture
        this.texture.name = 'ssgiBuffer'
        this.rawTarget.textures[0].name = 'ssgiRawBuffer'
        this.rawTarget.textures[1].name = 'ssgiRawGradient'
    }

    protected _disposeTarget() {
        if (!this._viewer) return
        if (this.target) {
            this._viewer.renderManager.disposeTarget(this.target)
            this.target = undefined
        }
        if (this.rawTarget) {
            this._viewer.renderManager.disposeTarget(this.rawTarget)
            this.rawTarget = undefined
        }
        this.texture = undefined
    }

    private _gbufferUnpackExtension = undefined as MaterialExtension|undefined
    private _gbufferUnpackExtensionChanged = ()=>{
        if (!this._pass || !this._viewer) throw new Error('SSGIPlugin: pass/viewer not created yet')
        const newExtension = this._viewer.renderManager.gbufferUnpackExtension
        if (this._gbufferUnpackExtension === newExtension) return
        if (this._gbufferUnpackExtension) this._pass.setGBufferUnpackExtension(undefined)
        this._gbufferUnpackExtension = newExtension
        if (this._gbufferUnpackExtension) this._pass.setGBufferUnpackExtension(this._gbufferUnpackExtension)
        else this._viewer.console.warn('SSGIPlugin: GBuffer unpack extension removed')
    }

    protected _createPass() {
        if (!this._viewer) throw new Error('SSGIPlugin: viewer not set')
        if (!this._viewer.renderManager.gbufferTarget || !this._viewer.renderManager.gbufferUnpackExtension)
            throw new Error('SSGIPlugin: GBuffer target not created. GBufferPlugin is required.')
        this._createTarget(true)
        const pass = new SSGIPluginPass(this.passId, ()=>this.target, true, this.sizeMultiplier)
        pass.rawTarget = ()=>this.rawTarget
        pass.normalDepthTexture = ()=>this._viewer?.renderManager.gbufferTarget?.texture
        return pass
    }

    // The warm-up after a history reset needs changing frames: a still frame would start the progressive accumulation.
    // Only after a frame in which the pass rendered (the frame count is already advanced here): frames that do not render
    // (rendering disabled after an error, a hidden camera) would never end the warm-up.
    private _postFrame = () => {
        const pass = this._pass, rm = this._viewer?.renderManager
        if (!this.isDisabled() && pass?.warmupPending && rm && pass.renderedFrame === rm.totalFrameCount - 1) this._viewer?.setDirty()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.addEventListener('postFrame', this._postFrame)
        // todo why?
        if (viewer.getPlugin('Ground') || viewer.getPlugin('BaseGroundPlugin')) console.warn('GroundPlugin must be added after SSGIPlugin')

        // todo updateGBufferFlags like in SSAOPlugin

        this._gbufferUnpackExtensionChanged()
        viewer.renderManager.addEventListener('gbufferUnpackExtensionChanged', this._gbufferUnpackExtensionChanged)
        viewer.addEventListener('preFrame', this._releaseSsao)
        viewer.forPlugin(VelocityBufferPlugin, (vbp) => {
            this._pass?.material.registerMaterialExtensions([vbp.unpackExtension])
            this._pass?.denoiser.setVelocityUnpackExtension(vbp.unpackExtension)
        }, (vbp)=>{
            this._pass?.material?.unregisterMaterialExtensions([vbp.unpackExtension])
            this._pass?.denoiser.setVelocityUnpackExtension(undefined, vbp.unpackExtension)
        }, this)
    }

    onRemove(viewer: ThreeViewer): void {
        viewer.removeEventListener('postFrame', this._postFrame)
        this._disposeTarget()
        this._pass?.disposeHistory(viewer.renderManager)
        this._pass?.denoiser.dispose(viewer.renderManager)
        viewer.renderManager.removeEventListener('gbufferUnpackExtensionChanged', this._gbufferUnpackExtensionChanged)
        viewer.removeEventListener('preFrame', this._releaseSsao)
        viewer.getPlugin<SSAOPlugin>('SSAOPlugin')?.enable(SSGIPlugin.PluginType)
        // a new pass gets the extension again when the plugin is added again
        this._gbufferUnpackExtension = undefined
        return super.onRemove(viewer)
    }

    fromJSON(data: any, meta?: any): this|null|Promise<this|null> {
        // legacy
        if (data.passes?.ssrtgi) {
            data = {...data}
            data.pass = data.passes.ssrtgi
            delete data.passes
            if (data.pass.enabled !== undefined) data.enabled = data.pass.enabled
        }
        // Saved before the spatiotemporal denoiser (they carry the removed bilateralPass): map the old defaults
        // to the new ones. The new estimator is physically scaled, so the old intensity 2 becomes 1, and the
        // old default falloff 0.7 becomes 0 (no falloff).
        if (data.pass?.bilateralPass !== undefined) {
            data = {...data, pass: {...data.pass}}
            delete data.pass.bilateralPass
            if (typeof data.pass.intensity === 'number') data.pass.intensity /= 2
            if (data.pass.falloff === 0.7) data.pass.falloff = 0
            // The old ray length was objectRadius x the scene radius, with autoRadius on or off (on, it was bent by the
            // camera distance within 0.1x to 5x of that); now that length is autoRadius on with half the value.
            if (typeof data.pass.objectRadius === 'number') data.pass.objectRadius /= 2
            data.pass.autoRadius = true
        }
        return super.fromJSON(data, meta)
    }

    // _beforeRender disables SSAO while SSGI renders. It does not run once the pass is off, so the
    // key is given back here: SSAO is usable again when SSGI is disabled (enable() is a no-op otherwise).
    private _releaseSsao = () => {
        if (this.isDisabled()) this._viewer?.getPlugin<SSAOPlugin>('SSAOPlugin')?.enable(SSGIPlugin.PluginType)
    }

    protected _beforeRender(_?: IScene, _1?: ICamera, _2?: IRenderManager): boolean {
        if (!this._viewer) return false
        const e = super._beforeRender(_, _1, _2)
        // SSGI computes its own occlusion, so SSAO on top would darken twice. SSAO comes back when SSGI is off.
        const ssao = this._viewer.getPlugin<SSAOPlugin>('SSAOPlugin')
        if (ssao) {
            if (e) ssao.disable(SSGIPlugin.PluginType)
            else ssao.enable(SSGIPlugin.PluginType)
        }
        if (!e) return e

        const progressive = this._viewer.getPlugin(ProgressivePlugin)
        this._pass?.updateShaderProperties([progressive])

        return e
    }

    /**
     * @deprecated use {@link target} instead
     */
    get rtgiTarget() {
        console.warn('SSGIPlugin: rtgiTarget is deprecated, use target instead')
        return this.target
    }

}

/**
 * Whether the G-buffer holds the surface of this material (the rules of GBufferRenderPass.preprocessMaterial). The
 * SSGI buffer at a pixel belongs to the surface in the G-buffer; applied to a surface in front of it, such as glass
 * (transmission) or alpha-blended materials, it would show the occlusion of what is behind that surface.
 */
function writesGBuffer(material: IMaterial) {
    const ud = material.userData
    if (ud.pluginsDisabled) return false
    const render = ud.renderToDepth ?? ud.renderToGBuffer
    if (material.transparent) return !!render || material.opacity > 0.99 && !material.map && !material.alphaMap
    if (Math.abs((material as PhysicalMaterial).transmission || 0) > 0) return !!render
    return render !== false
}

@uiFolderContainer('SSGI Pass')
export class SSGIPluginPass extends ExtendedShaderPass implements IPipelinePass {
    before = ['render']
    after = ['gbuffer', 'depth', 'velocityBuffer'] // the velocity buffer of this frame is needed for reprojection
    required = ['render', 'progressive'] // gbuffer required check done in plugin.

    /**
     * Temporal accumulation and spatial filter of the raw trace.
     */
    @uiConfig(undefined, {label: 'Denoiser'})
    @serialize() readonly denoiser: SpatioTemporalDenoiser

    @uiToggle('GI Enabled')
    @serialize()
    @matDefineBool('SSGI_ENABLED', undefined, undefined, SSGIPluginPass.prototype.setDirty, false)
    giEnabled = true // todo make getter/setter for legacy ssgiEnabled

    /**
     * Multiplier of the bounced light. 1 is physically based; above 1 can make the bounces grow from frame to frame.
     */
    @uiSlider('Intensity', [0, 4])
    @serialize() @uniform() intensity = 1

    /**
     * Exponent applied to the visibility (1 - occlusion) that darkens the environment light.
     */
    @uiSlider('Power', [0, 3])
    @serialize() @uniform() power = 1.1

    /**
     * Ray length relative to the scene diameter when on (1 crosses the whole scene), in world units when off.
     */
    @uiToggle('Auto radius') @serialize() @uniform() autoRadius = true

    /**
     * Ray length: a fraction of the scene diameter with autoRadius, world units without. A small model inside a large
     * scene (a car in front of a mountain) needs a small value with autoRadius, or autoRadius off.
     */
    @uiSlider('Ray length', [0.001, 10.0], 0.001)
    @serialize() @uniform() objectRadius = 1

    /**
     * Upper bound of the ray length, in screen heights at the depth of each pixel. A ray longer than the screen
     * finds nothing past it, and in a large scene its few samples would all land past the nearby geometry; so a
     * small model in front of a large backdrop keeps its contact occlusion without tuning the ray length.
     */
    @uiSlider('Max screen radius', [0.05, 2], 0.01)
    @serialize() @uniform() maxScreenRadius = 1

    /**
     * Thickness assumed behind each visible surface, relative to the ray step and the depth.
     */
    @uiSlider('Tolerance', [0.1, 5])
    @serialize() @uniform() tolerance = 1

    /**
     * Extra offset of the ray origin along the normal, against self-occlusion.
     */
    @uiSlider('Bias', [-0.3, 0.3])
    @serialize() @uniform() bias = 0.001

    /**
     * Distance falloff exponent of hits along the ray, for both the occlusion and the bounced light. 0 means no
     * falloff (physically based); higher values keep the occlusion close to contact.
     */
    @uiSlider('Falloff', [0, 4])
    @serialize() @uniform() falloff = 0

    /**
     * Luminance cap of the light read at a hit, against fireflies from highlights.
     */
    @uiSlider('Radiance clamp', [0.5, 64], 0.5)
    @serialize() @uniform() radianceClamp = 8

    @uiSlider('Ray Count', [1, 8], 1, {tags: ['performance']})
    @serialize() @uniform() rayCount = 4

    @uiSlider('Step count', [1, 32], 1, {tags: ['performance']})
    @serialize()
    @matDefine('RTAO_STEP_COUNT', undefined, undefined, SSGIPluginPass.prototype.setDirty)
    stepCount = 8

    /**
     * Spatial filter of the denoiser. Off shows the temporally accumulated result only.
     */
    @uiToggle('Smooth Enabled')
    @onChange2(SSGIPluginPass.prototype._settingChanged)
    @serialize() smoothEnabled = true

    /**
     * Render GI while the camera moves. Off skips it until the camera stops.
     */
    @uiToggle('Render with Camera')
    renderWithCamera = true

    @uiSlider('Split', [0, 1], 0.01, {tags: ['debug']})
    @serialize() @uniform({propKey: 'ssrtaoSplitX', onChange: SSGIPluginPass.prototype.setDirty})
    split = 0

    public readonly passId: IPassID

    rawTarget?: ValOrFunc<WebGLRenderTarget|undefined>
    normalDepthTexture?: ValOrFunc<Texture|undefined>

    private _camera?: ICamera
    private _mainCamera?: ICamera
    private _lastFrame = -2
    // State of each camera that renders, by camera uuid: virtual cameras render before the main camera in each frame.
    private _views = new Map<string, SSGIView>()
    // Counts the renders of the main camera. A camera that skipped one (a virtual camera that was off, a former main
    // camera) has an old history: it starts over, and its targets are freed.
    private _cycle = 0

    /**
     * The renderManager.totalFrameCount of the last frame in which the pass rendered (-2 before the first).
     */
    get renderedFrame() {
        return this._lastFrame
    }

    // A setting that needs a new frame but no shader change (setDirty would also recompile the materials).
    private _settingChanged() {
        this.onDirty?.forEach(v => v())
    }

    /**
     * Frames after a history reset (the first frame of a camera, a resize, skipped frames) that render without
     * the temporal history and as changing frames, before a still image starts to accumulate. Bounce light builds up
     * by one bounce per frame; a still image that starts to average before it has built up stays too dark (after 64
     * still frames without warm-up: 11.8% in a closed Cornell box, 17.7% in a sunlit room; 2.1% in both with 16
     * frames). 0 turns it off.
     */
    @uiSlider('Warm-up frames', [0, 32], 1)
    @onChange2(SSGIPluginPass.prototype._settingChanged)
    @serialize() warmupFrames = 16

    /**
     * True while warm-up frames are left and the pass can render them; the plugin then requests another changing frame
     * after each frame. Not with {@link renderWithCamera} off: the pass skips changing frames then, so the warm-up could
     * not advance.
     */
    get warmupPending() {
        if (!this.enabled || !this.renderWithCamera) return false
        for (const v of this._views.values()) if (v.warmupLeft > 0) return true
        return false
    }

    /**
     * Drops the GI history of all cameras and starts the warm-up, for example after a large lighting change in a still scene.
     */
    resetHistory() {
        this.denoiser.reset()
        this._settingChanged()
    }

    constructor(pid: IPassID,
                public target?: ValOrFunc<WebGLRenderTarget|undefined>,
                giEnabled = true,
                sizeMultiplier = 1) {
        super({
            glslVersion: GLSL3,
            defines: {
                ['RTAO_STEP_COUNT']: 8,
                ['PERSPECTIVE_CAMERA']: 1, // set in PerspectiveCamera2
                // ['CHECK_GBUFFER_FLAG']: 0, // todo like ssao plugin
            },
            uniforms: {
                tLastFrame: {value: null}, // set in progressive plugin
                tPrevLastFrame: {value: null},
                gradientValid: {value: false},
                screenSize: {value: new Vector2(0, 0)}, // set in ExtendedRenderMaterial
                currentFrameCount: {value: 0}, // set in RenderManager
                frameCount: {value: 0}, // set in RenderManager
                frameIndex: {value: 0},
                staticFrame: {value: false},
                cameraNearFar: {value: new Vector2(0.1, 1000)}, // set in PerspectiveCamera2
                cameraPositionWorld: {value: new Vector3()}, // set in PerspectiveCamera2
                projection: {value: new Matrix4()}, // set in PerspectiveCamera2

                intensity: {value: 1},
                objectRadius: {value: 1},
                autoRadius: {value: true},
                maxScreenRadius: {value: 1},
                rayCount: {value: 4},
                bias: {value: 0.001},
                falloff: {value: 0},
                power: {value: 1.1},
                tolerance: {value: 1},
                radianceClamp: {value: 8},
                sceneBoundingRadius: {value: 0}, // set in RootScene

                // reprojection of the light read at hits
                currentProjectionViewMatrix: {value: new Matrix4()},
                lastProjectionViewMatrix: {value: new Matrix4()},
                lastLastProjectionViewMatrix: {value: new Matrix4()},
                inverseViewMatrix: {value: new Matrix4()},

                // split mode
                ssrtaoSplitX: {value: 0.5},
            },

            vertexShader: shaderUtils.defaultVertex,

            fragmentShader: `
// for gbuffer
#include <packing>
#define THREE_PACKING_INCLUDED
#include <cameraHelpers>
#include <randomHelpers>
${samplePointHelpers}

${ssgiTrace}
            `,

        }, 'tDiffuse', 'tLastFrame')
        this.passId = pid
        this.needsSwap = false
        this.clear = false

        this.giEnabled = giEnabled
        // The history stores the frame count and squared luminance, so it is half float (8 bits on a device that cannot
        // render half float), whatever the GI buffer type.
        this.denoiser = new SpatioTemporalDenoiser(HalfFloatType, sizeMultiplier)
        this.denoiser.onChange = () => this._settingChanged()
    }

    render(renderer: IWebGLRenderer, _writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget, deltaTime: number, maskActive: boolean) {
        if (!this.enabled) return
        this.needsSwap = false
        const rm = renderer.renderManager
        if (!this.renderWithCamera && rm.frameCount < 2) {
            return
        }

        const target = getOrCall(this.target)
        const raw = getOrCall(this.rawTarget)
        const normalDepth = getOrCall(this.normalDepthTexture)
        if (!target || !raw || !normalDepth || !this._camera) {
            console.warn('SSGIPluginPass: target, G-buffer or camera not available.')
            return
        }

        // After skipped frames (render with camera off, plugin disabled) the history of every camera is from an older
        // view: start over.
        const gap = rm.totalFrameCount - this._lastFrame > 1
        if (gap) {
            this.denoiser.reset()
            this._views.forEach(v => v.prevLastFrameValid = false)
        }
        this._lastFrame = rm.totalFrameCount

        const camera = this._camera
        if (camera === this._mainCamera) {
            this._cycle++
            this._disposeStaleViews(rm)
        }
        let view = this._views.get(camera.uuid)
        if (!view) {
            const pv = this.uniforms.currentProjectionViewMatrix.value
            view = {cycle: this._cycle, warmupLeft: 0, noiseFrame: 0, prevLastFrameValid: false,
                lastProjectionView: pv.clone(), lastLastProjectionView: pv.clone()}
            this._views.set(camera.uuid, view)
        }
        // This camera did not render in the last cycle: its history is old.
        const viewGap = gap || view.cycle < this._cycle - 1
        if (viewGap) {
            this.denoiser.reset(camera)
            view.prevLastFrameValid = false
        }
        view.cycle = this._cycle
        this.uniforms.lastProjectionViewMatrix.value.copy(view.lastProjectionView)
        this.uniforms.lastLastProjectionViewMatrix.value.copy(view.lastLastProjectionView)

        const staticFrame = rm.frameCount > 0
        // The noise changes on every frame. With stableNoise it counts from the last history reset, so a still image
        // converges to the same result whatever ran before it.
        // (stableNoise is a setting of RenderManager, not of the IRenderManager interface)
        this.uniforms.frameIndex.value = ((rm as {stableNoise?: boolean}).stableNoise ? view.noiseFrame : rm.totalFrameCount) % 4096
        view.noiseFrame++
        this.uniforms.staticFrame.value = staticFrame

        // The temporal gradient compares tLastFrame with the final frame before it (a copy made in the last frame of this
        // camera). A change shows up in tLastFrame one frame after it happens, so frames 0 and 1 after a change use the
        // gradient; later still frames do not need it (the progressive blend changes the final frame between them).
        // After a gap, tLastFrame and the matrices are from another view: no copy, no gradient.
        const lastFrame = this.uniforms.tLastFrame.value as Texture|null
        const useGradient = this.denoiser.gradientAntiLag > 0 && !!lastFrame && raw.texture.type !== UnsignedByteType
        // A copy of the final frame: colour only, without the composer target's depth buffer and samples.
        if (useGradient && !view.prevLastFrame) {
            view.prevLastFrame = rm.createTarget<WebGLRenderTarget>({
                type: rm.composerTarget.texture.type,
                colorSpace: rm.composerTarget.texture.colorSpace,
                depthBuffer: false,
                samples: 0,
                generateMipmaps: false,
            })
            view.prevLastFrame.texture.name = 'ssgiPrevLastFrame'
        }
        const prevLast = view.prevLastFrame
        const sameSize = !!prevLast && lastFrame?.image?.width === prevLast.width && lastFrame?.image?.height === prevLast.height
        this.uniforms.tPrevLastFrame.value = prevLast?.texture ?? null
        this.uniforms.gradientValid.value = useGradient && !viewGap && sameSize && view.prevLastFrameValid && rm.frameCount <= 1

        // Trace into the raw target: the signal and its temporal gradient.
        super.render(renderer, raw, readBuffer, deltaTime, maskActive)

        // Denoise into the target that the materials read. During the warm-up the history is not used.
        const warmup = view.warmupLeft > 0
        if (warmup) view.warmupLeft--
        const hadHistory = this.denoiser.render(renderer, raw, target, normalDepth, camera, staticFrame, this.smoothEnabled,
            this.uniforms.gradientValid.value ? raw.textures[1] : undefined, !warmup)
        // A frame without history starts the warm-up; it counts as its first frame.
        // With render with camera off, the pass renders only still frames, so there is no warm-up.
        if (!hadHistory) {
            view.warmupLeft = this.renderWithCamera ? Math.max(0, Math.round(this.warmupFrames) - 1) : 0
            view.noiseFrame = 1 // this frame was the first one
        }

        // State for the next frame of this camera. Only a changing frame needs the copy: the next frame is then frame 0 or 1.
        if (useGradient && !viewGap && sameSize && !staticFrame && prevLast && lastFrame) {
            rm.blit(prevLast, {source: lastFrame, respectColorSpace: false})
            view.prevLastFrameValid = true
        } else view.prevLastFrameValid = false
        view.lastLastProjectionView.copy(view.lastProjectionView)
        view.lastProjectionView.copy(this.uniforms.currentProjectionViewMatrix.value)
    }

    // Frees the state of cameras that did not render in the last cycle (see _cycle).
    private _disposeStaleViews(renderManager: IRenderManager) {
        for (const [uuid, view] of this._views) {
            if (view.cycle >= this._cycle - 1) continue
            if (view.prevLastFrame) renderManager.disposeTarget(view.prevLastFrame)
            this._views.delete(uuid)
            this.denoiser.disposeView(uuid, renderManager)
        }
    }

    /**
     * Frees the per-camera state of the pass (the copies of the final frame for the temporal gradient).
     */
    disposeHistory(renderManager: IRenderManager) {
        this._views.forEach(v => v.prevLastFrame && renderManager.disposeTarget(v.prevLastFrame))
        this._views.clear()
    }

    beforeRender(scene: IScene, camera: ICamera, renderManager: IRenderManager) {
        if (!this.enabled) return
        this._camera = camera
        this._mainCamera = scene.mainCamera
        this.updateShaderProperties([scene, camera, renderManager])
        this.uniforms.currentProjectionViewMatrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        this.uniforms.inverseViewMatrix.value.copy(camera.matrixWorld)
    }

    readonly materialExtension: MaterialExtension = { // todo set priority wrt ssr etc
        extraUniforms: {
            tSSGIMap: ()=>({value: getOrCall(this.target)?.texture ?? null}),
            ssaoPower: this.material.uniforms.power,
            ssgiIntensity: this.material.uniforms.intensity,
            ssrtaoSplitX: this.material.uniforms.ssrtaoSplitX,
        },
        extraDefines: {
            ['SSGI_ENABLED']: ()=>this.material.defines.SSGI_ENABLED,
        },
        shaderExtender: (shader, _material, _renderer) => {
            if (!shader.defines?.SSRTAO_ENABLED) return
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader,
                'vec3 totalDiffuse =', '\n' + ssgiPatch + '\n', {prepend: true})

            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <aomap_fragment>', '')
        },
        onObjectRender: (_object, material, renderer: IWebGLRenderer) => {
            const x: any = this.enabled
            && (this.renderWithCamera || renderer.renderManager.frameCount > 1) &&
            renderer.userData.screenSpaceRendering !== false &&
            !material.userData?.pluginsDisabled &&
            !material.userData?.ssgiDisabled && // the material UI toggle; the two below are older flags
            !material.userData?.ssrtaoDisabled &&
            !material.userData?.ssaoDisabled &&
            writesGBuffer(material) ? this.split > 0 ? 2 : 1 : 0

            if (material.defines!.SSRTAO_ENABLED !== x) {
                material.defines!.SSRTAO_ENABLED = x
                material.needsUpdate = true
            }
        },
        parsFragmentSnippet: (_renderer)=>glsl`
            #if defined(SSRTAO_ENABLED) && SSRTAO_ENABLED > 0
            uniform float ssaoPower;
            uniform float ssgiIntensity;
            uniform sampler2D tSSGIMap;
            #if defined(SSRTAO_ENABLED) && SSRTAO_ENABLED == 2
            uniform float ssrtaoSplitX;
            #endif
            ${getTexelDecoding('tSSGIMap', getOrCall(this.target)?.texture.colorSpace)}
            #include <simpleCameraHelpers>
            #endif
        `,
        computeCacheKey: () => {
            const tex = getOrCall(this.target)?.texture
            return (this.enabled ? '1' : '0') + tex?.colorSpace + tex?.uuid + Object.values(this.material.defines).map(v=>v + '').join(',')
        },
        // The defines stay on a material after the extension is removed (the plugin is removed): remove them, so the
        // material compiles as without SSGI (GIComposer then applies the occlusion of its providers itself).
        onUnregister: (material) => {
            if (!material.defines) return
            delete material.defines.SSRTAO_ENABLED
            delete material.defines.SSGI_ENABLED
        },
        uuid: SSGIPlugin.PluginType,
        ...uiConfigMaterialExtension(this._getUiConfig.bind(this), SSGIPlugin.PluginType),
        isCompatible: material => {
            return (material as PhysicalMaterial).isPhysicalMaterial
        },
    }

    /**
     * Returns a uiConfig to toggle SSGI on a material.
     * This uiConfig is added to each material by extension
     * @param material
     * @private
     */
    protected _getUiConfig(material: IMaterial) {
        return {
            type: 'folder',
            label: 'SSGI',
            children: [
                {
                    type: 'checkbox',
                    label: 'Enabled',
                    get value() {
                        return !(material.userData.ssgiDisabled ?? false)
                    },
                    set value(v) {
                        if (v === !(material.userData.ssgiDisabled ?? false)) return
                        material.userData.ssgiDisabled = !v
                        material.setDirty()
                    },
                    onChange: this.setDirty,
                },
            ],
        }
    }

    set uniformsNeedUpdate(value: true) {
        this.material.uniformsNeedUpdate = value
        this.setDirty()
    }

    protected _gbufferUnpackExtension: MaterialExtension|undefined
    setGBufferUnpackExtension(extension: MaterialExtension|undefined) {
        if (this._gbufferUnpackExtension === extension) return
        const old = this._gbufferUnpackExtension
        if (old) this.material.unregisterMaterialExtensions([old])
        this._gbufferUnpackExtension = extension
        if (extension) this.material.registerMaterialExtensions([extension])
        this.denoiser.setGBufferUnpackExtension(extension, old)
    }

    // todo update gbuffer flag like in AO?

    setDirty() {
        this.materialExtension?.setDirty?.()
        super.setDirty()
    }

}

// The state of SSGIPluginPass for one camera.
interface SSGIView {
    cycle: number // SSGIPluginPass._cycle at its last render
    warmupLeft: number
    noiseFrame: number // frame index of the noise with stableNoise: counts the frames since the last history reset
    // copy of the final frame before tLastFrame, for the temporal gradient (see ssgiTrace.glsl)
    prevLastFrame?: WebGLRenderTarget
    prevLastFrameValid: boolean
    lastProjectionView: Matrix4
    lastLastProjectionView: Matrix4
}

declare module 'threepipe' {
    interface IMaterialUserData {
        /**
         * Disable SSGIPlugin for this material.
         */
        ssgiDisabled?: boolean // default false
        ssreflNonPhysical?: boolean // default false
    }
}
