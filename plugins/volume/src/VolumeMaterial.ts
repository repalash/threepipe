import {TransferFunctionEditor, TransferFunctionEditorUndo} from './ui/TransferFunctionEditor'
import {parseClut, parseNiiVueColormap, ParsedTransferFunction} from './library/transferFormats'
import {
    BackSide,
    BufferGeometry,
    Camera,
    generateUiConfig,
    Group,
    ICamera,
    IMaterialEventMap,
    IObject3D,
    getOrCall,
    IUniform,
    Material,
    Matrix4,
    Matrix3,
    NormalBlending,
    Object3D,
    Plane,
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
    uiDropdown,
    uiInput,
    uiNumber,
    uiSlider,
    uiToggle,
    UiObjectConfig,
    uiVector,
    Vector2,
    Vector3,
    WebGLRenderer,
    UniformsLib,
    UniformsUtils,
} from 'threepipe'
import {TransferFunction} from './TransferFunction'
import {unitInMetres, VolumeData} from './VolumeData'
import {defaultVolumePresetName, volumePresets} from './library'
import {MinMaxBlocks} from './derived/MinMaxBlocks'
import {EmptySpaceMap} from './derived/EmptySpaceMap'
import {GradientField, gradientMaxLength} from './derived/GradientField'
import {LightVolume} from './derived/LightVolume'
import {AmbientOcclusionVolume} from './derived/AmbientOcclusionVolume'
import type {VolumeKernelHooks, VolumeOpacityParams} from './derived/opacityParams'
import {VolumeDepthMaterial} from './VolumeDepthMaterial'
import {VolumeGBufferMaterial} from './VolumeGBufferMaterial'
import {LabelTable} from './LabelTable'
import {LabelTableFormat, parseLabelTable} from './library/labelFormats'
import {LabelColorVolume} from './derived/LabelColorVolume'
import {findShadowLight, lightDirectionInTexture} from './lighting'
import vertexShader from './shaders/volume.vert.glsl'
import fragmentShader from './shaders/volume.frag.glsl'
import {scaleValue, valueScaleGLSL, valueScales, VolumeValueScale} from './scaling'
import samplingGLSL from './shaders/sampling.glsl'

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
 * `VOL_CUSTOM_SAMPLE` or `VOL_CUSTOM_CLASSIFY` and the function in its `parsFragmentSnippet`) gives the same functions
 * in `volumeKernelSnippet`, so the shadow and ambient occlusion volumes see the opacity the march draws: the code is
 * the same (`volumeMap` and `transferMap` are the field and the transfer function there too), and it reads the
 * extension's `extraUniforms`, which the kernels share. Without it, shadows and ambient occlusion are not drawn for the
 * material. The volumes are built again when the snippet or a uniform value changes.
 */
export interface VolumeMaterialExtension extends MaterialExtension {
    volumeKernelSnippet?: string | (() => string)
}

// a key of uniform values, for the cache of the lighting fields
function uniformsKey(uniforms: Record<string, IUniform>) {
    const v = (x: any): string => x === null || x === undefined ? '' :
        typeof x === 'number' || typeof x === 'boolean' || typeof x === 'string' ? String(x) :
            x.isTexture ? x.uuid + '@' + x.version :
                typeof x.toArray === 'function' ? x.toArray().join(' ') :
                    Array.isArray(x) ? x.map(v).join(' ') : JSON.stringify(x)
    return Object.keys(uniforms).sort().map(k => k + '=' + v(uniforms[k]?.value)).join(';')
}

function hashCode(s: string) {
    let h = 0
    for (let i = 0; i < s.length; i++) h = Math.imul(31, h) + s.charCodeAt(i) | 0
    return h
}

const modeDefine: Record<VolumeRenderMode, number> = {composite: 0, mip: 1, minip: 2, average: 3, iso: 4, xray: 5}

const _noShear = new Matrix3()

// the shear of the opacity params: undefined for a square box (most volumes), so their key is unchanged
function shearParam(m: Matrix3): number[] | undefined {
    return m.equals(_noShear) ? undefined : m.toArray()
}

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
        // the maps are made again when drawn. (the @onChange callbacks also run while the fields are initialized)
        if (this._emptySpace) {
            for (const m of this._emptySpace.values()) m.dispose()
            this._emptySpace.clear()
        }
        for (const v of this._lightVolumes.values()) v.dispose()
        for (const v of this._aoVolumes.values()) v.dispose()
        this._lightVolumes.clear()
        this._aoVolumes.clear()
        if (this._labelVolumes) {
            for (const v of this._labelVolumes.values()) v.dispose()
            this._labelVolumes.clear()
        }
        this.labels.dispose()
        this._gbufferMaterial?.dispose()
        this._gbufferMaterial = undefined
        this._depthMaterial?.dispose()
        this._depthMaterial = undefined
        if (this._fieldDisposeListeners) {
            for (const [field, listener] of this._fieldDisposeListeners) field.events.removeEventListener('dispose', listener)
            this._fieldDisposeListeners.clear()
        }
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

    // one map per field (a shared material can draw several)
    private _emptySpace = new Map<VolumeData, EmptySpaceMap>()
    // the shadow volume of each volume object (it depends on the object's transform), the occlusion volume of each field
    private _lightVolumes = new Map<IObject3D, LightVolume>()
    private _aoVolumes = new Map<VolumeData | IObject3D, AmbientOcclusionVolume>()
    // the shadow light of each volume object (none: no shadow, as for a light at its centre); set by updateDerived
    private _shadowLights = new Map<IObject3D, {type: number, index: number} | null>()
    // the colour volume of each label map, from this material's label table
    private _labelVolumes = new Map<VolumeData, LabelColorVolume>()
    // the occlusion entry each object was last built with (_aoKey)
    private _aoActiveKeys = new WeakMap<IObject3D, VolumeData | IObject3D>()
    // the per-field caches are freed when their field is disposed (a field replaced on an object, a new generated volume)
    private _fieldDisposeListeners = new Map<VolumeData, () => void>()

    private _watchField(field: VolumeData) {
        if (this._fieldDisposeListeners.has(field)) return
        const listener = () => {
            field.events.removeEventListener('dispose', listener)
            this._fieldDisposeListeners.delete(field)
            this._emptySpace.get(field)?.dispose()
            this._emptySpace.delete(field)
            this._aoVolumes.get(field)?.dispose()
            this._aoVolumes.delete(field)
            this._labelVolumes.get(field)?.dispose()
            this._labelVolumes.delete(field)
            if (this._lastField === field) {
                field.events.removeEventListener('update', this._lastFieldChanged)
                this._lastField = undefined
            }
        }
        field.events.addEventListener('dispose', listener)
        this._fieldDisposeListeners.set(field, listener)
    }
    private _lightingVersion = 0

    constructor(parameters?: {field?: VolumeData, mode?: VolumeRenderMode, preset?: string}) {
        super()
        iMaterialCommons.upgradeMaterial.call(this)
        super.setValues({
            vertexShader,
            fragmentShader: samplingGLSL + '\n' + fragmentShader.replace('#include <vol_value_scale>', valueScaleGLSL),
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
        set('VOL_SHADOWS', shading > 0 && this.shadows)
        // compiled in only when used: the octaves cost three more phase functions per light and sample
        set('VOL_MULTIPLE_SCATTERING', shading > 0 && this.multipleScattering > 0)
        set('VOL_AO', shading > 0 && this.ambientOcclusion)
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
        if (this._emptySpace) {
            for (const m of this._emptySpace.values()) m.dispose()
            this._emptySpace.clear()
        }
        this.setDirty({change: 'skipBlockSize'})
    }

    /**
     * Texture value to transfer function coordinate (`t * x + y`) for the field and {@link range}.
     */
    private _valueMap(field: VolumeData): [number, number] {
        const [t0, t1] = field.textureRange
        const [r0, r1] = this.effectiveRange(field)
        const span = r1 - r0 || 1
        return [(t1 - t0) / span, (t0 - r0) / span]
    }

    /**
     * {@link isoValue} on the transfer function coordinate.
     */
    // the iso value on the transfer function coordinate before the value scale, not clamped (the crossing)
    private _isoRaw(field: VolumeData) {
        const [r0, r1] = this.effectiveRange(field)
        return (this.isoValue - r0) / (r1 - r0 || 1)
    }

    private _isoCoordinate(field: VolumeData) {
        const [r0, r1] = this.effectiveRange(field)
        return scaleValue((this.isoValue - r0) / (r1 - r0 || 1), this.valueScale, this.logExponent)
    }

    private _usesEmptySpaceMap() {
        return this.mode === 'composite' || this.mode === 'xray' || this.mode === 'iso'
    }

    private _usesMinMax() {
        // the maps know the transfer function, not the labels: with labels every sample is read (to do)
        return this.emptySpaceSkipping && this.mode !== 'average' && !(this.labelField && this.mode === 'composite')
    }

    private _blocks(field: VolumeData) {
        const minMax = MinMaxBlocks.of(field, this.skipBlockSize, this._cubic() ? 2 : 1)
        let emptySpace = this._emptySpace.get(field)
        if (emptySpace && emptySpace.minMax !== minMax) {
            emptySpace.dispose()
            emptySpace = undefined
        }
        if (!emptySpace) {
            emptySpace = new EmptySpaceMap(minMax)
            this._emptySpace.set(field, emptySpace)
            this._watchField(field)
        }
        return {minMax, emptySpace}
    }

    // what counts as empty for the current settings; the map is invalidated when it changes
    private _setEmptySpaceParams(field: VolumeData, emptySpace: EmptySpaceMap) {
        emptySpace.setParams({
            mode: this.mode === 'iso' ? 'iso' : 'transfer',
            valueMap: this._valueMap(field),
            iso: this._isoRaw(field),
            transferTexture: this.transferFunction.texture,
            valueScale: this.valueScale,
            logExponent: this.logExponent,
        })
    }

    /**
     * Builds the GPU maps the march uses ({@link emptySpaceSkipping}, {@link gradientTexture}), spending at most
     * `budget` texture reads; called by {@link VolumePlugin} before each frame. Returns the reads spent.
     */
    updateDerived(renderer: WebGLRenderer, budget = Infinity, context: VolumeDerivedContext = {}): number {
        const field = this.resolveField(context.object) ?? this._lastField
        if (!field) return 0
        if (field !== this._lastField) this._recordField(field)
        // the kernels below read the texture as the march does (_samplingDefines): with this material's filter, set here
        // as the march sets it before drawing (another material sharing the field may draw it with another filter)
        detectFloatFiltering(renderer)
        field.interpolate = this.interpolate
        let spent = 0
        this._labelsPending = false
        const labels = this.resolveLabelField(context.object)
        if (labels) {
            const lcv = this._labelVolume(labels)
            const v = lcv.version
            if (budget - spent > 0) spent += lcv.update(renderer, budget - spent)
            // the lighting fields read the label opacity: build them again with the new colour volume
            if (lcv.version !== v) this._lightingVersion++
            if (!lcv.ready) this._labelsPending = true
        }
        spent += this._updateLighting(renderer, budget, field, context)
        if (this._usesMinMax()) {
            const {minMax, emptySpace} = this._blocks(field)
            spent += minMax.update(renderer, budget - spent)
            if (this._usesEmptySpaceMap() && minMax.ready) {
                this._setEmptySpaceParams(field, emptySpace)
                if (budget - spent > 0) spent += emptySpace.update(renderer, budget - spent)
            }
        }
        if (this.gradientTexture && budget - spent > 0) spent += GradientField.of(field).update(renderer, budget - spent)
        return spent
    }

    /**
     * Rebuild the maps of {@link updateDerived}, including those cached on the field.
     */
    invalidateDerived() {
        for (const [field, map] of this._emptySpace) {
            map.invalidate()
            field.invalidateDerived()
        }
        for (const v of this._lightVolumes.values()) v.invalidate()
        for (const v of this._aoVolumes.values()) v.invalidate()
        for (const v of this._labelVolumes.values()) v.invalidate()
        this._field?.invalidateDerived()
    }

    /**
     * The `volSample` and `volClassify` hooks of the material's extensions for the lighting kernels: undefined when no
     * extension replaces them, null when one does without a {@link VolumeMaterialExtension.volumeKernelSnippet} (the
     * shadow and occlusion volumes are then not built: they would not match what is drawn).
     */
    private _kernelHooks(): VolumeKernelHooks | null | undefined {
        const hookNames = ['VOL_CUSTOM_SAMPLE', 'VOL_CUSTOM_CLASSIFY'] as const
        const defines: Record<string, number> = {}
        const exts = (this.materialExtensions ?? []).filter(e => {
            let any = false
            for (const k of hookNames) if (getOrCall(e.extraDefines?.[k])) {
                defines[k] = 1
                any = true
            }
            return any
        }) as VolumeMaterialExtension[]
        if (!exts.length) return undefined
        if (exts.some(e => !getOrCall(e.volumeKernelSnippet))) {
            if (!this._hooksWarned) console.warn('VolumeMaterial: an extension replaces volSample or volClassify without a volumeKernelSnippet: shadows and ambient occlusion are not drawn', this.name)
            this._hooksWarned = true
            return null
        }
        const uniforms: Record<string, IUniform> = {}
        for (const e of exts) for (const [name, u] of Object.entries(e.extraUniforms ?? {})) uniforms[name] = getOrCall(u) as IUniform
        const snippet = exts.map(e => getOrCall(e.volumeKernelSnippet)!).join('\n')
        return {snippet, uniforms, defines, key: snippet.length + ':' + hashCode(snippet) + ':' + uniformsKey(uniforms)}
    }
    private _hooksWarned = false

    private _opacityParams(field: VolumeData, object?: IObject3D, renderer?: WebGLRenderer): VolumeOpacityParams {
        // the labels add their opacity (composite only, as in the march)
        const labels = this.mode === 'composite' ? this.resolveLabelField(object) : undefined
        const lcv = labels ? this._labelVolumes.get(labels) : undefined
        return {
            clip: object && renderer ? this._textureClipPlanes(object, renderer) : undefined,
            source: field.texture,
            transferTexture: this.transferFunction.texture,
            valueMap: this._valueMap(field),
            mode: this.mode === 'iso' ? 'iso' : 'transfer',
            iso: this._isoRaw(field),
            density: this.density,
            unitScale: this._unitScale(field),
            shear: object ? shearParam(this._boxShear(object)) : undefined,
            samplingDefines: this._samplingDefines(field),
            filter: field.linearFor(this.interpolate) ? 'linear' : 'nearest',
            cropMin: [this.cropMin.x, this.cropMin.y, this.cropMin.z],
            cropMax: [this.cropMax.x, this.cropMax.y, this.cropMax.z],
            valueScale: this.valueScale,
            logExponent: this.logExponent,
            labelMode: lcv?.texture ? labels === field ? 'only' : 'overlay' : 'none',
            labelTexture: lcv?.texture,
            labelVersion: lcv?.version,
            labelOpacity: this.labelOpacity,
            labelTransform: labels && lcv?.texture ? this.labelTransform(field, labels) : undefined,
            hooks: this._kernelHooks() ?? undefined,
        }
    }

    /**
     * The distance over which the transfer function opacity applies, in field units ({@link opacityUnitDistance}).
     */
    private _opacityUnit(field: VolumeData) {
        return this.opacityUnitDistance > 0 ? this.opacityUnitDistance : Math.min(...field.spacing)
    }

    /**
     * Length of one texel of the field's texture along each axis, in opacity unit distances.
     */
    private _unitScale(field: VolumeData): [number, number, number] {
        const unit = this._opacityUnit(field)
        const p = field.physicalSize
        const t = field.textureSize
        return [p[0] / t[0] / unit, p[1] / t[1] / unit, p[2] / t[2] / unit]
    }

    private _usesShadows() {
        return this.shading !== 'none' && this.shadows
    }

    private _usesAO() {
        return this.shading !== 'none' && this.ambientOcclusion
    }

    /**
     * Picks the shadow light and builds the light and ambient occlusion volumes.
     */
    private _updateLighting(renderer: WebGLRenderer, budget: number, field: VolumeData, context: VolumeDerivedContext): number {
        let spent = 0
        this._lightingPending = false
        const object = context.object
        if (object) this._shadowLights.set(object, null)
        // hooks the kernels cannot follow: no shadow or occlusion volume (drawn without them)
        if (this._kernelHooks() === null) return spent
        if (this._usesShadows() && context.scene && object) {
            const found = findShadowLight(context.scene, context.camera)
            const dir = found && lightDirectionInTexture(found.light, object, this._boxSize(object), this._boxShear(object))
            // a light at the centre of the volume has no direction to sweep along: it is drawn without shadows
            if (found && dir && dir.lengthSq() > 1e-12) {
                this._shadowLights.set(object, {type: found.type, index: found.index})
                let lv = this._lightVolumes.get(object)
                if (!lv) this._lightVolumes.set(object, lv = new LightVolume())
                lv.setParams({
                    ...this._opacityParams(field, object, renderer),
                    lightDirection: dir,
                    sourceSize: field.textureSize,
                    scale: this.lightingResolution,
                })
                const v = lv.version
                if (budget - spent > 0) spent += lv.update(renderer, budget - spent)
                if (lv.version !== v) this._lightingVersion++
                if (!lv.ready) this._lightingPending = true
            }
        }
        if (this._usesAO()) {
            const key = this._aoKey(object, field, renderer)
            // the entry built (and drawn) for the object now, for _lightingPendingFor (which has no renderer)
            if (object) this._aoActiveKeys.set(object, key)
            let ao = this._aoVolumes.get(key)
            if (!ao) {
                this._aoVolumes.set(key, ao = new AmbientOcclusionVolume())
                this._watchField(field)
            }
            ao.setParams({
                ...this._opacityParams(field, object, renderer),
                sourceSize: field.textureSize,
                dataSize: [field.xLength, field.yLength, field.zLength],
                scale: this.lightingResolution,
                radius: this.aoRadius,
            })
            const v = ao.version
            if (budget - spent > 0) spent += ao.update(renderer, budget - spent)
            if (ao.version !== v) this._lightingVersion++
            if (!ao.ready) this._lightingPending = true
        }
        return spent
    }

    private _lightingPending = false
    private _labelsPending = false

    private _labelVolume(labels: VolumeData) {
        let lcv = this._labelVolumes.get(labels)
        if (!lcv) {
            this._labelVolumes.set(labels, lcv = new LabelColorVolume())
            this._watchField(labels)
        }
        // the table covers the largest id in the data (valueRange can be set narrower)
        const ids = labels.labelIds
        const maxId = ids.length ? ids[ids.length - 1] : 0
        lcv.setParams({source: labels, table: this.labels.texture(maxId), tableVersion: this.labels.version, smooth: this.labelSmoothing})
        return lcv
    }

    // the lighting fields of one volume object are still being built (one not updated yet is too)
    private _lightingPendingFor(object: IObject3D, field: VolumeData) {
        if (this._kernelHooks() === null) return false // not built
        if (this._usesShadows()) {
            if (!this._shadowLights.has(object)) return true
            if (this._shadowLights.get(object) && !this._lightVolumes.get(object)?.ready) return true
        }
        if (this._usesAO()) {
            // the entry of the last build for the object: a per object entry left from clipping is not the one drawn
            const key = this._aoActiveKeys.get(object)
            const ao = this._aoVolumes.get(key === object || key === field ? key : field)
            if (!ao?.ready) return true
        }
        return false
    }

    // local clipping is on for this material: the clip planes cut the volume (three.js applies them per object)
    private _clipActive(renderer?: WebGLRenderer) {
        if (!renderer || !this.clipping) return false
        // the global planes of the renderer, and the planes of the material with local clipping
        return !!renderer.clippingPlanes?.length || renderer.localClippingEnabled && !!this.clippingPlanes?.length
    }

    /**
     * The clip planes of the material in the texture coordinates of the volume (0..1 over the box), so the lighting
     * fields leave out what the march leaves out. Undefined without local clipping.
     */
    private _textureClipPlanes(object: IObject3D, renderer: WebGLRenderer): VolumeOpacityParams['clip'] {
        if (!this._clipActive(renderer)) return undefined
        object.updateWorldMatrix(true, false)
        const size = this._boxSize(object)
        // texture coordinate -> world: the box is centred on the object, size `size`, slanted by its shear
        const toWorld = new Matrix4().copy(object.matrixWorld).multiply(new Matrix4().setFromMatrix3(this._boxShear(object)))
            .multiply(new Matrix4().makeScale(size.x, size.y, size.z))
            .multiply(new Matrix4().makeTranslation(-0.5, -0.5, -0.5))
        const toTexture = toWorld.clone().invert()
        const planes: number[] = []
        const add = (list: Plane[]) => {
            for (const p of list) {
                const q = p.clone().applyMatrix4(toTexture)
                planes.push(q.normal.x, q.normal.y, q.normal.z, q.constant)
            }
        }
        // as three.js: the global planes each cut on their own, then the material's, all of them with clipIntersection
        const global = renderer.clippingPlanes ?? []
        add(global)
        const local = renderer.localClippingEnabled ? this.clippingPlanes ?? [] : []
        add(local)
        return {planes, intersection: this.clipIntersection, unionCount: this.clipIntersection ? global.length : global.length + local.length}
    }

    // the occlusion volume is kept per field, or per object when clip planes cut it (they depend on its transform) or
    // its labels add to the opacity or its box is slanted (the shear depends on the object's fields)
    private _aoKey(object: IObject3D | undefined, field: VolumeData, renderer?: WebGLRenderer): VolumeData | IObject3D {
        // per object too when labels add their opacity (composite): volumes sharing the field can have other labels
        const labels = this.mode === 'composite' && !!object && !!this.resolveLabelField(object)
        return object && (this._clipActive(renderer) || labels || !this._boxShear(object).equals(_noShear)) ? object : field
    }

    // the shear of a volume object's box (VolumeObject.boxShear), else none
    private _boxShear(object?: Object3D | null): Matrix3 {
        const m = (object as any)?.boxShear
        return m?.isMatrix3 ? m : _noShear
    }

    private _boxSize(object: IObject3D): Vector3 {
        const p = (object as any).geometry?.parameters
        return p && p.width !== undefined ? new Vector3(p.width, p.height, p.depth) : new Vector3(1, 1, 1)
    }

    /**
     * Increments when a lighting field finished building and the image changes ({@link VolumePlugin} then starts
     * the progressive frames again).
     */
    get lightingVersion() {
        return this._lightingVersion
    }

    /**
     * The environment light as spherical harmonics (radiance, world space, 9 coefficients) and the rotation from world
     * to environment directions. Set by {@link VolumePlugin} from `scene.environment`.
     */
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
        if (!field) return false
        if (this._usesMinMax()) {
            const {minMax, emptySpace} = this._blocks(field)
            if (!minMax.ready) return true
            if (this._usesEmptySpaceMap()) {
                // the current settings first: a map built for others is not ready (the volume may have had no budget
                // this frame, so updateDerived did not set them)
                this._setEmptySpaceParams(field, emptySpace)
                if (!emptySpace.ready) return true
            }
        }
        if (object ? this._lightingPendingFor(object as IObject3D, field) : this._lightingPending) return true
        if (object) {
            // the colour volume of this object's label map
            const labels = this.resolveLabelField(object)
            if (labels && !this._labelVolumes.get(labels)?.ready) return true
        } else if (this._labelsPending) return true
        return this.gradientTexture && !GradientField.of(field).ready
    }

    /**
     * Bytes on the GPU of the maps of this material ({@link EmptySpaceMap}); the field and the maps cached on it
     * ({@link MinMaxBlocks}, {@link GradientField}) are counted by the field.
     */
    get derivedGpuBytes(): number {
        let b = 0
        for (const m of this._emptySpace.values()) b += m.gpuBytes
        for (const v of this._lightVolumes.values()) b += v.gpuBytes
        for (const v of this._aoVolumes.values()) b += v.gpuBytes
        return b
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
    private _cubic() {
        return this.sampling === 'cubic' && this.interpolate
    }

    /**
     * The reconstruction of the field the march and the lighting fields use, see shaders/sampling.glsl.
     */
    private _samplingDefines(field: VolumeData): Record<string, number> {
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
        u.uSkipReady.value = 0
        u.uMinMaxReady.value = 0
        u.uGradientReady.value = 0
        u.uLightReady.value = 0
        u.uAOReady.value = 0
        u.uGradientFactor.value = this.gradientFactor
        u.uAnisotropy.value = this.anisotropy
        u.uRoughness.value = this.roughness
        u.uMultipleScattering.value = this.multipleScattering
        u.uIntensity.value = this.intensity
        u.uSpecular.value = this.specular
        const lv = this._lightVolumes.get(object as IObject3D)
        const shadowLight = this._shadowLights.get(object as IObject3D)
        if (this._usesShadows() && shadowLight && lv?.texture) {
            u.uLightMap.value = lv.texture
            u.uLightPerm.value.copy(lv.texturePermutation)
            u.uLightOffset.value.copy(lv.textureOffset)
            u.uShadowLightType.value = shadowLight.type
            u.uShadowLightIndex.value = shadowLight.index
            u.uLightReady.value = 1
        }
        // (none built when the kernels cannot follow the material's hooks; an occlusion built before is not drawn)
        const ao = field && this._kernelHooks() !== null ? this._aoVolumes.get(this._aoKey(object as IObject3D, field, renderer)) : undefined
        if (this._usesAO() && ao?.texture) {
            u.uAOMap.value = ao.texture
            // about 1.5 voxels of the occlusion volume
            u.uAOBias.value = 1.5 / Math.max(0.05, this.lightingResolution)
            u.uAOReady.value = 1
        }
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
            const tex = field.texture
            u.volumeMap.value = tex
            const [sx, sy, sz] = field.textureSize
            u.uVolumeSize.value.set(sx, sy, sz)
            const [px, py, pz] = field.physicalSize
            u.uPhysicalSize.value.set(px, py, pz)
            u.uOpacityUnit.value = this._opacityUnit(field)
            // texture value t -> data value d -> transfer function coordinate
            const [vx, vy] = this._valueMap(field)
            u.uValueMap.value.set(vx, vy)
            u.uIsoValue.value = this._isoCoordinate(field)
            u.uIsoRaw.value = this._isoRaw(field)
            u.uLogExponent.value = this.logExponent
            if (this._usesMinMax()) {
                const {minMax, emptySpace} = this._blocks(field)
                const [gx, gy, gz] = minMax.size
                u.uBlockGrid.value.set(gx, gy, gz)
                u.uBlockSize.value = minMax.blockSize
                u.uOpenEnds.value = minMax.openEnds ? 1 : 0
                u.uOpenExtent.value.fromArray(field.textureExtent)
                if (minMax.ready) {
                    u.uMinMaxMap.value = minMax.texture
                    u.uMinMaxReady.value = 1
                }
                // the settings may have changed since the plugin last built the map (its budget may have run out
                // before this material): check them here, so a stale map is never used
                if (this._usesEmptySpaceMap()) this._setEmptySpaceParams(field, emptySpace)
                if (this._usesEmptySpaceMap() && emptySpace.ready) {
                    u.uSkipMap.value = emptySpace.texture
                    u.uSkipReady.value = 1
                }
            }
            if (this.gradientTexture) {
                const g = GradientField.of(field)
                if (g.ready) {
                    u.uGradientMap.value = g.texture
                    u.uGradientReady.value = 1
                }
            }
        }
        u.transferMap.value = this.transferFunction.texture
        u.uLabelReady.value = 0
        const labels = this.resolveLabelField(object)
        // per object (a shared material draws volumes with and without labels); a label map shown alone shows nothing
        // until its colours are built
        u.uLabelsOnly.value = labels && labels === field ? 1 : 0
        const lcv = labels ? this._labelVolumes.get(labels) : undefined
        if (labels && lcv?.texture) {
            u.uLabelMap.value = lcv.texture
            u.uLabelReady.value = 1
            u.uLabelOpacity.value = this.labelOpacity
            if (field) this.labelTransform(field, labels, u.uLabelTransform.value)
        }
        const box = (geometry as any)?.parameters
        if (box && box.width !== undefined) u.uBoxSize.value.set(box.width, box.height, box.depth)
        const shear = this._boxShear(object)
        u.uShear.value.copy(shear)
        u.uShearInv.value.copy(shear).invert()
        const rate = Math.max(0.01, this.interactive ? this.interactiveSamplingRate : this.samplingRate)
        u.uSamplingRate.value = rate
        u.uDensity.value = this.density
        u.uCropMin.value.copy(this.cropMin)
        u.uCropMax.value.copy(this.cropMax)
        u.uJitter.value = this.jitter ? 1 : 0
        u.uNormalMatrix.value.copy(object.normalMatrix)
        // the uniforms change per object (field, box, matrices): three.js uploads the uniforms of a material only when
        // the material changes between draws, unless asked
        this.uniformsNeedUpdate = true

        const target = renderer.getRenderTarget()
        if (target) u.uResolution.value.set(target.width, target.height)
        else renderer.getDrawingBufferSize(u.uResolution.value)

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

