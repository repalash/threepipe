import {
    ACESFilmicToneMapping,
    AgXToneMapping,
    CineonToneMapping,
    Light,
    LightShadow,
    LinearToneMapping,
    NeutralToneMapping,
    NoToneMapping,
    PCFShadowMap,
    ReinhardToneMapping,
    SRGBColorSpace,
    ToneMapping,
} from 'three'
import type {WebGPURenderer} from 'three/webgpu'
import {serializable, serialize} from 'ts-browser-helpers'
import {uiDropdown, uiFolderContainer, uiMonitor, uiSlider} from 'uiconfig.js'
import {BaseRenderManager} from '../BaseRenderManager'
import type {IRenderManagerOptions} from '../../core/IRenderer'
import {AmbientLight2, DirectionalLight2, HemisphereLight2, PointLight2, RectAreaLight2, SpotLight2} from '../../core'
import type {IScene, ITexture} from '../../core'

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
 * Not supported yet: pipeline passes (the effect composer and GLSL passes, and the plugins that register them), material
 * extensions (`onBeforeCompile`), `blit`, `clearColor` and render target readback.
 *
 * Use with `new ThreeViewer({..., renderer: 'webgpu'})`.
 */
@serializable('WebGPURenderManager')
@uiFolderContainer('Render Manager (WebGPU)')
export class WebGPURenderManager extends BaseRenderManager {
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

    @serialize()
    @uiDropdown('Tone Mapping', [
        ['None', NoToneMapping], ['Linear', LinearToneMapping], ['Reinhard', ReinhardToneMapping], ['Cineon', CineonToneMapping],
        ['ACES Filmic', ACESFilmicToneMapping], ['AgX', AgXToneMapping], ['Neutral', NeutralToneMapping],
    ].map(([label, value]) => ({label: label as string, value})))
        toneMapping: ToneMapping = ACESFilmicToneMapping

    @serialize()
    @uiSlider('Exposure', [0, 4], 0.01)
        toneMappingExposure = 1

    protected _renderer: WebGPURenderer | undefined
    private _shadowsNeedUpdate = true
    private _warnedPasses = new Set<string>()

    constructor(options: WebGPURenderManagerOptions) {
        super(options)
        const {canvas, alpha = true, powerPreference, forceWebGL = false, antialias = false} = options
        this.ready = this._initRenderer({
            canvas, alpha, forceWebGL, antialias,
            powerPreference: powerPreference === 'default' ? undefined : powerPreference, // WebGL 'default' has no GPUPowerPreference equivalent
        })
    }

    protected async _initRenderer(parameters: WebGPURendererParameters) {
        const three = await import('three/webgpu')
        const renderer = new three.WebGPURenderer(parameters)
        await renderer.init()
        this._renderer = renderer
        this._backendName = (renderer.backend as any).isWebGPUBackend ? 'WebGPU' : 'WebGL 2 (fallback)'

        this._setRendererSize(this._renderSize.width, this._renderSize.height, this._renderScale)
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
        const library = renderer.library as any // the types take a light instance, three.js passes the class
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

    protected _setRendererSize(width: number, height: number, pixelRatio: number) {
        if (!this._renderer) return // set in _initRenderer
        this._renderer.setSize(width, height, false)
        this._renderer.setPixelRatio(pixelRatio)
    }

    protected _isPresentingXR(): boolean {
        return this._renderer?.xr.isPresenting ?? false
    }

    get needsRender(): boolean {
        return !!this._renderer && super.needsRender
    }

    render(scene: IScene, renderToScreen?: boolean): void {
        const renderer = this._renderer
        if (!renderer) return
        if (this._passesNeedsUpdate) {
            this._refreshPipeline()
            this.refreshPasses()
        }
        renderToScreen = renderToScreen ?? this.defaultRenderToScreen

        this.dispatchEvent({type: 'preRender', scene, renderToScreen})

        renderer.toneMapping = this.toneMapping
        renderer.toneMappingExposure = this.toneMappingExposure
        if (this._shadowsNeedUpdate) this._updateShadows(scene)

        renderer.setRenderTarget(null)
        renderer.render(scene, scene.renderCamera)

        this.dispatchEvent({type: 'postRender', scene, renderToScreen})
        if (renderToScreen) this.incRenderToScreen()
        this._dirty = false
    }

    resetShadows(): void {
        this._shadowsNeedUpdate = true
    }

    /**
     * WebGPURenderer updates shadows per light (`light.shadow.autoUpdate` / `needsUpdate`), there is no renderer wide
     * `shadowMap.needsUpdate` like in WebGLRenderer.
     */
    protected _updateShadows(scene: IScene) {
        scene.traverse((o) => {
            const light = o as Light & {shadow?: LightShadow}
            if (!light.isLight || !light.castShadow || !light.shadow) return
            light.shadow.autoUpdate = false
            light.shadow.needsUpdate = true
        })
        this._shadowsNeedUpdate = false
    }

    /**
     * Pipeline passes are not rendered yet: each enabled pass is named once in a warning.
     */
    refreshPasses(): void {
        this._passesNeedsUpdate = false
        for (const pass of this._passes) {
            if (!pass.enabled || this._warnedPasses.has(pass.passId)) continue
            this._warnedPasses.add(pass.passId)
            console.warn(`WebGPURenderManager: pipeline passes are not supported yet, pass "${pass.passId}" is not rendered.`)
        }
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
}
