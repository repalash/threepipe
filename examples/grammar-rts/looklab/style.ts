import {Color, type IMaterial, type MaterialExtension, Vector3} from 'threepipe'

// The look lab's shading: one material extension on every material of the scene, each ingredient of the look a uniform
// from 0 (off: the material as it was) to 1. It works on the light's terms, not on the picture: the shade is what the
// sun's direct light leaves dark, so the violet goes there and a sunlit white stays white.
//
// What a surface is (KIND) picks its part: greens turn blue-green in shade and a little yellow in the sun, pale walls
// and paving go near white, the rest take one clean colour with soft patches in place of their photographed texture.

export const KIND = {plain: 0, green: 1, leaf: 2, plaster: 3, paving: 4, painted: 5, flower: 6, water: 7, figure: 8} as const
export interface Surface {
    kind: number
    /** the clean colour the surface simplifies to (sRGB) */
    clean?: string
    /** the pure colour it takes as an accent (sRGB) */
    accent?: string
    /** a green's usual luminance (linear): its lights and darks are kept round the look's green */
    ref?: number
}

/** The ingredients' strengths, shared by every material */
export const STRENGTH = {
    shade: {value: 0}, whites: {value: 0}, greens: {value: 0}, simple: {value: 0}, accents: {value: 0},
}
/** The sun's radiance (luminance), so a pixel knows how much of it reaches it */
export const SUN = {value: 1}

const PARS = /* glsl */`
uniform float labShade;
uniform float labWhites;
uniform float labGreens;
uniform float labSimple;
uniform float labAccents;
uniform float labSun;
uniform int labKind;
uniform float labRef;
uniform vec3 labClean;
uniform vec3 labAccent;
const vec3 LAB_LUMA = vec3(0.2126, 0.7152, 0.0722);
float labHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float labNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(labHash(i), labHash(i + vec2(1.0, 0.0)), u.x), mix(labHash(i + vec2(0.0, 1.0)), labHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`
/** The surface's colour, before the light */
const ALBEDO = /* glsl */`
vec3 labWorld = cameraPosition - vViewPosition * mat3(viewMatrix);
vec3 labShadeAlbedo;
{
    vec3 base = diffuseColor.rgb;
    // soft patches, as if brushed: three sizes, no fine grain
    float brush = labNoise(labWorld.xz * 0.45 + labWorld.y * 0.6) * 0.5 + labNoise(labWorld.xz * 1.3 + labWorld.y * 1.7 + 7.0) * 0.32 + labNoise(labWorld.xz * 3.1 - labWorld.y * 2.3) * 0.18;
    float detail = 1.0;
#ifdef USE_MAP
    // the texture's broad lights and darks only, against its own average (its smallest mip)
    detail = dot(texture2D(map, vMapUv, 2.4).rgb, LAB_LUMA) / max(0.01, dot(texture2D(map, vMapUv, 14.0).rgb, LAB_LUMA));
    vec3 soft = base * dot(texture2D(map, vMapUv, 2.4).rgb, LAB_LUMA) / max(0.01, dot(texture2D(map, vMapUv).rgb, LAB_LUMA));
#else
    vec3 soft = base;
#endif
    // a piece's own shade (a flagstone's, a panel's) stays
    float piece = 1.0;
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
    piece = clamp(dot(vColor.rgb, LAB_LUMA), 0.6, 1.35);
#endif
    if (labKind == 1 || labKind == 2) {
        base = mix(base, soft, labSimple);
        vec3 deep = labKind == 2 ? vec3(0.055, 0.215, 0.070) : vec3(0.080, 0.255, 0.065);
        vec3 warm = labKind == 2 ? vec3(0.135, 0.320, 0.085) : vec3(0.250, 0.360, 0.085);
        vec3 green = mix(deep, warm, smoothstep(0.38, 0.76, brush));
        float k = clamp(dot(base, LAB_LUMA) / labRef, 0.45, 1.5);
        base = mix(base, green * mix(k, 1.0, labSimple * 0.35), labGreens);
        labShadeAlbedo = mix(base, vec3(0.016, 0.200, 0.125) * k, labGreens);
    } else if (labKind == 6) {
        // a flower's colour by its own patch of ground: yellow, coral, white, a little blue
        float pick = labHash(floor(labWorld.xz * 1.1));
        vec3 petal = pick < 0.4 ? vec3(1.0, 0.62, 0.02) : pick < 0.68 ? vec3(1.0, 0.13, 0.055) : pick < 0.86 ? vec3(0.95) : vec3(0.10, 0.22, 0.95);
        base = mix(base, petal, labAccents);
        labShadeAlbedo = base;
    } else if (labKind == 7) {
        // water: a turquoise glow at the bank, deeper blue out, a net of light on it
        float shallow = smoothstep(-3.2, 0.1, labWorld.z - 14.2);
        vec2 p = labWorld.xz * vec2(1.6, 3.4) + 1.2 * vec2(labNoise(labWorld.xz * 1.7), labNoise(labWorld.xz * 1.7 + 5.0));
        float net = pow(1.0 - abs(labNoise(p) * 2.0 - 1.0), 14.0) * smoothstep(0.35, 0.75, labNoise(labWorld.xz * 0.9 + 3.0)) * 0.6;
        vec3 water = mix(vec3(0.030, 0.140, 0.270), vec3(0.150, 0.430, 0.460), shallow) + net * vec3(0.25, 0.42, 0.45);
        base = mix(base, water, labSimple);
        labShadeAlbedo = base;
    } else {
        if (labClean.r >= 0.0) base = mix(base, labClean * mix(1.0, clamp(detail, 0.45, 1.6), 0.8) * piece * (0.84 + 0.32 * brush), labSimple);
        if (labAccent.r >= 0.0) base = mix(base, labAccent * (0.9 + 0.2 * brush), labAccents);
        if (labKind == 3) base = mix(base, vec3(0.90, 0.86, 0.79) * mix(clamp(dot(base, LAB_LUMA) / 0.55, 0.7, 1.08), 1.0, labSimple), labWhites);
        if (labKind == 4) base = mix(base, vec3(0.59, 0.57, 0.55) * clamp(dot(base, LAB_LUMA) / 0.34, 0.45, 1.45), labWhites);
        labShadeAlbedo = base;
    }
    diffuseColor.rgb = base;
}
`
const SURFACE = /* glsl */`
#ifdef DOUBLE_SIDED
// a leaf or a blade is lit by the mass it belongs to, whichever side of it shows
if ((labKind == 1 || labKind == 2) && labGreens > 0.0) { normal *= faceDirection; nonPerturbedNormal *= faceDirection; }
#endif
if (labKind != 7) {
    roughnessFactor = mix(roughnessFactor, 0.82, labSimple);
    normal = normalize(mix(normal, nonPerturbedNormal, labSimple * 0.5));
}
`
/** The light's sum: how much of the sun is here, and the shade's own colour where it is not */
const LIGHT = /* glsl */`
{
    float reach = dot(reflectedLight.directDiffuse, LAB_LUMA) / max(1e-5, dot(material.diffuseColor, LAB_LUMA) * labSun * RECIPROCAL_PI);
    float shaded = 1.0 - smoothstep(0.02, 0.30, reach);
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), labShadeAlbedo / max(vec3(0.004), diffuseColor.rgb), shaded);
    // violet-blue at the same brightness, and a floor of it, so no dark goes brown or black
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.90, 0.92, 1.62), shaded * labShade);
    reflectedLight.indirectDiffuse += shaded * labShade * vec3(0.0050, 0.0095, 0.0190);
    // (the meadow's own glow, which stood in for light through leaves, goes)
    totalEmissiveRadiance *= (1.0 - 0.6 * labShade) * (1.0 - labGreens);
}
`

const linear = (hex: string | undefined) => {
    const c = hex ? new Color(hex) : null
    return c ? new Vector3(c.r, c.g, c.b) : new Vector3(-1, -1, -1)
}

/** Puts the lab's shading on a material (once) */
export function dressMaterial(m: IMaterial, s: Surface) {
    if (m.userData.lookLab) return
    m.userData.lookLab = true
    m.registerMaterialExtensions?.([{
        extraUniforms: {
            labShade: STRENGTH.shade, labWhites: STRENGTH.whites, labGreens: STRENGTH.greens, labSimple: STRENGTH.simple, labAccents: STRENGTH.accents, labSun: SUN,
            labKind: {value: s.kind}, labRef: {value: s.ref ?? 0.2}, labClean: {value: linear(s.clean)}, labAccent: {value: linear(s.accent)},
        },
        parsFragmentSnippet: PARS,
        shaderExtender: (shader: {fragmentShader: string}) => {
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <alphamap_fragment>', ALBEDO + '\n#include <alphamap_fragment>')
                .replace('#include <lights_physical_fragment>', SURFACE + '\n#include <lights_physical_fragment>')
                .replace('vec3 totalDiffuse =', LIGHT + '\nvec3 totalDiffuse =')
        },
        computeCacheKey: 'look-lab-1',
        isCompatible: () => true,
    } as MaterialExtension])
}
