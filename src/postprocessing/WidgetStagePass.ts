import {
    AlwaysDepth,
    Camera,
    Color,
    DataTexture,
    DepthFormat,
    DepthStencilFormat,
    IUniform,
    LinearFilter,
    NoBlending,
    Object3D,
    OrthographicCamera,
    PerspectiveCamera,
    RGBAFormat,
    ShaderMaterial,
    SRGBColorSpace,
    Texture,
    UnsignedByteType,
    UnsignedInt248Type,
    UnsignedIntType,
    WebGLRenderTarget,
} from 'three'
import {FullScreenQuad, Pass} from 'three/examples/jsm/postprocessing/Pass.js'
import {IPassID, IPipelinePass} from './Pass'
import type {GBufferRenderPass} from './GBufferRenderPass'
import {UiObjectConfig} from 'uiconfig.js'
import {getOrCall} from 'ts-browser-helpers'
import type {ICamera, IObject3D, IRenderManager, IScene, IWebGLRenderer} from '../core'
import type {MaterialExtension} from '../materials'
import type {IRenderTarget} from '../rendering'
import type {ViewerRenderManager} from '../viewer'
import {shaderReplaceString} from '../utils'

type StageTarget = WebGLRenderTarget & IRenderTarget

/**
 * Widget stage: draws the helper widgets (and the objects that opt in) in their own pass, after the scene, into a
 * multisampled target that the {@link ScreenPass} composites after tone mapping. Made and registered by
 * {@link ViewerRenderManager}, turned on and off with {@link ViewerRenderManager.widgetStage} (on by default).
 *
 * What is drawn: the widgets (objects with `isWidget` or `assetType` `'widget'`) and all their children, and any
 * object (with its children) with `userData.widgetStage` set to `true`. `userData.widgetStage: false` keeps an object
 * and its children out of the stage, also inside a widget. During {@link ViewerRenderManager.render} (and only then)
 * these objects are on their own camera layer ({@link LAYER}), so the render pass, the GBuffer, depth and normal passes,
 * the shadow maps and every other pass that draws with the render camera's layers leave them out. Outside the render
 * the layers are as the user set them: raycasting, picking, the UI and exports see the scene as it is.
 *
 * How it is drawn:
 * - into an RGBA8 target with {@link SAMPLES} MSAA samples (sRGB storage, linear blending, premultiplied alpha: cleared
 *   to 0 and blended with each material's alpha), the size of the composer target;
 * - depth tested against the depth of the scene: the depth of the primary GBuffer (`renderManager.gbufferTarget`,
 *   GBufferPlugin or DepthBufferPlugin), or, without one, the depth that the render pass drew. A multisampled target
 *   cannot attach that depth (single sampled), so the depth is copied (blit) into a depth texture and written into the
 *   target's own depth with a full screen quad before the widgets are drawn. Widgets with `depthTest: false` (gizmos,
 *   icons) stay on top; widgets behind a mesh are hidden, as before;
 * - with the render camera without the jitter of SSAAPlugin (the camera's own view offset is kept, see
 *   `userData.__viewBeforeJitter`), not tone mapped, not in the progressive accumulation;
 * - only when needed: in the first frame after the viewer is set dirty (`renderManager.frameCount` 0), and when the
 *   camera, its projection (without the jitter) or the size changes. The progressive frames reuse it.
 *
 * The {@link screenExtension} (priority {@link SCREEN_PRIORITY}, after tone mapping at -100 and a splat composite at
 * -100.5, before outlines) composites it over the scene, `out = widget + (1 - widget.a) * scene`, so the widgets are
 * drawn over every layer that is composited after tone mapping. The alpha is composited after the background clip of
 * the screen pass, so widgets show over a transparent background.
 *
 * Lights that the render camera sees light the stage too (their layers get {@link LAYER} for the render). Transmissive
 * objects (`transmission` above 0) are not drawn in the stage, and the objects in it cast no shadows into the scene.
 *
 * Needs WebGL2 and a screen shader with `#glMarker` (the default one), else the widgets are drawn in the render pass.
 * @category Render Pipeline
 */
export class WidgetStagePass extends Pass implements IPipelinePass<'widgets'> {
    readonly passId = 'widgets'
    readonly isWidgetStagePass = true
    after: IPassID[] = ['render', 'progressive']
    before: IPassID[] = ['screen']
    required: IPassID[] = ['render', 'screen']

    /**
     * The camera layer of the objects of the stage during a render (`Layers` channel, 0 to 31).
     * Other layers in use: 29 (GPUPickingPlugin), 30 (transmission back faces).
     */
    static LAYER = 31

    /** MSAA samples of the target. The progressive jitter does not anti-alias the stage. */
    static SAMPLES = 4

    /** The priority of {@link screenExtension} in the screen pass */
    static SCREEN_PRIORITY = -100.75

    /** How many times the stage was drawn, for debugging and tests */
    drawCount = 0

    /** In the Passes folder of the render manager: the toggle is {@link ViewerRenderManager.widgetStage} */
    uiConfig: UiObjectConfig = {
        type: 'folder',
        label: 'Widget Stage Pass',
        children: [{
            type: 'checkbox',
            label: 'Enabled',
            property: [this.renderManager, 'widgetStage'],
        }],
    }

    private _target?: StageTarget
    private _depthCopy?: StageTarget
    private _depthQuad?: FullScreenQuad
    private _hasContent = false
    private _drawThisFrame = false
    private _depthCopied = false
    private _scene?: IScene
    private _camera?: ICamera
    private _gbuffer?: WebGLRenderTarget

    // what the target was drawn with: the camera, its world matrix and projection (without the jitter), the size
    private _keyCamera = ''
    private readonly _key = new Float64Array(34)

    // the layers of the objects moved during a render (beginRender / endRender)
    private _renderDepth = 0
    // the render camera whose mask left out the stage layer during a render, and its mask
    private _camera0?: Camera
    private _cameraMask0 = 0
    private readonly _moved: Object3D[] = []
    private readonly _movedMasks: number[] = []
    private _drawables = 0

    private readonly _uniform: IUniform<Texture | null> = {value: null}
    private _compiledActive = false

    constructor(readonly renderManager: ViewerRenderManager) {
        super()
        this.needsSwap = false
    }

    /** The number of objects of the stage that can draw (meshes, lines, points, sprites) in the current render */
    get objectCount() {
        return this._drawables
    }

    /**
     * The composited texture: the target when it has something drawn, else a transparent 1x1 texture.
     */
    get texture(): Texture {
        return this._hasContent && this._target ? this._target.texture : WidgetStagePass._emptyTexture
    }

    /** The multisampled target of the stage, made when an object is first drawn. */
    get target(): StageTarget | undefined {
        return this._target
    }

    // region layers

    /**
     * Moves the objects of the stage to {@link LAYER} for a render, called by {@link ViewerRenderManager.render} before it
     * renders (every call must be followed by {@link endRender}). Only the outer render moves them. An object that the
     * render camera does not see (its layers) gets no layer at all, so it stays undrawn. The lights the camera sees get
     * {@link LAYER} too, to light the stage.
     */
    beginRender(scene: IScene) {
        if (this._renderDepth++ > 0) return
        this._drawables = 0
        // in WebXR the widgets are drawn in the render pass, as with the stage off (the stage draws one view)
        if (!this.enabled || this.renderManager.renderer?.xr?.isPresenting) return
        const camera = scene.renderCamera as Camera | undefined
        const cameraMask = camera ? camera.layers.mask : 1
        this._collect(scene, false, cameraMask)
        // a camera that sees every layer (layers.enableAll()) would still draw the widgets in the render pass: the stage
        // layer is left out of its mask during the render (the pass draws with only that layer)
        const bit = 1 << WidgetStagePass.LAYER
        if (camera && (cameraMask & bit) !== 0) {
            this._camera0 = camera
            this._cameraMask0 = cameraMask
            camera.layers.mask = cameraMask & ~bit
        }
    }

    /** Puts back the layers that {@link beginRender} changed */
    endRender() {
        if (--this._renderDepth > 0) return
        this._renderDepth = 0
        const moved = this._moved, masks = this._movedMasks
        for (let i = 0; i < moved.length; i++) moved[i].layers.mask = masks[i]
        moved.length = 0
        masks.length = 0
        if (this._camera0) {
            this._camera0.layers.mask = this._cameraMask0
            this._camera0 = undefined
        }
    }

    /**
     * Sorts the scene into the stage. Hidden objects are sorted too: a widget can show some of its parts during the render
     * (`TransformControlsGizmo` shows the handles of its mode in `updateMatrixWorld`), after this.
     */
    private _collect(o: Object3D, inStage: boolean, cameraMask: number) {
        const own = o.userData?.widgetStage
        if (own === true || own === false) inStage = own
        else if (!inStage && ((o as IObject3D).isWidget || (o as IObject3D).assetType === 'widget')) inStage = true
        const bit = 1 << WidgetStagePass.LAYER
        const mask = o.layers.mask
        if ((o as any).isLight) {
            // lights stay where they are, and light the stage too
            if ((mask & cameraMask) !== 0 && (mask & bit) === 0) this._move(o, mask | bit)
        } else if (inStage && !(o as Camera).isCamera) {
            const seen = (mask & cameraMask) !== 0
            if (mask !== bit) this._move(o, seen ? bit : 0)
            if ((seen || mask === bit) && ((o as any).isMesh || (o as any).isLine || (o as any).isPoints || (o as any).isSprite)) this._drawables++
        }
        for (const child of o.children) this._collect(child, inStage, cameraMask)
    }

    private _move(o: Object3D, mask: number) {
        this._moved.push(o)
        this._movedMasks.push(o.layers.mask)
        o.layers.mask = mask
    }

    // endregion

    // region pass

    beforeRender(scene: IScene, camera: ICamera, renderManager: IRenderManager): void {
        this._scene = scene
        this._camera = camera
        this._depthCopied = false
        this._gbuffer = this._drawnGBuffer(renderManager as ViewerRenderManager)
        if (!this.enabled) {
            this._drawThisFrame = false
            return
        }
        if (this._drawables === 0) { // nothing to draw: clear the target once
            this._drawThisFrame = this._hasContent
            return
        }
        const composer = renderManager.composerTarget
        const changed = this._updateKey(camera, composer.width, composer.height)
        this._drawThisFrame = renderManager.frameCount === 0 || changed || !this._hasContent
    }

    /**
     * The primary GBuffer (`renderManager.gbufferTarget`) when a pass draws it in this frame (an enabled
     * `GBufferRenderPass` with it as target: GBufferPlugin, DepthBufferPlugin), else undefined: the depth of a disabled
     * plugin is from an older frame, the depth of the render pass is used then.
     */
    private _drawnGBuffer(renderManager: ViewerRenderManager): WebGLRenderTarget | undefined {
        const gbuffer = renderManager.gbufferTarget as WebGLRenderTarget | undefined
        if (!gbuffer) return undefined
        for (const pass of renderManager.passes) {
            if (pass.enabled !== false && (pass as GBufferRenderPass).isGBufferRenderPass && getOrCall((pass as GBufferRenderPass).target) === gbuffer) return gbuffer
        }
        return undefined
    }

    /**
     * Whether the camera, its projection (without the jitter) or the size changed since the target was drawn. Updates
     * the key.
     */
    private _updateKey(camera: ICamera, width: number, height: number) {
        const key = this._key
        let changed = this._keyCamera !== camera.uuid
        this._keyCamera = camera.uuid
        camera.updateWorldMatrix(true, false) // as three does in the render, which is after this
        const restore = unjitterCamera(camera)
        const w = camera.matrixWorld.elements, p = camera.projectionMatrix.elements
        for (let i = 0; i < 16; i++) {
            if (key[i] !== w[i]) { changed = true; key[i] = w[i] }
            if (key[16 + i] !== p[i]) { changed = true; key[16 + i] = p[i] }
        }
        restore?.()
        if (key[32] !== width || key[33] !== height) { changed = true; key[32] = width; key[33] = height }
        return changed
    }

    /**
     * Called by the render pass ({@link ExtendedRenderPass.onSceneDepth}) after it drew the scene, with the target whose
     * depth holds the depth of the scene. Used when there is no GBuffer.
     */
    sceneDepth(renderer: IWebGLRenderer, target: WebGLRenderTarget) {
        if (!this.enabled || !this._drawThisFrame || !this._drawables || this._gbuffer) return
        this._depthCopied = !!this._copyDepth(renderer, target)
    }

    render(renderer: IWebGLRenderer, _writeBuffer?: WebGLRenderTarget | null, _readBuffer?: WebGLRenderTarget, _deltaTime?: number, _maskActive?: boolean) {
        this.needsSwap = false
        if (!this.enabled || !this._drawThisFrame) return
        this._drawThisFrame = false
        const scene = this._scene, camera = this._camera
        if (!scene || !camera) return

        const lastTarget = renderer.getRenderTarget()
        const lastCubeFace = renderer.getActiveCubeFace()
        const lastMipLevel = renderer.getActiveMipmapLevel()
        const lastAutoClear = renderer.autoClear
        const lastClearAlpha = renderer.getClearAlpha()
        const lastClearColor = renderer.getClearColor(WidgetStagePass._color).clone()

        try {
            if (this._drawables === 0) {
                if (this._target) {
                    renderer.setRenderTarget(this._target)
                    renderer.setClearColor(0x000000, 0)
                    renderer.clear(true, true, true)
                }
                this._hasContent = false
                return
            }
            const target = this._getTarget()
            // the depth of the scene, before setting the target (the copy binds other framebuffers)
            const gbuffer = this._gbuffer
            const depth = gbuffer ? this._copyDepth(renderer, gbuffer) : this._depthCopied ? this._depthCopy?.depthTexture : undefined

            renderer.setRenderTarget(target)
            renderer.setClearColor(0x000000, 0)
            renderer.autoClear = false
            renderer.clear(true, true, true)
            if (depth) this._writeDepth(renderer, depth) // else nothing hides the widgets

            const restoreJitter = unjitterCamera(camera)
            const cameraMask = camera.layers.mask
            camera.layers.mask = 1 << WidgetStagePass.LAYER
            try {
                renderer.renderWithModes({
                    sceneRender: true,
                    shadowMapRender: false, // the shadow maps of the scene are drawn, the stage casts none
                    backgroundRender: false,
                    opaqueRender: true,
                    transparentRender: true,
                    transmissionRender: false,
                    mainRenderPass: false,
                    screenSpaceRendering: false, // SSAO and the others read the buffers of the scene, not of the stage
                }, () => renderer.render(scene, camera))
            } finally {
                camera.layers.mask = cameraMask
                restoreJitter?.()
            }
            this._hasContent = true
            this.drawCount++
        } finally {
            renderer.autoClear = lastAutoClear
            renderer.setClearColor(lastClearColor, lastClearAlpha)
            renderer.setRenderTarget(lastTarget, lastCubeFace, lastMipLevel)
        }
    }

    private _getTarget() {
        if (!this._target) {
            this._target = this.renderManager.createTarget<StageTarget>({
                sizeMultiplier: 1,
                samples: WidgetStagePass.SAMPLES,
                type: UnsignedByteType,
                format: RGBAFormat,
                // SRGB8_ALPHA8: 8 bits in display precision; three writes linear colour, the GPU encodes it and blends in
                // linear, and decodes it when the screen pass samples it
                colorSpace: SRGBColorSpace,
                depthBuffer: true,
                stencilBuffer: false,
                minFilter: LinearFilter,
                magFilter: LinearFilter,
                generateMipmaps: false,
            })
            this._target.texture.name = 'widgetStage'
        }
        return this._target
    }

    /**
     * Copies the depth of `source` into {@link _depthCopy} (a depth texture of the same format), returns its depth
     * texture. A blit: same size, same depth format, a multisampled source is resolved.
     */
    private _copyDepth(renderer: IWebGLRenderer, source: WebGLRenderTarget): Texture | undefined {
        if (!source.depthBuffer || !renderer.capabilities.isWebGL2) return undefined
        const props = renderer.properties.get(source) as {__webglFramebuffer?: WebGLFramebuffer | WebGLFramebuffer[], __webglMultisampledFramebuffer?: WebGLFramebuffer}
        const sourceFb = source.samples > 0 && props.__webglMultisampledFramebuffer ? props.__webglMultisampledFramebuffer : props.__webglFramebuffer
        if (!sourceFb || Array.isArray(sourceFb)) return undefined // not set up yet, or a cube target

        const width = source.width, height = source.height
        const type = source.depthTexture?.type ?? (source.stencilBuffer ? UnsignedInt248Type : UnsignedIntType)
        const format = source.depthTexture?.format ?? (source.stencilBuffer ? DepthStencilFormat : DepthFormat)
        let copy = this._depthCopy
        if (copy && (copy.width !== width || copy.height !== height || copy.depthTexture?.type !== type ||
            copy.depthTexture?.format !== format || copy.stencilBuffer !== source.stencilBuffer)) {
            this.renderManager.disposeTarget(copy)
            copy = this._depthCopy = undefined
        }
        if (!copy) {
            copy = this._depthCopy = this.renderManager.createTarget<StageTarget>({
                size: {width, height},
                samples: 0,
                type: UnsignedByteType,
                depthBuffer: true,
                stencilBuffer: source.stencilBuffer,
                depthTexture: true,
                depthTextureType: type as any,
                depthTextureFormat: format as any,
                generateMipmaps: false,
            }, false)
            copy.texture.name = 'widgetStageDepth'
        }

        const lastTarget = renderer.getRenderTarget()
        const lastCubeFace = renderer.getActiveCubeFace()
        const lastMipLevel = renderer.getActiveMipmapLevel()
        renderer.setRenderTarget(copy) // sets up its framebuffer the first time
        const copyFb = (renderer.properties.get(copy) as {__webglFramebuffer?: WebGLFramebuffer}).__webglFramebuffer
        if (copyFb) {
            const gl = renderer.getContext() as WebGL2RenderingContext
            const state = renderer.state
            state.setScissorTest(false) // the blit is clipped by the scissor
            state.bindFramebuffer(gl.READ_FRAMEBUFFER, sourceFb)
            state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, copyFb)
            gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST)
            // as three after its own blits: its cache of the read binding is not updated by a bind of FRAMEBUFFER
            state.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
            state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
        }
        renderer.setRenderTarget(lastTarget, lastCubeFace, lastMipLevel)
        return copyFb ? copy.depthTexture ?? undefined : undefined
    }

    /** Writes the depth texture into the depth of the current target (all samples), without colour */
    private _writeDepth(renderer: IWebGLRenderer, depth: Texture) {
        if (!this._depthQuad) {
            this._depthQuad = new FullScreenQuad(new ShaderMaterial({
                name: 'WidgetStageDepth',
                uniforms: {tDepth: {value: null}},
                vertexShader: 'varying vec2 vUv;\nvoid main() {\n    vUv = uv;\n    gl_Position = vec4(position.xy, 0.0, 1.0);\n}',
                fragmentShader: 'uniform sampler2D tDepth;\nvarying vec2 vUv;\nvoid main() {\n    gl_FragDepth = texture2D(tDepth, vUv).x;\n    gl_FragColor = vec4(0.0);\n}',
                depthTest: true,
                depthFunc: AlwaysDepth,
                depthWrite: true,
                colorWrite: false,
                blending: NoBlending,
                toneMapped: false,
            }))
        }
        const material = this._depthQuad.material as ShaderMaterial
        material.uniforms.tDepth.value = depth
        renderer.renderWithModes({
            sceneRender: true,
            shadowMapRender: false,
            backgroundRender: false,
            opaqueRender: true,
            transparentRender: true,
            mainRenderPass: false,
        }, () => this._depthQuad!.render(renderer))
        material.uniforms.tDepth.value = null
    }

    setSize(_width: number, _height: number) {
        return // the targets follow the render size (sizeMultiplier)
    }

    /** Frees the targets, made again when something is drawn */
    disposeTargets() {
        if (this._target) this.renderManager.disposeTarget(this._target)
        if (this._depthCopy) this.renderManager.disposeTarget(this._depthCopy)
        this._target = undefined
        this._depthCopy = undefined
        this._hasContent = false
        this._keyCamera = ''
    }

    dispose() {
        this.disposeTargets()
        if (this._depthQuad) {
            this._depthQuad.material.dispose()
            this._depthQuad.dispose()
            this._depthQuad = undefined
        }
        this._scene = undefined
        this._camera = undefined
        this._gbuffer = undefined
        super.dispose()
    }

    // endregion

    // region screen

    /**
     * Composites the stage in the {@link ScreenPass} (registered by {@link ViewerRenderManager}): the colour at
     * `#glMarker` (priority {@link SCREEN_PRIORITY}), over the tone mapped scene, `rgb = widget.rgb + (1 - widget.a) * rgb`
     * (premultiplied, linear, before the output colour space), and the alpha after the background clip of the screen
     * pass, so the canvas shows the widgets over a clipped (transparent) background. Off (and the shader as without it)
     * while the pass is disabled.
     */
    readonly screenExtension: MaterialExtension = {
        priority: WidgetStagePass.SCREEN_PRIORITY,
        isCompatible: () => true,
        computeCacheKey: () => this.enabled ? '1' : '0',
        extraUniforms: {
            tWidgetStage: this._uniform,
        },
        shaderExtender: (shader) => {
            if (!this.enabled || !shader.fragmentShader.includes('#glMarker')) return
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, 'void main()', 'uniform sampler2D tWidgetStage;\n', {prepend: true})
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker', widgetStageColor, {prepend: true})
            const alphaAt = '#include <alphatest_fragment>'
            shader.fragmentShader = shader.fragmentShader.includes(alphaAt) ?
                shaderReplaceString(shader.fragmentShader, alphaAt, widgetStageAlpha, {prepend: true}) :
                shaderReplaceString(shader.fragmentShader, '#glMarker', widgetStageAlpha, {prepend: true})
        },
        onObjectRender: (_, material) => {
            // turning the pass on or off changes the shader
            if (this._compiledActive !== this.enabled) {
                this._compiledActive = this.enabled
                this.screenExtension.__setDirty?.()
            }
            // also here: the uniforms of an extension are added to the material only when its program is made
            this._uniform.value = this.texture
            const u = (material as any).uniforms?.tWidgetStage as IUniform | undefined
            if (u) u.value = this._uniform.value
        },
    }

    /** Whether the screen shader can composite the stage (it has `#glMarker`) */
    static CanComposite(fragmentShader: string) {
        return fragmentShader.includes('#glMarker')
    }

    // endregion

    private static readonly _color = new Color()
    private static readonly _emptyTexture = (() => {
        const t = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType)
        t.name = 'widgetStageEmpty'
        t.needsUpdate = true
        return t
    })()
}

// premultiplied linear colour of the stage over the scene, after tone mapping (the extensions before #glMarker). The scene
// colour is kept for the alpha below
const widgetStageColor = `
vec4 widgetStageColor = texture2D(tWidgetStage, vUv);
vec3 widgetStageScene = diffuseColor.rgb;
diffuseColor.rgb = widgetStageColor.rgb + (1. - widgetStageColor.a) * diffuseColor.rgb;
`

// after the background clip: the alpha of the stage over the alpha of the scene. The output is not premultiplied (the
// canvas has premultipliedAlpha false), so where the scene is clipped, the part of the scene colour that the clip took
// away is removed and the colour divided by the alpha. Where the stage has nothing, nothing changes.
const widgetStageAlpha = `
if (widgetStageColor.a > 0.) {
    float widgetStageAlpha = widgetStageColor.a + (1. - widgetStageColor.a) * diffuseColor.a;
    diffuseColor.rgb = (diffuseColor.rgb - (1. - widgetStageColor.a) * (1. - diffuseColor.a) * widgetStageScene) / widgetStageAlpha;
    diffuseColor.a = widgetStageAlpha;
}
`

/**
 * Takes the jitter of SSAAPlugin off a camera (`userData.__jittered`) until the returned function is called: the view
 * offset is put back to `userData.__viewBeforeJitter` when the camera had its own (`setViewOffset`), else the view
 * offset is turned off. Returns undefined when the camera is not jittered.
 */
export function unjitterCamera(camera: Camera): (() => void) | undefined {
    const cam = camera as Camera & Partial<Pick<PerspectiveCamera | OrthographicCamera, 'view' | 'updateProjectionMatrix'>>
    const view = cam.view
    if (!camera.userData.__jittered || !view || !view.enabled || !cam.updateProjectionMatrix) return undefined
    const before = camera.userData.__viewBeforeJitter as {offsetX: number, offsetY: number} | undefined
    const offsetX = view.offsetX, offsetY = view.offsetY
    if (before) {
        view.offsetX = before.offsetX
        view.offsetY = before.offsetY
    } else view.enabled = false
    cam.updateProjectionMatrix()
    return () => {
        if (before) {
            view.offsetX = offsetX
            view.offsetY = offsetY
        } else view.enabled = true
        cam.updateProjectionMatrix!()
    }
}
