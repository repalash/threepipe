import {
    AViewerPluginSync,
    Color,
    type ColorRepresentation,
    type IMaterial,
    type IMaterialUserData,
    type MaterialExtension,
    type PhysicalMaterial,
    RenderManager,
    serialize,
    shaderReplaceString,
    ThreeViewer,
    uiFolderContainer,
    type UiObjectConfig,
    uiToggle,
} from 'threepipe'
import {createUserDataGLTFExtension} from '../../utils/userDataGLTFExtension'
import layeredMaterialPars from './shaders/layeredMaterial.pars.glsl'

/**
 * Layered Material Plugin
 *
 * Adds a material extension to PhysicalMaterial for a second layer in the cavities of a surface, with its own colour,
 * roughness and metalness, like the dark patina in the recesses of engraved metal. The cavities are found from the
 * curvature in screen space, so no texture or UV is needed.
 *
 * Saved in glTF files with the WEBGI_materials_layered extension.
 * @category Plugins
 */
@uiFolderContainer('Layered Material (MatExt)')
export class LayeredMaterialPlugin extends AViewerPluginSync {
    static readonly PluginType = 'LayeredMaterialPlugin'

    @uiToggle('Enabled', (that: LayeredMaterialPlugin)=>({onChange: that.setDirty}))
    @serialize() enabled = true

    private _uniforms = {
        cavityCutoff: {value: 0},
        cavityColor: {value: new Color()},
        cavityRoughness: {value: 0},
        cavityMetalness: {value: 0},
        cavityScale: {value: 1},
        cavityStepSize: {value: 1},
    }

    /**
     * Adds the cavity layer to a material, or enables the one it has.
     * @param material
     * @param params - settings to change. The others keep their value, or get the default one.
     */
    static AddLayeredMaterial(material: Pick<IMaterial, 'userData'> & Partial<Pick<IMaterial, 'setDirty'>>, params?: IMaterialUserData['_layeredMaterial']): boolean {
        const ud = material?.userData
        if (!ud) return false
        ud._layeredMaterial = {
            cutoff: -0.65,
            cavityColor: new Color(0x585757),
            cavityRoughness: 0.5,
            cavityMetalness: 0.5,
            cavityScale: 1,
            stepSize: 5,
            ...ud._layeredMaterial,
            enable: true,
            ...params,
        }
        material.setDirty?.()
        return true
    }

    private _isActive(material?: IMaterial) {
        return !this.isDisabled() && !!material?.userData._layeredMaterial?.enable
    }

    readonly materialExtension: MaterialExtension = {
        parsFragmentSnippet: (_, material)=> this._isActive(material as PhysicalMaterial) ? layeredMaterialPars : '',
        shaderExtender: (shader, material) => {
            if (!this._isActive(material)) return
            // another extension can have put the chunk in place of the include already
            let frag = shader.fragmentShader.replace('#include <lights_physical_fragment>', RenderManager.ShaderChunk.lights_physical_fragment)
            frag = shaderReplaceString(frag, 'material.roughness = min( material.roughness, 1.0 );', `
                float layerCurvature = getScreenSpaceCurvature(vViewPosition, normal);
                // 0 in the cavities, 1 on the rest of the surface
                float layerSurface = min(smoothstep(0., 1., layerCurvature - cavityCutoff) * cavityScale, 1.);
                vec3 layerCavityColor = mix(cavityColor, cavityColor * 0.5, layerSurface);
                material.roughness = mix(cavityRoughness, material.roughness, layerSurface);
                material.diffuseContribution = mix(layerCavityColor, material.diffuseContribution, layerSurface);
            `, {append: true})
            frag = shaderReplaceString(frag, specularColorLine, frag.match(specularColorLine)?.[0] + `
                // the direct light reflects specularColorBlended, the environment specularColor and diffuseColor (the metal's) mixed by the metalness
                float layerCavitySpecular = (1. - layerSurface) * cavityMetalness;
                material.specularColor = mix(material.specularColor, layerCavityColor, layerCavitySpecular);
                material.diffuseColor = mix(material.diffuseColor, layerCavityColor, layerCavitySpecular);
                material.specularColorBlended = mix(material.specularColorBlended, layerCavityColor, layerCavitySpecular);
            `)
            shader.fragmentShader = frag
        },
        onObjectRender: (_, material) => {
            if (!this._isActive(material)) return
            const data = material.userData._layeredMaterial!
            this._uniforms.cavityCutoff.value = data.cutoff ?? -0.65
            setColor(this._uniforms.cavityColor.value, data.cavityColor)
            this._uniforms.cavityRoughness.value = data.cavityRoughness ?? 0.5
            this._uniforms.cavityMetalness.value = data.cavityMetalness ?? 0.5
            this._uniforms.cavityScale.value = data.cavityScale ?? 1
            this._uniforms.cavityStepSize.value = data.stepSize ?? 5
        },
        extraUniforms: {
            ...this._uniforms,
        },
        computeCacheKey: material => this._isActive(material) ? '1' : '0',
        isCompatible: material => (material as PhysicalMaterial).isPhysicalMaterial,
        getUiConfig: material => {
            const viewer = this._viewer!
            const state = () => material.userData._layeredMaterial
            const hidden = () => !state()?.enable
            const config: UiObjectConfig = {
                type: 'folder',
                label: 'Layered Material',
                onChange: (ev) => {
                    if (ev.config) this.setDirty()
                },
                children: [
                    {
                        type: 'checkbox',
                        label: 'Enabled',
                        get value() {
                            return state()?.enable || false
                        },
                        set value(v) {
                            if (v === (state()?.enable || false)) return
                            if (v) {
                                if (!LayeredMaterialPlugin.AddLayeredMaterial(material))
                                    viewer.dialog.alert('LayeredMaterialPlugin - Cannot add a layer to this material.')
                            } else {
                                state()!.enable = false
                                material.setDirty?.()
                            }
                            config.uiRefresh?.(true, 'postFrame')
                        },
                    },
                    {type: 'slider', label: 'Cutoff', bounds: [-1, 1], stepSize: 0.001, hidden, property: () => [state(), 'cutoff']},
                    {type: 'color', label: 'Color', hidden, property: () => [state(), 'cavityColor']},
                    {type: 'slider', label: 'Roughness', bounds: [0, 1], stepSize: 0.01, hidden, property: () => [state(), 'cavityRoughness']},
                    {type: 'slider', label: 'Metalness', bounds: [0, 1], stepSize: 0.01, hidden, property: () => [state(), 'cavityMetalness']},
                    {type: 'slider', label: 'Scale', bounds: [0.1, 20], stepSize: 0.01, hidden, property: () => [state(), 'cavityScale']},
                    {type: 'slider', label: 'Step Size', bounds: [0.1, 100], stepSize: 0.01, hidden, property: () => [state(), 'stepSize']},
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
        v.assetManager.registerGltfExtension(layeredMaterialGLTFExtension)
    }

    onRemove(v: ThreeViewer) {
        v.assetManager.materials?.unregisterMaterialExtension(this.materialExtension)
        v.assetManager.unregisterGltfExtension(layeredMaterialGLTFExtension.name)
        return super.onRemove(v)
    }
}

// the reflected colours for a material with IOR, in lights_physical_fragment
const specularColorLine = /material\.specularColor = min\([^;]*;\s*material\.specularColorBlended = [^;]*;/

function setColor(target: Color, value?: ColorRepresentation | {r: number, g: number, b: number}) {
    if (value === undefined) return
    if (typeof value === 'object') target.copy(value as Color) // a Color, or its values from JSON
    else target.set(value)
}

declare module 'threepipe' {
    interface IMaterialUserData {
        /**
         * Settings of LayeredMaterialPlugin
         */
        _layeredMaterial?: {
            enable?: boolean
            /**
             * Curvature below which the surface is a cavity, -1 to 1
             */
            cutoff?: number
            cavityColor?: Color | ColorRepresentation
            cavityRoughness?: number
            cavityMetalness?: number
            /**
             * Sharpness of the change from the cavity to the surface
             */
            cavityScale?: number
            /**
             * Strength of the curvature
             */
            stepSize?: number
        }
    }
}

export const layeredMaterialGLTFExtension = createUserDataGLTFExtension('WEBGI_materials_layered', '_layeredMaterial', 'enable', (m) => LayeredMaterialPlugin.AddLayeredMaterial(m))
