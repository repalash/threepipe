import {
    AViewerPluginSync,
    Color,
    type IMaterial,
    type ITexture,
    type IWebGLRenderer,
    type MaterialExtension,
    Matrix3,
    Matrix4,
    Mesh2,
    PhysicalMaterial,
    RenderManager,
    serialize,
    shaderReplaceString,
    ThreeViewer,
    uiFolderContainer,
    type UiObjectConfig,
    uiToggle,
    Vector2,
    Vector4,
} from 'threepipe'
import {GENERATED} from '../utils/generated'
import {createUserDataGLTFExtension} from '../utils/userDataGLTFExtension'
import {irisMapsOf, type IrisOptions} from './irisMaps'
import {createScleraMap, type ScleraOptions} from './scleraMap'
import {createEyeGeometry, createEyeTissueGeometry, EYE} from './eyeShape'
import {LID_COLUMNS} from './lids'
import vertPars from './shaders/eye.vert.pars.glsl'
import vertMain from './shaders/eye.vert.glsl'
import fragPars from './shaders/eye.frag.pars.glsl'

export interface EyeSettings {
    /** Radius of the pupil, mm: 1 in bright light, 1.6 in a studio, 3.5 in the dark */
    pupil?: number
    /** Colour of the iris; it multiplies the map */
    irisColor?: Color | string | number
    /** Colour of the white; it multiplies the map */
    scleraColor?: Color | string | number
    /** How dark the ring around the iris is */
    limbus?: number
    /** How soft the edge of the iris is, mm */
    limbusWidth?: number
    /** Depth of the relief in {@link irisHeightMap} */
    relief?: number
    /**
     * Strength of the lights that the wet surface mirrors. 1: as in nature, 3 (default): like with the extra small light that
     * photographers put near the camera. Eyes without it look dead
     */
    catchlight?: number
    /** What {@link irisMap} and {@link irisHeightMap} are made from ({@link createIrisMaps}). A file then has only these few numbers of them */
    iris?: IrisOptions
    /** Iris in polar coordinates: x goes around the pupil, y from the pupil to the edge. Alpha: how open to light it is */
    irisMap?: ITexture | null
    /** Height of the iris in mm, laid out like {@link irisMap}. A float texture */
    irisHeightMap?: ITexture | null
    /** What {@link scleraMap} is made from ({@link createScleraMap}): a file has only these few numbers of it */
    sclera?: ScleraOptions
    /** The white with its veins: 36 mm wide around the middle of the iris, where the distance from the middle is the way along the surface */
    scleraMap?: ITexture | null
    /**
     * Where the lids touch the eye ({@link eyeLids} finds it): then they throw a soft shadow on it, the white is pink beside them, the lower
     * one has a wet line, and what the eye mirrors ends at the lashes
     */
    lids?: number[]
    /** Strength of the shadow and the pink of the {@link lids}, 0 to 1 */
    lidShadow?: number
}

export const EYE_DEFAULTS = {pupil: 1.6, irisColor: '#6b6a52', scleraColor: '#c4b1a6', limbus: 0.5, limbusWidth: 0.6, relief: 1, catchlight: 3, lidShadow: 1} as const

/**
 * Eye Plugin
 *
 * Eyes for realistic faces: an eyeball with a cornea that bends the view to an iris behind it, with depth, relief and a
 * pupil that opens and closes. The highlight is on the wet surface and the diffuse light on the iris and the white under it.
 *
 * Make an eye with {@link CreateEye}. It looks along its +z axis, so `eye.lookAt(point)` turns it.
 * @category Plugins
 */
@uiFolderContainer('Eyes')
export class EyePlugin extends AViewerPluginSync {
    static readonly PluginType = 'EyePlugin'

    @uiToggle('Enabled', (that: EyePlugin) => ({onChange: that.setDirty}))
    @serialize() enabled = true

    private _uniforms = {
        eyeScale: {value: 1},
        eyeLook: {value: new Vector4()},
        eyeCatchlight: {value: 1},
        eyeIrisColor: {value: new Color()},
        eyeScleraColor: {value: new Color()},
        eyeIrisMap: {value: null as any},
        eyeIrisHeight: {value: null as any},
        eyeScleraMap: {value: null as any},
        eyeLids: {value: Array.from({length: LID_COLUMNS}, () => new Vector2())},
        eyeTurn: {value: new Matrix3()},
        eyeLidShadow: {value: 1},
    }

    /** An eyeball. `radius`: of the white, in the unit of the scene; 11.6 mm for a grown-up */
    static CreateEye(radius = 0.0116, settings: EyeSettings = {}, material = new PhysicalMaterial({name: 'eye', roughness: 0.08})): Mesh2 {
        material.ior = EYE.ior
        material.userData.areaShadowPerPixel = 0 // small, and it turns: all views of an area light, in place of noise
        material.userData._eye = {...EYE_DEFAULTS, ...settings.iris && !settings.irisMap ? irisMapsOf(settings.iris) : {}, ...settings}
        const mesh = new Mesh2(createEyeGeometry(radius) as any, material as any) as any as Mesh2
        mesh.name = 'eye'
        mesh.castShadow = mesh.receiveShadow = true
        mesh.userData.eyeRadius = radius
        return mesh
    }

    /**
     * The pink skin in the corners of an eye, where the lids are wider than the ball. Put it at the place of the eye, without
     * its rotation. `nose`: where the nose is along x, -1 or 1
     */
    static CreateTissue(radius = 0.0116, nose: 1 | -1 = 1, material = new PhysicalMaterial({name: 'eyeTissue', vertexColors: true, roughness: 0.13})): Mesh2 {
        material.userData.areaShadowPerPixel = 0
        const mesh = new Mesh2(createEyeTissueGeometry(radius, nose) as any, material as any) as any as Mesh2
        mesh.name = 'eyeTissue'
        mesh.receiveShadow = true
        return mesh
    }

    /** Fits what {@link CreateTissue} made to the corner of a head, from {@link eyeCorner} */
    static FitTissue(tissue: Mesh2, nose: 1 | -1, corner?: number[], radius = 0.0116) {
        const old = tissue.geometry
        tissue.geometry = createEyeTissueGeometry(radius, nose, undefined, corner) as any
        old.dispose()
    }

    private _isEye(material?: IMaterial | null) { return this.enabled && !!material?.userData._eye }

    readonly materialExtension: MaterialExtension = {
        uuid: EyePlugin.PluginType,
        priority: 20,
        extraUniforms: {...this._uniforms},
        ownedDefines: ['EYE_IRIS_MAP', 'EYE_IRIS_HEIGHT', 'EYE_SCLERA_MAP', 'EYE_LIDS'],
        isCompatible: material => (material as PhysicalMaterial).isPhysicalMaterial,
        computeCacheKey: material => {
            if (!this._isEye(material)) return '0'
            const s = material.userData._eye!
            return 'eye' + [s.irisMap, s.irisHeightMap, s.scleraMap, s.lids].map(t => t ? 1 : 0).join('')
        },
        parsVertexSnippet: (_, material) => this._isEye(material) ? vertPars : '',
        parsFragmentSnippet: (_, material) => this._isEye(material) ? fragPars : '',
        shaderExtender: (shader, material) => {
            if (!this._isEye(material)) return
            const s = material.userData._eye!, chunk = RenderManager.ShaderChunk
            const defines: Record<string, string> = {}
            if (s.irisMap) defines.EYE_IRIS_MAP = ''
            if (s.irisHeightMap) defines.EYE_IRIS_HEIGHT = ''
            if (s.scleraMap) defines.EYE_SCLERA_MAP = ''
            if (s.lids) defines.EYE_LIDS = '' + LID_COLUMNS
            shader.defines = {...shader.defines, ...defines}
            shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <project_vertex>', '\n' + vertMain, {append: true})
            let f = shader.fragmentShader
            f = f.replace('#include <lights_physical_pars_fragment>', chunk.lights_physical_pars_fragment)
            f = shaderReplaceString(f, 'struct PhysicalMaterial {', 'vec3 eyeNormal; // of what is under the wet surface, view space\n', {prepend: true})
            f = shaderReplaceString(f, '#include <map_fragment>', `
                vec3 eyeWet, eyeBelow;
                diffuseColor.rgb = eyeColor( eyeWet, eyeBelow );
                eyeNormal = normalize( vEyeAxes * eyeBelow );`)
            f = shaderReplaceString(f, '#include <normal_fragment_maps>', '\nnormal = normalize( vEyeAxes * eyeWet );', {append: true})
            f = shaderReplaceString(f, 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
                'reflectedLight.directDiffuse += saturate( dot( eyeNormal, directLight.direction ) ) * directLight.color * BRDF_Lambert( material.diffuseColor );')
            f = shaderReplaceString(f, 'reflectedLight.directDiffuse += lightColor * material.diffuseColor * LTC_Evaluate( normal,',
                'reflectedLight.directDiffuse += lightColor * material.diffuseColor * LTC_Evaluate( eyeNormal,')
            f = shaderReplaceString(f, '#include <lights_fragment_end>', '\nreflectedLight.directSpecular *= eyeCatchlight * eyeGlint;\nreflectedLight.indirectSpecular *= eyeGlint;\n', {append: true})
            shader.fragmentShader = f
        },
        onObjectRender: (object, material, renderer) => {
            if (!this._isEye(material)) return
            const s = material.userData._eye!, u = this._uniforms, d = EYE_DEFAULTS
            u.eyeScale.value = EYE.radius / ((object as any).userData.eyeRadius || 0.0116)
            u.eyeLook.value.set(Math.min(s.pupil ?? d.pupil, 5), s.limbus ?? d.limbus, s.relief ?? d.relief, s.limbusWidth ?? d.limbusWidth)
            u.eyeCatchlight.value = s.catchlight ?? d.catchlight
            u.eyeIrisColor.value.set(s.irisColor as any ?? d.irisColor)
            u.eyeScleraColor.value.set(s.scleraColor as any ?? d.scleraColor)
            u.eyeIrisMap.value = s.irisMap ?? null
            u.eyeIrisHeight.value = s.irisHeightMap ?? null
            u.eyeScleraMap.value = s.scleraMap ?? null
            if (s.lids) {
                u.eyeLids.value.forEach((v, i) => v.fromArray(s.lids!, 2 * i))
                u.eyeTurn.value.setFromMatrix4(new Matrix4().makeRotationFromQuaternion((object as any).quaternion))
                u.eyeLidShadow.value = s.lidShadow ?? d.lidShadow
            }
            ;(renderer as IWebGLRenderer & {resetCurrentMaterial?: () => void}).resetCurrentMaterial?.()
        },
        getUiConfig: material => this._materialUi(material),
    }

    private _materialUi(material: IMaterial): UiObjectConfig {
        const state = () => material.userData._eye
        return {
            type: 'folder', label: 'Eye', hidden: () => !state(),
            onChange: (ev) => ev.config && material.setDirty?.(),
            children: ([['Pupil (mm)', 'pupil', 0.8, 4], ['Limbus', 'limbus', 0, 1], ['Limbus width (mm)', 'limbusWidth', 0.1, 2], ['Relief', 'relief', 0, 3], ['Catchlight', 'catchlight', 0, 5], ['Shadow of the lids', 'lidShadow', 0, 1]] as const)
                .map(([label, key, a, b]) => ({type: 'slider', label, bounds: [a, b], property: () => [state(), key]})),
        }
    }

    setDirty = (): void => {
        this.materialExtension.setDirty?.()
        this._viewer?.setDirty()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.assetManager.materials.registerMaterialExtension(this.materialExtension)
        viewer.assetManager.registerGltfExtension(eyeGLTFExtension)
    }

    onRemove(viewer: ThreeViewer) {
        viewer.assetManager.materials?.unregisterMaterialExtension(this.materialExtension)
        viewer.assetManager.unregisterGltfExtension(eyeGLTFExtension.name)
        super.onRemove(viewer)
    }
}

/** Saves the eyes of {@link EyePlugin} in glTF. The eyeball itself is saved as a mesh, its radius in `userData`. */
export const eyeGLTFExtension = createUserDataGLTFExtension('WEBGI_materials_eye', '_eye', m => {
    m.userData._eye = {...EYE_DEFAULTS}
}, {
    textures: {irisMap: 'RGBA', scleraMap: 'RGB'},
    skip: (s: EyeSettings) => {
        const made = (t?: object | null) => !t || GENERATED.has(t)
        // with a picture of its own, an iris has all that it is made of in the file
        return [...s.iris && made(s.irisMap) ? ['irisMap', ...made(s.irisHeightMap) ? ['irisHeightMap'] : []] : [], ...s.sclera && made(s.scleraMap) ? ['scleraMap'] : []]
    },
    restore: (s: EyeSettings) => {
        if (s.sclera && !s.scleraMap) s.scleraMap = createScleraMap(s.sclera) as any
        if (!s.iris || s.irisMap) return
        const {irisMap, irisHeightMap} = irisMapsOf(s.iris)
        s.irisMap = irisMap
        s.irisHeightMap ??= irisHeightMap
    },
})

declare module 'threepipe' {
    interface IMaterialUserData {
        /**
         * Settings of EyePlugin
         */
        _eye?: EyeSettings
    }
}
