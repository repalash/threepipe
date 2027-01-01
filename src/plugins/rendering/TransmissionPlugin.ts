import {Box2, Camera, Material, Matrix4, Object3D, ShaderChunk, Texture, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget} from 'three'
import {onChange, serialize} from 'ts-browser-helpers'
import {uiDropdown, uiFolderContainer, uiMonitor, uiSlider, UiObjectConfig, uiToggle} from 'uiconfig.js'
import {AViewerPluginSync, ThreeViewer} from '../../viewer'
import {IMaterial, IWebGLRenderer} from '../../core'
import {MaterialExtension, uiConfigMaterialExtension} from '../../materials'
import {TransmissionRenderHook} from '../../postprocessing'
import {shaderReplaceString} from '../../utils'
import {GBufferPlugin} from '../pipeline/GBufferPlugin'
import {ProgressivePlugin} from '../pipeline/ProgressivePlugin'
import {SSAAPlugin} from '../pipeline/SSAAPlugin'
import {BVHPlugin} from '../extras/BVHPlugin'
import unpackGbuffer from '../pipeline/shaders/GBufferPlugin.unpack.glsl'
import cameraHelpers from '../../utils/shaders/cameraHelpers.glsl'
import blueNoiseHelpers from '../../utils/shaders/blueNoiseHelpers.glsl'
import transmissionDepthAware from './shaders/transmissionDepthAware.glsl'
import transmissionRefraction from './shaders/transmissionRefraction.glsl'
import transmissionBtdf from './shaders/transmissionBtdf.glsl'
import {hasVisibleTransmissive, makeTransmissionColorSpaceExtension, TransmissionBlurPass} from './transmission/TransmissionBlurPass'
import {TransmissionBackfacePass} from './transmission/TransmissionBackfacePass'
import {TransmissionDenoisePass} from './transmission/TransmissionDenoisePass'
import {TransmissionGlassTracer, TransmissionTracerBVHLib} from './transmission/TransmissionGlassTracer'
import {TransmissionPeelPass} from './transmission/TransmissionPeelPass'
import {transmissionEndsRays} from './transmission/TransmissionMediaTable'
import {TRANSMISSION_REFRACTION_MODELS, TransmissionRefractionModel} from './transmission/TransmissionRefraction'
import {TRANSMISSION_GLASS_DEPTH_MODES, TransmissionGlassDepthMode, TransmissionGlassDepthPass} from './transmission/TransmissionGlassDepthPass'
import {transmissionDrawnMaterials, TransmissionSorter} from './transmission/TransmissionSorter'

export type TransmissionBlurMode = 'mipmap' | 'gaussian' | 'depth-aware'

export interface TransmissionPluginOptions {
    /**
     * three-mesh-bvh, for the 'traced' refraction model, when the page already has it: `import * as bvh from
     * 'three-mesh-bvh'`, then `{lib: bvh}`.
     */
    lib?: TransmissionTracerBVHLib
    /**
     * Loads three-mesh-bvh the first time a material with the 'traced' model is in view. With a bundler:
     * `() => import('three-mesh-bvh')`, the bundler puts it in its own chunk.
     * Default: a native `import()` of {@link BVHPlugin.LIBRARY_MODULE} that bundlers do not see, which needs an import
     * map entry for `three-mesh-bvh`.
     */
    load?: () => Promise<TransmissionTracerBVHLib>
}

/**
 * Transmission Plugin
 *
 * Better glass for `PhysicalMaterial` with `transmission` (three's MeshPhysicalMaterial): how rough glass blurs the
 * scene behind it ({@link mode}), where thick glass looks through itself ({@link refractionModel}), glass seen through
 * glass ({@link sortedTransmission}), and sampled rough glass ({@link sampled}, {@link denoise}).
 *
 * {@link mode}, the blur of the scene behind rough glass:
 * - 'mipmap': the box mipmaps three.js generates on the transmission target, as without the plugin.
 * - 'gaussian': {@link TransmissionBlurPass}, a Gaussian mip chain in linear HalfFloat colour, also with MSAA and
 *   RGBM. The transmission shader picks the level as before, from the roughness only.
 * - 'depth-aware' (default): the same chain, and the level comes from the size of the blur on the surface behind the
 *   glass: the GGX cone of the roughness times the distance from the glass to that surface, read from the depth of the
 *   {@link GBufferPlugin} (which has the opaque objects, not the transmissive ones). Glass close to a surface shows it
 *   sharper than a far one. Needs the GBufferPlugin; without it, it works as 'gaussian'. See
 *   transmissionDepthAware.glsl for the formulas and references.
 *
 * It also chooses where thick glass looks ({@link refractionModel}): two refractions through the object's real back
 * surface ('backface', from {@link TransmissionBackfacePass}), a sphere or slab proxy, every glass surface along the ray
 * ('traced', 'peeled'), or three's fixed step, and the exit ray traced to the opaque scene behind (G-buffer depth). A
 * material can have its own model (`material.userData.transmissionRefractionModel`, "Refraction model" in the material
 * UI).
 *
 * A pass runs only for what needs it: the blur chain in the modes other than 'mipmap' while a transmissive object is
 * visible (it is also the linear full-resolution copy that smooth glass samples, so it is not skipped for smooth
 * glass), the back faces and the peeled layers when a material in the view has that model (its own or the scene's),
 * the BVH of 'traced' when a visible material is traced, and the denoiser for rough glass with a model other than
 * 'fixed'. Without visible glass it adds no pass and allocates no target. 'mipmap' with 'fixed' is three's shader and
 * render as before.
 *
 * 'traced' needs three-mesh-bvh, an optional dependency of threepipe: install it (`npm i three-mesh-bvh`, 0.9.5 or
 * newer) and pass it in the options (`{lib}` or `{load}`, see {@link TransmissionPluginOptions}). Without options, the
 * plugin loads it with a native dynamic import the first time a traced material is in view (map `three-mesh-bvh` in an
 * import map); until it is loaded, traced materials render with 'sphere'.
 *
 * Add it before the materials are created (like the other plugins with a material extension): its extensions make a
 * transmissive material recompile when the colour space of the transmission target changes, and patch the
 * transmission shader for the refraction model and the level choice in 'depth-aware'.
 *
 * @category Plugins
 */
@uiFolderContainer('Transmission')
export class TransmissionPlugin extends AViewerPluginSync implements TransmissionRenderHook {
    static readonly PluginType = 'TransmissionPlugin'

    @uiToggle('Enabled')
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        enabled = true

    @uiDropdown('Mode', ['mipmap', 'gaussian', 'depth-aware'].map(label => ({label})))
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        mode: TransmissionBlurMode = 'depth-aware'

    /**
     * Standard deviation of the Gaussian of each level of the chain, in texels of the level it reads. A quality
     * setting: in 'depth-aware' the size of the blur does not depend on it (the level is chosen from the exact
     * variance of the chain), it sets how well each level is filtered before it is halved (0.5 aliases) and the cost
     * (2 * ceil(3 * sigma) + 1 taps per direction and level). In 'gaussian' it also sets the blur of each level.
     */
    @uiSlider('Sigma', [0.5, 3], 0.05, (that: TransmissionPlugin) => ({hidden: () => that.mode === 'mipmap'}))
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        sigma = 1

    /**
     * Weight of the path inside the glass (three's thickness, scaled as three scales it) in the distance that spreads
     * the blur, next to the gap behind the glass. 'depth-aware' only.
     *
     * Default 0.5, from Blender Cycles references (GGX glass): a solid sphere of roughness 0.2 to 0.5, 2 cm in front of
     * an edge, is closest with 0.5 (half the error of 0), and a 6 mm slab hardly changes. Small-angle optics agree for a
     * flat slab: the first interface turns the ray by (1 - 1 / ior) of the facet tilt, about half the turn of the exit.
     * (An earlier default of 0 came from three-gpu-pathtracer, whose rough transmission is not GGX.)
     */
    @uiSlider('Thickness weight', [0, 2], 0.01, (that: TransmissionPlugin) => ({hidden: () => that.mode !== 'depth-aware'}))
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        thicknessWeight = 0.5

    @uiMonitor('Depth', (that: TransmissionPlugin) => ({hidden: () => that.mode !== 'depth-aware'}))
    get depthStatus(): string {
        return this.depthAvailable ? 'G-buffer' : 'no G-buffer: works as gaussian'
    }

    /**
     * True when the depth of the GBufferPlugin is rendered in this viewer's pipeline, so 'depth-aware' and the trace of
     * the exit ray can use it.
     */
    get depthAvailable(): boolean {
        const gbuffer = this._viewer?.getPlugin(GBufferPlugin)
        return !!gbuffer && !gbuffer.isDisabled() && !!gbuffer.normalDepthTexture &&
            !!this._viewer?.renderManager.pipeline.includes(gbuffer.passId)
    }

    /**
     * Where a thick glass pixel looks through the glass, for the transmissive materials without their own model
     * (`material.userData.transmissionRefractionModel`, set in the material UI: "Refraction model"). See
     * {@link TransmissionRefractionModel} and transmissionRefraction.glsl:
     * - 'backface' (default): two refractions, at the front surface and at the real back surface of the object
     *   (Wyman 2005, from {@link TransmissionBackfacePass}); where the object has no back face (open meshes, planes,
     *   another object's back face in front) the sphere proxy. Fast (one render of the back faces of the glass in the
     *   view), right for solid glass and resin; hollow glass refracts as if solid, and liquids inside and other glass
     *   behind do not show ('peeled', 'traced').
     * - 'sphere', 'slab': two refractions through the sphere of diameter `thickness` tangent at the pixel, or a slab of
     *   parallel faces `thickness` apart (Unity HDRP Refraction.hlsl, Filament).
     * - 'thin': no offset (windows, sheets).
     * - 'traced': every glass surface along the ray (hollow glass, liquid in glass, glass behind glass), ray traced in
     *   a BVH of the glass ({@link tracer}).
     * - 'peeled': the same, with the surfaces from the depth-peeled layers of the glass on the screen
     *   ({@link TransmissionPeelPass}, {@link peelLayers}).
     * - 'fixed': three.js as before (one refraction, a fixed step of `thickness`, the screen at that point).
     * Every model but 'fixed' then traces the exit ray to the opaque scene behind in screen space (G-buffer depth;
     * without the GBufferPlugin it samples the projection of the exit point), and falls back to the environment map.
     * A material with thickness 0 (thin-walled in KHR_materials_volume) is 'thin' in every model but 'fixed'.
     * Works in every blur mode; in 'depth-aware' the gap of the blur is the distance the ray travels after the exit.
     */
    @uiDropdown('Refraction model', TRANSMISSION_REFRACTION_MODELS.map(label => ({label})))
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        refractionModel: TransmissionRefractionModel = 'backface'

    /**
     * Steps of the screen-space trace of the exit ray (transmissionTraceRay in transmissionRefraction.glsl), evenly
     * spaced from the exit point to the far plane (or the edge of the screen); each crossing of the depth is refined by
     * a binary search. A define: a change recompiles the transmissive materials.
     */
    @uiDropdown('Trace steps', [8, 16, 32].map(value => ({label: String(value), value})))
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        traceSteps = 32

    /**
     * The thickness the trace gives the surfaces of the depth buffer, in steps of the trace (the length of the traced
     * ray / {@link traceSteps}): a ray more than this behind a surface goes on behind it. Relative to the step so it
     * does not depend on the scale of the scene, and at 1 a ray cannot pass a surface between two steps (at a fixed
     * small thickness, rays leaving a glass ball at a grazing angle towards the floor missed it on every other step:
     * banded arcs). Smaller values let rays pass behind thin objects; larger ones make thin objects block more.
     */
    @uiSlider('Trace thickness', [0.1, 4], 0.05)
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        traceThickness = 1

    /**
     * Layers of glass the 'peeled' model peels (TransmissionPeelPass): the surfaces along a view ray it can follow
     * (a glass wall is 2, a glass behind it 2 more, liquid inside 2 more; default 6: the front wall, the liquid and the
     * back wall of a glass). Each layer is one more render of the peeled glass, and an RGBA float texture of the render
     * size (33 MB at 1920 x 1080).
     */
    @uiDropdown('Peel layers', [2, 4, 6, 8].map(value => ({label: String(value), value})))
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        peelLayers = 6

    /**
     * Sampled rough glass (as EEVEE Next): while ProgressivePlugin accumulates frames (the camera is still), each frame
     * refracts through one sampled rough interface and jitters the start of the trace, keeping only 1 / sqrt(maxFrameCount)
     * of the prefiltered blur, so the accumulated frames converge to the rough lobe and the speckle of the trace averages
     * out. As EEVEE, the first refraction of thick glass goes along the dominant direction of its lobe and the exit
     * refraction is sampled (visible GGX normals, {@link sampleRoughnessScale}); 'traced' and 'peeled' sample a GGX
     * microfacet at each interface they cross. While the camera moves (the first frame after a change) the prefiltered
     * blur is used. Needs ProgressivePlugin with jitter on (SSAAPlugin); refraction models other than 'fixed' and 'thin'.
     */
    @uiToggle('Sampled when still')
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        sampled = true

    /**
     * The GGX alpha of the sampled exit interface ({@link sampled}, {@link denoise}) over the material's. EEVEE samples
     * one interface of thick glass with the material's roughness (1), which blurs less than two rough interfaces; 1.6
     * spreads one sampled interface as two (a Monte Carlo fit for roughness 0.2 to 0.5), as the prefiltered blur is
     * calibrated against Blender Cycles. 'traced' and 'peeled' are not affected.
     */
    @uiSlider('Sampled roughness scale', [0.5, 2.5], 0.01)
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        sampleRoughnessScale = 1.6

    /**
     * Sampled rough glass in real time (TransmissionDenoisePass): every frame, moving or not, the transmitted light of
     * rough glass (roughness > 0, refraction models other than 'fixed') is sampled with one ray of its lobe per pixel
     * in a separate render of the glass and denoised as EEVEE denoises its rays (TransmissionRayDenoiser), then the glass
     * reads it. Smooth glass keeps its single ray (nothing to denoise). Replaces {@link sampled} for those materials.
     * Costs two more renders of the glass objects and the denoiser's full-screen passes, only on frames with such glass
     * in view.
     *
     * Add ProgressivePlugin to the viewer: the denoiser converges over the frames, and a still view only gets more
     * frames from it. Without it, rendering stops a frame or two after the camera does, and rough glass stays as noisy
     * as in motion.
     */
    @uiToggle('Denoised (real time)')
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        denoise = true

    /**
     * Draws the glass objects one at a time, the farthest first, each over the scene with the glass drawn before it
     * (through ExtendedRenderPass.transmissionHook): a liquid in a glass and a glass behind another are seen through the
     * glass in front, with every model (with 'backface', each object uses its own back faces). Costs the Gaussian chain
     * again before each object that overlaps glass drawn since the last one (on the screen), but glass its own ray
     * follows ('traced' over 'traced', 'peeled' over 'peeled'), and one render of the back faces of each 'backface'
     * object. Needs a blur mode other than 'mipmap'; works with MSAA (the changed rectangle
     * is resolved before each refresh). Glass over a part of the chain refreshed earlier in the frame takes the
     * prefiltered blur instead of the real-time denoiser ({@link readsDenoised}); the rest stays denoised. The rectangle
     * of an object on the screen is of the convex hull of its vertices, so glass next to glass does not overlap; when
     * none does (one layer), the frame is drawn as without this, at no extra cost. On by default. Known
     * limit: 'traced' (or 'peeled') glass behind glass of another model, with more of its own model in front, is counted
     * twice (the one in front sees it in the scene drawn behind and along its own ray).
     */
    @uiToggle('Sorted glass')
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        sortedTransmission = true

    /**
     * With {@link sortedTransmission}: how the exit ray of a glass meets the glass drawn before it (a liquid in the
     * glass), TransmissionGlassDepthPass. 'off': it is traced to the opaque scene only, past the liquid (near the walls
     * the sample lands beside it: the liquid looks narrower than the glass); 'layers': the front faces of the glass, a
     * channel per layer, rendered once before the glass; 'refresh' (default): added at each refresh of the chain. Not for
     * 'traced' and 'peeled', which meet the glass along the ray themselves. Experimental.
     */
    @uiDropdown('Sorted glass depth', TRANSMISSION_GLASS_DEPTH_MODES.map(label => ({label})), (that: TransmissionPlugin) => ({hidden: () => !that.sortedTransmission}))
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        sortedGlassDepth: TransmissionGlassDepthMode = 'refresh'

    /** The renderer's blue-noise tile (`viewer.renderManager.blueNoiseTexture`), for the sampled exit of the refraction */
    get blueNoiseTexture(): Texture | null {
        return this._viewer?.renderManager.blueNoiseTexture ?? null
    }

    /**
     * The frame of the sampling and the blur each sample keeps ({@link sampled}): frame 0 (not sampled) while moving,
     * without ProgressivePlugin, or with {@link sampled} off.
     */
    sampleState(): {frame: number, blurScale: number} {
        const viewer = this._viewer
        const progressive = viewer?.getPlugin(ProgressivePlugin)
        const denoise = this._denoisePass
        if (denoise?.rawActive) // the raw pass of the denoiser: a new sample every frame, moving or not
            return {frame: viewer!.renderManager.totalFrameCount % 4096 + 1, blurScale: 1 / Math.sqrt(Math.max(1, denoise.denoiser.historyLength))}
        if (denoise?.outputReady) return {frame: 0, blurScale: 1} // the glass reads the denoised light
        const frame = viewer?.renderManager.frameCount ?? 0
        // the jitter of the accumulated frames
        const ssaa = viewer?.getPlugin(SSAAPlugin)
        const jitter = !!ssaa && !ssaa.isDisabled() && ssaa.jitterRenderCamera
        if (!this.sampled || !progressive || progressive.isDisabled() || !jitter || frame < 1 || progressive.maxFrameCount < 2)
            return {frame: 0, blurScale: 1}
        return {frame, blurScale: 1 / Math.sqrt(progressive.maxFrameCount)}
    }

    /**
     * The BVH of the glass with the 'traced' model, kept up to date in each render of the scene, with that render's camera
     * ({@link beforeTransmission}); before the refraction extension, whose uniforms hold its BVH.
     */
    readonly tracer: TransmissionGlassTracer
    readonly materialExtension = makeTransmissionColorSpaceExtension()
    readonly refractionExtension = makeTransmissionRefractionExtension(this)

    private _pass?: TransmissionBlurPass
    private _backfacePass?: TransmissionBackfacePass
    private _denoisePass?: TransmissionDenoisePass
    private _peelPass?: TransmissionPeelPass
    private readonly _sorter = new TransmissionSorter()
    private _glassDepthPass?: TransmissionGlassDepthPass
    private _sortedFrame = false // the transmission render of this frame is sorted (beforeTransmission)
    private _sceneSoFar?: (rect: Box2) => WebGLRenderTarget // set only during the sorted transmission render
    private readonly _refreshedRects: Box2[] = [] // the rectangles (uv) of the chain refreshed so far in the sorted render of this frame
    private readonly _loadLib: () => Promise<TransmissionTracerBVHLib>
    private _libLoading = false

    get peelPass(): TransmissionPeelPass | undefined {
        return this._peelPass
    }

    get denoisePass(): TransmissionDenoisePass | undefined {
        return this._denoisePass
    }

    get pass(): TransmissionBlurPass | undefined {
        return this._pass
    }

    get backfacePass(): TransmissionBackfacePass | undefined {
        return this._backfacePass
    }

    constructor(enabled = true, options: TransmissionPluginOptions = {}) {
        super()
        this.enabled = enabled
        this.tracer = new TransmissionGlassTracer(options.lib)
        this._loadLib = options.load ?? loadThreeMeshBVH
    }

    /**
     * The refraction model of a material: its own (`userData.transmissionRefractionModel`) or {@link refractionModel}.
     */
    refractionModelOf(material: Material): TransmissionRefractionModel {
        const own = material.userData?.transmissionRefractionModel
        return TRANSMISSION_REFRACTION_MODELS.includes(own) ? own : this.refractionModel
    }

    setDirty(): void {
        const enabled = !this.isDisabled()
        if (this._pass) {
            this._pass.enabled = enabled && this.mode !== 'mipmap'
            this._pass.sigma = this.sigma
        }
        // they skip themselves when no material in the view has their model
        if (this._backfacePass) this._backfacePass.enabled = enabled
        if (this._peelPass) {
            this._peelPass.enabled = enabled
            this._peelPass.layers = this.peelLayers
        }
        if (this._denoisePass) {
            this._denoisePass.enabled = enabled && this.denoise && this.mode !== 'mipmap'
            this._denoisePass.reset()
        }
        this._viewer?.setDirty()
    }

    onAdded(viewer: ThreeViewer): void {
        super.onAdded(viewer)
        viewer.materialManager.registerMaterialExtension(this.materialExtension)
        viewer.materialManager.registerMaterialExtension(this.refractionExtension)
        this._pass = new TransmissionBlurPass(viewer.renderManager)
        // A material with plugins disabled gets no model (refractionDefines): it is not in the BVH, the back faces or the
        // layers, nor in a group of the sorter (groupOf), so the glass behind it is refreshed into what it samples
        this.tracer.isTracedMaterial = (m) => (m as any).isMeshPhysicalMaterial === true && !m.userData?.pluginsDisabled &&
            (m as any).transmission > 0 && (m as any).thickness > 0 && this.refractionModelOf(m) === 'traced'
        this._backfacePass = new TransmissionBackfacePass(viewer.renderManager)
        // thickness 0 is thin-walled: the shader does not read the back faces then
        this._backfacePass.isBackfaceMaterial = (m) => (m as any).isMeshPhysicalMaterial === true && !m.userData?.pluginsDisabled &&
            (m as any).thickness > 0 && this.refractionModelOf(m) === 'backface'
        this._peelPass = new TransmissionPeelPass(viewer.renderManager)
        this._peelPass.isPeeledMaterial = (m) => (m as any).isMeshPhysicalMaterial === true && !m.userData?.pluginsDisabled &&
            (m as any).thickness > 0 && this.refractionModelOf(m) === 'peeled'
        this._denoisePass = new TransmissionDenoisePass(viewer.renderManager)
        // smooth glass (roughness 0) has one ray per pixel and nothing to denoise: the spatial filter would only blur it.
        // Not a material with plugins disabled: its raw render is its shaded colour
        this._denoisePass.isDenoisedMaterial = (m) => (m as any).isMeshPhysicalMaterial === true && !m.userData?.pluginsDisabled &&
            this.refractionModelOf(m) !== 'fixed' && (m as any).roughness > 0
        viewer.renderManager.renderPass.transmissionHook = this
        this.setDirty()
    }

    // the glass BVH of the 'traced' model follows the scene and the camera of this render (its layers), all of the
    // scene as it is drawn (objects added to its root too); rebuilt only when the glass changed. three-mesh-bvh is
    // loaded the first time traced glass is in a render
    private _updateTracer(scene: Object3D, camera: Camera, renderer: WebGLRenderer) {
        const viewer = this._viewer
        if (!viewer) return
        this.tracer.update(scene, camera, renderer)
        if (this.tracer.needsLib && !this._libLoading) {
            this._libLoading = true
            this._loadLib().then(lib => {
                this.tracer.setLib(lib)
                this.setDirty()
            }).catch(e => viewer.console.error('TransmissionPlugin: could not load three-mesh-bvh for the \'traced\' refraction model. Pass it in the options, like new TransmissionPlugin(true, {load: () => import(\'three-mesh-bvh\')}), or map it in an import map', e))
        }
    }

    onRemove(viewer: ThreeViewer): void {
        // The colour-space extension only follows the transmission target; the refraction one turns itself off without
        // the passes (refractionDefines), so both are correct on materials that keep them.
        viewer.materialManager.unregisterMaterialExtension(this.materialExtension)
        viewer.materialManager.unregisterMaterialExtension(this.refractionExtension)
        const renderPass = viewer.renderManager.renderPass
        if (renderPass.transmissionHook === this) renderPass.transmissionHook = undefined
        this._sortedFrame = false
        this._sceneSoFar = undefined
        this._glassDepthPass?.dispose()
        this._glassDepthPass = undefined
        this._denoisePass?.dispose()
        this._denoisePass = undefined
        this._pass?.dispose()
        this._pass = undefined
        this._backfacePass?.dispose()
        this._backfacePass = undefined
        this._peelPass?.dispose()
        this._peelPass = undefined
        this.tracer.dispose()
        viewer.setDirty()
        super.onRemove(viewer)
    }

    /**
     * @internal TransmissionRenderHook (ExtendedRenderPass): runs the passes the transmission render needs, when a
     * transmissive object is visible: the back faces ({@link backfacePass}), the peeled layers ({@link peelPass}), the
     * Gaussian mip chain of `source` ({@link pass}), then the denoiser ({@link denoisePass}).
     * Returns the target of the chain, or undefined to use `source` (no chain: 'mipmap', not supported, or nothing
     * transmissive is visible).
     * The render is sorted ({@link sortedTransmission}) when the chain is there and glass overlaps glass: the objects
     * are then put in layers (TransmissionSorter), and the back faces of each layer go into a target of their own.
     */
    beforeTransmission(renderer: IWebGLRenderer, source: WebGLRenderTarget): WebGLRenderTarget | undefined {
        this._sortedFrame = false
        const viewer = this._viewer
        const renderPass = viewer?.renderManager.renderPass
        const scene = renderPass?.scene, camera = renderPass?.camera
        const blurPass = this._pass?.enabled ? this._pass : undefined
        const backfacePass = this._backfacePass?.enabled ? this._backfacePass : undefined
        const peelPass = this._peelPass?.enabled ? this._peelPass : undefined
        if (this._denoisePass) this._denoisePass.outputReady = false
        if (!viewer || !blurPass && !backfacePass && !peelPass || !scene || !camera) return undefined
        this._glassDepthPass?.reset()
        if (!hasVisibleTransmissive(scene, camera)) return undefined
        // per render, not per viewer frame: a frame can render several cameras (VirtualCamerasPlugin), each with its layers
        this._updateTracer(scene, camera, renderer)
        // before the sorter: the peeled objects of this frame are its groups (groupOf)
        peelPass?.render(renderer, scene, camera, source.width, source.height)
        let sorted = this.sortedTransmission && !!blurPass
        if (sorted) {
            // a volume (thickness > 0, not thin-walled) can contain another object: ice in water
            this._sorter.begin(camera, scene, m => (m as any).transmission > 0 && (m as any).thickness > 0, o => this._groupOf(o), renderer)
            // one layer: no glass overlaps another on the screen, so the plain render draws the same (and keeps the
            // denoiser of rough glass), without the layer targets and the glass depth
            sorted = this._sorter.layerCount > 1
        }
        backfacePass?.render(renderer, scene, camera, source.width, source.height, sorted ? o => this._sorter.layerOf(o) : undefined)
        if (sorted && this.sortedGlassDepth !== 'off') {
            // the opaque depth, then the glass of the layers ('layers'), or at each refresh ('refresh')
            const renderCamera = viewer.scene.renderCamera
            const glassDepth = this._glassDepthPass ??= new TransmissionGlassDepthPass(viewer.renderManager)
            if (glassDepth.start(renderer, source.width, source.height, this.depthAvailable ? viewer.getPlugin(GBufferPlugin)?.normalDepthTexture : undefined, renderCamera.near, renderCamera.far, this.sortedGlassDepth === 'layers')) {
                glassDepth.material.updateDisplacement(this._sorter.objects)
                if (this.sortedGlassDepth === 'layers')
                    glassDepth.renderLayers(renderer, scene, camera, [...this._sorter.objects], o => this._sorter.layerOf(o))
            }
        }
        const chain = blurPass?.render(renderer, source)
        this._sortedFrame = sorted && !!chain
        this._refreshedRects.length = 0
        const denoisePass = this._denoisePass?.enabled ? this._denoisePass : undefined
        // also in a sorted frame: the glass whose chain is not refreshed reads it ({@link readsDenoised})
        if (chain && denoisePass) {
            // static: nothing changed since the last frame (the renderer resets frameCount on every change)
            denoisePass.sampleRoughnessScale = this.sampleRoughnessScale
            denoisePass.render(renderer, scene, camera, viewer.scene.renderCamera, chain, viewer.renderManager.frameCount > 0, viewer.scene.mainCamera)
        }
        return chain
    }

    // The group of a transmissive object in the sorted render (TransmissionSorter.groupOf): 'traced' when it is in the
    // BVH and all the transmissive materials it draws (transmissionDrawnMaterials: not an entry of a material array that
    // no group draws) are traced, 'peeled' when it is in the layers of this frame and all are peeled. Their rays follow every glass of the group, so the group's glass is not refreshed into what they sample.
    // An object with a partly diffuse or blended material (transmissionEndsRays) is in none: the rays end on it, so it
    // is refreshed into what the glass in front samples.
    private _groupOf(object: Object3D): string | undefined {
        const materials = transmissionDrawnMaterials(object).filter(m => m.visible && (m as any).transmission > 0)
        if (!materials.length || materials.some(transmissionEndsRays)) return undefined
        if (this.tracer.traces(object) && materials.every(m => this.tracer.tracesMaterial(m))) return 'traced'
        const peelPass = this._peelPass
        if (peelPass?.peels(object) && materials.every(m => peelPass.drawsMaterial(m))) return 'peeled'
        return undefined
    }

    /**
     * @internal TransmissionRenderHook (ExtendedRenderPass): draws the transmissive objects, sorted
     * ({@link sortedTransmission}) when {@link beforeTransmission} made this frame sorted: farthest first
     * (TransmissionSorter.sort), and before each object the chain is made again from `sceneSoFar` where needed
     * ({@link beforeTransmissiveObject}).
     */
    renderTransmission(renderer: IWebGLRenderer, draw: () => void, sceneSoFar: (rect: Box2) => WebGLRenderTarget): void {
        const sorted = this._sortedFrame
        // the app's own sort, put back after the draw; null: three's own (reversePainterSortStable)
        const lastSort = (renderer as {getTransparentSort?: () => unknown}).getTransparentSort?.() ?? null
        if (sorted) {
            this._sceneSoFar = sceneSoFar
            renderer.setTransparentSort(this._sorter.sort as any)
        }
        try {
            draw()
        } finally {
            if (sorted) {
                renderer.setTransparentSort(lastSort as any)
                this._sceneSoFar = undefined
            }
            // the denoised light is of this frame's glass only
            if (this._denoisePass) this._denoisePass.outputReady = false
        }
    }

    /**
     * @internal for the refraction extension: before a transmissive object is drawn (the material's onBeforeRender,
     * inside three's render). In the sorted transmission render ({@link sortedTransmission}), makes the chain again from
     * the scene with the glass drawn so far when the object overlaps glass drawn since the last refresh, and renders the
     * back faces of its layer when the layers above TransmissionBackfacePass.MaxLayers - 1 share a target (once per
     * layer). In the raw render of the denoiser of a sorted frame, only those back faces (its rays need them; the chain
     * is the one made before). The render target of three's render is restored. Does nothing otherwise.
     */
    beforeTransmissiveObject(object: Object3D, renderer: WebGLRenderer): void {
        const sceneSoFar = this._sceneSoFar
        const blurPass = this._pass
        const raw = !sceneSoFar && this._sortedFrame && !!this._denoisePass?.rawActive
        if (!raw && (!sceneSoFar || !blurPass)) return // not in the sorted transmission render or its raw render
        const renderPass = this._viewer?.renderManager.renderPass
        const scene = renderPass?.scene, camera = renderPass?.camera
        const lastTarget = renderer.getRenderTarget()
        if (!lastTarget || !scene || !camera) return
        const lastCubeFace = renderer.getActiveCubeFace()
        const lastMipLevel = renderer.getActiveMipmapLevel()
        const backfacePass = this._backfacePass?.enabled ? this._backfacePass : undefined
        if (raw || !sceneSoFar || !blurPass) {
            // with the groups the raw render hides (smooth faces of the same mesh are back faces too)
            if (backfacePass) this._denoisePass!.withOtherGroupsShown(() => backfacePass.renderLayerOf(renderer, scene, camera, object))
            renderer.setRenderTarget(lastTarget, lastCubeFace, lastMipLevel)
            return
        }
        this._sceneSoFar = undefined // the renders below draw no glass, but they must not come back here
        // smooth glass (roughness 0) reads only level 0 of the chain: the other levels wait for rough glass
        const levels = chainLevelsOf(object)
        const dirty = this._sorter.refreshRect(object)
        if (dirty) {
            this._refreshedRects.push(dirty.clone())
            blurPass.render(renderer, sceneSoFar(dirty), dirty, levels)
            // the front faces of the glass the refresh added, for the trace of the exit ray
            if (this.sortedGlassDepth === 'refresh')
                this._glassDepthPass?.renderObjects(renderer, scene, camera, this._sorter.refreshedObjects)
        } else if (levels > 1 && blurPass.hasPendingLevels) blurPass.render(renderer, sceneSoFar(emptyRect), emptyRect, levels)
        // the back faces of the layer of this object, when it shares a target with other layers (above
        // TransmissionBackfacePass.MaxLayers - 1): once per layer
        backfacePass?.renderLayerOf(renderer, scene, camera, object)
        renderer.setRenderTarget(lastTarget, lastCubeFace, lastMipLevel)
        this._sceneSoFar = sceneSoFar
    }

    /**
     * @internal for the refraction extension: whether `object` reads the light of the real-time denoiser
     * ({@link denoisePass}) when it has it. Its raw samples are of the chain made before the transmission render, so in
     * the sorted render ({@link sortedTransmission}) only glass whose rectangle no refresh of the chain has touched so
     * far reads it (the same chain); glass over a refreshed part takes the prefiltered blur. Always outside that render.
     * Known limit: the deep levels of the chain a refresh changes reach past its rectangle (to the whole screen), so
     * glass drawn after a refresh beside it reads the denoised light of the chain before the refresh where its blur
     * reaches the refreshed part. Counting that reach would give every glass drawn after any refresh the prefiltered
     * blur, which flips between the two looks from frame to frame.
     */
    readsDenoised(object: Object3D): boolean {
        if (!this._sceneSoFar || !this._refreshedRects.length) return true
        const r = this._sorter.rectOf(object)
        tempUvRect.min.set((r.min.x + 1) / 2, (r.min.y + 1) / 2)
        tempUvRect.max.set((r.max.x + 1) / 2, (r.max.y + 1) / 2)
        return !this._refreshedRects.some(rect => rect.intersectsBox(tempUvRect))
    }

    /**
     * @internal for the refraction extension: the index of refraction of the medium around `object` in a sorted frame
     * ({@link TransmissionSorter.outerIorOf}): drawn alone over the scene, an object inside another one refracts by the
     * ratio of the two, in the transmission render and in the raw render of the denoiser before it, whose light it
     * reads. 1 (air) in the other frames.
     */
    outerIorOf(object: Object3D): number {
        return this._sortedFrame ? this._sorter.outerIorOf(object) : 1
    }

    /**
     * @internal for the refraction extension: the depth of the opaque scene and the glass drawn before `object` in the
     * sorted transmission render ({@link sortedGlassDepth}): the texture and the channel of it to read
     * (TransmissionGlassDepthPass.selectorOf). No texture outside that render (the trace reads the G-buffer depth).
     */
    glassDepthOf(object: Object3D): {texture: Texture | undefined, selector: Vector4} {
        const pass = this._sceneSoFar ? this._glassDepthPass : undefined
        const texture = pass?.texture
        return {texture, selector: texture ? pass!.selectorOf(object) : zeroMask}
    }

    /**
     * @internal for the refraction extension: the defines of this render of a material (all 0: not patched, three's
     * shader). The G-buffer and the back faces are of the main view only, so only screen-space renders while the
     * plugin is enabled get a model or the depth. A 'traced' material is 'sphere' until the BVH can be read
     * (three-mesh-bvh loaded, {@link TransmissionGlassTracer.ready}), and where the drawn surfaces are not in the BVH,
     * even when the material is traced on other meshes or groups: a material left out of it (alpha cut, displacement:
     * {@link TransmissionGlassTracer.tracesMaterial}; on a mesh with a material array the other groups can still be in
     * it), or an `object` that is not in it (instanced, batched, skinned, morphed: {@link TransmissionGlassTracer.traces}).
     * Its ray would start inside the glass and find no surface to leave it by.
     */
    refractionDefines(material: Material, renderer: WebGLRenderer, object?: Object3D): {depthAware: 0 | 1, model: number, depth: 0 | 1} {
        const ud = (renderer as IWebGLRenderer).userData
        if (!this._pass || this.isDisabled() || material.userData.pluginsDisabled || ud?.screenSpaceRendering === false)
            return {depthAware: 0, model: 0, depth: 0}
        // a transmissive material drawn into the G-buffer (renderToGBuffer) is in its depth itself
        const inGBuffer = (material.userData.renderToDepth ?? material.userData.renderToGBuffer) === true
        const depth = !inGBuffer && this.depthAvailable ? 1 : 0
        const target = this._pass.target
        const depthAware = depth && this.mode === 'depth-aware' && !!target && this._pass.enabled &&
            ud?.transmissionRenderTarget === target ? 1 : 0 // the chain is sampled, not the mipmaps
        let modelName = this.refractionModelOf(material)
        if (modelName === 'traced' && (!this.tracer.ready || !this.tracer.tracesMaterial(material) || object && !this.tracer.traces(object)))
            modelName = 'sphere'
        const model = TRANSMISSION_REFRACTION_MODELS.indexOf(modelName)
        return {depthAware, model, depth}
    }

    /**
     * @internal for the refraction extension: whether the camera of this render (scene.renderCamera, which the G-buffer
     * is rendered with: the main camera, or a virtual one of VirtualCamerasPlugin) is a perspective camera
     */
    get perspectiveCamera(): boolean {
        return (this._viewer?.scene.renderCamera as any)?.isPerspectiveCamera === true
    }

    /**
     * @internal for the refraction extension: the depth of the G-buffer and the near and far planes it was packed with
     * (the GBufferPlugin renders it with the same camera).
     * Set here only for the renders that use them, instead of with the shared updaters of the camera and the G-buffer,
     * which would also run for every other physical material.
     */
    updateDepthUniforms(uniforms: {tNormalDepth: {value: Texture | null}, cameraNearFar: {value: Vector2}, projection: {value: Matrix4}}): void {
        const viewer = this._viewer
        if (!viewer) return
        uniforms.tNormalDepth.value = viewer.getPlugin(GBufferPlugin)?.normalDepthTexture ?? null
        const camera = viewer.scene.renderCamera
        uniforms.cameraNearFar.value.set(camera.near, camera.far)
        uniforms.projection.value.copy(camera.projectionMatrix)
    }
}

// The default loader of three-mesh-bvh: a native import() that bundlers do not process (see BVHPlugin.LIBRARY_MODULE).
async function loadThreeMeshBVH(): Promise<TransmissionTracerBVHLib> {
    return import(/* @vite-ignore */ /* webpackIgnore: true */ BVHPlugin.LIBRARY_MODULE)
}

/**
 * three-mesh-bvh's shader triangle test for the 'traced' model, with hits strictly ahead of the ray: the library adds
 * its epsilon (1e-5) to the hit distance too, so it takes hits up to 1e-5 scene units behind the ray. The tracer starts
 * each segment 1e-5 of the camera distance past the surface it left, less than that in a small scene (a glass in
 * metres, seen from 30 cm): every segment hit that surface again, the path inside was 0 and the ray never left the
 * glass. The epsilon stays on the barycentrics (no misses between triangles).
 */
function tracedIntersectFunction(shaderIntersectFunction: string): string {
    return shaderReplaceString(shaderIntersectFunction,
        '\treturn all( greaterThanEqual( uvt, vec4( 0.0 ) ) );',
        '\treturn all( greaterThanEqual( uvt.xyw, vec3( 0.0 ) ) ) && dist > 0.0;')
}

const zeroMask = new Vector4(0, 0, 0, 0) // Vector4() is (0, 0, 0, 1)
const emptyRect = new Box2() // makeEmpty by default
const tempUvRect = new Box2()

// The levels of the chain the transmission shader can read for `object`: 1 (level 0) when all its transmissive
// materials are smooth (roughness 0: transmissionDepthAware.glsl and three's getTransmissionSample read level 0), all
// otherwise.
function chainLevelsOf(object: Object3D): number {
    const material = (object as any).material as Material | Material[] | undefined
    const materials = Array.isArray(material) ? material : material ? [material] : []
    return materials.every(m => !m.visible || !((m as any).transmission > 0) || (m as any).roughness === 0) ? 1 : Infinity
}

/**
 * The material extension of the refraction models and of the 'depth-aware' mode, for PhysicalMaterial with
 * transmission. It patches three's transmission_pars_fragment chunk (the live ShaderChunk, inlined and patched when the
 * program is built; the chunk files are not changed), only inside getIBLVolumeRefraction:
 * - model 'fixed' with 'depth-aware': getTransmissionSample -> getTransmissionSampleDepthAware
 *   (transmissionDepthAware.glsl), three's refracted point with the level from the gap behind the glass;
 * - the other models: getTransmissionSample -> getTransmissionSampleRefraction (transmissionRefraction.glsl), which
 *   finds the exit of the model, traces it to the scene and samples there, and volumeAttenuation takes the path inside
 *   the glass of the model (transmissionPathLength) instead of three's.
 * 'fixed' without 'depth-aware' is not patched (three's shader).
 *
 * The defines TRANSMISSION_DEPTH_AWARE, TRANSMISSION_MODEL, TRANSMISSION_HAS_DEPTH and TRANSMISSION_MARCH_STEPS are set
 * per render ({@link TransmissionPlugin.refractionDefines}), in the material defines (three's program cache key) and
 * in this extension's cache key. Per-material UI: "Refraction model" (userData.transmissionRefractionModel, saved with
 * the material and in glTF extras).
 */
export function makeTransmissionRefractionExtension(plugin: TransmissionPlugin): MaterialExtension {
    const uniforms = {
        transmissionBlurStepVariance: {value: 1.25},
        transmissionThicknessWeight: {value: 0},
        tNormalDepth: {value: null as Texture | null},
        cameraNearFar: {value: new Vector2(0.1, 1000)},
        // declared by cameraHelpers.glsl: projection is used by viewToScreen3 in the trace (set with the depth),
        // cameraPositionWorld is not used here
        cameraPositionWorld: {value: new Vector3()},
        projection: {value: new Matrix4()},
        tTransmissionBackface: {value: null as Texture | null},
        // the 'traced' model (TransmissionGlassTracer): its BVH, set for each traced render
        transmissionBVH: {value: null as TransmissionGlassTracer['bvh'] | null},
        tTransmissionTraceNormals: {value: null as Texture | null},
        tTransmissionTraceMaterials: {value: null as Texture | null},
        tTransmissionTraceClipping: {value: null as Texture | null},
        transmissionTraceSelf: {value: 0},
        // the 'peeled' model (TransmissionPeelPass)
        tTransmissionPeel: {value: null as Texture | null},
        transmissionPeelGrid: {value: new Vector2(2, 2)},
        transmissionPeelLayers: {value: 4},
        transmissionPeelBounds: {value: new Vector4()},
        transmissionObjectId: {value: 0},
        transmissionOuterIor: {value: 1},
        tTransmissionGlassDepth: {value: null as Texture | null},
        transmissionGlassDepthSelector: {value: new Vector4(0, 0, 0, 0)},
        transmissionRayThickness: {value: 1},
        transmissionSampleFrame: {value: 0},
        blueNoiseTexture: {value: null as Texture | null},
        transmissionSampleBlurScale: {value: 1},
        transmissionExitAlphaScale: {value: 1.6},
        tTransmissionDenoised: {value: null as Texture | null},
        tTransmissionDenoisedDepth: {value: null as Texture | null},
    }
    const defines = (material: Material) => material.defines ?? {}
    const isOn = (material: Material) => defines(material).TRANSMISSION_DEPTH_AWARE === 1 || defines(material).TRANSMISSION_MODEL > 0
    return {
        // the per-material UI (it also sets the uuid); before isCompatible, which it would replace
        ...uiConfigMaterialExtension((material: IMaterial): UiObjectConfig => ({
            type: 'dropdown',
            label: 'Refraction model',
            hidden: () => !((material as any).transmission > 0),
            children: ['default', ...TRANSMISSION_REFRACTION_MODELS].map(label => ({label})),
            getValue: () => material.userData.transmissionRefractionModel ?? 'default',
            setValue: (value: string) => {
                if (value === 'default') delete material.userData.transmissionRefractionModel
                else material.userData.transmissionRefractionModel = value as TransmissionRefractionModel
                plugin.setDirty() // the defines follow on the next render
            },
        }), TransmissionPlugin.PluginType),
        // set in onObjectRender
        ownedDefines: ['TRANSMISSION_DEPTH_AWARE', 'TRANSMISSION_MODEL', 'TRANSMISSION_HAS_DEPTH', 'TRANSMISSION_MARCH_STEPS', 'PERSPECTIVE_CAMERA'],
        isCompatible: (material) => (material as any).isMeshPhysicalMaterial === true,
        extraUniforms: uniforms,
        shaderExtender: (shader, material) => {
            if (!isOn(material)) return
            const refraction = defines(material).TRANSMISSION_MODEL > 0
            const traced = defines(material).TRANSMISSION_MODEL === TRANSMISSION_REFRACTION_MODELS.indexOf('traced')
            const bvhLib = plugin.tracer.lib
            const callSingle = 'getTransmissionSample( refractionCoords, roughness, ior )'
            const callDispersion = 'getTransmissionSample( refractionCoords, roughness, iors[ i ] )'
            let chunk = ShaderChunk.transmission_pars_fragment
            if (refraction) {
                const args = 'position, n, v, thickness, modelMatrix, viewMatrix, projMatrix, refractedRayExit )'
                chunk = shaderReplaceString(chunk, callSingle, 'getTransmissionSampleRefraction( refractionCoords, roughness, ior, ' + args)
                // dispersion: the raw sample of the denoiser per channel, from the call with its ior
                chunk = shaderReplaceString(chunk, callDispersion, 'getTransmissionSampleRefractionChannel( i, refractionCoords, roughness, iors[ i ], ' + args)
                // after the sample in both branches: the path of the model for Beer's law
                chunk = shaderReplaceString(chunk, 'volumeAttenuation( length( transmissionRay ),', 'volumeAttenuation( transmissionPathLength,', {replaceAll: true})
                // glass without dispersion in front of glass with it ('traced', 'peeled'): three's loop over the channels
                // with no spread of its own ior, so each channel follows its own path through the glass behind
                chunk = shaderReplaceString(chunk, '#ifdef USE_DISPERSION', '#if defined( USE_DISPERSION ) || TRANSMISSION_MEDIA_DISPERSION == 1')
                chunk = shaderReplaceString(chunk, 'float halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;',
                    '#ifdef USE_DISPERSION\nfloat halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;\n#else\nfloat halfSpread = 0.0;\n#endif')
            } else {
                const args = 'position, n, refractedRayExit, length( transmissionRay ), viewMatrix, projMatrix )'
                chunk = shaderReplaceString(chunk, callSingle, 'getTransmissionSampleDepthAware( refractionCoords, roughness, ior, ' + args)
                chunk = shaderReplaceString(chunk, callDispersion, 'getTransmissionSampleDepthAware( refractionCoords, roughness, iors[ i ], ' + args)
            }
            chunk = shaderReplaceString(chunk, 'vec4 getIBLVolumeRefraction(',
                // <packing> is already included by the physical shader, cameraHelpers.glsl must not include it again
                '\n#ifndef THREE_PACKING_INCLUDED\n#define THREE_PACKING_INCLUDED\n#endif\n' +
                unpackGbuffer + '\n' + cameraHelpers + '\n' +
                // three-mesh-bvh's shader BVH (structs, bvhIntersectFirstHit) for the 'traced' model
                (traced && bvhLib ? '#ifndef TRANSMISSION_BVH\n#define TRANSMISSION_BVH\n' + bvhLib.shaderStructs + '\n' + tracedIntersectFunction(bvhLib.shaderIntersectFunction) + '\n#endif\n' : '') +
                transmissionDepthAware + '\n' + (refraction ? blueNoiseHelpers + '\n' + transmissionBtdf + '\n' + transmissionRefraction + '\n' : ''), {prepend: true})
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <transmission_pars_fragment>', chunk)
            if (refraction) {
                // the medium around the object (sorted glass: ice in water), for the refraction and the Fresnel of
                // its surfaces; another extension can have expanded the chunk already
                const outer = 'material.ior = ior / transmissionOuterIor;'
                shader.fragmentShader = shader.fragmentShader.includes('#include <lights_physical_fragment>') ?
                    shaderReplaceString(shader.fragmentShader, '#include <lights_physical_fragment>',
                        shaderReplaceString(ShaderChunk.lights_physical_fragment, 'material.ior = ior;', outer)) :
                    shaderReplaceString(shader.fragmentShader, 'material.ior = ior;', outer)
                // the raw pass of TransmissionDenoisePass: only the sampled transmitted light, linear (after the
                // output conversion, which is none for its linear target)
                shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <dithering_fragment>',
                    '#include <dithering_fragment>\n#if TRANSMISSION_OUTPUT_RAW == 1\ngl_FragColor = vec4(transmissionRawSample, transmissionRayLobeEta);\ntransmissionWriteRawRay(viewMatrix);\n#endif\n')
            }
        },
        onObjectRender: (object, material, renderer) => {
            if (!((material as any).transmission > 0)) return
            // the sorted transmission render refreshes the chain and the back faces for this object
            plugin.beforeTransmissiveObject(object, renderer)
            const {depthAware, model, depth} = plugin.refractionDefines(material, renderer, object)
            const steps = [8, 16, 32].includes(plugin.traceSteps) ? plugin.traceSteps : 32
            // for cameraHelpers.glsl (viewZ from the depth), the camera the G-buffer was rendered with; a string as the
            // camera's updateShaderProperties sets it (an extension with the camera in its updaters writes it here too)
            const perspective = plugin.perspectiveCamera ? '1' : '0'
            const d = material.defines ?? (material.defines = {})
            const denoisePass = plugin.denoisePass
            const raw = model > 0 && denoisePass?.rawActive ? 1 : 0
            // 'traced' with clipping planes: the shader skips the clipped hits
            const clipping = model === TRANSMISSION_REFRACTION_MODELS.indexOf('traced') && plugin.tracer.clipped ? 1 : 0
            const denoised = model > 0 && !raw && denoisePass?.outputReady && denoisePass.isDenoisedMaterial(material) && plugin.readsDenoised(object) ? 1 : 0
            // a medium with dispersion on the rays of 'traced' or 'peeled': the shader traces per colour channel
            const media = model === TRANSMISSION_REFRACTION_MODELS.indexOf('traced') ? plugin.tracer.media :
                model === TRANSMISSION_REFRACTION_MODELS.indexOf('peeled') ? plugin.peelPass?.media : undefined
            const mediaDispersion = media?.dispersive ? 1 : 0
            if (d.TRANSMISSION_DEPTH_AWARE !== depthAware || d.TRANSMISSION_MODEL !== model || d.TRANSMISSION_HAS_DEPTH !== depth ||
                d.TRANSMISSION_MARCH_STEPS !== steps || d.TRANSMISSION_OUTPUT_RAW !== raw || d.TRANSMISSION_DENOISED !== denoised ||
                d.PERSPECTIVE_CAMERA !== perspective || d.TRANSMISSION_TRACE_CLIPPING !== clipping || d.TRANSMISSION_MEDIA_DISPERSION !== mediaDispersion) {
                d.TRANSMISSION_DEPTH_AWARE = depthAware
                d.TRANSMISSION_MODEL = model
                d.TRANSMISSION_HAS_DEPTH = depth
                d.TRANSMISSION_MARCH_STEPS = steps
                d.TRANSMISSION_OUTPUT_RAW = raw
                d.TRANSMISSION_DENOISED = denoised
                d.PERSPECTIVE_CAMERA = perspective
                d.TRANSMISSION_TRACE_CLIPPING = clipping
                d.TRANSMISSION_MEDIA_DISPERSION = mediaDispersion
                material.needsUpdate = true
            }
            if (denoised) {
                uniforms.tTransmissionDenoised.value = denoisePass!.output ?? null
                uniforms.tTransmissionDenoisedDepth.value = denoisePass!.normalDepth ?? null
            }
            if (depthAware) {
                uniforms.transmissionBlurStepVariance.value = plugin.pass!.stepVariance
                uniforms.transmissionThicknessWeight.value = plugin.thicknessWeight
            }
            // the denoised light is checked against the depth of the glass it is of (cameraNearFar, viewZToDepth)
            if (depth || denoised) plugin.updateDepthUniforms(uniforms)
            if (model > 0) {
                uniforms.transmissionRayThickness.value = plugin.traceThickness
                const sample = plugin.sampleState()
                uniforms.transmissionSampleFrame.value = sample.frame
                uniforms.blueNoiseTexture.value = plugin.blueNoiseTexture
                uniforms.transmissionSampleBlurScale.value = sample.blurScale
                uniforms.transmissionExitAlphaScale.value = plugin.sampleRoughnessScale
                const backfacePass = plugin.backfacePass
                uniforms.tTransmissionBackface.value = backfacePass?.targetOf(object)?.texture ?? null
                uniforms.transmissionObjectId.value = backfacePass?.idOf(object) ?? 0
                // 'traced' and 'peeled' follow the media along the ray themselves, and meet the glass on it
                const followsRay = model === TRANSMISSION_REFRACTION_MODELS.indexOf('traced') || model === TRANSMISSION_REFRACTION_MODELS.indexOf('peeled')
                uniforms.transmissionOuterIor.value = followsRay ? 1 : plugin.outerIorOf(object)
                const glassDepth = followsRay ? undefined : plugin.glassDepthOf(object)
                uniforms.tTransmissionGlassDepth.value = glassDepth?.texture ?? null
                uniforms.transmissionGlassDepthSelector.value.copy(glassDepth?.texture ? glassDepth.selector : zeroMask)
                if (model === TRANSMISSION_REFRACTION_MODELS.indexOf('peeled')) {
                    const peel = plugin.peelPass
                    const target = peel?.objectCount ? peel.target : undefined
                    uniforms.tTransmissionPeel.value = target?.texture ?? null
                    uniforms.transmissionPeelGrid.value.copy(peel?.grid ?? new Vector2(2, 2))
                    // no layers (not rendered this frame): the ray leaves at the first surface
                    uniforms.transmissionPeelLayers.value = target ? peel!.grid.x * peel!.grid.y : 0
                    const b = peel?.bounds
                    if (b) uniforms.transmissionPeelBounds.value.set(b.center.x, b.center.y, b.center.z, b.radius)
                    uniforms.tTransmissionTraceMaterials.value = peel?.media.texture ?? null
                    uniforms.transmissionTraceSelf.value = peel?.media.index.get(material) ?? -1
                } else {
                    const tracer = plugin.tracer
                    uniforms.transmissionBVH.value = tracer.bvh ?? null
                    uniforms.tTransmissionTraceNormals.value = tracer.normals ?? null
                    uniforms.tTransmissionTraceMaterials.value = tracer.materials
                    uniforms.tTransmissionTraceClipping.value = tracer.clipping
                    uniforms.transmissionTraceSelf.value = tracer.materialIndex.get(material) ?? -1
                }
                // the id is per object, the material can be shared: three uploads the material uniforms only when the
                // material changes, so make it upload them for this object
                (renderer as any).resetCurrentMaterial?.()
            }
        },
        computeCacheKey: (material) => {
            const d = defines(material)
            return isOn(material) ? `tr${d.TRANSMISSION_DEPTH_AWARE}${d.TRANSMISSION_MODEL}${d.TRANSMISSION_HAS_DEPTH}${d.TRANSMISSION_MARCH_STEPS}${d.TRANSMISSION_OUTPUT_RAW}${d.TRANSMISSION_DENOISED}${d.PERSPECTIVE_CAMERA}${d.TRANSMISSION_TRACE_CLIPPING}${d.TRANSMISSION_MEDIA_DISPERSION}` : 'tr0'
        },
    }
}

declare module '../../core/IMaterial' {
    interface IMaterialUserData {
        /**
         * The refraction model of this transmissive material in {@link TransmissionPlugin}; unset: the plugin's
         * {@link TransmissionPlugin.refractionModel}.
         */
        transmissionRefractionModel?: TransmissionRefractionModel
    }
}
