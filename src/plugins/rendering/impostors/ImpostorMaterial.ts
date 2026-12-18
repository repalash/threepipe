import {
    IUniform,
    MathUtils,
    MeshDepthMaterial,
    MeshDistanceMaterial,
    RGBADepthPacking,
    Vector4,
    WebGLProgramParametersWithUniforms,
} from 'three'
import {MaterialExtension} from '../../../materials'
import {shaderReplaceString} from '../../../utils'
import {impostorOctahedralGlsl} from './octahedral'
import type {ImpostorBake} from './ImpostorBaker'
import parsGlsl from './shaders/impostor.pars.glsl'
import vertGlsl from './shaders/impostor.vert.glsl'
import fragGlsl from './shaders/impostor.frag.glsl'
import mapGlsl from './shaders/impostor.map.glsl'
import normalGlsl from './shaders/impostor.normal.glsl'

/** The uniforms of one impostor, shared by its material, its G-buffer variant and its shadow materials */
export interface ImpostorUniforms {
    impAlbedo: IUniform
    impNormalDepth: IUniform
    impParams: IUniform<Vector4>
    impSphere: IUniform<Vector4>
    impShade: IUniform<Vector4>
}

/**
 * The uniforms of a baked impostor. `parallax`: the share of the baked depth used to shift each frame (0 to 1).
 * `varianceShading`: how much the spread of the normals under a pixel darkens it (0 to 1)
 */
export function impostorUniforms(bake: ImpostorBake, parallax: number, varianceShading = 1): ImpostorUniforms {
    // the coarsest mip level whose blocks stay inside a frame's padding
    const maxLod = Math.max(0, Math.floor(Math.log2(Math.max(1, bake.padding * 2))))
    return {
        impAlbedo: {value: bake.albedo},
        impNormalDepth: {value: bake.normalDepth},
        impParams: {value: new Vector4(bake.frames, (bake.cell - 2 * bake.padding) / bake.cell, bake.padding / bake.cell, maxLod)},
        impSphere: {value: new Vector4(bake.sphere.center.x, bake.sphere.center.y, bake.sphere.center.z, bake.sphere.radius)},
        impShade: {value: new Vector4(bake.alphaCut, parallax, Math.max(0, -Math.log2(bake.normalScale || 1)), varianceShading)},
    }
}

/**
 * Puts the impostor in a three.js shader (before three.js resolves its includes): the cutout mesh turned to the
 * camera after `begin_vertex`, the frames in place of `map_fragment` (colour, alpha cut) and, if the shader has it,
 * `normal_fragment_begin` (the baked normals). The vertex code reads the projection matrix (orthographic or not)
 * and `cameraPosition`, so the shadow map of a directional light (an orthographic camera) draws the frames seen from
 * the light.
 */
export function patchImpostorShader(shader: Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'>, withPars: boolean) {
    const parsV = parsGlsl + impostorOctahedralGlsl
    const parsF = parsGlsl + impostorOctahedralGlsl + fragGlsl
    if (withPars) {
        // three.js writes `void main() {` or `void main () {`
        const main = /void\s+main\s*\(\s*\)\s*\{/
        shader.vertexShader = shaderReplaceString(shader.vertexShader, main, parsV + '\nvoid main() {')
        shader.fragmentShader = shaderReplaceString(shader.fragmentShader, main, parsF + '\nvoid main() {')
    }
    shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <begin_vertex>', '\n' + vertGlsl, {append: true})
    shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <map_fragment>', mapGlsl)
    if (shader.fragmentShader.includes('#include <normal_fragment_begin>'))
        shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <normal_fragment_begin>', normalGlsl)
    return shader
}

/**
 * The material extension of an impostor, for a threepipe material: the G-buffer pass of GBufferPlugin draws it with a
 * variant that has the same extension, so depth, normals, SSAO and SSR see the impostor's shape, not its cutout mesh.
 */
export function makeImpostorExtension(uniforms: ImpostorUniforms, hemi: boolean): MaterialExtension {
    return {
        uuid: MathUtils.generateUUID(),
        extraUniforms: {...uniforms},
        extraDefines: {IMPOSTOR_HEMI: hemi ? 1 : 0},
        parsVertexSnippet: parsGlsl + impostorOctahedralGlsl,
        parsFragmentSnippet: parsGlsl + impostorOctahedralGlsl + fragGlsl,
        shaderExtender: (shader) => {
            patchImpostorShader(shader, false)
        },
        computeCacheKey: 'impostor' + (hemi ? 'h' : 'f'),
        isCompatible: () => true,
    }
}

/**
 * The depth and distance materials of an impostor for the shadow maps (`customDepthMaterial`,
 * `customDistanceMaterial`): the same frames and alpha cut, seen from the light.
 */
export function makeImpostorShadowMaterials(uniforms: ImpostorUniforms, hemi: boolean) {
    const setup = <T extends MeshDepthMaterial | MeshDistanceMaterial>(m: T, kind: string): T => {
        m.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, uniforms)
            shader.defines = {...shader.defines, IMPOSTOR_HEMI: hemi ? 1 : 0}
            patchImpostorShader(shader, true)
        }
        m.customProgramCacheKey = () => 'impostor-' + kind + (hemi ? 'h' : 'f')
        m.name = 'impostor ' + kind
        return m
    }
    return {
        depth: setup(new MeshDepthMaterial({depthPacking: RGBADepthPacking}), 'depth'),
        distance: setup(new MeshDistanceMaterial(), 'distance'),
    }
}
