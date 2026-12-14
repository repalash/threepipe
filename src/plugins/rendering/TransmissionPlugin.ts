import {Material, Matrix4, ShaderChunk, Texture, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget} from 'three'
import {onChange, serialize} from 'ts-browser-helpers'
import {uiDropdown, uiFolderContainer, uiMonitor, uiSlider, UiObjectConfig, uiToggle} from 'uiconfig.js'
import {AViewerPluginSync, ThreeViewer} from '../../viewer'
import {IMaterial, IWebGLRenderer} from '../../core'
import {MaterialExtension, uiConfigMaterialExtension} from '../../materials'
import {TransmissionRenderHook} from '../../postprocessing'
import {shaderReplaceString} from '../../utils'
import {GBufferPlugin} from '../pipeline/GBufferPlugin'
import unpackGbuffer from '../pipeline/shaders/GBufferPlugin.unpack.glsl'
import cameraHelpers from '../../utils/shaders/cameraHelpers.glsl'
import transmissionDepthAware from './shaders/transmissionDepthAware.glsl'
import transmissionRefraction from './shaders/transmissionRefraction.glsl'
import {hasVisibleTransmissive, makeTransmissionColorSpaceExtension, TransmissionBlurPass} from './transmission/TransmissionBlurPass'
import {TransmissionBackfacePass} from './transmission/TransmissionBackfacePass'
import {TRANSMISSION_REFRACTION_MODELS, TransmissionRefractionModel} from './transmission/TransmissionRefraction'

export type TransmissionBlurMode = 'mipmap' | 'gaussian' | 'depth-aware'

/**
 * Transmission Plugin
 *
 * Better glass for `PhysicalMaterial` with `transmission` (three's MeshPhysicalMaterial): how rough glass blurs the
 * scene behind it ({@link mode}), and where thick glass looks through itself ({@link refractionModel}).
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
 * {@link refractionModel}: two refractions through the object's real back surface ('backface', from
 * {@link TransmissionBackfacePass}), a sphere or slab proxy, no offset ('thin'), or three's fixed step ('fixed'), and the
 * exit ray traced to the opaque scene behind (G-buffer depth). A material can have its own model
 * (`material.userData.transmissionRefractionModel`, "Refraction model" in the material UI).
 *
 * A pass runs only for what needs it: the blur chain in the modes other than 'mipmap' while a transmissive object is
 * visible (it is also the linear full-resolution copy that smooth glass samples), and the back faces when a material in
 * the view has that model. Without visible glass it adds no pass and allocates no target. 'mipmap' with 'fixed' is
 * three's shader and render as before.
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
     * Default 0, from path-traced references: with 1, a solid glass sphere (thickness 0.8) was much blurrier than the
     * reference, with 0 closest (a thin slab hardly changes). Small-angle optics agree: the curved exit surface of a
     * solid refocuses the spread of the first interface (for a ball, the spread on the wall is that of a thin glass at
     * the exit, so the gap alone). A thick flat slab on a surface would need about 0.5 (the first interface turns the
     * ray by (1 - 1 / ior) of the facet tilt).
     */
    @uiSlider('Thickness weight', [0, 2], 0.01, (that: TransmissionPlugin) => ({hidden: () => that.mode !== 'depth-aware'}))
    @serialize()
    @onChange(TransmissionPlugin.prototype.setDirty)
        thicknessWeight = 0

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
     *   view), right for solid glass and resin; hollow glass refracts as if solid.
     * - 'sphere', 'slab': two refractions through the sphere of diameter `thickness` tangent at the pixel, or a slab of
     *   parallel faces `thickness` apart (Unity HDRP Refraction.hlsl, Filament).
     * - 'thin': no offset (windows, sheets).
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

    readonly materialExtension = makeTransmissionColorSpaceExtension()
    readonly refractionExtension = makeTransmissionRefractionExtension(this)

    private _pass?: TransmissionBlurPass
    private _backfacePass?: TransmissionBackfacePass

    get pass(): TransmissionBlurPass | undefined {
        return this._pass
    }

    get backfacePass(): TransmissionBackfacePass | undefined {
        return this._backfacePass
    }

    constructor(enabled = true) {
        super()
        this.enabled = enabled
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
        if (this._backfacePass) this._backfacePass.enabled = enabled // it skips itself when no 'backface' material is in the view
        this._viewer?.setDirty()
    }

    onAdded(viewer: ThreeViewer): void {
        super.onAdded(viewer)
        viewer.materialManager.registerMaterialExtension(this.materialExtension)
        viewer.materialManager.registerMaterialExtension(this.refractionExtension)
        this._pass = new TransmissionBlurPass(viewer.renderManager)
        this._backfacePass = new TransmissionBackfacePass(viewer.renderManager)
        // thickness 0 is thin-walled: the shader does not read the back faces then
        this._backfacePass.isBackfaceMaterial = (m) => (m as any).isMeshPhysicalMaterial === true && (m as any).thickness > 0 &&
            this.refractionModelOf(m) === 'backface'
        viewer.renderManager.renderPass.transmissionHook = this
        this.setDirty()
    }

    onRemove(viewer: ThreeViewer): void {
        // The colour-space extension only follows the transmission target; the refraction one turns itself off without
        // the passes (refractionDefines), so both are correct on materials that keep them.
        viewer.materialManager.unregisterMaterialExtension(this.materialExtension)
        viewer.materialManager.unregisterMaterialExtension(this.refractionExtension)
        const renderPass = viewer.renderManager.renderPass
        if (renderPass.transmissionHook === this) renderPass.transmissionHook = undefined
        this._pass?.dispose()
        this._pass = undefined
        this._backfacePass?.dispose()
        this._backfacePass = undefined
        viewer.setDirty()
        super.onRemove(viewer)
    }

    /**
     * @internal TransmissionRenderHook (ExtendedRenderPass): runs the passes the transmission render needs, when a
     * transmissive object is visible: the back faces ({@link backfacePass}), then the Gaussian mip chain of `source`
     * ({@link pass}). Returns the target of the chain, or undefined to use `source` (no chain: 'mipmap', not supported,
     * or nothing transmissive is visible).
     */
    beforeTransmission(renderer: IWebGLRenderer, source: WebGLRenderTarget): WebGLRenderTarget | undefined {
        const renderPass = this._viewer?.renderManager.renderPass
        const scene = renderPass?.scene, camera = renderPass?.camera
        const blurPass = this._pass?.enabled ? this._pass : undefined
        const backfacePass = this._backfacePass?.enabled ? this._backfacePass : undefined
        if (!blurPass && !backfacePass || !scene || !camera) return undefined
        if (!hasVisibleTransmissive(scene, camera)) return undefined
        backfacePass?.render(renderer, scene, camera, source.width, source.height)
        return blurPass?.render(renderer, source)
    }

    /**
     * @internal for the refraction extension: the defines of this render of a material (all 0: not patched, three's
     * shader). The G-buffer and the back faces are of the main view only, so only screen-space renders while the
     * plugin is enabled get a model or the depth.
     */
    refractionDefines(material: Material, renderer: WebGLRenderer): {depthAware: 0 | 1, model: number, depth: 0 | 1} {
        const ud = (renderer as IWebGLRenderer).userData
        if (!this._pass || this.isDisabled() || material.userData.pluginsDisabled || ud?.screenSpaceRendering === false)
            return {depthAware: 0, model: 0, depth: 0}
        // a transmissive material drawn into the G-buffer (renderToGBuffer) is in its depth itself
        const inGBuffer = (material.userData.renderToDepth ?? material.userData.renderToGBuffer) === true
        const depth = !inGBuffer && this.depthAvailable ? 1 : 0
        const target = this._pass.target
        const depthAware = depth && this.mode === 'depth-aware' && !!target && this._pass.enabled &&
            ud?.transmissionRenderTarget === target ? 1 : 0 // the chain is sampled, not the mipmaps
        const model = TRANSMISSION_REFRACTION_MODELS.indexOf(this.refractionModelOf(material))
        return {depthAware, model, depth}
    }

    /**
     * @internal for the refraction extension: the depth of the G-buffer and the near and far planes it was packed with
     * (the GBufferPlugin renders it with the same camera).
     * Set here only for the renders that use them, instead of with the shared updaters of the camera and the G-buffer,
     * which would also run for every other physical material.
     */
    /**
     * @internal for the refraction extension: whether the camera of this render (scene.renderCamera, which the G-buffer
     * is rendered with: the main camera, or a virtual one of VirtualCamerasPlugin) is a perspective camera
     */
    get perspectiveCamera(): boolean {
        return (this._viewer?.scene.renderCamera as any)?.isPerspectiveCamera === true
    }

    updateDepthUniforms(uniforms:{tNormalDepth: {value: Texture | null}, cameraNearFar: {value: Vector2}, projection: {value: Matrix4}}): void {
        const viewer = this._viewer
        if (!viewer) return
        uniforms.tNormalDepth.value = viewer.getPlugin(GBufferPlugin)?.normalDepthTexture ?? null
        const camera = viewer.scene.renderCamera
        uniforms.cameraNearFar.value.set(camera.near, camera.far)
        uniforms.projection.value.copy(camera.projectionMatrix)
    }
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
        transmissionObjectId: {value: 0},
        transmissionRayThickness: {value: 1},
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
            const callSingle = 'getTransmissionSample( refractionCoords, roughness, ior )'
            const callDispersion = 'getTransmissionSample( refractionCoords, roughness, iors[ i ] )'
            let chunk = ShaderChunk.transmission_pars_fragment
            if (refraction) {
                const args = 'position, n, v, thickness, modelMatrix, viewMatrix, projMatrix, refractedRayExit )'
                chunk = shaderReplaceString(chunk, callSingle, 'getTransmissionSampleRefraction( refractionCoords, roughness, ior, ' + args)
                chunk = shaderReplaceString(chunk, callDispersion, 'getTransmissionSampleRefraction( refractionCoords, roughness, iors[ i ], ' + args)
                // after the sample in both branches: the path of the model for Beer's law
                chunk = shaderReplaceString(chunk, 'volumeAttenuation( length( transmissionRay ),', 'volumeAttenuation( transmissionPathLength,', {replaceAll: true})
            } else {
                const args = 'position, n, refractedRayExit, length( transmissionRay ), viewMatrix, projMatrix )'
                chunk = shaderReplaceString(chunk, callSingle, 'getTransmissionSampleDepthAware( refractionCoords, roughness, ior, ' + args)
                chunk = shaderReplaceString(chunk, callDispersion, 'getTransmissionSampleDepthAware( refractionCoords, roughness, iors[ i ], ' + args)
            }
            chunk = shaderReplaceString(chunk, 'vec4 getIBLVolumeRefraction(',
                // <packing> is already included by the physical shader, cameraHelpers.glsl must not include it again
                '\n#ifndef THREE_PACKING_INCLUDED\n#define THREE_PACKING_INCLUDED\n#endif\n' +
                unpackGbuffer + '\n' + cameraHelpers + '\n' +
                transmissionDepthAware + '\n' + (refraction ? transmissionRefraction + '\n' : ''), {prepend: true})
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <transmission_pars_fragment>', chunk)
        },
        onObjectRender: (object, material, renderer) => {
            if (!((material as any).transmission > 0)) return
            const {depthAware, model, depth} = plugin.refractionDefines(material, renderer)
            const steps = [8, 16, 32].includes(plugin.traceSteps) ? plugin.traceSteps : 32
            // for cameraHelpers.glsl (viewZ from the depth), the camera the G-buffer was rendered with; a string as the
            // camera's updateShaderProperties sets it (an extension with the camera in its updaters writes it here too)
            const perspective = plugin.perspectiveCamera ? '1' : '0'
            const d = material.defines ?? (material.defines = {})
            if (d.TRANSMISSION_DEPTH_AWARE !== depthAware || d.TRANSMISSION_MODEL !== model || d.TRANSMISSION_HAS_DEPTH !== depth ||
                d.TRANSMISSION_MARCH_STEPS !== steps || d.PERSPECTIVE_CAMERA !== perspective) {
                d.TRANSMISSION_DEPTH_AWARE = depthAware
                d.TRANSMISSION_MODEL = model
                d.TRANSMISSION_HAS_DEPTH = depth
                d.TRANSMISSION_MARCH_STEPS = steps
                d.PERSPECTIVE_CAMERA = perspective
                material.needsUpdate = true
            }
            if (depthAware) {
                uniforms.transmissionBlurStepVariance.value = plugin.pass!.stepVariance
                uniforms.transmissionThicknessWeight.value = plugin.thicknessWeight
            }
            if (depth) plugin.updateDepthUniforms(uniforms)
            if (model > 0) {
                uniforms.transmissionRayThickness.value = plugin.traceThickness
                const backfacePass = plugin.backfacePass
                uniforms.tTransmissionBackface.value = backfacePass?.target?.texture ?? null
                uniforms.transmissionObjectId.value = backfacePass?.idOf(object) ?? 0;
                // the id is per object, the material can be shared: three uploads the material uniforms only when the
                // material changes, so make it upload them for this object
                (renderer as any).resetCurrentMaterial?.()
            }
        },
        computeCacheKey: (material) => {
            const d = defines(material)
            return isOn(material) ? `tr${d.TRANSMISSION_DEPTH_AWARE}${d.TRANSMISSION_MODEL}${d.TRANSMISSION_HAS_DEPTH}${d.TRANSMISSION_MARCH_STEPS}${d.PERSPECTIVE_CAMERA}` : 'tr0'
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
