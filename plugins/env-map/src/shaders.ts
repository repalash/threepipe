import {ShaderChunk, shaderReplaceString} from 'threepipe'

/** The roughness of a level of the filtered map, as three.js's PMREMGenerator.lodToRoughness (r188) */
export const lodToRoughness = (lod: number, maxLod: number) => maxLod > 0 ? 1 - Math.sqrt(1 - lod / maxLod) : 0

/**
 * In place of three.js's cube_uv_reflection_fragment: the same function, `textureCubeUV( envMap, direction, roughness )`,
 * with one lookup in the filtered cube map. A macro, so everything that calls it is covered (reflections, diffuse light,
 * clearcoat, sheen, threepipe's glass) and `envMap` itself is not read, which leaves its texture unit free.
 */
export const ggxEnvMapPars = /* glsl */`
#ifdef ENVMAP_TYPE_CUBE_UV
uniform samplerCube ggxEnvMap;
uniform float ggxEnvMapMaxLod;
vec4 ggxEnvMapSample( const in vec3 direction, const in float roughness ) {
    float r = clamp( roughness, 0.0, 1.0 );
    return vec4( textureLod( ggxEnvMap, direction, ggxEnvMapMaxLod * r * ( 2.0 - r ) ).rgb, 1.0 ); // the inverse of lodToRoughness
}
#define textureCubeUV( map, direction, roughness ) ggxEnvMapSample( direction, roughness )
#endif
`

/** Replaces the environment lookup in the fragment shader of a physical material (before its includes are resolved). */
export function patchEnvMapShader(fragmentShader: string): string {
    fragmentShader = shaderReplaceString(fragmentShader, '#include <cube_uv_reflection_fragment>', ggxEnvMapPars)
    // three.js r181+: with GGX-filtered levels the reflection leans to the normal by alpha², not alpha
    const physical = shaderReplaceString(ShaderChunk.envmap_physical_pars_fragment,
        'mix( reflectVec, normal, roughness * roughness)', 'mix( reflectVec, normal, pow4( roughness ) )')
    return shaderReplaceString(fragmentShader, '#include <envmap_physical_pars_fragment>', physical)
}
