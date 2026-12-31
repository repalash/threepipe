// One direction of a Gaussian blur of the light on the skin, in mm along the surface.
// srcRect, dstRect: offset and size of the source and of the drawn part in their textures, 0 to 1
uniform sampler2D tLight;
uniform sampler2D tPosition; // rgb: mm, a: 1 where there is skin
uniform vec4 srcRect;
uniform vec2 srcTexel;
uniform vec2 direction; // one texel of the position map, along the blur
uniform float sigma; // mm
varying vec2 vUv;

#define TAPS 4
#define SPACING 0.75 // in sigmas: 3 sigmas to each side

vec4 skinPosition(const in vec2 uv) {
    vec4 p = texture2D(tPosition, uv);
    return vec4(p.xyz / max(p.a, 1e-4), p.a);
}
vec4 skinLight(const in vec2 uv) {
    return texture2D(tLight, clamp(srcRect.xy + uv * srcRect.zw, srcRect.xy + 0.5 * srcTexel, srcRect.xy + srcRect.zw - 0.5 * srcTexel));
}

void main() {
    vec4 center = skinLight(vUv);
    vec4 p0 = skinPosition(vUv);
    gl_FragColor = center;
    if (p0.a < 0.01) return;

    // mm per unit of uv, from the neighbours that have skin
    vec4 pa = skinPosition(vUv - direction);
    vec4 pb = skinPosition(vUv + direction);
    float la = pa.a > 0.5 ? distance(pa.xyz, p0.xyz) : 0.;
    float lb = pb.a > 0.5 ? distance(pb.xyz, p0.xyz) : 0.;
    float mm = la > 0. && lb > 0. ? 0.5 * (la + lb) : max(la, lb); // per texel
    if (mm <= 1e-4) return;

    float stepMm = SPACING * sigma;
    vec2 stepUv = direction * min(stepMm / mm, 0.04 / max(abs(direction.x), abs(direction.y)));
    vec4 sum = center;
    for (int i = 1; i <= TAPS; i++) {
        float x = float(i) * SPACING;
        float w = exp(-0.5 * x * x);
        for (int s = -1; s <= 1; s += 2) {
            vec2 uv = vUv + float(s * i) * stepUv;
            vec4 p = skinPosition(uv);
            // a sample on another island of the UVs is far away on the head: its light does not come here
            float near = 1. - smoothstep(1.5, 2.5, distance(p.xyz, p0.xyz) / (float(i) * stepMm + 1.));
            sum += w * near * step(0.01, p.a) * skinLight(uv);
        }
    }
    // the light has its coverage in alpha: divided out here, so the edges of an island don't darken
    gl_FragColor = sum.a > 1e-4 ? vec4(sum.rgb / sum.a, 1.) : vec4(0.);
}
