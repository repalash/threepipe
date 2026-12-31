import {
    attributeState,
    Box3,
    type IMaterial,
    type IObject3D,
    type ITexture,
    type IScene,
    type IWebGLRenderer,
    type MaterialExtension,
    type Mesh,
    type Object3D,
    onChange,
    type PhysicalMaterial,
    PipelinePassPlugin,
    RenderManager,
    serialize,
    shaderReplaceString,
    ThreeViewer,
    uiDropdown,
    uiFolderContainer,
    type UiObjectConfig,
    uiToggle,
    Vector2,
    Vector3,
    Vector4,
} from 'threepipe'
import {createUserDataGLTFExtension} from '../utils/userDataGLTFExtension'
import {type DiffusionWeights, fitDiffusion, MEASURED_SKIN, scatterDistance} from './diffusion'
import {skinUvAttribute} from './SkinLightMaterial'
import {SkinLightPass, type SkinMapRequest} from './SkinLightPass'
import {analyzeUvs, type UvLayout} from './uvLayout'
import bounceMain from './shaders/skinBounce.main.glsl'
import bouncePars from './shaders/skinBounce.pars.glsl'
import diffusePars from './shaders/skinDiffuse.pars.glsl'
import diffusePatch from './shaders/skinDiffuse.patch.glsl'
import specularPars from './shaders/skinSpecular.pars.glsl'
import specularSetup from './shaders/skinSpecular.setup.glsl'
import rectSpecularPars from './shaders/skinRectSpecular.pars.glsl'

/** Settings of the skin of a material, in `material.userData._skin`. */
export interface SkinSettings {
    enable?: boolean
    /**
     * How far light spreads in the skin for red, green and blue: the scatter distance of Burley's diffusion profile, in
     * mm. The default is measured skin.
     */
    scatterDistance?: [number, number, number]
    /** Multiplies {@link scatterDistance}. 0: no scattering. */
    scatter?: number
    /**
     * Longest side of the mesh in real life, in mm: how far 1 mm is on this model. 0 takes the units of the scene as
     * metres when that gives between 10 cm and 3 m, and 300 mm (a head with its neck) for other sizes.
     */
    realSize?: number
    /** Roughness of the wide highlight lobe, added to the roughness of the material */
    wideRoughness?: number
    /** Share of the wide lobe in the highlight, 0 to 1 */
    wideShare?: number
    /** How much of the normal map the wide lobe does not see, 0 to 1. Pores break up the narrow lobe only. */
    wideSmooth?: number
    /**
     * How much steeper the normal map is for the narrow lobe. The small relief of skin is softened by the light in it, but
     * not in the highlight.
     */
    poreHighlight?: number
    /**
     * Light of rect area lights that shines through thin parts like ears. It needs how thick the skin is at each vertex,
     * in the unit of the geometry, in the attribute `skinThickness`.
     */
    through?: number
    /** Light that goes from skin to skin, like from the chin to the neck. 1: as much as there is, 0: none. It needs a light map ({@link scatter}) */
    bounce?: number
    /**
     * Linear texture with more about the surface: r: cavity (how open a pore or a crease is, for all the light), g: roughness
     * of the wide lobe, b: share of the wide lobe, a: strength of the highlight, 0.5 for the one of the material. It
     * replaces {@link wideRoughness} and {@link wideShare}.
     */
    detailMap?: ITexture | null
    /** The UV set of the mesh to map the light in, 0 to 3. The triangles must not overlap in it. */
    uvChannel?: number
}

export const SKIN_DEFAULTS: Required<Omit<SkinSettings, 'enable' | 'detailMap'>> = {
    scatterDistance: MEASURED_SKIN.meanFreePath.map((l, i) => Math.round(1000 * scatterDistance(l, MEASURED_SKIN.reflectance[i])) / 1000) as [number, number, number],
    scatter: 1,
    realSize: 0,
    wideRoughness: 0.2,
    wideShare: 0.5,
    wideSmooth: 0.7,
    poreHighlight: 1,
    through: 1,
    bounce: 1,
    uvChannel: 0,
}

const LOBE_PARS = `
uniform vec4 skinLobe; // roughness added to the wide lobe, its share, how much of the normal map it does not see, slope of the narrow one
vec3 skinNarrowNormal; // these are set before the lights
vec3 skinWideNormal;
float skinWideRoughness;
float skinWideShare;
float skinCavity;
`

/** Overlap of the UVs (share of the used area) above which a mesh gets no scattering */
const MAX_OVERLAP = 0.05

/**
 * Skin Plugin
 *
 * Adds a material extension to PhysicalMaterial for skin: light that enters the skin, spreads in it and leaves somewhere
 * else (subsurface scattering), and a highlight of two lobes.
 *
 * The diffuse light on the mesh is drawn into its UV space, blurred there by real distances on the surface for red, green
 * and blue, and read by the material. It works with the lights, shadows and environment of the scene, on any mesh with UVs
 * that don't overlap, also with morph targets and skinning.
 *
 * Saved in glTF files with the WEBGI_materials_skin extension.
 * @category Plugins
 */
@uiFolderContainer('Skin')
export class SkinPlugin extends PipelinePassPlugin<SkinLightPass, 'skinLight'> {
    static readonly PluginType = 'SkinPlugin'
    readonly passId = 'skinLight'

    /** Width of the light map of each skin mesh, in texels. */
    @uiDropdown('Light map size', [256, 512, 1024, 2048].map(value => ({label: value.toString(), value})))
    @onChange(SkinPlugin.prototype.setDirty)
    @serialize() mapSize = 1024

    /** Draw the light in every frame. Without it the light is drawn when the lights, the pose, the shadows or the material change. */
    @uiToggle('Always update')
    @onChange(SkinPlugin.prototype.setDirty)
    @serialize() alwaysUpdate = false

    private _uniforms = {
        skinBounce: {value: null as any},
        skinBounces: {value: 0},
        skinLightMap: {value: null as any},
        skinUvTransform: {value: new Vector4(1, 1, 0, 0)},
        skinWeights: {value: [new Vector3(1, 1, 1), new Vector3(), new Vector3(), new Vector3()]},
        skinActive: {value: 0},
        skinMapTexel: {value: new Vector2()},
        skinLobe: {value: new Vector4()},
        skinDetailMap: {value: null as any},
    }

    constructor(mapSize = 1024) {
        super()
        this.mapSize = mapSize
        this._collect = this._collect.bind(this)
    }

    /**
     * Makes a material skin, or changes the settings of one that is.
     * @param material
     * @param params - settings to change. The others keep their value, or get the default one.
     */
    static EnableSkin(material: Pick<IMaterial, 'userData'> & Partial<Pick<IMaterial, 'setDirty'>>, params?: SkinSettings): boolean {
        const ud = material?.userData
        if (!ud) return false
        const old = ud._skin
        ud._skin = {...SKIN_DEFAULTS, scatterDistance: [...SKIN_DEFAULTS.scatterDistance], ...old, enable: true, ...params}
        material.setDirty?.()
        return true
    }

    static DisableSkin(material: IMaterial) {
        if (!material.userData._skin?.enable) return
        material.userData._skin.enable = false
        material.setDirty?.()
    }

    protected _createPass() {
        return new SkinLightPass(this._viewer!.renderManager, this._collect)
    }

    protected _beforeRender(): boolean {
        if (!super._beforeRender()) return false
        this._pass!.always = this.alwaysUpdate
        return true
    }

    private _isActive(material?: IMaterial | null) {
        return !this.isDisabled() && !!material?.userData?._skin?.enable
    }

    // region maps

    private _layouts = new WeakMap<object, {key: unknown[], layout: UvLayout | null}>()
    private _warned = new WeakMap<object, string>()

    /** The skin meshes that are drawn in this frame */
    private _collect(scene: IScene): SkinMapRequest[] {
        const requests: SkinMapRequest[] = []
        scene.traverseVisible((o: any) => {
            const mesh = o as Mesh & IObject3D
            const material = mesh.isMesh && !Array.isArray(mesh.material) ? mesh.material as any as PhysicalMaterial : undefined
            if (!material?.isPhysicalMaterial || !this._isActive(material as any) || !material.visible) return
            const skin = material.userData._skin!
            if (!((skin.scatter ?? 1) > 0)) return
            if ((mesh as any).isInstancedMesh || (mesh as any).isBatchedMesh)
                return this._warn(mesh, 'instanced meshes get no scattering, each copy would need its own light map')
            const channel = skin.uvChannel ?? 0
            const uvName = channel ? 'uv' + channel : 'uv'
            const layout = this._layout(mesh, uvName)
            if (!layout) return this._warn(mesh, `no scattering without UVs (${uvName})`)
            if (layout.overlap > MAX_OVERLAP) {
                const other = [0, 1, 2, 3].find(c => c !== channel && (this._layout(mesh, c ? 'uv' + c : 'uv')?.overlap ?? 1) <= MAX_OVERLAP)
                return this._warn(mesh, `no scattering, ${Math.round(layout.overlap * 100)}% of its UVs (${uvName}) overlap` +
                    (other === undefined ? '. It needs a UV set where every triangle has its own place' : `. UV set ${other} does not: set uvChannel to ${other}`))
            }
            // AreaLightShadowPlugin collects its shadows in the same place
            mesh.userData.__areaShadowUv = {uv: uvName, size: this.mapSize, scale: layout.scale, offset: layout.offset}
            requests.push({mesh, material, layout, uvName, size: this.mapSize, mmPerUnit: this._mmPerUnit(mesh, skin.realSize ?? 0)})
        })
        return requests
    }

    private _layout(mesh: Mesh, name: string): UvLayout | null {
        const uv = mesh.geometry.attributes[name] as any
        if (!uv) return null
        const key = [uv, mesh.geometry.index].flatMap(attributeState), cached = this._layouts.get(uv)
        if (cached?.key.every((v, i) => v === key[i])) return cached.layout
        const layout = analyzeUvs(mesh.geometry, name)
        this._layouts.set(uv, {key, layout})
        return layout
    }

    private _mmPerUnit(mesh: Mesh, realSize: number) {
        const geometry = mesh.geometry
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        const size = (geometry.boundingBox ?? new Box3()).getSize(new Vector3())
        const longest = Math.max(size.x, size.y, size.z, 1e-9)
        return SkinPlugin.RealSize(longest * mesh.matrixWorld.getMaxScaleOnAxis(), realSize) / longest
    }

    /** The longest side of a mesh in mm, from its size in the scene and the setting ({@link SkinSettings.realSize}). */
    static RealSize(sceneSize: number, realSize = 0) {
        return realSize > 0 ? realSize : sceneSize >= 0.1 && sceneSize <= 3 ? sceneSize * 1000 : 300
    }

    private _warn(mesh: Mesh, message: string) {
        if (this._warned.get(mesh) === message) return
        this._warned.set(mesh, message)
        this._viewer?.console.warn(`SkinPlugin: ${mesh.name || mesh.uuid}: ${message}.`)
    }

    // endregion

    // region material extension

    private _weights = new Map<string, [DiffusionWeights, DiffusionWeights, DiffusionWeights]>()
    private _lastObject = new WeakMap<IMaterial, unknown>()

    private _getWeights(skin: SkinSettings) {
        const d = (skin.scatterDistance ?? SKIN_DEFAULTS.scatterDistance).map(v => Math.max(0, v * (skin.scatter ?? 1)))
        const key = d.join()
        let w = this._weights.get(key)
        if (!w) {
            if (this._weights.size > 64) this._weights.clear()
            this._weights.set(key, w = d.map(fitDiffusion) as [DiffusionWeights, DiffusionWeights, DiffusionWeights])
        }
        return w
    }

    readonly materialExtension: MaterialExtension = {
        uuid: SkinPlugin.PluginType,
        extraUniforms: {...this._uniforms},
        isCompatible: material => (material as PhysicalMaterial).isPhysicalMaterial,
        computeCacheKey: material => this._isActive(material) ? 'skin' + (material.userData._skin!.uvChannel ?? 0) + (material.userData._skin!.detailMap ? 'd' : '') : '0',
        parsVertexSnippet: (_, material) => !this._isActive(material) ? '' : skinUvAttribute(uvNameOf(material!)) + 'varying vec2 vSkinUv;\n',
        parsFragmentSnippet: (_, material) => !this._isActive(material) ? '' : diffusePars,
        ownedDefines: ['SKIN_DETAIL_MAP'],
        shaderExtender: (shader, material) => {
            if (!this._isActive(material)) return
            const chunk = RenderManager.ShaderChunk
            if (material.userData._skin!.detailMap) shader.defines = {...shader.defines, ['SKIN_DETAIL_MAP']: ''}
            shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <fog_vertex>', `\nvSkinUv = ${uvNameOf(material)};\n`, {append: true})

            // another extension can have put a chunk in place of its include already
            let f = shader.fragmentShader
            f = shaderReplaceString(f, 'void main()', bouncePars + '\n', {prepend: true})
            for (const name of ['lights_physical_pars_fragment', 'lights_fragment_begin', 'lights_fragment_maps'] as const) f = f.replace(`#include <${name}>`, chunk[name])

            // two lobes, for point lights, area lights and the environment
            f = shaderReplaceString(f, 'struct PhysicalMaterial {', LOBE_PARS, {prepend: true})
            f = shaderReplaceString(f, 'void RE_Direct_Physical(', specularPars + '\n', {prepend: true})
            f = shaderReplaceString(f, 'reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',
                'reflectedLight.directSpecular += directLight.color * skinSpecular( directLight.direction, geometryViewDir, geometryNormal, material );')
            f = shaderReplaceString(f, 'void RE_Direct_RectArea_Physical(', rectSpecularPars + '\n', {prepend: true})
            f = shaderReplaceString(f, 'reflectedLight.directSpecular += lightColor * fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords );',
                `reflectedLight.directSpecular += lightColor * mix( skinRectLobe( skinNarrowNormal, viewDir, position, roughness, material.specularColor, rectCoords ),
                    skinRectLobe( skinWideNormal, viewDir, position, skinWideRoughness, material.specularColor, rectCoords ), skinWideShare );`)
            f = shaderReplaceString(f, 'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
                `radiance += mix( getIBLRadiance( geometryViewDir, skinNarrowNormal, material.roughness ),
                    getIBLRadiance( geometryViewDir, skinWideNormal, skinWideRoughness ), skinWideShare );`)
            f = shaderReplaceString(f, 'IncidentLight directLight;', specularSetup + '\n', {prepend: true})

            // in front of what other extensions put at the marker, like the ambient occlusion
            shader.fragmentShader = shaderReplaceString(f, '#glMarker beforeModulation', bounceMain + diffusePatch + '\n', {prepend: true})
        },
        onObjectRender: (object, material, renderer) => {
            if (!this._isActive(material)) return
            const skin = material.userData._skin!, u = this._uniforms
            const map = this._pass?.maps.get(object as any)
            // a map that is not asked for now is of another layout, or of a mesh that is left out
            const active = !!map?.ready && !map.unseen && (skin.scatter ?? 1) > 0
            u.skinActive.value = active ? 1 : 0
            u.skinLightMap.value = active ? map.blurred.texture : null
            u.skinBounce.value = map?.lightMaterial.bounce.value ?? null
            u.skinBounces.value = active ? map.lightMaterial.bounces.value : 0
            if (active) {
                u.skinUvTransform.value.set(...map.layout.scale, ...map.layout.offset)
                u.skinMapTexel.value.set(1 / map.size, 1 / (1.5 * map.size))
                const [r, g, b] = this._getWeights(skin)
                u.skinWeights.value.forEach((w, i) => w.set(r[i], g[i], b[i]))
            }
            u.skinLobe.value.set(skin.wideRoughness ?? SKIN_DEFAULTS.wideRoughness, skin.wideShare ?? SKIN_DEFAULTS.wideShare, skin.wideSmooth ?? SKIN_DEFAULTS.wideSmooth, skin.poreHighlight ?? SKIN_DEFAULTS.poreHighlight)
            u.skinDetailMap.value = skin.detailMap ?? null
            // three.js uploads the uniforms of a material when another one was drawn before it: a second mesh with the same
            // material needs the upload for its own light map
            if (this._lastObject.get(material) !== object) {
                this._lastObject.set(material, object)
                ;(renderer as IWebGLRenderer & {resetCurrentMaterial?: () => void}).resetCurrentMaterial?.()
            }
        },
        getUiConfig: material => this._materialUi(material),
    }

    private _materialUi(material: IMaterial): UiObjectConfig {
        const state = () => material.userData._skin
        const hidden = () => !state()?.enable
        const config: UiObjectConfig = {
            type: 'folder',
            label: 'Skin',
            onChange: (ev) => {
                if (ev.config) material.setDirty?.()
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
                        if (v) SkinPlugin.EnableSkin(material)
                        else SkinPlugin.DisableSkin(material)
                        config.uiRefresh?.(true, 'postFrame')
                    },
                },
                {type: 'slider', label: 'Scatter', bounds: [0, 3], hidden, property: () => [state(), 'scatter']},
                {type: 'vec3', label: 'Distance (mm, RGB)', bounds: [0, 3], hidden, property: () => [state(), 'scatterDistance']},
                {type: 'number', label: 'Real size (mm, 0: auto)', hidden, property: () => [state(), 'realSize']},
                {type: 'slider', label: 'Wide lobe', bounds: [0, 1], hidden, property: () => [state(), 'wideShare']},
                {type: 'slider', label: 'Wide roughness', bounds: [0, 0.6], hidden, property: () => [state(), 'wideRoughness']},
                {type: 'slider', label: 'Pores in highlight', bounds: [0, 3], hidden, property: () => [state(), 'poreHighlight']},
                {type: 'slider', label: 'Bounce', bounds: [0, 2], hidden, property: () => [state(), 'bounce']},
                {type: 'slider', label: 'Light through', bounds: [0, 3], hidden, property: () => [state(), 'through']},
                {type: 'image', label: 'Detail map', hidden, property: () => [state(), 'detailMap']},
                {type: 'slider', label: 'Wide smoothness', bounds: [0, 1], hidden, property: () => [state(), 'wideSmooth']},
                {type: 'dropdown', label: 'UV set', hidden, property: () => [state(), 'uvChannel'], children: [0, 1, 2, 3].map(value => ({label: value.toString(), value}))},
            ],
        }
        return config
    }

    // endregion

    setDirty() {
        this.materialExtension?.setDirty?.()
        super.setDirty()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        // the light on the skin has the soft shadows of area lights too, when AreaLightShadowPlugin (@threepipe/webgi-plugins) is there
        this.pass?.state.push(() => {
            const shadows = viewer.getPlugin<any>('AreaLightShadowPlugin')
            return shadows && !shadows.isDisabled() ? shadows.version : 0
        })
        viewer.assetManager.materials.registerMaterialExtension(this.materialExtension)
        viewer.assetManager.registerGltfExtension(skinGLTFExtension)
    }

    onRemove(viewer: ThreeViewer) {
        viewer.assetManager.materials?.unregisterMaterialExtension(this.materialExtension)
        viewer.assetManager.unregisterGltfExtension(skinGLTFExtension.name)
        super.onRemove(viewer)
    }
}

function uvNameOf(material: IMaterial) {
    const c = material.userData._skin?.uvChannel ?? 0
    return c ? 'uv' + c : 'uv'
}

declare module 'threepipe' {
    interface IMaterialUserData {
        /**
         * Settings of SkinPlugin
         */
        _skin?: SkinSettings
    }
}

const skinMaterialExtension = createUserDataGLTFExtension('WEBGI_materials_skin', '_skin', m => SkinPlugin.EnableSkin(m), {enabledKey: 'enable', textures: {detailMap: 'RGBA'}})
export const skinGLTFExtension = {
    ...skinMaterialExtension,
    import: (parser: Parameters<typeof skinMaterialExtension.import>[0], viewer?: ThreeViewer) => ({
        ...skinMaterialExtension.import(parser, viewer),
        // `skinThickness` is _SKINTHICKNESS in a file, which three.js reads as _skinthickness
        afterRoot: (gltf: {scenes: Object3D[]}) => {
            for (const scene of gltf.scenes) {
                scene.traverse((o: any) => {
                    const thickness = o.geometry?.attributes?._skinthickness
                    if (!thickness) return
                    o.geometry.setAttribute('skinThickness', thickness)
                    o.geometry.deleteAttribute('_skinthickness')
                })
            }
            return null
        },
    }),
}
