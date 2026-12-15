import {IRenderTarget, RenderManager} from '../rendering'
import {HalfFloatType, LinearFilter, NoColorSpace, RGBM16ColorSpace, UnsignedByteType} from 'three'
import {IRenderManagerOptions, IScene} from '../core'
import {ExtendedRenderPass, ScreenPass, TViewerScreenShader, WidgetStagePass} from '../postprocessing'
import {uiFolderContainer, UiObjectConfig, uiToggle} from 'uiconfig.js'
import {MaterialExtension} from '../materials'
import {onChange2, onChange3, serialize} from 'ts-browser-helpers'
import {IRenderManagerEventMap} from '../core/IRenderer'

export interface ViewerRenderManagerOptions extends IRenderManagerOptions {
    rgbm?: boolean,
    msaa?: boolean | number,
    depthBuffer?: boolean,
    stencilBuffer?: boolean,
    zPrepass?: boolean,
    screenShader?: TViewerScreenShader
    maxHDRIntensity?: number
    /**
     * Draw the helper widgets in their own pass after tone mapping, see {@link ViewerRenderManager.widgetStage}.
     * @default true
     */
    widgetStage?: boolean
}

export interface ViewerRenderManagerEventMap extends IRenderManagerEventMap{
    gbufferUnpackExtensionChanged: {
        key: string;
        value: any;
        oldValue: any;
        // target: TTarget;
    }
}

@uiFolderContainer('Render Manager')
export class ViewerRenderManager extends RenderManager<ViewerRenderManagerEventMap> {
    readonly rgbm: boolean
    readonly msaa: boolean | number
    readonly depthBuffer: boolean
    readonly zPrepass: boolean
    readonly maxHDRIntensity: number
    readonly renderPass: ExtendedRenderPass
    readonly screenPass: ScreenPass
    /** The pass of the widget stage, see {@link widgetStage} */
    readonly widgetPass: WidgetStagePass
    declare uiConfig: UiObjectConfig

    /**
     * Widget stage (on by default): the helper widgets (selection box, transform and pivot gizmos, light and camera
     * helpers and icons: objects with `isWidget` or `assetType` `'widget'`, with their children) and the objects with
     * `userData.widgetStage` set to `true` are drawn in their own pass ({@link widgetPass}, `'widgets'`) after the
     * scene, not tone mapped, with MSAA, depth tested against the depth of the scene (the GBuffer's when there is one),
     * and composited by the {@link screenPass} after tone mapping, over every layer composited after it (like gaussian
     * splats). They are not in the render pass, the GBuffer, the depth and normal passes or the shadow maps, and the
     * progressive jitter (SSAAPlugin) does not move them. Their GBuffer flags (`userData.renderToFlags`) are not needed
     * then.
     *
     * `false`: the widgets are drawn as other objects in the render pass, as before (their tone mapping is then turned
     * off with the GBuffer flags, `userData.renderToFlags`).
     *
     * Needs WebGL2 and a screen shader with `#glMarker` (the default); without them it stays off.
     * See {@link WidgetStagePass}.
     */
    @serialize()
    @uiToggle('Widget Stage')
    @onChange2(ViewerRenderManager.prototype._widgetStageChanged)
        widgetStage = true

    private _widgetStageChanged() {
        const pass = this.widgetPass
        if (!pass) return // while constructing
        const on = this.widgetStage && this.isWebGL2 && WidgetStagePass.CanComposite(this.screenPass.material.fragmentShader)
        if (pass.enabled === on) return
        pass.enabled = on
        if (!on) pass.disposeTargets()
        this.shadowBudgetNeedsUpdate() // the objects of the stage are not casters in the render with the stage on
        pass.screenExtension.__setDirty?.()
        this.screenPass.setDirty()
        this.rebuildPipeline() // and sets the viewer dirty
    }

    static DEFAULT_MSAA_SAMPLES = 4

    constructor({rgbm = true, msaa = false, depthBuffer = true, stencilBuffer = false, ...options}: ViewerRenderManagerOptions) {
        super({
            ...options,
            targetOptions: {
                samples: 0,
                // samples: msaa ? typeof msaa !== 'number' ? ViewerRenderManager.DEFAULT_MSAA_SAMPLES : msaa : 0,
                colorSpace: rgbm ? RGBM16ColorSpace : NoColorSpace,
                type: rgbm ? UnsignedByteType : HalfFloatType,
                depthBuffer: depthBuffer,
                stencilBuffer: stencilBuffer,
                generateMipmaps: /* msaa ? true : */false, // todo: hack for now, fix blurTransmissionTarget in ExtendedRenderPass
                minFilter: /* msaa ? LinearMipMapLinearFilter : */LinearFilter, // todo: hack for now, fix blurTransmissionTarget in ExtendedRenderPass
            },
        })
        this.rgbm = rgbm
        this.msaa = msaa && this.isWebGL2
        this.depthBuffer = depthBuffer
        this.zPrepass = options.zPrepass || false
        this.maxHDRIntensity = options.maxHDRIntensity ?? (rgbm ? 16 : 72)

        let doTransmissionFix = true // const for debugging, todo could be made into a static prop maybe?
        if (!this._renderer.userData) {
            doTransmissionFix = false
            this._renderer.userData = {__isIWebGLRenderer: true}
        }
        this._renderer.userData.renderTransmissionPass = !doTransmissionFix // hack. used in WebGLRenderer.js

        this.renderPass = new ExtendedRenderPass(this)
        this.screenPass = new ScreenPass(options.screenShader || '')
        this.widgetPass = new WidgetStagePass(this)
        this.widgetPass.enabled = false
        this.renderPass.onSceneDepth = (renderer, target) => this.widgetPass.sceneDepth(renderer, target)
        this.screenPass.material.registerMaterialExtensions([this.widgetPass.screenExtension])
        this.registerPass(this.renderPass)
        this.registerPass(this.screenPass)
        this.registerPass(this.widgetPass)
        if (options.widgetStage !== undefined) this.widgetStage = options.widgetStage
        this._widgetStageChanged()
    }

    /**
     * Reference to the gbuffer target, if it exists. This can be set by plugins like {@link DepthBufferPlugin}, {@link GBufferPlugin}
     */
    gbufferTarget: IRenderTarget | undefined
    /**
     * The extension that can be used to upload and unpack the values in gbuffer target(s), if it exists. This can be set by plugins like {@link DepthBufferPlugin}, {@link GBufferPlugin}
     * Note: this should not be changed after set by some plugin.
     */
    @onChange3(ViewerRenderManager.prototype._gbufferUnpackExtensionChanged)
        gbufferUnpackExtension: MaterialExtension | undefined

    private _gbufferUnpackExtensionChanged(params: any) {
        this.dispatchEvent({type: 'gbufferUnpackExtensionChanged', ...params})
    }

    render(scene: IScene, renderToScreen?: boolean): void {
        const cbf = this.screenPass.clipBackgroundForce
        if (this.rgbm) {
            const val = !scene.background && !scene.backgroundColor
            if (val !== cbf) this.screenPass.clipBackgroundForce = val
        }
        // the objects of the widget stage are on their own layer only while rendering
        this.widgetPass.beginRender(scene)
        try {
            super.render(scene, renderToScreen)
        } finally {
            this.widgetPass.endRender()
        }
    }

    dispose(clear = true): void {
        this.widgetPass.dispose()
        super.dispose(clear)
    }
}
