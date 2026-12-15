import {
    ClampToEdgeWrapping,
    Color,
    DepthTexture,
    FloatType,
    IUniform,
    NoBlending,
    Texture,
    TextureDataType,
    UnsignedByteType,
    UnsignedIntType,
    UnsignedShortType,
    WebGLRenderTarget,
} from 'three'
import {GBufferRenderPass} from '../../postprocessing'
import {ThreeViewer, ViewerRenderManager} from '../../viewer'
import {MaterialExtension} from '../../materials'
import {PipelinePassPlugin} from '../base/PipelinePassPlugin'
import {uiFolderContainer, uiImage, uiToggle} from 'uiconfig.js'
import {shaderReplaceString} from '../../utils'
import GBufferUnpack from './shaders/GBufferPlugin.unpack.glsl'
import {ICamera, IMaterial, IObject3D, IRenderManager, IScene, ITexture} from '../../core'
import {GBufferMaterial, GBufferUpdater} from './GBufferMaterial'
import {IRenderTarget} from '../../rendering'

export type GBufferPluginTarget = WebGLRenderTarget & IRenderTarget
// export type GBufferPluginTarget = WebGLRenderTarget
export type GBufferPluginPass = GBufferRenderPass<'gbuffer', GBufferPluginTarget|undefined>

/**
 * G-Buffer Plugin
 *
 * Adds a pre-render pass to render the g-buffer(depth+normal+flags) to render target(s) that can be used as gbuffer and for postprocessing.
 * @category Plugins
 */
@uiFolderContainer('G-Buffer Plugin')
export class GBufferPlugin
    extends PipelinePassPlugin<GBufferPluginPass, 'gbuffer'> {

    readonly passId = 'gbuffer'
    public static readonly PluginType = 'GBuffer'

    target?: GBufferPluginTarget

    // @uiConfig({readOnly: true}) //  todo: fix bug in uiconfig or tpImageGenerator because of which 0 index is not showing in the UI, when we uncomment this
    textures: Texture[] = []

    @uiImage(undefined, {readOnly: true})
    get normalDepthTexture(): ITexture|undefined {
        return this.textures[0]
    }

    @uiImage(undefined, {readOnly: true})
    get flagsTexture(): ITexture|undefined {
        return this.textures[1]
    }

    @uiImage(undefined, {readOnly: true})
    get depthTexture(): (ITexture&DepthTexture)|undefined {
        return this.target?.depthTexture ?? undefined
    }

    // @uiConfig() // not supported in this material yet
    material?: GBufferMaterial

    /**
     * Draw each kind of opaque material with its own GBufferMaterial (a variant per key of the shader inputs: maps and
     * their UV sets, normal, bump and displacement maps, side, alpha test, extensions), forced on its objects for the
     * pass. A variant keeps its program, so three.js reuses it at once. Off, the shared {@link material} draws every
     * object and reconfigures itself for each draw: three.js then rebuilds the program parameters and the cache key of
     * every draw (getParameters, getProgramCacheKey), ~2 KB of garbage a draw. Transparent, transmissive and
     * multi-material objects, objects with a `customGBufferMaterial` or a `forcedOverrideMaterial` use the shared
     * material either way.
     */
    @uiToggle('Material variants')
        materialVariants = true

    private readonly _backfaceUsers = new Set<unknown>()
    /** True during the back-face render: a variant made then draws back faces too. */
    private _drawingBackfaces = false

    /**
     * The back faces of the objects (see {@link requestBackfaces}), after the first render that drew them: the nearest back
     * face behind each pixel, with the normal and depth packing of {@link normalDepthTexture} (depth 1 where there is none).
     */
    backfaceTarget?: GBufferPluginTarget

    @uiImage(undefined, {readOnly: true})
    get backfaceTexture(): ITexture|undefined {
        return this.backfaceTarget?.texture as ITexture|undefined
    }

    /**
     * Whether a user asked for the back faces ({@link requestBackfaces}).
     */
    get rendersBackfaces(): boolean {
        return this._backfaceUsers.size > 0
    }

    /**
     * Ask for the back faces of the objects, or stop asking (`need` false). While a user asks, the pass draws the objects of
     * the G-buffer a second time with the other side of their materials (the back faces of a double-sided one) into
     * {@link backfaceTarget}: the nearest back face behind each pixel. The material variants draw them, so the alpha cut,
     * displacement and skinning are the same as in the first draw. Screen-space effects read it as the thickness of the
     * objects, with the packing of {@link normalDepthTexture} (`unpackDepth(texture2D(backfaceTexture, uv).xy)` of the unpack
     * snippet); SSReflectionPlugin does. It is not added to {@link unpackExtension}: a shader that reads it declares its own
     * sampler (declared in every shader of the G-buffer, it slowed passes that do not read it on a Metal GPU). It costs a
     * second draw of the opaque objects; it is freed when no user asks for it.
     * @param user - any key, the same one to stop asking
     * @param need - false to stop asking
     */
    requestBackfaces(user: unknown, need = true) {
        const had = this.rendersBackfaces
        if (need) this._backfaceUsers.add(user)
        else this._backfaceUsers.delete(user)
        if (had === this.rendersBackfaces) return
        if (!this.rendersBackfaces) this._disposeBackfaceTarget()
        this.setDirty()
    }

    // made on the first back-face render
    protected _getBackfaceTarget() {
        if (this.backfaceTarget || !this._viewer) return this.backfaceTarget
        this.backfaceTarget = this._viewer.renderManager.createTarget<GBufferPluginTarget>({
            depthBuffer: true,
            samples: 0,
            type: this.bufferType,
            wrapS: ClampToEdgeWrapping,
            wrapT: ClampToEdgeWrapping,
        })
        this.backfaceTarget.texture.name = 'gbufferBackfaceNormalDepth'
        return this.backfaceTarget
    }

    protected _disposeBackfaceTarget() {
        for (const v of this._backVariants.values()) v.dispose()
        this._backVariants.clear()
        this._backArrays = new WeakMap()
        if (!this.backfaceTarget) return
        this._viewer?.renderManager.disposeTarget(this.backfaceTarget)
        this.backfaceTarget = undefined
    }

    /**
     * The second draw of the pass, into {@link backfaceTarget}: the back-face variants of the materials ({@link _variantOf})
     * and the shared material draw the other side, no flags-only objects (the target has no flags).
     */
    protected _renderBackfaces(pass: GBufferPluginPass, render: GBufferPluginPass['render'], renderer: Parameters<GBufferPluginPass['render']>[0], deltaTime?: number, maskActive?: boolean) {
        const target = this._getBackfaceTarget()
        if (!target) return
        const front = this.normalDepthTexture
        for (const v of this._backVariants.values()) v.frontDepth = front
        const shared = this.material
        if (shared) {
            shared.backfaces = true
            shared.frontDepth = front
        }
        const frontTarget = pass.target, flagsOnly = pass.renderFlagsOnly
        pass.target = () => target
        pass.renderFlagsOnly = false
        this._drawingBackfaces = true
        try {
            render(renderer, null, undefined, deltaTime, maskActive)
        } finally {
            this._drawingBackfaces = false
            if (shared) {
                shared.backfaces = false
                shared.frontDepth = undefined
            }
            pass.renderFlagsOnly = flagsOnly
            pass.target = frontTarget
        }
    }

    private readonly _variants = new Map<string, GBufferMaterial>()
    /**
     * The variants of the back-face render ({@link requestBackfaces}): `backfaces` stays on in them, so each keeps its
     * program (switching a define in the variants of the first render twice a frame made three.js rebuild the program
     * parameters of every draw).
     */
    private readonly _backVariants = new Map<string, GBufferMaterial>()
    /** The extensions of the shared material the variants were made with (a change drops them). */
    private _variantsBase: MaterialExtension[] = []
    /** Bumped when the variants are dropped: the cached arrays of variants made before are stale. */
    private _variantsGen = 0
    private readonly _keys = new WeakMap<IMaterial, {version: number, exts: MaterialExtension[], key: string}>()
    private readonly _arrays = new WeakMap<IMaterial[], {gen: number, sources: IMaterial[], keys: string[], variants: GBufferMaterial[]}>()
    private _backArrays = new WeakMap<IMaterial[], {gen: number, sources: IMaterial[], keys: string[], variants: GBufferMaterial[]}>()

    /**
     * The key of the variant for a source material: what changes the program of a GBufferMaterial drawing it. Cached
     * until the material's version or its extensions change (three.js needs `needsUpdate` after adding or removing a map
     * too; set it after changing the userData flags read here). The extensions are compared one by one too: setting
     * `materialExtensions` directly does not change the version (registering or unregistering one does).
     */
    protected _variantKey(m: IMaterial) {
        const exts = m.materialExtensions || []
        const cached = this._keys.get(m)
        if (cached && cached.version === m.version && cached.exts.length === exts.length) {
            let same = true
            for (let i = 0; same && i < exts.length; i++) same = exts[i] === cached.exts[i]
            if (same) return cached.key
        }
        const channel = (t?: any) => t ? t.channel || 0 : -1
        const ext = (list?: MaterialExtension[]) => (list || []).map(e => e.uuid || '').join(',')
        const key = [channel(m.map), channel(m.alphaMap), m.userData.inverseAlphaMap ? 1 : 0, m.side,
            m.bumpMap ? 1 : 0, m.normalMap ? 1 : 0, (m as any).normalMapType ?? '', m.flatShading ? 1 : 0, m.displacementMap ? 1 : 0,
            m.wireframe ? 1 : 0, (m.alphaTest ?? 0) > 0 ? 1 : 0, m.alphaHash ? 1 : 0,
            m.userData.ALPHA_I_RGBA_PACKING ? 1 : 0, m.userData.forcedLinearDepth ?? '', ext(m.materialExtensions)].join('|')
        this._keys.set(m, {version: m.version, exts: [...exts], key})
        return key
    }

    /** Whether a variant can draw the material: an opaque material that the pass draws (see {@link _variantFor}). */
    protected _variantDraws(m: IMaterial | undefined) {
        if (!m || m.allowOverride === false || (m as any).isGBufferMaterial) return false
        // three.js checks the visibility of the object's material (of each group's for an array): forced on the object,
        // a variant's would stand in for it, and a hidden mesh would be drawn
        if (m.visible === false) return false
        if (m.transparent || Math.abs(m.transmission || 0) > 0 || m.userData.pluginsDisabled) return false
        return (m.userData.renderToDepth ?? m.userData.renderToGBuffer) !== false
    }

    /** The variant for a source material, made the first time its key is seen (a back-face one in the back-face render). */
    protected _variantOf(m: IMaterial): GBufferMaterial {
        const key = this._variantKey(m)
        const variants = this._drawingBackfaces ? this._backVariants : this._variants
        let v = variants.get(key)
        if (!v) {
            v = this.createMaterial()
            v.userData.isGBufferMaterial = true
            v.stableSource = true
            v.allowOverride = false
            // opaque: drawn with the opaque objects, as its source material is (the shared material is transparent, but
            // the render list sorts the objects by their own materials there)
            v.transparent = false
            v.flagUpdaters = this.material!.flagUpdaters
            v.flagsOnlyMaterials = this.material!.flagsOnlyMaterials
            v.backfaces = this._drawingBackfaces
            v.frontDepth = this._drawingBackfaces ? this.normalDepthTexture : undefined
            const exts = [...this.material!.materialExtensions || [], ...m.materialExtensions || []]
            if (exts.length) v.registerMaterialExtensions(exts)
            variants.set(key, v)
        }
        return v
    }

    /**
     * The variant (an array of variants for a material array) that draws the object in this pass, or undefined for the
     * shared material: only an upgraded mesh whose materials are all opaque materials that the pass draws (not
     * transparent or transmissive, not left out with `renderToDepth` / `renderToGBuffer` false or `pluginsDisabled`),
     * which nothing else overrides.
     */
    protected _variantFor(object: IObject3D): GBufferMaterial | GBufferMaterial[] | undefined {
        // an upgraded object (its `material` is `forcedOverrideMaterial ?? currentMaterial`): a plain three.js object would
        // not draw a forced material
        if (!this.materialVariants || !this.material || !object.isMesh || object.forcedOverrideMaterial !== undefined || object.currentMaterial === undefined) return undefined
        // compared entry by entry (this runs for every object in every frame: no string or array per call)
        const base = this.material.materialExtensions || [], made = this._variantsBase
        let same = base.length === made.length
        for (let i = 0; same && i < base.length; i++) same = base[i] === made[i]
        if (!same) { this._disposeVariants(); this._variantsBase = [...base] }
        const m = object.material
        if (!Array.isArray(m)) return m && this._variantDraws(m) ? this._variantOf(m) : undefined
        if (!m.length || !m.every(x => this._variantDraws(x))) return undefined
        // the same array for the same materials (no new array each frame)
        const arrays = this._drawingBackfaces ? this._backArrays : this._arrays
        const cached = arrays.get(m)
        // while each entry is the same material with the same key (an entry replaced in place by a material that happens
        // to have the same version, or a material whose extensions changed, needs another variant)
        if (cached && cached.gen === this._variantsGen && cached.sources.length === m.length) {
            let unchanged = true
            for (let i = 0; unchanged && i < m.length; i++) unchanged = cached.sources[i] === m[i] && cached.keys[i] === this._variantKey(m[i])
            if (unchanged) return cached.variants
        }
        const variants = m.map(x => this._variantOf(x))
        arrays.set(m, {gen: this._variantsGen, sources: [...m], keys: m.map(x => this._variantKey(x)), variants})
        return variants
    }

    private _disposeVariants() {
        for (const v of this._variants.values()) v.dispose()
        for (const v of this._backVariants.values()) v.dispose()
        this._variants.clear()
        this._backVariants.clear()
        this._variantsGen++
    }

    // @onChange(GBufferPlugin.prototype._depthPackingChanged)
    // @uiDropdown('Depth Packing', threeConstMappings.DepthPackingStrategies.uiConfig) packing: DepthPackingStrategies

    // @onChange2(GBufferPlugin.prototype._createTargetAndMaterial)
    // @uiDropdown('Buffer Type', threeConstMappings.TextureDataType.uiConfig)
    readonly bufferType: TextureDataType // cannot be changed after creation (for now)

    // @uiToggle()
    // @onChange2(GBufferPlugin.prototype._createTargetAndMaterial)
    readonly isPrimaryGBuffer: boolean // cannot be changed after creation (for now)

    // protected _depthPackingChanged() {
    //     this.material.depthPacking = this.depthPacking
    //     this.material.needsUpdate = true
    //     if (this.unpackExtension && this.unpackExtension.extraDefines) {
    //         this.unpackExtension.extraDefines.DEPTH_PACKING = this.depthPacking
    //         this.unpackExtension.setDirty?.()
    //     }
    //     this.setDirty()
    // }

    unpackExtension: MaterialExtension = {
        /**
         * Use this in shader to get the snippet
         * ```
         * // for gbuffer
         * #include <packing>
         * #define THREE_PACKING_INCLUDED
         * ```
         * or if you don't need packing include
         * ```
         * #include <gbuffer_unpack>
         * ```
         * @param shader
         */
        shaderExtender: (shader)=>{
            const includes = ['gbuffer_unpack', 'packing'] as const
            const include = includes.find(i=>shader.fragmentShader.includes(`#include <${i}>`))
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader,
                `#include <${include}>`,
                '\n' + GBufferUnpack + '\n', {append: include === 'packing'})
        },
        extraUniforms: {
            tNormalDepth: ()=>({value: this.normalDepthTexture}),
            tGBufferFlags: ()=>({value: this.flagsTexture}),
            tGBufferDepthTexture: ()=>({value: this.depthTexture}),
        },
        extraDefines: {
            // ['GBUFFER_PACKING']: BasicDepthPacking,
            ['HAS_NORMAL_DEPTH_BUFFER']: ()=>this.normalDepthTexture ? 1 : undefined,
            ['GBUFFER_HAS_DEPTH_TEXTURE']: ()=>this.depthTexture ? 1 : undefined,
            ['GBUFFER_HAS_FLAGS']: ()=>this.flagsTexture ? 1 : undefined,
            // ['HAS_FLAGS_BUFFER']: ()=>this.flagsTexture ? 1 : undefined,
            ['HAS_GBUFFER']: ()=>this.isPrimaryGBuffer && this.normalDepthTexture ? 1 : undefined,
            // LINEAR_DEPTH: 1, // to tell that the depth is linear. todo; see SSAOPlugin. also add support in DepthBufferPlugin?
        },
        priority: 100,
        isCompatible: () => true,
    }

    createMaterial() {
        const useMultiple = this._viewer?.renderManager.isWebGL2 && this.renderFlagsBuffer
        return new GBufferMaterial(useMultiple, {
            blending: NoBlending,
            transparent: true,
        })
    }

    private _isPrimaryGBufferSet = false
    protected _createTargetAndMaterial(recreateTarget = true) {
        if (!this._viewer) return
        if (recreateTarget) this._disposeTarget()
        const useMultiple = this._viewer?.renderManager.isWebGL2 && this.renderFlagsBuffer
        if (!this.target) {
            const rm = this._viewer.renderManager
            this.target = this._viewer.renderManager.createTarget<GBufferPluginTarget>(
                {
                    depthBuffer: true,
                    samples: this._viewer.renderManager.zPrepass && this.isPrimaryGBuffer && rm.msaa ? // requirement for zPrepass
                        typeof rm.msaa !== 'number' ? ViewerRenderManager.DEFAULT_MSAA_SAMPLES : rm.msaa : 0,
                    type: this.bufferType,
                    textureCount: useMultiple ? 2 : 1,
                    depthTexture: this.renderDepthTexture,
                    depthTextureType: this.depthTextureType,
                    // magFilter: NearestFilter,
                    // minFilter: NearestFilter,
                    // generateMipmaps: false,
                    // encoding: LinearEncoding,
                    wrapS: ClampToEdgeWrapping,
                    wrapT: ClampToEdgeWrapping,
                })
            if (Array.isArray(this.target.textures) && this.target.textures.length > 1) {
                this.target.textures[0].name = 'gbufferDepthNormal'
                this.target.textures[1].name = 'gbufferFlags'
                this.textures = [...this.target.textures]

                // todo flag buffer filtering?
                // const flagTexture = this.flagsTexture
                // flagTexture.generateMipmaps = false
                // flagTexture.minFilter = NearestFilter
                // flagTexture.magFilter = NearestFilter

            } else {
                this.target.texture.name = 'gbufferDepthNormal'
                this.textures.push(this.target.texture)
            }
        }

        if (!this.material) {
            this.material = this.createMaterial()
        }

        // if (this._pass) this._pass.target = this.target

        if (this.isPrimaryGBuffer) {
            this._viewer.renderManager.gbufferTarget = this.target
            this._viewer.renderManager.gbufferUnpackExtension = this.unpackExtension
            this._viewer.renderManager.screenPass.material.registerMaterialExtensions([this.unpackExtension])
            this._isPrimaryGBufferSet = true
        }
    }

    protected _disposeTarget() {
        if (!this._viewer) return
        if (this.target) {
            this._viewer.renderManager.disposeTarget(this.target)
            this.target = undefined
        }
        this.textures = []
        if (this._isPrimaryGBufferSet) { // using a separate flag as when isPrimaryGBuffer is changed, we cannot check it.
            this._viewer.renderManager.gbufferTarget = undefined
            this._viewer.renderManager.gbufferUnpackExtension = undefined
            // this._viewer.renderManager.screenPass.material.unregisterMaterialExtensions([this.unpackExtension]) // todo
            this._isPrimaryGBufferSet = false
        }
    }

    protected _createPass() {
        this._createTargetAndMaterial(true)
        if (!this.target) throw new Error('GBufferPlugin: target not created')
        if (!this.material) throw new Error('GBufferPlugin: material not created')
        this.material.userData.isGBufferMaterial = true
        const pass = new GBufferRenderPass(this.passId, ()=>this.target, this.material, new Color(1, 1, 1), 1)
        // materials with userData.renderToFlags that are not drawn into the GBuffer write only their flags
        pass.renderFlagsOnly = !!this.flagsTexture
        this.material.flagsOnlyMaterials = pass.flagsOnlyMaterials
        const preprocessMaterial = pass.preprocessMaterial
        pass.preprocessMaterial = (m) => preprocessMaterial(m, m.userData.renderToDepth) // if renderToDepth is undefined then renderToGbuffer is taken internally

        // not calling super, since we don't want to check for depth here
        // const preprocessObject = pass.preprocessObject
        pass.preprocessObject = (object: IObject3D) => {
            if (object.customGBufferMaterial) {
                const mat = object.customGBufferMaterial
                mat.allowOverride = false
                const current = object.material
                pass.forceObjectMaterial(object, mat)
                const current0 = Array.isArray(current) ? current[0] : current
                if (current0) {
                    mat.userData.renderToGBuffer = current0.userData.renderToGBuffer
                    mat.userData.renderToDepth = current0.userData.renderToDepth
                    mat.userData.renderToFlags = current0.userData.renderToFlags
                    mat.userData.pluginsDisabled = current0.userData.pluginsDisabled
                    // todo other plugin userData
                    mat.side = current0.side
                    // a hidden or faded-out line draws nothing (no depth, no normal, no flags), as in the colour pass
                    mat.visible = current0.visible
                    mat.opacity = current0.opacity
                }
                // the flags of the object come from the updaters of the plugins, as for the other objects
                if (mat instanceof GBufferMaterial && this.material) {
                    mat.flagUpdaters = this.material.flagUpdaters
                    mat.flagsOnlyMaterials = pass.flagsOnlyMaterials
                    // in the back-face render, the other side too, behind the front faces (requestBackfaces)
                    mat.backfaces = this._drawingBackfaces
                    mat.frontDepth = this._drawingBackfaces ? this.normalDepthTexture : undefined
                }
                return mat as IMaterial
            }
            const variant = this._variantFor(object)
            if (variant) {
                pass.forceObjectMaterial(object, variant)
                return variant as IMaterial | IMaterial[]
            }
            // return preprocessObject(object)
            return object.material
        }

        // const postprocessObject = pass.postprocessObject
        pass.postprocessObject = (object: IObject3D) => {
            pass.restoreObjectMaterial(object)
            // postprocessObject(object)
        }

        // the back faces, after the front (requestBackfaces)
        const renderFront = pass.render.bind(pass)
        pass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
            renderFront(renderer, writeBuffer, readBuffer, deltaTime, maskActive)
            if (this.rendersBackfaces) this._renderBackfaces(pass, renderFront, renderer, deltaTime, maskActive)
        }

        pass.before = ['render']
        pass.after = []
        pass.required = ['render']
        return pass
    }

    protected _beforeRender(scene: IScene, camera: ICamera, renderManager: IRenderManager): boolean {
        if (!super._beforeRender(scene, camera, renderManager) || !this.material) return false
        // this is done in the material now.
        // camera.updateShaderProperties(this.material)
        return true
    }

    constructor(
        bufferType: TextureDataType = UnsignedByteType,
        isPrimaryGBuffer = true,
        enabled = true,
        public renderFlagsBuffer: boolean = true,
        public renderDepthTexture: boolean = false,
        public depthTextureType: typeof UnsignedShortType | typeof UnsignedIntType | typeof FloatType /* | typeof UnsignedInt248Type*/ = UnsignedIntType,
        // packing: DepthPackingStrategies = BasicDepthPacking,
    ) {
        super()
        this.enabled = enabled
        this.bufferType = bufferType
        this.isPrimaryGBuffer = isPrimaryGBuffer
        // this.depthPacking = depthPacking
    }

    registerGBufferUpdater(key: string, updater: GBufferUpdater['updateGBufferFlags']): void {
        if (this.material) this.material.flagUpdaters.set(key, updater)
    }

    unregisterGBufferUpdater(key: string): void {
        if (this.material) this.material.flagUpdaters.delete(key)
    }

    onRemove(viewer: ThreeViewer): void {
        this._disposeBackfaceTarget()
        this._disposeTarget()
        this.material?.dispose()
        this.material = undefined
        this._disposeVariants()
        return super.onRemove(viewer)
    }

    /**
     * @deprecated use {@link normalDepthTexture} instead
     */
    getDepthNormal() {
        return this.textures.length > 0 ? this.textures[0] : undefined
    }
    /**
     * @deprecated use {@link flagsTexture} instead
     */
    getFlagsTexture() {
        return this.textures.length > 1 ? this.textures[1] : undefined
    }

    /**
     * @deprecated use {@link target} instead
     */
    getTarget() {
        return this.target
    }

    /**
     * @deprecated use {@link unpackExtension} instead
     */
    getUnpackSnippet(): string {
        return GBufferUnpack
    }

    /**
     * @deprecated use {@link unpackExtension} instead, it adds the same uniforms and defines
     * @param material
     */
    updateShaderProperties(material: {defines: Record<string, string | number | undefined>; uniforms: {[p: string]: IUniform}, needsUpdate?: boolean}): this {
        if (material.uniforms.tNormalDepth) material.uniforms.tNormalDepth.value = this.normalDepthTexture ?? undefined
        else this._viewer?.console.warn('BaseRenderer: no uniform: tNormalDepth')
        if (material.uniforms.tGBufferFlags) {
            material.uniforms.tGBufferFlags.value = this.flagsTexture ?? undefined
            const t = material.uniforms.tGBufferFlags.value ? 1 : 0
            if (t !== material.defines.GBUFFER_HAS_FLAGS) {
                material.defines.GBUFFER_HAS_FLAGS = t
                material.needsUpdate = true
            }
        }
        return this
    }

}
