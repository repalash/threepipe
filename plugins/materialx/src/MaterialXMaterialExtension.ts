import {type IMaterial, type IObject3D, type IWebGLRenderer, type MaterialExtension, type MaterialExtensionShader, ShaderChunk, shaderReplaceString} from 'threepipe'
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
    return {flatZeroNormals: ud?.flatZeroNormals === true, colorMapRGB: ud?.colorMapRGB === true, texcoords: ud?.texcoords === true,
        normalFrameUv0: ud?.normalFrameUv0 === true}
}

/** A line of a three.js chunk and the line that replaces it */
interface ChunkPatch {
    chunk: string
    line: string
    patched: string
    /** Only physical shaders include the chunk: skipped where it is not included (the G-buffer shader) */
    physicalChunk?: boolean
}

/** The tangent space normal map read of a three.js chunk, with the check of `mx_normalmap` for a sample of (0, 0, 0) */
function normalMapPatch(chunk: string, v: string, map: string, physicalChunk?: boolean): ChunkPatch {
    const uv = 'v' + map[0].toUpperCase() + map.slice(1) + 'Uv'
    return {
        chunk, physicalChunk,
        line: `vec3 ${v} = texture2D( ${map}, ${uv} ).xyz * 2.0 - 1.0;`,
        patched: `vec3 ${v} = texture2D( ${map}, ${uv} ).xyz;\n\t${v} = dot( ${v}, ${v} ) == 0.0 ? vec3( 0.0, 0.0, 1.0 ) : ${v} * 2.0 - 1.0; // as mx_normalmap`,
    }
}

/**
 * The changes to the three.js chunks for each flag:
 * - `flatZeroNormals`: a normal map sample of (0, 0, 0) is the flat normal (0, 0, 1), as `mx_normalmap`
 *   (libraries/stdlib/genglsl/mx_normalmap.glsl)
 * - `colorMapRGB`: `map` multiplies the colour only, as `mx_image_color3` reads `.rgb`
 * - `normalFrameUv0`: the tangent frame of the normal maps from uv0 (`mxv_frameUv`, see {@link FRAME_UV_VARYING}), not
 *   from the map's transformed uvs (three.js `normal_fragment_begin` on a geometry without tangents)
 */
const chunkPatches: Record<'flatZeroNormals' | 'colorMapRGB' | 'normalFrameUv0', {physical: boolean, patches: ChunkPatch[]}> = {
    flatZeroNormals: {physical: true, patches: [
        normalMapPatch('normal_fragment_maps', 'mapN', 'normalMap'),
        normalMapPatch('clearcoat_normal_fragment_maps', 'clearcoatMapN', 'clearcoatNormalMap', true),
    ]},
    colorMapRGB: {physical: false, patches: [
        {chunk: 'map_fragment', line: 'diffuseColor *= sampledDiffuseColor;', patched: 'diffuseColor.rgb *= sampledDiffuseColor.rgb; // as mx_image_color3'},
    ]},
    normalFrameUv0: {physical: true, patches: [
        {chunk: 'normal_fragment_begin', line: '\t\t\tvNormalMapUv\n', patched: '\t\t\tmxv_frameUv // the frame of uv0, as MaterialX\n'},
        {chunk: 'normal_fragment_begin', line: '\t\t\tvClearcoatNormalMapUv\n', patched: '\t\t\tmxv_frameUv\n'},
        {chunk: 'normal_fragment_begin', line: 'getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv )', patched: 'getTangentFrame( - vViewPosition, normal, mxv_frameUv )'},
    ]},
}

/** The texture coordinates the normal maps' frame comes from with `normalFrameUv0`: uv0, flipped as the maps' uvs */
const FRAME_UV_VARYING = 'varying vec2 mxv_frameUv;'

function patchChunks(fs: string, flag: string, patches: ChunkPatch[], gbuffer: boolean) {
    for (const {chunk, line, patched, physicalChunk} of patches) {
        if (gbuffer && physicalChunk) continue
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

/**
 * The material whose MaterialX settings a draw uses: the object's material in the G-buffer pass, where the extension is
 * registered on a `GBufferMaterial` drawing it (`sourceMaterial`), else the material itself
 */
function sourceOf(material: IMaterial): IMaterial {
    return material.sourceMaterial ?? material
}

/** A `GBufferMaterial` (GBufferPlugin): only the targets that change its depth and normal apply, see `_addGenerated` */
function isGBuffer(material: IMaterial) {
    return (material as {isGBufferMaterial?: boolean}).isGBufferMaterial === true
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
 * the texture coordinates are flipped in V on a glTF mesh (`mx_uv_top_left`, see {@link MX_TEXCOORD_GLSL}).
 *
 * The code is generated once per document and material (see {@link mxCompileMaterial}) and is the program cache key.
 *
 * In the G-buffer pass (`GBufferPlugin`), it is registered on the `GBufferMaterial` that draws the object, and reads the
 * settings of the object's material (`sourceMaterial`): the opacity (for the alpha test) and the normal targets, the
 * colour map read as rgb, the zero normal map samples and the texture coordinates flip apply there too, so the depth and
 * normals match the render.
 */
export class MaterialXMaterialExtension implements MaterialExtension {
    /** Seconds, for the `time` node; set by the plugin */
    readonly timeUniform = {value: 0}
    /** Frame number, for the `frame` node: the frames the timeline ran; set by the plugin */
    readonly frameUniform = {value: 0}
    priority = -10 // after the other extensions: the targets are the final values
    // GBufferMaterial: the G-buffer pass, with the object's material as `sourceMaterial` (not the other materials with
    // `userData.isGBufferMaterial`, as DepthBufferPlugin's: they have no source material and other shaders)
    isCompatible = (material: IMaterial) => !!((material as any).isMeshPhysicalMaterial || (material as any).isMeshBasicMaterial || isGBuffer(material))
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

    /** 1 while a mesh whose geometry has its uv origin at the top left (glTF) is drawn, see {@link MX_TEXCOORD_GLSL} */
    readonly uvTopLeftUniform = {value: 0}
    /** The value of {@link uvTopLeftUniform} the material was last drawn with */
    private readonly _uvTopLeft = new WeakMap<IMaterial, number>()

    onObjectRender = (object: IObject3D, material: IMaterial, renderer: IWebGLRenderer) => {
        const source = sourceOf(material)
        const p = this._compiled(source)?.program
        if (p && (p.usesTime || p.usesFrame)) this.usesTime = true
        if (p || getMaterialXFlags(source).texcoords) {
            const v = isUvTopLeft(object) ? 1 : 0
            this.uvTopLeftUniform.value = v
            // three.js uploads the uniforms of a material when another material was drawn before it: for two meshes of
            // one material drawn one after the other, the second needs the upload when its value differs
            if (this._uvTopLeft.get(material) !== v) {
                this._uvTopLeft.set(material, v)
                ;(renderer as IWebGLRenderer & {resetCurrentMaterial?: () => void})?.resetCurrentMaterial?.()
            }
        }
    }

    computeCacheKey = (material: IMaterial) => {
        const source = sourceOf(material)
        const flags = getMaterialXFlags(source)
        return (this._compiled(source)?.key ?? '') + Object.keys(chunkPatches).filter(f => flags[f as keyof MxMaterialFlags]).map(f => ':' + f).join('') +
            (flags.texcoords ? ':texcoords' : '')
    }

    parsVertexSnippet = (_?: unknown, material?: IMaterial) => {
        const source = material && sourceOf(material)
        if (!source) return ''
        const p = this._compiled(source)?.program
        const flags = getMaterialXFlags(source)
        // with mx_texcoord
        const pars = p ? p.vertexPars : flags.texcoords ? MX_TEXCOORD_GLSL : ''
        return flags.normalFrameUv0 ? pars + '\n' + FRAME_UV_VARYING : pars
    }

    parsFragmentSnippet = (_?: unknown, material?: IMaterial) => {
        const source = material && sourceOf(material)
        if (!source) return ''
        const pars = this._compiled(source)?.program!.fragmentPars ?? ''
        return getMaterialXFlags(source).normalFrameUv0 ? pars + '\n' + FRAME_UV_VARYING : pars
    }

    shaderExtender = (shader: MaterialExtensionShader, material: IMaterial) => {
        const source = sourceOf(material)
        const gbuffer = isGBuffer(material)
        // the physical targets and chunk patches: the source is physical in the G-buffer pass too (its normal map)
        const physical = !!(source as any).isMeshPhysicalMaterial
        const c = this._compiled(source)
        if (c?.program) this._addGenerated(shader, material, c.program, physical, gbuffer)
        // after the generated code: it goes before the includes of the chunks, which the patches expand
        const flags = getMaterialXFlags(source)
        for (const [flag, patch] of Object.entries(chunkPatches)) {
            if (flags[flag as keyof MxMaterialFlags] && (physical || !patch.physical)) shader.fragmentShader = patchChunks(shader.fragmentShader, flag, patch.patches, gbuffer)
        }
        // uv0 as the maps read it (mx_texcoord), set after uv_vertex (before the patch below expands it)
        if (flags.normalFrameUv0) shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <uv_vertex>', '\nmxv_frameUv = mx_texcoord( uv );', {append: true})
        if (flags.texcoords) shader.vertexShader = patchUvVertex(shader.vertexShader)
        if (flags.texcoords || c?.program) shader.uniforms.mx_uv_top_left = this.uvTopLeftUniform
    }

    /**
     * The generated code, and each target after the chunk that computes it. `material` is the material of the shader:
     * the object's material, or the `GBufferMaterial` drawing it (`gbuffer`), whose shader has the depth and normal
     * chunks only: there the opacity (before the alpha test) and the normal (after `normal_fragment_maps`) are set.
     */
    private _addGenerated(shader: MaterialExtensionShader, material: IMaterial, p: MxGlslProgram, physical: boolean, gbuffer: boolean) {
        // the G-buffer vertex shader has no fog_vertex: at its end, after project_vertex, as fog_vertex
        shader.vertexShader = shaderReplaceString(shader.vertexShader, gbuffer ? '#glMarker beforeOutput' : '#include <fog_vertex>', p.vertexMain + '\n', {prepend: true})
        let fs = shaderReplaceString(shader.fragmentShader, '#include <map_fragment>', p.fragmentMain + '\n', {prepend: true})
        const t = p.targets
        const before = (chunk: string, code: string) => {
            fs = shaderReplaceString(fs, `#include <${chunk}>`, code + '\n', {prepend: true})
        }
        if (t.color && !gbuffer) before('alphamap_fragment', 'diffuseColor.rgb = mx_out_color;')
        if (t.opacity) before('alphatest_fragment', 'diffuseColor.a = mx_out_opacity;')
        if (gbuffer) {
            // world to view space as transformDirection (the G-buffer shader has no <common>), flipped on back faces
            if (t.normal) fs = shaderReplaceString(fs, '#glMarker beforeOutput', 'normal = faceDirection * normalize( ( viewMatrix * vec4( mx_out_normal, 0.0 ) ).xyz );\n', {prepend: true})
        } else if (physical) {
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
            // read at every bind: the userData can be replaced (deserialized, copied), and a GBufferMaterial draws other
            // objects' materials (its uniforms are uploaded at every draw, between onBeforeRender and onAfterRender)
            shader.uniforms[s.name] = {get value() {
                return getMaterialXUserData(sourceOf(material))?.textures?.[key] ?? null
            }} as any
        }
        if (p.usesTime) shader.uniforms.mx_time = this.timeUniform
        if (p.usesFrame) shader.uniforms.mx_frame = this.frameUniform
    }
}
