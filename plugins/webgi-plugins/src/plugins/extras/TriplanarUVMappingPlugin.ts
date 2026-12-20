import {
    AViewerPluginSync,
    glsl,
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
import triplanarPars from './shaders/triplanarMapping.pars.glsl'
import triplanarVertex from './shaders/triplanarMapping.vert.glsl'
import triplanarNormal from './shaders/triplanarMapping.normal.glsl'

/**
 * Triplanar UV Mapping Plugin
 *
 * Adds a material extension to PhysicalMaterial to project its textures from the three axes, in the space of the world or
 * of the object, instead of with the UVs of the mesh. For models without UVs, or with stretched ones.
 *
 * Used for the base colour, roughness, metalness, normal and bump maps. Other maps keep their UVs, and the texture
 * transform (repeat, offset, rotation) of the projected ones is not used: see the scale in the settings.
 *
 * Saved in glTF files with the WEBGI_materials_triplanar extension.
 * @category Plugins
 */
@uiFolderContainer('Triplanar Mapping (MatExt)')
export class TriplanarUVMappingPlugin extends AViewerPluginSync {
    static readonly PluginType = 'TriplanarUVMappingPlugin'

    @uiToggle('Enabled', (that: TriplanarUVMappingPlugin)=>({onChange: that.setDirty}))
    @serialize() enabled = true

    private _uniforms = {
        triplanarScale: {value: 1},
        triplanarBlend: {value: 1},
        triplanarOffset: {value: 0},
        triplanarFixToObject: {value: false},
    }

    /**
     * Adds triplanar mapping to a material, or enables the one it has.
     * @param material
     * @param params - settings to change. The others keep their value, or get the default one.
     */
    static AddTriplanarMapping(material: Pick<IMaterial, 'userData'> & Partial<Pick<IMaterial, 'setDirty'>>, params?: IMaterialUserData['_triplanarMapping']): boolean {
        const ud = material?.userData
        if (!ud) return false
        ud._triplanarMapping = {
            scaleFactor: 1,
            blendFactor: 1,
            offsetFactor: 0,
            fixToObject: false,
            ...ud._triplanarMapping,
            enable: true,
            ...params,
        }
        material.setDirty?.()
        return true
    }

    /**
     * The settings of a material, or undefined when it is off. In the G-buffer pass they are those of the material of the
     * object (`sourceMaterial`), so SSAO, SSR and others get the same normals as the render.
     */
    private _settings(material?: IMaterial) {
        const data = (material?.sourceMaterial ?? material)?.userData._triplanarMapping
        return !this.isDisabled() && data?.enable ? data : undefined
    }

    readonly materialExtension: MaterialExtension = {
        parsVertexSnippet: (_, material)=> !this._settings(material) ? '' : glsl`
            uniform bool triplanarFixToObject;
            varying vec3 vTriplanarPosition;
            varying vec3 vTriplanarNormal;
            #ifdef USE_NORMALMAP_TANGENTSPACE
            flat varying mat3 vTriplanarToView;
            #endif
        `,
        shaderExtender: (shader, material) => {
            if (!this._settings(material)) return
            shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>', '\n' + triplanarVertex, {append: true})

            const chunks = RenderManager.ShaderChunk
            const patch = (chunk: 'map_fragment' | 'roughnessmap_fragment' | 'metalnessmap_fragment' | 'normal_fragment_maps' | 'bumpmap_pars_fragment', replace: (s: string) => string) => {
                shader.fragmentShader = shaderReplaceString(shader.fragmentShader, `#include <${chunk}>`, replace(chunks[chunk]))
            }
            patch('map_fragment', s => shaderReplaceString(s, 'texture2D( map, vMapUv )', 'textureTriplanar( map, vTriplanarPosition )'))
            if ((material as PhysicalMaterial).isPhysicalMaterial) { // not in the G-buffer
                patch('roughnessmap_fragment', s => shaderReplaceString(s, 'texture2D( roughnessMap, vRoughnessMapUv )', 'textureTriplanar( roughnessMap, vTriplanarPosition )'))
                patch('metalnessmap_fragment', s => shaderReplaceString(s, 'texture2D( metalnessMap, vMetalnessMapUv )', 'textureTriplanar( metalnessMap, vTriplanarPosition )'))
            }
            // with the functions, not in a parsFragmentSnippet: this chunk uses them and comes before that
            patch('bumpmap_pars_fragment', s => triplanarPars + '\n' + ([
                ['vBumpMapUv', 'vTriplanarPosition'],
                ['vec2 dST', 'vec3 dST'],
                ['texture2D( bumpMap', 'textureTriplanar( bumpMap'],
            ] as const).reduce((r, [a, b]) => shaderReplaceString(r, a, b, {replaceAll: true}), s))
            patch('normal_fragment_maps', s => {
                s = shaderReplaceString(s, 'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', '')
                s = shaderReplaceString(s, 'mapN.xy *= normalScale;', '')
                return shaderReplaceString(s, 'normal = normalize( tbn * mapN );', triplanarNormal)
            })
        },
        onObjectRender: (_, material) => {
            const data = this._settings(material)
            if (!data) return
            this._uniforms.triplanarScale.value = data.scaleFactor ?? 1
            this._uniforms.triplanarBlend.value = data.blendFactor ?? 1
            this._uniforms.triplanarOffset.value = data.offsetFactor ?? 0
            this._uniforms.triplanarFixToObject.value = data.fixToObject ?? false
        },
        extraUniforms: {
            ...this._uniforms,
        },
        computeCacheKey: material => this._settings(material) ? '1' : '0',
        isCompatible: material => (material as PhysicalMaterial).isPhysicalMaterial || material.userData.isGBufferMaterial,
        getUiConfig: material => {
            const viewer = this._viewer!
            const state = () => material.userData._triplanarMapping
            const hidden = () => !state()?.enable
            const config: UiObjectConfig = {
                type: 'folder',
                label: 'Triplanar Mapping',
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
                                if (!TriplanarUVMappingPlugin.AddTriplanarMapping(material))
                                    viewer.dialog.alert('TriplanarUVMappingPlugin - Cannot add triplanar mapping to this material.')
                            } else {
                                state()!.enable = false
                                material.setDirty?.()
                            }
                            config.uiRefresh?.(true, 'postFrame')
                        },
                    },
                    {type: 'checkbox', label: 'Fix to Object', hidden, property: () => [state(), 'fixToObject']},
                    {type: 'slider', label: 'Scale', bounds: [0.1, 10], hidden, property: () => [state(), 'scaleFactor']},
                    {type: 'slider', label: 'Blend', bounds: [1, 10], hidden, property: () => [state(), 'blendFactor']},
                    {type: 'slider', label: 'Offset', bounds: [0, 0.5], stepSize: 0.01, hidden, property: () => [state(), 'offsetFactor']},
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
        v.assetManager.registerGltfExtension(triplanarMappingGLTFExtension)
    }

    onRemove(v: ThreeViewer) {
        v.assetManager.materials?.unregisterMaterialExtension(this.materialExtension)
        v.assetManager.unregisterGltfExtension(triplanarMappingGLTFExtension.name)
        return super.onRemove(v)
    }
}

declare module 'threepipe' {
    interface IMaterialUserData {
        /**
         * Settings of TriplanarUVMappingPlugin
         */
        _triplanarMapping?: {
            enable?: boolean
            /**
             * Scale of the texture coordinates: higher is a smaller pattern
             */
            scaleFactor?: number
            /**
             * Sharpness of the blend between the three projections, 1 and up
             */
            blendFactor?: number
            /**
             * Part of the blend that is cut off, 0 to 0.5
             */
            offsetFactor?: number
            /**
             * Project in the space of the object, so the textures move with it, instead of the world
             */
            fixToObject?: boolean
        }
    }
}

export const triplanarMappingGLTFExtension = createUserDataGLTFExtension('WEBGI_materials_triplanar', '_triplanarMapping', 'enable', (m) => TriplanarUVMappingPlugin.AddTriplanarMapping(m))
