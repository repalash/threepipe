// noinspection ES6PreferShortImport
import {uiDropdown, uiFolderContainer, uiSlider, uiToggle} from 'uiconfig.js'
import {
    ACESFilmicToneMapping,
    AgXToneMapping,
    CineonToneMapping,
    CustomToneMapping,
    LinearToneMapping,
    Object3D,
    ReinhardToneMapping,
    ShaderChunk,
    ToneMapping,
    Vector4,
    WebGLRenderer,
} from 'three'
import {getOrCall, glsl, onChange, serialize} from 'ts-browser-helpers'
import {IMaterial} from '../../core'
import {updateBit} from '../../utils'
import {uniform} from '../../three'
import Uncharted2ToneMappingShader from './shaders/Uncharted2ToneMapping.glsl'
import TonemapShader from './shaders/TonemapPlugin.pars.glsl'
import TonemapShaderPatch from './shaders/TonemapPlugin.patch.glsl'
import {AScreenPassExtensionPlugin} from './AScreenPassExtensionPlugin'
import {GBufferUpdaterContext} from '../pipeline/GBufferMaterial'
import {registeredToneMappings, registerToneMapping, TonemapCurve} from './tonemapCurves'

// eslint-disable-next-line @typescript-eslint/naming-convention
export const Uncharted2Tonemapping: ToneMapping = CustomToneMapping

export type {TonemapCurve} from './tonemapCurves'

/**
 * Tonemap Plugin
 *
 * Adds an extension to {@link ScreenPass} material
 * for applying tonemapping on the final buffer before rendering to screen.
 *
 * Also adds support for Uncharted2 tone-mapping.
 * @category Plugins
 */
@uiFolderContainer('Tonemapping')
export class TonemapPlugin extends AScreenPassExtensionPlugin {
    static readonly PluginType = 'Tonemap'

    readonly extraUniforms = {
        toneMappingContrast: {value: 1},
        toneMappingSaturation: {value: 1},
    } as const

    readonly extraDefines = {
        ['TONEMAP_BACKGROUND']: ()=>this._tonemapBackgroundDefine(),
    } as const

    @serialize()
    @onChange(TonemapPlugin.prototype.setDirty)
    @uiToggle('Enabled')
        enabled = true

    /**
     * The tone curve: a three.js `ToneMapping`, {@link Uncharted2Tonemapping}, or the id of a curve added with
     * {@link TonemapPlugin.RegisterToneMapping} (typed as a `ToneMapping`: `1001 as number as ToneMapping`).
     */
    @uiDropdown('Mode', () => [...([
        ['Linear', LinearToneMapping],
        ['Reinhard', ReinhardToneMapping],
        ['Cineon', CineonToneMapping],
        ['ACESFilmic', ACESFilmicToneMapping],
        ['Uncharted2', Uncharted2Tonemapping],
        ['AgX', AgXToneMapping],
    ] as [string, number][]), ...[...registeredToneMappings].map(([id, c]) => [c.name, id] as [string, number])].map(value => ({
        label: value[0],
        value: value[1],
    })))
    @onChange(TonemapPlugin.prototype.setDirty)
    @serialize() toneMapping: ToneMapping = ACESFilmicToneMapping

    /**
     * Adds a tone curve, chosen by setting {@link toneMapping} to `id` (and serialized as it). Use an id of 1000 or
     * more, fixed for the curve (it is saved in scene files): three.js uses the small numbers. Register it before a file
     * that uses it is loaded; until then the screen pass draws it as Linear (with a warning). Material previews
     * ({@link materialPreviewOptionsFromViewer}) use it too.
     * @param id - The value of {@link toneMapping} for the curve.
     * @param curve - Its name and GLSL.
     */
    static RegisterToneMapping(id: number, curve: TonemapCurve) {
        registerToneMapping(id, curve)
    }

    /**
     * The tone curves added with {@link RegisterToneMapping}, by id.
     */
    static get RegisteredToneMappings(): ReadonlyMap<number, TonemapCurve> {
        return registeredToneMappings
    }

    private _unknownWarned = -1

    // the registered curve of toneMapping, if it is one
    private _curve(): TonemapCurve | undefined {
        if (this.toneMapping < 1000) return undefined
        const c = registeredToneMappings.get(this.toneMapping)
        if (!c && this._unknownWarned !== this.toneMapping) {
            this._unknownWarned = this.toneMapping
            console.warn('TonemapPlugin: tone mapping', this.toneMapping, 'is not registered (TonemapPlugin.RegisterToneMapping), drawn as Linear')
        }
        return c
    }

    /**
     * Global toggle to apply tonemapping on the background.
     * The tonemapping is not applied if either this or {@link RootScene.backgroundTonemap} is false.
     */
    @onChange(TonemapPlugin.prototype.setDirty)
    @serialize() tonemapBackground = true

    // todo handle legacy deserialize
    // moved to ScreenPass.clipBackground
    // @onChange(TonemapPlugin.prototype.setDirty)
    // @uiToggle('Clip Background')
    // @serialize() clipBackground = false

    @onChange(TonemapPlugin.prototype.setDirty)
    @uiSlider('Exposure', [0, 2 * Math.PI], 0.01)
    @serialize() exposure = 1

    @uiSlider('Saturation', [0, 2], 0.01)
    @uniform({propKey: 'toneMappingSaturation'})
    @serialize() saturation: number

    @uiSlider('Contrast', [0, 2], 0.01)
    @uniform({propKey: 'toneMappingContrast'})
    @serialize() contrast: number

    /**
     * The priority of the material extension when applied to the material in ScreenPass
     * set to very low priority, so applied at the end
     */
    priority = -100

    parsFragmentSnippet = () => {
        if (this.isDisabled()) return ''

        const curve = this._curve()
        return glsl`
            uniform float toneMappingContrast;
            uniform float toneMappingSaturation;
            ${curve ? curve.glsl + '\n#define TONEMAP_CURVE ' + curve.functionName : ''}
            ${TonemapShader}
        `
    }

    // a registered curve compiles its own program (three.js sees Linear for each)
    computeCacheKey = (_: IMaterial) => this.isDisabled() ? '0' : '1' + (this.toneMapping >= 1000 ? ':' + this.toneMapping + (this._curve() ? '' : '?') : '')

    protected _shaderPatch = TonemapShaderPatch

    private _rendererState: any = {}

    onObjectRender(_: Object3D, material: IMaterial, renderer: WebGLRenderer): void {
        if (this.isDisabled()) return
        const {toneMapping, toneMappingExposure} = renderer
        this._rendererState.toneMapping = toneMapping
        this._rendererState.toneMappingExposure = toneMappingExposure

        // a registered curve is called by the screen pass (TONEMAP_CURVE); three.js declares toneMappingExposure for Linear
        renderer.toneMapping = this.toneMapping >= 1000 ? LinearToneMapping : this.toneMapping
        renderer.toneMappingExposure = this.exposure
        material.toneMapped = true
        material.needsUpdate = true
    }

    onAfterRender(_: Object3D, _1: IMaterial, renderer: WebGLRenderer): void {
        renderer.toneMapping = this._rendererState.toneMapping
        renderer.toneMappingExposure = this._rendererState.toneMappingExposure
    }

    fromJSON(data: any, meta?: any): this|null|Promise<this|null> {
        // legacy
        if (data.extension) {
            if (data.clipBackground !== undefined) {
                if (this._viewer) this._viewer.renderManager.screenPass.clipBackground = data.clipBackground
                else console.warn('TonemapPlugin: no viewer attached, clipBackground ignored')
                delete data.clipBackground
            }
        }
        return super.fromJSON(data, meta)
    }

    /**
     * Whether the material asks for tone mapping: `false` when `userData.gBufferData.tonemapEnabled`
     * (or the legacy `userData.postTonemap`) is `false`, else when the material's own `toneMapped` is `false`.
     * This is the bit written to the GBuffer flags.
     * @param material
     */
    static MaterialTonemapEnabled(material: IMaterial): boolean {
        return (material?.userData.gBufferData?.tonemapEnabled ?? material?.userData.postTonemap ?? material?.toneMapped) !== false
    }

    /**
     * Whether the screen pass tone maps the pixels of the material, as `TonemapPlugin.patch.glsl` decides it:
     * `false` when the plugin is disabled, or when the material opts out ({@link MaterialTonemapEnabled})
     * and the screen pass reads the GBuffer flags (`HAS_GBUFFER` and `GBUFFER_HAS_FLAGS` of the primary GBuffer).
     * Without the GBuffer flags, every pixel is tone mapped.
     * Used by the material previews ({@link materialPreviewOptionsFromViewer}).
     * @param material
     */
    isMaterialTonemapped(material: IMaterial): boolean {
        if (this.isDisabled()) return false
        if (TonemapPlugin.MaterialTonemapEnabled(material)) return true
        const defines = this._viewer?.renderManager.gbufferUnpackExtension?.extraDefines
        return !(defines && getOrCall(defines.HAS_GBUFFER) && getOrCall(defines.GBUFFER_HAS_FLAGS))
    }

    // TODO: add gBufferData or just tonemapEnabled to the scene material UI with an extension like bloom
    /**
     * The tonemap bit of the GBuffer flags of a material: off when `userData.gBufferData.tonemapEnabled` (or the legacy
     * `userData.postTonemap`) is false, else when the material's own `toneMapped` is false, so the three.js flag works too.
     */
    updateGBufferFlags(data: Vector4, c: GBufferUpdaterContext): void {
        const x = TonemapPlugin.MaterialTonemapEnabled(c.material) ? 1 : 0
        data.w = updateBit(data.w, 1, x) // 2nd Bit
        super.updateGBufferFlags(data, c)
    }

    private _noGBufferWarned = false

    /**
     * `'0'` when the background is not tone mapped ({@link tonemapBackground} or `scene.backgroundTonemap` is false).
     * The screen pass finds the background pixels from the depth of the primary GBuffer, so without a GBufferPlugin or
     * DepthBufferPlugin the background stays tone mapped: warns once then.
     */
    private _tonemapBackgroundDefine() {
        const off = this.tonemapBackground === false || this._viewer?.scene.backgroundTonemap === false
        if (off && !this._noGBufferWarned && this._viewer && !getOrCall(this._viewer.renderManager.gbufferUnpackExtension?.extraDefines?.HAS_GBUFFER)) {
            this._noGBufferWarned = true
            console.warn('TonemapPlugin: the background is still tone mapped. Turning its tone mapping off (scene.backgroundTonemap or tonemapBackground) needs a GBufferPlugin or DepthBufferPlugin in the viewer, to find the background pixels.')
        }
        return off ? '0' : '1'
    }

    static {
        // Add support for Uncharted2 tone mapping
        ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', Uncharted2ToneMappingShader)
    }

}
