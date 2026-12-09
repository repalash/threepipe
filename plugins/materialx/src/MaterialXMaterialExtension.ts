import {type IMaterial, type MaterialExtension, type MaterialExtensionShader, shaderReplaceString} from 'threepipe'
import {type MxCompiledMaterial, mxCompileMaterial, type MxMaterialUserData, mxSamplerKey} from './glsl/mxCompile'
import type {MxTarget} from './surfaces'

/** The `userData._materialX` of a material, if it has generated targets */
export function getMaterialXUserData(material: IMaterial): MxMaterialUserData | undefined {
    const ud = material.userData?._materialX as MxMaterialUserData | undefined
    return ud && typeof ud.document === 'string' && typeof ud.material === 'string' ? ud : undefined
}

/**
 * The uniforms of three.js `MeshPhysicalMaterial` that the targets set in `lights_physical_fragment` and after: a local
 * variable of the same name declared before that chunk hides the uniform (GLSL ES 3.00 4.2.2, the scope of a variable
 * starts after its initializer, so the initializer can read the uniform).
 */
const uniformTargets: Partial<Record<MxTarget, [type: string, name: string]>> = {
    specularIntensity: ['float', 'specularIntensity'],
    specularColor: ['vec3', 'specularColor'],
    ior: ['float', 'ior'],
    transmission: ['float', 'transmission'],
    thickness: ['float', 'thickness'],
    attenuationColor: ['vec3', 'attenuationColor'],
    attenuationDistance: ['float', 'attenuationDistance'],
    clearcoat: ['float', 'clearcoat'],
    clearcoatRoughness: ['float', 'clearcoatRoughness'],
    sheenColor: ['vec3', 'sheenColor'],
    sheenRoughness: ['float', 'sheenRoughness'],
    iridescence: ['float', 'iridescence'],
    iridescenceIOR: ['float', 'iridescenceIOR'],
    // iridescence_fragment reads the maximum when there is no thickness map
    iridescenceThickness: ['float', 'iridescenceThicknessMaximum'],
    dispersion: ['float', 'dispersion'],
}

/**
 * The material extension of the MaterialX plugin: for a material with `userData._materialX` (see
 * {@link MxMaterialUserData}), adds the GLSL generated from the document for the targets that are not a property or a
 * map (procedural graphs), and sets them after the chunks of three.js that compute them:
 *
 * - `color`, `opacity`: `diffuseColor` after `color_fragment` and `alphamap_fragment`
 * - `roughness`, `metalness`: `roughnessFactor`, `metalnessFactor`
 * - `normal`, `clearcoatNormal`: world space normals, to view space, flipped on back faces
 * - `emissive`: `totalEmissiveRadiance`
 * - `ao`: as `aomap_fragment`
 * - the other targets hide their uniform (see `uniformTargets`)
 *
 * The code is generated once per document and material (see {@link mxCompileMaterial}) and is the program cache key.
 */
export class MaterialXMaterialExtension implements MaterialExtension {
    /** Seconds, for the `time` node; set by the plugin */
    readonly timeUniform = {value: 0}
    /** Frame number, for the `frame` node: the frames the timeline ran; set by the plugin */
    readonly frameUniform = {value: 0}
    priority = -10 // after the other extensions: the targets are the final values
    isCompatible = (material: IMaterial) => !!((material as any).isMeshPhysicalMaterial || (material as any).isMeshBasicMaterial)
    /** Set by MaterialExtender */
    __setDirty?: () => void
    /**
     * Set when a material that reads the `time` or `frame` node is rendered: the plugin renders again when the time
     * changes, and clears it.
     */
    usesTime = false

    private readonly _byMaterial = new WeakMap<IMaterial, {document: string, material: string, generate: string, compiled?: MxCompiledMaterial}>()

    private _compiled(material?: IMaterial): MxCompiledMaterial | undefined {
        const ud = material && getMaterialXUserData(material)
        if (!ud) return undefined
        // compiled once per document (a hash of the document): kept per material, the userData can be replaced
        const last = this._byMaterial.get(material)
        const targets = Array.isArray(ud.generate) ? ud.generate : undefined // from saved JSON
        const generate = targets?.join(',') ?? ''
        if (last && last.document === ud.document && last.material === ud.material && last.generate === generate) return last.compiled
        const c = mxCompileMaterial(ud.document, ud.material, targets)
        const compiled = c?.program ? c : undefined
        this._byMaterial.set(material, {document: ud.document, material: ud.material, generate, compiled})
        return compiled
    }

    onObjectRender = (_: unknown, material: IMaterial) => {
        const p = this._compiled(material)?.program
        if (p && (p.usesTime || p.usesFrame)) this.usesTime = true
    }

    computeCacheKey = (material: IMaterial) => this._compiled(material)?.key ?? ''

    parsVertexSnippet = (_?: unknown, material?: IMaterial) => this._compiled(material)?.program!.vertexPars ?? ''

    parsFragmentSnippet = (_?: unknown, material?: IMaterial) => this._compiled(material)?.program!.fragmentPars ?? ''

    shaderExtender = (shader: MaterialExtensionShader, material: IMaterial) => {
        const c = this._compiled(material)
        const p = c?.program
        if (!p) return
        const physical = !!(material as any).isMeshPhysicalMaterial

        shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <fog_vertex>', p.vertexMain + '\n', {prepend: true})
        let fs = shaderReplaceString(shader.fragmentShader, '#include <map_fragment>', p.fragmentMain + '\n', {prepend: true})
        const t = p.targets
        const before = (chunk: string, code: string) => {
            fs = shaderReplaceString(fs, `#include <${chunk}>`, code + '\n', {prepend: true})
        }
        if (t.color) before('alphamap_fragment', 'diffuseColor.rgb = mx_out_color;')
        if (t.opacity) before('alphatest_fragment', 'diffuseColor.a = mx_out_opacity;')
        if (physical) {
            if (t.roughness) before('metalnessmap_fragment', 'roughnessFactor = mx_out_roughness;')
            if (t.metalness) before('normal_fragment_begin', 'metalnessFactor = mx_out_metalness;')
            if (t.normal) before('clearcoat_normal_fragment_begin', 'normal = faceDirection * transformDirection( mx_out_normal, viewMatrix );')
            if (t.clearcoatNormal) before('emissivemap_fragment', '#ifdef USE_CLEARCOAT\nclearcoatNormal = faceDirection * transformDirection( mx_out_clearcoatNormal, viewMatrix );\n#endif')
            const locals: string[] = []
            if (t.emissive) locals.push('totalEmissiveRadiance = mx_out_emissive;')
            for (const [target, [type, name]] of Object.entries(uniformTargets) as [MxTarget, [string, string]][]) {
                if (t[target]) locals.push(`${type} ${name} = mx_out_${target};`)
            }
            if (t.anisotropy || t.anisotropyRotation) {
                // anisotropyVector is (cos, sin) of the rotation times the strength, from the material (enabled with strength 1)
                const strength = t.anisotropy ? 'mx_out_anisotropy' : 'length( anisotropyVector )'
                const dir = t.anisotropyRotation ? 'vec2( cos( mx_out_anisotropyRotation ), sin( mx_out_anisotropyRotation ) )' : 'normalize( anisotropyVector )'
                locals.push('#ifdef USE_ANISOTROPY', `vec2 anisotropyVector = ${dir} * ${strength};`, '#endif')
            }
            if (locals.length) before('lights_physical_fragment', locals.join('\n'))
            if (t.ao) {
                before('aomap_fragment', `{
    // as aomap_fragment
    float ambientOcclusion = mx_out_ao;
    reflectedLight.indirectDiffuse *= ambientOcclusion;
    #if defined( USE_CLEARCOAT )
        clearcoatSpecularIndirect *= ambientOcclusion;
    #endif
    #if defined( USE_SHEEN )
        sheenSpecularIndirect *= ambientOcclusion;
    #endif
    #if defined( USE_ENVMAP ) && defined( STANDARD )
        float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
        reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
    #endif
}`)
            }
        }
        shader.fragmentShader = fs

        for (const s of p.samplers) {
            const key = mxSamplerKey(s)
            // read at every bind: the userData can be replaced (deserialized, copied)
            shader.uniforms[s.name] = {get value() {
                return getMaterialXUserData(material)?.textures?.[key] ?? null
            }} as any
        }
        if (p.usesTime) shader.uniforms.mx_time = this.timeUniform
        if (p.usesFrame) shader.uniforms.mx_frame = this.frameUniform
    }
}
