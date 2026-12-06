import {Vector2} from 'three'
import {getOrCall, onChange2} from 'ts-browser-helpers'
import {uiButton, uiConfig, uiMonitor, UiObjectConfig, uiSlider} from 'uiconfig.js'
import {UiTags} from '../ui/uiconfig'
import type {IScene} from '../core'
import type {IRenderManagerEventMap, IRenderManagerOptions, IRenderManagerUpdateEvent} from '../core/IRenderer'
import {IPassID, IPipelinePass, sortPasses} from '../postprocessing'
import {HiddenPageClock} from './HiddenPageClock'
import {RenderTargetManager} from './RenderTargetManager'

/**
 * What every render manager has, whatever renders the frames: the render size and scale, the frame counts and the
 * dirty flag, the animation loop, and the list of pipeline passes sorted by their dependencies.
 *
 * {@link RenderManager} renders with three.js `WebGLRenderer` and an effect composer, {@link WebGPURenderManager} with
 * `WebGPURenderer`. A subclass creates its renderer and implements {@link render}, {@link resetShadows},
 * {@link refreshPasses} and {@link _setRendererSize}.
 */
export abstract class BaseRenderManager<TE extends IRenderManagerEventMap = IRenderManagerEventMap> extends RenderTargetManager<IRenderManagerEventMap&TE> {

    abstract get renderer(): unknown

    /**
     * Renders the scene, to the screen when `renderToScreen` is true (default: {@link defaultRenderToScreen}).
     */
    abstract render(scene: IScene, renderToScreen?: boolean): void

    /**
     * Shadow maps are drawn again in the next frame.
     */
    abstract resetShadows(): void

    /**
     * Puts the passes of {@link pipeline} into the renderer. Called from {@link render} after the passes changed.
     */
    abstract refreshPasses(): void

    /**
     * Sets the size and pixel ratio of the renderer (called by {@link setSize}).
     */
    protected abstract _setRendererSize(width: number, height: number, pixelRatio: number): void

    // region Size

    @uiMonitor('Render Size')
    protected readonly _renderSize: Vector2
    protected _renderScale: number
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

    /**
     * The size set in the three.js renderer.
     * Final size is renderSize * renderScale
     */
    get renderSize(): Vector2 {
        return this._renderSize
    }

    setSize(width?: number, height?: number, force = false) {
        if (!force &&
            (width ? Math.abs(width - this._renderSize.width) : 0) +
            (height ? Math.abs(height - this._renderSize.height) : 0) < 0.1
        ) return

        if (width) this._renderSize.width = width
        if (height) this._renderSize.height = height
        this._setRendererSize(this._renderSize.width, this._renderSize.height, this._renderScale)

        this.resizeTrackedTargets()

        this.dispatchEvent({type: 'resize'})
        this._updated({change: 'size', data: this._renderSize.toArray()})
        this.reset()
        this.uiConfig?.uiRefresh?.(true, 'postFrame', 0)
    }

    // endregion

    constructor({canvas, renderScale = 1}: IRenderManagerOptions) {
        super()
        this.animationLoop = this.animationLoop.bind(this)
        this._hiddenClock = new HiddenPageClock(time => {
            if (!this._isPresentingXR()) this.animationLoop(time)
        })
        this._renderSize = new Vector2(canvas.clientWidth, canvas.clientHeight)
        this._renderScale = renderScale
    }

    // region Frames

    /**
     * Default value for renderToScreen in {@link render}
     */
    defaultRenderToScreen = true

    public frameWaitTime = 0 // time to wait before next frame // used by canvas recorder //todo/

    protected _dirty = true
    protected _frameCount = 0
    protected _totalFrameCount = 0
    private _lastTime = 0

    animationLoop(time: number, frame?: XRFrame) {
        // while the page is hidden two clocks can bring frames (the worker of keepRenderingWhenHidden, and a late
        // requestAnimationFrame, whose time is when its frame began): a time older than the last frame does not step back
        const deltaTime = Math.max(0, time - this._lastTime)
        this._lastTime = Math.max(time, this._lastTime)
        this.frameWaitTime -= deltaTime
        if (this.frameWaitTime > 0) return
        this.frameWaitTime = 0
        // the event's renderer is typed as the WebGL one; WebGPURenderManager sends its WebGPURenderer
        this.dispatchEvent({type: 'animationLoop', deltaTime, time, renderer: this.renderer as any, xrFrame: frame})
    }

    /** Frames while the page is hidden, for {@link keepRenderingWhenHidden} */
    private _hiddenClock: HiddenPageClock

    /** Whether a WebXR session drives the frames (then the clock of {@link keepRenderingWhenHidden} does not) */
    protected _isPresentingXR(): boolean {
        return false
    }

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

    // todo better name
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
     * Called by the viewer when lights or the scene change, for a renderer that limits the number of shadow maps
     * ({@link RenderManager.maxShadowMaps}).
     */
    shadowBudgetNeedsUpdate(): void {
        return
    }

    get frameCount(): number {
        return this._frameCount
    }
    get totalFrameCount(): number {
        return this._totalFrameCount
    }
    resetTotalFrameCount(): void {
        this._totalFrameCount = 0
    }

    // endregion

    // region Passes

    @uiConfig(undefined, {label: 'Passes', tags: [UiTags.Advanced], order: 1000})
    protected _passes: IPipelinePass[] = []
    protected _pipeline: IPassID[] = []
    protected _passesNeedsUpdate = true

    /**
     * Set autoBuildPipeline = false to be able to set the pipeline manually.
     */
    @onChange2(BaseRenderManager.prototype.rebuildPipeline)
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
    protected _refreshPipeline(): IPassID[] {
        if (!this.autoBuildPipeline) return this._pipeline
        const ps = this._passes
        try {
            this._pipeline = sortPasses(ps)
        } catch (e) {
            console.error('RenderManager: Unable to sort rendering passes', e)
        }
        return this._pipeline
    }

    registerPass(pass: IPipelinePass, replaceId = true): void {
        if (replaceId) {
            for (const pass1 of [...this._passes]) {
                if (pass.passId === pass1.passId) this.unregisterPass(pass1)
            }
        }
        this._passes.push(pass)
        pass.onRegister?.(this as any)
        this.rebuildPipeline(false)
        this._updated({change: 'registerPass', pass})
        this.uiConfig?.uiRefresh?.(true, 'postFrame', 1)
    }

    unregisterPass(pass: IPipelinePass): void {
        const i = this._passes.indexOf(pass)
        if (i >= 0) {
            pass.onUnregister?.(this as any)
            this._passes.splice(i, 1)
            this.rebuildPipeline(false)
            this._updated({change: 'unregisterPass', pass})
            this.uiConfig?.uiRefresh?.(true, 'postFrame', 1)
        }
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
    get passes(): IPipelinePass[] {
        return this._passes
    }

    // endregion

    dispose(clear = true): void {
        this._hiddenClock.dispose()
        super.dispose(clear)
    }

    uiConfig?: UiObjectConfig
    protected _updated(data?: IRenderManagerUpdateEvent) {
        this.dispatchEvent({...data, type: 'update'})
    }

}
