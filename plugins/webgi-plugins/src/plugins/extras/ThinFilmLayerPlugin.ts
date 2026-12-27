import {
    AViewerPluginSync,
    type IMaterial,
    type IMaterialUserData,
    type MaterialExtension,
    type PhysicalMaterial,
    serialize,
    shaderReplaceString,
    ThreeViewer,
    uiFolderContainer,
    type UiObjectConfig,
    uiToggle,
    Vector4,
    type Vector4Tuple,
} from 'threepipe'
import {createUserDataGLTFExtension} from '../../utils/userDataGLTFExtension'
import voronoise from './shaders/voronoise.glsl'
import thinFilmLayerPars from './shaders/thinFilmLayer.pars.glsl'
import thinFilmLayerPatch from './shaders/thinFilmLayer.patch.glsl'

/**
 * Thin Film Layer Plugin
 *
 * Adds a material extension to PhysicalMaterial for a film of changing colours over the base colour, like oil on water,
 * a soap bubble or heat-treated metal. The hue of the film follows the view angle, with a second layer driven by noise.
 * It is an artistic effect. For a physically based one see the iridescence of PhysicalMaterial.
 *
 * Saved in glTF files with the WEBGI_materials_thin_film_layer extension.
 * @category Plugins
 */
@uiFolderContainer('Thin Film Layer (MatExt)')
export class ThinFilmLayerPlugin extends AViewerPluginSync {
    static readonly PluginType = 'ThinFilmLayerPlugin'

    @uiToggle('Enabled', (that: ThinFilmLayerPlugin)=>({onChange: that.setDirty}))
    @serialize() enabled = true

    private _uniforms = {
        thinBaseLayerFactors: {value: new Vector4()},
        thinNoiseLayerFactors: {value: new Vector4()},
        thinColorNoiseParams: {value: new Vector4()},
        thinFilmFactor: {value: 0.3},
    }

    /**
     * Adds a thin film to a material, or enables the one it has.
     * @param material
     * @param params - settings to change. The others keep their value, or get the default one.
     */
    static AddThinFilmLayer(material: Pick<IMaterial, 'userData'> & Partial<Pick<IMaterial, 'setDirty'>>, params?: IMaterialUserData['_thinFilmLayer']): boolean {
        const ud = material?.userData
        if (!ud) return false
        ud._thinFilmLayer = {
            baseLayerFactors: [0.3, 0.6, 1, 0.9],
            noiseLayerFactors: [0.7, 0.5, 0.9, 0.7],
            colorNoiseParams: [0.5, 0.5, 0.5, 0.7],
            filmFactor: 0.3,
            ...ud._thinFilmLayer,
            hasThinFilm: true,
            ...params,
        }
        material.setDirty?.()
        return true
    }

    private _isActive(material?: IMaterial) {
        return !this.isDisabled() && !!material?.userData._thinFilmLayer?.hasThinFilm
    }

    readonly materialExtension: MaterialExtension = {
        parsFragmentSnippet: (_, material)=> !this._isActive(material as PhysicalMaterial) ? '' :
            '#include <randomHelpers>\n' + voronoise + '\n' + thinFilmLayerPars,
        shaderExtender: (shader, material) => {
            if (!this._isActive(material)) return
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker beforeAccumulation', thinFilmLayerPatch + '\n', {prepend: true})
            shader.defines && (shader.defines.USE_UV = '')
        },
        onObjectRender: (_, material) => {
            if (!this._isActive(material)) return
            const data = material.userData._thinFilmLayer!
            setVector4(this._uniforms.thinBaseLayerFactors.value, data.baseLayerFactors)
            setVector4(this._uniforms.thinNoiseLayerFactors.value, data.noiseLayerFactors)
            setVector4(this._uniforms.thinColorNoiseParams.value, data.colorNoiseParams)
            this._uniforms.thinFilmFactor.value = data.filmFactor ?? 0.3
        },
        extraUniforms: {
            ...this._uniforms,
        },
        computeCacheKey: material => this._isActive(material) ? '1' : '0',
        ownedDefines: ['USE_UV'], // set in shaderExtender
        isCompatible: material => (material as PhysicalMaterial).isPhysicalMaterial,
        getUiConfig: material => {
            const viewer = this._viewer!
            const state = () => material.userData._thinFilmLayer
            const hidden = () => !state()?.hasThinFilm
            const config: UiObjectConfig = {
                type: 'folder',
                label: 'Thin Film Layer',
                onChange: (ev) => {
                    if (ev.config) this.setDirty()
                },
                children: [
                    {
                        type: 'checkbox',
                        label: 'Enabled',
                        get value() {
                            return state()?.hasThinFilm || false
                        },
                        set value(v) {
                            if (v === (state()?.hasThinFilm || false)) return
                            if (v) {
                                if (!ThinFilmLayerPlugin.AddThinFilmLayer(material))
                                    viewer.dialog.alert('ThinFilmLayerPlugin - Cannot add a thin film to this material.')
                            } else {
                                state()!.hasThinFilm = false
                                material.setDirty?.()
                            }
                            config.uiRefresh?.(true, 'postFrame')
                        },
                    },
                    {type: 'slider', label: 'Intensity', bounds: [0, 1], hidden, property: () => [state(), 'filmFactor']},
                    {type: 'vec4', label: 'Base Layer (HSV, weight)', bounds: [0, 1], hidden, property: () => [state(), 'baseLayerFactors']},
                    {type: 'vec4', label: 'Noise Layer (HSV, weight)', bounds: [0, 1], hidden, property: () => [state(), 'noiseLayerFactors']},
                    {type: 'vec4', label: 'Noise Params', bounds: [0, 1], hidden, property: () => [state(), 'colorNoiseParams']},
                ],
            }
            return config
        },
    }

    setDirty = (): void => {
        this.materialExtension.setDirty?.()
        this._viewer?.setDirty()
    }

    onAdded(v: ThreeViewer) {
        super.onAdded(v)
        v.assetManager.materials.registerMaterialExtension(this.materialExtension)
        v.assetManager.registerGltfExtension(thinFilmLayerGLTFExtension)
    }

    onRemove(v: ThreeViewer) {
        v.assetManager.materials?.unregisterMaterialExtension(this.materialExtension)
        v.assetManager.unregisterGltfExtension(thinFilmLayerGLTFExtension.name)
        return super.onRemove(v)
    }
}

function setVector4(target: Vector4, value?: Vector4Tuple | Vector4) {
    if (Array.isArray(value)) target.fromArray(value)
    else if (value) target.copy(value)
}

declare module 'threepipe' {
    interface IMaterialUserData {
        /**
         * Settings of ThinFilmLayerPlugin
         */
        _thinFilmLayer?: {
            hasThinFilm?: boolean
            /**
             * Hue, saturation and value of the film, and its weight
             */
            baseLayerFactors?: Vector4Tuple | Vector4
            /**
             * Hue, saturation and value of the layer driven by noise, and its weight
             */
            noiseLayerFactors?: Vector4Tuple | Vector4
            /**
             * Scale of the noise in u and v, then its randomness and smoothness
             */
            colorNoiseParams?: Vector4Tuple | Vector4
            /**
             * How much of the film is mixed into the base colour, 0 to 1
             */
            filmFactor?: number
        }
    }
}

export const thinFilmLayerGLTFExtension = createUserDataGLTFExtension('WEBGI_materials_thin_film_layer', '_thinFilmLayer', 'hasThinFilm', (m) => ThinFilmLayerPlugin.AddThinFilmLayer(m))
