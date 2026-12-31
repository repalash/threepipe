import {
    DoubleSide,
    type MaterialExtension,
    NoBlending,
    PhysicalMaterial,
    RenderManager,
    shaderReplaceString,
    type Texture,
    Vector2,
    Vector4,
} from 'threepipe'

import bounceMain from './shaders/skinBounce.main.glsl'
import bouncePars from './shaders/skinBounce.pars.glsl'
import throughPars from './shaders/skinThrough.pars.glsl'
import throughMain from './shaders/skinThrough.glsl'

/** The properties of the skin material that change the diffuse light on it */
export const SKIN_LIGHT_PROPERTIES = [
    'map', 'normalMap', 'normalMapType', 'bumpMap', 'bumpScale', 'displacementMap', 'displacementScale', 'displacementBias',
    'metalness', 'metalnessMap', 'roughness', 'roughnessMap', 'lightMap', 'lightMapIntensity', 'envMap', 'envMapIntensity',
    'vertexColors', 'flatShading', 'ior', 'specularIntensity', 'legacyBumpScale',
] as const
const MAPS = SKIN_LIGHT_PROPERTIES.filter(k => k.endsWith('Map') || k === 'map')

/**
 * Draws a mesh into its UV space: the diffuse light on it, times the square root of its colour, with 1 in alpha.
 *
 * It is a material of its own, not a mode of the skin material: the extensions of that one that read screen buffers
 * (ambient occlusion, contact shadows, reflections) would read them at the wrong place here, and it is drawn with both
 * sides, as mirrored UVs turn the triangles around.
 */
export class SkinLightMaterial extends PhysicalMaterial {
    /**
     * Material extensions (by uuid) that the light on the skin is drawn with too, when the skin material has them. For the
     * ones that change the light by the place on the surface, not by the place on the screen.
     */
    static readonly LightExtensions = new Set<string>(['AreaLightShadowPlugin'])

    readonly uvTransform = {value: new Vector4(1, 1, 0, 0)}
    /** mm for a unit of the geometry, strength of the light that comes through thin parts (0 without `skinThickness` on the geometry) */
    readonly through = {value: new Vector2()}
    /** Light from other skin around ({@link SkinLightPass}), and how much of it */
    readonly bounce = {value: null as Texture | null}
    readonly bounces = {value: 0}
    private _key = ''

    constructor(readonly uvName: string) {
        super({})
        this.name = 'SkinLight'
        this.side = DoubleSide
        this.blending = NoBlending
        this.depthTest = false
        this.depthWrite = false
        this.toneMapped = false
        this.fog = false
        this.registerMaterialExtensions([this._extension()])
    }

    /** Takes the settings of the skin material. Compiles again only when it gets another set of maps. */
    copySkin(source: PhysicalMaterial) {
        for (const k of SKIN_LIGHT_PROPERTIES) if ((source as any)[k] !== undefined && (this as any)[k] !== (source as any)[k]) (this as any)[k] = (source as any)[k]
        this.color.copy(source.color)
        this.normalScale.copy(source.normalScale)
        this.specularColor.copy(source.specularColor)
        this.envMapRotation.copy(source.envMapRotation)
        // the shadows of area lights that are collected on the mesh
        if (this.userData.__areaShadowBaked !== source.userData.__areaShadowBaked || this.userData.__areaShadowBakedOnly !== source.userData.__areaShadowBakedOnly) {
            this.userData.__areaShadowBaked = source.userData.__areaShadowBaked
            this.userData.__areaShadowBakedOnly = source.userData.__areaShadowBakedOnly
            this.needsUpdate = true
        }
        const extensions = source.materialExtensions.filter(e => e.uuid && SkinLightMaterial.LightExtensions.has(e.uuid))
        const now = this.materialExtensions.filter(e => e.uuid !== 'SkinLightMaterial')
        if (extensions.length !== now.length || extensions.some(e => !now.includes(e))) {
            this.unregisterMaterialExtensions(now)
            this.registerMaterialExtensions(extensions)
        }
        const key = MAPS.map(k => {
            const t = (source as any)[k]
            return t ? `${t.channel}${t.colorSpace}` : '-'
        }).join() + source.normalMapType + source.vertexColors + source.flatShading + !!source.legacyBumpScale
        if (key !== this._key) {
            this._key = key
            this.needsUpdate = true
        }
    }

    private _extension(): MaterialExtension {
        const chunk = RenderManager.ShaderChunk
        return {
            uuid: 'SkinLightMaterial',
            computeCacheKey: 'SkinLight' + this.uvName,
            isCompatible: () => true,
            extraUniforms: {skinUvTransform: this.uvTransform, skinThrough: this.through, skinBounce: this.bounce, skinBounces: this.bounces},
            parsVertexSnippet: skinUvAttribute(this.uvName) + 'uniform vec4 skinUvTransform;\nattribute float skinThickness;\nvarying vec2 vSkinThickness;\nvarying vec2 vSkinPlace;\n',
            parsFragmentSnippet: '#define AREA_SHADOW_ALL_VIEWS\nvarying vec2 vSkinPlace;\n' + throughPars,
            shaderExtender: (shader) => {
                shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <fog_vertex>',
                    `\nvSkinThickness = skinThickness * vec2(1., length(modelMatrix[0].xyz)); // of the geometry, of the scene\nvSkinPlace = ${this.uvName} * skinUvTransform.xy + skinUvTransform.zw;\ngl_Position = vec4((${this.uvName} * skinUvTransform.xy + skinUvTransform.zw) * 2. - 1., 0., 1.);\n`, {append: true})
                let f = shader.fragmentShader
                // the outside of the mesh, whichever way its triangles turn in UV space
                f = f.replace('#include <normal_fragment_begin>', chunk.normal_fragment_begin)
                f = shaderReplaceString(f, 'float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;')
                // seen along the normal: the light does not depend on the camera, and the far side of the head has it too
                f = f.replace('#include <lights_fragment_begin>', chunk.lights_fragment_begin)
                f = shaderReplaceString(f, 'vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );',
                    // a little beside it: area lights take their axes from the difference of the two (LTC_Evaluate)
                    'vec3 geometryViewDir = normalize( geometryNormal + 0.1 * normalize( cross( geometryNormal, abs( geometryNormal.y ) < 0.9 ? vec3( 0, 1, 0 ) : vec3( 1, 0, 0 ) ) ) );\nmaterial.diffuseColor = sqrt( material.diffuseColor );')
                f = shaderReplaceString(f, 'RE_Direct_RectArea( rectAreaLight,', throughMain, {prepend: true})
                f = shaderReplaceString(f, 'IncidentLight directLight;', 'vec3 skinThroughLight = vec3( 0. );\n', {prepend: true})
                f = shaderReplaceString(f, 'void main()', bouncePars + '\n', {prepend: true}) // after what other extensions define
                f = shaderReplaceString(f, '#glMarker beforeModulation', `${bounceMain}vec3 skinLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + skinThroughLight / max( material.diffuseColor, vec3( 0.1 ) );
                skinLight += material.diffuseColor * skinBounced( vSkinPlace, skinAmbient );
`, {prepend: true})
                f = shaderReplaceString(f, '#include <dithering_fragment>', '\ngl_FragColor = vec4(min(skinLight, vec3(1000.)), 1.);\n', {append: true})
                shader.fragmentShader = f
            },
        }
    }
}

/** three.js declares `uv` always and `uv1` to `uv3` only when a map uses them. */
export function skinUvAttribute(name: string) {
    return name === 'uv' ? '' : `#ifndef USE_${name.toUpperCase()}\nattribute vec2 ${name};\n#endif\n`
}
