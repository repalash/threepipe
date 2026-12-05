import {ColorSpace, LinearSRGBColorSpace, NoColorSpace, RGBM16ColorSpace, SRGBColorSpace} from 'three'

/**
 * The decode, as a shader function `functionName( value )`, of a texel read from a texture in a color space.
 * Based on three.js WebGLProgram.js.
 *
 * An sRGB texture is decoded by the GPU when three.js uploads it as `SRGB8_ALPHA8` (8-bit RGBA images and render
 * targets), so it needs no decode here. A video texture is uploaded in a linear format instead (WebGLTextures
 * `getInternalFormat`, `forceLinearTransfer`): pass `isVideoTexture` to decode it in the shader, as three.js does for a
 * `map` (`DECODE_VIDEO_TEXTURE` in map_fragment).
 */
export function getTexelDecodingFunction(functionName: string, colorSpace: ColorSpace, isVideoTexture = false) {

    let fn
    switch (colorSpace) {

    case NoColorSpace:
    case LinearSRGBColorSpace:
        fn = ''
        break
    case SRGBColorSpace:
        // three.js map_fragment.glsl.js (DECODE_VIDEO_TEXTURE); a function, not a macro, so the texture read in `value` runs once
        if (isVideoTexture) return `vec4 ${functionName}( vec4 value ) { return vec4( mix( pow( value.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), value.rgb * 0.0773993808, vec3( lessThanEqual( value.rgb, vec3( 0.04045 ) ) ) ), value.w ); }`
        fn = ''
        break
    case RGBM16ColorSpace:
        fn = 'RGBM16ToLinear'
        break
    default:
        console.warn('THREE.WebGLProgram: Unsupported color space:', colorSpace)
        fn = ''
        break

    }

    // return `vec4 ${functionName}( vec4 value ) { return ${components[ 0 ]}ToLinear${components[ 1 ]}; }`;
    // return `vec4 ${functionName}( vec4 value ) { return ${fn} ( value ); }`
    return `#define ${functionName}( value ) ${fn} ( value )`

}

/** The decode of a texture uniform `mapName` as `<mapName>TexelToLinear( value )` (see {@link getTexelDecodingFunction}). */
export function getTexelDecoding(mapName: string, colorSpace?: ColorSpace, isVideoTexture = false) {

    return getTexelDecodingFunction(mapName + 'TexelToLinear', colorSpace ?? LinearSRGBColorSpace, isVideoTexture) + '\n'

}
