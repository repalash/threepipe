import {Color, IMaterial, LinearMipmapLinearFilter, MaterialExtension, PhysicalMaterial, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, Vector3, Vector4} from 'threepipe'
import {type Role, ROLES} from './models.js'
import type {Surface} from './looks.js'

// The surface layer, and the parts of light and palette that are worked out on a surface: one material for every thing
// there is, each ingredient a uniform, so a look changes without a new shader. It works on the light's terms before
// they are summed: how much sun a point gets decides where the shade's colour goes and where a cel's edge runs.

const N = ROLES.length
/** Which photograph a role takes (the `scan` ingredient): an index into MAPS */
const MAPS = ['grass', 'soil', 'brick', 'stone', 'wood', 'cloth'] as const
const MAP_URL = 'https://files.threepipe.org/a/7325873732870d46/'
const MAP_OF: Record<Role, typeof MAPS[number]> = {
    ground: 'grass', soil: 'soil', path: 'stone', pathB: 'stone', rim: 'stone', block: 'brick', blockB: 'brick', stone: 'stone', leaf: 'grass', leafB: 'grass', trunk: 'wood', hero: 'cloth',
    heroB: 'cloth', skin: 'cloth', enemy: 'cloth', enemyB: 'cloth', hazard: 'cloth', pickup: 'cloth', accent: 'cloth', white: 'stone', dark: 'wood', far: 'grass', cloud: 'cloth', lamp: 'cloth',
}
/** What burns when lamps are lit: windows and signs fully, what one gathers a little */
const BURNS: Partial<Record<Role, number>> = {lamp: 1, pickup: 0.22, hazard: 0.12, accent: 0.1}

const roles = <T>(f: (r: Role) => T) => ROLES.map(f)
export const U = {
    lookColour: {value: roles(() => new Color())},
    lookMap: {value: roles(r => MAPS.indexOf(MAP_OF[r]))},
    lookBurn: {value: roles(r => BURNS[r] ?? 0)},
    ...Object.fromEntries(MAPS.map(m => ['lookPhoto_' + m, {value: null as Texture | null}])),
    lookPaper: {value: new Color()},
    /** toon, bands, soft, flat */
    lookToon: {value: new Vector4()},
    /** face, facet, paint, blotch */
    lookA: {value: new Vector4()},
    /** texels, scan, paper, mono */
    lookB: {value: new Vector4()},
    /** edge, vary, neon, rim */
    lookC: {value: new Vector4()},
    /** prints, rough, metal, lamps */
    lookD: {value: new Vector4()},
    /** the shade's colour and how much; the lit side's, for a toon */
    lookShade: {value: new Vector4()},
    lookLit: {value: new Vector3(1, 1, 1)},
    /** the sun's radiance (luminance) */
    lookSun: {value: 1},
    lookSunDir: {value: new Vector3(0, 1, 0)},
    /** haze: its colour and the most of it; the depth it starts at and how far it takes */
    lookHaze: {value: new Vector4()},
    lookHazeAt: {value: new Vector4(0, 1, 0, 0)},
    /** steps down the screen that points snap to (0: none), the screen's width by height; a number for each redrawn picture */
    lookSnap: {value: new Vector3(0, 1, 0)},
}

const VERTEX_PARS = /* glsl */`
attribute vec2 aRole; attribute vec3 aIn, aHalf;
#ifdef USE_INSTANCING
attribute vec4 aThing;
#endif
flat varying vec3 vRole; varying vec3 vIn, vHalf, vLocal, vWorld; varying vec2 vThing;
uniform vec3 lookSnap;
`
const VERTEX = /* glsl */`
{
    vec4 w = vec4(transformed, 1.0); vec3 big = vec3(1.0); float seed = 0.0, still = 0.0, flash = 0.0;
#ifdef USE_INSTANCING
    w = instanceMatrix * w; big = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    seed = aThing.x; still = aThing.y; flash = aThing.z;
#endif
    vWorld = (modelMatrix * w).xyz;
    vRole = vec3(aRole, seed); vIn = aIn; vHalf = aHalf * big; vLocal = position * big; vThing = vec2(still, flash);
}
`
const SNAP = /* glsl */`
if (lookSnap.x > 0.0) { vec2 g = vec2(lookSnap.x * lookSnap.y, lookSnap.x) * 0.5; gl_Position.xy = floor(gl_Position.xy / gl_Position.w * g + 0.5) / g * gl_Position.w; }
`
const PARS = /* glsl */`
flat varying vec3 vRole; varying vec3 vIn, vHalf, vLocal, vWorld; varying vec2 vThing;
uniform vec3 lookColour[${N}]; uniform int lookMap[${N}]; uniform float lookBurn[${N}];
${MAPS.map(m => `uniform sampler2D lookPhoto_${m};`).join(' ')}
uniform vec3 lookPaper, lookLit, lookSunDir, lookSnap; uniform vec4 lookToon, lookA, lookB, lookC, lookD, lookShade, lookHaze, lookHazeAt; uniform float lookSun;
const vec3 LOOK_LUMA = vec3(0.2126, 0.7152, 0.0722);
float lookHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float lookNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(lookHash(i), lookHash(i + vec3(1, 0, 0)), u.x), mix(lookHash(i + vec3(0, 1, 0)), lookHash(i + vec3(1, 1, 0)), u.x), u.y),
        mix(mix(lookHash(i + vec3(0, 0, 1)), lookHash(i + vec3(1, 0, 1)), u.x), mix(lookHash(i + vec3(0, 1, 1)), lookHash(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
vec4 lookPhotoAt(int i, vec2 uv) {
${MAPS.map((m, i) => `    if (i == ${i}) return texture2D(lookPhoto_${m}, uv);`).join('\n')}
    return vec4(0.5);
}
/* the photograph laid on from three sides; against its own average, so the palette's colour stays */
vec3 lookScan(int i, vec3 p, vec3 n) {
    vec3 w = pow(abs(n), vec3(6.0)); w /= w.x + w.y + w.z;
    vec3 c = lookPhotoAt(i, p.zy * 0.45).rgb * w.x + lookPhotoAt(i, p.xz * 0.45).rgb * w.y + lookPhotoAt(i, p.xy * 0.45).rgb * w.z;
    return c;
}
`
/** The surface's colour, before the light */
const ALBEDO = /* glsl */`
int lookRole = int(vRole.x + 0.5);
vec3 lookP = mix(vLocal + vRole.z * vec3(1.73, 3.1, 2.37), vWorld, vThing.x);
vec3 lookFace = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
vec3 lookAlbedo; float lookBump = 0.0, lookEdge = 0.0;
{
    vec3 base = lookColour[lookRole]; vec3 p = lookP;
    float own = lookHash(vec3(vRole.z * 1.3 + 3.0, vRole.y * 7.0 + 1.0, vRole.x + 5.0)) - 0.5, fromEye = length(vViewPosition), pixel = length(fwidth(vWorld));
    bool wide = vHalf.x > 60.0;
    // each thing its own shade, and a little of its own hue
    base *= 1.0 + lookC.y * own * 0.5;
    base = mix(base, base.gbr, lookC.y * abs(own) * 0.06);
    // how far off the nearest edge of the part (metres): the middle one of the ways to its three pairs of faces
    if (vHalf.x > 0.0 && !wide) {
        vec3 d = max(vec3(0.0), 1.0 - abs(vIn)) * vHalf;
        float edge = d.x + d.y + d.z - min(d.x, min(d.y, d.z)) - max(d.x, max(d.y, d.z));
        lookEdge = 1.0 - smoothstep(0.02, 0.055 + pixel, edge - 0.03 * lookNoise(p * 7.0) * step(0.01, lookA.z + lookB.y));
        if (lookC.z > 0.5) lookEdge = 1.0 - smoothstep(0.018, 0.03 + pixel, edge);
    }
    // painted: patches at three sizes, warm above, cool at the foot
    float brush = lookNoise(p * 0.55) * 0.5 + lookNoise(p * 1.7 + 9.0) * 0.32 + lookNoise(p * vec3(5.0, 2.2, 5.0) + 21.0) * 0.18;
    float up = wide ? 0.5 : vIn.y * 0.5 + 0.5;
    vec3 painted = base * (0.72 + 0.56 * smoothstep(0.25, 0.75, brush)) * mix(vec3(0.86, 0.88, 1.02), vec3(1.10, 1.06, 0.94), up);
    painted *= 0.94 + 0.12 * step(0.5, fract(brush * 5.0));
    base = mix(base, painted, lookA.z);
    // a tiny texture stretched wide: soft stains four to a tile
    float stain = lookNoise(p * 4.0) * 0.6 + lookNoise(p * 1.1 + 5.0) * 0.4;
    base *= mix(1.0, 0.55 + 0.9 * stain, lookA.w);
    // square dots
    if (lookB.x > 0.0) {
        vec3 cell = floor(p * lookB.x + lookFace * 0.01); float dot_ = lookHash(cell + 50.0), group = lookHash(floor(cell / 3.0) + 9.0), far = smoothstep(0.03, 0.12, pixel);
        base *= mix(floor((0.62 * dot_ + 0.38 * group) * 4.0) / 3.0 * 0.42 + 0.78, 1.0, far);
    }
    // photographs
    if (lookB.y > 0.0) {
        int i = lookMap[lookRole];
        vec3 photo = lookScan(i, p, lookFace), mean = lookPhotoAt(i, vec2(0.5)).rgb;
        mean = i == 0 ? vec3(0.052, 0.045, 0.008) : i == 1 ? vec3(0.26, 0.21, 0.15) : i == 2 ? vec3(0.17, 0.075, 0.06) : i == 3 ? vec3(0.33, 0.27, 0.23) : i == 4 ? vec3(0.13, 0.11, 0.09) : vec3(0.09);
        float lum = dot(photo, LOOK_LUMA) / dot(mean, LOOK_LUMA);
        // (half its own hue, all of its lights and darks)
        vec3 seen = base * mix(vec3(lum), photo / mean, 0.35);
        float wear = lookNoise(p * 0.7 + 3.0) * 0.6 + lookNoise(p * 2.9) * 0.4;
        seen = mix(seen, seen * vec3(0.72, 0.66, 0.58), smoothstep(0.5, 0.8, wear) * 0.6);
        base = mix(base, clamp(seen, 0.0, 1.0), lookB.y);
        lookBump = lum * 0.022 * lookB.y;
    }
    // paper: fibres and a cloudy sheet
    if (lookB.z > 0.0) base *= 1.0 + lookB.z * (0.16 * (lookNoise(p * vec3(60.0, 14.0, 60.0)) - 0.5) + 0.12 * (lookNoise(p * 11.0) - 0.5));
    // thumb marks, as bumps
    if (lookD.x > 0.0) lookBump += lookD.x * (0.030 * lookNoise(p * 4.5) + 0.010 * sin(lookNoise(p * 2.2) * 44.0) * smoothstep(0.45, 0.7, lookNoise(p * 3.1 + 40.0)));
    if (lookC.x > 0.0) base = mix(base, base * 1.45 + 0.035, lookEdge * lookC.x);
    else base *= 1.0 + lookEdge * lookC.x;
    base = mix(base, lookPaper, lookB.w);
    if (lookC.z > 0.5) base *= 0.10;
    base = mix(base, vec3(1.0), vThing.y * 0.8);
    diffuseColor.rgb = lookAlbedo = clamp(base, 0.0, 1.0);
}
`
const SURFACE = /* glsl */`
{
    vec3 flat_ = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    if (dot(flat_, normal) < 0.0) flat_ = -flat_;
    normal = normalize(mix(normal, flat_, lookA.y));
    if (lookBump != 0.0) {
        // (three.js' own bump, from a height in metres instead of a map)
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1); vec2 dh = vec2(dFdx(lookBump), dFdy(lookBump)) * (1.0 - smoothstep(0.02, 0.09, length(fwidth(vWorld))));
        normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
    }
    roughnessFactor = lookD.y; metalnessFactor = lookD.z;
    if (lookRole == ${ROLES.indexOf('ground')} || lookRole == ${ROLES.indexOf('soil')} || lookRole == ${ROLES.indexOf('leaf')} || lookRole == ${ROLES.indexOf('far')}) { roughnessFactor = max(roughnessFactor, 0.5); metalnessFactor *= 0.3; }
    if (lookRole == ${ROLES.indexOf('cloud')}) { roughnessFactor = 1.0; metalnessFactor = 0.0; }
}
`
/** The light's sum: how much of the sun is here, and the shade's own colour where it is not */
const LIGHT = /* glsl */`
float lookReach = clamp(dot(reflectedLight.directDiffuse, LOOK_LUMA) / max(1e-5, dot(material.diffuseColor, LOOK_LUMA) * lookSun * RECIPROCAL_PI), 0.0, 1.0);
{
    float shaded = 1.0 - smoothstep(0.02, 0.35, lookReach), l = dot(lookShade.rgb, LOOK_LUMA);
    // the same brightness, another hue; and a floor of it, so no dark goes brown or black
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), lookShade.rgb / max(l, 0.05), shaded * lookShade.a * 0.75);
    reflectedLight.indirectDiffuse += shaded * lookShade.a * lookShade.rgb * 0.018;
}
`
const OUT = /* glsl */`
if (lookToon.x > 0.0) {
    float b = lookToon.y, r = pow(lookReach, 0.8) * b, step_ = floor(r), lit = clamp((step_ + smoothstep(0.5 - lookToon.z, 0.5 + lookToon.z, r - step_)) / b, 0.0, 1.0);
    lit = b < 1.5 ? smoothstep(0.32 - lookToon.z, 0.32 + lookToon.z, lookReach) : lit;
    lit = mix(lit, 1.0, lookToon.w);
    vec3 shade = lookAlbedo * mix(vec3(0.62), lookShade.rgb * 0.78 + 0.16, min(1.0, 0.25 + lookShade.a * 0.75));
    vec3 toon = mix(shade, lookAlbedo * lookLit, lit);
    vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    toon *= 1.0 - lookA.x * (1.0 - max(0.0, wn.y)) * (0.6 + 0.4 * abs(wn.x));
    float edge = 1.0 - abs(dot(normalize(vViewPosition), normal));
    toon += lookAlbedo * lookC.w * smoothstep(0.68, 0.74, edge) * lit * 0.6;
    outgoingLight = mix(outgoingLight, toon, lookToon.x);
} else if (lookC.w > 0.0) outgoingLight += lookLit * lookC.w * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 4.0) * 0.5;
{
    vec3 own = lookColour[lookRole];
    outgoingLight += own * lookBurn[lookRole] * lookD.w * (1.0 - lookB.w);
    if (lookC.z > 0.0) {
        float glow = vHalf.x > 0.0 && vHalf.x < 60.0 ? lookEdge : 0.0;
        if (vHalf.x == 0.0) glow = smoothstep(0.55, 0.95, 1.0 - abs(dot(normalize(vViewPosition), normal)));
        // a wide floor has a grid
        if (vHalf.x > 60.0) { vec2 g = abs(fract(vWorld.xz * 0.5) - 0.5), w = fwidth(vWorld.xz) * 0.75 + 0.012; glow = 0.35 * max(1.0 - smoothstep(0.0, w.x, 0.5 - g.x), 1.0 - smoothstep(0.0, w.y, 0.5 - g.y)); own = vec3(0.1, 0.45, 0.8); }
        // (what one walks on glows least: who plays must stand out)
        if (lookRole <= ${ROLES.indexOf('rim')}) glow *= 0.32;
        // (at the same strength whatever the colour, so dark roles have lines too)
        vec3 pure = own / max(0.12, max(own.r, max(own.g, own.b)));
        outgoingLight += pure * glow * (lookC.z > 0.5 ? 2.2 : 0.25 * lookC.z);
    }
    outgoingLight = mix(outgoingLight, vec3(1.6), vThing.y * 0.5);
    float haze = smoothstep(0.0, 1.0, (length(vViewPosition) - lookHazeAt.x) / lookHazeAt.y) * lookHaze.a;
    if (lookRole == ${ROLES.indexOf('cloud')}) haze *= 0.45;
    outgoingLight = mix(outgoingLight, lookHaze.rgb, haze);
}
`

/** The one material of the playground */
export function lookMaterial() {
    const m = new PhysicalMaterial({color: 0xffffff})
    m.name = 'look'
    m.registerMaterialExtensions([{
        extraUniforms: U,
        parsFragmentSnippet: PARS,
        shaderExtender: (shader: {fragmentShader: string, vertexShader: string}) => {
            const put = (s: string, at: string, by: string) => {
                if (!s.includes(at)) console.error('look playground: the material’s shader has no', at)
                return s.replace(at, by)
            }
            shader.vertexShader = VERTEX_PARS + put(put(shader.vertexShader, '#include <project_vertex>', VERTEX + '\n#include <project_vertex>'), '#include <fog_vertex>', SNAP + '\n#include <fog_vertex>')
            let f = shader.fragmentShader
            f = put(f, '#include <alphamap_fragment>', ALBEDO + '\n#include <alphamap_fragment>')
            f = put(f, '#include <lights_physical_fragment>', SURFACE + '\n#include <lights_physical_fragment>')
            f = put(f, 'vec3 totalDiffuse =', LIGHT + '\nvec3 totalDiffuse =')
            f = put(f, '#include <opaque_fragment>', OUT + '\n#include <opaque_fragment>')
            shader.fragmentShader = f
        },
        computeCacheKey: 'look-playground',
        isCompatible: (mat: IMaterial) => mat === m,
    } as MaterialExtension])
    return m
}

let photos: Promise<void> | undefined
/** The photographs, when a look first asks for them */
export async function loadPhotos(anisotropy: number) {
    photos ??= Promise.all(MAPS.map(async m => {
        const t = await new TextureLoader().loadAsync(MAP_URL + m + '.jpg')
        t.wrapS = t.wrapT = RepeatWrapping
        t.colorSpace = SRGBColorSpace
        t.minFilter = LinearMipmapLinearFilter
        t.anisotropy = anisotropy
        ;(U as unknown as Record<string, {value: Texture}>)['lookPhoto_' + m].value = t
    })).then(() => undefined)
    return photos
}

/** Lays a surface on the material's uniforms; `k` is how much of its detail */
export function setSurface(s: Surface, k: number, lamps: number) {
    U.lookToon.value.set(s.toon, s.bands, Math.max(0.005, s.soft), s.flat)
    U.lookA.value.set(s.face, s.facet, s.paint * k, s.blotch * k)
    U.lookB.value.set(s.texels, s.scan * Math.min(1, k), s.paper * k, s.mono)
    U.lookC.value.set(s.edge * k, s.vary * k, s.neon, s.rim)
    U.lookD.value.set(s.prints * k, s.rough, s.metal, lamps)
}
