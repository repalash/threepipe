// Bilateral pass of TransmissionRayDenoiser, after EEVEE's ray denoiser (its bilateral pass): where the light is still
// noisy (its variance) on rough glass, an average of up to 15 neighbours in a box as wide as the roughness and the noise
// ask, weighted by the distance, the tangent plane of the glass and the facing of the normals, in log space.
//
// Inputs:  tTemporal (rgb light, a 1 on glass), tVariance (r), tRaw (a: the index ratio), tRawExit (w: the GGX alpha of the
//          lobe), tNormalDepth
// Output:  the denoised light (rgb), a 1 on glass

varying vec2 vUv;

uniform sampler2D tTemporal;
uniform sampler2D tVariance;
uniform sampler2D tRaw;
uniform sampler2D tRawExit;
uniform vec2 screenSize;
uniform float frameIndex;
uniform float exitAlphaScale;
uniform float planeScale;

void main() {
    ivec2 px = ivec2(gl_FragCoord.xy);
    float depth;
    vec3 normal;
    getDepthNormal(vUv, depth, normal);
    vec4 center = texelFetch(tTemporal, px, 0);
    if (depth > 0.999 || center.a < 0.5) {
        gl_FragColor = vec4(0.0);
        return;
    }
    float alpha = texelFetch(tRawExit, px, 0).w;
    float rp = alpha > 0.0 ? transmissionPerceivedRoughness(sqrt(alpha / exitAlphaScale), texelFetch(tRaw, px, 0).a) : 0.0;
    float variance = texelFetch(tVariance, px, 0).r;
    // smooth or not noisy: as it is
    if (rp < 0.05 || variance < 0.1) {
        gl_FragColor = vec4(center.rgb, 1.0);
        return;
    }
    float size = 9.0 * clamp(rp * 8.0, 0.0, 1.0) * clamp(variance * 2.0, 0.0, 1.0);
    int count = int(mix(1.0, 15.0, clamp(variance * 2.0, 0.0, 1.0)));
    // the offset of the kernel: blue noise from half a tile away, so not the numbers of the spatial pass's rotation
    vec2 noise = blueNoise4(gl_FragCoord.xy + 32.0, frameIndex).zw;
    vec3 P = rayUvToView(vUv, depthToViewZ(depth), projection);
    vec3 N = normalize(normal);
    // EEVEE's gaussian factor for a standard deviation of 1.5 over the size, for exp2
    float gaussian = 1.442695041 * 1.5 / max(size * size, 1e-6);

    vec3 sum = rayLogFromLinear(center.rgb);
    float sumW = 1.0;
    for (int i = 0; i < 15; i++) {
        if (i >= count) break;
        vec2 h = vec2(float(i) / float(count), rayRadicalInverse(i));
        vec2 off = floor((fract(h + noise) - 0.5) * size + 0.5);
        ivec2 q = px + ivec2(off);
        if (q.x < 0 || q.y < 0 || q.x >= int(screenSize.x) || q.y >= int(screenSize.y)) continue;
        vec4 c = texelFetch(tTemporal, q, 0);
        if (c.a < 0.5) continue;
        vec2 qUv = (vec2(q) + 0.5) / screenSize;
        float qDepth;
        vec3 qNormal;
        getDepthNormal(qUv, qDepth, qNormal);
        if (qDepth > 0.999) continue;
        vec3 Pq = rayUvToView(qUv, depthToViewZ(qDepth), projection);
        float w = rayPlaneWeight(N, P, Pq, planeScale) * exp2(-gaussian * dot(off, off)) * rayAngleWeight(N, normalize(qNormal));
        sum += rayLogFromLinear(c.rgb) * w;
        sumW += w;
    }
    gl_FragColor = vec4(rayLinearFromLog(sum / sumW), 1.0);
}
