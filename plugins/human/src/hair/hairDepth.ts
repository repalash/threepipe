import {
    DoubleSide,
    GBufferMaterial,
    type Material,
    MeshDepthMaterial,
    MeshDistanceMaterial,
    NoBlending,
    RGBADepthPacking,
    shaderReplaceString,
} from 'threepipe'
import vertPars from './shaders/hair.vert.pars.glsl'
import vertMain from './shaders/hair.vert.glsl'
import hash from './shaders/hairHash.glsl'

/** The uniforms of the strands, of one material that draws them */
export type HairUniforms = Record<'hairPoints' | 'hairStrands' | 'hairView' | 'hairSeed', {value: any}>

/** Makes a material of three.js or threepipe draw strands, in its `onBeforeCompile`. `covered`: GLSL, share of the pixel under the strand */
function drawStrands<T extends Material>(material: T, uniforms: HairUniforms, covered: string) {
    material.side = DoubleSide
    const compile = material.onBeforeCompile // of threepipe, for the G-buffer
    material.onBeforeCompile = (shader, renderer) => {
        if (shader.vertexShader.includes('hairSegment')) return
        Object.assign(shader.uniforms, uniforms)
        let v = shaderReplaceString(shader.vertexShader, '#include <clipping_planes_pars_vertex>', '\n' + vertPars, {append: true})
        v = shaderReplaceString(v, '#include <begin_vertex>', vertMain)
        for (const chunk of ['morphtarget_vertex', 'skinning_vertex', 'displacementmap_vertex', 'project_vertex']) v = v.replace(`#include <${chunk}>`, '')
        shader.vertexShader = v
        const f = shaderReplaceString(shader.fragmentShader, '#include <clipping_planes_pars_fragment>', `\nuniform float hairSeed;\nvarying vec4 vHair;\nvarying vec3 vHairTangent;\n${hash}\n`, {append: true})
        shader.fragmentShader = shaderReplaceString(f, '#include <clipping_planes_fragment>',
            `\nif (${covered} <= hairHash(vec3(gl_FragCoord.xy, hairSeed + vHair.w))) discard;\n`, {append: true})
        // a strand faces the eye (only the G-buffer has normals)
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',
            '\nnormal = normalize(normalize(vViewPosition) - dot(normalize(vViewPosition), vHairTangent) * vHairTangent);\n')
        compile.call(material, shader, renderer)
    }
    return material
}

/** For the shadows of directional and spot lights, and of point lights (`distance`) */
export const createHairShadowMaterial = (uniforms: HairUniforms, distance = false) => drawStrands(distance ?
    new MeshDistanceMaterial() : new MeshDepthMaterial({depthPacking: RGBADepthPacking, blending: NoBlending}), uniforms, 'min(abs(vHair.y) / 0.5, 1.)')

/** For GBufferPlugin: the same pixels as the hair itself in the same frame */
export const createHairGBufferMaterial = (uniforms: HairUniforms) => drawStrands(new GBufferMaterial(true, {blending: NoBlending, transparent: false}), uniforms,
    'clamp(min(abs(vHair.x) + 0.5, abs(vHair.y)) - max(abs(vHair.x) - 0.5, -abs(vHair.y)), 0., 1.)')
