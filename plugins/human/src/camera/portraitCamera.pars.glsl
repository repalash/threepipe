uniform vec4 pcTone; // exposure, contrast, saturation, toe
uniform vec4 pcDetail; // sharpening, its width in pixels, grain, colour grain
uniform float pcSeed;

// The curve of a camera: contrast around middle grey, half on the channels and half on the brightness (that keeps the
// saturation of skin where photographs have it), then a toe and a shoulder.
float pcShoulder(const in float x) { float t = (x - 0.45) / 0.55; return x <= 0.45 ? x : 0.45 + 0.55 * t * (1. + t / 41.6) / (1. + t); }
vec3 pcCurve(const in vec3 color) {
    const vec3 W = vec3(0.2126, 0.7152, 0.0722);
    vec3 c = max(color, vec3(1e-6));
    float l = dot(c, W);
    vec3 k = 0.5 * 0.18 * pow(c / 0.18, vec3(pcTone.y)) + 0.5 * c * 0.18 * pow(l / 0.18, pcTone.y) / l;
    float y = max(dot(k, W), 1e-6);
    k = max(mix(vec3(y), k, pcTone.z), vec3(0.));
    return y / (y + pcTone.w) * (0.35 * vec3(pcShoulder(k.x), pcShoulder(k.y), pcShoulder(k.z)) + 0.65 * k * pcShoulder(y) / y);
}
vec3 pcEncode(const in vec3 c) { return mix(1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - 0.055, 12.92 * c, step(c, vec3(0.0031308))); }
vec3 pcDecode(const in vec3 c) { return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045))); }
float pcLuma(const in vec3 c) { return dot(pcEncode(pcCurve(pcTone.x * c)), vec3(0.2126, 0.7152, 0.0722)); }
vec3 pcRandom(const in ivec2 p) {
    uvec3 v = uvec3(uvec2(p + 64), uint(pcSeed)) * 1664525u + 1013904223u; // pcg3d, Jarzynski and Olano, JCGT 2020
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return vec3(v >> 8u) / 8388608. - 1.;
}
// grain of about a pixel, not white noise: a sensor's own filter has gone over it
vec3 pcGrain(const in ivec2 p) {
    vec3 s = vec3(0.);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) s += pcRandom(p + ivec2(i, j)) * (i == 0 && j == 0 ? 0.62 : i == 0 || j == 0 ? 0.24 : 0.1);
    return s;
}
