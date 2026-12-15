// Similar to meshnormal.glsl.js in three.js, check for ref

#include <uv_pars_fragment>
#include <normal_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>

// before the marker: the fat line shader that createLineGBufferMaterial merges this into declares them already
// (opacity, and vPosition in its <common>)
uniform float opacity;
#ifdef USE_ALPHAHASH
varying vec3 vPosition; // for alphahash_fragment (three declares it in common, not included here)
#endif

#glMarker importsEnd

#define DEPTH_NORMAL
#define IS_DEPTH_MATERIAL

varying vec3 vViewPosition;

#ifdef USE_ALPHAMAP
#include <packing> // unpackRGBAToDepth for ALPHA_I_RGBA_PACKING
#endif

#if IS_GLSL3 > 0

#ifndef gl_FragColor // webgl2 with glsl3
layout(location = 0) out vec4 gDepthNormal;
layout(location = 1) out vec4 gFlags;
//#define gl_FragColor gDepthNormal
#endif

#endif

uniform vec2 cameraNearFar;
uniform vec4 flags;

#if defined(GBUFFER_BACKFACES) && GBUFFER_BACKFACES > 0
// The back-face render (GBufferPlugin.requestBackfaces): only the back faces behind what the first render drew at the
// pixel. A back face in front of it (the outside of a one-sided wall between the camera and the room) is not the back
// of the object seen there.
uniform sampler2D tFrontDepth; // the normal and depth of the first render
uniform vec2 frontDepthSize;
#endif

//vec2 pack16(float value) {
//    float sMax = 65535.0;
//    int v = int(clamp(value, 0.0, 1.0)*sMax+0.5);
//    int digit0 = v/256;
//    int digit1 = v-digit0*256;
//    return vec2(float(digit0)/255.0, float(digit1)/255.0);
//}
vec2 pack16(float value){
    float f = clamp(value, 0.0, 1.0)*255.0;
    float digitLow = fract(f);
    float digitHigh = floor(f)/255.0;
    return vec2(digitHigh, digitLow);
}
//float unpack16(vec2 value){
//    return value.x+value.y/255.0;
//}

vec2 packNormal(vec3 n){
    float p = sqrt(n.z*8.0+8.0);
    return vec2(n.xy/p + 0.5);
}

float linstep(float edge0, float edge1, float value) {
    return clamp((value-edge0)/(edge1-edge0), 0.0, 1.0);
}

void main() {
    #glMarker mainStart

    #include <clipping_planes_fragment>

    #if defined(GBUFFER_BACKFACES) && GBUFFER_BACKFACES > 0
    // first, before the maps and the normal: most back faces are in front of the visible surface or hidden, and leave here
    {
        #ifdef FORCED_LINEAR_DEPTH
        float backZ = float(FORCED_LINEAR_DEPTH);
        #else
        float backZ = linstep(-cameraNearFar.x, -cameraNearFar.y, -vViewPosition.z);
        #endif
        vec2 frontZ = texture2D(tFrontDepth, gl_FragCoord.xy / frontDepthSize).xy;
        float frontSqrt = frontZ.x + frontZ.y / 255.0; // the packed depth is its square root (unpackDepth, GBufferPlugin.unpack.glsl)
        // a plane drawn from both sides is its own back face: kept. The slack is the precision of the packed front depth: in
        // 8 bits a step of 1/255^2 of its square root (4 of them: 2 frontSqrt / 255^2 each in linear depth), in half float
        // about 0.1% of the depth (its 11-bit mantissa); a back face farther in front is discarded
        if (backZ < frontSqrt * frontSqrt * (1.0 - 2e-3) - frontSqrt * 1.25e-4) discard;
    }
    #endif

    vec4 diffuseColor = vec4( 1., 1., 1., opacity ); // the alpha of the render, for its alpha cut

    #include <map_fragment>

    //#/include <alphamap_fragment> // changed for ALPHA_I_RGBA_PACKING
    #ifdef USE_ALPHAMAP

    float alphaMapValue =
    #ifdef ALPHA_I_RGBA_PACKING
    1. - unpackRGBAToDepth( texture2D( alphaMap, vAlphaMapUv ) );
    #else
    texture2D( alphaMap, vAlphaMapUv ).g;
    #endif

    #if defined(INVERSE_ALPHAMAP) && INVERSE_ALPHAMAP >= 1
    diffuseColor.a *= 1.0 - alphaMapValue;
    #else
    diffuseColor.a *= alphaMapValue;
    #endif

    #endif

    #include <alphatest_fragment>
    #include <alphahash_fragment>

    #include <logdepthbuf_fragment>
    #include <normal_fragment_begin>
    #include <normal_fragment_maps>

    #glMarker beforeOutput

    #ifdef FORCED_LINEAR_DEPTH
    float linearZ = float(FORCED_LINEAR_DEPTH);
    #else
    float linearZ = linstep(-cameraNearFar.x, -cameraNearFar.y, -vViewPosition.z);
    #endif
    vec2 packedZ = pack16(pow(max(0.,linearZ), 0.5));

    vec2 packedNormal = packNormal(normal);

    #if IS_GLSL3 > 0
    #ifndef gl_FragColor // webgl2 with glsl3
    gDepthNormal = vec4(packedZ.x, packedZ.y, packedNormal.x, packedNormal.y);
    gFlags = flags;
    #else
    gl_FragColor = vec4(packedZ.x, packedZ.y, packedNormal.x, packedNormal.y);
    #endif
    #else
    gl_FragColor = vec4(packedZ.x, packedZ.y, packedNormal.x, packedNormal.y);
    #endif
}
