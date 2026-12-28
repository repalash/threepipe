import {Color, Data3DTexture, DoubleSide, IMaterial, LinearFilter, LinearMipmapLinearFilter, MaterialExtension, PhysicalMaterial, RedFormat, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, Vector3, Vector4} from 'threepipe'
import {random} from './games/types.js'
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
    heroB: 'cloth', skin: 'cloth', enemy: 'cloth', enemyB: 'cloth', hazard: 'cloth', pickup: 'cloth', accent: 'cloth', white: 'stone', dark: 'wood', far: 'grass', cloud: 'cloth', lamp: 'cloth', snake: 'cloth', snakeB: 'cloth', dino: 'cloth', dinoB: 'cloth', water: 'cloth', glass: 'cloth', pipe: 'cloth', pipeB: 'cloth',
}
/** What burns when lamps are lit: windows and signs fully, what one gathers a little */
const BURNS: Partial<Record<Role, number>> = {lamp: 1, pickup: 0.22, hazard: 0.12, accent: 0.1}

/** Random numbers, 32 by 32 by 32, smoothed between by the graphics card */
function noiseMap() {
    const n = 32, rand = random(11), t = new Data3DTexture(Uint8Array.from({length: n * n * n}, () => Math.floor(rand() * 256)), n, n, n)
    t.format = RedFormat
    t.minFilter = t.magFilter = LinearFilter
    t.wrapS = t.wrapT = t.wrapR = RepeatWrapping
    t.unpackAlignment = 1
    t.needsUpdate = true
    return t
}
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
    lookNoiseMap: {value: noiseMap()},
    /** seconds; how grown over the land is (0..1); half the width of a dot (metres a metre off) */
    lookTime: {value: 0},
    lookGrass: {value: 0},
    /** leaves over the scene: how much they take, the size of their gaps, the clear pool's radius; how far a line's edge is soft */
    lookLeaves: {value: new Vector4(0, 1, 5, 0)},
    lookPoolAt: {value: new Vector3()},
    /** ink on edges: its colour, its width (pixels) */
    lookInk: {value: new Vector4()},
    /** a toon's dots, its highlight */
    lookDrawn: {value: new Vector4()},
    /** steps down the screen that points snap to (0: none), the screen's width by height; a number for each redrawn picture */
    lookSnap: {value: new Vector3(0, 1, 0)},
}

const VERTEX_PARS = /* glsl */`
attribute vec2 aRole; attribute vec3 aIn, aHalf;
#ifdef USE_INSTANCING
attribute vec4 aThing;
#endif
flat varying vec3 vRole; varying vec3 vIn, vHalf, vLocal, vWorld; varying vec2 vThing;
uniform vec3 lookSnap; uniform float lookTime;
`
const VERTEX = /* glsl */`
{
    vec4 w = vec4(transformed, 1.0); vec3 big = vec3(1.0); float seed = 0.0, still = 0.0, flash = 0.0;
#ifdef USE_INSTANCING
    w = instanceMatrix * w; big = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    seed = aThing.x; still = aThing.y; flash = aThing.z;
#endif
#ifdef LOOK_PLANT
    // the wind: long gusts over the land, a quick tremble in each leaf
    {
        vec3 at = (modelMatrix * w).xyz; float gust = sin(at.x * 0.35 + at.z * 0.2 - lookTime * 1.3) * 0.5 + 0.5, k = aIn.z * (0.35 + 0.9 * gust);
        vec3 d = vec3(sin(lookTime * 2.1 + at.x * 1.7 + at.z * 1.1), 0.0, cos(lookTime * 1.7 + at.x * 1.3 - at.z * 1.9)) * 0.035 * k + vec3(0.05 * k * gust, 0.0, 0.0) + 0.012 * k * sin(lookTime * 7.0 + position.yzx * 23.0);
#ifdef USE_INSTANCING
        d = transpose(mat3(instanceMatrix)) * d / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
#endif
        transformed += d;
    }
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
uniform vec3 lookPaper, lookLit, lookSunDir, lookSnap; uniform vec4 lookToon, lookA, lookB, lookC, lookD, lookShade, lookHaze, lookHazeAt, lookLeaves, lookInk, lookDrawn; uniform highp sampler3D lookNoiseMap; uniform vec3 lookPoolAt; uniform float lookSun, lookTime, lookGrass;
const vec3 LOOK_LUMA = vec3(0.2126, 0.7152, 0.0722);
float lookHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
/* soft noise from a texture, 32 on a side and round: one look-up where hashing eight corners took most of a frame */
float lookNoise(vec3 p) { vec3 i = floor(p), f = p - i; return texture(lookNoiseMap, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0).r; }
/* the sun that comes through the leaves over a place: 0..1. Gaps of three sizes, more of them round the one who plays */
float lookThrough(vec3 w) {
    if (lookLeaves.x <= 0.0) return 1.0;
    vec2 q = (w.xz + lookSunDir.xz / max(0.25, lookSunDir.y) * (6.0 - w.y)) / lookLeaves.y;
    float n = 0.46 * lookNoise(vec3(q * 0.42, 3.0)) + 0.32 * lookNoise(vec3(q * 1.25, 9.0 + lookTime * 0.05)) + 0.22 * lookNoise(vec3(q * 3.6, 17.0 + lookTime * 0.12));
    vec2 away = (w.xz - lookPoolAt.xz) * vec2(0.62, w.z < lookPoolAt.z ? 1.5 : 0.9); float near = 1.0 - smoothstep(lookLeaves.z * 0.45, lookLeaves.z * 1.25, length(away));
    if (lookLeaves.y > 30.0) return mix(1.0, near, lookLeaves.x);
    return mix(1.0, smoothstep(0.47, 0.545, n + mix(-0.10, 0.14, near)), lookLeaves.x);
}
vec4 lookPhotoAt(int i, vec2 uv) {
${MAPS.map((m, i) => `    if (i == ${i}) return texture2D(lookPhoto_${m}, uv);`).join('\n')}
    return vec4(0.5);
}
vec3 lookPhotoMean(int i) {
${MAPS.map((m, i) => `    if (i == ${i}) return textureLod(lookPhoto_${m}, vec2(0.5), 16.0).rgb;`).join('\n')}
    return vec3(0.5);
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
vec3 lookAlbedo; float lookBump = 0.0, lookEdge = 0.0, lookLine = 0.0;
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
        lookLine = 1.0 - smoothstep(lookInk.w * 0.35, lookInk.w * 0.35 + 0.8, edge / max(1e-5, pixel * 0.62));
        lookLine *= 1.0 - smoothstep(0.03, 0.09, pixel);
        if (lookC.z > 0.5) lookEdge = 1.0 - smoothstep(0.018, 0.03 + pixel, edge);
    }
#ifdef LOOK_PLANT
    // a leaf, a blade: its own tone; the lightest ones yellower, the dark inside bluer
    if (lookRole == ${ROLES.indexOf('leaf')} || lookRole == ${ROLES.indexOf('leafB')} || lookRole == ${ROLES.indexOf('ground')}) {
        float tone = vIn.x; if (lookRole == ${ROLES.indexOf('ground')}) tone *= 0.72 + 0.62 * smoothstep(0.25, 0.75, lookNoise(vWorld * vec3(0.5, 0.0, 0.5)) * 0.65 + lookNoise(vWorld * vec3(1.7, 0.0, 1.7) + 4.0) * 0.35);
        base *= tone * mix(vec3(0.80, 1.0, 1.12), vec3(1.0), smoothstep(0.35, 0.8, tone));
        base = mix(base, base * vec3(1.42, 1.14, 0.62), smoothstep(0.85, 1.55, tone) * 0.75);
    } else base *= vIn.x;
#else
    // painted: patches at three sizes, warm above, cool at the foot
    if (lookA.z > 0.0) {
    float brush = lookNoise(p * 0.55) * 0.5 + lookNoise(p * 1.7 + 9.0) * 0.32 + lookNoise(p * vec3(5.0, 2.2, 5.0) + 21.0) * 0.18;
    float up = wide ? 0.5 : vIn.y * 0.5 + 0.5;
    vec3 painted = base * (0.72 + 0.56 * smoothstep(0.25, 0.75, brush)) * mix(vec3(0.86, 0.88, 1.02), vec3(1.10, 1.06, 0.94), up);
    painted *= 0.94 + 0.12 * step(0.5, fract(brush * 5.0));
    base = mix(base, painted, lookA.z);
    }
    // the land's sides are earth and rock, and green creeps over stone from above
    if (wide && lookRole == ${ROLES.indexOf('ground')} && abs(lookFace.y) < 0.5) {
        // (strata where things are painted or real; plain earth where all is plain)
        base = lookColour[${ROLES.indexOf('soil')}] * 0.8;
        if (lookA.z + lookB.y + lookA.w > 0.0) {
        float lay = lookNoise(vec3(vWorld.x * 0.7, vWorld.y * 2.6, 3.0)) * 0.6 + lookNoise(vec3(vWorld.x * 2.1, vWorld.y * 5.0, 8.0)) * 0.4;
        base = mix(lookColour[${ROLES.indexOf('soil')}], lookColour[${ROLES.indexOf('stone')}], smoothstep(0.28, 0.5, lay)) * (0.34 + 0.34 * lay);
        }
    }
    if (lookGrass > 0.0 && lookB.w < 0.5 && (lookRole == ${ROLES.indexOf('stone')} || lookRole == ${ROLES.indexOf('soil')} || lookRole == ${ROLES.indexOf('block')} && vThing.x > 0.5)) {
        float creep = lookNoise(p * 1.5) * 0.55 + lookNoise(p * 5.0) * 0.3 + 0.15 * lookNoise(p * 17.0), top = vHalf.x > 0.0 ? smoothstep(-0.2, 1.0, vIn.y) : smoothstep(0.1, 0.9, lookFace.y);
        base = mix(base, lookColour[${ROLES.indexOf('ground')}] * (0.75 + 0.6 * lookNoise(p * 9.0)), lookGrass * smoothstep(0.66, 0.74, creep + 0.26 * top * top - (lookRole == ${ROLES.indexOf('block')} ? 0.13 : 0.0)) * 0.8);
    }
    // a path over grown land: it is trodden in the middle, the grass comes in from both sides and hangs over the edge
    if (lookGrass > 0.0 && lookRole == ${ROLES.indexOf('path')} && vHalf.x == 0.0) {
        float rag = 0.55 * lookNoise(p * vec3(0.55, 0.0, 0.55) + 2.0) + 0.30 * lookNoise(p * vec3(2.3, 0.0, 2.3)) + 0.15 * lookNoise(p * vec3(9.0, 0.0, 9.0));
        vec3 green = lookColour[${ROLES.indexOf('ground')}] * (0.42 + 0.3 * lookNoise(p * 6.0));
        if (lookFace.y > 0.5) { base *= 0.80 + 0.34 * lookNoise(p * vec3(3.1, 0.0, 3.1) + 8.0) + 0.10 * lookNoise(p * 14.0); base = mix(base, green, lookGrass * smoothstep(0.80, 0.98, abs(vWorld.z) + 0.75 * (rag - 0.5))); }
        else base = mix(lookColour[${ROLES.indexOf('soil')}] * (0.55 + 0.5 * lookNoise(p * vec3(2.2, 7.0, 2.2))), green * 0.8, lookGrass * smoothstep(0.42, 0.58, vIn.y * 0.5 + 0.5 + 0.8 * (rag - 0.5)));
    }
    // the land under its grass
    if (wide) base *= mix(1.0, 0.52, lookGrass);
    // a tiny texture stretched wide: soft stains four to a tile
    if (lookA.w > 0.0) base *= mix(1.0, 0.55 + 0.9 * (lookNoise(p * 4.0) * 0.6 + lookNoise(p * 1.1 + 5.0) * 0.4), lookA.w);
    // square dots
    if (lookB.x > 0.0) {
        vec3 cell = floor(p * lookB.x + lookFace * 0.01); float dot_ = lookHash(cell + 50.0), group = lookHash(floor(cell / 3.0) + 9.0), far = smoothstep(0.03, 0.12, pixel);
        base *= mix(floor((0.62 * dot_ + 0.38 * group) * 4.0) / 3.0 * 0.42 + 0.78, 1.0, far);
    }
    // photographs
    if (lookB.y > 0.0) {
        int i = lookMap[lookRole];
        // (its own average is its smallest mip)
        vec3 photo = lookScan(i, p, lookFace), mean = lookPhotoMean(i);
        float lum = dot(photo, LOOK_LUMA) / dot(mean, LOOK_LUMA);
        // (half its own hue, all of its lights and darks)
        vec3 seen = base * mix(vec3(lum), photo / mean, 0.35);
        float wear = lookNoise(p * 0.7 + 3.0) * 0.6 + lookNoise(p * 2.9) * 0.4;
        seen = mix(seen, seen * vec3(0.72, 0.66, 0.58), smoothstep(0.5, 0.8, wear) * 0.6);
        base = mix(base, clamp(seen, 0.0, 1.0), lookB.y);
        lookBump = lum * 0.009 * lookB.y;
    }
    // paper: fibres and a cloudy sheet
    if (lookB.z > 0.0) base *= 1.0 + lookB.z * (0.16 * (lookNoise(p * vec3(60.0, 14.0, 60.0)) - 0.5) + 0.12 * (lookNoise(p * 11.0) - 0.5));
    // thumb marks, as bumps
    if (lookD.x > 0.0) lookBump += lookD.x * (0.030 * lookNoise(p * 4.5) + 0.010 * sin(lookNoise(p * 2.2) * 44.0) * smoothstep(0.45, 0.7, lookNoise(p * 3.1 + 40.0)));
    if (lookC.x > 0.0) base = mix(base, base * 1.45 + 0.035, lookEdge * lookC.x);
    else base *= 1.0 + lookEdge * lookC.x;
    if (lookRole == ${ROLES.indexOf('water')}) {
        // running water, after the RTS look lab's: drawn out along its way, quick in the middle, a pale band of sky here and
        // there; clear at the bank, where the stones of its bed show; a net of light, foam where it meets the wall
        float s = vWorld.x, a = vWorld.z, t = lookTime, bank = abs(a) < 1.6 ? 0.75 : a - 1.5;
        #define N2(q) lookNoise(vec3(q, 5.0))
        float bend = 0.9 * N2(vec2(s * 0.30 + t * 0.35, a * 0.7)), l1 = N2(vec2(s * 0.42 + t * 0.95, a * 1.9 + bend)), l2 = N2(vec2(s * 0.95 + t * 1.7, a * 4.6 + bend * 1.6)), line = 0.6 * l1 + 0.4 * l2;
        float deep = smoothstep(0.25, 1.9, bank + 0.7 * (N2(vWorld.xz * 0.8) - 0.5)), band = smoothstep(0.50, 0.68, N2(vec2(s * 0.13 + t * 0.10, a * 0.55 + 4.0)));
        vec3 own = lookColour[lookRole], pale = own * vec3(0.95, 1.12, 1.05), dark = own * vec3(0.16, 0.36, 0.52);
        base = mix(mix(pale, dark, 0.45), dark, deep) * (0.78 + 0.46 * smoothstep(0.34, 0.66, line));
        base = mix(base, pale * 1.15, 0.38 * band * smoothstep(0.42, 0.60, line));
        // (not where all is flat colour)
        if (lookToon.x < 0.5) {
            vec2 g = vWorld.xz * 2.7 + 0.10 * vec2(l2, l1), i = floor(g), f = fract(g), who = vec2(0.0); float near = 9.0;
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), h = o + 0.15 + 0.7 * vec2(lookHash(vec3(i + o, 1.0)), lookHash(vec3(i + o, 57.0))) - f; float d = dot(h, h) * (0.8 + 0.7 * lookHash(vec3(i + o, 11.0))); if (d < near) { near = d; who = i + o; } }
            vec3 stone = lookColour[${ROLES.indexOf('stone')}] * (0.35 + 0.65 * lookHash(vec3(who, 5.0))) * mix(vec3(0.7, 1.0, 1.0), vec3(1.0), 0.4);
            base = mix(base, mix(pale * 0.6, stone, 1.0 - smoothstep(0.10, 0.17, near)), 0.55 * (1.0 - smoothstep(0.1, 1.0, bank + 0.4 * (l1 - 0.5))));
            vec2 q = vWorld.xz + 0.35 * vec2(N2(vWorld.xz * 0.9 + t * 0.23), N2(vWorld.xz * 0.9 + 9.0 - t * 0.19));
            float n1 = 1.0 - abs(2.0 * N2(q * 1.25 + vec2(t * 0.21, t * 0.13)) - 1.0), n2 = 1.0 - abs(2.0 * N2(q * 1.7 + vec2(-t * 0.17, t * 0.24) + 17.0) - 1.0);
            base += vec3(0.62, 0.88, 0.90) * (pow(max(0.0, min(n1, n2)), 5.0) * 1.1 + 0.25 * pow(n1 * n2, 4.0)) * (1.0 - 0.6 * deep);
        }
        base += vec3(0.50, 0.58, 0.58) * smoothstep(0.70, 0.77, l2 * 0.75 + l1 * 0.25);
        base = mix(base, vec3(0.82, 0.92, 0.94), 0.85 * (1.0 - smoothstep(0.03, 0.07 + 0.22 * N2(vec2(s * 2.3 + t * 0.5, t * 0.3)), abs(a - 1.5))));
        lookBump = 0.055 * (0.6 * l1 + 0.3 * l2 + 0.1 * N2(vWorld.xz * vec2(5.1, 6.7) + vec2(t * 1.9, t * 0.5)));
    }
#endif
    base = mix(base, lookPaper, lookB.w);
    if (lookC.z > 0.5) base *= 0.10;
    base = mix(base, vec3(1.0), vThing.y * 0.8);
    diffuseColor.rgb = lookAlbedo = clamp(base, 0.0, 1.0);
}
`
const SURFACE = /* glsl */`
#ifdef LOOK_PLANT
// a leaf is lit as the crown it belongs to, whichever side of it shows
normal *= faceDirection; nonPerturbedNormal *= faceDirection; roughnessFactor = max(0.55, lookD.y); metalnessFactor = 0.0;
#else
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
    if (lookRole == ${ROLES.indexOf('water')}) { roughnessFactor = 0.12; metalnessFactor = 0.0; }
}
#endif
`
/** The light's sum: how much of the sun is here, and the shade's own colour where it is not */
const LIGHT = /* glsl */`
float lookOpen = lookThrough(vWorld);
// (who plays, who is met and what is hit catch the light wherever they are)
if (lookLeaves.x > 0.0 && (vThing.x < 0.5 || vWorld.z > -1.0 && (lookRole == ${ROLES.indexOf('block')} || lookRole == ${ROLES.indexOf('blockB')} || lookRole == ${ROLES.indexOf('pickup')} || lookRole == ${ROLES.indexOf('white')}))) lookOpen = max(lookOpen, lookLeaves.y > 30.0 ? 0.9 : 0.4);
reflectedLight.directDiffuse *= lookOpen; reflectedLight.directSpecular *= lookOpen;
float lookReach = clamp(dot(reflectedLight.directDiffuse, LOOK_LUMA) / max(1e-5, dot(material.diffuseColor, LOOK_LUMA) * lookSun * RECIPROCAL_PI), 0.0, 1.0);
{
    float shaded = 1.0 - smoothstep(0.02, 0.35, lookReach), l = dot(lookShade.rgb, LOOK_LUMA);
    // the same brightness, another hue; and a floor of it, so no dark goes brown or black
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), min(vec3(2.1), lookShade.rgb / max(l, 0.05)), shaded * lookShade.a * (vThing.x < 0.5 ? 0.38 : 0.75));
    reflectedLight.indirectDiffuse += shaded * lookShade.a * lookShade.rgb * 0.018;
    // (who plays and what matters to them is never lost in the shade)
    if (vThing.x < 0.5) reflectedLight.indirectDiffuse *= 1.0 + 0.9 * shaded * step(0.01, lookLeaves.x);
}
`
const OUT = /* glsl */`
if (lookToon.x > 0.0) {
    float b = lookToon.y, r = pow(lookReach, 0.8) * b, step_ = floor(r), lit = clamp((step_ + smoothstep(0.5 - lookToon.z, 0.5 + lookToon.z, r - step_)) / b, 0.0, 1.0);
    lit = b < 1.5 ? smoothstep(0.32 - lookToon.z, 0.32 + lookToon.z, lookReach) : lit;
    lit = mix(lit, 1.0, lookToon.w);
    vec3 shade = lookAlbedo * mix(vec3(0.62), lookShade.rgb * 0.78 + 0.16, min(1.0, 0.25 + lookShade.a * 0.75));
    // where the light ends it ends in dots, as printed
    if (lookDrawn.x > 0.0) {
        vec2 g = mat2(0.866, -0.5, 0.5, 0.866) * gl_FragCoord.xy / (6.5 * lookDrawn.z); float r = length(fract(g) - 0.5), k = smoothstep(0.02, 0.32, lookReach);
        shade *= 1.0 - 0.16 * lookDrawn.x * (1.0 - smoothstep(0.40 - 0.44 * k, 0.47 - 0.44 * k, r));
    }
    vec3 toon = mix(shade, lookAlbedo * lookLit, lit);
    vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    toon *= 1.0 - lookA.x * (1.0 - max(0.0, wn.y)) * (0.6 + 0.4 * abs(wn.x));
    if (lookDrawn.y > 0.0) {
        vec3 eye = normalize(cameraPosition - vWorld), h = normalize(eye + lookSunDir);
        toon = mix(toon, min(vec3(1.0), lookAlbedo * 1.25 + 0.30), smoothstep(0.955, 0.962, dot(wn, h)) * lit * lookDrawn.y * step(0.5, 1.0 - step(60.0, vHalf.x)) * 0.8);
    }
    float edge = 1.0 - abs(dot(normalize(vViewPosition), normal));
    toon += lookAlbedo * lookC.w * smoothstep(0.68, 0.74, edge) * lit * 0.6;
    outgoingLight = mix(outgoingLight, toon, lookToon.x);
} else if (lookB.w < 0.5 && vThing.x < 0.5 && lookC.z < 0.6) {
    // (a thin light round who plays and whom they meet, as from a lamp behind: they part from what is behind them)
    float away = 1.0 - abs(dot(normalize(vViewPosition), normal)), above = 0.5 + 0.5 * normalize((vec4(normal, 0.0) * viewMatrix).xyz).y;
    outgoingLight += (lookAlbedo * 0.7 + 0.3) * lookLit * (0.55 * pow(away, 3.0) * above + lookC.w * 0.5 * pow(away, 4.0));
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
    outgoingLight = mix(outgoingLight, lookInk.rgb, lookLine * step(0.01, lookInk.w));
    float haze = smoothstep(0.0, 1.0, (length(vViewPosition) - lookHazeAt.x) / lookHazeAt.y) * lookHaze.a;
    if (lookRole == ${ROLES.indexOf('cloud')}) haze *= 0.45;
    outgoingLight = mix(outgoingLight, lookHaze.rgb, haze);
}
`

/** The one material of the playground; `plant`: the same for leaves and blades, seen from both sides, moved by the wind */
export function lookMaterial(plant = false) {
    const m = new PhysicalMaterial({color: 0xffffff, ...plant ? {side: DoubleSide, shadowSide: DoubleSide} : {}})
    m.name = plant ? 'look-plant' : 'look'
    // (all things share it: without this, one mesh that goes takes the compiled shader with it, and the next picture waits)
    m.userData.disposeOnIdle = false
    m.registerMaterialExtensions([{
        extraUniforms: U,
        extraDefines: plant ? {['LOOK_PLANT']: 1} : {},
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
        computeCacheKey: 'look-playground' + (plant ? '-plant' : ''),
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
    U.lookDrawn.value.set(s.dots * Math.min(1, k), s.shine, U.lookDrawn.value.z || 1, 0)
    U.lookToon.value.set(s.toon, s.bands, Math.max(0.005, s.soft), s.flat)
    U.lookA.value.set(s.face, s.facet, s.paint * k, s.blotch * k)
    U.lookB.value.set(s.texels, s.scan * Math.min(1, k), s.paper * k, s.mono)
    U.lookC.value.set(s.edge * k, s.vary * k, s.neon, s.rim)
    U.lookD.value.set(s.prints * k, s.rough, s.metal, lamps)
}
