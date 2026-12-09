import {
    Color,
    IUniform,
    Material,
    MaterialEventMap,
    PointsMaterial,
    PointsMaterialParameters,
    Vector2,
    Vector4,
    WebGLProgramParametersWithUniforms,
    WebGLRenderer,
} from 'three'
import {generateUiConfig, uiColor, uiDropdown, uiImage, uiInput, uiNumber, UiObjectConfig, uiSlider, uiToggle} from 'uiconfig.js'
import {IMaterial, IMaterialEventMap, IMaterialParameters, IMaterialUserData} from '../IMaterial'
import {MaterialExtension} from '../../materials'
import {AnimateTime, serialize, SerializationMetaType, shaderReplaceString, ThreeSerialization} from '../../utils'
import {iMaterialCommons} from './iMaterialCommons'
import {IObject3D} from '../IObject'
import {iMaterialUI} from './IMaterialUi'
import {UiTags} from '../../ui/uiconfig'
import {threeMaterialInterpolateProps, threeMaterialPropList} from './threeMaterialPropList'
import {ITexture} from '../ITexture'

/**
 * How {@link PointsMaterial2.size} is measured.
 * - `'world'`: a length in world units (the object's scale applies), like a sphere of that diameter would look.
 * - `'pixels'`: pixels on screen (CSS pixels), the same at any distance.
 * - `'attenuated'`: three.js' `sizeAttenuation` (`size × (screen height / 2) / depth`, without the field of view), and the
 *   object's scale. Kept for materials converted from three.js `PointsMaterial`, so they keep their size.
 */
export type PointsSizeMode = 'world' | 'pixels' | 'attenuated'
/** Shape of a point: three.js' square, or a circle (the corners are discarded) */
export type PointsShape = 'square' | 'circle'

const sizeModes: PointsSizeMode[] = ['pixels', 'world', 'attenuated']
const shapes: PointsShape[] = ['square', 'circle']

export interface PointsMaterial2Parameters extends PointsMaterialParameters {
    sizeMode?: PointsSizeMode
    shape?: PointsShape
    minPixelSize?: number
    maxPixelSize?: number
}

/**
 * Uniforms of the point size code ({@link pointsSizeVertexGLSL}), shared with materials that draw the same points
 * (the GBuffer material of Points).
 */
export interface PointsSizeUniforms {
    pointsMinPixelSize: IUniform<number>
    pointsMaxPixelSize: IUniform<number>
    pointsPixelRatio: IUniform<number>
    /**
     * Half the height of the viewport being drawn into, in its pixels (`renderer.getCurrentViewport`), set before each
     * draw. three.js' own `scale` is half the canvas' height in CSS pixels, also for a render target of another size (a
     * small preview, a large snapshot), where its points come out too big or too small.
     */
    pointsHalfHeight: IUniform<number>
}

/** Declarations for {@link pointsSizeVertexGLSL}, before `main()`. Needs the `size` uniform of three.js' points shader. */
export const pointsSizeVertexParsGLSL = /* glsl */`
uniform float pointsMinPixelSize;
uniform float pointsMaxPixelSize;
uniform float pointsPixelRatio;
uniform float pointsHalfHeight;
`

/**
 * Sets `gl_PointSize` from `size` (already multiplied by the pixel ratio by three.js), the size mode
 * (`POINTS_SIZE_MODE`: 0 pixels, 1 world, 2 attenuated), the object's scale (the mean length of the axes of the
 * model-view matrix, as the view matrix doesn't scale; Potree uses the first axis) and the pixel limits. After
 * `#include <project_vertex>` (`mvPosition`). `POINTS_NO_OBJECT_SCALE` leaves out the object's scale (three.js' own
 * points shader, for a plain PointsMaterial).
 */
export const pointsSizeVertexGLSL = /* glsl */`
	{
		#ifdef POINTS_NO_OBJECT_SCALE
			float pointsObjectScale = 1.0;
		#else
			float pointsObjectScale = ( length( vec3( modelViewMatrix[ 0 ] ) ) + length( vec3( modelViewMatrix[ 1 ] ) ) + length( vec3( modelViewMatrix[ 2 ] ) ) ) / 3.0;
		#endif
		bool pointsPerspective = projectionMatrix[ 2 ][ 3 ] == - 1.0; // isPerspectiveMatrix, written out for shaders without <common>
		#if POINTS_SIZE_MODE == 1
			// world units: projected like a length at this depth, projectionMatrix[1][1] = 1 / tan(fov / 2) (perspective) or 2 / height (orthographic)
			// (size is in CSS pixels times the pixel ratio: size / pointsPixelRatio is the size in world units)
			gl_PointSize = size * pointsObjectScale * projectionMatrix[ 1 ][ 1 ] * pointsHalfHeight / pointsPixelRatio;
			if ( pointsPerspective ) gl_PointSize /= - mvPosition.z;
		#elif POINTS_SIZE_MODE == 2
			// three.js' sizeAttenuation (its scale is pointsHalfHeight / pointsPixelRatio for the canvas)
			gl_PointSize = size * pointsObjectScale;
			if ( pointsPerspective ) gl_PointSize *= pointsHalfHeight / pointsPixelRatio / - mvPosition.z;
		#else
			gl_PointSize = size;
		#endif
		#if POINTS_SIZE_MODE != 0
			gl_PointSize = clamp( gl_PointSize, pointsMinPixelSize * pointsPixelRatio, pointsMaxPixelSize * pointsPixelRatio );
		#endif
	}
`

/** Discards the corners of a point for `POINTS_SHAPE` 1 (circle). At the start of `main()` of the fragment shader. */
export const pointsShapeFragmentGLSL = /* glsl */`
	#if POINTS_SHAPE == 1
		vec2 pointsCoord = 2.0 * gl_PointCoord - 1.0;
		if ( dot( pointsCoord, pointsCoord ) > 1.0 ) discard;
	#endif
`

// three-types-modded declares PointsMaterial without the event map type parameter that its other materials have
// (MeshBasicMaterial<TE>, LineBasicMaterial<TE>...), so it is typed here; remove when the types have it
// (issues/open/three-types-points-material-generic-2026-12-04.md).
const PointsMaterialBase = PointsMaterial as unknown as new <TE extends MaterialEventMap = MaterialEventMap>(parameters?: PointsMaterialParameters) => PointsMaterial & Material<TE>

/**
 * An extension of three.js PointsMaterial for point clouds, that can be assigned to Points, and supports threepipe
 * features, uiconfig, and serialization.
 *
 * The size is in world units by default ({@link sizeMode}), with the object's scale applied, kept between
 * {@link minPixelSize} and {@link maxPixelSize} on screen; the points are circles ({@link shape}). A three.js
 * `PointsMaterial` converted to it keeps its size: `sizeAttenuation` becomes the `'attenuated'` mode, none `'pixels'`,
 * and it has no pixel limits (0 and {@link NoMaxPixelSize}), as in three.js.
 *
 * Shadows: a threepipe Points object has shadow materials with the size and shape of its points (customDepthMaterial,
 * customDistanceMaterial); `castShadow` is off by default. A world size casts a shadow of that size; a pixel size is in
 * pixels of the shadow map.
 *
 * @category Materials
 */
export class PointsMaterial2<TE extends IMaterialEventMap = IMaterialEventMap> extends PointsMaterialBase<TE & IMaterialEventMap> implements IMaterial<TE> {
    declare ['constructor']: typeof PointsMaterial2
    public static readonly TypeSlug = 'ptmat'
    public static readonly TYPE = 'PointsMaterial2' // not using .type because it is used by three.js
    public static readonly TypeAlias = ['points', PointsMaterial2.TYPE, PointsMaterial2.TypeSlug, 'PointsMaterial']
    static {
        ThreeSerialization.SerializableMaterials.add(PointsMaterial2)
        // three.js' sizeAttenuation follows sizeMode, for code that sets it (GLTFLoader sets false: glTF points are 1 px):
        // false is 'pixels', true keeps 'world' or 'attenuated' (and turns 'pixels' into 'attenuated'). An accessor on the
        // prototype, as the types declare it a property of PointsMaterial.
        Object.defineProperty(PointsMaterial2.prototype, 'sizeAttenuation', {
            configurable: true,
            get(this: PointsMaterial2) {
                return this.sizeMode !== 'pixels'
            },
            set(this: PointsMaterial2, value: boolean) {
                if (!value) this.sizeMode = 'pixels'
                else if (this.sizeMode === 'pixels') this.sizeMode = 'attenuated'
            },
        })
    }
    assetType = 'material' as const
    declare userData: IMaterialUserData
    public readonly isPointsMaterial2 = true
    readonly appliedMeshes: Set<IObject3D> = new Set()
    readonly setDirty = iMaterialCommons.setDirty
    dispose(): this {return iMaterialCommons.dispose(super.dispose).call(this)}
    clone(track = false): this {return iMaterialCommons.clone(super.clone).call(this, track)}

    /** {@link maxPixelSize} of a converted three.js PointsMaterial, which has no limit: larger than any screen */
    static readonly NoMaxPixelSize = 16384

    /** The uniforms of the point size code, see {@link PointsSizeUniforms} */
    readonly pointsUniforms: PointsSizeUniforms = {
        pointsMinPixelSize: {value: 2},
        pointsMaxPixelSize: {value: 50},
        pointsPixelRatio: {value: 1},
        pointsHalfHeight: {value: 1},
    }

    constructor({customMaterialExtensions, ...parameters}: PointsMaterial2Parameters & IMaterialParameters = {}) {
        super()
        !this.defines && (this.defines = {})
        this.fog = false
        this.sizeMode = 'world'
        this.shape = 'circle'
        this.setDirty = this.setDirty.bind(this)
        if (customMaterialExtensions) this.registerMaterialExtensions(customMaterialExtensions)
        iMaterialCommons.upgradeMaterial.call(this)
        this.setValues(parameters)
    }

    @uiInput(undefined, {tags: [UiTags.Basic]}) declare name: string
    @uiColor(undefined, {tags: [UiTags.Basic]}) declare color: Color
    @uiNumber(undefined, {tags: [UiTags.Basic]}) declare size: number

    /** How {@link size} is measured, see {@link PointsSizeMode}. Default `'world'`. */
    @serialize()
    @uiDropdown('Size mode', sizeModes.map(label => ({label})), {tags: [UiTags.Basic]})
    get sizeMode(): PointsSizeMode {
        return sizeModes[this.defines?.POINTS_SIZE_MODE] ?? 'world'
    }
    set sizeMode(value: PointsSizeMode) {
        const define = Math.max(0, sizeModes.indexOf(value))
        const defines = this.defines ??= {}
        if (defines.POINTS_SIZE_MODE === define) return
        defines.POINTS_SIZE_MODE = define
        this.needsUpdate = true
    }

    /** Shape of the points, see {@link PointsShape}. Default `'circle'`. */
    @serialize()
    @uiDropdown('Shape', shapes.map(label => ({label})), {tags: [UiTags.Basic]})
    get shape(): PointsShape {
        return shapes[this.defines?.POINTS_SHAPE] ?? 'square'
    }
    set shape(value: PointsShape) {
        const define = Math.max(0, shapes.indexOf(value))
        const defines = this.defines ??= {}
        if (defines.POINTS_SHAPE === define) return
        defines.POINTS_SHAPE = define
        this.needsUpdate = true
    }

    /** The smallest size of a point on screen, in pixels, in the `'world'` and `'attenuated'` modes. Default 2. */
    @serialize()
    @uiSlider('Min pixel size', [0, 20], 0.5)
    get minPixelSize() {
        return this.pointsUniforms.pointsMinPixelSize.value
    }
    set minPixelSize(value: number) {
        this.pointsUniforms.pointsMinPixelSize.value = value
    }

    /** The largest size of a point on screen, in pixels, in the `'world'` and `'attenuated'` modes. Default 50. */
    @serialize()
    @uiSlider('Max pixel size', [1, 200], 1)
    get maxPixelSize() {
        return this.pointsUniforms.pointsMaxPixelSize.value
    }
    set maxPixelSize(value: number) {
        this.pointsUniforms.pointsMaxPixelSize.value = value
    }

    @uiToggle() declare vertexColors: boolean
    @uiToggle() declare transparent: boolean
    /** A texture on each point (a sprite), from its top left to its bottom right; times the color */
    @uiImage('Map') declare map: ITexture | null
    /** The alpha of each point from a texture (its green channel), as for `map` */
    @uiImage('Alpha map') declare alphaMap: ITexture | null

    // region Material Extension

    materialExtensions: MaterialExtension[] = []
    extraUniformsToUpload: Record<string, IUniform> = {}
    registerMaterialExtensions = iMaterialCommons.registerMaterialExtensions
    unregisterMaterialExtensions = iMaterialCommons.unregisterMaterialExtensions

    customProgramCacheKey(): string {
        return super.customProgramCacheKey() + iMaterialCommons.customProgramCacheKey.call(this)
    }

    onBeforeCompile(shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void { // shader is not Shader but WebglUniforms.getParameters return value type so includes defines
        Object.assign(shader.uniforms, this.pointsUniforms)
        shader.vertexShader = shaderReplaceString(shader.vertexShader, 'void main()', pointsSizeVertexParsGLSL, {prepend: true})
        // three.js' size code is replaced (gl_PointSize = size; and the USE_SIZEATTENUATION block)
        shader.vertexShader = shaderReplaceString(shader.vertexShader,
            /gl_PointSize = size;\s*#ifdef USE_SIZEATTENUATION[\s\S]*?#endif/,
            pointsSizeVertexGLSL)
        shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <clipping_planes_fragment>', pointsShapeFragmentGLSL, {prepend: true})

        const f = [
            ['#include <clipping_planes_fragment>', 'mainStart'],
            // points have no lighting or ambient occlusion: the three markers of the other materials are all here
            ['outgoingLight = diffuseColor.rgb;', 'beforeAccumulation'],
            ['outgoingLight = diffuseColor.rgb;', 'beforeModulation'],
            ['outgoingLight = diffuseColor.rgb;', 'afterModulation'],
        ]
        const v = [
            ['#include <color_vertex>', 'mainStart'],
        ]
        for (const vElement of v) shader.vertexShader = shaderReplaceString(shader.vertexShader, vElement[0], '#glMarker ' + vElement[1] + '\n' + vElement[0])
        for (const vElement of f) shader.fragmentShader = shaderReplaceString(shader.fragmentShader, vElement[0], '#glMarker ' + vElement[1] + '\n' + vElement[0])

        iMaterialCommons.onBeforeCompile.call(this, shader, renderer)

        super.onBeforeCompile(shader, renderer)
    }

    /** @ignore */
    onBeforeRender = iMaterialCommons.onBeforeRenderOverride((renderer: WebGLRenderer) => {
        // three.js multiplies `size` by the pixel ratio; the pixel limits are in CSS pixels too
        this.pointsUniforms.pointsPixelRatio.value = renderer.getPixelRatio()
        this.pointsUniforms.pointsHalfHeight.value = renderer.getCurrentViewport(PointsMaterial2._viewport).w / 2
        this.lastViewHeight = renderer.getSize(PointsMaterial2._size).y
    })

    /**
     * The height of the renderer (CSS pixels) in the last render with this material: three.js sizes points by it.
     * Used to find the size of the points on screen outside a render (picking, see `pointsRaycastThreshold`).
     */
    lastViewHeight = 0
    private static _size = new Vector2()
    private static _viewport = new Vector4()
    /** @ignore */
    onAfterRender = iMaterialCommons.onAfterRenderOverride(super.onAfterRender)

    // endregion

    // region Serialization

    /**
     * Sets the values of this material based on the values of the passed material or an object with material properties
     * The input is expected to be a valid material or a deserialized material parameters object(including the deserialized userdata)
     * A three.js `PointsMaterial` (or parameters without `sizeMode`) keeps its size: `sizeAttenuation` becomes the
     * `'attenuated'` mode, `sizeAttenuation: false` the `'pixels'` mode, and it keeps its square points.
     * @param parameters - material or material parameters object
     * @param allowInvalidType - if true, the type of the oldMaterial is not checked. Objects without type are always allowed.
     * @param clearCurrentUserData - if undefined, then depends on material.isMaterial. if true, the current userdata is cleared before setting the new values, because it can have data which wont be overwritten if not present in the new material.
     * @param time - optional data to animate(lerp) from current value to the target value.
     */
    setValues(parameters: Material|(PointsMaterial2Parameters&{type?:string}), allowInvalidType = true, clearCurrentUserData: boolean|undefined = undefined, time?: AnimateTime): this {
        if (!parameters) return this
        if (parameters.type && !allowInvalidType && !['PointsMaterial', 'PointsMaterial2', this.constructor.TYPE, this.type].includes(parameters.type)) {
            console.error('Material type is not supported:', parameters.type)
            return this
        }
        const p = parameters as PointsMaterial2Parameters & {isPointsMaterial2?: boolean, isMaterial?: boolean, type?: string}
        // a three.js PointsMaterial, or one saved by three.js: it keeps its size and its square points. Other
        // parameters set the mode through sizeAttenuation (false is 'pixels') and keep the shape
        const fromThree = !p.isPointsMaterial2 && p.sizeMode === undefined && p.sizeAttenuation !== undefined &&
            (p.isMaterial || p.type === 'PointsMaterial')
        iMaterialCommons.setValues(super.setValues).call(this, parameters, allowInvalidType, clearCurrentUserData, time)
        if (fromThree) {
            this.sizeMode = p.sizeAttenuation ? 'attenuated' : 'pixels'
            if (p.shape === undefined) this.shape = 'square'
            // three.js has no pixel limits: the converted points keep their size at any distance
            if ((p as PointsMaterial2Parameters).minPixelSize === undefined) this.minPixelSize = 0
            if ((p as PointsMaterial2Parameters).maxPixelSize === undefined) this.maxPixelSize = PointsMaterial2.NoMaxPixelSize
        }

        this.userData.uuid = this.uuid
        return this
    }
    copy(source: Material|any): this {
        return this.setValues(source, false)
    }

    /**
     * Serializes this material to JSON.
     * @param meta - metadata for serialization
     * @param _internal - Calls only super.toJSON, does internal three.js serialization and `@serialize` tags. Set it to true only if you know what you are doing. This is used in Serialization->serializer->material
     */
    toJSON(meta?: SerializationMetaType, _internal = false): any {
        if (_internal) return {
            ...super.toJSON(meta),
            ...ThreeSerialization.Serialize(this, meta, true), // this will serialize the properties of this class(like defined with @serialize and @serialize attribute)
        }
        return ThreeSerialization.Serialize(this, meta, false) // this will call toJSON again, but with _internal=true, that's why we set isThis to false.
    }

    /**
     * Deserializes the material from JSON.
     * Textures should be loaded and in meta.textures before calling this method.
     * @param data
     * @param meta
     * @param _internal
     */
    fromJSON(data: any, meta?: SerializationMetaType, _internal = false): this | null {
        if (_internal) {
            ThreeSerialization.Deserialize(data, this, meta, true)
            return this.setValues(data)
        }
        this.dispatchEvent({type: 'beforeDeserialize', data, meta, bubbleToObject: true, bubbleToParent: true})
        return this
    }

    // endregion

    // region UI Config

    uiConfig: UiObjectConfig = {
        type: 'folder',
        label: 'Points Material',
        uuid: 'PM2_' + this.uuid,
        expanded: true,
        onChange: (ev)=>{
            if (!ev.config || ev.config.onChange) return
            let key = Array.isArray(ev.config.property) ? ev.config.property[1] : ev.config.property
            key = typeof key === 'string' ? key : undefined
            this.setDirty({uiChangeEvent: ev, needsUpdate: !!ev.last, refreshUi: !!ev.last, change: key})
        },
        children: [
            ...generateUiConfig(this),
            iMaterialUI.blending(this),
            ...iMaterialUI.misc(this),
        ],
    }

    // endregion UI Config

    // used for serialization and setValues
    static readonly MaterialProperties = {
        ...threeMaterialPropList,

        color: new Color(0xffffff),
        map: null,
        alphaMap: null,
        size: 1,
        sizeAttenuation: true,
        fog: true,
        sizeMode: 'world',
        shape: 'circle',
        minPixelSize: 2,
        maxPixelSize: 50,
    }
    static readonly MapProperties = [
        'map',
        'alphaMap',
    ]
    static readonly InterpolateProperties = [
        ...threeMaterialInterpolateProps,
        'color',
        'size',
        'minPixelSize',
        'maxPixelSize',
    ]
}
