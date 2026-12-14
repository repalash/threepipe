
//https://web.archive.org/web/20170808071110/http://graphics.cs.williams.edu/papers/AlchemyHPG11/AlchemyHPG2011-present.pdf

//uniform float opacity;
//uniform sampler2D tDiffuse;
//uniform sampler2D tLastFrame;
uniform float currentFrameCount;
#ifndef D_frameCount
#define D_frameCount
uniform float frameCount;
#endif
uniform float ssrFrameIndex; // noise seed (mod 4096): frameCount with renderManager.stableNoise, else totalFrameCount (see SSReflectionPluginPass.beforeRender)
uniform float objectRadius;
uniform float radius;
//uniform float power;
//uniform float bias;
//uniform float falloff;
uniform float tolerance;
uniform float ssrRoughnessFactor;
uniform bool autoRadius;
//uniform bool giEnabled;

#ifndef D_sceneBoundingRadius
#define D_sceneBoundingRadius
uniform float sceneBoundingRadius;
#endif

#if defined(SSREFL_ENABLED) && SSREFL_ENABLED == 2 // split mode
uniform float ssrSplitX;
#endif

#ifdef HAS_VELOCITY_BUFFER
#pragma <velocity_unpack>
#else
#define HAS_VELOCITY_BUFFER 0
#endif
#if HAS_VELOCITY_BUFFER == 0
#include <computeScreenSpaceVelocity>
#include <getWorldPositionFromViewZ>
#endif

vec3 ComputeReflectionL(vec3 N, vec2 E, vec3 V, float rough){
//    vec3 L;
//    L = reflect(normalize(V), N);
//    return L;

    float rough4 = rough *rough *rough *rough;
    // importance sampling
    float phi = 2.0 * PI * E.x;
    //    float cos_theta = sqrt((1.0 - E.y) / (1.0 + (rough4 - 1.0) * E.y)); // ggx, NOISY
    float cos_theta = pow(max(E.y, 0.000001), rough4 / (2.0 - rough4));// blinn
    float sin_theta = sqrt(max(0., 1.0 - cos_theta * cos_theta));
    vec3 half_vec = vec3(sin_theta * cos(phi), sin_theta * sin(phi), cos_theta);
    vec3 tangentX = normalize(cross(abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), N));
    vec3 tangentY = cross(N, tangentX);
    half_vec = half_vec.x * tangentX + half_vec.y * tangentY + half_vec.z * N;

    // in view space
    vec3 ray_dir = (2.0 * dot(V, half_vec)) * half_vec - V;
//    ray_dir = normalize(ray_dir);

    return ray_dir;

}

// Noise seed of this frame (ssrFrameIndex follows renderManager.stableNoise, as the frameCount uniform). The pattern
// repeats every 64 frames (a small seed keeps interleavedGradientNoise precise); each block of 64 frames is shifted by
// a golden-ratio offset, so a still image keeps getting new samples past 64 frames.
float ssrNoiseFrame(){ return mod(ssrFrameIndex, 64.); }
float ssrNoiseBlock(){ return floor(ssrFrameIndex / 64.); }

vec2 GetRandomE(float seed){

    vec2 rand_e;// random
    rand_e.x = fract(interleavedGradientNoise(gl_FragCoord.xy, ssrNoiseFrame()*34. + seed) + ssrNoiseBlock() * 0.6180339887);
    rand_e.y = fract(rand_e.x * 38.65435);
    // https://www.slideshare.net/DICEStudio/stochastic-screenspace-reflections#p=67
    rand_e.y = mix(rand_e.y, 1.0, 0.7);
    return rand_e;

}

#if defined(SSR_PREFILTERED) && SSR_PREFILTERED > 0
// Prefiltered roughness (SSReflectionPluginPass.prefilteredRoughness): one mirror ray, and the colour at its hit read
// from a Gaussian mip chain of the last frame (TransmissionBlurPass) at the size of the reflection lobe on screen.
uniform sampler2D tLastFrameBlur;
uniform float ssrBlurStepVariance; // variance one level of the chain adds, in texels of the level it reads
uniform float ssrBlurMaxLod; // -1 without a chain: the last frame is read unblurred
uniform float ssrBlurScale; // standard deviation of the blur, in lobe sizes
#define SSR_TRACED_RAYS 1
// The lod with the blur variance (texels^2 of level 0): transmissionBlurLod of TransmissionBlurPass.ts.
float ssrBlurLod(const in float variance) {
    float a = (ssrBlurStepVariance + 1.) / 3.;
    float b = -ssrBlurStepVariance / 3.;
    if (variance <= a + b) return 0.;
    float level = floor(0.5 * log2((variance - b) / a));
    float p = pow(4., level);
    return min(level + clamp((variance - (a * p + b)) / (3. * a * p), 0., 1.), ssrBlurMaxLod);
}
#else
#define SSR_TRACED_RAYS SSR_RAY_COUNT
#endif

// Distance (view units) from the surface to the hit of the last calculateSSR call, 0 when it missed. The SSR trace pass
// passes it to the denoiser, which reprojects glossy reflections with the reflected point.
float ssrHitDistance = 0.;

vec4 calculateSSR(in float seed, in vec3 screenPos, in vec3 normal, in float radiusFactor, in float roughness){

//    if(roughness > 0.9) return vec4(0.);

    vec3 viewPos = screenToView3(screenPos.xy, screenPos.z);
    normal = normalize(normal);
    // towards the camera: its axis (view +z) in orthographic (projection[2][3] is 0 there, -1 in perspective). Written
    // here and not with viewDirectionToCamera (cameraHelpers) so the plugin works with the threepipe of its peer range
    vec3 V = projection[2][3] == 0. ? vec3(0., 0., 1.) : -normalize(viewPos);
    #if defined(SSR_PREFILTERED) && SSR_PREFILTERED > 0
    vec3 L = reflect(-V, normal); // the mirror ray: the roughness is in the blur at the hit
    #else
    vec2 E = GetRandomE(seed);
    vec3 L = ComputeReflectionL(normal, E, V, roughness * ssrRoughnessFactor);
    #endif

    L = normalize(L);
//    L *= sign(dot(L, normal));

    float cameraDist = length(cameraPositionWorld);

    float rayLen = objectRadius*sceneBoundingRadius;
    rayLen = autoRadius ?
    //    length(viewPos - screenToView3(screenPos.xy + objectRadius/10., screenPos.z)):
    //    mix((cameraNearFar.y) + viewPos.z, -viewPos.z - cameraNearFar.x, L.z * 0.5 + 0.5)*objectRadius:
    min(max(mix(
    max(0.0, (cameraDist + rayLen) + viewPos.z),
    max(0.0, -viewPos.z - max(0.0, cameraDist - rayLen)),
    L.z * 0.5 + 0.5), rayLen *0.1), rayLen*5.) :
    rayLen;
//    rayLen = mix((cameraDist + objectRadius) + viewPos.z, -viewPos.z - (cameraDist - objectRadius), L.z * 0.5 + 0.5);

    rayLen *= radiusFactor;
//    rayLen = 10.;

    float r = fract(interleavedGradientNoise(gl_FragCoord.xy, ssrNoiseFrame() + seed) + ssrNoiseBlock() * 0.4142135624);

    // jitter rayLen
    //    rayLen = rayLen * (.75 + 0.5 * (random(r)));//mix(rayLen*(1.-.5), rayLen*(1.+.5), random(r));

    rayLen = max(rayLen, 0.001);

    int steps = SSR_STEP_COUNT / (currentFrameCount < float(SSR_LOW_QUALITY_FRAMES) ? 2 : 1);
    vec3 state = vec3(0.,(r+0.5)/float(steps),2.);
    viewPos += normal * max(-0.0001*viewPos.z, 0.001);

    vec3 screenHitP = traceRay(viewPos, L * rayLen, tolerance * rayLen, state, steps);
//    return vec4(screenHitP.x);
//    return vec4(-viewPos.z,0,0,1);
    ssrHitDistance = 0.;
    if(state.z < 0.99){
        ssrHitDistance = length(screenToView3(screenHitP.xy, screenHitP.z) - viewPos);

        if(currentFrameCount < 1.){
            #if HAS_VELOCITY_BUFFER == 0
            vec3 worldPosition = getWorldPositionFromViewZ(screenHitP.xy, screenHitP.z);
            vec2 screenSpaceVelocity = computeScreenSpaceVelocity(worldPosition);
            #else
            vec2 screenSpaceVelocity = getVelocity(screenHitP.xy);
            #endif
            screenHitP.xy -= screenSpaceVelocity;
        }

        #if defined(SSR_PREFILTERED) && SSR_PREFILTERED > 0
        // The reflection lobe on screen: its width at the hit (roughness^2 x hit distance, as the denoiser's
        // footprint), seen at the distance of the reflected image (the surface's depth plus the hit distance).
        float ssrRough = roughness * ssrRoughnessFactor;
        float ssrImageDepth = abs(viewPos.z) + ssrHitDistance;
        float ssrPixel = 2. * (projection[3][3] > 0.5 ? 1. : ssrImageDepth) / (projection[1][1] * float(textureSize(tLastFrameBlur, 0).y));
        float ssrSigma = ssrBlurScale * ssrRough * ssrRough * ssrHitDistance / ssrPixel;
        vec3 hitColor = ssrBlurMaxLod < 0. ? tLastFrameTexelToLinear(texture2D(tLastFrame, screenHitP.xy)).rgb :
            textureLod(tLastFrameBlur, screenHitP.xy, ssrBlurLod(ssrSigma * ssrSigma)).rgb; // linear (the chain decodes)
        #else
        vec3 hitColor = (tLastFrameTexelToLinear(texture2D( tLastFrame , screenHitP.xy))).rgb;
        #endif
//        vec3 hitColor = tDiffuseTexelToLinear(texture2D( tDiffuse, screenHitP.xy )).rgb;
//        vec3 hitNormal = getViewNormal(screenHitP.xy);

        float ssrWeight = 1.;

        return vec4(hitColor*ssrWeight, 1.);
    }

    return vec4(0.);
}

