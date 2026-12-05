import {
    ACESFilmicToneMapping,
    AgXToneMapping,
    CineonToneMapping,
    Color,
    CubeUVReflectionMapping,
    EquirectangularReflectionMapping,
    EquirectangularRefractionMapping,
    Light,
    LinearToneMapping,
    NeutralToneMapping,
    NoToneMapping,
    PCFShadowMap,
    ReinhardToneMapping,
    SRGBColorSpace,
    Texture,
    ToneMapping,
    Vector2,
} from 'three'
import type {Node, WebGPURenderer} from 'three/webgpu'
import {serializable, serialize} from 'ts-browser-helpers'
import {uiDropdown, uiFolderContainer, uiMonitor, UiObjectConfig, uiSlider} from 'uiconfig.js'
import {RenderTargetManager} from '../RenderTargetManager'
import type {IRenderManagerEventMap, IRenderManagerOptions, IRenderManagerUpdateEvent} from '../../core/IRenderer'
import {AmbientLight2, DirectionalLight2, HemisphereLight2, PointLight2, RectAreaLight2, SpotLight2} from '../../core'
import type {IScene, ITexture} from '../../core'
import type {IPassID, IPipelinePass} from '../../postprocessing'

type ThreeWebGPUModule = typeof import('three/webgpu')
type WebGPURendererParameters = NonNullable<ConstructorParameters<ThreeWebGPUModule['WebGPURenderer']>[0]>

export interface WebGPURenderManagerOptions extends IRenderManagerOptions {
    /**
     * Use the WebGL 2 backend of WebGPURenderer even when WebGPU is available. For testing.
     */
    forceWebGL?: boolean
    /**
     * Antialiasing of the canvas (MSAA on the default framebuffer).
     */
    antialias?: boolean
}

/**
 * Render manager that renders with three.js `WebGPURenderer` (WebGPU, with WebGL 2 fallback).
 *
 * Experimental. `three/webgpu` is loaded with a dynamic import, so applications that do not use this class do not
 * load the WebGPU renderer. The renderer initialises asynchronously, the viewer starts rendering once {@link ready}
 * resolves.
 *
 * Not supported yet: pipeline passes (EffectComposer / GLSL passes and the plugins that register them), material
 * extensions (`onBeforeCompile`), `blit`, `clearColor` and render target readback.
 *
 * Use with `new ThreeViewer({..., rmClass: WebGPURenderManager, tonemap: false})`.
 */
@serializable('WebGPURenderManager')
@uiFolderContainer('Render Manager (WebGPU)')
export class WebGPURenderManager extends RenderTargetManager<IRenderManagerEventMap> {
    readonly isWebGPURenderManager = true
    get isWebGL2() {
        return false
    }

    /**
     * Resolves when the renderer is initialised and rendering has started.
     */
    readonly ready: Promise<void>

    @uiMonitor('Backend')
    protected _backendName = 'initialising'

    @uiMonitor('Render Size')
    private readonly _renderSize: Vector2
    private _renderScale: number
    @uiSlider('Render Scale', [0.1, 8], 0.05)
    get renderScale(): number {
        return this._renderScale
    }
    set renderScale(value: number) {
        if (value !== this._renderScale) {
            this._renderScale = value
            this.setSize(undefined, undefined, true)
        }
    }

    @serialize()
    @uiDropdown('Tone Mapping', [
        ['None', NoToneMapping], ['Linear', LinearToneMapping], ['Reinhard', ReinhardToneMapping], ['Cineon', CineonToneMapping],
        ['ACES Filmic', ACESFilmicToneMapping], ['AgX', AgXToneMapping], ['Neutral', NeutralToneMapping],
    ].map(([label, value]) => ({label: label as string, value})))
        toneMapping: ToneMapping = ACESFilmicToneMapping

    @serialize()
    @uiSlider('Exposure', [0, 4], 0.01)
        toneMappingExposure = 1

    /**
     * Default value for renderToScreen in {@link render}
     */
    defaultRenderToScreen = true
    public frameWaitTime = 0

    protected _renderer: WebGPURenderer | undefined
    protected _three: ThreeWebGPUModule | undefined
    protected _dirty = true
    private _frameCount = 0
    private _totalFrameCount = 0
    private _lastTime = 0
    private _shadowsNeedUpdate = true
    private _passes: IPipelinePass[] = []
    private _warnedPasses = new Set<string>()

    constructor({canvas, alpha = true, renderScale = 1, powerPreference, forceWebGL = false, antialias = false}: WebGPURenderManagerOptions) {
        super()
        this.animationLoop = this.animationLoop.bind(this)
        this._renderSize = new Vector2(canvas.clientWidth, canvas.clientHeight)
        this._renderScale = renderScale
        this.ready = this._initRenderer({
            canvas, alpha, forceWebGL, antialias,
            powerPreference: powerPreference === 'default' ? undefined : powerPreference, // WebGL 'default' has no GPUPowerPreference equivalent
        })
    }

    protected async _initRenderer(parameters: WebGPURendererParameters) {
        const three = await import('three/webgpu')
        const renderer = new three.WebGPURenderer(parameters)
        await renderer.init()
        this._three = three
        this._renderer = renderer
        this._backendName = (renderer.backend as any).isWebGPUBackend ? 'WebGPU' : 'WebGL 2 (fallback)'

        renderer.setSize(this._renderSize.width, this._renderSize.height, false)
        renderer.setPixelRatio(this._renderScale)
        renderer.outputColorSpace = SRGBColorSpace
        renderer.setClearColor(0x000000, 0)
        renderer.shadowMap.enabled = true
        renderer.shadowMap.type = PCFShadowMap
        this._registerLightClasses(renderer)
        renderer.onDeviceLost = (info) => {
            console.error('WebGPURenderManager: device lost', info)
            this.dispatchEvent({type: 'contextLost', event: info as any})
        }

        this._dirty = true
        this._updated({change: 'rendererReady'})
        await renderer.setAnimationLoop(this.animationLoop)
    }

    /**
     * The node library of WebGPURenderer finds light nodes by the exact light class (`light.constructor`), so the
     * threepipe light classes are registered with the light node of their three.js base class.
     */
    protected _registerLightClasses(renderer: WebGPURenderer) {
        const library = renderer.library as any // @types/three r177 types getLightNodeClass/addLight with a light instance, three.js passes the class
        for (const light of [AmbientLight2, DirectionalLight2, HemisphereLight2, PointLight2, RectAreaLight2, SpotLight2]) {
            const base = Object.getPrototypeOf(light)
            const node = library.getLightNodeClass(base)
            if (node && !library.getLightNodeClass(light)) library.addLight(node, light)
        }
    }

    get renderer(): WebGPURenderer | undefined {
        return this._renderer
    }

    /**
     * Not available, WebGPURenderManager does not use WebGLRenderer.
     */
    get webglRenderer(): undefined {
        return undefined
    }

    animationLoop(time: number, frame?: XRFrame) {
        const deltaTime = time - this._lastTime
        this._lastTime = time
        this.frameWaitTime -= deltaTime
        if (this.frameWaitTime > 0) return
        this.frameWaitTime = 0
        this.dispatchEvent({type: 'animationLoop', deltaTime, time, renderer: this._renderer as any, xrFrame: frame})
    }

    setSize(width?: number, height?: number, force = false) {
        if (!force &&
            (width ? Math.abs(width - this._renderSize.width) : 0) +
            (height ? Math.abs(height - this._renderSize.height) : 0) < 0.1
        ) return
        if (width) this._renderSize.width = width
        if (height) this._renderSize.height = height
        if (this._renderer) {
            this._renderer.setSize(this._renderSize.width, this._renderSize.height, false)
            this._renderer.setPixelRatio(this._renderScale)
        }
        this.resizeTrackedTargets()
        this.dispatchEvent({type: 'resize'})
        this._updated({change: 'size', data: this._renderSize.toArray()})
        this.reset()
    }

    render(scene: IScene, renderToScreen?: boolean): void {
        const renderer = this._renderer
        if (!renderer) return
        renderToScreen = renderToScreen ?? this.defaultRenderToScreen
        for (const pass of this._passes) this._warnPass(pass)

        this.dispatchEvent({type: 'preRender', scene, renderToScreen})

        renderer.toneMapping = this.toneMapping
        renderer.toneMappingExposure = this.toneMappingExposure
        if (this._shadowsNeedUpdate) this._updateShadows(scene)
        const lastBackgroundNode = this._setBackground(scene, renderer)

        renderer.setRenderTarget(null)
        renderer.render(scene, scene.renderCamera)

        ;(scene as any).backgroundNode = lastBackgroundNode

        this.dispatchEvent({type: 'postRender', scene, renderToScreen})
        if (renderToScreen) this.incRenderToScreen()
        this._dirty = false
    }

    incRenderToScreen() {
        this._frameCount += 1
        this._totalFrameCount += 1
    }

    onPostFrame = () => {
        for (const pass of this._passes) {
            if (pass.enabled && pass.onPostFrame) pass.onPostFrame?.(this as any)
        }
    }

    get needsRender(): boolean {
        if (!this._renderer) return false
        if (this.renderSize.x < 1 || this.renderSize.y < 1) return false
        return this._dirty
    }

    setDirty(reset = false): void {
        this._dirty = true
        if (reset) this.reset()
    }

    reset(): void {
        this._frameCount = 0
        this._dirty = true
    }

    resetShadows(): void {
        this._shadowsNeedUpdate = true
    }

    /**
     * Called by the viewer when lights or the scene change. `RenderManager` then recounts the shadow maps it keeps under
     * `maxShadowMaps` (the textures a WebGL shader can sample). There is no shadow map budget on WebGPU yet: every light
     * that casts shadows keeps them, so this does nothing.
     */
    shadowBudgetNeedsUpdate(): void {
        return
    }

    /**
     * WebGPURenderer updates shadows per light (`light.shadow.autoUpdate` / `needsUpdate`), there is no renderer wide
     * `shadowMap.needsUpdate` like in WebGLRenderer.
     */
    protected _updateShadows(scene: IScene) {
        scene.traverse((o) => {
            const light = o as Light
            if (!light.isLight || !light.castShadow || !light.shadow) return
            light.shadow.autoUpdate = false
            light.shadow.needsUpdate = true
        })
        this._shadowsNeedUpdate = false
    }

    private _backgroundNodes = new WeakMap<Texture, Node>()
    private _backgroundTint: any // UniformNode<Color>

    /**
     * Maps the scene background options of threepipe (which WebGLRenderer supports through the three.js fork) to
     * WebGPURenderer: `background = 'environment'`, `backgroundColor` as clear color when there is no background, and
     * `backgroundColor` as a tint of a background texture.
     * Returns the previous `scene.backgroundNode` to restore after rendering.
     */
    protected _setBackground(scene: IScene, renderer: WebGPURenderer): Node | null {
        const s = scene as IScene & {backgroundNode?: any, backgroundColor?: Color | null}
        const last = s.backgroundNode ?? null
        const tsl = this._three!.TSL
        const background = s.background as any
        const color = s.backgroundColor
        if (!background && color) renderer.setClearColor(color, 1)
        else renderer.setClearColor(0x000000, 0)
        if (last) return last
        const tex: Texture | null | undefined = background === 'environment' ? s.environment : background?.isTexture ? background : null
        if (!tex) return last
        const tinted = color && !(color.r === 1 && color.g === 1 && color.b === 1)
        if (background !== 'environment' && !tinted) return last // supported by WebGPURenderer directly
        let node = this._backgroundNodes.get(tex)
        if (!node) {
            node = this._textureBackgroundNode(tex)
            this._backgroundNodes.set(tex, node)
        }
        if (tinted) {
            if (!this._backgroundTint) this._backgroundTint = tsl.uniform(new Color())
            this._backgroundTint.value.copy(color)
            node = tsl.mul(node, this._backgroundTint)
        }
        s.backgroundNode = node
        return last
    }

    /**
     * Background node for a texture, like `NodeManager.updateBackground` in three.js. Equirectangular maps are sampled
     * directly with the background direction (`cubeMapNode` used by three.js is not part of the public TSL API).
     */
    protected _textureBackgroundNode(tex: Texture): Node {
        const tsl = this._three!.TSL
        if (tex.mapping === CubeUVReflectionMapping) return tsl.pmremTexture(tex)
        const direction = tsl.backgroundRotation.mul(tsl.normalWorld)
        if ((tex as any).isCubeTexture) return tsl.cubeTexture(tex as any, direction)
        if (tex.mapping === EquirectangularReflectionMapping || tex.mapping === EquirectangularRefractionMapping)
            return tsl.texture(tex, tsl.equirectUV(direction))
        const node = tsl.texture(tex, tsl.screenUV.flipY());
        (node as any).setUpdateMatrix(true) // missing in @types/three r177
        return node
    }

    // region Passes (not supported yet)

    registerPass(pass: IPipelinePass, replaceId = true): void {
        if (replaceId) {
            for (const pass1 of [...this._passes]) {
                if (pass.passId === pass1.passId) this.unregisterPass(pass1)
            }
        }
        this._passes.push(pass)
        this._updated({change: 'registerPass', pass})
    }

    unregisterPass(pass: IPipelinePass): void {
        const i = this._passes.indexOf(pass)
        if (i < 0) return
        this._passes.splice(i, 1)
        this._updated({change: 'unregisterPass', pass})
    }

    get passes(): IPipelinePass[] {
        return this._passes
    }

    get pipeline(): IPassID[] {
        return []
    }

    private _warnPass(pass: IPipelinePass) {
        if (!pass.enabled || this._warnedPasses.has(pass.passId)) return
        this._warnedPasses.add(pass.passId)
        console.warn(`WebGPURenderManager: pipeline passes are not supported yet, pass "${pass.passId}" is not rendered.`)
    }

    // endregion

    get frameCount(): number {
        return this._frameCount
    }
    get totalFrameCount(): number {
        return this._totalFrameCount
    }
    resetTotalFrameCount(): void {
        this._totalFrameCount = 0
    }

    /**
     * The size set in the three.js renderer.
     * Final size is renderSize * renderScale
     */
    get renderSize(): Vector2 {
        return this._renderSize
    }

    updateShaderProperties(_material: any): this {
        return this
    }

    blit(): void {
        throw new Error('WebGPURenderManager: blit is not supported yet')
    }

    clearColor(): void {
        throw new Error('WebGPURenderManager: clearColor is not supported yet')
    }

    async exportRenderTarget(_target: ITexture): Promise<never> {
        throw new Error('WebGPURenderManager: exportRenderTarget is not supported yet')
    }

    dispose(clear = true): void {
        super.dispose(clear)
        this._renderer?.dispose()
    }

    uiConfig?: UiObjectConfig
    private _updated(data?: IRenderManagerUpdateEvent) {
        this.dispatchEvent({...data, type: 'update'})
    }
}
