#define EYE_R 11.6
#define EYE_K 7.8
#define EYE_KQ 0.8
#define EYE_TIP 12.6
#define EYE_IRIS 5.9
#define EYE_DEPTH 3.1
#define EYE_IOR 1.336
uniform vec4 eyeLook; // radius of the pupil (mm), darkness of the limbus, relief of the iris, width of the limbus (mm)
uniform float eyeCatchlight;
uniform vec3 eyeIrisColor;
uniform vec3 eyeScleraColor;
#ifdef EYE_IRIS_MAP
uniform sampler2D eyeIrisMap; // around the pupil (x) and from the pupil to the edge (y)
#endif
#ifdef EYE_IRIS_HEIGHT
uniform sampler2D eyeIrisHeight; // mm
#endif
#ifdef EYE_SCLERA_MAP
uniform sampler2D eyeScleraMap; // 36 mm wide around the tip, by the length of the way along the surface
#endif
varying vec3 vEyePosition;
varying vec3 vEyeCamera;
varying mat3 vEyeAxes;

vec3 eyeSurface(const in vec3 p) {
    float b = length(p), s = EYE_TIP - p.z;
    float c = (dot(p.xy, p.xy) + EYE_KQ * s * s - 2. * EYE_K * s) / (2. * EYE_K);
    float h = clamp(0.5 + 0.5 * (b - EYE_R - c) / 0.25, 0., 1.);
    return normalize(mix(p / b, vec3(p.xy, EYE_K - EYE_KQ * s) / EYE_K, h));
}
#ifdef EYE_IRIS_HEIGHT
float eyeRelief(const in vec2 uv, const in vec2 dx, const in vec2 dy) { return uv.y < 0. ? 0. : eyeLook.z * textureGrad(eyeIrisHeight, vec2(uv.x, min(uv.y, 0.998)), dx, dy).r; }
#else
float eyeRelief(const in vec2 uv, const in vec2 dx, const in vec2 dy) { return 0.; }
#endif
// around the pupil 0 to 1, from the pupil to the edge 0 to 1, radius
vec3 eyeIrisUv(const in vec2 p) { float r = length(p); return vec3(fract(atan(p.y, p.x) / 6.2831853 + 1.), (r - eyeLook.x) / (EYE_IRIS - eyeLook.x), r); }

// what is seen through the cornea: a cone with the relief of the iris on it, found along the bent ray
vec3 eyeIris(const in vec3 p, const in vec3 n, const in vec3 dir, const in float pixel, out vec3 irisNormal) {
    vec3 e = refract(dir, n, 1. / EYE_IOR);
    float slope = 0.25 / (EYE_IRIS - eyeLook.x), z = EYE_TIP - EYE_DEPTH;
    vec3 q, uv;
    vec2 dx, dy = vec2(0., pixel / (EYE_IRIS - eyeLook.x));
    for (int i = 0; i < 4; i++) {
        q = p + e * (z - p.z) / min(e.z, -0.1);
        uv = eyeIrisUv(q.xy);
        dx = vec2(pixel / (6.2831853 * max(uv.z, 0.5)), 0.);
        z = EYE_TIP - EYE_DEPTH - slope * max(uv.z - eyeLook.x, 0.) + eyeRelief(uv.xy, dx, dy);
    }
    vec2 ur = normalize(q.xy + 1e-5), ut = vec2(-ur.y, ur.x);
    float h = max(0.02, 0.5 * pixel);
    vec2 ha = vec2(h / (6.2831853 * uv.z), 0.), hr = vec2(0., h / (EYE_IRIS - eyeLook.x));
    float ft = (eyeRelief(uv.xy + ha, dx, dy) - eyeRelief(uv.xy - ha, dx, dy)) / (2. * h);
    float fr = (eyeRelief(uv.xy + hr, dx, dy) - eyeRelief(uv.xy - hr, dx, dy)) / (2. * h) - slope;
    // the light bends towards the axis at the cornea: the iris is lit more from the front than the surface is
    irisNormal = normalize(vec3(-0.62 * (ur * fr + ut * ft), 1.));
    vec3 c = eyeIrisColor;
    float open = 1.;
#ifdef EYE_IRIS_MAP
    vec4 t = textureGrad(eyeIrisMap, vec2(uv.x, clamp(uv.y, 0.002, 0.998)), dx, dy);
    c *= t.rgb;
    open = t.a * t.a;
#endif
    c *= mix(1., open, 0.45) * (1. - eyeLook.y * smoothstep(4.2, 5.45, uv.z));
    return mix(vec3(0.0015), c, smoothstep(-0.5 * pixel - 0.03, 0.5 * pixel + 0.03, uv.z - eyeLook.x));
}
vec3 eyeColor(out vec3 surface, out vec3 below) {
    vec3 p = vEyePosition, dir = normalize(p - vEyeCamera);
    float pixel = max(length(dFdx(p)), length(dFdy(p)));
    surface = eyeSurface(p);
    float r = length(p.xy);
    float iris = p.z > 0. ? 1. - smoothstep(-0.5, 0.5, (r - EYE_IRIS) / max(eyeLook.w, pixel)) : 0.;
    float way = EYE_R * acos(clamp(p.z / length(p), -1., 1.));
    vec3 white = eyeScleraColor;
    float k = min(pixel / 36., 0.1);
#ifdef EYE_SCLERA_MAP
    white *= textureGrad(eyeScleraMap, normalize(p.xy + 1e-5) * way / 36. + 0.5, vec2(k, 0.), vec2(0., k)).rgb;
#endif
    // thin and grey where the white starts
    white *= mix(vec3(0.52, 0.52, 0.53), vec3(1.), smoothstep(5.5, 7.6, way));
    below = normalize(p);
    if (iris <= 0.) return white;
    vec3 irisNormal;
    vec3 c = eyeIris(p, surface, dir, pixel, irisNormal);
    below = normalize(mix(below, irisNormal, iris));
    return mix(white, c, iris);
}
