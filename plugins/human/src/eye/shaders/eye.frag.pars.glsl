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
#ifdef EYE_LIDS
uniform vec2 eyeLids[EYE_LIDS]; // height of the upper and the lower lid where they touch the eye, mm, from -13 to 13
uniform mat3 eyeTurn; // from the eye, that turns, to the head
uniform float eyeLidShadow;
#endif
float eyeGlint = 1.; // share of the mirrored light that the lids and lashes let through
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
#ifdef EYE_LIDS
float eyeHash(const in float x) { return fract(sin(x * 91.7) * 43758.5453); }
// both lids at x, and between them: a smooth curve through the columns
vec2 eyeLidsAt(const in float x) {
    float t = clamp((x / 13. * 0.5 + 0.5) * float(EYE_LIDS - 1), 1., float(EYE_LIDS) - 2.001), f = fract(t);
    int i = int(t);
    vec2 a = eyeLids[i - 1], b = eyeLids[i], c = eyeLids[i + 1], d = eyeLids[min(i + 2, EYE_LIDS - 1)];
    return b + 0.5 * f * (c - a + f * (2. * a - 5. * b + 4. * c - d + f * (3. * (b - c) + d - a)));
}
// p: on the surface of the eye, in the axes of the head, mm
void eyeUnderLids(const in vec3 p, const in float pixel, const in float iris, inout vec3 color, inout vec3 surface, inout vec3 below) {
    vec2 l = eyeLidsAt(p.x);
    float up = max(l.x - p.y, 0.), low = max(p.y - l.y, 0.), high = smoothstep(0.3, 5.5, l.x - l.y);
    // the lid and the lashes stand in front of the ball: dark at the edge, and a wide soft shadow. Skin lets red light through
    float shade = (1. - 0.72 * exp(-up / 1.1)) * (1. - 0.5 * exp(-up / 4.2)) * (1. - 0.45 * exp(-low / 0.45)) * mix(0.42, 1., high);
    vec3 s = pow(vec3(shade), vec3(0.82, 1.06, 1.1));
    // the white is pink where the skin of the lids goes on on it
    float skin = (1. - iris) * max(max(exp(-up / 1.3), exp(-low / 1.1)), 1. - high);
    color *= mix(vec3(1.), s, eyeLidShadow);
    color = mix(color, color * vec3(1.05, 0.66, 0.58), 0.75 * skin * eyeLidShadow);
    // beside the iris the skin on the white goes on flat into the corners, and does not turn away with the ball
    below = normalize(mix(below, vec3(0., 0., 1.) * eyeTurn, 0.75 * smoothstep(5.5, 10.5, abs(p.x))));
    // what is above is mirrored only below the lid: lashes cut stripes into it
    float x = p.x * 2.3, k = floor(x), lash = mix(eyeHash(k), eyeHash(k + 1.), smoothstep(0., 1., fract(x)));
    eyeGlint = smoothstep(0.3, 0.8, (up - 1.7 * lash * lash) / 1.2) * mix(0.3, 1., iris);
    // the tears on the lower lid: a line that is bent up to the light
    float wide = max(0.13, 0.5 * pixel), line = exp(-pow((low - 0.12) / wide, 2.)) * min(1., 0.2 / wide) * high;
    vec3 bent = normalize(vec3(0.25 * surface.x, 0.62, 0.78));
    surface = normalize(mix(surface, bent * eyeTurn, 0.85 * line));
    eyeGlint = mix(eyeGlint, 0.9, line);
}
#endif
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
    vec3 c = white;
    if (iris > 0.) {
        vec3 irisNormal;
        c = mix(white, eyeIris(p, surface, dir, pixel, irisNormal), iris);
        below = normalize(mix(below, irisNormal, iris));
    }
#ifdef EYE_LIDS
    eyeUnderLids(eyeTurn * p, pixel, iris, c, surface, below);
#endif
    return c;
}
