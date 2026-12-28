import {
    Camera,
    CopyShader,
    ExtendedShaderPass,
    GBufferPlugin,
    generateUiConfig,
    getOrCall,
    ICamera,
    IPassID,
    IPipelinePass,
    IRenderManager,
    IScene,
    IWebGLRenderer,
    matDefineBool,
    MaterialExtension,
    Matrix4,
    onChange,
    PipelinePassPlugin,
    ProgressivePlugin,
    serialize,
    Texture,
    ThreeViewer,
    uiConfig,
    UiObjectConfig,
    uiSlider,
    uiToggle,
    uiVector,
    uniform,
    UVMapping,
    ValOrFunc,
    Vector2,
    WebGLRenderTarget,
} from 'threepipe'
import {getShaders} from "../../utils/shaders";
import {clearCameraJitter, halton, jitterCamera, unjitteredProjection} from '../../utils/cameraJitter'

const passId = 'taa'
type TemporalAAPassId = typeof passId

/**
 * Temporal Anti-Aliasing Plugin
 *
 * This plugin uses a temporal anti-aliasing pass to smooth out the final image when the camera or some mesh is moving.
 * The camera is moved by a part of a pixel in each of those frames ({@link jitter}), so edges and thin things get their
 * samples from all over a pixel, also where nothing moves. A still image is smoothed by `SSAAPlugin`.
 * @category Plugins
 */
export class TemporalAAPlugin
    extends PipelinePassPlugin<TemporalAAPluginPass<TemporalAAPassId>, TemporalAAPassId> {
    static readonly PluginType = 'TAA'
    static readonly OldPluginType = 'TemporalAAPlugin' // todo swap
    readonly passId = passId

    // readonly materialExtension: MaterialExtension = uiConfigMaterialExtension(this._getUiConfig.bind(this), TemporalAAPlugin.PluginType)

    constructor(enabled = true) {
        super()
        this.enabled = enabled
        this.setDirty = this.setDirty.bind(this)
    }


    private _stableNoise = true
    /**
     * Same as BaseRenderer.stableNoise Use total frame count, if this is set to true, then frameCount won't be reset when the viewer is set to dirty.
     * Which will generate different random numbers for each frame during postprocessing steps. With TAA set properly, this will give a smoother result.
     */
    @uiToggle('Stable Noise (Total frame count)')
    get stableNoise(): boolean {
        return this._viewer?.renderManager.stableNoise ?? this._stableNoise
    }
    set stableNoise(v: boolean) {
        if (this._viewer) this._viewer.renderManager.stableNoise = v
        this._stableNoise = v
    }

    /**
     * Move the main camera by a part of a pixel in each frame that TAA smooths. Off, only what moves on the screen is
     * smoothed: what stands still while something else moves stays jagged.
     */
    @uiToggle('Jitter')
    @serialize()
        jitter = true

    /** How many different places in a pixel {@link jitter} takes, one after the other */
    static readonly JitterSamples = 8

    private _jitterFrame = 0
    private _jitteredCamera?: ICamera
    private _preRender = () => {
        const v = this._viewer
        // the frames that this plugin smooths (see _beforeRender); the later ones, of a still image, are SSAAPlugin's
        if (!v || !this.jitter || this.isDisabled() || !this._pass?.enabled || v.renderManager.frameCount > 1) return
        const camera = v.scene.mainCamera
        if (camera.userData.disableJitter) return
        const i = this._jitterFrame++ % TemporalAAPlugin.JitterSamples + 1, {renderSize, renderScale} = v.renderManager
        jitterCamera(camera, halton(i, 2) - 0.5, halton(i, 3) - 0.5, renderSize.x * renderScale, renderSize.y * renderScale)
        this._jitteredCamera = camera
    }
    private _postRender = () => {
        if (this._jitteredCamera) clearCameraJitter(this._jitteredCamera)
        this._jitteredCamera = undefined
    }

    @uiConfig(undefined, {unwrapContents: true}) declare protected _pass?: TemporalAAPluginPass<TemporalAAPassId>

    private _gbufferUnpackExtension = undefined as MaterialExtension|undefined
    private _gbufferUnpackExtensionChanged = ()=>{
        if (!this._pass || !this._viewer) throw new Error('TemporalAAPlugin: pass/viewer not created yet')
        const newExtension = this._viewer.renderManager.gbufferUnpackExtension
        if (this._gbufferUnpackExtension === newExtension) return
        if (this._gbufferUnpackExtension) this._pass.material.unregisterMaterialExtensions([this._gbufferUnpackExtension])
        this._gbufferUnpackExtension = newExtension
        if (this._gbufferUnpackExtension) this._pass.material.registerMaterialExtensions([this._gbufferUnpackExtension])
        else this._viewer.console.warn('TemporalAAPlugin: GBuffer unpack extension removed')
    }

    protected _createPass() {
        if (!this._viewer) throw new Error('TemporalAAPlugin: viewer not set')
        if (!this._viewer.renderManager.gbufferTarget || !this._viewer.renderManager.gbufferUnpackExtension)
            throw new Error('TemporalAAPlugin: GBuffer target not created. GBufferPlugin is required.')
        const t = new TemporalAAPluginPass(this.passId, ()=>this._viewer?.getPlugin(ProgressivePlugin)?.target)
        return t
    }

    dependencies = [GBufferPlugin, ProgressivePlugin] // todo use gbufferUnpackExtension from render manager to support depth buffer plugin as well.

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        this._gbufferUnpackExtensionChanged()
        viewer.renderManager.addEventListener('gbufferUnpackExtensionChanged', this._gbufferUnpackExtensionChanged)
        viewer.renderManager.addEventListener('resize', this._pass!.onSizeUpdate)
        viewer.addEventListener('preRender', this._preRender)
        viewer.addEventListener('postRender', this._postRender)
        // viewer.materialManager.registerMaterialExtension(this.materialExtension)
    }

    onRemove(viewer: ThreeViewer) {
        viewer.renderManager.removeEventListener('gbufferUnpackExtensionChanged', this._gbufferUnpackExtensionChanged)
        viewer.renderManager.removeEventListener('resize', this._pass!.onSizeUpdate)
        viewer.removeEventListener('preRender', this._preRender)
        viewer.removeEventListener('postRender', this._postRender)
        this._postRender()
        super.onRemove(viewer)
        // viewer.materialManager.unregisterMaterialExtension(this.materialExtension)
    }

    uiConfig: UiObjectConfig = {
        type: 'folder',
        label: 'TemporalAA Plugin',
        onChange: this.setDirty.bind(this),
        children: [
            ...generateUiConfig(this) || [],
        ],
    }

    protected _beforeRender(scene: IScene, camera: ICamera, renderManager: IRenderManager): boolean {
        if (!super._beforeRender(scene, camera, renderManager)) return false
        const pass = this.pass
        const v = this._viewer
        if (!pass || !v) return false

        const frame = renderManager.frameCount
        pass.taaEnabled = frame <= 1 && scene.renderCamera === scene.mainCamera
        if (!pass.taaEnabled) return false

        const cam = camera
        if (!cam) return false

        cam.updateMatrixWorld(true)

        cam.updateShaderProperties(pass.material) // for cameraNearFar

        pass.updateCameraProperties(cam)

        // an image behind the scene stays where it is on the screen; a sky turns with the camera
        const background = scene.background as Texture | null
        pass.backgroundFixed = !!background?.isTexture && background.mapping === UVMapping

        pass.target = v.getPlugin(ProgressivePlugin)!.target as any
        return true
    }

    // region to be done or removed

    // static AddTemporalAAData(material: IMaterial, params?: IMaterialUserData['TemporalAA'], setDirty = true): IMaterialUserData['TemporalAA']|null {
    //     const ud = material?.userData
    //     if (!ud) return null
    //     if (!ud[TemporalAAPlugin.PluginType]) {
    //         ud[TemporalAAPlugin.PluginType] = {}
    //     }
    //     const data = ud[TemporalAAPlugin.PluginType]!
    //     data.enable = true
    //     params && Object.assign(data, params)
    //     if (setDirty && material.setDirty) material.setDirty()
    //     return data
    // }

    /**
     * This uiConfig is added to each material by extension
     * @param material
     * @private
     */
    // private _getUiConfig(material: IMaterial) {
    //     const config: UiObjectConfig = {
    //         type: 'folder',
    //         label: 'TemporalAA',
    //         children: [
    //             {
    //                 type: 'checkbox',
    //                 label: 'Enabled',
    //                 get value() {
    //                     return material.userData[TemporalAAPlugin.PluginType]?.enable ?? true
    //                 },
    //                 set value(v) {
    //                     let data = material.userData[TemporalAAPlugin.PluginType]
    //                     if (v === data?.enable) return
    //                     if (!data) data = TemporalAAPlugin.AddTemporalAAData(material, undefined, false)!
    //                     data.enable = v
    //                     material.setDirty()
    //                     config.uiRefresh?.(true, 'postFrame')
    //                 },
    //                 onChange: this.setDirty,
    //             },
    //         ],
    //     }
    //     return config
    // }

    // endregion
}

export class TemporalAAPluginPass<Tid extends IPassID> extends ExtendedShaderPass implements IPipelinePass<Tid> {
    before = ['progressive']
    after = [] // leave empty so that this is placed right before progressive
    required = ['render', 'progressive']

    public target: ValOrFunc<WebGLRenderTarget|undefined>
    public readonly passId: Tid

    constructor(pid: Tid, target: ValOrFunc<WebGLRenderTarget|undefined>) {
        super({
            vertexShader: CopyShader.vertexShader,
            fragmentShader: getShaders().temporalAA,
            uniforms: {
                currentRT: {value: null},
                previousRT: {value: null},
                previousRTSize: {value: new Vector2()},
                cameraNearFar: {value: new Vector2()},
                lastProjectionViewMatrix: {value: new Matrix4()},
                currentProjectionViewMatrix: {value: new Matrix4()},
                projection: {value: new Matrix4()},
                inverseViewMatrix: {value: new Matrix4()},
                firstFrame: {value: true},
                backgroundFixed: {value: false},
                taaSplitX: {value: 0},
            },
            defines: {
                ['QUALITY']: 1,
            },

        }, 'currentRT', 'previousRT')
        this.passId = pid
        this.onSizeUpdate = this.onSizeUpdate.bind(this)
        this.target = target
        this.clear = false
        this.needsSwap = true

    }

    /**
     * to switch with ssaa, for internal use only, dont set from outside
     */
    taaEnabled = true

    /** The background is an image that does not move with the camera, set by the plugin */
    set backgroundFixed(v: boolean) { this.uniforms.backgroundFixed.value = v }

    render(renderer: IWebGLRenderer, writeBuffer?: WebGLRenderTarget | null, readBuffer?: WebGLRenderTarget, deltaTime?: number, maskActive?: boolean) {
        if (!this.taaEnabled || !this.enabled) {
            this.needsSwap = false
            return
        }
        this.needsSwap = true

        this.uniforms.previousRT.value = getOrCall(this.target)?.texture ?? null

        super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive)

        // ;(renderer as any).baseRenderer.blit(writeBuffer.texture, this.target, {clear: false}) // this is done in the progressive plugin

        this.uniforms.lastProjectionViewMatrix.value.copy(this.uniforms.currentProjectionViewMatrix.value)

        this.uniforms.firstFrame.value = false

    }


    updateCameraProperties(camera?: Camera): void {
        if (!camera) return
        this.uniforms.currentProjectionViewMatrix.value.multiplyMatrices(unjitteredProjection(camera), camera.matrixWorldInverse)
        // this.uniforms.lastProjectionViewMatrix.value.copy(this.lastProjectionViewMatrix_)
        // this.uniforms.ProjectionMatrix.value.copy(this.projectionMatrix_)
        this.uniforms.inverseViewMatrix.value.copy(camera.matrixWorld)
    }
    onSizeUpdate() {
        this.uniforms.firstFrame.value = true
        this.setDirty()
    }
    setSize(width: number, height: number) {
        super.setSize(width, height)
        this.onSizeUpdate()
    }

    @serialize() @uniform()
    @uiVector('Feedback', undefined, 0.0001)
        feedBack: Vector2 = new Vector2(0.88, 0.97)

    @uiToggle()
    @matDefineBool('DEBUG_VELOCITY', undefined, false, undefined, true)
        debugVelocity = false

    /**
     * Debug: a split of the screen at this x (0 to 1, 0 is off): left of it the current frame without TAA, right of
     * it with TAA, like the Split of SSReflectionPlugin and SSGIPlugin. Off (0), the shader is as without it.
     */
    @uiSlider('Split', [0, 1], 0.01, {tags: ['debug']})
    @onChange(TemporalAAPluginPass.prototype._splitChanged)
    @serialize() split = 0

    /**
     * Debug: clamp the history to the colours around each pixel in the current frame (on, the default). Off, a pixel
     * whose history was taken from the wrong place (an object moving where only the camera's motion is known) shows it as
     * ghosting and smear, which the clamp otherwise hides at the cost of less smoothing on that object. Off, it is
     * compiled out of the shader.
     */
    @uiToggle('Clamp history', {tags: ['debug']})
    @onChange(TemporalAAPluginPass.prototype._clampChanged)
    @serialize() clamp = true

    protected _clampChanged() {
        const off = !this.clamp
        if (!!this.material.defines.TAA_NO_CLAMP !== off) {
            if (off) this.material.defines.TAA_NO_CLAMP = 1
            else delete this.material.defines.TAA_NO_CLAMP
            this.material.needsUpdate = true
        }
        this.setDirty()
    }

    protected _splitChanged() {
        const on = this.split > 0
        this.uniforms.taaSplitX.value = this.split
        if (!!this.material.defines.TAA_SPLIT !== on) {
            if (on) this.material.defines.TAA_SPLIT = 1
            else delete this.material.defines.TAA_SPLIT
            this.material.needsUpdate = true
        }
        this.setDirty()
    }

    uiConfig: UiObjectConfig = {
        type: 'folder',
        label: 'Temporal AA Pass',
        onChange: this.setDirty,
        children: [
            {
                type: 'checkbox',
                label: 'Enabled',
                property: [this, 'enabled'],
                onChange: ()=>this.onSizeUpdate(),
            },
            ...generateUiConfig(this)?.filter(c=>c && (c as any).label !== 'Enabled') || [],
        ],
    }

}

declare module 'threepipe' {
    // interface IMaterialUserData {
        // [TemporalAAPlugin.PluginType]?: {
        //     enable?: boolean
        // }
    // }
}
