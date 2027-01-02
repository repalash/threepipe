// The GGX (Trowbridge-Reitz) refraction lobe of rough glass: the sampling of the real-time and the accumulated sampled
// glass (TransmissionPlugin), and the density the ray reuse of TransmissionRayDenoiser weights the rays of the
// neighbours by. Its mirror for the tests is transmissionBtdf.ts.
//
// As EEVEE (Blender), the light crosses one sampled rough interface: the first refraction of thick glass goes along
// the dominant direction of its lobe (transmissionDominantDirection), the exit refraction is sampled. The visible
// normals are sampled with spherical caps (Dupuy and Benyoub, "Sampling Visible GGX Normals with Spherical Caps", HPG
// 2023), the density of the refracted direction is the density of the visible normal (Heitz, "Sampling the GGX
// Distribution of Visible Normals", JCGT 2018) times the Jacobian of the refraction (Walter et al., "Microfacet Models
// for Refraction through Rough Surfaces", EGSR 2007, eq. 17).
//
// Directions point away from the surface: v towards the side the light goes to (the viewer's side of the interface),
// l to the side it comes from; n is on v's side. eta is the ratio of GLSL refract: the index on v's side over the one on
// l's side, so l = refract(-v, h, eta) (the inverse path of the light, as a ray traced from the viewer).

#ifndef TRANSMISSION_BTDF
#define TRANSMISSION_BTDF

// GGX normal distribution D(h), alpha a
float transmissionGgxD(const in float NoH, const in float a) {
    float a2 = a * a;
    float d = NoH * NoH * (a2 - 1.) + 1.;
    return a2 / (3.14159265359 * d * d);
}

// Smith masking G1 of the GGX distribution for a direction at cosine NoX to n
float transmissionGgxG1(const in float NoX, const in float a) {
    float c2 = max(NoX * NoX, 1e-8);
    return 2. / (1. + sqrt(1. + a * a * (1. / c2 - 1.)));
}

// An orthonormal frame around n whose x axis is the part of v along the surface (any, when v is along n)
void transmissionTangentFrame(const in vec3 n, const in vec3 v, out vec3 tx, out vec3 ty) {
    vec3 t = v - n * dot(n, v);
    float l2 = dot(t, t);
    if (l2 < 1e-10) {
        t = cross(abs(n.z) < 0.999 ? vec3(0., 0., 1.) : vec3(1., 0., 0.), n);
        l2 = dot(t, t);
    }
    tx = t * inversesqrt(l2);
    ty = cross(n, tx);
}

// The share of the visible normals the sampling leaves out at grazing angles, as EEVEE (its ray generation): the
// uniform number of the spherical cap is mapped to [TRANSMISSION_VNDF_BIAS, 1], fewer rare grazing samples (noise).
// The density is not corrected for it (EEVEE neither): a small bias, darker at grazing angles.
#ifndef TRANSMISSION_VNDF_BIAS
#define TRANSMISSION_VNDF_BIAS 0.08
#endif

// A visible GGX normal for v (on n's side), from the uniform numbers u in [0, 1)
vec3 transmissionSampleVndf(const in vec3 v, const in vec3 n, const in float a, const in vec2 u) {
    vec3 tx, ty;
    transmissionTangentFrame(n, v, tx, ty);
    // v in the frame, stretched to the hemisphere configuration of the GGX distribution
    vec3 vh = normalize(vec3(a * dot(v, tx), a * dot(v, ty), dot(v, n)));
    // a point on the spherical cap of the directions below vh's horizon, plus vh: a visible normal of the hemisphere
    float phi = 6.28318530718 * u.x;
    float z = mix(-vh.z, 1., 1. - (1. - TRANSMISSION_VNDF_BIAS) * u.y);
    float s = sqrt(clamp(1. - z * z, 0., 1.));
    vec3 h = vec3(s * cos(phi), s * sin(phi), z) + vh;
    // back to the GGX configuration
    vec3 hl = normalize(vec3(a * h.x, a * h.y, max(0., h.z)));
    return tx * hl.x + ty * hl.y + n * hl.z;
}

// The density (per solid angle) of the direction l refracted through visible normals of v sampled as above (without
// the bias). 0 when l is not a refraction of v through a normal of the lobe (same side, or beyond the critical angle).
float transmissionRefractionPdf(const in vec3 v, const in vec3 n, const in vec3 l, const in float a, const in float eta) {
    float NoV = dot(n, v);
    if (NoV <= 0. || dot(n, l) >= 0.) return 0.;
    // the half vector of a refraction (Walter eq. 16, over the index on l's side), turned to v's side
    vec3 h = -(eta * v + l);
    float h2 = dot(h, h);
    if (h2 < 1e-12) return 0.;
    h *= inversesqrt(h2);
    if (dot(h, n) < 0.) h = -h;
    float VoH = dot(v, h), LoH = dot(l, h);
    if (VoH <= 0. || LoH >= 0.) return 0.;
    // the visible normal density, D_v(h) = G1(v) max(0, v.h) D(h) / (n.v)
    float pdfH = transmissionGgxG1(NoV, a) * VoH * transmissionGgxD(max(dot(n, h), 1e-8), a) / NoV;
    // |dh / dl| of the refraction (Walter eq. 17, over the squared index on l's side)
    float denom = eta * VoH + LoH;
    return pdfH * abs(LoH) / max(denom * denom, 1e-12);
}

// EEVEE's perceived roughness of a refraction: how blurry it looks against a reflection of the same roughness (a fit)
float transmissionPerceivedRoughness(const in float roughness, const in float ior) {
    return roughness * sqrt(ior > 1. ? 1. - 1. / ior : clamp(1. - ior, 0., 1.) * 0.64);
}

// EEVEE's dominant direction of one rough refraction from v (towards the viewer) into the glass of index ratio eta (the
// ratio of GLSL refract, outside over inside): the smooth refraction, turned towards -n as the roughness grows (a fit)
vec3 transmissionDominantDirection(const in vec3 n, const in vec3 v, const in float eta, const in float perceivedRoughness) {
    float m = perceivedRoughness * perceivedRoughness;
    vec3 r = refract(-v, n, eta);
    if (dot(r, r) < 1e-8) return -n;
    float smoothness = 1. - m;
    return normalize(mix(-n, r, smoothness * (sqrt(smoothness) + m)));
}

// Octahedral packing of a unit vector in two numbers in [-1, 1] (Cigolle et al., "A Survey of Efficient Representations
// for Independent Unit Vectors", JCGT 2014)
vec2 transmissionOctEncode(const in vec3 d) {
    vec3 p = d / (abs(d.x) + abs(d.y) + abs(d.z));
    if (p.z >= 0.) return p.xy;
    return (1. - abs(p.yx)) * vec2(p.x >= 0. ? 1. : -1., p.y >= 0. ? 1. : -1.);
}

vec3 transmissionOctDecode(const in vec2 e) {
    vec3 d = vec3(e, 1. - abs(e.x) - abs(e.y));
    float t = max(-d.z, 0.);
    d.x += d.x >= 0. ? -t : t;
    d.y += d.y >= 0. ? -t : t;
    return normalize(d);
}

#endif
