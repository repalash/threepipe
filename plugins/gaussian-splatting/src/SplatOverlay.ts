import {
    Color,
    DoubleSide,
    GLSL3,
    ICamera,
    IObject3D,
    IPassID,
    IPipelinePass,
    IRenderManager,
    IRenderTarget,
    IScene,
    IWebGLRenderer,
    LinearFilter,
    MaterialExtension,
    Matrix4,
    NoColorSpace,
    Object3D,
    OrthographicCamera,
    Pass,
    PerspectiveCamera,
    RGBAFormat,
    ShaderMaterial,
    ShaderMaterial2,
    shaderReplaceString,
    UnsignedByteType,
    ViewerRenderManager,
    WebGLProgramParametersWithUniforms,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'threepipe'
import type {SparkRenderer} from '@sparkjsdev/spark'

/**
 * The material that {@link GaussianSplatOverlayPass} draws the Spark `SparkRenderer` with (its `forcedOverrideMaterial`
 * for the pass), when the splats are not tone mapped: Spark's own shaders and uniforms, with two changes in the fragment
 * shader ({@link splatOverlayFragmentShader}):
 * - the colours stay display sRGB, as they were trained (Spark encodes them to linear for any render target), and the
 *   target holds premultiplied display sRGB colour and coverage;
 * - a splat fragment behind the scene at its pixel (the depth of `GBufferPlugin`) is not drawn.
 *
 * The uniforms are the uniform objects of Spark's material (Spark sets their values in its `onBeforeRender`, before each
 * draw), plus `splatDepthBias`. Spark's shaders are those of the Spark version the plugin is built with (an exact version).
 */
export class SplatOverlayMaterial extends ShaderMaterial2 {
    readonly isSplatOverlayMaterial = true

    /**
     * Spark's own material, kept from the constructor: while the pass draws the renderer with this material
     * (`forcedOverrideMaterial`), the `material` of the upgraded renderer is this one.
     */
    readonly sparkMaterial: ShaderMaterial

    /**
     * A splat fragment is hidden when its depth (of the splat's center) is more than this behind the depth of the scene
     * at its pixel, in the units of the GBuffer depth: the square root of the linear depth (0 at the near plane, 1 at the
     * far plane), stored in 16 bits (a step of 1/65025). Default: two steps. A bias in linear depth would grow with the
     * distance from the near to the far plane, and hide less behind the meshes when the far plane is far.
     */
    get depthBias(): number {
        return this.uniforms.splatDepthBias.value
    }
    set depthBias(v: number) {
        this.uniforms.splatDepthBias.value = v
    }

    constructor(readonly spark: SparkRenderer) {
        const sparkMaterial = spark.material as ShaderMaterial
        super({
            glslVersion: GLSL3,
            vertexShader: sparkMaterial.vertexShader,
            fragmentShader: splatOverlayFragmentShader(sparkMaterial.fragmentShader),
            // the same uniform objects as Spark's material
            uniforms: {...sparkMaterial.uniforms, splatDepthBias: {value: 2 / 65025}},
            transparent: true,
            blending: sparkMaterial.blending,
            premultipliedAlpha: sparkMaterial.premultipliedAlpha,
            depthTest: false,
            depthWrite: false,
            side: DoubleSide,
        })
        this.sparkMaterial = sparkMaterial
        this.allowOverride = false
        this.name = 'SplatOverlayMaterial'
        this.userData.renderToGBuffer = false
        this.userData.renderToDepth = false
        this.userData.pluginsDisabled = true
    }

    onBeforeCompile(shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) {
        // Spark's uniforms, as objects: Spark sets their values on the renderer before each draw
        for (const [k, u] of Object.entries(this.sparkMaterial.uniforms)) shader.uniforms[k] = u
        super.onBeforeCompile(shader, renderer)
    }

    customProgramCacheKey(): string {
        return super.customProgramCacheKey() + ';splatOverlay'
    }
}

/**
 * Spark's fragment shader (`splatFragment`) for {@link SplatOverlayMaterial}:
 * - the `encodeLinear` branch is off: the colours stay display sRGB;
 * - at the start, a fragment whose splat center is behind the scene at its pixel is discarded. The depth of the scene is
 *   the GBuffer depth (`getDepth` of `GBufferPlugin.unpackExtension`, added after `#include <packing>` when the material
 *   has the extension, with the define `HAS_GBUFFER`): linear from the near to the far plane, as the splat's
 *   (`vNdc.z`, the center of the splat in normalized device coordinates, for perspective and orthographic cameras),
 *   compared as their square roots, the GBuffer's 16 bit encoding (`splatDepthBias`). The background (the cleared
 *   GBuffer, a depth above 1) hides nothing.
 *
 * Throws when a line it changes is not in the shader (a Spark version with other shaders).
 */
export function splatOverlayFragmentShader(sparkFragmentShader: string) {
    const encodeLinear = 'if (encodeLinear) {'
    const main = 'void main() {'
    for (const line of [encodeLinear, main, 'in vec3 vNdc;', 'uniform float near;', 'uniform float far;'])
        if (!sparkFragmentShader.includes(line)) throw new Error(`SplatOverlayMaterial: "${line}" not found in Spark's fragment shader`)
    let s = shaderReplaceString(sparkFragmentShader, encodeLinear,
        'if (false) { // encodeLinear: the overlay keeps the display sRGB colours (blended in sRGB, as trained)')
    s = shaderReplaceString(s, main, '\n' + [
        '#include <packing>',
        'uniform float splatDepthBias;',
        // the linear depth of a splat, from 0 at the near plane to 1 at the far plane, as GBufferMaterial writes it
        'float splatLinearDepth(const in float ndcZ) {',
        '    float viewZ = isOrthographic ? (ndcZ * 0.5 + 0.5) * (near - far) - near :',
        '        2.0 * near * far / ((far - near) * ndcZ - (far + near));',
        '    return clamp((-viewZ - near) / (far - near), 0.0, 1.0);',
        '}',
        '',
    ].join('\n'), {prepend: true})
    s = shaderReplaceString(s, main, '\n' + [
        '#ifdef HAS_GBUFFER',
        '    {',
        '        float sceneDepth = getDepth(gl_FragCoord.xy / vec2(textureSize(tNormalDepth, 0)));',
        '        if (sceneDepth < 1.0 && sqrt(splatLinearDepth(vNdc.z)) > sqrt(sceneDepth) + splatDepthBias) discard;',
        '    }',
        '#endif',
        '',
    ].join('\n'), {append: true})
    return s
}

/** The uniform with the splat target, sampled by the screen pass */
export const SPLAT_OVERLAY_TEXTURE = 'tGaussianSplats'

/**
 * The screen pass code ({@link makeSplatOverlayScreenExtension}), at `#glMarker` after tone mapping: the splats (their
 * premultiplied display sRGB colour and coverage) over the tone mapped colour, in sRGB. `diffuseColor` is linear (the
 * screen pass encodes its output) with a straight alpha. With a clipped background (a transparent canvas), the clip of the
 * screen pass (after the extensions) is applied here to the colour under the splats, and the pixels of the splats are not
 * background anymore, so that the clip keeps their alpha.
 */
export const splatOverlayScreenPatch = [
    '{',
    `    vec4 splatColor = texture2D(${SPLAT_OVERLAY_TEXTURE}, vUv);`,
    '    if (splatColor.a > 0.0) {',
    '        vec4 sceneColor = diffuseColor;',
    '        #ifdef HAS_GBUFFER',
    '        #if (defined(CLIP_BACKGROUND) && CLIP_BACKGROUND > 0) || defined(CLIP_BACKGROUND_FORCE)',
    '        if (isBackground) sceneColor.a = 0.0;',
    '        if (depth > 0.99 && transparentColor.a >= 0.001) sceneColor.a = transparentColor.a;',
    '        #endif',
    '        #endif',
    '        vec3 sceneSrgb = sRGBTransferOETF(vec4(max(sceneColor.rgb, vec3(0.0)), 1.0)).rgb;',
    '        float a = splatColor.a + (1.0 - splatColor.a) * sceneColor.a;',
    '        vec3 c = splatColor.rgb + (1.0 - splatColor.a) * sceneColor.a * sceneSrgb;',
    '        diffuseColor = vec4(sRGBTransferEOTF(vec4(a > 0.0 ? c / a : vec3(0.0), 1.0)).rgb, a);',
    '        #ifdef HAS_GBUFFER',
    '        isBackground = false;',
    '        if (depth > 0.99 && transparentColor.a >= 0.001) transparentColor.a = diffuseColor.a;',
    '        #endif',
    '    }',
    '}',
].join('\n')

/**
 * The screen pass material extension that composites the splat target after tone mapping (priority -100.5: after
 * `TonemapPlugin` (-100) and the effects before it, before outlines (-101, -110)).
 *
 * The uniform is also put in the material's uniforms before each draw (`onObjectRender`): three.js calls
 * `onBeforeCompile`, where the material extensions add their `extraUniforms`, only for a program that the material does
 * not have yet. When the extension is registered again (the plugin removed and added, or another plugin), the screen
 * material can get back a program it compiled before, and its uniforms would keep the uniform object of that time.
 * @param texture - the uniform of the splat target (its value is set by the pass)
 * @param active - whether the splats are composited: when not, the extension adds nothing to the shader
 */
export function makeSplatOverlayScreenExtension(texture: {value: WebGLRenderTarget['texture'] | null}, active: () => boolean): MaterialExtension {
    return {
        priority: -100.5,
        extraUniforms: {[SPLAT_OVERLAY_TEXTURE]: texture},
        onObjectRender: (_, material) => {
            const uniforms = (material as {uniforms?: ShaderMaterial['uniforms']}).uniforms
            if (uniforms && active()) uniforms[SPLAT_OVERLAY_TEXTURE] = texture
        },
        parsFragmentSnippet: () => active() ? `uniform sampler2D ${SPLAT_OVERLAY_TEXTURE};` : '',
        shaderExtender: (shader) => {
            if (!active()) return
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker', '\n' + splatOverlayScreenPatch + '\n', {prepend: true})
        },
        computeCacheKey: () => active() ? 'gsplat1' : 'gsplat0',
        isCompatible: () => true,
    }
}

/**
 * The pipeline pass that draws the splats into their own target when they are not tone mapped (`'gsplat'`, after the
 * render and progressive passes, before the screen pass). The `SparkRenderer` is on its own layer
 * ({@link GaussianSplatOverlayPass.Layer}), which the other passes do not draw: this pass draws `viewer.scene` with only
 * that layer, with the {@link SplatOverlayMaterial}, into an RGBA8 target (no colour space, no depth buffer, the size of
 * the composer target) cleared to 0. The screen pass composites it after tone mapping.
 *
 * Spark's `onBeforeRender` gets `viewer.scene` and the camera, and updates the splats as in the render pass: Spark looks
 * for the splat objects that the camera's layers can see, so the camera has its own layers while Spark's `onBeforeRender`
 * runs.
 *
 * The camera draws without the jitter of `SSAAPlugin` (the view offset it sets, `userData.__jittered`; a view offset of
 * the camera itself is kept), and the target is drawn again only when it can
 * have changed: in the first frame after the viewer was set dirty (a camera move, a sort of Spark, a setting, a resize),
 * or for another camera or another size; not in the other frames of progressive rendering.
 */
export class GaussianSplatOverlayPass extends Pass implements IPipelinePass<'gsplat'> {
    /**
     * The layer of the `SparkRenderer` while the splats are drawn by this pass. The other passes and the GBuffer draw
     * the camera's layers (layer 0), so they do not draw the splats. Not 5, 6 or 7 (webgi `ShadowMapBaker`,
     * `OutlinePlugin`, `SelectionOutlinePlugin`, `snapObject`) or 29 (`GPUPickingPlugin`).
     */
    static Layer = 28

    readonly passId = 'gsplat'
    after: IPassID[] = ['render', 'progressive']
    before: IPassID[] = ['screen']
    required: IPassID[] = ['render']
    needsSwap = false
    onDirty: (() => void)[] = []

    readonly material: SplatOverlayMaterial

    /** The splat target, sampled by the screen pass. Created at the first draw, the size of the composer target */
    target?: IRenderTarget & WebGLRenderTarget

    /** Set to draw the splats in the next frame even when nothing that the pass checks changed */
    needsRedraw = true

    /** The number of times the splats were drawn (for tests and stats) */
    drawCount = 0

    protected _scene?: IScene
    protected _camera?: ICamera
    protected _gbufferExtension?: MaterialExtension
    protected readonly _lastCameraMatrix = new Matrix4()
    protected readonly _lastProjection = new Matrix4()
    protected _lastCamera?: ICamera
    protected _lastSize = [0, 0]
    /** The camera's layers, while this pass draws: Spark's `onBeforeRender` sees them */
    protected _sparkCameraMask?: number
    protected readonly _clearColor = new Color()
    protected readonly _sparkBeforeRender: SparkRenderer['onBeforeRender']

    /**
     * @param spark - the Spark renderer whose splats it draws
     * @param renderManager - the render manager of the viewer
     * @param textureUniform - the uniform of the screen pass with the splat texture: the pass sets its value to its
     * target, and to `null` when disposed
     */
    constructor(readonly spark: SparkRenderer, readonly renderManager: ViewerRenderManager,
        readonly textureUniform: {value: WebGLRenderTarget['texture'] | null} = {value: null}) {
        super()
        this.material = new SplatOverlayMaterial(spark)
        // Spark's onBeforeRender with the camera's own layers: Spark updates the splats that the camera sees (its
        // `prepareGenerate` tests the camera's layers on each splat object, spark.module.js 11990 and 12023)
        const sparkBeforeRender = this._sparkBeforeRender = spark.onBeforeRender
        const cameraMask = () => this._sparkCameraMask
        spark.onBeforeRender = function(this: SparkRenderer, renderer, scene, camera, ...rest) {
            const mask = cameraMask()
            if (mask === undefined) return sparkBeforeRender.call(this, renderer, scene, camera, ...rest)
            const passMask = camera.layers.mask
            camera.layers.mask = mask
            try {
                sparkBeforeRender.call(this, renderer, scene, camera, ...rest)
            } finally {
                camera.layers.mask = passMask
            }
        }
    }

    beforeRender(scene: IScene, camera: ICamera, _: IRenderManager) {
        this._scene = scene
        this._camera = camera
    }

    render(renderer: IWebGLRenderer, _?: WebGLRenderTarget | null, _1?: WebGLRenderTarget) {
        const scene = this._scene, camera = this._camera
        if (!this.enabled || !scene || !camera) return
        const target = this._getTarget()
        // without the jitter of SSAAPlugin: the splats would shimmer while progressive rendering accumulates. Only the
        // view that SSAAPlugin set (it marks the camera `userData.__jittered`, and its view is only the jitter): a view
        // offset of the camera itself (a part of a larger view, a lens shift) is kept, as the meshes and the GBuffer have
        // it. When SSAAPlugin keeps a camera's own view under the jitter (bug log T124, repalash/threepipe#366), this
        // must remove only the sample
        const view = (camera as {view?: PerspectiveCamera['view'] | OrthographicCamera['view']}).view
        const jittered = !!view?.enabled && !!camera.userData.__jittered
        if (jittered) {
            view!.enabled = false
            camera.updateProjectionMatrix()
        }
        try {
            if (this._needsDraw(camera, target)) this._draw(renderer, scene, camera, target)
        } finally {
            if (jittered) {
                view!.enabled = true
                camera.updateProjectionMatrix()
            }
        }
    }

    /**
     * Whether the target has to be drawn: the first frame after the viewer was set dirty (`frameCount` 0), another camera,
     * a moved camera, another size, or {@link needsRedraw}.
     */
    protected _needsDraw(camera: ICamera, target: WebGLRenderTarget) {
        return this.needsRedraw || this.renderManager.frameCount < 1 || camera !== this._lastCamera ||
            !camera.matrixWorld.equals(this._lastCameraMatrix) || !camera.projectionMatrix.equals(this._lastProjection) ||
            target.width !== this._lastSize[0] || target.height !== this._lastSize[1]
    }

    protected _draw(renderer: IWebGLRenderer, scene: IScene, camera: ICamera, target: IRenderTarget & WebGLRenderTarget) {
        this._syncGBufferExtension()
        const spark = this.spark as SparkRenderer & IObject3D
        const lastTarget = renderer.getRenderTarget()
        const activeCubeFace = renderer.getActiveCubeFace()
        const activeMipLevel = renderer.getActiveMipmapLevel()
        renderer.getClearColor(this._clearColor)
        const clearAlpha = renderer.getClearAlpha()
        const autoClear = renderer.autoClear
        const mask = camera.layers.mask
        const hadForced = Object.prototype.hasOwnProperty.call(spark, 'forcedOverrideMaterial')
        const forced = spark.forcedOverrideMaterial
        try {
            this._sparkCameraMask = mask
            camera.layers.set(GaussianSplatOverlayPass.Layer)
            spark.forcedOverrideMaterial = this.material
            renderer.setRenderTarget(target)
            renderer.setClearColor(0x000000, 0)
            renderer.clear(true, false, false)
            renderer.autoClear = false
            renderer.renderWithModes({
                shadowMapRender: false,
                backgroundRender: false,
                opaqueRender: true,
                transparentRender: true,
                transmissionRender: false,
                mainRenderPass: false,
            }, () => renderer.render(scene, camera))
        } finally {
            this._sparkCameraMask = undefined
            camera.layers.mask = mask
            if (hadForced) spark.forcedOverrideMaterial = forced
            else delete spark.forcedOverrideMaterial
            renderer.autoClear = autoClear
            renderer.setClearColor(this._clearColor, clearAlpha)
            renderer.setRenderTarget(lastTarget, activeCubeFace, activeMipLevel)
        }
        this.drawCount++
        this.needsRedraw = false
        this._lastCamera = camera
        this._lastCameraMatrix.copy(camera.matrixWorld)
        this._lastProjection.copy(camera.projectionMatrix)
        this._lastSize = [target.width, target.height]
    }

    /** The GBuffer depth of the viewer (`gbufferUnpackExtension` of the render manager, set by the primary `GBufferPlugin`) */
    protected _syncGBufferExtension() {
        const ext = this.renderManager.gbufferUnpackExtension
        if (ext === this._gbufferExtension) return
        if (this._gbufferExtension) this.material.unregisterMaterialExtensions([this._gbufferExtension])
        if (ext) this.material.registerMaterialExtensions([ext])
        this._gbufferExtension = ext
        this.material.needsUpdate = true
    }

    protected _getTarget() {
        if (!this.target) {
            this.target = this.renderManager.createTarget<IRenderTarget & WebGLRenderTarget>({
                sizeMultiplier: 1,
                type: UnsignedByteType,
                format: RGBAFormat,
                colorSpace: NoColorSpace,
                depthBuffer: false,
                minFilter: LinearFilter,
                magFilter: LinearFilter,
                generateMipmaps: false,
            })
            this.target.texture.name = 'gaussianSplats'
            this.textureUniform.value = this.target.texture
            this.needsRedraw = true
        }
        return this.target
    }

    setDirty() {
        this.needsRedraw = true
        this.onDirty.forEach(f => f())
    }

    dispose() {
        if (this.target) this.renderManager.disposeTarget(this.target)
        this.target = undefined
        this.textureUniform.value = null
        this.material.dispose()
        // Spark's own onBeforeRender again
        if ((this.spark as Object3D).onBeforeRender !== this._sparkBeforeRender) delete (this.spark as Partial<Object3D>).onBeforeRender
        this._scene = undefined
        this._camera = undefined
        this._lastCamera = undefined
        super.dispose()
    }
}
