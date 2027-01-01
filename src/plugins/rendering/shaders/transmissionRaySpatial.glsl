// Spatial ray reuse of TransmissionRayDenoiser, after EEVEE's ray denoiser (its spatial pass) and Stachowiak's
// stochastic screen-space reflections (SIGGRAPH 2015): each pixel takes the rays its neighbours traced, as rays of its own
// lobe, weighted by the density of its lobe for their direction over the density they were sampled with (the ratio
// estimator), and averages their light in log space.
//
// Inputs (the raw pass of TransmissionDenoisePass, see transmissionRefraction.glsl):
//   tRaw      rgb: the light of the pixel's ray, a: the index ratio of its sampled interface (inside over outside)
//   tRawRay   xy: its direction leaving the glass (octahedral, view space), z: the distance to what it met, w: log2 of its
//             density (< -100: no ray)
//   tRawExit  xyz: the exit point minus the surface point of the pixel (view space), w: the GGX alpha of the lobe (0: none)
//   tRawLobe  xy, zw: the lobe's v and n (octahedral, view space)
//   tNormalDepth: the glass surfaces (G-buffer packing)
// Outputs: location 0: rgb the reused light, a its variance (of the log light, over its mean, as EEVEE's);
//          location 1: r the view z of the point to reproject the history at (the surface pushed back by the nearest hit
//          distance, as EEVEE's), g 1 on glass

layout(location = 0) out highp vec4 outRadiance;
layout(location = 1) out highp vec4 outHit;

varying vec2 vUv;

uniform sampler2D tRaw;
uniform sampler2D tRawRay;
uniform sampler2D tRawExit;
uniform sampler2D tRawLobe;
uniform vec2 screenSize;
uniform float frameIndex;
uniform float exitAlphaScale; // TransmissionPlugin.sampleRoughnessScale, to get the material's roughness back
uniform float maxRadius; // pixels (EEVEE: 7, its tile size - 1)
uniform float planeScale; // the surface weight (rayPlaneWeight)

void main() {
    ivec2 px = ivec2(gl_FragCoord.xy);
    float depth;
    vec3 normal;
    getDepthNormal(vUv, depth, normal);
    if (depth > 0.999) {
        outRadiance = vec4(0.0);
        outHit = vec4(0.0);
        return;
    }
    vec4 raw = texelFetch(tRaw, px, 0);
    vec4 exit = texelFetch(tRawExit, px, 0);
    vec3 P = rayUvToView(vUv, depthToViewZ(depth), projection);
    vec3 nSurface = normalize(normal);
    float alpha = exit.w;
    // no lobe (smooth glass, or a straight path): the pixel's own light
    if (alpha <= 0.0) {
        outRadiance = vec4(raw.rgb, 0.0);
        outHit = vec4(P.z, 1.0, 0.0, 0.0);
        return;
    }
    vec4 lobe = texelFetch(tRawLobe, px, 0);
    vec3 V = transmissionOctDecode(lobe.xy);
    vec3 N = transmissionOctDecode(lobe.zw);
    float eta = raw.a;
    // a lobe but no ray to reuse ('traced' and 'peeled', whose ray crosses many interfaces; dispersion, a path per
    // colour; beyond the critical angle): the pixel's own light, with the variance of the light of the same rough glass
    // around it, so the bilateral pass still filters it where it is noisy
    bool reuse = texelFetch(tRawRay, px, 0).w > -100.0;

    // the size of the kernel from the perceived roughness (EEVEE): 1 to 16 rays, up to 8 pixels (maxRadius)
    float roughness = sqrt(alpha / exitAlphaScale);
    float rp = transmissionPerceivedRoughness(roughness, eta);
    float f = clamp(8.0 * rp, 0.0, 1.0);
    int count = 1 + int(floor(15.0 * f + 0.5));
    float radius = min(8.0 * sqrt(f), maxRadius);

    // where the neighbours' surface points are, on the tangent plane of this pixel's glass (EEVEE): the camera rays of
    // the next pixels meet it; less of it for rough glass, where contacts matter less and the plane adds noise
    vec3 o, d;
    vec3 dPdx = vec3(0.0), dPdy = vec3(0.0);
    rayCameraRay(vUv + vec2(1.0 / screenSize.x, 0.0), projection, o, d);
    float den = dot(nSurface, d);
    if (abs(den) > 1e-6) dPdx = o + d * (dot(nSurface, P - o) / den) - P;
    rayCameraRay(vUv + vec2(0.0, 1.0 / screenSize.y), projection, o, d);
    den = dot(nSurface, d);
    if (abs(den) > 1e-6) dPdy = o + d * (dot(nSurface, P - o) / den) - P;
    float planeBias = max(0.2, clamp((0.75 - rp) / 0.45, 0.0, 1.0));
    dPdx *= planeBias;
    dPdy *= planeBias;

    // the kernel along the exit normal on the screen, narrower across it for smooth glass (a stretched lobe)
    vec2 up = length(N.xy) > 1e-4 ? normalize(N.xy) : vec2(0.0, 1.0);
    vec2 side = vec2(-up.y, up.x);
    float aspect = 1.0 - 0.5 * clamp(min(rp * 12.0, 2.0 - rp * 5.0), 0.0, 1.0);
    // the rotation of the kernel: blue noise, a channel the raw pass's sample (its R and G) does not use
    float noise = blueNoise4(gl_FragCoord.xy, frameIndex).z;

    vec3 sumL = vec3(0.0), sumL2 = vec3(0.0);
    float sumW = 0.0;
    float nearest = 1e10;
    for (int i = 0; i < 16; i++) {
        if (i >= count) break;
        // Hammersley points on a disc; only the rotation moves per pixel, and the first is the pixel itself
        vec2 xi = vec2(float(i) / float(count), rayRadicalInverse(i));
        xi.y *= 1.0 - noise / float(count);
        float angle = 6.28318530718 * (xi.y - 0.5);
        vec2 disc = sqrt(xi.x) * vec2(cos(angle), sin(angle));
        vec2 off = floor(up * (disc.x * radius) + side * (disc.y * radius * aspect) + 0.5);
        ivec2 q = px + ivec2(off);
        if (q.x < 0 || q.y < 0 || q.x >= int(screenSize.x) || q.y >= int(screenSize.y)) continue;
        vec4 ray = texelFetch(tRawRay, q, 0);
        if (reuse ? ray.w < -100.0 : texelFetch(tRawExit, q, 0).w <= 0.0) continue; // no ray there; not rough glass
        // only rays of the same glass surface: EEVEE's bilateral weights (its spatial pass has none, its neighbours are
        // assumed on this pixel's plane; here neighbouring glass objects are not)
        vec2 qUv = (vec2(q) + 0.5) / screenSize;
        float qDepth;
        vec3 qNormal;
        getDepthNormal(qUv, qDepth, qNormal);
        if (qDepth > 0.999) continue;
        vec3 Pq = rayUvToView(qUv, depthToViewZ(qDepth), projection);
        float surface = rayPlaneWeight(nSurface, P, Pq, planeScale) * rayAngleWeight(nSurface, normalize(qNormal));
        if (!reuse) {
            float w = max(surface, i == 0 ? 1.0 : 0.0);
            if (!(w > 0.0)) continue;
            vec3 l = rayLogFromLinear(texelFetch(tRaw, q, 0).rgb);
            sumL += l * w;
            sumL2 += l * l * w;
            sumW += w;
            continue;
        }
        // the neighbour's hit seen from this pixel's exit point: its surface point (on the plane), its exit offset, its
        // ray; the direction is a direction of this pixel's lobe
        vec3 hit = dPdx * off.x + dPdy * off.y + texelFetch(tRawExit, q, 0).xyz + transmissionOctDecode(ray.xy) * ray.z - exit.xyz;
        float hitLength = length(hit);
        if (hitLength < 1e-8) continue;
        float pdfLocal = transmissionRefractionPdf(V, N, hit / hitLength, alpha, eta);
        float w = min(1e30, pdfLocal * exp2(-ray.w)) * max(surface, i == 0 ? 1.0 : 0.0);
        if (!(w > 0.0)) continue;
        nearest = min(nearest, ray.z);
        vec3 l = rayLogFromLinear(texelFetch(tRaw, q, 0).rgb);
        sumL += l * w;
        sumL2 += l * l * w;
        sumW += w;
    }
    if (!(sumW > 0.0)) {
        // no ray of the lobe around (all beyond the critical angle): the pixel's own light
        outRadiance = vec4(raw.rgb, 0.0);
        outHit = vec4(P.z, 1.0, 0.0, 0.0);
        return;
    }
    vec3 mean = sumL / sumW;
    vec3 variance = abs(sumL2 / sumW - mean * mean) / max(mean, vec3(1e-6));
    if (!reuse) {
        outRadiance = vec4(raw.rgb, max(variance.r, max(variance.g, variance.b)));
        outHit = vec4(P.z, 1.0, 0.0, 0.0);
        return;
    }
    outRadiance = vec4(rayLinearFromLog(mean), max(variance.r, max(variance.g, variance.b)));
    outHit = vec4(P.z - min(nearest, 1e4), 1.0, 0.0, 0.0);
}
