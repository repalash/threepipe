import type {ICamera, IMaterial, IMaterialParameters, IObject3D, PhysicalMaterial} from '../../core'
import {
    BackSide,
    Blending,
    BufferGeometry,
    Camera,
    DepthModes,
    DoubleSide,
    FrontSide,
    GLSL1,
    GLSL3, Group,
    NoBlending,
    NormalMapTypes,
    ObjectSpaceNormalMap,
    Object3D,
    Scene,
    ShaderMaterialParameters,
    Side,
    TangentSpaceNormalMap,
    Texture,
    UniformsLib,
    UniformsUtils,
    Vector2,
    Vector4,
    WebGLRenderer,
} from 'three'
import GBufferMatVert from './shaders/GBufferPlugin.mat.vert.glsl'
import GBufferMatFrag from './shaders/GBufferPlugin.mat.frag.glsl'
import {type MaterialExtension, updateMaterialDefines} from '../../materials'
import {ShaderMaterial2} from '../../core/material/ShaderMaterial2'

export interface GBufferUpdaterContext {
    material: IMaterial, renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, object: Object3D
}
export interface GBufferUpdater {
    updateGBufferFlags: (data: Vector4, context: GBufferUpdaterContext) => void
}

/**
 * Renders DepthNormal to a texture and flags to another
 */
export class GBufferMaterial extends ShaderMaterial2 {

    constructor(multipleRT = true, parameters?: ShaderMaterialParameters & IMaterialParameters) {
        super({
            vertexShader: GBufferMatVert,
            fragmentShader: GBufferMatFrag,
            uniforms: UniformsUtils.merge([
                UniformsLib.common,
                UniformsLib.bumpmap,
                UniformsLib.normalmap,
                UniformsLib.displacementmap,
                {
                    cameraNearFar: {value: new Vector2(0.1, 1000)}, // this has to be set from outside
                    flags: {value: new Vector4(255, 255, 255, 255)},
                    tFrontDepth: {value: null},
                    frontDepthSize: {value: new Vector2(1, 1)},
                },
            ]),
            defines: {
                // eslint-disable-next-line @typescript-eslint/naming-convention
                IS_GLSL3: multipleRT ? '1' : '0',
            },
            glslVersion: multipleRT ? GLSL3 : GLSL1,
            ...parameters,
        })
        this.reset()
    }

    readonly isGBufferMaterial = true

    flagUpdaters: Map<string, GBufferUpdater['updateGBufferFlags']> = new Map()

    /**
     * The materials whose objects this material draws with only the flags output: no depth, no normal and no depth
     * write, with the depth test of the material of the object. The objects of the other materials are drawn as usual.
     * GBufferPlugin sets it to `GBufferRenderPass.flagsOnlyMaterials`, the materials with `userData.renderToFlags`
     * that are not drawn into the GBuffer. Only with multiple render targets (`multipleRT`).
     */
    flagsOnlyMaterials?: Set<IMaterial>

    /** Set during a flags-only draw: the number of color attachments of the target, and the state to put back */
    private _flagsOnlyDraw?: {attachments: number, depthWrite: boolean, depthTest: boolean, depthFunc: DepthModes, blending: Blending}

    normalMapType: NormalMapTypes = TangentSpaceNormalMap
    flatShading = false

    /**
     * Set by GBufferPlugin on its per-material variants ({@link GBufferPlugin.materialVariants}): the material is forced
     * on the objects of one kind of source material (`forcedOverrideMaterial`), and draws them from the object's own
     * material (`currentMaterial`) with the full setup (normal, bump and displacement maps, side). The extensions are
     * registered once when the variant is made, and `needsUpdate` is set only when its defines change, so three.js keeps
     * its program between draws and frames. The shared material (`false`) registers the extensions of each draw's
     * material and sets `needsUpdate` on every draw, which makes three.js rebuild the program parameters and cache key
     * of every draw.
     */
    stableSource = false

    /**
     * Render the other side of the material. Set by {@link GBufferPlugin.requestBackfaces}
     */
    backfaces = false

    /**
     * Normal-depth texture of the front faces. Back faces in front of it are discarded when {@link backfaces} is set.
     */
    frontDepth?: Texture

    private _sideBeforeBackfaces?: Side

    /**
     * The material of the object in the current draw (see {@link IMaterial.sourceMaterial}): the material extensions
     * read the settings of the source material from it. Set before the extensions' `onObjectRender`, cleared after the
     * draw.
     */
    sourceMaterial?: IMaterial

    /** The extensions of the source material that the shared material registered for the current draw */
    private _drawExtensions?: MaterialExtension[]

    onBeforeRender(renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, object: Object3D, group: Group) {
        let isOverridden = false

        let material = this._sourceMaterial((object as any).material, group)
        if (material === this as any) {
            material = this._sourceMaterial((object as IObject3D).currentMaterial, group)
            // a variant of GBufferPlugin draws the object's own material; another GBuffer material set on the object
            // (customGBufferMaterial) is the object's look and only takes the alpha from it
            isOverridden = !this.stableSource
        }
        // before super, which calls the onObjectRender of the extensions: they read the source material from it
        this.sourceMaterial = material || undefined
        // the shared material draws the objects of all materials: it registers the extensions of each draw's material,
        // before super too, so that their onObjectRender runs for this draw. A variant registered them when it was made.
        if (!this.stableSource && material?.materialExtensions?.length) {
            // only the ones it does not have: onAfterRender removes these, not the material's own
            const own = this.materialExtensions || []
            const added = material.materialExtensions.filter(e => !own.includes(e))
            if (added.length) {
                this.registerMaterialExtensions(added)
                this._drawExtensions = added
            }
        }

        super.onBeforeRender(renderer, scene, camera, geometry, object, group)

        if (!material) return

        this._beginFlagsOnlyDraw(renderer, object, group, material)

        const setMap = (key: keyof IMaterial) => {
            const map = material[key]
            // also cleared when the material has none: a GBuffer material set on the object is not reset after its draw
            this.uniforms[key].value = map || null
            if (!map) return
            if (!this.uniforms[key + 'Transform']) console.error('GBufferMaterial: ' + key + 'Transform is not defined in uniform')
            else {
                if ((map as Texture).isTexture)
                    renderer.materials.refreshTransformUniform((map as Texture), this.uniforms[key + 'Transform'])
            }
        }

        // the alpha of the material, also for a GBuffer material set on the object (customGBufferMaterial): the pixels
        // that the material cuts (its opacity times its map and alphaMap alpha, under alphaTest or alphaHash) are not
        // written, as in the render
        setMap('map')
        setMap('alphaMap')
        this.uniforms.opacity.value = material.opacity ?? 1
        // the alpha test of the material: none with alphaTest 0, as in the render (an opaque material ignores the alpha of
        // its texture). A flags-only draw (an overlay, drawn with blending) always leaves out the pixels with an alpha of
        // about 0, which add no colour
        const alphaTest = material.alphaTest ?? 0
        this.alphaTest = this._flagsOnlyDraw ? Math.max(alphaTest, 1e-4) : alphaTest
        // three.js sets the alphaTest uniform only for its own materials, not for a ShaderMaterial
        this.uniforms.alphaTest.value = this.alphaTest
        if (material.alphaHash !== undefined) this.alphaHash = material.alphaHash
        // three.js compiles the map chunks only for a material with its own `map` (`alphaMap`), so they are defined here,
        // with the UV set of each texture (`Texture.channel`, as getChannel in WebGLPrograms.js)
        const map = this.uniforms.map.value as Texture | null
        const alphaMap = this.uniforms.alphaMap.value as Texture | null
        const channel = (t: Texture | null) => t ? t.channel || 0 : -1
        const uvName = (c: number) => c > 0 ? 'uv' + c : 'uv'
        updateMaterialDefines({
            ['USE_MAP']: map ? 1 : undefined,
            ['MAP_UV']: map ? uvName(channel(map)) : undefined,
            ['USE_ALPHAMAP']: alphaMap ? 1 : undefined,
            ['ALPHAMAP_UV']: alphaMap ? uvName(channel(alphaMap)) : undefined,
            // an inverted alpha map (`userData.inverseAlphaMap`, as PhysicalMaterial reads it) cuts the same pixels
            ['INVERSE_ALPHAMAP']: alphaMap && material.userData.inverseAlphaMap ? 1 : undefined,
        }, this)

        if (isOverridden) {
            updateMaterialDefines({
                ['FORCED_LINEAR_DEPTH']: material.userData.forcedLinearDepth ?? undefined, // todo add to DepthBufferPlugin as well.
            }, this)

        } else {
            if (material.side !== undefined) this.side = material.side ?? DoubleSide

            // the scales negated for back side materials, as three.js does for its own (WebGLMaterials)
            setMap('bumpMap')
            if (material.bumpScale !== undefined) this.uniforms.bumpScale.value = material.side === BackSide ? -material.bumpScale : material.bumpScale

            setMap('normalMap')
            if (material.normalScale !== undefined) {
                this.uniforms.normalScale.value.copy(material.normalScale)
                if (material.side === BackSide) this.uniforms.normalScale.value.negate()
            }
            if (material.normalMapType !== undefined) this.normalMapType = material.normalMapType
            if (material.flatShading !== undefined) this.flatShading = material.flatShading

            setMap('displacementMap')
            if (material.displacementScale !== undefined) this.uniforms.displacementScale.value = material.displacementScale
            if (material.displacementBias !== undefined) this.uniforms.displacementBias.value = material.displacementBias

            if (material.wireframe !== undefined) this.wireframe = material.wireframe
            if (material.wireframeLinewidth !== undefined) this.wireframeLinewidth = material.wireframeLinewidth

            updateMaterialDefines({
                ['ALPHA_I_RGBA_PACKING']: material.userData.ALPHA_I_RGBA_PACKING ? 1 : undefined,
                ['FORCED_LINEAR_DEPTH']: material.userData.forcedLinearDepth ?? undefined, // todo add to DepthBufferPlugin as well.
            }, this)
        }

        // the normal, bump and displacement maps (set above, none for a GBuffer material set on the object): three.js
        // compiles their chunks only for a material with its own maps, as `map` above. With a tangent attribute, the
        // render uses it for the normal map (USE_TANGENT), the G-buffer the derivative frame of normal_fragment_begin
        const normalMap = this.uniforms.normalMap.value as Texture | null
        const bumpMap = this.uniforms.bumpMap.value as Texture | null
        const displacementMap = this.uniforms.displacementMap.value as Texture | null
        const uses = (c: number) => [map, alphaMap, normalMap, bumpMap, displacementMap].some(t => channel(t) === c) ? 1 : undefined
        updateMaterialDefines({
            ['USE_NORMALMAP']: normalMap ? 1 : undefined,
            ['NORMALMAP_UV']: normalMap ? uvName(channel(normalMap)) : undefined,
            ['USE_NORMALMAP_TANGENTSPACE']: normalMap && this.normalMapType === TangentSpaceNormalMap ? 1 : undefined,
            ['USE_NORMALMAP_OBJECTSPACE']: normalMap && this.normalMapType === ObjectSpaceNormalMap ? 1 : undefined,
            ['USE_BUMPMAP']: bumpMap ? 1 : undefined,
            ['BUMPMAP_UV']: bumpMap ? uvName(channel(bumpMap)) : undefined,
            // the legacy bump scale of the source (`legacyBumpScale`): bumpmap_pars_fragment is patched for it (MaterialManager)
            ['BUMP_MAP_SCALE_LEGACY']: bumpMap && material.defines?.BUMP_MAP_SCALE_LEGACY !== undefined ? '1' : undefined,
            ['USE_DISPLACEMENTMAP']: displacementMap ? 1 : undefined,
            ['DISPLACEMENTMAP_UV']: displacementMap ? uvName(channel(displacementMap)) : undefined,
            ['USE_UV1']: uses(1),
            ['USE_UV2']: uses(2),
            ['USE_UV3']: uses(3),
        }, this)

        // flip the side, restored in onAfterRender (the same material can be used for multiple objects)
        // three.js negates the normal and bump scales of a back side material: the flip changes that in every case
        if (this.backfaces) {
            this._sideBeforeBackfaces = this.side
            this.side = this.side === BackSide ? FrontSide : BackSide
            this.uniforms.normalScale.value.negate()
            this.uniforms.bumpScale.value = -this.uniforms.bumpScale.value
        }
        const front = this.backfaces ? this.frontDepth : undefined
        this.uniforms.tFrontDepth.value = front ?? null
        if (front) this.uniforms.frontDepthSize.value.set(front.image?.width || 1, front.image?.height || 1)
        updateMaterialDefines({['GBUFFER_BACKFACES']: front ? 1 : undefined}, this)

        const flags = this.uniforms.flags.value
        this._updateFlagsUniform(flags, material, renderer, scene, camera, geometry, object)

        ;(camera as ICamera).updateShaderProperties(this) // for cameraNearFar

        this.uniformsNeedUpdate = true

        // todo: do the same in DepthBufferPlugin and NormalBufferPlugin
        // a variant's defines change only with its key (updateMaterialDefines above sets needsUpdate then); the shared
        // material rebuilds the program parameters of every draw, for the extensions of the source material
        if (!this.stableSource) {
            // this.transparent = true
            this.needsUpdate = true
        }
        // @ts-expect-error todo add to type
        renderer.resetCurrentMaterial && renderer.resetCurrentMaterial()

    }

    /**
     * The material of the object for this draw: with a material array, the one of the geometry group, as in the render
     * (its alpha cut and settings, not the ones of the first material)
     */
    private _sourceMaterial(material: IMaterial | IMaterial[] | null | undefined, group: Group | null) {
        return (Array.isArray(material) ? material[(group as {materialIndex?: number} | null)?.materialIndex ?? 0] : material) as (IMaterial & Partial<PhysicalMaterial>) | undefined
    }

    /**
     * A flags-only draw (see {@link flagsOnlyMaterials}): the draw buffers of the target are set to the flags texture
     * (location 1) only, so the depth and normal (location 0) are not written. three.js sets all the attachments as draw
     * buffers of a target with multiple textures, {@link _endFlagsOnlyDraw} puts them back. The flags are bits, so the draw
     * has no blending: the pass draws these materials in its transparent pass, and a GBuffer material of the object (its
     * `customGBufferMaterial`) is made transparent there, which would blend the flags with the ones behind.
     */
    private _beginFlagsOnlyDraw(renderer: WebGLRenderer, object: Object3D, group: Group|null, material: IMaterial) {
        if (!this.flagsOnlyMaterials || this.glslVersion !== GLSL3) return
        // the material of the object that the pass looked at: this one for a custom GBuffer material (fat lines)
        const objectMaterial = (object as IObject3D).material
        const drawn = Array.isArray(objectMaterial) ? objectMaterial[(group as any)?.materialIndex ?? 0] : objectMaterial
        if (!drawn || !this.flagsOnlyMaterials.has(drawn)) return
        const attachments = renderer.getRenderTarget()?.textures.length ?? 1
        if (attachments < 2) return
        const gl = renderer.getContext() as WebGL2RenderingContext
        gl.drawBuffers(Array.from({length: attachments}, (_, i) => i === 1 ? gl.COLOR_ATTACHMENT1 : gl.NONE))
        this._flagsOnlyDraw = {attachments, depthWrite: this.depthWrite, depthTest: this.depthTest, depthFunc: this.depthFunc, blending: this.blending}
        this.depthWrite = false
        this.blending = NoBlending
        // the same pixels as the source material: its depth test and depth function (an x-ray overlay uses GreaterDepth)
        this.depthTest = material.depthTest
        this.depthFunc = material.depthFunc
    }

    private _endFlagsOnlyDraw(renderer: WebGLRenderer) {
        const d = this._flagsOnlyDraw
        if (!d) return
        this._flagsOnlyDraw = undefined
        const gl = renderer.getContext() as WebGL2RenderingContext
        gl.drawBuffers(Array.from({length: d.attachments}, (_, i) => gl.COLOR_ATTACHMENT0 + i))
        this.depthWrite = d.depthWrite
        this.depthTest = d.depthTest
        this.depthFunc = d.depthFunc
        this.blending = d.blending
    }

    protected _updateFlagsUniform(flags: Vector4, material: IMaterial & Partial<PhysicalMaterial>, renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, object: Object3D) {
        /*
         GBuffer Flags has the following data
         1st Rendertarget has Depth and Normal buffers
         2nd Render Target::
          x : Empty
          y : first 3 bits lut index, second 5 bits bevel radius
          z : material id (userData.gBufferData?.materialId, userData.matId)
          w : this field is for setting bits - lutEnable-0, tonemap-1, bloom-2, ssao(cast)-3, dof-4, diamondMask-5
        */

        flags.set(255, 255, 255, 255)

        const materialId = material.userData.gBufferData?.materialId ?? material.userData.matId // matId for backward compatibility
        flags.z = materialId || 0

        this.flagUpdaters.forEach((updater) => updater(flags, {
            material,
            renderer,
            scene,
            camera,
            geometry,
            object,
        }))

        flags.x /= 255
        flags.y /= 255
        flags.z /= 255
        flags.w /= 255
    }

    onAfterRender(renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, object: Object3D, group: Group) {
        super.onAfterRender(renderer, scene, camera, geometry, object, group)
        this._endFlagsOnlyDraw(renderer)
        if (this._sideBeforeBackfaces !== undefined) {
            this.side = this._sideBeforeBackfaces
            this._sideBeforeBackfaces = undefined
            this.uniforms.normalScale.value.negate()
            this.uniforms.bumpScale.value = -this.uniforms.bumpScale.value
        }
        this.sourceMaterial = undefined
        // the extensions the shared material registered for this draw (also for a GBuffer material set on the object)
        if (this._drawExtensions) {
            this.unregisterMaterialExtensions(this._drawExtensions)
            this._drawExtensions = undefined
        }

        const material = this._sourceMaterial((object as any).material, group)
        if (!material || material === this as any) return

        this.reset()
    }

    reset() {
        this.uniforms.map.value = null
        this.side = DoubleSide
        this.uniforms.alphaMap.value = null
        this.uniforms.opacity.value = 1
        this.alphaTest = 0.001
        this.alphaHash = false

        this.uniforms.bumpMap.value = null
        this.uniforms.bumpScale.value = 1

        this.uniforms.normalMap.value = null
        this.uniforms.normalScale.value.set(1, 1)
        this.normalMapType = TangentSpaceNormalMap
        this.flatShading = false

        this.uniforms.displacementMap.value = null
        this.uniforms.displacementScale.value = 1
        this.uniforms.displacementBias.value = 0

        this.uniforms.flags.value.set(255, 255, 255, 255)

        this.wireframe = false
        this.wireframeLinewidth = 1
    }
}


/**
 * @deprecated use GBufferMaterial instead
 */
export class DepthNormalMaterial extends GBufferMaterial {
    constructor(multipleRT: boolean, parameters?: ShaderMaterialParameters & IMaterialParameters) {
        super(multipleRT, parameters)
        console.warn('DepthNormalMaterial is deprecated, use GBufferMaterial instead')
    }
}
