import {ColorSpace, LinearSRGBColorSpace, NoColorSpace, RGBM16ColorSpace, SRGBColorSpace} from 'three'

// three.js WebGLProgram.js. A video is uploaded linear (an 8-bit image as SRGB8_ALPHA8), so an sRGB video is decoded here
export function getTexelDecodingFunction(functionName: string, colorSpace: ColorSpace, isVideoTexture = false) {

    let fn
    switch (colorSpace) {

    case NoColorSpace:
    case LinearSRGBColorSpace:
        fn = ''
        break
    case SRGBColorSpace:
        // three.js map_fragment.glsl.js (DECODE_VIDEO_TEXTURE)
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

export function getTexelDecoding(mapName: string, colorSpace?: ColorSpace, isVideoTexture = false) {

    return getTexelDecodingFunction(mapName + 'TexelToLinear', colorSpace ?? LinearSRGBColorSpace, isVideoTexture) + '\n'

}
