import {Color, type IMaterial, type MaterialExtension, type Texture, Vector3, Vector4} from 'threepipe'

import {YEAR, YEAR_GLSL} from '../motion/year.js'

// The look lab's shading: one material extension on every material of the scene, each ingredient of the look a uniform
// from 0 (off: the material as it was) to 1. It works on the light's terms, not on the picture: the shade is what the
// sun's direct light leaves dark, so the violet goes there and a sunlit white stays white.
//
// What a surface is (KIND) picks its part: greens turn blue-green in shade and a little yellow in the sun, pale walls
// and paving go near white, the rest take one clean colour with soft patches in place of their photographed texture.

export const KIND = {plain: 0, green: 1, leaf: 2, plaster: 3, paving: 4, painted: 5, flower: 6, water: 7, figure: 8, thatch: 9, ground: 10, glass: 11, tuft: 12, rock: 13} as const
export interface Surface {
    kind: number
    /** the clean colour the surface simplifies to (sRGB) */
    clean?: string
    /** the pure colour it takes as an accent (sRGB) */
    accent?: string
    /** a green's own three (sRGB): deep, sunny, in the shade (the look's when not given) */
    greens?: [string, string, string]
    /** a green's usual luminance (linear): its lights and darks are kept round the look's green */
    ref?: number
    /** metres one repeat of the surface's texture covers (thatch: its strokes and courses are laid in metres) */
    span?: number
    /** the way up the slope in the texture's coordinates (thatch; default [0, 1], from 0 at the eave: with it given, any start) */
    up?: [number, number]
    /** the bank's line on the world's z, for water: the pale water is along it (none: open water) */
    shore?: number
    /** rock that brings its own beds and cracks: only broken and grown over, not drawn on */
    plain?: boolean
}

/** The ingredients' strengths, shared by every material */
export const STRENGTH = {
    shade: {value: 0}, whites: {value: 0}, greens: {value: 0}, simple: {value: 0}, accents: {value: 0},
}
/** The sun's radiance (luminance), so a pixel knows how much of it reaches it */
export const SUN = {value: 1}

/** The water of a land, for all that lies under it (one land at a time: field/field.ts sets it). What is under water loses its
 *  colour by how much of it one looks through, red first; the light plays on it in nets. So a stone is seen as deep as it lies */
export const UNDER = {
    /** the water's level at each place (−99: none), the square that covers: its corner and side; whether there is any */
    labLevels: {value: null as Texture | null}, labLevelsAt: {value: new Vector4(0, 0, 1, 0)},
    /** what it takes on: where it is shallow, where it is deep */
    labUnderPale: {value: new Color('#5fc3bd')}, labUnderDeep: {value: new Color('#0d4a72')},
    /** how far down one sees (metres), the time (seconds) */
    labUnderClear: {value: 3}, labTime: {value: 0},
    labSunDir: {value: new Vector3(0, 1, 0)},
    /** the sky it mirrors, low over the horizon and high above (field/sky.ts: by the hour) */
    /** the air between: it begins so far off (metres), so far on nearly two thirds are gone, and how much at most (0: clear); what colour it has: the sky's at the horizon, and about the sun (field/sky.ts) */
    labHaze: {value: new Vector3()}, labHazeLow: {value: new Color(0.62, 0.78, 0.94)}, labHazeGlow: {value: new Color(1, 0.94, 0.8)},
    labSkyLow: {value: new Color(0.62, 0.78, 0.94)}, labSkyHigh: {value: new Color(0.20, 0.42, 0.82)},
}

/** What the look's shading takes from a ground or a water that has more to say than a colour: declared once in a shader,
 *  by the look or by the material's own snippets, whichever comes first (view/terrain.ts, field/, items/) */
export const GIVEN = /* glsl */`
#ifndef LAB_GIVEN
#define LAB_GIVEN
// (what a material's own shader may say first: view/terrain.ts)
float labGrass = 0.0; vec3 labBare = vec3(-1.0); float labDepth = -1.0; float labFoam = 0.0; float labClearWater = 0.0; vec3 labWave = vec3(0.0, 1.0, 0.0); float labSea = 0.0; float labSeaTime = 0.0; float labSwell = 0.0; vec4 labFlow = vec4(0.0); float labSand = 0.0; float labStony = 1.0; vec3 labSandLike = vec3(1.0); float labSandWet = 0.0; float labSandTide = 99.0; vec3 labSandy = vec3(0.0); float labWet = 0.0; vec3 labWaterDeep = vec3(0.030, 0.140, 0.270); vec3 labWaterPale = vec3(0.150, 0.430, 0.460);
#endif
`
const PARS = YEAR_GLSL + /* glsl */`
// (the texture's tones and the colour at a corner, by names: stuff.ts has both from elsewhere)
#ifndef LAB_STUFF
#ifdef USE_MAP
#define LAB_MAPPED true
#define LAB_UV vMapUv
#define LAB_LIGHT(b) dot(texture2D(map, vMapUv, b).rgb, LAB_LUMA)
#endif
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
#define LAB_COLOUR vColor.rgb
#endif
#endif
uniform sampler2D labPools; uniform vec4 labPoolsAt;
uniform float labShade;
uniform float labWhites;
uniform float labGreens;
uniform float labSimple;
uniform float labAccents;
uniform float labSun;
#define LAB_SHINES smoothstep(0.0, 0.7, labSun)
uniform float labRef;
uniform float labSpan;
uniform vec3 labUp;
uniform float labShore, labPlain;
uniform vec3 labClean;
uniform vec3 labAccent;
uniform vec3 labDeep;
uniform vec3 labSunny;
uniform vec3 labCool;
const vec3 LAB_LUMA = vec3(0.2126, 0.7152, 0.0722);
${GIVEN}// (from far off a meadow's small patches would be camouflage: 1 broad slow tones in their place; field/grass.ts)
float labBroad = 0.0;
float labHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float labNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(labHash(i), labHash(i + vec2(1.0, 0.0)), u.x), mix(labHash(i + vec2(0.0, 1.0)), labHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
/* a detail's lights and darks as four painted tones: the noise between them goes, the edges between them stay */
float labTones(float d) {
    float n = clamp((d - 0.5) / 1.1, 0.0, 0.999) * 4.0, f = floor(n);
    return 0.5 + 1.1 * (f + smoothstep(0.25, 0.75, n - f)) / 4.0;
}
uniform sampler2D labLevels; uniform vec4 labLevelsAt; uniform vec3 labUnderPale, labUnderDeep; uniform float labUnderClear, labTime; uniform vec3 labSunDir, labSkyLow, labSkyHigh;
uniform vec3 labHaze, labHazeLow, labHazeGlow;
/* a colour seen through so much water (metres straight down), looked at so steeply (1: from above): red goes first, then
   green; what is lost is made up by the water's own colour, pale where it is shallow, deep where it is deep */
vec3 labThrough(vec3 c, float down, float steep) {
    float bent = sqrt(1.0 - (1.0 - steep * steep) / 1.78), way = down * (1.0 / bent + 1.0) * 0.5;
    vec3 left = exp(-way / labUnderClear * vec3(2.6, 0.95, 0.72));
    vec3 body = mix(labUnderPale, labUnderDeep, 1.0 - exp(-way / labUnderClear * 0.75));
    return c * left + body * (1.0 - left);
}
/* a water's surface at a place, as heights: long low waves with shorter ones over them, all moving the way it goes (+y) */
float labSurface(vec2 p, float t, float fine) {
    float w = labNoise(vec2(p.x * 0.20, p.y * 0.52 - t * 0.34) + 0.8 * labNoise(p * 0.13)) * 0.60;
    w += labNoise(vec2(p.x * 0.62 + 5.0 + t * 0.07, p.y * 1.35 - t * 0.78)) * 0.26;
    return w + fine * (labNoise(vec2(p.x * 1.9 - t * 0.16, p.y * 3.3 - t * 1.25) + 11.0) * 0.105 + labNoise(p * vec2(5.1, 6.7) + vec2(t * 0.5, -t * 1.9)) * 0.036);
}
/* which way it slopes there: along x and y */
vec2 labSlopes(vec2 p, float t, float fine) {
    float e = 0.10, h = labSurface(p, t, fine);
    return vec2(labSurface(p + vec2(e, 0.0), t, fine) - h, labSurface(p + vec2(0.0, e), t, fine) - h) / e;
}
/* the net of light on a bottom: where waves gather the sun. Two of them, moving over each other */
float labNet(vec2 p, float t) {
    vec2 q = p + 0.35 * vec2(labNoise(p * 0.9 + t * 0.23), labNoise(p * 0.9 + 9.0 - t * 0.19));
    float a = 1.0 - abs(2.0 * labNoise(q * 1.25 + vec2(t * 0.21, t * 0.13)) - 1.0), b = 1.0 - abs(2.0 * labNoise(q * 1.7 + vec2(-t * 0.17, t * 0.24) + 17.0) - 1.0);
    return pow(max(0.0, min(a, b)), 5.0) * 1.6 + 0.35 * pow(a * b, 4.0);
}
/* sand: large quiet patches that change their hue slowly (ochre, rose, pale, lilac where it lies low), long streaks as the wind
   draws them, and in a few places a dry crust, cracked. at: metres; pixel: how many of them one dot covers; up: 1 where it lies level */
vec3 labSandAt(vec2 at, vec3 sand, float pixel, float up) {
    vec2 w = vec2(dot(at, vec2(0.6, -0.8)), dot(at, vec2(0.8, 0.6)));
    vec2 bent = vec2(w.x / 11.0, w.y / 6.5) + 1.1 * vec2(labNoise(at / 9.0 + 3.0), labNoise(at / 9.0 + 17.0));
    float a = labNoise(bent), b = labNoise(bent * 1.7 + 31.0), c = labNoise(bent * 0.8 + 57.0);
    // (a patch ends in the wind's strokes, not in a mist)
    float ragged = 0.20 * (labNoise(vec2(w.x * 0.45, w.y * 5.0 + labNoise(at * 0.5) * 2.0)) - 0.5) + 0.10 * (labNoise(vec2(w.x * 1.2, w.y * 15.0)) - 0.5);
    vec3 tint = vec3(1.0);
    float slide = (1.0 - smoothstep(0.86, 0.94, up)) * (1.0 - labSandWet);
    tint = mix(tint, vec3(0.99, 0.88, 0.66), smoothstep(0.46, 0.66, a + ragged));
    tint = mix(tint, vec3(0.94, 0.77, 0.84), 0.9 * smoothstep(0.52, 0.70, b + ragged));
    tint = mix(tint, vec3(1.07, 1.13, 1.28), 0.8 * smoothstep(0.56, 0.72, c + ragged));
    tint = mix(tint, vec3(0.80, 0.74, 1.00), 0.6 * smoothstep(0.58, 0.74, labNoise(bent * 1.3 + 83.0) + ragged));
    tint = mix(vec3(1.0), tint, labSandLike.x);
    // the streaks: long along the wind, at three widths, each in its own places
    float s1 = labNoise(vec2(w.x * 0.28, w.y * 2.6 + labNoise(at * 0.35) * 2.0)), s2 = labNoise(vec2(w.x * 0.7 + 9.0, w.y * 8.0 + labNoise(at * 0.6) * 3.0)), s3 = labNoise(vec2(w.x * 1.6, w.y * 24.0));
    float streak = 0.55 * labTones(0.5 + s1) + 0.30 * labTones(0.5 + s2) * (1.0 - smoothstep(0.03, 0.10, pixel)) + 0.15 * (0.6 + s3);
    float where = 0.45 + 0.55 * smoothstep(0.3, 0.7, labNoise(at / 5.0 + 41.0));
    where *= labSandLike.y * (1.0 - labSandWet);
    vec3 lit = sand * tint * (1.0 + 0.55 * where * (1.0 - slide) * (streak - 1.0));
    // down a dune's lee it slides in tongues, each a little paler or darker than the next
    if (slide > 0.0) lit *= mix(vec3(1.0), vec3(1.16, 1.02, 1.30), slide);
    if (slide > 0.0) lit *= 1.0 + slide * 0.16 * (labTones(labNoise(vec2(w.x * 1.6 + labNoise(at * 0.8), w.y * 0.35))) - 1.0 + 0.5 * (labNoise(vec2(w.x * 5.0, w.y * 0.8)) - 0.5));
    // the crust: cells as wide as a hand is long, dark thin cracks between them
    float dry = smoothstep(0.70, 0.80, labNoise(at / 6.0 + 71.0) * 0.8 + 0.2 * labNoise(at * 1.3)) * (1.0 - smoothstep(0.010, 0.030, pixel));
    dry *= labSandLike.z;
    if (dry > 0.0) {
        vec2 g = at * 2.6 + 0.5 * vec2(labNoise(at * 3.0), labNoise(at * 3.0 + 9.0)), i = floor(g), f = fract(g);
        float near = 9.0, next = 9.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 o = vec2(float(x), float(y)), h = o + 0.15 + 0.7 * vec2(labHash(i + o), labHash(i + o + 57.0)) - f;
            float d = dot(h, h);
            if (d < near) { next = near; near = d; } else if (d < next) next = d;
        }
        float gap = sqrt(next) - sqrt(near);
        lit = mix(lit, lit * vec3(1.06, 1.05, 1.08), dry * 0.6);
        lit = mix(lit, lit * vec3(0.52, 0.40, 0.46), dry * (1.0 - smoothstep(0.02, 0.055 + pixel * 2.0, gap)));
    }
    // wet: darker and cooler, the sky in it where the last wave ran; above it the tide's lines, thin, broken, one under the other
    if (labSandTide < 50.0) {
        lit = mix(lit, lit * vec3(0.47, 0.41, 0.40), labSandWet);
        lit = mix(lit, vec3(0.17, 0.27, 0.38), 0.40 * labSandWet * (1.0 - smoothstep(-0.09, 0.03, labSandTide + 0.05 * labNoise(at * vec2(0.5, 1.6)))));
        float bend = 0.035 * labNoise(at * 0.7) + 0.02 * labNoise(at * 2.6), t = labSandTide + bend;
        float line = max(1.0 - smoothstep(0.0, 0.012, abs(t - 0.13)), 0.7 * (1.0 - smoothstep(0.0, 0.009, abs(t - 0.22)))) * smoothstep(0.32, 0.6, labNoise(at * 1.6 + 5.0));
        lit = mix(lit, lit * vec3(0.55, 0.47, 0.42), line * 0.8);
    }
    return lit * (0.985 + 0.05 * (labNoise(at * 38.0) - 0.5));
}
/* reed thatch as strokes: courses lapping down the slope, a shadow under each lap, four straws' colours in long
   strokes along the reed, pale at the cut ends of the eave and over the ridge. m: metres along the eave and up it */
vec3 labThatch(vec2 m, float up) {
    float course = m.y / 0.74 + 0.22 * labNoise(vec2(m.x * 0.8, 3.0)) + 0.14 * labNoise(vec2(m.x * 11.0, 8.0)) + 0.20 * labNoise(vec2(m.x * 34.0, 5.0)) + 0.10 * labNoise(vec2(m.x * 90.0, 2.0));
    float row = floor(course), lap = course - row;
    float stroke = labNoise(vec2(m.x * 9.0 + row * 5.3, m.y * 1.3 + row * 3.1)) * 0.6 + labNoise(vec2(m.x * 27.0, m.y * 2.6 + row)) * 0.4;
    float broad = labNoise(vec2(m.x * 1.1 + 2.0, m.y * 0.6)) - 0.5;
    float t = stroke + broad * 0.3 + 0.17 * exp(-lap * 6.0) - 0.42 * exp(-(1.0 - lap) * 9.0);
    vec3 c = mix(vec3(0.290, 0.160, 0.070), vec3(0.500, 0.300, 0.115), smoothstep(0.20, 0.27, t));
    c = mix(c, vec3(0.665, 0.435, 0.170), smoothstep(0.38, 0.45, t));
    c = mix(c, vec3(0.800, 0.590, 0.275), smoothstep(0.58, 0.65, t));
    c *= 0.93 + 0.14 * labNoise(vec2(m.x * 130.0, m.y * 6.0));
    return mix(c, vec3(0.900, 0.690, 0.360) * (0.74 + 0.40 * stroke), max(up, exp(-max(0.0, m.y - 0.06) * 5.0)) * 0.72);
}
`
/** The surface's colour, before the light */
const ALBEDO = /* glsl */`
vec3 labWorld = cameraPosition - vViewPosition * mat3(viewMatrix);
vec3 labShadeAlbedo;
float labSnow = 0.0;
/* how high the snow stands there (metres) */
float labSnowHigh = 0.0;
{
    vec3 base = diffuseColor.rgb;
    // soft patches, as if brushed: three sizes, no fine grain
    float brush = labNoise(labWorld.xz * 0.45 + labWorld.y * 0.6) * 0.5 + labNoise(labWorld.xz * 1.3 + labWorld.y * 1.7 + 7.0) * 0.32 + labNoise(labWorld.xz * 3.1 - labWorld.y * 2.3) * 0.18;
    float detail = 1.0;
    vec3 soft = base;
#ifdef LAB_MAPPED
    // the texture against its own average (its smallest mip), in painted tones
    if (LAB_MAPPED) {
        float mean = max(0.01, LAB_LIGHT(14.0));
        detail = labTones(LAB_LIGHT(0.8) / mean);
        soft = base * detail * mean / max(0.01, LAB_LIGHT(0.0));
    }
#endif
    // a piece's own shade (a flagstone's, a panel's) stays
    float piece = 1.0;
#ifdef LAB_COLOUR
    piece = clamp(dot(LAB_COLOUR, LAB_LUMA), 0.6, 1.35);
#endif
    if (labKind == 10) {
        // the ground: its grass as the greens, what is bare of grass one clean colour each, their texture in painted tones
        vec3 green = mix(vec3(0.088, 0.262, 0.068), vec3(0.205, 0.345, 0.082), smoothstep(0.30, 0.86, brush));
        float lum = dot(base, LAB_LUMA), k = mix(1.0, clamp(lum / labRef, 0.5, 1.5), 0.55);
        vec3 bare = labBare * mix(1.0, labTones(clamp(lum / max(0.02, dot(labBare, LAB_LUMA) * 0.55), 0.5, 1.6)), 0.45) * (0.88 + 0.24 * brush);
        vec3 lit = mix(mix(base, bare, labSimple), mix(base, green * k, labGreens), labGrass);
        labShadeAlbedo = mix(lit, mix(lit, vec3(0.016, 0.200, 0.125) * k, labGreens), labGrass);
        base = lit;
    } else if (labKind == 12) {
        // a tuft of grass: the meadow it stands in, a little brighter at its tips
        vec3 green = mix(vec3(0.088, 0.262, 0.068), vec3(0.205, 0.345, 0.082), smoothstep(0.30, 0.86, brush));
        float k = clamp(dot(base, LAB_LUMA) / labRef, 0.80, 1.40);
        base = mix(base, green * mix(1.0, k, 0.75), labGreens);
        labShadeAlbedo = mix(base, vec3(0.016, 0.200, 0.125) * k, labGreens);
    } else if (labKind == 13) {
        // rock: straight layers through the whole of it, a little tilted; a few deep cracks across them; pale where the sun
        // and the rain have been at it, on top
        vec3 at = labWorld;
        vec2 cell = floor(at.xz / 7.0);
        float lean = dot(at.xz, vec2(labHash(cell + 3.0), labHash(cell + 9.0)) - 0.5) * 0.5, y = at.y + lean + 0.035 * labNoise(at.xz * 3.0 + at.y);
        float broad = labNoise(vec2(y * 5.5, 3.0)), fine = labNoise(vec2(y * 21.0, 7.0 + 0.6 * labNoise(at.xz * 2.0)));
        float up = abs(normalize(cross(dFdx(at), dFdy(at))).y), side = 1.0 - smoothstep(0.55, 0.85, up);
        float tone = mix(0.94 + 0.16 * labNoise(at.xz * 2.3) + 0.10 * labTones(labNoise(at.xz * 7.0)), 0.80 + 0.22 * labTones(broad) + 0.14 * (fine - 0.5), side);
        // a seam where one layer has worn back under the next
        tone *= 1.0 - 0.20 * side * smoothstep(0.80, 0.93, 1.0 - abs(2.0 * labNoise(vec2(y * 9.0, 21.0)) - 1.0)) * smoothstep(0.35, 0.6, labNoise(vec2((at.x - at.z) * 1.4, y * 3.0)));
        vec2 f = mix(at.xz * 1.6, vec2((at.x - at.z) * 1.5, y * 0.8), side) + 0.35 * vec2(labNoise(at.xz * 4.0 + y), labNoise(at.zx * 4.0 + 5.0));
        // (a crack runs through and never comes back to itself: a line, bent a little, here and there)
        float line = f.x * 0.62 + f.y * 0.21 + 0.42 * labNoise(f * 0.7 + 3.0) + 0.10 * labNoise(f * 3.1);
        float crack = 1.0 - smoothstep(0.004, 0.020, abs(fract(line) - 0.5));
        tone *= 1.0 - 0.30 * crack * smoothstep(0.45, 0.65, labNoise(f * 0.6 + 40.0));
        tone = mix(tone, 1.0, labPlain);
        broad = mix(broad, 0.6, labPlain);
        // (at the sea: dark and green as high as the waves wash it)
        float wash = labShore > -1e5 ? 1.0 - smoothstep(0.35, 1.7, at.y - labShore + 0.9 * (labNoise(at.xz * 0.9 + at.y) - 0.5)) : 0.0;
        tone *= mix(1.0, 0.94 + 0.12 * labTones(labNoise(at.xz * 1.1 + at.y * 1.7)), 0.8);
        base = mix(base, base * tone * mix(vec3(1.08, 1.05, 1.02), mix(vec3(1.0, 0.90, 0.84), vec3(1.02, 1.0, 1.04), broad), side), labSimple);
        // (its shade keeps the layers: lighter than its colour, which the shade's violet would swallow)
        labShadeAlbedo = mix(base, base * vec3(1.72, 1.60, 1.12) * mix(1.0, tone, 0.6 * side), labShade);
        base *= mix(vec3(1.0), vec3(0.30, 0.37, 0.30), wash);
        labShadeAlbedo *= mix(vec3(1.0), vec3(0.40, 0.48, 0.44), wash);
        // its ledges grown over: turf where earth could gather
        float turf = labShore > -1e5 ? smoothstep(0.88, 0.90, up + 0.10 * (labNoise(at.xz * 2.7) - 0.5)) * smoothstep(0.560, 0.580, labNoise(at.xz * 0.42 + 7.0) * 0.72 + 0.20 * labNoise(at.xz * 1.9) + 0.08 * labNoise(at.xz * 8.0)) * smoothstep(labShore + 2.2, labShore + 3.6, at.y) : 0.0;
        turf *= 1.0 - 0.35 * labPlain;
        if (turf > 0.0) {
            vec3 green = mix(vec3(0.088, 0.262, 0.068), vec3(0.205, 0.345, 0.082), smoothstep(0.30, 0.86, brush)) * (0.80 + 0.40 * labNoise(at.xz * 9.0));
            base = mix(base, green, turf);
            labShadeAlbedo = mix(labShadeAlbedo, vec3(0.016, 0.200, 0.125), turf);
        }
    } else if (labKind == 11) {
        // window glass: the sky in it, a bright band or two leaning across each pane
        float lean = dot(labWorld.xz, vec2(0.83, 0.56)) + labWorld.y * 0.8;
        float band = smoothstep(0.52, 0.60, labNoise(vec2(lean * 2.6, 3.0))) * 0.75 + 0.25 * smoothstep(0.4, 0.8, labNoise(vec2(lean * 7.0, 9.0)));
        base = mix(base, mix(vec3(0.065, 0.105, 0.170), vec3(0.330, 0.480, 0.590), band), labSimple);
        labShadeAlbedo = base;
    } else if (labKind == 1 || labKind == 2) {
        base = mix(base, soft, labSimple);
        vec3 deep = labDeep, warm = labSunny;
        float sunny = smoothstep(0.38, 0.76, brush);
        if (labBroad > 0.0) sunny = mix(sunny, 0.06 + 0.50 * smoothstep(0.22, 0.85, labNoise(labWorld.xz / 34.0 + 5.0) * 0.6 + labNoise(labWorld.xz / 13.0) * 0.3 + brush * 0.1), labBroad);
        vec3 green = mix(deep, warm, sunny);
        float k = clamp(dot(base, LAB_LUMA) / labRef, 0.35, 1.7);
#ifdef LAB_MAPPED
        // (nor does the texture's repeat show from there)
        k = mix(k, 0.96, labBroad * 0.9);
#endif
        // tips and young leaves (the lighter ones) are yellower too
        green = mix(green, warm * 1.1, smoothstep(1.05, 1.6, k) * 0.75);
        base = mix(base, green * k, labGreens);
        labShadeAlbedo = mix(base, labCool * k, labGreens);
        // where nothing grows (field/ground.ts says where): its earth, in layers down a steep face
        if (labBare.r >= 0.0 && labGrass < 1.0) {
            float level = smoothstep(0.72, 0.92, abs(normalize(cross(dFdx(labWorld), dFdy(labWorld))).y));
            float layer = labNoise(vec2(labWorld.y * 7.0, (labWorld.x + labWorld.z) * 0.35)) * 0.6 + labNoise(vec2(labWorld.y * 19.0, (labWorld.x - labWorld.z) * 0.8)) * 0.4;
            // painted earth: layers, a few pale stones set in it, dark under the turf
            vec2 face = vec2((labWorld.x - labWorld.z) * 1.9 + labNoise(labWorld.xz * 2.0) * 0.6, labWorld.y * 3.4);
            // (trodden earth where it lies level: small stones, no layers)
            face = mix(face, labWorld.xz * 2.6, step(0.5, level));
            layer = mix(layer, labNoise(labWorld.xz * 1.7) * 0.5 + labNoise(labWorld.xz * 6.0) * 0.5, level);
            float stone = smoothstep(0.66 + 0.06 * level, 0.72 + 0.06 * level, labNoise(face) * 0.75 + labNoise(face * 2.3 + 5.0) * 0.25) * labStony;
            vec3 earth = labBare * (0.62 + 0.62 * labTones(0.5 + 1.0 * layer) * (0.75 + 0.35 * brush) - 0.12);
            earth = mix(earth, vec3(0.255, 0.225, 0.275) * (0.75 + 0.45 * labNoise(face * 3.0)), stone * 0.9);
            earth *= mix(1.0, 0.42, smoothstep(0.02, 0.55, labGrass));
            // sand: patches of hue, the wind's streaks, a crust with cracks here and there (labSandAt)
            if (labSand > 0.0) earth = mix(earth, labSandAt(labWorld.xz, labSandy, max(fwidth(labWorld.x), fwidth(labWorld.z)), abs(normalize(cross(dFdx(labWorld), dFdy(labWorld))).y)), labSand);
            base = mix(earth, base, labGrass);
            labShadeAlbedo = mix(earth, labShadeAlbedo, labGrass);
        }
    } else if (labKind == 6) {
        // a flower's colour by its own patch of ground: yellow, coral, white, a little blue
        float pick = labHash(floor(labWorld.xz * 1.1));
        vec3 petal = pick < 0.4 ? vec3(1.0, 0.62, 0.02) : pick < 0.68 ? vec3(1.0, 0.13, 0.055) : pick < 0.86 ? vec3(0.95) : vec3(0.10, 0.22, 0.95);
        base = mix(base, petal, labAccents);
        labShadeAlbedo = base;
    } else if (labKind == 7) {
        // water: a turquoise glow at the bank, deeper blue out, a net of light on it
        float from = labWorld.z - labShore + 0.5 * labNoise(labWorld.xz * vec2(0.8, 0.5));
        float shallow = labDepth >= 0.0 ? 1.0 - smoothstep(0.1, 1.9, labDepth + 0.5 * labNoise(labWorld.xz * vec2(0.8, 0.5)) - 0.2) : labShore > -1e5 ? smoothstep(-3.4, 0.5, from) : 0.35;
        // soft bands lying along the stream, two sizes, their edges brushed
        float band = labNoise(vec2(labWorld.x * 0.34, labWorld.z * 1.5 + 0.7 * labNoise(labWorld.xz * 0.6))) * 0.65 + labNoise(vec2(labWorld.x * 0.9 + 4.0, labWorld.z * 3.4)) * 0.35;
        vec3 water = mix(labWaterDeep, labWaterPale, clamp(shallow + (smoothstep(0.40, 0.62, band) - 0.5) * 0.30, 0.0, 1.0));
        water += vec3(0.16, 0.24, 0.25) * smoothstep(0.62, 0.78, band) * (0.35 + 0.65 * shallow);
        if (labSea > 0.0) {
            // the sea: large slow patches of depth, over them small waves that lie along the shore and move in, their lit
            // sides pale; small points of light
            vec2 at = labWorld.xz, go = vec2(0.10, 0.55) * labSeaTime;
            float broad = labNoise(at / vec2(26.0, 14.0) + 3.0), deep = smoothstep(0.25, 2.4, labDepth + 1.2 * (broad - 0.5));
            float w1 = labNoise(at * vec2(0.32, 0.95) - go * 0.7 + 0.9 * labNoise(at * 0.35)), w2 = labNoise(at * vec2(0.9, 2.6) - go * 1.5 + 7.0 + 0.6 * labNoise(at * 1.1));
            float wave = 0.62 * w1 + 0.38 * w2, seen = 1.0 - smoothstep(0.10, 0.35, fwidth(at.y));
            water = mix(labWaterPale, labWaterDeep, deep);
            water *= 0.88 + 0.30 * smoothstep(0.36, 0.60, wave) + 0.10 * (w2 - 0.5) * seen;
            water = mix(water, labWaterPale * 1.35, 0.55 * smoothstep(0.60, 0.70, wave) * (1.0 - 0.5 * deep));
            water += vec3(0.55, 0.62, 0.62) * seen * smoothstep(0.80, 0.90, labNoise(at * vec2(3.0, 7.0) - go * 3.0)) * smoothstep(0.55, 0.65, wave);
            water *= 1.0 - 0.22 * labSwell;
        }
        vec3 under = labSandy * mix(vec3(1.0), labWaterPale * 2.0, 0.45);
        if (labFlow.w > 0.0) {
            // running water: drawn out along its way, quick in the middle; a pale band of sky here and there; through it the
            // stones of its bed, each a colour of its own
            float s = labFlow.x, a = labFlow.y, t = labFlow.z, quick = labFlow.w;
            float bend = 0.9 * labNoise(vec2(s * 0.30 - t * 0.35, a * 0.7)), l1 = labNoise(vec2(s * 0.42 - t * 0.95 * quick, a * 1.9 + bend)), l2 = labNoise(vec2(s * 0.95 - t * 1.7 * quick, a * 4.6 + bend * 1.6));
            float line = 0.6 * l1 + 0.4 * l2, sky = smoothstep(0.50, 0.68, labNoise(vec2(s * 0.13 - t * 0.10, a * 0.55 + 4.0)));
            float deep = smoothstep(0.05, 0.55, labDepth);
            water = mix(mix(labWaterPale, labWaterDeep, 0.35), labWaterDeep, deep) * (0.80 + 0.42 * smoothstep(0.34, 0.66, line));
            water = mix(water, labWaterPale * 1.25, 0.42 * sky * smoothstep(0.42, 0.60, line));
            water += vec3(0.50, 0.58, 0.58) * smoothstep(0.735, 0.80, l2 * 0.75 + l1 * 0.25);
            vec2 g = labWorld.xz * 2.7 + 0.10 * vec2(l2, l1), i = floor(g), f = fract(g);
            float near = 9.0; vec2 who = vec2(0.0);
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), h = o + 0.15 + 0.7 * vec2(labHash(i + o), labHash(i + o + 57.0)) - f; float d = dot(h, h) * (0.8 + 0.7 * labHash(i + o + 11.0)); if (d < near) { near = d; who = i + o; } }
            float tone = labHash(who + 5.0), pebble = 1.0 - smoothstep(0.10, 0.17, near);
            vec3 stone = mix(vec3(0.20, 0.23, 0.17), mix(vec3(0.33, 0.29, 0.20), vec3(0.30, 0.34, 0.33), step(0.5, tone)), tone) * (0.55 + 0.35 * (1.0 - smoothstep(0.0, 0.14, near)));
            under = mix(under * 0.75, stone, pebble * 0.7);
            labWet = max(labWet, 0.40 * (1.0 - smoothstep(0.15, 0.65, labDepth)));
        }
        // (shallow and clear: what is under it)
        water = mix(water, under, labWet);
        water = mix(water, vec3(0.80, 0.88, 0.90), labFoam);
        base = mix(base, water, labSimple);
        labShadeAlbedo = base;
    } else {
        if (labClean.r >= 0.0 || labKind == 9) {
            vec3 painted = labClean * detail * piece * (0.86 + 0.28 * brush);
#ifdef LAB_MAPPED
            if (labKind == 9) painted = labThatch(vec2(dot(LAB_UV, vec2(labUp.y, -labUp.x)), dot(LAB_UV, labUp.xy)) * labSpan + vec2(0.0, labUp.z), smoothstep(0.80, 0.95, abs(normalize(cross(dFdx(labWorld), dFdy(labWorld))).y))) * mix(1.0, piece, 0.6);
#endif
            base = mix(base, painted, labSimple);
        }
        if (labAccent.r >= 0.0) {
            // painted boards and cloth: brush strokes down them
            float side = dot(labWorld.xz, vec2(0.83, 0.56));
            float strokes = labTones(0.55 + 0.9 * (labNoise(vec2(side * 15.0, labWorld.y * 1.6)) * 0.6 + labNoise(vec2(side * 43.0, labWorld.y * 4.0)) * 0.4));
            base = mix(base, labAccent * mix(1.0, strokes, 0.38) * (0.94 + 0.12 * brush), labAccents);
        }
        if (labKind == 3) base = mix(base, vec3(0.90, 0.86, 0.79) * mix(clamp(dot(base, LAB_LUMA) / 0.55, 0.7, 1.08), mix(1.0, detail, 0.35) * (0.93 + 0.14 * brush), labSimple), labWhites);
        if (labKind == 4) base = mix(base, vec3(0.53, 0.505, 0.50) * clamp(dot(base, LAB_LUMA) / 0.34, 0.45, 1.25) * mix(1.0, detail, 0.65) * (0.88 + 0.24 * brush), labWhites);
        labShadeAlbedo = base;
        // in the shade the strokes calm down, and dark wood keeps some of its warmth
        if (labKind == 9) labShadeAlbedo = mix(base, vec3(0.560, 0.390, 0.200), 0.55 * labSimple);
        if (labKind == 5) labShadeAlbedo = base * (1.0 + 0.9 * labSimple * (1.0 - smoothstep(0.06, 0.30, dot(base, LAB_LUMA))));
    }
    // the year: leaves turn tree by tree, blossom comes, grass goes to straw; leaves lie about; and over it all, snow
    if (labYear.x + labYear.z > 0.0 && labKind == 2) {
        float who = yearNoise(labWorld.xz / 5.5 + 11.0), hue = yearNoise(labWorld.xz / 6.5 + 47.0) + 0.16 * (yearNoise(labWorld.xz * 1.9 + labWorld.y * 1.3) - 0.5);
        float turn = smoothstep(who * 0.78 - 0.02, who * 0.78 + 0.20, labYear.x + 0.10 * (yearNoise(labWorld.xz * 2.2 + labWorld.y * 2.0) - 0.5)) * step(0.001, labYear.x) * step(0.16, yearNoise(labWorld.xz / 9.0 + 83.0));
        vec3 to = mix(vec3(0.86, 0.45, 0.025), vec3(0.80, 0.185, 0.016), smoothstep(0.36, 0.50, hue));
        to = mix(to, vec3(0.56, 0.045, 0.028), smoothstep(0.60, 0.70, hue));
        float k = clamp(dot(base, LAB_LUMA) / 0.19, 0.50, 1.35);
        base = mix(base, to * k, turn);
        labShadeAlbedo = mix(labShadeAlbedo, to * vec3(0.50, 0.40, 0.90) * k, turn);
        float bloom = labYear.z * smoothstep(0.50, 0.56, hue) * smoothstep(0.40, 0.55, yearNoise(labWorld.xz * 4.7 + labWorld.y * 5.3) + 0.10);
        vec3 petal = mix(vec3(0.93, 0.50, 0.62), vec3(0.95, 0.86, 0.88), smoothstep(0.60, 0.66, hue));
        base = mix(base, petal * mix(0.8, 1.1, k - 0.5), bloom);
        labShadeAlbedo = mix(labShadeAlbedo, petal * vec3(0.62, 0.55, 0.85), bloom);
    }
    bool labTurf = labKind == 1 || labKind == 12 || labKind == 10;
    float labTurfy = labTurf ? (labKind == 12 || labBare.r < 0.0 ? 1.0 : labGrass) : 0.0;
    if (labYear.x > 0.0 && labTurfy > 0.0) {
        float dry = labYear.x * (0.20 + 0.45 * smoothstep(0.35, 0.65, yearNoise(labWorld.xz * 0.17 + 5.0))) * labTurfy;
        float k = clamp(dot(base, LAB_LUMA) / 0.24, 0.5, 1.5);
        base = mix(base, vec3(0.47, 0.37, 0.11) * k, dry);
        labShadeAlbedo = mix(labShadeAlbedo, vec3(0.13, 0.17, 0.11) * k, dry);
        vec2 g = labWorld.xz * 3.4, i = floor(g), f = fract(g) - 0.3 - 0.4 * vec2(yearHash(i), yearHash(i + 7.0));
        float a = yearHash(i + 3.0) * 6.28, there = step(yearHash(i + 19.0), labYear.x * 0.50 * smoothstep(0.45, 0.70, yearNoise(labWorld.xz * 0.13 + 29.0)));
        f = vec2(cos(a) * f.x - sin(a) * f.y, (sin(a) * f.x + cos(a) * f.y) * 1.8);
        float leaf = there * (1.0 - smoothstep(0.20, 0.26, length(f)));
        vec3 one = yearHash(i + 31.0) < 0.5 ? vec3(0.82, 0.40, 0.03) : vec3(0.72, 0.14, 0.02);
        base = mix(base, one, leaf);
        labShadeAlbedo = mix(labShadeAlbedo, one * 0.6, leaf);
    }
    if ((labYear.y > 0.0 || labPeaks > 0.0 && labWorld.y > labPeaks - 5.0) && labKind != 7 && labKind != 8 && labKind != 11) {
#ifdef FLAT_SHADED
        float up = abs(normalize(cross(dFdx(labWorld), dFdy(labWorld))).y);
#else
        float up = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz).y;
#endif
        float deep = yearDeepAt(labWorld), lies = smoothstep(0.0, 0.14, deep), hold = labKind == 2 ? smoothstep(-0.15, 0.55, up + 0.5 * (yearNoise(labWorld.xz * 3.0 + labWorld.y * 2.0) - 0.5)) * 0.9 : labTurf ? smoothstep(0.55, 0.80, up) : smoothstep(0.42, 0.62, up + 0.22 * (yearNoise(labWorld.xz * 4.0) - 0.5));
        // (paving is swept, bare earth trodden: ways stay to be seen)
        if (labKind == 4) hold *= 0.55 * smoothstep(0.35, 0.65, yearNoise(labWorld.xz * 1.7 + 13.0));
        else if (labTurf && labKind != 12 && labBare.r >= 0.0) hold *= mix(labPeaks > 0.0 ? 0.95 : 0.45, 1.0, labGrass);
        labSnow = lies * hold;
        // drifts: long low backs across the wind, small ones on them
        vec2 along = vec2(dot(labWorld.xz, vec2(0.8, 0.6)), dot(labWorld.xz, vec2(-0.6, 0.8)));
        // (blown together here, smooth there; no two backs alike)
        float where = yearNoise(labWorld.xz * 0.055 + 31.0), blown = smoothstep(0.30, 0.68, where);
        along += 5.0 * vec2(labNoise(labWorld.xz * 0.07), labNoise(labWorld.xz * 0.05 + 40.0));
        float back = mix(labNoise(along * vec2(0.13, 0.07) + 17.0), labNoise(along * vec2(0.34, 0.13) + 3.0), blown), small = labNoise(along * vec2(1.5, 0.6) + 0.8 * back), open = labTurf ? 0.45 + 0.65 * blown : 0.35;
        labSnowHigh = labSnow * (0.10 + 0.16 * smoothstep(0.0, 0.8, deep) + open * deep * (0.95 * back + 0.16 * small * clamp(28.0 / length(vViewPosition), 0.0, 1.0)));
        // (thick at its edge: a line of shade under it)
        base *= 1.0 - 0.5 * labSnow * (1.0 - labSnow) * 2.0;
        base = mix(base, mix(vec3(0.50, 0.60, 0.76), vec3(0.68, 0.72, 0.78), smoothstep(0.25, 0.70, 0.7 * back + 0.3 * small)), labSnow);
        labShadeAlbedo = mix(labShadeAlbedo, mix(vec3(0.48, 0.64, 0.86), vec3(0.70, 0.80, 0.88), back), labSnow);
    }
    diffuseColor.rgb = base;
}
`
const SURFACE = /* glsl */`
#ifdef DOUBLE_SIDED
// a leaf or a blade is lit by the mass it belongs to, whichever side of it shows
if ((labKind == 1 || labKind == 2 || labKind == 6 || labKind == 12) && labGreens > 0.0) { normal *= faceDirection; nonPerturbedNormal *= faceDirection; }
#endif
if (labKind == 13) {
    // a face is never one plane: it broke in flat flakes, each turned a little its own way, large ones and small ones
    for (int s = 0; s < 2; s++) {
        // (the nearest of eight flakes' middles: enough, as none lies far out of its own box)
        vec3 q = labWorld * (s == 0 ? 0.80 : 2.1) + float(s) * 17.0, i = floor(q - 0.5), f = q - i, who = vec3(0.0);
        float near = 9.0;
        for (int z = 0; z <= 1; z++) for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) {
            vec3 o = vec3(float(x), float(y), float(z)), c = i + o, h = vec3(labHash(c.xy + c.z * 7.1), labHash(c.yz + c.x * 3.7 + 11.0), labHash(c.zx + c.y * 5.3 + 23.0)), d = o + 0.14 + 0.72 * h - f;
            float l = dot(d, d);
            if (l < near) { near = l; who = h; }
        }
        // (much broken here, nearly whole there)
        float broken = smoothstep(0.30, 0.72, labNoise(labWorld.xz * 0.31 + labWorld.y * 0.23 + float(s) * 9.0));
        normal = normalize(normal + (1.0 - 0.8 * labPlain) * (viewMatrix * vec4(who - 0.5, 0.0)).xyz * (s == 0 ? 0.16 + 0.34 * broken : 0.05 + 0.32 * broken));
    }
    nonPerturbedNormal = normal;
}
if (labKind != 7) {
    roughnessFactor = mix(roughnessFactor, 0.82, labSimple);
    normal = normalize(mix(normal, nonPerturbedNormal, labSimple * 0.3));
}
{
    // snow has a shape of its own: it covers what is small, and is lit by its drifts and its edges
    vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition), n = nonPerturbedNormal, r1 = cross(sy, n), r2 = cross(n, sx);
    float d = dot(sx, r1), hx = dFdx(labSnowHigh), hy = dFdy(labSnowHigh);
    if (labSnow > 0.0) {
        vec3 g = sign(d) * (hx * r1 + hy * r2);
        // (no steeper than snow stands)
        g *= min(1.0, 1.6 * abs(d) / max(1e-9, length(g)));
        normal = normalize(mix(normal, normalize(abs(d) * n + g), labSnow));
        roughnessFactor = mix(roughnessFactor, 0.70, labSnow);
    }
}
`
/** Last of all: what lies under water, and the water over it */
const OUT = /* glsl */`
if (labKind != 7 && labLevelsAt.w > 0.0) {
    vec2 uv = (labWorld.xz - labLevelsAt.xy) / labLevelsAt.z;
    // (past the map the sea; where a river runs on there its mirror image first)
    float level = uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0 ? texture2D(labLevels, uv).r : labLevelsAt.w > 1.5 ? 0.0 : -99.0;
    if (labLevelsAt.w > 2.5 && level == 0.0 && length(max(abs(uv - 0.5) - 0.5, 0.0)) * labLevelsAt.z < 125.0) { float there = texture2D(labLevels, uv).r; if (there > -90.0) level = there; }
    float down = level - labWorld.y;
    if (level > -90.0 && down > 0.0) {
        float sunny = mix(0.6, smoothstep(0.02, 0.30, dot(reflectedLight.directDiffuse, LAB_LUMA) / max(1e-5, dot(material.diffuseColor, LAB_LUMA) * labSun * RECIPROCAL_PI)), LAB_SHINES);
        // (the net falls along the sun's way, sharpest some way down)
        vec2 lit = labWorld.xz + labSunDir.xz / max(0.3, labSunDir.y) * down;
        outgoingLight *= 1.0 + sunny * labShade * (labNet(lit, labTime) * 0.95 - 0.12) * smoothstep(0.0, 0.35, down) * exp(-down / labUnderClear * 0.8);
        outgoingLight = labThrough(outgoingLight, down, abs(normalize(cameraPosition - labWorld).y));
    }
}
#ifdef USE_TRANSMISSION
if (labKind == 7 && labClearWater > 0.0) {
    vec3 eye = normalize(cameraPosition - labWorld), n = normalize(labWave);
    float lit = mix(0.6, clamp(dot(reflectedLight.directDiffuse, LAB_LUMA) / max(1e-5, dot(material.diffuseColor, LAB_LUMA) * labSun * RECIPROCAL_PI) / 0.75, 0.0, 1.0), LAB_SHINES);
    // what is behind it, bent by its waves: little where it is shallow
    vec2 bend = (viewMatrix * vec4(n.x, 0.0, n.z, 0.0)).xy * 0.055 * smoothstep(0.0, 0.9, labDepth) * clamp(18.0 / length(vViewPosition), 0.25, 1.4);
    vec3 seen = getTransmissionSample(gl_FragCoord.xy / transmissionSamplerSize + bend, 0.0, 1.0).rgb;
    if (labClearWater > 1.5) seen = labThrough(seen * (1.0 + (labNet(labWorld.xz, labTime) * 0.9 - 0.1) * smoothstep(0.0, 0.3, labDepth)), max(0.0, labDepth), eye.y);
    // the sky in it: more, the flatter one looks; bright clouds and blue between them
    vec3 r = reflect(-eye, n);
    float cloud = smoothstep(0.42, 0.66, labNoise(r.xz / max(0.15, r.y) * 1.3 + labWorld.xz * 0.012));
    vec3 sky = mix(mix(labSkyLow, labSkyHigh, smoothstep(0.1, 0.9, r.y)), min(vec3(1.0), labSkyLow * 1.25 + 0.10 * dot(labSkyLow, vec3(0.333))), cloud * 0.7);
    float flat_ = pow(1.0 - clamp(dot(eye, n), 0.0, 1.0), 5.0);
    vec3 c = mix(seen, sky, clamp(0.035 + 0.965 * flat_, 0.0, 0.85));
    // each wave's lit side a little paler, its other a little deeper
    c *= 1.0 + 0.55 * dot(n.xz, labSunDir.xz) * lit;
    // the sun in it: small hard glints
    float glint = pow(max(0.0, dot(r, labSunDir)), 260.0);
    c += vec3(1.0, 0.96, 0.88) * smoothstep(0.25, 0.6, glint) * 1.6 * lit;
    outgoingLight = mix(c, vec3(0.86, 0.93, 0.97) * mix(vec3(0.42, 0.50, 0.72), vec3(1.0), lit), clamp(labFoam, 0.0, 1.0));
}
#endif
// far off the air is seen: as the sky is where it meets the land
if (labHaze.z > 0.0) {
    float hazed = max(0.0, length(vViewPosition) - labHaze.x) / labHaze.y;
    if (hazed > 0.0) { float toSun = max(0.0, dot(normalize(labWorld - cameraPosition), labSunDir)); outgoingLight = mix(outgoingLight, mix(labHazeLow, labHazeGlow, 0.75 * pow(toSun, 5.0) + 0.35 * pow(toSun, 40.0)), labHaze.z * (1.0 - exp(-hazed * sqrt(hazed)))); }
}
`
/** The light's sum: how much of the sun is here, and the shade's own colour where it is not */
const LIGHT = /* glsl */`
{
    // (clouds go over the land: their shade is large and soft)
    if (labAir.z > 0.0) reflectedLight.directDiffuse *= 1.0 - labAir.z * yearCloud(labWorld.xz);
    float reach = dot(reflectedLight.directDiffuse, LAB_LUMA) / max(1e-5, dot(material.diffuseColor, LAB_LUMA) * labSun * RECIPROCAL_PI);
    // (while the sun hands over to the moon neither gives any light: half in shade, so that nothing blinks as the shadows change sides)
    float shaded = mix(0.4, 1.0 - smoothstep(0.02, 0.30, reach), LAB_SHINES);
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), labShadeAlbedo / max(vec3(0.004), diffuseColor.rgb), shaded);
    // violet-blue at the same brightness, and a floor of it, so no dark goes brown or black
    // (walls and paving a greyer lilac than wood, straw and leaves)
    float pale = labKind == 3 || labKind == 4 ? 1.0 : labKind == 13 ? 0.75 : labKind == 5 || labKind == 8 ? 0.8 : 0.0;
    float leafy = labKind == 1 || labKind == 2 || labKind == 12 ? 1.0 : labKind == 10 ? labGrass : 0.0;
    vec3 cool = mix(mix(vec3(0.90, 0.92, 1.62), vec3(0.90, 1.06, 1.22), leafy), labKind == 4 || labKind == 13 ? vec3(0.60, 0.72, 1.05) : vec3(0.90, 1.10, 1.04), pale);
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), cool, shaded * labShade);
    reflectedLight.indirectDiffuse += shaded * labShade * mix(mix(vec3(0.0050, 0.0095, 0.0190), vec3(0.0040, 0.0115, 0.0140), leafy), vec3(0.0080, 0.0095, 0.0140), pale);
    // (the meadow's own glow, which stood in for light through leaves, goes)
    // evening: window after window lights up, and warm light lies about the lamps
    if (labYear.w > 0.0) {
        if (labKind == 11) {
            vec2 room = floor(vec2(labWorld.x + labWorld.z * 0.7, labWorld.z - labWorld.x * 0.7) / 1.9) + floor(labWorld.y / 2.2) * 5.0;
            float when = yearHash(room + 3.0) * 0.75, on = smoothstep(when, when + 0.12, labYear.w) * step(yearHash(room + 13.0), 0.82);
            totalEmissiveRadiance += on * vec3(1.0, 0.50, 0.15) * 2.3 * (0.80 + 0.5 * labNoise(vec2(labWorld.x - labWorld.z, labWorld.y) * 2.4));
        } else if (labKind != 7 && labPoolsAt.w > 0.0) {
            vec4 pool = texture2D(labPools, (labWorld.xz - labPoolsAt.xy) * labPoolsAt.z);
            // (what is far over or under the lamp gets less; what looks up, or stands as a wall beside it, the most)
            float beside = exp(-max(abs(labWorld.y - pool.g) - 1.2, 0.0) * 0.42), face = 0.62 + 0.38 * (vec4(normal, 0.0) * viewMatrix).y;
            reflectedLight.indirectDiffuse += material.diffuseColor * RECIPROCAL_PI * vec3(1.0, 0.50, 0.17) * pool.r * beside * face * labYear.w * (labKind == 3 ? 4.2 : 6.8);
        }
    }
    if (labKind == 1 || labKind == 2) totalEmissiveRadiance *= (1.0 - 0.6 * labShade) * (1.0 - labGreens);
}
`

/** Leaves go with the wind: a whole crown with the gust, each a little by itself */
const SWAY = /* glsl */`
if (labKind == 2 && labAir.y > 0.0) {
    vec4 swayAt = vec4(transformed, 1.0);
#ifdef USE_BATCHING
    swayAt = batchingMatrix * swayAt;
#endif
#ifdef USE_INSTANCING
    swayAt = instanceMatrix * swayAt;
#endif
    swayAt = modelMatrix * swayAt;
    float gust = yearGust(swayAt.xz, labAir.x);
    transformed.xz += labAir.y * (vec2(0.8, 0.6) * (0.10 * gust + 0.03 * sin(labAir.x * 1.7 + swayAt.x * 0.4 + swayAt.z * 0.3)) + (0.012 + 0.03 * gust) * vec2(sin(labAir.x * 5.0 + swayAt.x * 3.1 + swayAt.y * 4.0), cos(labAir.x * 4.3 + swayAt.z * 3.7 + swayAt.y * 3.0)));
}
`
const linear = (hex: string | undefined) => {
    const c = hex ? new Color(hex) : null
    return c ? new Vector3(c.r, c.g, c.b) : new Vector3(-1, -1, -1)
}

/** the lab's greens (linear): grass, and leaves */
const GREENS = {grass: [[0.080, 0.255, 0.065], [0.250, 0.360, 0.085], [0.016, 0.200, 0.125]], leaf: [[0.055, 0.215, 0.070], [0.135, 0.320, 0.085], [0.016, 0.200, 0.125]]}
const greensOf = (s: Surface) => {
    const [a, b, c] = s.greens ? s.greens.map(linear) : GREENS[s.kind === KIND.leaf ? 'leaf' : 'grass'].map(v => new Vector3(...v as [number, number, number]))
    return {labDeep: {value: a}, labSunny: {value: b}, labCool: {value: c}}
}

/** what each dressed material is (stuff.ts draws many of them as one) */
export const surfaces = new WeakMap<object, Surface>()
/** The look's parts, for a material that is many of them at once (stuff.ts) */
export const LAB = {uniforms: {labShade: STRENGTH.shade, labWhites: STRENGTH.whites, labGreens: STRENGTH.greens, labSimple: STRENGTH.simple, labAccents: STRENGTH.accents, labSun: SUN, ...UNDER, ...YEAR}, pars: PARS, year: YEAR_GLSL, albedo: ALBEDO, surface: SURFACE, light: LIGHT, out: OUT, sway: SWAY, linear: (hex: string | undefined) => linear(hex), greens: (s: Surface) => greensOf(s)}
/** Puts the lab's shading on a material (once) */
export function dressMaterial(m: IMaterial, s: Surface) {
    // (an unlit helper, a disc, a ring: nothing to light)
    if (m.userData.lookLab || !(m as {isMeshStandardMaterial?: boolean}).isMeshStandardMaterial) return
    m.userData.lookLab = true
    surfaces.set(m, s)
    m.registerMaterialExtensions?.([{
        extraUniforms: {
            ...LAB.uniforms, labRef: {value: s.ref ?? 0.2}, labSpan: {value: s.span ?? 1.76}, labUp: {value: new Vector3(...s.up ?? [0, 1], s.up ? 29.6 : 0)}, labShore: {value: s.shore ?? -1e6}, labPlain: {value: s.plain ? 1 : 0}, labClean: {value: linear(s.clean)}, labAccent: {value: linear(s.accent)},
            ...greensOf(s),
        },
        // (what kind of surface it is, is known when it is compiled: the code for all other kinds falls away)
        parsFragmentSnippet: `const int labKind = ${s.kind};\n` + PARS,
        parsVertexSnippet: YEAR_GLSL + `const int labKind = ${s.kind};\n`,
        shaderExtender: (shader: {fragmentShader: string, vertexShader: string}) => {
            shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + SWAY)
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <alphamap_fragment>', ALBEDO + '\n#include <alphamap_fragment>')
                .replace('#include <lights_physical_fragment>', SURFACE + '\n#include <lights_physical_fragment>')
                .replace('vec3 totalDiffuse =', LIGHT + '\nvec3 totalDiffuse =')
                .replace('#include <opaque_fragment>', OUT + '\n#include <opaque_fragment>')
        },
        computeCacheKey: 'look-lab-44-' + s.kind,
        isCompatible: () => true,
    } as MaterialExtension])
}
