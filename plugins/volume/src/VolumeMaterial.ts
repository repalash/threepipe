import {TransferFunctionEditor, TransferFunctionEditorUndo} from './ui/TransferFunctionEditor'
import {parseClut, parseNiiVueColormap, ParsedTransferFunction} from './library/transferFormats'
import {
    BackSide,
    BufferGeometry,
    Camera,
    Color,
    generateUiConfig,
    Group,
    ICamera,
    IMaterialEventMap,
    IObject3D,
    IUniform,
    Material,
    Matrix3,
    Matrix4,
    NormalBlending,
    Object3D,
    onChange,
    Scene,
    iMaterialCommons,
    IMaterial,
    IMaterialParameters,
    IMaterialUserData,
    MaterialExtension,
    serialize,
    SerializationMetaType,
    ShaderMaterial,
    ShaderMaterialParameters,
    threeMaterialInterpolateProps,
    threeMaterialPropList,
    ThreeSerialization,
    WebGLProgramParametersWithUniforms,
    uiColor,
    uiDropdown,
    uiInput,
    uiNumber,
    uiSlider,
    uiToggle,
    UiObjectConfig,
    uiVector,
    Vector2,
    ITexture,
    Vector3,
    Vector4,
    WebGLRenderer,
    UniformsLib,
    UniformsUtils,
} from 'threepipe'
import {TransferFunction} from './TransferFunction'
import {unitInMetres, VolumeData} from './VolumeData'
import {defaultVolumePresetName, volumePresets} from './library'
import {gradientMaxLength} from './derived/GradientField'
import {VolumeDerivedFields} from './derived/VolumeDerivedFields'
import {VolumeDepthMaterial} from './VolumeDepthMaterial'
import {VolumeGBufferMaterial} from './VolumeGBufferMaterial'
import {LabelTable} from './LabelTable'
import {LabelTableFormat, parseLabelTable} from './library/labelFormats'
import vertexShader from './shaders/volume.vert.glsl'
import fragmentShader from './shaders/volume.frag.glsl'
import {scaleValue, valueScales, VolumeValueScale} from './scaling'
import {voxelModelGLSL} from './shaders/voxelModel'
import {lightDepthGLSL} from './derived/lightDepth'
import {pathtraceGLSL} from './shaders/pathtrace'

/**
 * How samples along a ray become a pixel.
 * - `composite`: emission and absorption through the transfer function (direct volume rendering).
 * - `mip` / `minip`: the largest / smallest value on the ray, coloured by the transfer function.
 * - `average`: the mean value on the ray.
 * - `iso`: the first crossing of {@link VolumeMaterial.isoValue}, shaded as a surface.
 * - `xray`: summed absorption, like a radiograph.
 */
export type VolumeRenderMode = 'composite' | 'mip' | 'minip' | 'average' | 'iso' | 'xray'

/**
 * How samples are lit by the lights and the environment of the scene.
 * - `none`: the colour of the transfer function as it is (emission only).
 * - `surface`: shaded as a surface with the gradient as its normal (Lambert and GGX), like a mesh.
 * - `volume`: scattered by the medium with a phase function, no normal: fog, smoke, soft tissue.
 * - `hybrid`: surface where the gradient is strong, volume where it is weak ({@link VolumeMaterial.gradientFactor}).
 */
export type VolumeShading = 'none' | 'surface' | 'volume' | 'hybrid'

const shadingDefine: Record<VolumeShading, number> = {none: 0, surface: 1, volume: 2, hybrid: 3}

/**
 * How light reaches the inside of a volume with `volume` or `hybrid` shading ({@link VolumeMaterial.lightModel}).
 * - `standard`: the shadow light through the {@link LightVolume} (sharp shadows), multiple scattering by octaves, and
 *   the environment scaled by the local ambient occlusion. For any data.
 * - `cloud`: Cloud Lab's light for clouds, smoke and other thick media (lovisdotio/cloud-lab, MIT): the sun's light
 *   through a soft cone ({@link LightCache}) with short taps near each sample for the fine detail, three scattering
 *   orders that fade slowly, light from the lit parts around, and the sky above and the ground below by how open the
 *   space is there. Soft, bright, with deep shadows only in thick parts.
 * - `cinematic`: the same light for any data, as cinematic medical renders look: soft shadows through the cone, light
 *   scattered through the tissue in three orders, light from the lit parts around, and the fill of a studio (the
 *   environment and {@link VolumeMaterial.cloudSkyLight} from above, {@link VolumeMaterial.cloudGroundLight} from
 *   below). The phase function is Henyey-Greenstein with {@link VolumeMaterial.anisotropy} instead of the cloud's
 *   droplets, and backlit parts are not darkened as Cloud Lab does for clouds. With `hybrid` shading, surfaces keep
 *   their gradient shading under the same soft shadows.
 * - `pathtrace`: volumetric path tracing (a port of volren, github.com/nihofm/volren, MIT): light from the environment
 *   scattered any number of times through the medium, with the transfer function's colour as the albedo and
 *   {@link VolumeMaterial.anisotropy} as the phase function. One path per pixel and frame, averaged by
 *   `ProgressivePlugin`: noisy while moving, converged when still. Composite mode; the environment of the scene
 *   (equirectangular) lights it, through `VolumePlugin`.
 */
export type VolumeLightModel = 'standard' | 'cloud' | 'cinematic' | 'pathtrace'

/**
 * Views of the cloud light for checking it ({@link VolumeMaterial.cloudDebug}): the light that reaches each point from
 * the sun (`sun`), the open sky above (`sky`), the lit mass around (`mass`), the open space below (`below`), the beam
 * of the sun alone (`direct`).
 */
export type VolumeCloudDebug = 'none' | 'sun' | 'sky' | 'mass' | 'below' | 'direct'
const cloudDebugViews: VolumeCloudDebug[] = ['none', 'sun', 'sky', 'mass', 'below', 'direct']

/**
 * Context for {@link VolumeMaterial.updateDerived}: the object drawn with the material and its scene, for the
 * lighting fields.
 */
export interface VolumeDerivedContext {
    object?: IObject3D
    scene?: Scene
    camera?: Camera
}

/**
 * A material extension of a {@link VolumeMaterial}. One that replaces `volSample` or `volClassify` (it defines
 * `VOL_CUSTOM_SAMPLE` or `VOL_CUSTOM_CLASSIFY` and the function in its `parsFragmentSnippet`, see
 * `shaders/classify.glsl`) sets `lightingKernels` when that code also works in the kernels that build the shadow and
 * ambient occlusion volumes (or `'base'`, below): it uses only the names of classify.glsl and sampling.glsl (`volumeMap`, `transferMap`,
 * `uValueMap`, `volReconstruct`, `volClassifyTransfer`...) and its own uniforms. The kernels then get its snippet,
 * `extraUniforms` and `extraDefines` (through the core `MaterialExtender`, without `isCompatible`), and are built again
 * when a value of its uniforms changes. Without it, shadows and ambient occlusion are not drawn for the material: they
 * would not match the volume drawn.
 */
export interface VolumeMaterialExtension extends MaterialExtension {
    /**
     * `true`: the kernels get this extension's hooks too. `'base'`: the kernels build from the field as it is stored,
     * without this extension (detail added at render time that the soft lighting fields need not follow, as Cloud Lab
     * does for its render-time erosion: {@link CloudDetailExtension}). Unset on an extension that replaces `volSample`
     * or `volClassify`: no shadows or occlusion.
     */
    lightingKernels?: boolean | 'base'
    /**
     * How far this extension's `volSample` and `volWarp` can change what the stored field shows, so empty space
     * skipping can stay on with them: `value`, the most a texture value can be raised or lowered; `offset`, the most a
     * point can be read away from where it is, in texture coordinates per axis. The empty space map keeps the blocks that
     * could show after them. Without it (or with a `volClassify` hook) the march reads every sample. Undefined from the
     * function: no bound now (skipping is off).
     */
    skipBounds?: () => {value: number, offset: [number, number, number]} | undefined
}

const modeDefine: Record<VolumeRenderMode, number> = {composite: 0, mip: 1, minip: 2, average: 3, iso: 4, xray: 5}

const _noShear = new Matrix3()

/**
 * Linear filtering of float textures needs `OES_texture_float_linear`: without it a float texture filtered linearly is
 * incomplete and reads as 0. Sets {@link VolumeData.floatLinearFiltering} from the renderer.
 */
function detectFloatFiltering(renderer: WebGLRenderer) {
    VolumeData.floatLinearFiltering = renderer.extensions.has('OES_texture_float_linear')
}

/**
 * The material of a {@link VolumeObject}: a ray march through a 3D texture, drawn on the back faces of the object's box.
 *
 * The march is built from four hook functions (`volSample`, `volClassify`, `volShade`, `volBlend`, see
 * `shaders/volume.frag.glsl`) that a material extension can replace, as with any threepipe material.
 *
 * The field it shows comes from the {@link VolumeObject} being drawn ({@link sourceField}, else the object's active
 * field), so one material can be shared by volumes with different data; {@link field} is only for drawing outside a
 * volume object.
 *
 * Values: the texture of the field is mapped to data units, then {@link range} (in data units) is mapped to
 * 0..1 on the {@link transferFunction}. Setting a preset with an absolute range (the CT presets) sets {@link range}.
 *
 * Clipping: `clippingPlanes` of the material shorten the ray. The ray also stops at opaque scene geometry when a
 * `GBufferPlugin` is in the viewer.
 *
 * @category Materials
 */
export class VolumeMaterial<TE extends IMaterialEventMap = IMaterialEventMap> extends ShaderMaterial<TE & IMaterialEventMap> implements IMaterial<TE> {
    declare ['constructor']: typeof VolumeMaterial

    // the same structure as threepipe's ObjectShaderMaterial: a three.js ShaderMaterial with the IMaterial commons
    static readonly TypeSlug = 'volmat'
    static readonly TYPE = 'VolumeMaterial' // not using .type because it is used by three.js
    static readonly TypeAlias = ['volume', VolumeMaterial.TYPE, VolumeMaterial.TypeSlug]
    static {
        ThreeSerialization.SerializableMaterials.add(VolumeMaterial)
    }

    static readonly MaterialProperties = {
        ...threeMaterialPropList,
        // the settings are saved with @serialize; the shaders, uniforms and defines are rebuilt by the class
    }
    static readonly InterpolateProperties = [...threeMaterialInterpolateProps]

    assetType = 'material' as const
    declare userData: IMaterialUserData
    readonly isVolumeMaterial = true

    readonly appliedMeshes: Set<IObject3D> = new Set()
    readonly setDirty = iMaterialCommons.setDirty
    /**
     * Frees the GPU resources, as for other threepipe materials: the material stays usable, and is often shared by
     * several volumes (disposing one of them disposes its material). `force` false keeps a material with
     * `userData.disposeOnIdle` false.
     */
    dispose(force = true): this {
        if (!force && this.userData.disposeOnIdle === false) return this
        // the fields are made again when drawn
        this._derived.dispose()
        this.labels.dispose()
        this._gbufferMaterial?.dispose()
        this._gbufferMaterial = undefined
        this._depthMaterial?.dispose()
        this._depthMaterial = undefined
        // the drawn field is recorded again (and listened to) when the material is drawn again
        if (this._lastField) {
            this._lastField.events.removeEventListener('update', this._lastFieldChanged)
            this._lastField = undefined
        }
        // the editors (their element leaves the page, their listeners go): made again when used
        this._editor?.dispose()
        this._uiEditor?.dispose()
        this._editor = this._uiEditor = undefined
        this.transferFunction.dispose()
        iMaterialCommons.dispose(super.dispose).call(this, force)
        return this
    }
    /**
     * A copy with the same settings and field ({@link setValues} copies the volume settings).
     */
    clone(track = false): this {
        const m = iMaterialCommons.clone(super.clone).call(this, track) as this
        m.field = this._field
        return m
    }

    materialExtensions: MaterialExtension[] = []
    extraUniformsToUpload: Record<string, IUniform> = {}
    registerMaterialExtensions = iMaterialCommons.registerMaterialExtensions
    unregisterMaterialExtensions = iMaterialCommons.unregisterMaterialExtensions

    customProgramCacheKey(): string {
        return super.customProgramCacheKey() + iMaterialCommons.customProgramCacheKey.call(this)
    }

    onBeforeCompile(shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer): void {
        iMaterialCommons.onBeforeCompile.call(this, shader, renderer)
        super.onBeforeCompile(shader, renderer)
    }

    onAfterRender(renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, object: Object3D, group: Group): void {
        super.onAfterRender(renderer, scene, camera, geometry, object, group)
        iMaterialCommons.onAfterRender.call(this, renderer, scene, camera, geometry, object, group)
    }

    /**
     * Sets three.js material properties (side, blending, ...) from a material or a parameters object. From another
     * volume material it also copies the volume settings (not the field), as {@link copy}; `clone` goes through here.
     */
    setValues(parameters: Material | (ShaderMaterialParameters & IMaterialParameters), ...args: any[]): this {
        const res = (iMaterialCommons.setValues(super.setValues) as any).call(this, parameters, ...args)
        if ((parameters as any)?.isVolumeMaterial && parameters !== this) this._copySettings(parameters as unknown as VolumeMaterial)
        return res
    }

    /**
     * The field drawn when the material is not on a {@link VolumeObject} (a volume object gives its own, see
     * {@link resolveField}).
     */
    get field(): VolumeData | undefined {
        return this._field
    }
    set field(v: VolumeData | undefined) {
        if (this._field === v) return
        this._field?.events.removeEventListener('update', this._fieldUpdate)
        this._field = v
        v?.events.addEventListener('update', this._fieldUpdate)
        this.setDirty({change: 'field'})
    }
    private _field?: VolumeData
    private _rangeSet = false
    // the depth unpack extension registered from the viewer drawing this material (see onBeforeRender)
    private _unpackExtension?: MaterialExtension
    // the field last drawn, for the range defaults and resetRange
    private _lastField?: VolumeData
    /**
     * The fields built for this material (skip maps, light and occlusion volumes). Made before the settings, whose
     * change callbacks run while they are initialized.
     * @internal
     */
    readonly _derived = new VolumeDerivedFields(this)

    /**
     * A field was disposed: it is no longer the one last drawn.
     * @internal
     */
    _fieldDisposed(field: VolumeData) {
        if (this._lastField !== field) return
        field.events.removeEventListener('update', this._lastFieldChanged)
        this._lastField = undefined
    }

    /**
     * Name of the field of the volume this material shows, a key of {@link VolumeObject.fields} (as a USD field
     * relationship name). Empty: the active field of the volume being drawn.
     */
    @uiInput('Source Field')
    @onChange(VolumeMaterial.prototype._sourceFieldChanged)
    @serialize() sourceField = ''

    // the volumes showing this material size their box from the field it shows
    private _sourceFieldChanged() {
        for (const o of this.appliedMeshes ?? []) (o as any).refreshBox?.()
        this.setDirty?.({change: 'sourceField'})
    }

    /**
     * The field this material shows on an object: {@link sourceField} or the active field of a {@link VolumeObject},
     * else {@link field}.
     */
    resolveField(object?: Object3D | null): VolumeData | undefined {
        const o = object as any
        if (o?.isVolumeObject) return (this.sourceField && o.fields[this.sourceField]) || o.data
        return this._field
    }

    /**
     * Name of a label map field of the volume (a key of {@link VolumeObject.fields}) to show with the look of each
     * label from {@link labels}: smooth, lit surfaces per label. When it is the field the material shows
     * ({@link resolveField}), only the labels show; else the labels show over the scan, in the label colours where they
     * are. Composite mode only. Empty: no labels. The field is used as a label map ({@link VolumeData.labelMap}).
     */
    @uiInput('Label Field')
    @onChange(VolumeMaterial.prototype._labelsChanged)
    @serialize() labelField = ''

    /**
     * The look of each label of {@link labelField}: colour, opacity, visibility, name.
     */
    readonly labels = new LabelTable()

    /**
     * Opacity of the labels, a multiplier of the opacity of each label.
     */
    @uiSlider('Label Opacity', [0, 1], 0.01)
    @onChange(VolumeMaterial.prototype._labelsChanged)
    @serialize() labelOpacity = 1

    /**
     * Round label surfaces: the label colours are blurred by one voxel, so surfaces do not show the voxel steps. Off
     * keeps every voxel exact (thin structures, small labels).
     */
    @uiToggle('Smooth Labels')
    @onChange(VolumeMaterial.prototype._labelsChanged)
    @serialize() labelSmoothing = true

    /**
     * The label map this material shows with {@link labels} on an object, from {@link labelField}.
     */
    resolveLabelField(object?: Object3D | null): VolumeData | undefined {
        const o = object as any
        if (!this.labelField) return undefined
        const f = o?.isVolumeObject ? o.fields[this.labelField] as VolumeData | undefined : this._field?.name === this.labelField ? this._field : undefined
        if (f && !f.labelMap) f.labelMap = true
        return f
    }

    /**
     * Read a label table file into {@link labels}: a NiiVue label colour map (JSON), an ITK-SNAP label description, a
     * 3D Slicer or a FreeSurfer colour table ({@link parseLabelTable}).
     */
    importLabelTable(text: string, name = '', format?: LabelTableFormat) {
        const parsed = parseLabelTable(text, format)
        this.labels.setAll(parsed.labels, name)
        return parsed
    }

    /**
     * Texture coordinate of the field shown to that of the label map: from their patient spaces
     * ({@link VolumeData.patientMatrix}), so a label map on another grid (cropped, another resolution) lines up;
     * identity (the same box) when either has none.
     */
    labelTransform(field: VolumeData, labels: VolumeData, target = new Matrix4()): Matrix4 {
        const a = field.patientMatrix, b = labels.patientMatrix
        if (!a || !b || field === labels) return target.identity()
        // each patient matrix is in its field's units: compare them in metres when both are lengths
        const ma = unitInMetres(field.units), mb = unitInMetres(labels.units)
        if (ma !== undefined && mb !== undefined && ma !== mb) {
            a.premultiply(new Matrix4().makeScale(ma, ma, ma))
            b.premultiply(new Matrix4().makeScale(mb, mb, mb))
        }
        return target.copy(b).invert().multiply(a)
    }

    private _labelsChanged() {
        this._definesChanged()
        this.setDirty({change: 'labels'})
    }

    private _labelsUpdate = () => this.setDirty({change: 'labels'})

    /**
     * The value range used: {@link range} once set (by the user, a preset with a range, or a saved file), else the value
     * range of the field.
     */
    effectiveRange(field?: VolumeData): [number, number] {
        // a range changed in place (range.set(...)) does not call the setter: it differs from the one written here
        if (!this._rangeSet && (this.range.x !== this._autoRange[0] || this.range.y !== this._autoRange[1])) this._rangeSet = true
        if (this._rangeSet || !field) return [this.range.x, this.range.y]
        return field.valueRange
    }

    // the range last written by the material itself (the default, or the range of the field)
    private _autoRange: [number, number] = [0, 1]

    private _setAutoRange(r: [number, number]) {
        this.range.set(r[0], r[1])
        this._autoRange = [r[0], r[1]]
    }

    // the drawn field changed (in updateDerived or onBeforeRender, whichever runs first): the range shown in the
    // UI follows the field until it is set
    private _recordField(field: VolumeData) {
        this._lastField?.events.removeEventListener('update', this._lastFieldChanged)
        this._lastField = field
        field.events.addEventListener('update', this._lastFieldChanged)
        if (!this._rangeSet && this.effectiveRange(field) === field.valueRange) this._setAutoRange(field.valueRange)
        this._lastFieldChanged()
    }
    // tells a UI that shows the drawn field ({@link lastField}: its histogram in the transfer function editor) that
    // it changed: another field is drawn, or its data changed. Not a material change: nothing is compiled or saved
    private _lastFieldChanged = () => this.dispatchEvent({type: 'lastFieldChange', field: this._lastField} as any)
    // set at the end of the constructor: the @onChange callbacks also run for the initial values of the fields
    private declare _constructed?: boolean
    private _fieldUpdate = () => this.setDirty({change: 'field'})

    @uiDropdown('Mode', (['composite', 'mip', 'minip', 'average', 'iso', 'xray'] as VolumeRenderMode[]).map(label => ({label})))
    @onChange(VolumeMaterial.prototype._modeChanged)
    @serialize() mode: VolumeRenderMode = 'composite'

    /**
     * The value range shown, in data units: `x` maps to 0 and `y` to 1 on the transfer function (window and level:
     * centre `(x + y) / 2`, width `y - x`). Defaults to the value range of the field.
     */
    @uiVector('Range')
    @onChange(VolumeMaterial.prototype._rangeChanged)
    @serialize() range = new Vector2(0, 1)

    @serialize() transferFunction = new TransferFunction()

    /**
     * Name of the preset in {@link volumePresets} last applied with {@link setPreset}. Changing it in the UI applies it.
     */
    @uiDropdown('Preset', Object.keys(volumePresets).map(label => ({label})))
    @onChange(VolumeMaterial.prototype._presetChanged)
    @serialize() preset = ''

    /**
     * Multiplies the opacity of every sample (composite and x-ray modes).
     */
    @uiSlider('Density', [0, 10], 0.01)
    @serialize() density = 1

    /**
     * The distance, in the units of the field ({@link VolumeData.units}), over which a sample has the opacity of the
     * transfer function (at density 1). 0: the smallest voxel spacing of the field. Opacity follows the physical length
     * of each step, so data with thick slices looks the same from every side (vtk.js scalar opacity unit distance).
     */
    @uiNumber('Opacity Unit Distance')
    @serialize() opacityUnitDistance = 0

    /**
     * Samples per voxel along the ray when the image is still. Higher is smoother and slower.
     */
    @uiSlider('Sampling Rate', [0.1, 4], 0.05)
    @serialize() samplingRate = 1

    /**
     * Samples per voxel while the camera or a setting changes. The full rate is used once the frame is still.
     */
    @uiSlider('Interactive Rate', [0.1, 4], 0.05)
    @serialize() interactiveSamplingRate = 0.5

    /**
     * How values over the {@link range} spread over the transfer function: `linear`, or `log`, `sqrt` and `asinh` to
     * give faint values more of it (data with a large dynamic range: astronomy, fluorescence microscopy, simulations).
     * The functions of SAOImage DS9. The transfer function, the iso value and the empty space maps use the scaled value.
     */
    @uiDropdown('Value Scale', valueScales.map(label => ({label})))
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() valueScale: VolumeValueScale = 'linear'

    /**
     * The exponent `a` of the `log` scale, `log10(a x + 1) / log10(a)`: higher stretches faint values more. Default
     * 1000, as DS9.
     */
    @uiNumber('Log Exponent')
    @serialize() logExponent = 1000

    /**
     * The value of the isosurface in `iso` mode, in data units.
     */
    @uiNumber('Iso Value')
    @serialize() isoValue = 0.5

    /**
     * Offsets the start of each ray by a per-pixel noise that changes every frame. `ProgressivePlugin` averages the
     * frames, which removes the banding of the step size.
     */
    @uiToggle('Jitter')
    @serialize() jitter = true

    /**
     * Crop box in texture coordinates (0..1 per axis).
     */
    @uiVector('Crop Min', undefined, 0.01)
    @serialize() cropMin = new Vector3(0, 0, 0)
    @uiVector('Crop Max', undefined, 0.01)
    @serialize() cropMax = new Vector3(1, 1, 1)

    /**
     * Linear interpolation between voxels; off shows the voxels as blocks.
     */
    @uiToggle('Interpolate')
    @onChange(VolumeMaterial.prototype._interpolateChanged)
    @serialize() interpolate = true

    /**
     * Skip the parts of the volume that add nothing to the image: blocks whose values all have zero opacity on the
     * transfer function (composite and x-ray), that do not contain the iso value (iso), or that cannot change the
     * maximum or minimum so far (MIP, MinIP). Rays jump over them using a Chebyshev distance map of the empty blocks
     * ({@link EmptySpaceMap}); the image is the same as without it.
     *
     * The block maps are built on the GPU by {@link VolumePlugin}; without the plugin, or while they build, the rays
     * march every sample. Off with a material extension that replaces `volSample` or `volClassify`.
     */
    @uiToggle('Skip Empty Space')
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() emptySpaceSkipping = true

    /**
     * Size of the blocks for {@link emptySpaceSkipping}, in voxels along each axis. Smaller blocks fit the shape of
     * the data closer; larger ones mean fewer lookups and smaller maps.
     */
    @uiDropdown('Skip Block Size', [4, 8, 16].map(value => ({label: String(value), value})))
    @onChange(VolumeMaterial.prototype._blockSizeChanged)
    @serialize() skipBlockSize = 8

    /**
     * Read the gradient for shading from a precomputed texture ({@link GradientField}, 4 bytes per voxel) instead
     * of six samples of the field. Worth it when every sample is shaded (lighting, in the next phase); in iso mode only
     * one point per ray is.
     */
    @uiToggle('Gradient Texture')
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() gradientTexture = false

    /**
     * Sampling of the field between voxels: `linear` (8 voxels), or `cubic`, a tricubic B-spline (64 voxels in 8
     * lookups) that is smoother, for isosurfaces and shading, and slower.
     */
    @uiDropdown('Sampling', (['linear', 'cubic'] as const).map(label => ({label})))
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() sampling: 'linear' | 'cubic' = 'linear'

    /**
     * Lighting by the lights and the environment of the scene, see {@link VolumeShading}. Iso mode is always shaded as
     * a surface when it is not `none`.
     */
    @uiDropdown('Shading', (['none', 'surface', 'volume', 'hybrid'] as VolumeShading[]).map(label => ({label})))
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() shading: VolumeShading = 'none'

    /**
     * Hybrid shading: how fast a stronger gradient turns a sample into a surface. The surface share is
     * `1 - exp(-gradientFactor * |gradient|)`, with the gradient of the transfer function coordinate per voxel
     * (Exposure Render's gradient factor).
     */
    @uiSlider('Gradient Factor', [0, 100], 0.5)
    @serialize() gradientFactor = 20

    /**
     * Volume shading: the Henyey-Greenstein anisotropy of the scattering, from -1 (back to the light) through 0
     * (the same in all directions) to 1 (forward, bright when looking toward the light).
     */
    @uiSlider('Anisotropy', [-0.95, 0.95], 0.01)
    @serialize() anisotropy = 0

    /**
     * Volume shading: light scattered more than once, as in clouds (approximated by octaves, Wrenninge 2015). 0 is
     * single scattering; about 0.5 makes dense media bright and soft, and lights their shadowed parts. At most 0.5
     * keeps the energy right.
     */
    @uiSlider('Multiple Scattering', [0, 1], 0.01)
    @onChange(VolumeMaterial.prototype._definesChanged) // the uniform carries the value, the define turns the octaves on
    @serialize() multipleScattering = 0

    /**
     * Volume and hybrid shading: how light reaches the inside, see {@link VolumeLightModel}. `cloud` and `cinematic`
     * build a {@link LightCache} per volume (instead of the light volume and the ambient occlusion), at
     * {@link lightingResolution}; {@link shadows}, {@link ambientOcclusion} and {@link multipleScattering} are then
     * not used, nor {@link anisotropy} with `cloud`.
     */
    @uiDropdown('Light Model', (['standard', 'cloud', 'cinematic', 'pathtrace'] as VolumeLightModel[]).map(label => ({label})))
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() lightModel: VolumeLightModel = 'standard'

    /**
     * Cloud light model: strength of the light scattered more than once (the scattering orders, the light from the lit
     * parts around and the fill from the sky), as Cloud Lab's `scattering`. 1 by default; about 0.1 to 2.
     */
    @uiSlider('Cloud Scattering', [0, 2], 0.01)
    @serialize() cloudScattering = 1

    /**
     * Cloud light model: light from the sky on the cloud, radiance, added to what the environment gives from above.
     * Cloud Lab's rigs set it apart from the sky seen behind the cloud, so a reddened sun keeps a cool fill.
     */
    @uiColor('Cloud Sky Light')
    @serialize() cloudSkyLight = new Color(0x000000)

    /**
     * Cloud light model: light from below (the ground, a cloud deck under it), radiance, added to what the environment
     * gives from below (Cloud Lab's `bounce`).
     */
    @uiColor('Cloud Ground Light')
    @serialize() cloudGroundLight = new Color(0x000000)

    /**
     * Cloud light model: shows one part of the light instead of the image, see {@link VolumeCloudDebug}.
     */
    @uiDropdown('Cloud Debug', cloudDebugViews.map(label => ({label})))
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() cloudDebug: VolumeCloudDebug = 'none'

    /**
     * Composite mode: the distance from the camera, in world units, over which the opacity fades in (from nothing at
     * about a ninth of it), so a camera inside a dense medium (flying through a cloud) sees through what is next to it.
     * 0 (default) is off.
     */
    @uiNumber('Near Fade')
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() nearFade = 0

    /**
     * Composite mode: steps that grow with the distance from the camera, by this fraction of the step per world unit
     * (Cloud Lab's clouds: 0.04 per km), so far parts of a large volume take fewer samples. 0 (default): every step
     * is the same. Empty space skipping keeps the same samples (the steps follow a fixed series per pixel).
     */
    @uiNumber('Step Growth')
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() stepGrowth = 0

    /**
     * {@link lightModel} `pathtrace`: the most times a path scatters (Russian roulette ends most paths sooner).
     */
    @uiNumber('Path Bounces')
    @serialize() pathBounces = 64

    /**
     * {@link lightModel} `pathtrace`: the albedo of the medium, times the transfer function's colour (1: no light lost
     * where it scatters).
     */
    @uiNumber('Path Albedo')
    @serialize() pathAlbedo = 1

    /**
     * {@link lightModel} `pathtrace`: how paths are traced.
     * - `physical`: physically based (volren): next event estimation with multiple importance sampling to the sharp
     *   environment, Russian roulette, an energy conserving surface. The ground truth of the real-time light.
     * - `cinematic`: the method of Siemens Healthineers' Cinematic Rendering as K. Engel's patents describe it
     *   (US 10,068,368 B2, US 9,905,042 B2): unbranched paths whose colour is multiplied by the transfer function's at
     *   each scatter, mirror reflections at surfaces, turns toward the intense light sources ({@link shadowStrength}),
     *   absorption after {@link pathBounces} scatters, and on leaving the light of the probe chosen by the path's history:
     *   the probe after a turn toward an intense source, the probe prefiltered by the surface's GGX lobe
     *   ({@link roughness}) after reflections only, the diffuse (irradiance) probe after scattering in the tissue.
     */
    @uiDropdown('Path Style', ['physical', 'cinematic'].map(label => ({label})))
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() pathStyle: 'physical' | 'cinematic' = 'physical'

    /**
     * {@link pathStyle} `cinematic`: the probability that a scatter turns toward an intense light source (the
     * environment's texels brighter than `PathEnvironment.intenseThreshold` times its mean, and the scene's directional
     * lights), the "shadow strength" of US 9,905,042 B2. 0: no turns; 1: every scatter.
     */
    @uiSlider('Shadow Strength', [0, 1], 0.01)
    @serialize() shadowStrength = 0.5

    /**
     * Composite mode: haze between the camera and the volume, as extinction per world unit of air: what the volume
     * shows fades toward {@link hazeColor} with the distance its light travels (Cloud Lab's haze, 0.0062 per km times
     * its `haze`). 0 (default) is off. The haze of the rest of the scene is not drawn here.
     */
    @uiNumber('Haze')
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() haze = 0

    /**
     * The colour of the air for {@link haze}, radiance (the sky near the horizon).
     */
    @uiColor('Haze Color')
    @serialize() hazeColor = new Color(0.6, 0.65, 0.75)

    /**
     * Scale of the colour in every mode. Unlit (`shading: 'none'`), the transfer function colour is emitted light, and
     * above 1 it glows with `BloomPlugin`; lit, it scales the shaded result.
     */
    @uiSlider('Intensity', [0, 20], 0.01)
    @serialize() intensity = 1

    /**
     * Surface shading: roughness of the GGX highlight.
     */
    @uiSlider('Roughness', [0, 1], 0.01)
    @serialize() roughness = 0.5

    /**
     * Surface shading: strength of the highlight (reflectance 0.04 at 1).
     */
    @uiSlider('Specular', [0, 2], 0.01)
    @serialize() specular = 1

    /**
     * The volume shadows itself from one light of the scene: the first directional, spot or point light that casts
     * shadows, else the first directional light. A {@link LightVolume} built on the GPU by {@link VolumePlugin}. Point
     * and spot lights are taken as coming from one direction (from the centre of the volume).
     */
    @uiToggle('Shadows')
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() shadows = false

    /**
     * Local ambient occlusion: darkens the environment and ambient light in creases and inside dense parts. An
     * {@link AmbientOcclusionVolume} built on the GPU by {@link VolumePlugin}.
     */
    @uiToggle('Ambient Occlusion')
    @onChange(VolumeMaterial.prototype._definesChanged)
    @serialize() ambientOcclusion = false

    /**
     * Reach of the ambient occlusion, in voxels of the data (also when its texture is downsampled).
     */
    @uiSlider('AO Radius', [1, 32], 1)
    @serialize() aoRadius = 8

    /**
     * Resolution of the shadow and ambient occlusion volumes relative to the field, per axis.
     */
    @uiDropdown('Lighting Resolution', [0.25, 0.5, 1].map(value => ({label: String(value), value})))
    @serialize() lightingResolution = 0.5

    /**
     * Show the work per pixel instead of the image: red is the samples read, green the loop iterations and blue the
     * samples a ray would read without {@link emptySpaceSkipping}, each over 512. Not saved.
     */
    @uiToggle('Debug: Show Steps')
    @onChange(VolumeMaterial.prototype._definesChanged)
    debugSteps = false

    /**
     * Set by {@link VolumePlugin} while the frame is not still, to use {@link interactiveSamplingRate}.
     */
    interactive = false



    constructor(parameters?: {field?: VolumeData, mode?: VolumeRenderMode, preset?: string}) {
        super()
        iMaterialCommons.upgradeMaterial.call(this)
        super.setValues({
            vertexShader,
            fragmentShader: voxelModelGLSL + '\n' + lightDepthGLSL + '\n' + fragmentShader.replace('#include <vol_pathtrace>', pathtraceGLSL),
            // the three.js light uniforms, used when shading is on (material.lights)
            uniforms: UniformsUtils.merge([UniformsLib.lights, {
                volumeMap: {value: null},
                transferMap: {value: null},
                uBoxSize: {value: new Vector3(1, 1, 1)},
                uShear: {value: new Matrix3()},
                uShearInv: {value: new Matrix3()},
                uVolumeSize: {value: new Vector3(1, 1, 1)},
                uValueMap: {value: new Vector2(1, 0)},
                uSamplingRate: {value: 1},
                uDensity: {value: 1},
                uPhysicalSize: {value: new Vector3(1, 1, 1)},
                uOpacityUnit: {value: 1},
                uIsoValue: {value: 0.5},
                uIsoRaw: {value: 0.5},
                uCropMin: {value: new Vector3(0, 0, 0)},
                uCropMax: {value: new Vector3(1, 1, 1)},
                uResolution: {value: new Vector2(1, 1)},
                uNormalMatrix: {value: new Matrix3()},
                cameraNearFar: {value: new Vector2(0.1, 1000)},
                frameCount: {value: 0},
                uJitter: {value: 1},
                uSkipMap: {value: null},
                uMinMaxMap: {value: null},
                uSkipReady: {value: 0},
                uSkipDilation: {value: 0},
                uMinMaxReady: {value: 0},
                uBlockGrid: {value: new Vector3(1, 1, 1)},
                uBlockSize: {value: 8},
                uOpenEnds: {value: 0},
                uOpenExtent: {value: new Vector2(0, 1)},
                uGradientMap: {value: null},
                uGradientReady: {value: 0},
                uEnvSH: {value: Array.from({length: 9}, () => new Vector3())},
                uEnvRotation: {value: new Matrix3()},
                uGradientFactor: {value: 20},
                uAnisotropy: {value: 0},
                uRoughness: {value: 0.5},
                uMultipleScattering: {value: 0},
                uIntensity: {value: 1},
                uSpecular: {value: 1},
                uLightMap: {value: null},
                uLightReady: {value: 0},
                uLightPerm: {value: new Matrix3()},
                uLightOffset: {value: new Vector3()},
                uShadowLightType: {value: 0},
                uShadowLightIndex: {value: 0},
                uAOMap: {value: null},
                uAOReady: {value: 0},
                uAOBias: {value: 3},
                uCloudCache: {value: null},
                uCloudReady: {value: 0},
                uCloudSunStep: {value: new Vector3()},
                uCloudSunUnits: {value: 1},
                uCloudUpStep: {value: new Vector3()},
                uCloudHeight: {value: new Vector4(0, 1, 0, 0)},
                uCloudScattering: {value: 1},
                uCloudSkyLight: {value: new Color()},
                uNearFade: {value: 0},
                uStepGrowth: {value: 0},
                // the path tracer (lightModel 'pathtrace')
                uMajorantMap: {value: null},
                uMajorantReady: {value: 0},
                uGlobalMajorant: {value: 0},
                uPtEnv: {value: null},
                uPtImportance: {value: null},
                uPtImpBaseMip: {value: 0},
                uPtImpSize: {value: 1},
                uPtEnvStrength: {value: 1},
                uPtEnvReady: {value: 0},
                uPtBounces: {value: 64},
                uPtAlbedo: {value: 1},
                uPtIntense: {value: null},
                uPtPrefiltered: {value: null},
                uPtShadowStrength: {value: 0.5},
                uObjectToWorld: {value: new Matrix3()},
                uWorldToObject: {value: new Matrix3()},
                uPtResolution: {value: new Vector2(1, 1)},
                uPtSeed: {value: 1973},
                uHaze: {value: 0},
                uHazeColor: {value: new Color()},
                uCloudGroundLight: {value: new Color()},
                uCloudLightType: {value: 0},
                uCloudLightIndex: {value: 0},
                uLogExponent: {value: 1000},
                uLabelMap: {value: null},
                uLabelReady: {value: 0},
                uLabelsOnly: {value: 0},
                uLabelOpacity: {value: 1},
                uLabelTransform: {value: new Matrix4()},
            }]),
            defines: {
                VOLUME_MODE: 0,
                VOL_VALUE_SCALE: 0,
                VOL_GRADIENT_MAX: gradientMaxLength.toFixed(7),
                VOL_TF_WIDTH: TransferFunction.TextureWidth.toFixed(1),
            },
            side: BackSide,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            premultipliedAlpha: true,
            blending: NormalBlending,
            clipping: true,
        })
        this.userData.renderToGBuffer = false
        this.userData.renderToDepth = false
        this.transferFunction.addEventListener('update', this._tfUpdate)
        this.labels.addEventListener('update', this._labelsUpdate)
        if (parameters?.mode) this.mode = parameters.mode
        if (parameters?.field) this.field = parameters.field
        // an explicit preset also sets its range (the CT presets are in HU); the default one stretches over the field
        this.setPreset(parameters?.preset ?? defaultVolumePresetName, !!parameters?.preset)
        // a volume that no longer uses this material: its light and occlusion volumes go
        this.addEventListener('removeFromMesh' as any, (e: any) => e.object && this._derived.release(e.object))
        this._constructed = true
        this._definesChanged()
    }

    private _tfUpdate = () => this.setDirty({change: 'transferFunction'})

    /**
     * Load a transfer function from a file's text: an MRIcroGL `.clut` colour table, a NiiVue colour map (JSON with
     * `R`, `G`, `B`), or a saved {@link TransferFunction} (JSON with `colorPoints`). The range the file gives (if any)
     * becomes {@link range}.
     */
    importTransferFunction(text: string, name = 'imported') {
        const trimmed = text.trim()
        let parsed: ParsedTransferFunction
        if (trimmed.startsWith('{')) {
            const json = JSON.parse(trimmed)
            if (Array.isArray(json.colorPoints)) {
                parsed = {preset: {name: json.name || name, absolute: false, colors: json.colorPoints, opacities: json.opacityPoints ?? [[0, 0], [1, 1]]}}
            } else parsed = parseNiiVueColormap(json, name)
        } else parsed = parseClut(trimmed, name)
        // the points as they are (setPreset would stretch them to span 0..1)
        const tf = this.transferFunction
        tf.colorPoints = parsed.preset.colors.map(p => [...p])
        tf.opacityPoints = parsed.preset.opacities.map(p => [...p])
        tf.name = parsed.preset.name
        tf.setDirty()
        this.setPresetName('')
        if (parsed.range) {
            this.range.set(parsed.range[0], parsed.range[1])
            this._rangeSet = true
        }
        this.setDirty({change: 'transferFunction'})
    }

    /**
     * Apply a preset from {@link volumePresets}. A preset with an absolute range also sets {@link range}, unless
     * `setRange` is false.
     */
    setPreset(name: string, setRange = true) {
        const preset = volumePresets[name]
        if (!preset) {
            console.warn('VolumeMaterial: unknown preset', name)
            return
        }
        const range = this.transferFunction.setPreset(preset)
        if (range && setRange) {
            this.range.set(range[0], range[1])
            this._rangeSet = true
        }
        this.setPresetName(name)
        this.setDirty({change: 'preset'})
    }

    /**
     * Name {@link preset} without applying it (the points stay as they are): for undo and copies.
     */
    setPresetName(name: string) {
        if (this.preset === name) return
        this._skipPresetChange = true
        this.preset = name
        this._skipPresetChange = false
    }

    /**
     * Whether {@link range} follows the value range of the field (it was never set, or {@link resetRange} was called).
     */
    get rangeFollowsData(): boolean {
        this.effectiveRange(this._lastField ?? this._field) // notices a range changed in place
        return !this._rangeSet
    }

    private _skipPresetChange = false
    private _presetChanged() {
        if (this._skipPresetChange || !this.preset) return
        this.setPreset(this.preset)
    }

    private _modeChanged() {
        this.defines.VOLUME_MODE = modeDefine[this.mode] ?? 0
        // an isosurface is opaque: it writes its depth and goes into the G-buffer (VolumeGBufferMaterial)
        const iso = this.mode === 'iso'
        if (iso) this.defines.VOL_WRITE_DEPTH = 1
        else delete this.defines.VOL_WRITE_DEPTH
        this.transparent = !iso
        this.depthWrite = iso
        if (this.userData) {
            this.userData.renderToGBuffer = iso
            this.userData.renderToDepth = iso
        }
        // the defines that depend on the mode (VOL_NEAR_FADE, VOL_HAZE)
        this._definesChanged()
        this.needsUpdate = true
        this.setDirty({change: 'mode'})
    }

    private _gbufferMaterial?: VolumeGBufferMaterial
    private _depthMaterial?: VolumeDepthMaterial

    /**
     * The material that draws the isosurface into a depth pass, such as that of DepthBufferPlugin (iso mode), see
     * {@link VolumeDepthMaterial}.
     */
    get depthMaterial(): VolumeDepthMaterial {
        if (!this._depthMaterial) this._depthMaterial = new VolumeDepthMaterial(this)
        return this._depthMaterial
    }

    /**
     * The material that draws the isosurface into the G-buffer (iso mode), see {@link VolumeGBufferMaterial}.
     */
    get gbufferMaterial(): VolumeGBufferMaterial {
        if (!this._gbufferMaterial) this._gbufferMaterial = new VolumeGBufferMaterial(this)
        return this._gbufferMaterial
    }

    private _definesChanged() {
        if (!this._constructed) return
        const d = this.defines
        const set = (name: string, on: boolean) => {
            if (!!d[name] === on) return
            if (on) d[name] = 1
            else delete d[name]
            this.needsUpdate = true
        }
        set('VOL_SKIP', this.emptySpaceSkipping)
        set('VOL_CUBIC', this._cubic())
        const shading = shadingDefine[this.shading] ?? 0
        if ((d.VOL_LIGHTING ?? 0) !== shading) {
            if (shading) d.VOL_LIGHTING = shading
            else delete d.VOL_LIGHTING
            this.needsUpdate = true
        }
        if (this.lights !== shading > 0) {
            this.lights = shading > 0
            this.needsUpdate = true
        }
        const cloud = this._cloudLight()
        // the path tracer finds the shadows and the scattering itself
        const own = cloud || this._pathTrace()
        set('VOL_SHADOWS', shading > 0 && this.shadows && !own)
        // compiled in only when used: the octaves cost three more phase functions per light and sample
        set('VOL_MULTIPLE_SCATTERING', shading > 0 && this.multipleScattering > 0 && !own)
        set('VOL_AO', shading > 0 && this.ambientOcclusion && !own)
        set('VOL_CLOUD_LIGHT', cloud)
        set('VOL_CINEMATIC', cloud && this.lightModel === 'cinematic')
        set('VOL_PATHTRACE', this._pathTrace())
        set('VOL_PT_CINEMATIC', this._pathTrace() && this.pathStyle === 'cinematic')
        set('VOL_NEAR_FADE', this.mode === 'composite' && this.nearFade > 0)
        set('VOL_HAZE', this.mode === 'composite' && this.haze > 0)
        set('VOL_STEP_GROWTH', this.mode === 'composite' && this.stepGrowth > 0)
        const debug = cloud ? Math.max(0, cloudDebugViews.indexOf(this.cloudDebug)) : 0
        if ((d.VOL_CLOUD_DEBUG ?? 0) !== debug) {
            if (debug) d.VOL_CLOUD_DEBUG = debug
            else delete d.VOL_CLOUD_DEBUG
            this.needsUpdate = true
        }
        set('VOL_GRADIENT_MAP', this.gradientTexture)
        set('VOL_DEBUG_STEPS', this.debugSteps)
        set('VOL_LABELS', !!this.labelField)
        const scale = Math.max(0, valueScales.indexOf(this.valueScale))
        if (d.VOL_VALUE_SCALE !== scale) {
            d.VOL_VALUE_SCALE = scale
            this.needsUpdate = true
        }
        this.setDirty({change: 'defines'})
    }

    private _blockSizeChanged() {
        // (the @onChange callbacks also run while the fields are initialized)
        this._derived?.resetBlocks()
        this.setDirty({change: 'skipBlockSize'})
    }

    /**
     * Texture value to transfer function coordinate (`t * x + y`) for the field and {@link range}.
     */
    /** @internal */
    _valueMap(field: VolumeData): [number, number] {
        const [t0, t1] = field.textureRange
        const [r0, r1] = this.effectiveRange(field)
        const span = r1 - r0 || 1
        return [(t1 - t0) / span, (t0 - r0) / span]
    }

    /**
     * {@link isoValue} on the transfer function coordinate before the value scale, not clamped: the crossing is found
     * on it.
     * @internal
     */
    _isoRaw(field: VolumeData) {
        const [r0, r1] = this.effectiveRange(field)
        return (this.isoValue - r0) / (r1 - r0 || 1)
    }

    /**
     * {@link isoValue} on the transfer function coordinate (after the value scale), for its colour.
     * @internal
     */
    _isoCoordinate(field: VolumeData) {
        const [r0, r1] = this.effectiveRange(field)
        return scaleValue((this.isoValue - r0) / (r1 - r0 || 1), this.valueScale, this.logExponent)
    }

    /**
     * Builds the GPU maps the march uses ({@link emptySpaceSkipping}, {@link gradientTexture}, and with `context.object`
     * the shadow and occlusion volumes of that volume), spending at most `budget` texture reads; called by
     * {@link VolumePlugin} before each frame, for each volume. Returns the reads spent.
     */
    updateDerived(renderer: WebGLRenderer, budget = Infinity, context: VolumeDerivedContext = {}): number {
        const field = this.resolveField(context.object) ?? this._lastField
        if (!field) return 0
        if (field !== this._lastField) this._recordField(field)
        // the kernels below read the texture as the march does (_samplingDefines): with this material's filter, set here
        // as the march sets it before drawing (another material sharing the field may draw it with another filter)
        detectFloatFiltering(renderer)
        field.interpolate = this.interpolate
        return this._derived.update(renderer, budget, field, context)
    }

    /**
     * Rebuild the maps of {@link updateDerived}, including those cached on the field.
     */
    invalidateDerived() {
        this._derived.invalidate()
        this._field?.invalidateDerived()
    }


    /**
     * The values of the uniforms of classify.glsl for a field drawn on a volume object: those the march draws with
     * ({@link onBeforeRender}) and the lighting kernels read (`VolumeDerivedFields`), from one place.
     * @internal
     */
    _classifyValues(field: VolumeData | undefined, object?: Object3D | null): Record<string, any> {
        const values: Record<string, any> = {
            transferMap: this.transferFunction.texture,
            uCropMin: this.cropMin.clone(),
            uCropMax: this.cropMax.clone(),
            uLogExponent: this.logExponent,
        }
        if (field) {
            values.volumeMap = field.texture
            values.uValueMap = new Vector2(...this._valueMap(field))
        }
        // the labels of this volume (a shared material draws volumes with and without labels); a label map shown alone
        // shows nothing until its colours are built
        const labels = this.resolveLabelField(object)
        const lcv = labels ? this._derived._labelVolumes.get(labels) : undefined
        const ready = !!(labels && lcv?.texture)
        values.uLabelsOnly = labels && labels === field ? 1 : 0
        values.uLabelReady = ready ? 1 : 0
        values.uLabelMap = ready ? lcv!.texture : null
        values.uLabelOpacity = this.labelOpacity
        values.uLabelTransform = ready && field ? this.labelTransform(field, labels!) : new Matrix4()
        return values
    }


    /**
     * The shear of a volume object's box (`VolumeObject.boxShear`), else none.
     * @internal
     */
    _boxShear(object?: Object3D | null): Matrix3 {
        const m = (object as any)?.boxShear
        return m?.isMatrix3 ? m : _noShear
    }

    /**
     * The distance over which the transfer function opacity applies, in field units ({@link opacityUnitDistance}).
     */
    /** @internal */
    _opacityUnit(field: VolumeData) {
        return this.opacityUnitDistance > 0 ? this.opacityUnitDistance : Math.min(...field.spacing)
    }










    /**
     * Increments when a lighting field finished building and the image changes ({@link VolumePlugin} then starts
     * the progressive frames again).
     */
    get lightingVersion() {
        return this._derived.lightingVersion
    }

    /**
     * The environment light as spherical harmonics (radiance, world space, 9 coefficients) and the rotation from world
     * to environment directions. Set by {@link VolumePlugin} from `scene.environment`.
     */
    /**
     * The environment for the path tracer ({@link lightModel} `pathtrace`): an equirectangular radiance texture and its
     * importance map (luminance times sin(theta), square, power of two, with mips), set by `VolumePlugin`. Undefined:
     * no environment light.
     */
    setPathEnvironment(env: {radiance: ITexture, importance: ITexture, size: number, strength: number, intense?: ITexture, prefiltered?: ITexture} | undefined) {
        const u = this.uniforms as Record<string, IUniform>
        u.uPtEnv.value = env?.radiance ?? null
        u.uPtImportance.value = env?.importance ?? null
        u.uPtIntense.value = env?.intense ?? env?.importance ?? null
        u.uPtPrefiltered.value = env?.prefiltered ?? null
        // the cube UV layout of the prefiltered probe, as three.js WebGLProgram defines it for an envMap
        const h = (env?.prefiltered?.image as {height?: number} | undefined)?.height
        const d = this.defines as Record<string, any>
        const maxMip = h ? Math.log2(h) - 2 : undefined
        if (d.CUBEUV_MAX_MIP !== (maxMip !== undefined ? maxMip.toFixed(1) : undefined)) {
            if (h && maxMip !== undefined) {
                d.CUBEUV_TEXEL_WIDTH = 1 / (3 * Math.max(2 ** maxMip, 7 * 16))
                d.CUBEUV_TEXEL_HEIGHT = 1 / h
                d.CUBEUV_MAX_MIP = maxMip.toFixed(1)
            } else {
                delete d.CUBEUV_TEXEL_WIDTH
                delete d.CUBEUV_TEXEL_HEIGHT
                delete d.CUBEUV_MAX_MIP
            }
            this.needsUpdate = true
        }
        u.uPtImpSize.value = env?.size ?? 1
        u.uPtImpBaseMip.value = env ? Math.round(Math.log2(env.size)) : 0
        u.uPtEnvStrength.value = env?.strength ?? 1
        u.uPtEnvReady.value = env ? 1 : 0
    }

    private _majorantCache = {version: -1, uuid: '', value: 0}

    /**
     * The largest optical depth per opacity unit (before the density) of the whole transfer function: the majorant of
     * the path tracer while the per-block majorants are built.
     */
    _globalMajorant() {
        // a volClassify hook can return any opacity: the bound of the medium itself (its opacity stops at 1 - 1e-6)
        if (this._derived._skipBounds() === null) return -Math.log(1e-6) * (1 + 1 / 1024)
        const tex = this.transferFunction.texture
        const c = this._majorantCache
        if (c.version !== tex.version || c.uuid !== tex.uuid) {
            const data = tex.image.data as Uint8Array
            let a = 0
            for (let i = 3; i < data.length; i += 4) a = Math.max(a, data[i] / 255)
            c.value = a
            c.version = tex.version
            c.uuid = tex.uuid
        }
        // labels lay their opacity (at most labelOpacity) over the scan's
        const a = this.labelField ? Math.max(c.value, Math.min(1, this.labelOpacity)) : c.value
        // a little up, as the block majorants (the shader's opacity is a float of its own)
        return -Math.log(Math.max(1 - a, 1e-6)) * (1 + 1 / 1024)
    }

    /**
     * Path tracing is on: composite mode, lit, {@link lightModel} `pathtrace`.
     */
    _pathTrace() {
        return this.mode === 'composite' && this.shading !== 'none' && this.lightModel === 'pathtrace'
    }

    setEnvironment(coefficients: Vector3[] | undefined, rotation?: Matrix3) {
        const u = this.uniforms as Record<string, IUniform>
        const sh = u.uEnvSH.value as Vector3[]
        for (let i = 0; i < 9; i++) {
            if (coefficients?.[i]) sh[i].copy(coefficients[i])
            else sh[i].set(0, 0, 0)
        }
        if (rotation) u.uEnvRotation.value.copy(rotation)
        else u.uEnvRotation.value.identity()
    }

    /**
     * Whether a map from {@link updateDerived} is still being built (the march then reads every sample).
     */
    get derivedPending(): boolean {
        return this.isDerivedPending()
    }

    /**
     * Whether a map from {@link updateDerived} is still being built for the field this material shows on `object` (a
     * material shared by volumes with different fields has maps for each). Without an object: the field last drawn.
     */
    isDerivedPending(object?: Object3D | null): boolean {
        const field = (object ? this.resolveField(object) : undefined) ?? this._lastField ?? this._field
        return !!field && this._derived.isPending(object, field)
    }

    /**
     * Bytes on the GPU of the maps of this material ({@link EmptySpaceMap}); the field and the maps cached on it
     * ({@link MinMaxBlocks}, {@link GradientField}) are counted by the field.
     */
    get derivedGpuBytes(): number {
        return this._derived.gpuBytes
    }

    private _rangeChanged() {
        if (this._constructed) this._rangeSet = true
        this.setDirty({change: 'range'})
    }

    private _interpolateChanged() {
        // cubic sampling interpolates: off with interpolate
        this._definesChanged()
        this.setDirty({change: 'interpolate'})
    }

    // the B-spline is made from linear lookups: with interpolate off the field is sampled nearest
    /** @internal */
    /**
     * The light of the {@link LightCache} is on: volume or hybrid shading with {@link lightModel} `cloud` or
     * `cinematic`.
     * @internal
     */
    _cloudLight() {
        return (this.shading === 'volume' || this.shading === 'hybrid') && (this.lightModel === 'cloud' || this.lightModel === 'cinematic')
    }

    _cubic() {
        return this.sampling === 'cubic' && this.interpolate
    }

    /**
     * The reconstruction of the field the march and the lighting fields use, see shaders/sampling.glsl.
     */
    /** @internal */
    _samplingDefines(field: VolumeData): Record<string, number> {
        const d: Record<string, number> = {}
        if (this._cubic()) {
            d.VOL_CUBIC = 1
            if (!field.linearFilterSupported) d.VOL_FETCH_LINEAR = 1
        }
        return d
    }

    /**
     * Set {@link range}: it then stays when another field is drawn, also when it equals the field's value range
     * (setting `range` in place is noticed only when it differs). {@link resetRange} makes it follow the field again.
     */
    setRange(min: number, max: number, setDirty: {refreshUi?: boolean} = {}) {
        this.range.set(min, max)
        this._rangeSet = true
        this.setDirty({change: 'range', needsUpdate: false, ...setDirty})
    }

    /**
     * Fit {@link range} to the value range of the field (the one last drawn, or {@link field}); the range then follows
     * the field until it is set again.
     */
    resetRange() {
        const field = this.lastField
        if (field) this._setAutoRange(field.valueRange)
        else this._autoRange = [this.range.x, this.range.y]
        this._rangeSet = false
        this.setDirty({change: 'range'})
    }

    onBeforeRender(renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, object: Object3D, group: Group): void {
        super.onBeforeRender(renderer, scene, camera, geometry, object, group)
        // before the beforeRender event: the extensions' onObjectRender (the unpack extension's uniforms) run on
        // the frame the extension changes too
        const rm = (renderer as any).renderManager
        this._updateDepthSource(rm)
        iMaterialCommons.onBeforeRender.call(this, renderer, scene, camera, geometry, object, group)
        const u = this.uniforms as Record<string, IUniform>
        const field = this.resolveField(object)
        u.uGradientFactor.value = this.gradientFactor
        u.uAnisotropy.value = this.anisotropy
        u.uRoughness.value = this.roughness
        u.uMultipleScattering.value = this.multipleScattering
        u.uCloudScattering.value = this.cloudScattering
        u.uCloudSkyLight.value.copy(this.cloudSkyLight)
        u.uCloudGroundLight.value.copy(this.cloudGroundLight)
        u.uNearFade.value = this.nearFade
        u.uStepGrowth.value = this.stepGrowth
        u.uPtBounces.value = Math.max(1, Math.round(this.pathBounces))
        u.uPtAlbedo.value = this.pathAlbedo
        u.uPtShadowStrength.value = this.shadowStrength
        u.uHaze.value = this.haze
        u.uHazeColor.value.copy(this.hazeColor)
        u.uIntensity.value = this.intensity
        u.uSpecular.value = this.specular
        if (field) {
            if (field !== this._lastField) this._recordField(field)
            detectFloatFiltering(renderer)
            field.interpolate = this.interpolate
            const fetch = !!this._samplingDefines(field).VOL_FETCH_LINEAR
            if (!!this.defines.VOL_FETCH_LINEAR !== fetch) {
                if (fetch) this.defines.VOL_FETCH_LINEAR = 1
                else delete this.defines.VOL_FETCH_LINEAR
                this.needsUpdate = true
            }
            const [sx, sy, sz] = field.textureSize
            u.uVolumeSize.value.set(sx, sy, sz)
            const [px, py, pz] = field.physicalSize
            u.uPhysicalSize.value.set(px, py, pz)
            u.uOpacityUnit.value = this._opacityUnit(field)
            u.uIsoValue.value = this._isoCoordinate(field)
            u.uIsoRaw.value = this._isoRaw(field)
        }
        // the skip maps, gradients, light and occlusion volumes that are ready
        this._derived.bind(u, object, field)
        // the voxel model (classify.glsl): the values the lighting kernels read too
        for (const [name, value] of Object.entries(this._classifyValues(field, object))) {
            const target = u[name].value
            if (value && !value.isTexture && typeof target?.copy === 'function') target.copy(value)
            else u[name].value = value
        }
        const box = (geometry as any)?.parameters
        if (box && box.width !== undefined) u.uBoxSize.value.set(box.width, box.height, box.depth)
        const shear = this._boxShear(object)
        u.uShear.value.copy(shear)
        u.uShearInv.value.copy(shear).invert()
        const rate = Math.max(0.01, this.interactive ? this.interactiveSamplingRate : this.samplingRate)
        u.uSamplingRate.value = rate
        u.uDensity.value = this.density
        u.uJitter.value = this.jitter ? 1 : 0
        u.uNormalMatrix.value.copy(object.normalMatrix)
        // the uniforms change per object (field, box, matrices): three.js uploads the uniforms of a material only when
        // the material changes between draws, unless asked
        this.uniformsNeedUpdate = true

        const target = renderer.getRenderTarget()
        if (target) u.uResolution.value.set(target.width, target.height)
        else renderer.getDrawingBufferSize(u.uResolution.value)
        if (this._pathTrace()) {
            // directions between object and world space, for the environment of the path tracer
            u.uObjectToWorld.value.setFromMatrix4(object.matrixWorld)
            u.uWorldToObject.value.copy(u.uObjectToWorld.value).invert()
            u.uPtResolution.value.copy(u.uResolution.value)
            u.uGlobalMajorant.value = this._globalMajorant()
        }

        ;(camera as ICamera).updateShaderProperties?.(this as any)
        // the march stops at the near and far planes: also for a camera that is not threepipe's
        u.cameraNearFar.value.set((camera as any).near ?? 0.1, (camera as any).far ?? 1000)
        rm?.updateShaderProperties?.(this) // frameCount
    }

    /**
     * The scene depth the ray stops at: the depth unpack extension of the viewer drawing this material, its primary
     * G-buffer (GBufferPlugin) or depth buffer (DepthBufferPlugin). An extension registered for another G-buffer is
     * replaced, as SSAOPlugin does (two would define getDepth). Drawn by a renderer with no render manager, the
     * material has no scene depth and uses the hardware depth test.
     *
     * One material drawn by two viewers in the same frame swaps the extension at each draw: the two programs are
     * both cached (the extension is in the program cache key), so a swap switches the program, it does not compile.
     */
    private _updateDepthSource(rm: any) {
        const ext = rm?.gbufferUnpackExtension as MaterialExtension | undefined
        if (ext !== this._unpackExtension) {
            // only the extension this material registered itself is removed: one registered by the user stays
            if (this._unpackExtension) this.unregisterMaterialExtensions([this._unpackExtension])
            this._unpackExtension = undefined
            if (ext && !this.materialExtensions.includes(ext)) {
                this.registerMaterialExtensions([ext])
                this._unpackExtension = ext
            }
        }
        // only when the shader reads the scene depth: the G-buffer depth or the depth buffer; another primary
        // G-buffer keeps the hardware depth test. The isosurface writes its own depth and is depth tested
        const def = (k: string) => {
            const v = ext?.extraDefines?.[k]
            return typeof v === 'function' ? v() : v
        }
        const hasDepth = !!rm?.gbufferTarget && this.mode !== 'iso' && !!(def('HAS_NORMAL_DEPTH_BUFFER') || def('HAS_DEPTH_BUFFER'))
        // with scene depth in the shader, the back faces must not be depth tested: a mesh inside the volume would
        // hide the part of the volume in front of it
        if (this.depthTest === hasDepth) this.depthTest = !hasDepth
    }

    // region serialization

    /**
     * The standard material settings saved with the volume settings: the ones a user changes. The others are kept by
     * the material itself (side, transparency, depth test, lights), and three.js `ShaderMaterial.toJSON` would also
     * write the shader source and its uniforms.
     */
    static readonly SavedMaterialProperties = ['visible', 'toneMapped', 'colorWrite', 'blending', 'blendSrc', 'blendDst',
        'blendEquation', 'blendSrcAlpha', 'blendDstAlpha', 'blendEquationAlpha'] as const

    toJSON(meta?: SerializationMetaType, _internal = false): any {
        if (_internal) {
            this.effectiveRange() // notices a range changed in place (range.set)
            const std: Record<string, any> = {}
            for (const k of VolumeMaterial.SavedMaterialProperties) {
                const v = (this as any)[k]
                if (v !== null && v !== undefined) std[k] = v
            }
            return {
                uuid: this.uuid,
                type: this.constructor.TYPE,
                name: this.name,
                ...std,
                ...ThreeSerialization.Serialize(this, meta, true),
                // whether the range was set (by the user, a preset with a range, a file) or follows the data
                rangeSet: this._rangeSet,
                labels: this.labelField || this.labels.ids.length ? this.labels.toJSON() : undefined,
            }
        }
        return ThreeSerialization.Serialize(this, meta, false)
    }

    fromJSON(data: any, meta?: SerializationMetaType, _internal = false): this | null {
        if (_internal) {
            const preset = data.preset
            const d = {...data}
            delete d.preset // the transfer function points are saved, do not re-apply the preset over them
            delete d.rangeSet
            for (const k of VolumeMaterial.SavedMaterialProperties) {
                if (d[k] !== undefined) (this as any)[k] = d[k]
                delete d[k]
            }
            delete d.labels
            if (data.labels) this.labels.fromJSON(data.labels)
            ThreeSerialization.Deserialize(d, this, meta, true)
            if (preset !== undefined) {
                this._skipPresetChange = true
                this.preset = preset
                this._skipPresetChange = false
            }
            // files saved before rangeSet was written: the saved range was the one shown
            this._rangeSet = data.rangeSet ?? true
            // a range that follows the data: the saved one is the automatic one (not a change made in place)
            if (!this._rangeSet) this._autoRange = [this.range.x, this.range.y]
            this.transferFunction.setDirty()
            this._modeChanged()
            this._definesChanged()
            this._blockSizeChanged()
            return this
        }
        this.dispatchEvent({type: 'beforeDeserialize', data, meta, bubbleToObject: true, bubbleToParent: true} as any)
        return this
    }

    /**
     * Copies the settings (not the field) from another volume material.
     */
    copy(source: Material | any): this {
        return this.setValues(source)
    }

    private _copySettings(source: VolumeMaterial) {
        this.mode = source.mode
        this.range.copy(source.range)
        this.transferFunction.copy(source.transferFunction)
        // keep the copied transfer function and range: set the name without applying the preset
        this.setPresetName(source.preset)
        this.density = source.density
        this.samplingRate = source.samplingRate
        this.interactiveSamplingRate = source.interactiveSamplingRate
        this.isoValue = source.isoValue
        this.valueScale = source.valueScale
        this.logExponent = source.logExponent
        this.jitter = source.jitter
        this.cropMin.copy(source.cropMin)
        this.cropMax.copy(source.cropMax)
        this.interpolate = source.interpolate
        this.emptySpaceSkipping = source.emptySpaceSkipping
        this.skipBlockSize = source.skipBlockSize
        this.gradientTexture = source.gradientTexture
        this.sourceField = source.sourceField
        this.labelField = source.labelField
        this.labelOpacity = source.labelOpacity
        this.labelSmoothing = source.labelSmoothing
        this.labels.copy(source.labels)
        this.opacityUnitDistance = source.opacityUnitDistance
        this.sampling = source.sampling
        this.shading = source.shading
        this.gradientFactor = source.gradientFactor
        this.anisotropy = source.anisotropy
        this.multipleScattering = source.multipleScattering
        this.lightModel = source.lightModel
        this.cloudScattering = source.cloudScattering
        this.cloudSkyLight.copy(source.cloudSkyLight)
        this.cloudGroundLight.copy(source.cloudGroundLight)
        this.cloudDebug = source.cloudDebug
        this.nearFade = source.nearFade
        this.stepGrowth = source.stepGrowth
        this.pathBounces = source.pathBounces
        this.pathAlbedo = source.pathAlbedo
        this.pathStyle = source.pathStyle
        this.shadowStrength = source.shadowStrength
        this.haze = source.haze
        this.hazeColor.copy(source.hazeColor)
        this.intensity = source.intensity
        this.roughness = source.roughness
        this.specular = source.specular
        this.shadows = source.shadows
        this.ambientOcclusion = source.ambientOcclusion
        this.aoRadius = source.aoRadius
        this.lightingResolution = source.lightingResolution
        source.effectiveRange() // notices a range changed in place
        this._rangeSet = source._rangeSet
        this._autoRange = [source._autoRange[0], source._autoRange[1]]
        this.setDirty({change: 'copy'})
    }

    // endregion

    uiConfig: UiObjectConfig = {
        type: 'folder',
        label: 'Volume Material',
        uuid: 'VolMat_' + this.uuid,
        expanded: true,
        children: [
            ...generateUiConfig(this),
            {
                type: 'button',
                label: 'Fit range to data',
                value: () => this.resetRange(),
            },
            {
                type: 'button',
                label: 'Load label table',
                hidden: () => !this.labelField || typeof document === 'undefined',
                value: () => {
                    const input = document.createElement('input')
                    input.type = 'file'
                    input.accept = '.json,.txt,.ctbl,.lut'
                    input.addEventListener('change', async() => {
                        const file = input.files?.[0]
                        if (!file) return
                        try {
                            this.importLabelTable(await file.text(), file.name.replace(/\.[^.]+$/, ''))
                        } catch (err) {
                            console.error('VolumeMaterial: could not read the label table', file.name, err)
                        }
                    })
                    input.click()
                },
            },
            {
                // a DOM editor, shown by renderers that support domChildren (Tweakpane); made on first show
                type: 'folder',
                label: 'Transfer Function',
                expanded: true,
                hidden: () => typeof document === 'undefined',
                // its own editor: an element can be in one place only, and transferFunctionEditor may be shown elsewhere
                domChildren: () => {
                    if (typeof document === 'undefined') return []
                    if (!this._uiEditor) this._uiEditor = new TransferFunctionEditor(this)
                    return [this._uiEditor.element]
                },
                children: [],
            },
        ],
        onChange: () => this.setDirty({change: 'ui'}),
    }

    private _editor?: TransferFunctionEditor
    private _uiEditor?: TransferFunctionEditor

    /**
     * An editor for the transfer function and the range (DOM, made on first use): put its `element` in a page (one
     * place at a time). The "Transfer Function" folder of {@link uiConfig} (in Tweakpane) has an editor of its own.
     * Disposed with the material (its element is removed): get it again after.
     */
    get transferFunctionEditor(): TransferFunctionEditor {
        if (!this._editor) this._editor = new TransferFunctionEditor(this)
        return this._editor
    }

    /**
     * Where the transfer function editor records its undo steps (the `undoManager` of `UndoManagerPlugin`); set by
     * {@link VolumePlugin} for the volumes in its viewer.
     */
    undoManager?: TransferFunctionEditorUndo

    /**
     * The field this material drew last (a material shared by volumes draws the field of each in turn), else its own
     * {@link field}.
     */
    get lastField(): VolumeData | undefined {
        if (this._lastField ?? this._field) return this._lastField ?? this._field
        // not drawn yet: the field of the first volume that uses this material
        for (const o of this.appliedMeshes) {
            const f = this.resolveField(o)
            if (f) return f
        }
        return undefined
    }

}

