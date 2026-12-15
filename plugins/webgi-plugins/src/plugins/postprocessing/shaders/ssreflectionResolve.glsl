// SSR ray reuse (SSReflectionPlugin.rayReuse)
// See Stachowiak, "Stochastic Screen-Space Reflections" (SIGGRAPH 2015)
// Combines the rays of the traced pixels in the lobe footprint, weighted by lobe / ray density

layout(location = 0) out highp vec4 outReflection;
layout(location = 1) out highp vec4 outReflectionData;

uniform sampler2D tHalfData;
uniform sampler2D tHalfRay;
uniform vec2 traceOffset;
uniform vec2 fullSize;
uniform float halfTrace;
uniform float roughnessFactor;
uniform float frameIndex;

#ifndef SSR_RESOLVE_SAMPLES
#define SSR_RESOLVE_SAMPLES 10
#endif

varying vec2 vUv;

#define SSR_RESOLVE_PI 3.141592653589793

// ssrLobeDensity of ssreflection.glsl, inside the cone the trace samples
float ssrResolveLobe(const in vec3 N, const in vec3 V, const in vec3 L, const in float rough) {
    float r4 = max(rough * rough * rough * rough, 1e-6);
    float n = max(2. / r4 - 2., 0.);
    vec3 H = normalize(V + L);
    float NdotH = dot(N, H);
    // outside the cone the trace samples (GetRandomE keeps E.y >= 0.7)
    if (NdotH < pow(0.7, r4 / (2. - r4))) return 0.;
    return (n + 1.) / (2. * SSR_RESOLVE_PI) * pow(NdotH, n) / (4. * max(dot(V, H), 1e-4));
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
    // 2% of the view depth (see ssgiTrace.glsl for ortho)
    float planeTolerance = 0.02 * (orthographic ? 2.414 / projection[1][1] : abs(viewZ));

    vec2 pixel = floor(vUv * fullSize);
    vec2 tracePos = halfTrace > 0.5 ? (pixel - traceOffset) * 0.5 : pixel;
    ivec2 traceMax = textureSize(tHalf, 0) - 1;
    float texel = halfTrace > 0.5 ? 0.5 : 1.;
    // lobe footprint on screen: roughness^2 * hit distance, max 3% of the screen height
    float pixelSize = 2.0 * (orthographic ? 1.0 : abs(viewZ)) / (projection[1][1] * fullSize.y);
    float nearestHit = texelFetch(tHalfData, clamp(ivec2(floor(tracePos + 0.5)), ivec2(0), traceMax), 0).r;
    float footprint = rough * rough * (nearestHit > 0. ? nearestHit : 0.25 * abs(viewZ)) / pixelSize;
    float radius = clamp(footprint * texel, 1., 0.03 * fullSize.y * texel);
    float angle = 6.2831853 * interleavedGradientNoise(gl_FragCoord.xy, mod(frameIndex, 64.));

    vec4 sum = vec4(0.), sumGeometric = vec4(0.);
    float weightSum = 0., weightGeometric = 0., distanceSum = 0., distanceWeight = 0.;
    // nearest traced pixel, then a golden angle spiral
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
        if (dot(ray.xyz, ray.xyz) < 0.25) continue; // no ray
        vec3 tracedPos = screenToView3(tracedUv, depthToViewZ(tracedDepth));
        vec2 tracedData = texelFetch(tHalfData, q, 0).rg; // hit distance, roughness
        float wGeometric = exp(-abs(dot(N, tracedPos - viewPos)) / planeTolerance) * // same surface
            pow(max(0., dot(N, normalize(tracedNormal))), 32.) *                       // same orientation
            exp(-20.0 * abs(tracedData.g - roughness));                                  // same roughness
        vec4 c = texelFetch(tHalf, q, 0);
        float hitDistance = tracedData.r;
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

    // plain average when the lobe is too narrow (weights underflow)
    outReflection = weightSum > 1e-20 ? sum / weightSum : weightGeometric > 1e-4 ? sumGeometric / weightGeometric : vec4(0.);
    outReflectionData = vec4(distanceWeight > 1e-20 ? distanceSum / distanceWeight : 0., roughness, 0., 0.);
}
