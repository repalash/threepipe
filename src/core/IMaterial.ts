import {
    BufferGeometry,
    Camera,
    Color,
    Event,
    IUniform,
    Material,
    MaterialEventMap,
    MaterialParameters,
    Object3D,
    Scene,
    Texture,
    WebGLProgramParametersWithUniforms,
    WebGLRenderer,
} from 'three'
import {IDisposable, IJSONSerializable} from 'ts-browser-helpers'
import type {MaterialExtension} from '../materials'
import type {ChangeEvent, IUiConfigContainer} from 'uiconfig.js'
import type {SerializationMetaType} from '../utils'
import {AnimateTime} from '../utils'
import type {IObject3D} from './IObject'
import {ISetDirtyCommonOptions} from './IObject'
import type {ITexture} from './ITexture'
import type {IImportResultUserData} from '../assetmanager'

export type IMaterialParameters = MaterialParameters & {customMaterialExtensions?: MaterialExtension[]}
// export type IMaterialEventTypes = 'dispose' | 'materialUpdate' | 'beforeRender' | 'beforeCompile' | 'afterRender' | 'textureUpdate' | 'beforeDeserialize'
// export type IMaterialEvent<T extends string = IMaterialEventTypes> = Event & {
//     type: T
//     bubbleToObject?: boolean
//     bubbleToParent?: boolean
//     material?: IMaterial
//
//     texture?: ITexture
//     oldTexture?: ITexture
//
//     uiChangeEvent?: ChangeEvent
// }

export interface IMaterialEventMap extends MaterialEventMap{
    beforeCompile: {
        shader: WebGLProgramParametersWithUniforms
        renderer: WebGLRenderer
    }
    beforeRender: {
        renderer: WebGLRenderer
        scene: Scene
        camera: Camera
        geometry: BufferGeometry
        object: Object3D
    }
    afterRender: {
        renderer: WebGLRenderer
        scene: Scene
        camera: Camera
        geometry: BufferGeometry
        object: Object3D
    }
    /**
     * Fires when the material is set/added to a mesh
     * This is applicable of all types of Object3D, like Line etc, not just Mesh
     */
    addToMesh: {
        object: Object3D
    }
    /**
     * Fires when the material is changed/removed to a mesh
     * This is applicable of all types of Object3D, like Line etc, not just Mesh
     */
    removeFromMesh: {
        object: Object3D
    }
    /**
     * For internal use
     */
    beforeDeserialize: {
        data: unknown
        meta?: SerializationMetaType
        bubbleToObject: boolean
        bubbleToParent: boolean
    }
    texturesChanged: {
        textures: Set<ITexture>
        oldTextures: Set<ITexture>
        addedTextures: Set<ITexture>
        removedTextures: Set<ITexture>
        material: IMaterial
        bubbleToObject?: boolean
        bubbleToParent?: boolean
    }
}

declare module 'three'{
    export interface MaterialEventMap{
        materialUpdate: {
            // These are handled in dispatchEvent override in iMaterialCommons
            bubbleToObject?: boolean
            bubbleToParent?: boolean
            uiChangeEvent?: ChangeEvent
        } & IMaterialSetDirtyOptions
        textureUpdate: {
            texture: ITexture
            bubbleToObject?: boolean
            bubbleToParent?: boolean
            uiChangeEvent?: ChangeEvent
        }
        select: { // todo remove?
            ui?: boolean
            // focusCamera?: boolean // todo ?
            bubbleToObject?: boolean
            bubbleToParent?: boolean
            material: IMaterial
            value?: /* IObject3D | */ IMaterial | null // todo is this required?

            source?: string // who is triggering the event. so that recursive events can be prevented
        } /* & IObjectSetDirtyOptions*/
        // eslint-disable-next-line @typescript-eslint/ban-types
        __unregister: {}
        // eslint-disable-next-line @typescript-eslint/ban-types
        __register: {}
    }
}

export interface IMaterialSetDirtyOptions extends ISetDirtyCommonOptions{
    /**
     * @default true
     */
    bubbleToObject?: boolean,
    /**
     * @default true
     */
    needsUpdate?: boolean,

    /**
     * Change identifier that triggered the `setDirty` call.
     * This is different from `key` in that it is used to identify the property/key that is changed. In many cases these could be same, but they could also be different eg, key might be x, with change being position.
     */
    change?: string | keyof IMaterial

    [key: string]: any
}
export interface IMaterialUserData extends IImportResultUserData{
    uuid?: string // adding to userdata also, so that its saved in gltf
    /**
     * Automatically dispose material when not used by any object in the scene
     * @default true
     */
    disposeOnIdle?: boolean

    /**
     * Draw the material into the GBuffer of `GBufferPlugin` (depth, normal and flags), the depth of `DepthBufferPlugin`,
     * and the normal buffer of `NormalBufferPlugin` when its `renderTransparent` is `false`. SSAO, SSR, depth of field and
     * outlines see only the materials drawn there. {@link renderToDepth} takes precedence over it when set.
     * - `true`: drawn, also when transparent or transmissive.
     * - `false`: not drawn, and no flags are written for its pixels (see {@link renderToFlags}). `pluginsDisabled` acts
     * as `false`.
     * - not set: an opaque material is drawn. A transparent material is drawn only when it looks opaque: an opacity above
     * 0.99, and no `map` or `alphaMap`. A transmissive material is not drawn.
     *
     * A material that is drawn keeps the cut-out shape of its `map` and `alphaMap` alpha, as in the render: pixels with an
     * alpha below its `alphaTest` are left out, and all the others write depth and normal. With `alphaTest` 0 nothing is cut.
     * For foliage, lace and decals, use an opaque material with `alphaTest` (glTF `alphaMode: MASK`): it is drawn with its
     * shape. A blended material (`transparent: true` with an alpha texture, glTF `BLEND`) is not drawn unless this is
     * `true`, and then all its pixels write depth, also the transparent ones, so set `alphaTest` with it.
     */
    renderToGBuffer?: boolean
    /**
     * Same as {@link renderToGBuffer}, and takes precedence over it, for the passes that render depth:
     * DepthBufferPlugin and GBufferPlugin, and the normal buffer of NormalBufferPlugin when its
     * `renderTransparent` is `false`. When not set, {@link renderToGBuffer} is used.
     */
    renderToDepth?: boolean
    /**
     * Write the GBuffer flags (tone mapping, bloom, SSAO and the others of `GBufferPlugin`) for the pixels of the
     * material even when it is not drawn into the GBuffer, for example with `renderToGBuffer: false`. Such a material
     * then writes only the flags texture: no depth and no normal, so it does not change SSAO, SSR, depth of field or
     * outlines. It is drawn after the other objects, without depth write, with its own depth test, and its pixels with
     * an alpha (from `map`, `alphaMap` and `alphaTest`) of about 0 are left out.
     *
     * Overlays like the helper widgets use it with `toneMapped: false`, so that the screen pass does not tone map them and
     * they keep their exact color.
     *
     * When not set, the flags are written where the material is drawn into the GBuffer ({@link renderToDepth}, then
     * {@link renderToGBuffer}), as before. A material that is drawn into the GBuffer always writes its flags.
     * Needs the flags texture (`GBufferPlugin.renderFlagsBuffer`, on by default) and a material that the `GBufferMaterial`
     * draws: one with `allowOverride` true, or a fat line (its `customGBufferMaterial`). Not used with `pluginsDisabled`.
     *
     * The helper widgets set it, but by default they are drawn in the widget stage (`ViewerRenderManager.widgetStage`,
     * `IObject3DUserData.widgetStage`), outside the GBuffer and after tone mapping, so their flags are not needed. It
     * keeps their colours out of the tone mapping when the stage is off.
     */
    renderToFlags?: boolean

    /**
     * Flag to tell the scene to prefer `material.envMapIntensity` over `scene.environmentIntensity`
     * only for materials that have envMapIntensity
     */
    separateEnvMapIntensity?: boolean // default: false
    /**
     * The environment map to use in the `RootScene`. To use this, object with the material must be in the RootScene, and the key should exist in the `RootScene`'s `textureSlots`.
     *
     * only for materials that have envMap
     */
    envMapSlotKey?: string

    /**
     * Automatically register this material in the {@link MaterialManager} when added to the scene.
     * This provides hook to other plugins to extend the material, add uiconfig etc.
     * @default true
     */
    autoRegisterInManager?: boolean

    cloneId?: string
    cloneCount?: number

    __isVariation?: boolean

    inverseAlphaMap?: boolean // only for physical material right now

    /**
     * See {@link MaterialManager.dispose} as {@link BaseGroundPlugin._refreshMaterial}
     */
    runtimeMaterial?: boolean

    /**
     * See {@link GBufferPlugin}
     */
    gBufferData?: {
        materialId?: number
        /**
         * @default true
         */
        tonemapEnabled?: boolean

        [key: string]: any
    }

    /**
     * Force a depth value in GBuffer.
     * This is useful to force center values like 0 to the depth.
     */
    forcedLinearDepth?: number

    /**
     * General flag to disable multiple plugins on the material at once, like SSAO, SSR, Bloom etc.
     */
    pluginsDisabled?: boolean // todo uiconfig for this in imaterial?

    // todo: move these to respective plugins

    /**
     * For SSCSPlugin
     */
    sscsDisabled?: boolean
    /**
     * For SSRPlugin
     */
    ssreflDisabled?: boolean
    /**
     * For SSRPlugin
     */
    ssreflNonPhysical?: boolean

    /**
     * List of properties that will be saved in the glb/material files when this material is saved.
     * The other properties are expected to be loaded/filled at runtime by default values or from an external material loaded from {@link IImportResultUserData.rootPath}.
     */
    sProperties?: string[]

    /**
     * If this is a placeholder/dummy material. These materials are not saved in asset/glTF files.
     */
    isPlaceholder?: boolean

    // todo comment and check
    [key: string]: any


    // legacy, to be removed
    /**
     * @deprecated
     */
    setDirty?: (options?: IMaterialSetDirtyOptions) => void
    /**
     * @deprecated Use {@link postTonemap.tonemapEnabled} instead. This is kept because used in old files.
     */
    postTonemap?: boolean
}

export interface AnimateTimeMaterial extends AnimateTime{from?: IMaterial}

export interface IMaterial<TE extends IMaterialEventMap = IMaterialEventMap> extends Material<TE>, IJSONSerializable<any, SerializationMetaType>, IDisposable, IUiConfigContainer {
    constructor: {
        TYPE: string
        TypeSlug: string
        TypeAlias?: string[]
        MaterialProperties?: Record<string, any>
        MapProperties?: string[]
        InterpolateProperties?: string[]
        new(...args: any[]): IMaterial
    }
    assetType: 'material'
    setDirty(options?: IMaterialSetDirtyOptions): void;

    // clone?: ()=> any;

    needsUpdate: boolean;


    // toJSON same as three.js Material.toJSON
    // toJSON(meta?: any): any;

    // copyProps should be just setValues
    /**
     *
     * @param parameters - An existing `Material` object or a plain JavaScript object with properties that will be copied to the material.
     * @param allowInvalidType - Copy properties even if the type is different. Not used by default, but implemented in some material classes.
     * @param clearCurrentUserData - clears the userData instead of merging first level. Default - true if `Material` object is passed, false if parameters object is passed
     * @param time - parameters to animate the setting of properties
     */
    setValues(parameters: Material|(MaterialParameters&{type?:string}), allowInvalidType?: boolean, clearCurrentUserData?: boolean, time?: AnimateTimeMaterial): void;
    toJSON(meta?: SerializationMetaType, _internal?: boolean): any;
    fromJSON(json: any, meta?: SerializationMetaType, _internal?: boolean): /* this*/ any | null;

    extraUniformsToUpload: Record<string, IUniform>
    materialExtensions: MaterialExtension[]
    registerMaterialExtensions: (customMaterialExtensions: MaterialExtension[]) => void;
    unregisterMaterialExtensions: (customMaterialExtensions: MaterialExtension[]) => void;

    /**
     * Objects in the scene that are using this material.
     * This is set in the {@link Object3DManager} when the objects are added/removed from the scene. Do not modify this set directly.
     */
    appliedMeshes: Set<IObject3D>

    lastShader?: WebGLProgramParametersWithUniforms

    // Note: for userData: add _ in front for private use, which is preserved while cloning and in JSON (toJSON, viewer config) but not in glTF, and __ for private use (runtime state), which is not preserved while cloning, in JSON or in glTF
    userData: IMaterialUserData

    /**
     * Disposes the material from the GPU.
     * Set force to false if not sure the material is used by any object in the scene.
     * // todo add check for visible in scene also? or is that overkill
     * @param force - when true, same as three.js dispose. when false, only disposes if disposeOnIdle not false and not used by any object in the scene. default: true
     */
    dispose(force?: boolean): void

    /**
     * Clones the Material.
     * This is a shallow clone, so the properties are copied by reference.
     *
     * @param track - if true, the clone id and count will be tracked in the userData and a suffix will be appended to the name. default - false
     */
    clone(track?: boolean): /* this*/ any

    /**
     * A promise can be set by the object to indicate that the material(or any of its properties) is loading.
     * This can be used by the scene, viewer, plugins to defer actions until the material is loaded.
     */
    _loadingPromise?: Promise<void|any>

    // optional from subclasses, added here for autocomplete
    color?: Color
    wireframe?: boolean
    flatShading?: boolean
    map?: ITexture | null
    alphaMap?: ITexture | null
    envMap?: ITexture | null
    envMapIntensity?: number
    aoMap?: ITexture | null
    lightMap?: ITexture | null
    normalMap?: ITexture | null
    bumpMap?: ITexture | null
    displacementMap?: ITexture | null
    aoMapIntensity?: number
    lightMapIntensity?: number
    roughnessMap?: ITexture | null
    metalnessMap?: ITexture | null
    roughness?: number
    metalness?: number
    transmissionMap?: ITexture | null
    transmission?: number
    emissiveMap?: ITexture | null
    emissiveIntensity?: number
    emissive?: Color

    linewidth?: number

    isRawShaderMaterial?: boolean
    isPhysicalMaterial?: boolean
    isLineMaterial?: boolean
    isLineBasicMaterial?: boolean
    isUnlitMaterial?: boolean
    isGBufferMaterial?: boolean
    /**
     * Set by a material that draws the objects of other materials (like `GBufferMaterial` in the G-buffer pass):
     * the material of the object in the current draw, from before `onBeforeRender` calls the extensions until
     * `onAfterRender`. Material extensions read their per-material settings from `material.sourceMaterial ?? material`
     * in their callbacks (`computeCacheKey`, `shaderExtender`, the snippets, `onObjectRender`, `onAfterRender`).
     */
    sourceMaterial?: IMaterial
    isLineMaterial2?: boolean
    isUnlitLineMaterial?: boolean

    // [key: string]: any

    // private
    /**
     * @internal
     */
    ['__textureUpdate']?: (e: Event<'update', Texture>)=>void
    /**
     * @internal
     */
    ['_mapRefs']?: Set<ITexture>

}

declare module 'three'{
    // todo add to three-ts-types
    interface IUniform{
        needsUpdate?: boolean
    }
}
