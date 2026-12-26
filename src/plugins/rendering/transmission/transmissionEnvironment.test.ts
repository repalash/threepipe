/**
 * transmissionRefraction.glsl reads the environment through transmissionEnvironment(), for both PMREM layouts of three.js:
 * the CubeUV map (ENVMAP_TYPE_CUBE_UV, textureCubeUV) up to r186 and the mipmapped cube map (ENVMAP_TYPE_PMREM,
 * textureLod with roughnessToMip) from r187. A guard or a lookup of one layout only compiles the environment out on the
 * other: on r187 the traced and peeled glass lost its internal reflections. No WebGL.
 */
import {expect, test} from 'vitest'
import transmissionRefraction from '../shaders/transmissionRefraction.glsl'

test('the environment lookups work with ENVMAP_TYPE_CUBE_UV and ENVMAP_TYPE_PMREM', () => {
    const src = transmissionRefraction as string
    expect(src).toContain('#if defined(USE_ENVMAP) && (defined(ENVMAP_TYPE_CUBE_UV) || defined(ENVMAP_TYPE_PMREM))')
    // one textureCubeUV and one textureLod of envMap: the two branches of transmissionEnvironment
    expect(src.match(/textureCubeUV\(/g)?.length).toBe(1)
    expect(src.match(/textureLod\(envMap,/g)?.length).toBe(1)
    expect(src).toContain('roughnessToMip(roughness)')
    // every other environment block is guarded by the helper's define, none by one layout's define
    expect(src.match(/defined\(ENVMAP_TYPE_CUBE_UV\)/g)?.length).toBe(1)
    expect(src.match(/#ifdef TRANSMISSION_HAS_ENVMAP/g)?.length).toBe(4)
})
