import {type IMaterial, type IObject3D, type MaterialExtension, type MaterialExtensionShader, ShaderChunk, shaderReplaceString, updateMaterialDefines} from 'threepipe'
import {type MxCompiledMaterial, mxCompileMaterial, type MxMaterialFlags, type MxMaterialUserData, mxSamplerKey} from './glsl/mxCompile'
import {MX_TEXCOORD_GLSL, type MxGlslProgram} from './glsl/MxGlslGenerator'
import type {MxTarget} from './surfaces'

/** The `userData._materialX` of a material, if it has generated targets */
export function getMaterialXUserData(material: IMaterial): MxMaterialUserData | undefined {
    const ud = material.userData?._materialX as MxMaterialUserData | undefined
    return ud && typeof ud.document === 'string' && typeof ud.material === 'string' ? ud : undefined
}

/** The flags of a material from MaterialX, see {@link MxMaterialFlags} */
export function getMaterialXFlags(material: IMaterial): MxMaterialFlags {
    const ud = material.userData?._materialX as MxMaterialFlags | undefined
    return {flatZeroNormals: ud?.flatZeroNormals === true, colorMapRGB: ud?.colorMapRGB === true, texcoords: ud?.texcoords === true}
}

/** A line of a three.js chunk and the line that replaces it */
interface ChunkPatch {
    chunk: string
    line: string
    patched: string
}

/** The tangent space normal map read of a three.js chunk, with the check of `mx_normalmap` for a sample of (0, 0, 0) */
function normalMapPatch(chunk: string, v: string, map: string): ChunkPatch {
    const uv = 'v' + map[0].toUpperCase() + map.slice(1) + 'Uv'
    return {
        chunk,
        line: `vec3 ${v} = texture2D( ${map}, ${uv} ).xyz * 2.0 - 1.0;`,
        patched: `vec3 ${v} = texture2D( ${map}, ${uv} ).xyz;\n\t${v} = dot( ${v}, ${v} ) == 0.0 ? vec3( 0.0, 0.0, 1.0 ) : ${v} * 2.0 - 1.0; // as mx_normalmap`,
    }
}

/**
 * The changes to the three.js chunks for each flag:
 * - `flatZeroNormals`: a normal map sample of (0, 0, 0) is the flat normal (0, 0, 1), as `mx_normalmap`
 *   (libraries/stdlib/genglsl/mx_normalmap.glsl)
 * - `colorMapRGB`: `map` multiplies the colour only, as `mx_image_color3` reads `.rgb`
 */
const chunkPatches: Record<'flatZeroNormals' | 'colorMapRGB', {physical: boolean, patches: ChunkPatch[]}> = {
    flatZeroNormals: {physical: true, patches: [
        normalMapPatch('normal_fragment_maps', 'mapN', 'normalMap'),
        normalMapPatch('clearcoat_normal_fragment_maps', 'clearcoatMapN', 'clearcoatNormalMap'),
    ]},
    colorMapRGB: {physical: false, patches: [
        {chunk: 'map_fragment', line: 'diffuseColor *= sampledDiffuseColor;', patched: 'diffuseColor.rgb *= sampledDiffuseColor.rgb; // as mx_image_color3'},
    ]},
}

function patchChunks(fs: string, flag: string, patches: ChunkPatch[]) {
    for (const {chunk, line, patched} of patches) {
        // the chunk may be in the shader already (another extension put it there)
        fs = fs.replace(`#include <${chunk}>`, () => (ShaderChunk as Record<string, string>)[chunk])
        if (fs.includes(line)) fs = fs.replace(line, () => patched)
        else console.warn(`MaterialXMaterialExtension: "${line}" of ${chunk} is not in the shader, ${flag} is not applied`)
    }
    return fs
}

/**
 * `uv_vertex` with the texture coordinates of the maps through `mx_texcoord` (see {@link MX_TEXCOORD_GLSL}), before
 * their transform
 */
function patchUvVertex(vs: string) {
    const chunk = (ShaderChunk as Record<string, string>).uv_vertex
    const patched = chunk.replace(/vec3\( (uv|[A-Z_]+_UV), 1 \)/g, 'vec3( mx_texcoord( $1 ), 1 )')
    if (!vs.includes('#include <uv_vertex>')) {
        console.warn('MaterialXMaterialExtension: uv_vertex is not in the shader, the texture coordinates are not flipped for glTF meshes')
        return vs
    }
    return vs.replace('#include <uv_vertex>', () => patched)
}

/** The uv origin of the geometry of an object, see `IGeometryUserData.uvOrigin` */
function isUvTopLeft(object?: IObject3D) {
    return object?.geometry?.userData?.uvOrigin === 'top-left'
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
 * With the flags in the user data (see {@link MxMaterialFlags}), it changes the three.js chunks to read the maps as
 * MaterialX: the normal maps read a sample of (0, 0, 0) as the flat normal, the colour map does not change the opacity,
 * the texture coordinates are flipped in V on a glTF mesh (`MX_UV_TOP_LEFT`, see {@link MX_TEXCOORD_GLSL}).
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

    private readonly _mixedUvWarned = new WeakSet<IMaterial>()

    onObjectRender = (object: IObject3D, material: IMaterial) => {
        const p = this._compiled(material)?.program
        if (p && (p.usesTime || p.usesFrame)) this.usesTime = true
        if (p || getMaterialXFlags(material).texcoords) this._updateUvOrigin(object, material)
    }

    /**
     * `MX_UV_TOP_LEFT` (see {@link MX_TEXCOORD_GLSL}) from the geometry of the object rendered: a define of the
     * material, so the meshes of a material must have the same uv origin. When a mesh differs from the define, the
     * define changes if all the meshes of the material (`appliedMeshes`) have its uv origin, else it is kept (warned
     * once): three.js uploads the uniforms of a material again only when another material was drawn in between, a
     * uniform set per object would not reach the second of two meshes that share the material.
     */
    private _updateUvOrigin(object: IObject3D, material: IMaterial) {
        const topLeft = isUvTopLeft(object)
        if (!!material.defines?.MX_UV_TOP_LEFT === topLeft) return
        const meshes = [...(material.appliedMeshes ?? [])] as IObject3D[]
        if (meshes.some(m => isUvTopLeft(m) !== topLeft)) {
            if (!this._mixedUvWarned.has(material)) {
                this._mixedUvWarned.add(material)
                console.warn(`MaterialXMaterialExtension: the meshes of the material "${material.name}" have uvs with different origins (glTF and three.js geometries), the textures are flipped in V on some`)
            }
            return
        }
        updateMaterialDefines({MX_UV_TOP_LEFT: topLeft ? 1 : undefined}, material)
    }

    computeCacheKey = (material: IMaterial) => {
        const flags = getMaterialXFlags(material)
        return (this._compiled(material)?.key ?? '') + Object.keys(chunkPatches).filter(f => flags[f as keyof MxMaterialFlags]).map(f => ':' + f).join('') +
            (flags.texcoords ? ':texcoords' : '')
    }

    parsVertexSnippet = (_?: unknown, material?: IMaterial) => {
        const p = material && this._compiled(material)?.program
        if (p) return p.vertexPars // with mx_texcoord
        return material && getMaterialXFlags(material).texcoords ? MX_TEXCOORD_GLSL : ''
    }

    parsFragmentSnippet = (_?: unknown, material?: IMaterial) => this._compiled(material)?.program!.fragmentPars ?? ''

    shaderExtender = (shader: MaterialExtensionShader, material: IMaterial) => {
        const physical = !!(material as any).isMeshPhysicalMaterial
        const c = this._compiled(material)
        if (c?.program) this._addGenerated(shader, material, c.program, physical)
        // after the generated code: it goes before the includes of the chunks, which the patches expand
        const flags = getMaterialXFlags(material)
        for (const [flag, patch] of Object.entries(chunkPatches)) {
            if (flags[flag as keyof MxMaterialFlags] && (physical || !patch.physical)) shader.fragmentShader = patchChunks(shader.fragmentShader, flag, patch.patches)
        }
        if (flags.texcoords) shader.vertexShader = patchUvVertex(shader.vertexShader)
    }

    private _addGenerated(shader: MaterialExtensionShader, material: IMaterial, p: MxGlslProgram, physical: boolean) {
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
