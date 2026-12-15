// SSR ray reuse (SSReflectionPlugin.rayReuse), after Stachowiak, "Stochastic Screen-Space Reflections" (SIGGRAPH 2015):
// each pixel of the trace shot one ray in its own reflection lobe; a full-resolution pixel here combines the rays of
// the traced pixels around it, on a spiral rotated per pixel (so adjacent pixels use different rays and the noise left
// is not in blocks), over the footprint of the lobe on screen (roughness^2 x hit distance, as the denoiser's
// prefilter). The direction of each ray is taken again from this pixel to that ray's hit point, and weighted by this
// pixel's lobe for that direction over the probability with which the neighbor drew it (a ratio estimator:
// sum(w c) / sum(w), so the constant factors of the densities cancel). No N.L factor: the trace averages the rays of
// the lobe, and so does this. Rays of another surface (plane, normal and roughness tests) do not count. The noise of
// one ray per pixel drops before the temporal filter, which then needs no spatial filter.
//
// Inputs: tHalf (declared by the pass): reflection, premultiplied (ssreflectionMain.glsl output 0); tHalfData (output
// 1): r = hit distance, g = roughness; tHalfRay (output 2): xyz = the ray direction in view space (0: no ray), w = log2
// of its density.
// Outputs: the same as ssreflectionMain.glsl outputs 0 and 1, at full resolution.

layout(location = 0) out highp vec4 outReflection;
layout(location = 1) out highp vec4 outReflectionData;

uniform sampler2D tHalfData;
uniform sampler2D tHalfRay;
uniform vec2 traceOffset;   // the full-resolution pixel of each 2x2 block traced in this frame (half-resolution trace)
uniform vec2 fullSize;      // size of this pass's target (the G-buffer at sizeMultiplier 1)
uniform float halfTrace;    // 1: the trace is at half resolution (one pixel of each 2x2 block), 0: at full resolution
uniform float roughnessFactor; // SSReflectionPluginPass.roughnessFactor, as in the trace
uniform float frameIndex;   // ssrFrameIndex of the trace: rotates the spiral (the same in every moving frame with
                            // renderManager.stableNoise)

// rays per pixel, besides the nearest traced one: in test scenes in motion, 10 were as close to a converged reference
// as 16 or 24
#ifndef SSR_RESOLVE_SAMPLES
#define SSR_RESOLVE_SAMPLES 10
#endif

varying vec2 vUv;

#define SSR_RESOLVE_PI 3.141592653589793

// The density of the lobe the trace samples (ssreflection.glsl, ComputeReflectionL: a normalized Blinn-Phong lobe of
// half vectors with exponent 2 / rough^4 - 2) for the direction L, up to a constant factor. The same as ssrRayDensity
// in ssreflection.glsl.
float ssrResolveLobe(const in vec3 N, const in vec3 V, const in vec3 L, const in float rough) {
    float r4 = max(rough * rough * rough * rough, 1e-6);
    float n = max(2. / r4 - 2., 0.);
    vec3 H = normalize(V + L);
    return (n + 1.) / (2. * SSR_RESOLVE_PI) * pow(max(dot(N, H), 0.), n) / (4. * max(dot(V, H), 1e-4));
}

void main() {
    float depth;
    vec3 normal;
    getDepthNormal(vUv, depth, normal);
    if (depth >= 0.999) {
        outReflection = vec4(0.);
        outReflectionData = vec4(0., 1., 0., 0.);
        return;
    }

    #if defined(GBUFFER_HAS_FLAGS) && GBUFFER_HAS_FLAGS == 1
    float roughness = texture2D(tGBufferFlags, vUv).x;
    #else
    float roughness = 0.3;
    #endif
    float rough = roughness * roughnessFactor;

    float viewZ = depthToViewZ(depth);
    vec3 viewPos = screenToView3(vUv, viewZ);
    vec3 N = normalize(normal);
    bool orthographic = projection[3][3] > 0.5;
    vec3 V = orthographic ? vec3(0., 0., 1.) : -normalize(viewPos);
    // 2% of the view depth (for an orthographic camera, of the distance at which a 45 degree perspective camera sees
    // the same view height, see ssgiTrace.glsl)
    float planeTolerance = 0.02 * (orthographic ? 2.414 / projection[1][1] : abs(viewZ));

    vec2 pixel = floor(vUv * fullSize);
    // this pixel in texels of the trace (the traced pixels at whole numbers)
    vec2 tracePos = halfTrace > 0.5 ? (pixel - traceOffset) * 0.5 : pixel;
    ivec2 traceMax = textureSize(tHalf, 0) - 1;
    float texel = halfTrace > 0.5 ? 0.5 : 1.; // size of a full-resolution pixel in texels of the trace
    // the footprint of the lobe on screen (in full-resolution pixels): roughness^2 x the hit distance of the nearest
    // traced pixel (else a quarter of the view depth), at most 3% of the screen height
    float pixelSize = 2.0 * (orthographic ? 1.0 : abs(viewZ)) / (projection[1][1] * fullSize.y);
    float nearestHit = texelFetch(tHalfData, clamp(ivec2(floor(tracePos + 0.5)), ivec2(0), traceMax), 0).r;
    float footprint = rough * rough * (nearestHit > 0. ? nearestHit : 0.25 * abs(viewZ)) / pixelSize;
    float radius = clamp(footprint * texel, 1., 0.03 * fullSize.y * texel);
    float angle = 6.2831853 * interleavedGradientNoise(gl_FragCoord.xy, mod(frameIndex, 64.));

    vec4 sum = vec4(0.), sumGeometric = vec4(0.);
    float weightSum = 0., weightGeometric = 0., distanceSum = 0., distanceWeight = 0.;
    // sample 0: the nearest traced pixel (this pixel's own ray when it was traced); then a golden-angle spiral, uniform
    // over the disk
    for (int i = 0; i <= SSR_RESOLVE_SAMPLES; i++) {
        float r = i == 0 ? 0. : radius * sqrt((float(i) - 0.5) / float(SSR_RESOLVE_SAMPLES));
        float a = angle + float(i) * 2.3999632;
        ivec2 q = clamp(ivec2(floor(tracePos + r * vec2(cos(a), sin(a)) + 0.5)), ivec2(0), traceMax);
        vec2 traced = halfTrace > 0.5 ? 2.0 * vec2(q) + traceOffset : vec2(q);
        vec2 tracedUv = (traced + 0.5) / fullSize;
        float tracedDepth;
        vec3 tracedNormal;
        getDepthNormal(tracedUv, tracedDepth, tracedNormal);
        if (tracedDepth >= 0.999) continue;
        vec4 ray = texelFetch(tHalfRay, q, 0);
        if (dot(ray.xyz, ray.xyz) < 0.25) continue; // no ray there (too rough, or the trace skipped it)
        vec3 tracedPos = screenToView3(tracedUv, depthToViewZ(tracedDepth));
        vec2 tracedData = texelFetch(tHalfData, q, 0).rg; // hit distance, roughness
        float wGeometric = exp(-abs(dot(N, tracedPos - viewPos)) / planeTolerance) * // same surface
            pow(max(0., dot(N, normalize(tracedNormal))), 32.) *                       // same orientation
            exp(-20.0 * abs(tracedData.g - roughness));                                  // same roughness
        vec4 c = texelFetch(tHalf, q, 0);
        float hitDistance = tracedData.r;
        // the neighbor's ray as seen from this pixel: towards its hit point, or its direction when it missed
        vec3 hitPos = tracedPos + ray.xyz * hitDistance;
        vec3 L = hitDistance > 0. ? normalize(hitPos - viewPos) : ray.xyz;
        sumGeometric += wGeometric * c;
        weightGeometric += wGeometric;
        if (dot(N, L) <= 0.) continue;
        float w = wGeometric * ssrResolveLobe(N, V, L, rough) * exp2(-ray.w);
        sum += w * c;
        weightSum += w;
        if (hitDistance > 0.) {
            distanceSum += w * length(hitPos - viewPos);
            distanceWeight += w;
        }
    }

    // A lobe so narrow that no neighbor's ray falls in it (the weights underflow): the plain average of the rays of
    // this surface, as the upsample does.
    outReflection = weightSum > 1e-20 ? sum / weightSum : weightGeometric > 1e-4 ? sumGeometric / weightGeometric : vec4(0.);
    outReflectionData = vec4(distanceWeight > 1e-20 ? distanceSum / distanceWeight : 0., roughness, 0., 0.);
}
