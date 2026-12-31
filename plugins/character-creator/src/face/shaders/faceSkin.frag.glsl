// The skin of one person: the maps of two ages mixed, then what differs from person to person.
// With FACE_CHART the mesh is drawn in its UV space, so noise runs over the face without seams. Lengths in mm.
uniform sampler2D tA;
uniform sampler2D tB;
uniform float age; // share of B
#ifdef FACE_CHART
uniform vec3 seed;
uniform vec4 tone; // melanin, blood, unevenness of melanin, unevenness of blood
uniform vec4 marks; // freckles, spots of age, blemishes, evenness: how much of the marks of the maps is taken away
uniform float oil;
uniform vec3 relief; // depth of the wrinkles of the maps, size of the pores, share of pores that are made here
uniform sampler2D tOwn; // a picture of the skin that someone brought
uniform vec4 own; // how much of it, relief that is made from it, 1 for a picture with the face upright, size of a texel
uniform vec3 more; // lips, shadow of a shaved beard, share of mirrored detail
uniform vec4 moles[24]; // place, radius
uniform vec3 places[7]; // nose, chin, forehead, cheeks, ears
uniform vec3 eyes[2];
uniform vec3 mouth;
#endif
varying vec2 vFaceUv;
varying vec3 vPlace;
varying vec4 vPlaces;
varying vec4 vFolds;
uniform float folds; // 1: this person has folds of their own

vec4 maps(const in vec2 p) { return mix(texture2D(tA, p), texture2D(tB, p), age); }
vec4 mapsLod(const in vec2 p, const in float l) { return mix(textureLod(tA, p, l), textureLod(tB, p, l), age); }

#ifdef FACE_CHART
// Dave Hoskins, hash without sine (MIT)
vec4 hash43(const in vec3 q) {
    vec4 p = fract(vec4(q.xyzx) * vec4(.1031, .1030, .0973, .1099));
    p += dot(p, p.wzxy + 33.33);
    return fract((p.xxyz + p.yzzw) * p.zywx);
}
float noise(const in vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6. - 15.) + 10.);
    float r = 0.;
    for (int k = 0; k < 8; k++) {
        vec3 o = vec3(k & 1, k >> 1 & 1, k >> 2 & 1), w = mix(1. - f, f, o);
        r += w.x * w.y * w.z * hash43(i + o + 512.).x;
    }
    return 2. * r - 1.;
}
float clouds(const in vec3 p) { return noise(p) * 0.57 + noise(p * 2.03 + 7.7) * 0.28 + noise(p * 4.11 + 3.1) * 0.15; }
// spots of random size in random places: `chance` of one in each cell, sizes in cells
float spots(const in vec3 p, const in float chance, const in float small, const in float large) {
    vec3 i = floor(p), f = fract(p);
    // outside of the loop: shaders take long to compile else
    float r = 0., edge = 0.18 * noise(p * 5. / large);
    for (int k = 0; k < 27; k++) {
        vec3 o = vec3(k % 3 - 1, k / 3 % 3 - 1, k / 9 - 1);
        vec4 h = hash43(i + o + 512.);
        if (h.w > chance) continue;
        float s = h.w / max(chance, 1e-4), radius = mix(small, large, s * s);
        vec3 d = o + h.xyz - f;
        r = max(r, (0.45 + 0.55 * fract(h.w * 971.)) * (1. - smoothstep(0.55 * radius, radius, length(d) + radius * edge)));
    }
    return r;
}
// Cells in space that the skin cuts through: full in the middle, with narrow grooves between them. Where the map is stretched they are not.
// This and `pits` are hucre3 and kulakGoz of src/doku/harita.wgsl in "nobody" by Ediz Ege Mercan (MIT, see NOTICE)
float cells(const in vec3 p) {
    vec3 i = floor(p), f = fract(p);
    float d1 = 9., d2 = 9., id = 0.;
    for (int k = 0; k < 27; k++) {
        vec3 o = vec3(k % 3, k / 3 % 3, k / 9) - 1.;
        vec4 g = hash43(i + o + 512.);
        vec3 r = o + 0.08 + 0.84 * g.xyz - f;
        float e = dot(r, r);
        if (e < d1) { d2 = d1; d1 = e; id = g.w; } else d2 = min(d2, e);
    }
    return (0.35 + 0.65 * id) * (1. - exp(-4. * (sqrt(d2) - sqrt(d1)))) - 0.38;
}
// points in space, `apart` mm from each other: the farther from the skin one is, the smaller its pit
float pits(const in vec3 place, const in float apart) {
    vec3 p = place / apart, i = floor(p), f = fract(p);
    float r = 0.;
    for (int k = 0; k < 27; k++) {
        vec3 o = vec3(k % 3, k / 3 % 3, k / 9) - 1.;
        vec4 g = hash43(i + o + 512.);
        r = max(r, 1. - smoothstep(0.1, 0.2 + 0.16 * g.w, length(o + g.xyz - f) * apart));
    }
    return r;
}
// height of the pores and of the fine net between them, mm. Larger on nose and cheeks, none on lips and lids
float poreHeight(const in vec3 place) {
    float nose = exp(-0.5 * pow(length(vPlace - places[0]) / 14., 2.)), cheeks = exp(-0.5 * pow(length(vPlace - places[3]) / 24., 2.)) + exp(-0.5 * pow(length(vPlace - places[4]) / 24., 2.));
    float size = relief.y * (0.8 + 0.25 * cheeks + 0.1 * nose), here = (1. - vPlaces.x) * smoothstep(13., 24., min(length(vPlace - eyes[0]), length(vPlace - eyes[1])));
    float much = 0.55 + 0.9 * smoothstep(-0.35, 0.4, noise(place / 7.));
    return here * size * much * (0.055 * cells(place / (0.95 * size)) + 0.03 * cells(place / (0.55 * size) + 3.7) - 0.075 * (0.5 + 0.5 * cheeks + 0.6 * nose) * pits(place / size, 1.15));
}
vec3 ownColor(const in vec2 p, const in float l) { return textureLod(tOwn, own.z > 0.5 ? vec2(p.x, 1. - p.y) : p, l).rgb; }
// dark places of the picture are deep: pores, creases. Only what is small, as the large ones are colour
float ownHeight(const in vec2 p) {
    const vec3 w = vec3(0.3, 0.5, 0.2); // moles and redness are in blue and red, relief is in all
    return log(max(dot(ownColor(p, 0.), w), 0.02)) - log(max(dot(ownColor(p, 4.5), w), 0.02));
}
float near(const in vec3 a, const in float r) { float d = length(vPlace - a) / r; return exp(-0.5 * d * d); }
// where the detail of the other side of the face can stand in: not where there is a shape that must fit
float swapped() {
    if (folds > 0.5) return vFolds.w;
    float free = smoothstep(26., 36., min(length(vPlace - eyes[0]), length(vPlace - eyes[1]))) * smoothstep(30., 38., length(vPlace - mouth)) *
        smoothstep(20., 28., length(vPlace - places[0])) * smoothstep(26., 36., min(length(vPlace - places[5]), length(vPlace - places[6])));
    return more.z * free * smoothstep(-0.12, 0.12, noise(vPlace / 38. + seed));
}
float mole(out float height) {
    float r = 0., edge = 0.12 * noise(vPlace * 2.);
    height = 0.;
    for (int k = 0; k < 24; k++) {
        if (moles[k].w <= 0.) continue;
        float d = length(vPlace - moles[k].xyz) / moles[k].w;
        if (d > 1.5) continue;
        d += edge;
        r = max(r, 1. - smoothstep(0.65, 1.05, d));
        height += 0.22 * moles[k].w * pow(max(0., 1. - d * d), 2.);
    }
    return r;
}
#endif

void main() {
#ifdef FACE_COLOR
    #ifndef FACE_CHART
    vec3 c = maps(vFaceUv).rgb;
    #else
    vec2 at = vFaceUv + vFolds.xy;
    vec3 c = maps(at).rgb;
    float lips = vPlaces.x, skin = 1. - lips, height;
    vec3 low = mapsLod(at, 5.).rgb;
    vec2 other = vec2(1. - at.x, at.y);
    float s = swapped();
    // the blotches and the pores apart from the colour around them
    vec3 detail = c / max(low, 1e-3);
    if (s > 0.) detail = mix(detail, maps(other).rgb / max(mapsLod(other, 5.).rgb, 1e-3), s);
    vec3 wide = mapsLod(vFaceUv, 7.5).rgb;
    c = mix(low, wide, 0.8 * marks.w * skin * smoothstep(16., 26., min(length(vPlace - eyes[0]), length(vPlace - eyes[1])))) * pow(detail, vec3(1. - 0.75 * marks.w * skin));

    if (own.x > 0.) c = mix(c, ownColor(vFaceUv, 0.), own.x);
    vec3 p = vPlace + seed * 97.;
    float cheeks = near(places[3], 24.) + near(places[4], 24.), nose = near(places[0], 13.), ears = near(places[5], 30.) + near(places[6], 30.);
    // melanin: the tone, soft patches, more on the forehead and around the eyes and the mouth
    float melanin = tone.x * (1. - 0.45 * lips);
    float around = near(eyes[0], 15.) + near(eyes[1], 15.) + 0.6 * near(mouth, 24.) + 0.5 * near(places[2], 32.);
    melanin += tone.z * skin * (0.22 * clouds(p / 26.) + 0.16 * around);
    if (marks.x > 0.) {
        float where = clamp(0.25 + cheeks + 1.1 * nose + 0.5 * near(places[2], 34.), 0., 1.4) * (0.75 + 0.6 * clouds(p / 15.)) * skin;
        melanin += min(1.6, 0.4 + marks.x) * 0.55 * max(spots(p / 3.1, clamp(0.5 * marks.x * where, 0., 0.85), 0.1, 0.34), 0.8 * spots(p.yzx / 1.9, clamp(0.45 * marks.x * where, 0., 0.8), 0.12, 0.3));
    }
    if (marks.y > 0.) melanin += 0.5 * skin * marks.y * spots(p / 11., clamp(0.32 * marks.y * (1. + clouds(p / 40.)), 0., 0.7), 0.08, 0.42);
    melanin += 1.5 * mole(height);
    // blood: cheeks, nose, ears, chin, lips, in blotches
    float blood = tone.y * (0.18 + 0.62 * cheeks + 0.75 * nose + 0.55 * ears + 0.3 * near(places[1], 14.)) * (1. + 0.7 * clouds(p / 7.)) * skin + 0.75 * more.x * lips;
    blood += tone.w * skin * 0.3 * clouds(p.zxy / 9. + 5.);
    if (marks.z > 0.) blood += 1.1 * marks.z * skin * spots(p.zxy / 13., 0.2 * marks.z, 0.05, 0.2);
    // hairs in the skin, a shaved beard: grey blue
    float shaved = more.y * vPlaces.y * (0.72 + 0.5 * spots(p / 1.1, 0.7, 0.12, 0.3)) * skin;
    c *= exp(-melanin * vec3(1., 1.12, 1.25) - blood * vec3(0.1, 0.95, 0.72) - shaved * vec3(0.62, 0.5, 0.4));
    #endif
    gl_FragColor = vec4(c, 1.);
#elif defined(FACE_NORMAL)
    #ifndef FACE_CHART
    vec3 n = maps(vFaceUv).xyz * 2. - 1.;
    #else
    vec2 at = vFaceUv + vFolds.xy;
    vec3 n = maps(at).xyz * 2. - 1.;
    float s = swapped(), height;
    if (s > 0.) {
        // only the fine relief changes sides
        vec2 other = vec2(1. - at.x, at.y);
        vec2 mine = mapsLod(at, 4.).xy * 2. - 1., its = (maps(other).xy - mapsLod(other, 4.).xy) * 2. * vec2(-1., 1.);
        n.xy = mix(n.xy, mine + its, s);
    }
    // the pores of the maps are those of one man: here most of them are other ones
    vec2 fold = mapsLod(at, 3.2).xy * 2. - 1.;
    float mine = relief.z * (1. - vPlaces.x) * smoothstep(13., 24., min(length(vPlace - eyes[0]), length(vPlace - eyes[1])));
    n.xy = relief.x * mix(1., 2. * vFolds.z, folds) * (fold + (n.xy - fold) * (1. - mine));
    float pores = poreHeight(vPlace + seed * 97.);
    if (own.x > 0.) {
        float e = own.w;
        vec2 slope = vec2(ownHeight(vFaceUv + vec2(e, 0.)) - ownHeight(vFaceUv - vec2(e, 0.)), ownHeight(vFaceUv + vec2(0., e)) - ownHeight(vFaceUv - vec2(0., e)));
        // folds stay, the pores of the maps make room
        n.xy = mix(n.xy, mapsLod(at, 3.5).xy * 2. - 1., 0.8 * own.x * min(own.y, 1.));
        n.xy -= clamp(0.55 * own.y * own.x * slope, -0.5, 0.5);
    }
    mole(height);
    height += pores * relief.z * (1. - 0.8 * own.x * min(own.y, 1.));
    vec2 px = vec2(length(dFdx(vPlace)), length(dFdy(vPlace)));
    n.xy -= vec2(dFdx(height), dFdy(height)) / max(px, vec2(1e-3)) * 0.8;
    #endif
    gl_FragColor = vec4(normalize(n) * 0.5 + 0.5, 1.);
#else
    gl_FragColor = maps(vFaceUv);
    #ifdef FACE_CHART
    // oil: a stronger and sharper highlight on the nose, less on the forehead and the chin
    float greasy = oil * clamp(near(places[0], 12.) + 0.35 * near(places[2], 26.) + 0.3 * near(places[1], 10.), 0., 1.) * (1. + 0.35 * clouds(vPlace / 5. + seed * 7.)) * (1. - vPlaces.x);
    #ifdef FACE_DETAIL
    gl_FragColor.a = min(1., gl_FragColor.a * (1. + 1.1 * greasy));
    gl_FragColor.b *= 1. - 0.45 * greasy;
    #else
    gl_FragColor.rgb *= 1. - 0.3 * greasy;
    #endif
    #endif
#endif
}
