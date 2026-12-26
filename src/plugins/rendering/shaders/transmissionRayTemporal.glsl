// Temporal pass of TransmissionRayDenoiser, after EEVEE's ray denoiser (its temporal pass): the history is reprojected
// at the glass surface and at the point behind it pushed back by the nearest hit distance, each weighted by how close it
// is to the statistics of the new light around the pixel (in YCoCg), clamped to them (the mean +- one deviation), and
// blended with the new light (at most 0.97 of the history, less where the new light is less noisy).
//
// Inputs:  tSpatial (rgb light, a variance), tHit (r the view z of the hit point, see transmissionRaySpatial.glsl),
//          tHistory (rgb the last output, a the frames it holds, 0: not glass), tHistoryVariance (r), tNormalDepth
// Outputs: location 0 rgb the light, a the frames it holds (>= 1 on glass); location 1 r the variance
//
// In a still frame (nothing moved) the history is this pixel's own and holds every frame since the view stopped: the
// output is their plain running mean (frame n weighs 1 / n), unclamped, so it converges to the lobe's light as the
// accumulation of the sampled glass does.

layout(location = 0) out highp vec4 outRadiance;
layout(location = 1) out highp vec4 outVariance;

varying vec2 vUv;

uniform sampler2D tSpatial;
uniform sampler2D tHit;
uniform sampler2D tHistory;
uniform sampler2D tHistoryVariance;
uniform vec2 screenSize;
uniform mat4 inverseViewMatrix;        // current view -> world
uniform mat4 lastProjectionViewMatrix; // previous world -> clip
uniform bool historyValid;
uniform bool staticFrame;
uniform float historyMax; // EEVEE: 0.97
uniform float maxFrames; // the frames a still pixel's running mean holds at most

vec2 rayReproject(const in vec3 viewPos) {
    if (staticFrame) return vUv;
    vec4 clip = lastProjectionViewMatrix * vec4((inverseViewMatrix * vec4(viewPos, 1.0)).xyz, 1.0);
    return clip.xy / clip.w * 0.5 + 0.5;
}

// The history at uv, bilinear over the glass pixels of the last frame: the weighted sum of their light (rgb) and of
// their weights (a)
vec4 rayHistoryAt(const in vec2 uv) {
    vec2 pos = uv * screenSize - 0.5;
    vec2 base = floor(pos);
    vec2 fr = pos - base;
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 4; i++) {
        vec2 o = vec2(float(i - (i / 2) * 2), float(i / 2));
        ivec2 q = ivec2(base + o);
        if (q.x < 0 || q.y < 0 || q.x >= int(screenSize.x) || q.y >= int(screenSize.y)) continue;
        vec4 h = texelFetch(tHistory, q, 0);
        if (h.a < 0.5) continue; // not glass in the last frame
        float w = (o.x > 0.5 ? fr.x : 1.0 - fr.x) * (o.y > 0.5 ? fr.y : 1.0 - fr.y);
        sum += vec4(h.rgb * w, w);
    }
    return sum;
}

void main() {
    ivec2 px = ivec2(gl_FragCoord.xy);
    float depth;
    vec3 normal;
    getDepthNormal(vUv, depth, normal);
    if (depth > 0.999) {
        outRadiance = vec4(0.0);
        outVariance = vec4(0.0);
        return;
    }
    vec4 current = texelFetch(tSpatial, px, 0);

    // the statistics of the new light around the pixel (the glass pixels of a 3x3 window), in YCoCg
    vec3 m1 = vec3(0.0), m2 = vec3(0.0);
    float n = 0.0;
    for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
            ivec2 q = px + ivec2(x, y);
            if (q.x < 0 || q.y < 0 || q.x >= int(screenSize.x) || q.y >= int(screenSize.y)) continue;
            if (texelFetch(tHit, q, 0).g < 0.5) continue;
            vec3 c = rayYCoCgFromLinear(texelFetch(tSpatial, q, 0).rgb);
            m1 += c;
            m2 += c * c;
            n += 1.0;
        }
    }
    m1 /= max(n, 1.0);
    m2 /= max(n, 1.0);
    vec3 deviation = max(vec3(1e-4), sqrt(abs(m2 - m1 * m1)));

    vec3 history = vec3(0.0);
    float historyWeight = 0.0;
    float historyVariance = 0.0;
    bool varianceValid = false;
    if (historyValid) {
        vec3 P = rayUvToView(vUv, depthToViewZ(depth), projection);
        vec3 hitPos = rayUvToView(vUv, texelFetch(tHit, px, 0).r, projection);
        vec3 sum = vec3(0.0);
        for (int k = 0; k < 2; k++) {
            // a still frame: the same pixel, once (nothing moved, the history is this pixel's)
            if (staticFrame && k == 1) break;
            vec2 prevUv = rayReproject(k == 0 ? P : hitPos);
            vec4 h = rayHistoryAt(prevUv);
            if (h.a <= 0.0) continue;
            // how close it is to the new light: 1 at the mean, half per deviation and channel
            vec3 dev = abs(rayYCoCgFromLinear(h.rgb / h.a) - m1) / deviation;
            float agree = staticFrame ? 1.0 : exp2(-4.0 * (dev.x + dev.y + dev.z));
            sum += h.rgb * agree;
            historyWeight += h.a * agree;
        }
        if (historyWeight > 0.0) history = sum / historyWeight;
        // the variance at the hit point (bilinear), where the last frame had glass
        vec2 prevHit = rayReproject(hitPos);
        if (prevHit.x >= 0.0 && prevHit.y >= 0.0 && prevHit.x <= 1.0 && prevHit.y <= 1.0 && texture2D(tHistory, prevHit).a > 0.5) {
            historyVariance = texture2D(tHistoryVariance, prevHit).r;
            varianceValid = true;
        }
    }

    float blend = 0.0;
    float frames = 1.0;
    if (historyWeight > 1e-3) {
        if (staticFrame) {
            // the running mean of the frames since the view stopped (and the history it started from). Not clamped:
            // where few rays reach a light (the tails of a blur), the range of the new light around the pixel is near 0
            // and the clamp would cut what the history gathered (the blur gets narrower than the lobe); not weighed by
            // the noise of each frame, which would count the frames unevenly
            float held = max(1.0, texelFetch(tHistory, px, 0).a);
            blend = held / (held + 1.0);
            frames = min(held + 1.0, maxFrames);
        } else {
            // in motion, as EEVEE: clamped to the new light's range (the mean +- one deviation) against stale history,
            // more of it where the new light is noisy
            history = rayLinearFromYCoCg(clamp(rayYCoCgFromLinear(history), m1 - deviation, m1 + deviation));
            blend = historyMax * mix(0.75, 1.0, clamp(20.0 * current.a, 0.0, 1.0));
            frames = 1.0 / (1.0 - blend);
        }
    }
    vec3 light = mix(clamp(current.rgb, 0.0, 1e20), clamp(history, 0.0, 1e20), blend);
    float variance = sqrt(mix(current.a * current.a, historyVariance * historyVariance, varianceValid ? 0.85 : 0.0));
    outRadiance = vec4(light, frames);
    outVariance = vec4(clamp(variance, 0.0, 100.0), 0.0, 0.0, 1.0);
}
