import {FrameQueue} from './FrameQueue'
import {HiddenPageClock} from './HiddenPageClock'
import {
    AddEquation,
    Color,
    ColorSpace,
    ConstantAlphaFactor,
    CustomBlending,
    FloatType,
    HalfFloatType,
    IUniform,
    Light,
    NoBlending,
    NoColorSpace,
    NormalBlending,
    NoToneMapping,
    OneMinusConstantAlphaFactor,
    PCFShadowMap,
    RenderTargetOptions,
    ShaderChunk,
    ShaderLib,
    ShadowMapType,
    Vector2,
    Vector4,
    WebGLRenderer,
    WebGLRenderTarget,
    WebGLShadowMap,
} from 'three'
import {EffectComposer2, IPassID, IPipelinePass, sortPasses} from '../postprocessing'
import {IRenderTarget} from './RenderTarget'
import {RenderTargetManager} from './RenderTargetManager'
import {IShaderPropertiesUpdater} from '../materials'
import {
    IRenderManager,
    type IRenderManagerOptions,
    IRenderManagerUpdateEvent,
    ICamera,
    IScene,
    ITexture,
    IWebGLRenderer,
    upgradeWebGLRenderer,
} from '../core'
import {
    base64ToArrayBuffer,
    canvasFlipY,
    Class,
    getOrCall,
    onChange2,
    serializable,
    serialize,
} from 'ts-browser-helpers'
import {
    uiButton,
    uiConfig,
    uiDropdown,
    uiFolderContainer,
    uiMonitor,
    UiObjectConfig,
    uiSlider,
    uiToggle,
} from 'uiconfig.js'
import {UiTags} from '../ui/uiconfig'
import {bindToValue, generateUUID, textureDataToImageData} from '../three'
import {BlobExt, EXRExporter2} from '../assetmanager'
import {IRenderManagerEventMap, RendererBlitOptions} from '../core/IRenderer'

@serializable('RenderManager')
@uiFolderContainer('Render Manager')
export class RenderManager<TE extends IRenderManagerEventMap = IRenderManagerEventMap> extends RenderTargetManager<IRenderManagerEventMap&TE> implements IShaderPropertiesUpdater, IRenderManager<IRenderManagerEventMap&TE> {
    private readonly _isWebGL2: boolean
    private readonly _composer: EffectComposer2
    private readonly _context: WebGLRenderingContext
    @uiMonitor('Render Size')
    private readonly _renderSize = new Vector2(512, 512) // this is updated automatically.
    protected readonly _renderer: IWebGLRenderer<this>
    private _renderScale = 1.
    @uiSlider('Render Scale', [0.1, 8], 0.05) // keep here in code so its at the top in the UI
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
    @uiDropdown('Shadow Map Type', ['BasicShadowMap', 'PCFShadowMap', 'PCFSoftShadowMap', 'VSMShadowMap'].map((v, i) => ({label: v, value: i})), {tags: [UiTags.Advanced]})
    @bindToValue({obj: 'shadowMap', key: 'type', onChange: RenderManager.prototype._shadowMapTypeChanged})
        shadowMapType: ShadowMapType

    @bindToValue({obj: 'renderer', key: 'shadowMap'})
        shadowMap: WebGLShadowMap

    private _shadowMapTypeChanged() {
        this.resetShadows()
        this.reset()
    }

    /**
     * How many light textures a lit material may sample. Every shadow-casting point, spot or directional light adds a
     * shadow map to the shader of every lit material, and every spot light with a `map` adds that map, whether it casts
     * shadows or not. A GPU allows only `renderer.capabilities.maxTextures` textures per shader: 16 on Apple GPUs, 32 on
     * most others. Past that, no shader compiles and nothing is drawn (an imported Blender scene with 16 shadow-casting
     * lights, for example). The spot light maps can't be turned off here: they come off the budget first, and the shadow
     * maps get the rest.
     *
     * Only visible lights in the layers of the render camera count (each layers mask gets its own budget). Lights over the budget don't cast shadows while rendering: directional lights first, then point and spot lights by
     * intensity, keep their shadows. Their `castShadow` is left as it is in the scene, the UI and exports; it's only
     * turned off during {@link render}. A warning names the lights that lose their shadows.
     *
     * Lights with the same `shadowGroup` object are one light drawn with several shadow maps (`CascadedShadowsPlugin`'s
     * cascades): they keep or lose their shadows together, and when they lose them only the first of the group is lit
     * during the render, so the light still counts once.
     *
     * `'auto'` (default): `maxTextures` minus {@link SHADOW_TEXTURE_RESERVE}, which leaves room for the maps of a material
     * and the textures of the pipeline. A number sets it; `Infinity` turns the budget off.
     *
     * Limits:
     * - Only {@link render} applies it. A scene rendered with `renderer.render` directly (a CubeCamera, an app's own pass)
     *   gets every light, and can fail on the same GPU.
     * - The budget is recomputed when the scene or a light dispatches an update (`setDirty`). Showing or hiding a light or
     *   its parent, or changing its layers, in code without one leaves the last budget: call {@link shadowBudgetNeedsUpdate}.
     * - The reserve is an estimate: a material with many maps, and the textures plugins add to it, can still pass the
     *   limit. The `shaderError` event (`tooManyTextures`) reports it.
     * - Lights are ranked by `intensity` alone, across types (lux for directional lights, candela for point and spot
     *   lights), not by their distance or colour.
     */
    get maxShadowMaps(): number | 'auto' {
        return this._maxShadowMaps
    }
    set maxShadowMaps(value: number | 'auto') {
        if (value === this._maxShadowMaps) return
        this._maxShadowMaps = value
        this._shadowBudgetDirty = true
    }
    private _maxShadowMaps: number | 'auto' = 'auto'

    /**
     * Textures per shader kept free for the maps of a material, the environment map and the pipeline's textures when
     * {@link maxShadowMaps} is `'auto'`.
     */
    static SHADOW_TEXTURE_RESERVE = 10

    private _shadowBudgetDirty = true
    private _shadowBudgetOff: Light[] = []
    private _shadowBudgetOn: Light[] = [] // the lights that cast shadows in the current budget
    private _shadowBudgetHidden: Light[] = [] // group members other than the first, when their group is off
    private _shadowBudgets = new Map<number, ShadowBudget>() // by the camera's layers mask
    private _shadowBudgetCasters = '' // the caster key of the current budget (ShadowBudget.casters)
    private _shadowEpoch = 0 // counts resetShadows(): the scene changed, every shadow map is out of date
    private _shadowDrawn = new WeakMap<Light, {epoch: number, casters: string}>() // the epoch and caster key each light's map was last drawn with
    private _shadowBudgetsWarned = new Map<number, string>() // the uuids of the lights a warning named, by layers mask
    private _shadowBudgetScene?: IScene // the scene of _shadowBudgets
    private _renderDepth = 0 // render() can be called from a preRender/postRender listener; only the outer call toggles shadows

    /**
     * Recompute which lights cast shadows within {@link maxShadowMaps} before the next render. The viewer calls it when
     * the scene changes or a light updates; call it after showing or hiding lights (or their parents), or changing the
     * layers of a light, since only visible lights in the render camera's layers count. A change of the camera or its
     * layers needs no call.
     */
    shadowBudgetNeedsUpdate() {
        this._shadowBudgetDirty = true
    }

    protected _refreshShadowBudget(scene: IScene) {
        if (this._shadowBudgetDirty || scene !== this._shadowBudgetScene) {
            this._shadowBudgetDirty = false
            this._shadowBudgetScene = scene
            this._shadowBudgets.clear()
        }
        const max = this.maxShadowMaps === 'auto' ?
            Math.max(0, this._renderer.capabilities.maxTextures - RenderManager.SHADOW_TEXTURE_RESERVE) :
            this.maxShadowMaps
        // lights the render camera sees only: three.js skips invisible lights and lights outside the camera's layers (and
        // their shadows), like the baked-shadow light of AdvancedGroundPlugin, which casts shadows only into its own bake.
        // One budget per layers mask, so cameras rendered in turn (VirtualCamerasPlugin) each get theirs.
        const camera = (scene as Partial<IScene>).renderCamera
        const mask = camera ? camera.layers.mask : -1
        let budget = this._shadowBudgets.get(mask)
        if (!budget || budget.limit !== max) {
            budget = this._computeShadowBudget(scene, camera, max)
            const warned = budget.off.map(l => l.uuid).join()
            if (budget.off.length && this._shadowBudgetsWarned.get(mask) !== warned) {
                console.warn(`RenderManager: ${budget.count} lights cast shadows, but a shader here can sample only ${max} light textures ` +
                    `(maxShadowMaps${budget.spotMaps ? `, ${budget.spotMaps} of them taken by spot light maps` : ''}, ` +
                    `${this._renderer.capabilities.maxTextures} textures per shader on this GPU). ` +
                    `No shadows from the ${budget.off.length} dimmest: ${budget.off.map(l => l.name || l.type).join(', ')}`)
            }
            this._shadowBudgetsWarned.set(mask, warned)
            this._shadowBudgets.set(mask, budget)
        }
        this._shadowBudgetOff = budget.off
        this._shadowBudgetOn = budget.on
        this._shadowBudgetHidden = budget.hidden
        this._shadowBudgetCasters = budget.casters
        // shadow maps are rendered only when asked (shadowMap.autoUpdate is off). A light that casts shadows in this budget
        // needs a new map when its map is out of date: drawn before the last resetShadows() (the scene changed), or never,
        // or with other casters: three.js draws the casters in the layers of the camera being rendered, so a map drawn for
        // a camera that sees other casters has their shadows. Not on every change of budget: cameras rendered in turn
        // (VirtualCamerasPlugin) would then redraw every shadow map in every frame. The redraw asked here is for this
        // budget only, not a change of the scene: it starts no new epoch, so the other budgets' maps stay current.
        const stale = budget.on.some(l => {
            const drawn = this._shadowDrawn.get(l)
            return !drawn || drawn.epoch !== this._shadowEpoch || drawn.casters !== budget.casters
        })
        if (stale) this._renderer.shadowMap.needsUpdate = true
    }

    /**
     * After a render that updated the shadow maps (three.js cleared `shadowMap.needsUpdate`): the maps of the lights that
     * cast shadows in its budget are current for that epoch and caster key.
     */
    protected _shadowMapsDrawn(epoch: number) {
        for (const l of this._shadowBudgetOn) {
            const drawn = this._shadowDrawn.get(l)
            if (drawn) {
                drawn.epoch = epoch
                drawn.casters = this._shadowBudgetCasters
            } else this._shadowDrawn.set(l, {epoch, casters: this._shadowBudgetCasters})
        }
    }

    private _computeShadowBudget(scene: IScene, camera: ICamera | undefined, max: number): ShadowBudget {
        const casting: Light[] = []
        // spot lights with a map: three.js samples the map whether the light casts shadows or not (WebGLLights
        // spotLightMap), so turning their shadows off doesn't free it
        let spotMaps = 0
        // the layers masks of the casters the camera sees (WebGLShadowMap draws an object only if
        // `object.layers.test(camera.layers)` with the rendered camera). Receivers too: with VSMShadowMap they are drawn.
        const casterMasks = new Set<number>()
        scene.traverseVisible((o: any) => {
            if (o.isMesh || o.isLine || o.isPoints) {
                if ((o.castShadow || o.receiveShadow) && (!camera || o.layers.test(camera.layers))) casterMasks.add(o.layers.mask)
                return
            }
            if (!o.isLight || camera && !o.layers.test(camera.layers)) return
            if (o.isSpotLight && o.map) spotMaps++
            if (o.castShadow && o.shadow && (o.isDirectionalLight || o.isPointLight || o.isSpotLight)) casting.push(o)
        })
        // a light, or the lights of one shadowGroup (in scene order), taken or left as a whole
        const units: Light[][] = []
        const groups = new Map<object, Light[]>()
        for (const l of casting) {
            const group = (l as any).shadowGroup
            if (!group) {
                units.push([l])
                continue
            }
            const unit = groups.get(group)
            if (unit) unit.push(l)
            else {
                groups.set(group, [l])
                units.push(groups.get(group)!)
            }
        }
        const rank = (u: Light[]) => (u[0] as any).isDirectionalLight ? 1 : 0
        units.sort((a, b) => rank(b) - rank(a) || b[0].intensity - a[0].intensity)
        const off: Light[] = []
        const hidden: Light[] = []
        let used = spotMaps
        for (const unit of units) {
            const cost = unit.length // a shadow map per light
            if (used + cost <= max) {
                used += cost
                continue
            }
            off.push(...unit)
            hidden.push(...unit.slice(1))
        }
        const offSet = new Set(off)
        // the same casters are drawn for every camera that sees the same set of their masks
        const casters = [...casterMasks].sort((a, b) => a - b).join()
        return {off, on: casting.filter(l => !offSet.has(l)), hidden, limit: max, count: casting.length, spotMaps, casters}
    }

    private _reportedPrograms = new WeakSet<object>()

    // after a frame: report programs that failed to compile or link (three.js logs them and leaves the objects undrawn).
    // All programs are checked (a few dozen): a failing one can replace another and keep the count the same.
    private _checkShaderErrors() {
        const programs = this._renderer.info.programs
        if (!programs) return
        for (const program of programs) {
            const diagnostics = (program as any).diagnostics
            if (!diagnostics || diagnostics.runnable !== false || this._reportedPrograms.has(program)) continue
            this._reportedPrograms.add(program)
            const programLog: string = diagnostics.programLog || ''
            this.dispatchEvent({
                type: 'shaderError',
                materialName: (program as any).name || '',
                programLog,
                fragmentLog: diagnostics.fragmentShader?.log || '',
                vertexLog: diagnostics.vertexShader?.log || '',
                tooManyTextures: /texture image units|exceeds MAX_TEXTURE_IMAGE_UNITS/i.test(programLog + (diagnostics.fragmentShader?.log || '')),
            } as any)
        }
    }

    @uiConfig(undefined, {label: 'Passes', tags: [UiTags.Advanced], order: 1000})
    private _passes: IPipelinePass[] = []
    private _pipeline: IPassID[] = []
    private _passesNeedsUpdate = true
    private _frameCount = 0
    private _lastTime = 0
    private _totalFrameCount = 0

    public static readonly POWER_PREFERENCE: WebGLPowerPreference = 'high-performance'

    get renderer() {return this._renderer}

    /**
     * Use total frame count, if this is set to true, then frameCount won't be reset when the viewer is set to dirty.
     * Which will generate different random numbers for each frame during postprocessing steps. With TAA set properly, this will give a smoother result.
     */
    @uiToggle() @serialize() stableNoise = false

    public frameWaitTime = 0 // time to wait before next frame // used by canvas recorder //todo/

    /**
     * The most frames that wait for the GPU, with the one that it draws. In a heavy scene a change then shows sooner.
     * `3` when the GPU needs 16 to 40 ms for a frame, `2` above, else leave it out. It does not raise the frame rate.
     * A frame that waits sends no events, its time goes to the `deltaTime` of the next one. No effect in WebXR.
     * See https://threepipe.org/guide/viewer-api.html#frame-queue
     * @default Infinity
     */
    public maxQueuedFrames = Infinity
    private _frameQueue: FrameQueue

    /**
     * Update the world matrices of the scene once in each {@link render}, after the `preRender` event and before the first
     * pass. With `false`, three.js updates them again in every pass that draws the scene (G-buffer, main render, ...).
     *
     * Turn it off for an app that moves an object between two passes of a render (in `onBeforeRender` of a mesh, or in
     * its own pass). Or call `object.updateMatrixWorld()` after the move. Moving things in `preFrame`, `preRender` or
     * `beforeRender` of a pass works either way.
     *
     * Only for {@link render}: `renderer.render(scene, camera)` outside it updates them as in three.js. A scene with
     * `matrixWorldAutoUpdate = false` is never updated, also as in three.js.
     * @default true
     */
    public updateMatricesOnce = true

    protected _dirty = true

    /**
     * Set autoBuildPipeline = false to be able to set the pipeline manually.
     */
    @onChange2(RenderManager.prototype.rebuildPipeline)
    public autoBuildPipeline = true

    @uiButton('Rebuild Pipeline', {sendArgs: false, tags: [UiTags.Advanced]})
    rebuildPipeline(setDirty = true): void {
        this._passesNeedsUpdate = true
        if (setDirty) {
            this._updated({change: 'rebuild'})
            this.uiConfig?.uiRefresh?.(true, 'postFrame', 1)
        }
    }

    /**
     * Regenerates the render pipeline by resolving dependencies and sorting the passes.
     * This is called automatically when the passes are changed.
     */
    private _refreshPipeline(): IPassID[] {
        if (!this.autoBuildPipeline) return this._pipeline
        const ps = this._passes
        try {
            this._pipeline = sortPasses(ps)
        } catch (e) {
            console.error('RenderManager: Unable to sort rendering passes', e)
        }
        return this._pipeline
    }

    animationLoop(time: number, frame?:XRFrame) {
        // while the page is hidden two clocks can bring frames (the worker of keepRenderingWhenHidden, and a late
        // requestAnimationFrame, whose time is when its frame began): a time older than the last frame does not step back
        const limit = !frame && this.maxQueuedFrames < Infinity
        // before the time is counted: it goes to the next frame
        if (limit && this._frameQueue.isFull(this.maxQueuedFrames, time)) return
        const deltaTime = Math.max(0, time - this._lastTime)
        this._lastTime = Math.max(time, this._lastTime)
        this.frameWaitTime -= deltaTime
        if (this.frameWaitTime > 0) return
        this.frameWaitTime = 0
        const drawn = this._totalFrameCount
        this.dispatchEvent({type: 'animationLoop', deltaTime, time, renderer: this._renderer, xrFrame: frame})
        if (limit && this._totalFrameCount !== drawn) this._frameQueue.push()
    }

    /** Frames while the page is hidden, for {@link keepRenderingWhenHidden} */
    private _hiddenClock: HiddenPageClock

    /**
     * Keeps rendering while the page is hidden, where the browser stops `requestAnimationFrame`: a clock in a worker drives
     * the frames at about 60 a second until the page is visible again. For a task that must not pause, like a recording;
     * it uses the CPU and GPU in the background. Each key holds it until {@link stopRenderingWhenHidden} with that key.
     * Not in WebXR, whose session drives its own frames. As of November 2026, works in Chromium browsers;
     * Safari pauses a hidden tab anyway.
     * See {@link HiddenPageClock}.
     */
    keepRenderingWhenHidden(key: string): void {
        this._hiddenClock.hold(key)
    }

    /** Stops what {@link keepRenderingWhenHidden} started for this key */
    stopRenderingWhenHidden(key: string): void {
        this._hiddenClock.release(key)
    }

    constructor({canvas, alpha = true, renderScale = 1, powerPreference, targetOptions, maxQueuedFrames = Infinity, updateMatricesOnce = true}:IRenderManagerOptions) {
        super()
        this.animationLoop = this.animationLoop.bind(this)
        this._hiddenClock = new HiddenPageClock(time => {
            if (!this._renderer.xr.isPresenting) this.animationLoop(time)
        })
        // this._xrPreAnimationLoop = this._xrPreAnimationLoop.bind(this)
        this._renderSize = new Vector2(canvas.clientWidth, canvas.clientHeight)
        this._renderScale = renderScale
        this._renderer = this._initWebGLRenderer(canvas, alpha, targetOptions?.stencilBuffer ?? false, powerPreference)
        this._context = this._renderer.getContext()
        this.maxQueuedFrames = maxQueuedFrames
        this.updateMatricesOnce = updateMatricesOnce
        this._frameQueue = new FrameQueue(this._context as WebGL2RenderingContext)
        this._isWebGL2 = this._renderer.capabilities.isWebGL2
        if (!this._isWebGL2) console.error('RenderManager: WebGL 1 is not officially supported anymore. Some features may not work.')
        this.resetShadows()

        const composerTarget = this.createTarget<WebGLRenderTarget>(targetOptions, false)
        composerTarget.texture.name = 'EffectComposer.rt1'
        this._composer = new EffectComposer2(this._renderer, composerTarget)

        // if (animationLoop) this.addEventListener('animationLoop', animationLoop) // todo: from viewer
    }

    protected _initWebGLRenderer(canvas: HTMLCanvasElement, alpha: boolean, stencil: boolean, powerPreference?: WebGLPowerPreference): IWebGLRenderer<this> {
        const renderer = new WebGLRenderer({
            canvas,
            antialias: false,
            alpha,
            premultipliedAlpha: false, // todo: see this, maybe use this with rgbm mode.
            preserveDrawingBuffer: true,
            powerPreference: powerPreference ?? RenderManager.POWER_PREFERENCE,
            stencil,
        })
        // renderer.info.autoReset = false // Not supported by ExtendedRenderPass

        // renderer.useLegacyLights = false
        renderer.setAnimationLoop(this.animationLoop)
        renderer.onContextLost = (event: WebGLContextEvent) => {
            this._frameQueue.clear()
            this.dispatchEvent({type: 'contextLost', event})
        }
        renderer.onContextRestore = () => {
            this._frameQueue.clear() // the fences of the lost context are never signaled
            // console.log('restored')
            this.dispatchEvent({type: 'contextRestored'})
        }

        renderer.setSize(this._renderSize.width, this._renderSize.height, false)
        renderer.setPixelRatio(this._renderScale)

        renderer.toneMapping = NoToneMapping
        renderer.toneMappingExposure = 1
        renderer.outputColorSpace = NoColorSpace // or SRGBColorSpace

        renderer.shadowMap.enabled = true
        renderer.shadowMap.type = PCFShadowMap // dont use VSM if need ground: https://github.com/mrdoob/three.js/issues/17473
        // renderer.shadowMap.type = BasicShadowMap // use?  THREE.PCFShadowMap. dont use VSM if need ground: https://github.com/mrdoob/three.js/issues/17473
        renderer.shadowMap.autoUpdate = false

        return upgradeWebGLRenderer.call(renderer, this)
    }

    setSize(width?: number, height?: number, force = false) {
        if (!force &&
            (width ? Math.abs(width - this._renderSize.width) : 0) +
            (height ? Math.abs(height - this._renderSize.height) : 0) < 0.1
        ) return

        if (width) this._renderSize.width = width
        if (height) this._renderSize.height = height
        if (!(this.webglRenderer.xr.enabled && this.webglRenderer.xr.isPresenting)) {
            this._renderer.setSize(this._renderSize.width, this._renderSize.height, false)
            this._renderer.setPixelRatio(this._renderScale)
        }
        this._composer.setPixelRatio(this._renderScale, false)
        this._composer.setSize(this._renderSize.width, this._renderSize.height)

        this.resizeTrackedTargets()

        // console.log('setSize', {...this._renderSize}, this._trackedTargets.length)

        this.dispatchEvent({type: 'resize'})
        this._updated({change: 'size', data: this._renderSize.toArray()})
        this.reset()
        this.uiConfig?.uiRefresh?.(true, 'postFrame', 0)

    }

    // render(scene: RenderScene): void {
    //     const camera = scene.activeCamera
    //     const activeScene = scene.activeScene
    //     if(!camera) return
    //     this._renderer.render(scene.threeScene, camera)
    //     // todo gizmos
    // }

    /**
     * Default value for renderToScreen in {@link render}
     */
    defaultRenderToScreen = true

    render(scene: IScene, renderToScreen?: boolean): void {
        if (this._passesNeedsUpdate) {
            this._refreshPipeline()
            this.refreshPasses()
        }
        for (const pass of this._passes) {
            if (pass.enabled && pass.beforeRender) pass.beforeRender(scene, scene.renderCamera, this)
        }
        this._composer.renderToScreen = renderToScreen ?? this.defaultRenderToScreen
        if (this._renderDepth === 0) this._refreshShadowBudget(scene) // a lookup unless the scene changed or the camera's layers differ
        const outer = this._renderDepth === 0
        const shadowOff = this._renderDepth === 0 ? this._shadowBudgetOff : []
        // whether the shadow maps are drawn in this render (three clears needsUpdate when it draws them), and for which epoch
        let shadowsPending = false, shadowEpoch = 0
        const hidden = this._renderDepth === 0 ? this._shadowBudgetHidden : []
        for (const l of shadowOff) setQuietly(l, 'castShadow', false) // only while rendering, see maxShadowMaps
        for (const l of hidden) setQuietly(l, 'visible', false)
        // false in a render inside a pass of another one: that one updated them
        let updateOnce = false
        this._renderDepth++
        try {
            this.dispatchEvent({type: 'preRender', scene, renderToScreen: this._composer.renderToScreen})
            shadowsPending = outer && this._renderer.shadowMap.needsUpdate
            shadowEpoch = this._shadowEpoch
            updateOnce = this.updateMatricesOnce && scene.matrixWorldAutoUpdate
            if (updateOnce) {
                scene.updateMatrixWorld()
                scene.matrixWorldAutoUpdate = false // for the passes, see updateMatricesOnce
            }
            this._composer.render()
            if (updateOnce) scene.matrixWorldAutoUpdate = true
            this.dispatchEvent({type: 'postRender', scene, renderToScreen: this._composer.renderToScreen})
        } finally {
            if (updateOnce) scene.matrixWorldAutoUpdate = true // a pass threw
            this._renderDepth--
            for (const l of shadowOff) setQuietly(l, 'castShadow', true)
            for (const l of hidden) setQuietly(l, 'visible', true)
        }
        if (shadowsPending && !this._renderer.shadowMap.needsUpdate) this._shadowMapsDrawn(shadowEpoch)
        this._composer.renderToScreen = true
        this._checkShaderErrors()
        if (renderToScreen) {
            this.incRenderToScreen()
        }
        this._dirty = false
    }

    // todo better name
    incRenderToScreen() {
        this._frameCount += 1
        this._totalFrameCount += 1
    }

    onPostFrame = () => {
        for (const pass of this._passes) {
            if (pass.enabled && pass.onPostFrame) pass.onPostFrame?.(this)
        }
    }

    get needsRender(): boolean {
        if (this.renderSize.x < 1 || this.renderSize.y < 1) return false
        this._dirty = this._dirty || this._passes.findIndex(value => getOrCall(value.dirty)) >= 0 // todo: check for enabled passes only.
        return this._dirty
    }

    setDirty(reset = false): void {
        this._dirty = true
        if (reset) this.reset()
        // do NOT call _updated from here.
    }

    reset(): void {
        this._frameCount = 0
        this._dirty = true
        // do NOT call _updated from here.
    }

    /**
     * The scene changed in a way that changes the shadows: every shadow map is drawn again before the next render (a new
     * epoch, see {@link maxShadowMaps}).
     */
    resetShadows(): void {
        this._shadowEpoch++
        this._renderer.shadowMap.needsUpdate = true
    }

    refreshPasses(): void {
        if (!this._passesNeedsUpdate) return
        this._passesNeedsUpdate = false
        const p = []
        for (const passId of this._pipeline) {
            const a = this._passes.find(value => value.passId === passId)
            if (!a) {
                console.warn('Unable to find pass: ', passId)
                continue
            }
            p.push(a)
        }
        [...this._composer.passes].forEach(p1=>this._composer.removePass(p1))
        p.forEach(p1=>this._composer.addPass(p1))
        this._updated({change: 'passRefresh'})
        this.uiConfig?.uiRefresh?.(true, 'postFrame', 1)
    }

    dispose(clear = true): void {
        this._hiddenClock.dispose()
        this._frameQueue.clear()
        super.dispose(clear)
        this._renderer.dispose()
    }

    updateShaderProperties(material: {defines: Record<string, string|number|undefined>, uniforms: {[name: string]: IUniform}}): this {
        if (material.uniforms.currentFrameCount) material.uniforms.currentFrameCount.value = this.frameCount
        if (!this.stableNoise) {
            if (material.uniforms.frameCount) material.uniforms.frameCount.value = this._totalFrameCount
            else console.warn('RenderManager: no uniform: frameCount')
        } else {
            if (material.uniforms.frameCount) material.uniforms.frameCount.value = this.frameCount
            else console.warn('RenderManager: no uniform: frameCount')
        }
        return this
    }

    // region Passes

    registerPass(pass: IPipelinePass, replaceId = true): void {
        if (replaceId) {
            for (const pass1 of [...this._passes]) {
                if (pass.passId === pass1.passId) this.unregisterPass(pass1)
            }
        }
        this._passes.push(pass)
        pass.onRegister?.(this)
        this.rebuildPipeline(false)
        this._updated({change: 'registerPass', pass})
        this.uiConfig?.uiRefresh?.(true, 'postFrame', 1)
    }

    unregisterPass(pass: IPipelinePass): void {
        const i = this._passes.indexOf(pass)
        if (i >= 0) {
            pass.onUnregister?.(this)
            this._passes.splice(i, 1)
            this.rebuildPipeline(false)
            this._updated({change: 'unregisterPass', pass})
            this.uiConfig?.uiRefresh?.(true, 'postFrame', 1)
        }
    }

    // endregion

    // region Getters and Setters

    get frameCount(): number {
        return this._frameCount
    }
    get totalFrameCount(): number {
        return this._totalFrameCount
    }
    resetTotalFrameCount(): void {
        this._totalFrameCount = 0
    }
    set pipeline(value: IPassID[]) {
        this._pipeline = value
        if (this.autoBuildPipeline) {
            console.warn('RenderManager: pipeline changed, but autoBuildPipeline is true. This will not have any effect.')
        }
        this.rebuildPipeline()
    }
    get pipeline(): IPassID[] {
        return this._pipeline
    }
    get composer(): EffectComposer2 {
        return this._composer
    }
    get passes(): IPipelinePass[] {
        return this._passes
    }
    get isWebGL2(): boolean {
        return this._isWebGL2
    }
    get composerTarget(): IRenderTarget {
        return this._composer.renderTarget1
    }
    get composerTarget2(): IRenderTarget {
        return this._composer.renderTarget2
    }

    /**
     * The size set in the three.js renderer.
     * Final size is renderSize * renderScale
     */
    get renderSize(): Vector2 {
        return this._renderSize
    }

    get context(): WebGLRenderingContext {
        return this._context
    }

    /**
     * Same as {@link renderer}
     */
    get webglRenderer(): WebGLRenderer {
        return this._renderer
    }

    get clock() {
        return this._composer.clock
    }

    // endregion

    // region Utils

    /**
     * blit - blits a texture to the screen or another render target.
     * @param destination - destination target, or screen if undefined or null
     * @param source - source Texture
     * @param viewport - viewport and scissor
     * @param material - override material
     * @param clear - clear before blit
     * @param respectColorSpace - does color space conversion when reading and writing to the target
     * @param blending - Note - Set to NormalBlending if transparent is set to false
     * @param transparent
     * @param opacity - opacity of the material, if not set, uses the material's opacity
     * @param blendAlpha - custom blending factor, if set, overrides blending. The material will use CustomBlending with ConstantAlphaFactor and OneMinusConstantAlphaFactor, useful to blend between textures.
     */
    blit(destination: IRenderTarget|undefined|null, {source, viewport, material, clear = true, respectColorSpace = false, blending = NoBlending, transparent = true, opacity, blendAlpha}: RendererBlitOptions = {}): void {
        const copyPass = !respectColorSpace ? this._composer.copyPass : this._composer.copyPass2
        const {renderToScreen, material: oldMaterial, uniforms: oldUniforms, clear: oldClear} = copyPass
        if (material) {
            copyPass.material = material
        }
        const oldTransparent = copyPass.material.transparent
        const oldViewport = !destination ? this._renderer.getViewport(new Vector4()) : destination.viewport.clone()
        const oldScissor = !destination ? this._renderer.getScissor(new Vector4()) : destination.scissor.clone()
        const oldScissorTest = !destination ? this._renderer.getScissorTest() : destination.scissorTest
        const oldAutoClear = this._renderer.autoClear
        const oldTarget = this._renderer.getRenderTarget()
        const oldBlending = copyPass.material.blending
        const oldOpacity = copyPass.material.uniforms.opacity?.value ?? 1
        const oldBlendAlpha = copyPass.material.blendAlpha
        const oldBlendSrc = copyPass.material.blendSrc
        const oldBlendDst = copyPass.material.blendDst
        const oldBlendEquation = copyPass.material.blendEquation

        if (viewport) {
            if (!destination) {
                this._renderer.setViewport(viewport)
                this._renderer.setScissor(viewport)
                this._renderer.setScissorTest(true)
            } else {
                destination.viewport.copy(viewport)
                destination.scissor.copy(viewport)
                destination.scissorTest = true
            }
        }
        this._renderer.autoClear = false
        copyPass.material.blending = !transparent ? NormalBlending : blending
        copyPass.uniforms = copyPass.material.uniforms
        copyPass.renderToScreen = false
        copyPass.clear = clear
        copyPass.material.transparent = transparent
        copyPass.material.needsUpdate = true
        if (copyPass.material.uniforms.opacity && opacity !== undefined) {
            copyPass.material.uniforms.opacity.value = opacity
        }

        if (blendAlpha !== undefined) {
            // blendAlpha is custom blending factor
            copyPass.material.blending = CustomBlending
            copyPass.material.blendSrc = ConstantAlphaFactor
            copyPass.material.blendDst = OneMinusConstantAlphaFactor
            copyPass.material.blendEquation = AddEquation
            copyPass.material.blendAlpha = blendAlpha
        }

        this._renderer.renderWithModes({
            sceneRender: true,
            opaqueRender: true,
            shadowMapRender: false,
            backgroundRender: false,
            transparentRender: true,
            transmissionRender: false,
        }, ()=>{
            copyPass.render(this._renderer, <WebGLRenderTarget>destination || null, {texture: source} as any, 0, false)
        })
        if (copyPass.material.uniforms.opacity && opacity !== undefined) {
            copyPass.material.uniforms.opacity.value = oldOpacity
        }
        copyPass.renderToScreen = renderToScreen
        copyPass.clear = oldClear
        copyPass.material.blending = oldBlending
        copyPass.material.blendSrc = oldBlendSrc
        copyPass.material.blendDst = oldBlendDst
        copyPass.material.blendEquation = oldBlendEquation
        copyPass.material.blendAlpha = oldBlendAlpha
        copyPass.material.transparent = oldTransparent
        copyPass.material = oldMaterial
        copyPass.uniforms = oldUniforms
        this._renderer.autoClear = oldAutoClear
        if (viewport) {
            if (!destination) {
                this._renderer.setViewport(oldViewport)
                this._renderer.setScissor(oldScissor)
                this._renderer.setScissorTest(oldScissorTest)
            } else {
                destination.viewport.copy(oldViewport)
                destination.scissor.copy(oldScissor)
                destination.scissorTest = oldScissorTest
            }
        }
        this._renderer.setRenderTarget(oldTarget) // todo: active cubeface etc
    }

    clearColor({r, g, b, a, target, depth = true, stencil = true, viewport}:
                   {r?: number, g?: number, b?: number, a?: number, target?: IRenderTarget, depth?: boolean, stencil?: boolean, viewport?: Vector4}): void {
        const color = this._renderer.getClearColor(new Color())
        const alpha = this._renderer.getClearAlpha()
        this._renderer.setClearColor(new Color(r ?? color.r, g ?? color.g, b ?? color.b), a ?? alpha)
        const lastTarget = this._renderer.getRenderTarget()
        const activeCubeFace = this._renderer.getActiveCubeFace()
        const activeMipLevel = this._renderer.getActiveMipmapLevel()

        const oldViewport = !target ? this._renderer.getViewport(new Vector4()) : target.viewport.clone()
        const oldScissor = !target ? this._renderer.getScissor(new Vector4()) : target.scissor.clone()
        const oldScissorTest = !target ? this._renderer.getScissorTest() : target.scissorTest
        if (viewport) {
            if (!target) {
                this._renderer.setViewport(viewport)
                this._renderer.setScissor(viewport)
                this._renderer.setScissorTest(true)
            } else {
                target.viewport.copy(viewport)
                target.scissor.copy(viewport)
                target.scissorTest = true
            }
        }

        this._renderer.setRenderTarget((target as WebGLRenderTarget) ?? null)
        this._renderer.clear(true, depth, stencil)
        if (target && typeof target.clear === 'function') {
            // WebGLCubeRenderTarget
            target.clear(this._renderer, true, depth, stencil)
        } else {
            this._renderer.setRenderTarget((target as any as WebGLRenderTarget) ?? null)
            this._renderer.clear(true, depth, stencil)
        }

        if (viewport) {
            if (!target) {
                this._renderer.setViewport(oldViewport)
                this._renderer.setScissor(oldScissor)
                this._renderer.setScissorTest(oldScissorTest)
            } else {
                target.viewport.copy(oldViewport)
                target.scissor.copy(oldScissor)
                target.scissorTest = oldScissorTest
            }
        }

        this._renderer.setRenderTarget(lastTarget, activeCubeFace, activeMipLevel)
        this._renderer.setClearColor(color, alpha)
    }


    /**
     * If target is a `{texture}` / `{textures}` wrapper without framebuffer dimensions,
     * blits the texture to a temporary render target and calls the callback with it.
     * Otherwise returns undefined (caller should proceed with the original target).
     */
    private _withResolvedTarget<T>(target: WebGLRenderTarget|IRenderTarget|{texture?: ITexture, textures?: ITexture[]}, textureIndex: number, fn: (rt: WebGLRenderTarget) => T): T | undefined {
        if ((target as WebGLRenderTarget).width && (target as WebGLRenderTarget).height) return undefined
        const tex = ((target as any).textures?.[textureIndex] ?? (target as any).texture) as ITexture
        if (!tex) throw new Error('RenderManager: target has no texture')
        const w = tex.image?.width || tex.source?.data?.width
        const h = tex.image?.height || tex.source?.data?.height
        const tempTarget = this.getTempTarget(w && h ? {size: {width: w, height: h}, type: tex.type} : {sizeMultiplier: 1, type: tex.type})
        this.blit(tempTarget, {source: tex, clear: true})
        const result = fn(tempTarget as WebGLRenderTarget)
        this.releaseTempTarget(tempTarget)
        return result
    }

    /**
     * Copies a render target to a new/existing canvas element.
     * Also supports `{texture}` or `{textures}` wrappers — these are blitted to a temporary render target first.
     * Note: this will clamp the values to [0, 1] and converts to srgb for float and half-float render targets.
     * @param target
     * @param textureIndex - index of the texture to use in the render target (only in case of multiple render target)
     * @param canvas - optional canvas to render to, if not provided a new canvas will be created.
     */
    renderTargetToCanvas(target: WebGLRenderTarget|IRenderTarget|{texture?: ITexture, textures?: ITexture[]}, textureIndex = 0, canvas?: HTMLCanvasElement): HTMLCanvasElement {
        const resolved = this._withResolvedTarget(target, textureIndex, (rt) => this.renderTargetToCanvas(rt, 0, canvas))
        if (resolved) return resolved

        canvas = canvas ?? document.createElement('canvas')
        const texture = ((target as WebGLRenderTarget).textures?.[textureIndex] ?? (target as WebGLRenderTarget).texture) as ITexture
        canvas.width = (target as WebGLRenderTarget).width
        canvas.height = (target as WebGLRenderTarget).height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Unable to get 2d context')
        const imageData = ctx.createImageData(canvas.width, canvas.height, {colorSpace: ['display-p3', 'srgb'].includes(texture.colorSpace) ? <PredefinedColorSpace>texture.colorSpace : undefined})
        if (texture.type === HalfFloatType || texture.type === FloatType) {
            const buffer = this.renderTargetToBuffer(target as any, textureIndex)
            textureDataToImageData({data: buffer, width: canvas.width, height: canvas.height}, texture.colorSpace, imageData) // this handles converting to srgb
        } else {
            // todo: handle rgbm to srgb conversion?
            this._renderer.readRenderTargetPixels(target as any, 0, 0, canvas.width, canvas.height, imageData.data, undefined, textureIndex)
        }

        ctx.putImageData(imageData, 0, 0)

        return canvas
    }

    /**
     * Converts a render target to a png/jpeg data url string.
     * Note: this will clamp the values to [0, 1] and converts to srgb for float and half-float render targets.
     * @param target
     * @param mimeType
     * @param quality
     * @param textureIndex - index of the texture to use in the render target (only in case of multiple render target)
     */
    renderTargetToDataUrl(target: WebGLRenderTarget|IRenderTarget|{texture?: ITexture, textures?: ITexture[]}, mimeType = 'image/png', quality = 90, textureIndex = 0): string {
        const texture = ((target as any).textures?.[textureIndex] ?? (target as any).texture) as ITexture
        const canvas = this.renderTargetToCanvas(target, textureIndex)

        const string = (texture.flipY ? canvas : canvasFlipY(canvas)).toDataURL(mimeType, quality) // intentionally inverted ternary
        canvas.remove()
        return string
    }

    /**
     * Rend pixels from a render target into a new Uint8Array|Uint16Array|Float32Array buffer
     * @param target - render target to read from
     * @param textureIndex - index of the texture to use in the render target (only in case of multiple render target)
     */
    renderTargetToBuffer(target: WebGLRenderTarget, textureIndex = 0): Uint8Array|Uint16Array|Float32Array {
        const texture = (target.textures?.[textureIndex] ?? target.texture) as ITexture
        const buffer =
            texture.type === HalfFloatType ?
                new Uint16Array(target.width * target.height * 4) :
                texture.type === FloatType ?
                    new Float32Array(target.width * target.height * 4) :
                    new Uint8Array(target.width * target.height * 4)
        this._renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, buffer, undefined, textureIndex)
        return buffer
    }

    /**
     * Exports a render target to a blob. The type is automatically picked from exr to png based on the render target.
     * Also supports `{texture}` or `{textures}` wrappers — these are blitted to a temporary color render target for export.
     * @param target - render target to export, or a `{texture}` / `{textures}` wrapper
     * @param mimeType - mime type to use.
     * If auto (default), then it will be picked based on the render target type.
     * @param textureIndex - index of the texture to use in the render target (only in case of multiple render target)
     */
    exportRenderTarget(target: WebGLRenderTarget | IRenderTarget | {texture?: ITexture, textures?: ITexture[]}, mimeType = 'auto', textureIndex = 0): BlobExt {
        const resolved = this._withResolvedTarget(target, textureIndex, (rt) => this.exportRenderTarget(rt, mimeType, 0))
        if (resolved) return resolved
        const rt = target as WebGLRenderTarget
        const hdrFormats = ['image/x-exr']
        const texture = (rt.textures?.[textureIndex] ?? rt.texture) as ITexture
        let hdr = texture.type === HalfFloatType || texture.type === FloatType
        if (mimeType === 'auto') {
            mimeType = hdr ? 'image/x-exr' : 'image/png'
        }
        if (!hdrFormats.includes(mimeType)) hdr = false
        let buffer: ArrayBuffer
        if (!hdr) {
            const url = this.renderTargetToDataUrl(rt, mimeType === 'auto' ? undefined : mimeType, 90, textureIndex)
            buffer = base64ToArrayBuffer(url.split(',')[1]) as ArrayBuffer
            mimeType = url.split(';')[0].split(':')[1]
        } else {
            if (mimeType !== 'image/x-exr') {
                console.warn('RenderManager: mimeType ', mimeType, ' is not supported for HDR. Using EXR instead')
                mimeType = 'image/x-exr'
            }
            const exporter = new EXRExporter2()
            buffer = exporter.parse(this._renderer, rt, {textureIndex}).buffer as ArrayBuffer
        }
        const b = new Blob([buffer], {type: mimeType}) as BlobExt
        b.ext = mimeType === 'image/x-exr' ? 'exr' : mimeType.split('/')[1]
        b.__buffer = buffer
        return b
    }

    // endregion


    // region Events Dispatch

    uiConfig?: UiObjectConfig
    private _updated(data?: IRenderManagerUpdateEvent) {
        this.dispatchEvent({...data, type: 'update'})
    }

    // endregion

    protected _createTargetClass(clazz: Class<WebGLRenderTarget>, size: number[], options: RenderTargetOptions): IRenderTarget {
        const processNewTarget = this._processNewTarget
        const disposeTarget = this.disposeTarget.bind(this)
        return new class RenderTarget extends clazz implements IRenderTarget {
            isTemporary?: boolean
            sizeMultiplier?: number
            uuid: string
            readonly assetType = 'renderTarget'
            name = 'RenderTarget'
            // texture: ValOrArr<Texture&{_target: IRenderTarget}>
            declare textures: ITexture[]
            get texture(): ITexture {
                return this.textures[0]
            }
            set texture(value: ITexture) {
                this.textures[0] = value
            }

            constructor(public readonly renderManager: IRenderManager, ...ps: any[]) {
                super(...ps)
                this.uuid = generateUUID()
                const ops = ps[ps.length - 1] as RenderTargetOptions
                const colorSpace = ops?.colorSpace
                this._initTexture(colorSpace)
            }

            private _initTexture(colorSpace?: ColorSpace) {
                const init = (t: ITexture)=>{
                    if (colorSpace !== undefined) t.colorSpace = colorSpace
                    if (!t.userData) t.userData = {}
                    t._target = this
                    ;(t as any).toJSON = () => ({ // todo use readRenderTargetPixels as data url or data buffer.
                        isRenderTargetTexture: true,
                    }) // so that it doesn't get serialized
                }
                if (Array.isArray(this.textures) && this.textures.length > 1) {
                    this.textures.forEach(init)
                } else {
                    init(this.texture)
                }
            }

            setSize(w: number, h: number, depth?: number) {
                super.setSize(Math.floor(w), Math.floor(h), depth)
                // console.log('setSize', w, h, depth)
                return this
            }

            clone(trackTarget = true): any {
                if (this.isTemporary) throw 'Cloning temporary render targets not supported' // todo why?
                if (Array.isArray(this.texture)) throw 'Cloning multiple render targets not supported'
                // Note: todo: webgl render target.clone messes up the texture, by not copying isRenderTargetTexture prop and maybe some other stuff. So its better to just create a new one
                // const cloned = super.clone() as IRenderTarget
                const cloned = new (this.constructor as Class<typeof this>)(this.renderManager)
                cloned.copy(this as any)
                cloned._initTexture((Array.isArray(this.texture) ? this.texture[0] : this.texture)?.colorSpace)
                const tex = cloned.texture
                if (Array.isArray(tex)) tex.forEach(t => t.isRenderTargetTexture = true)
                else tex.isRenderTargetTexture = true
                return processNewTarget(cloned, this.sizeMultiplier || 1, trackTarget)
            }

            // copy(source: IRenderTarget|RenderTarget): this {
            //     super.copy(source as any)
            //     return this
            // }

            // untrack needs to be false by default: three.js calls dispose() in setSize(), so a resize would untrack the target
            dispose(untrack = false) {
                if (untrack === true) disposeTarget(this, true)
                else super.dispose()
            }

            // required for uiconfig.js. see UiConfigMethods.getValue
            // eslint-disable-next-line @typescript-eslint/naming-convention
            _ui_isPrimitive = true

        }(this, ...size, options)
    }

    static ShaderChunk = ShaderChunk
    static ShaderLib = ShaderLib

    /**
     * @deprecated use renderScale instead
     */
    get displayCanvasScaling() {
        console.error('displayCanvasScaling is deprecated, use renderScale instead')
        return this.renderScale
    }
    /**
     * @deprecated use renderScale instead
     */
    set displayCanvasScaling(value) {
        console.error('displayCanvasScaling is deprecated, use renderScale instead')
        this.renderScale = value
    }

}

/**
 * Sets `castShadow` or `visible` for the shadow budget without side effects. On threepipe's lights `castShadow` is an
 * `@onChange3('setDirty')` accessor, and calling `setDirty` on every render would mark the scene dirty, reset progressive
 * rendering and recompute the budget each frame; so the value is set where such an accessor keeps it (`_oc_<key>`,
 * ts-browser-helpers' `onChange`). Otherwise it's a plain property.
 */
/** One shadow budget of {@link RenderManager}, for one layers mask of the render camera */
interface ShadowBudget {
    off: Light[] // the lights whose shadows are off while rendering
    on: Light[] // the lights that cast shadows
    hidden: Light[] // group members other than the first, when their group is off
    limit: number // maxShadowMaps it was made with
    count: number // the shadow-casting lights
    spotMaps: number // the spot light maps (always sampled)
    casters: string // the layers masks of the casters the camera sees: maps drawn with another key have other shadows
}

function setQuietly(light: Light, key: 'castShadow' | 'visible', value: boolean) {
    if ('_oc_' + key in light) (light as any)['_oc_' + key] = value
    else light[key] = value
}
