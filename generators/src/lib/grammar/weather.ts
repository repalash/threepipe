// Weathering of a grammar's materials (threepipe's own): a material extension (threepipe's MaterialExtension, made
// here from the registry's `weather` of a material and registered on it by the module) that darkens and roughens what
// is near the ground, draws a damp line, blackens the tops of pieces (soot) and wears their edges.
//
// Why this way: everything comes from the fragment's world height and two numbers per vertex of a generated piece
// (pieces-mesh.ts `weather`: its place in a bevel band, its height in the piece), so it holds under instancing (one
// mesh at many heights: the world height is the instance's), needs no texture of its own (an AO or a grime map would be
// per mesh, breaking the sharing), and costs a few instructions and one value noise per fragment. The alternatives:
// vertex colours are baked per mesh (one wall at two heights would need two meshes); AO maps and decals are per object.
// Meshes without the attribute (Bevy's, the kit pieces) get zeros (three.ts): grime and damp only, from the height.
//
// The ground is world y = `ground` (default 0: a lot's level, as the module builds it).

import type {MaterialExtension, Material} from 'threepipe'

/** A material's weathering in the registry: strengths 0 to 1, heights in metres, colours '#rrggbb' */
export interface GrammarWeatherData {
    /** darker and rougher near the ground, fading out by `grimeHeight` (default 1.2 m), toward `grimeColor` */
    grime?: number
    grimeHeight?: number
    grimeColor?: string
    /** a damp band, darker and glossier, below `dampHeight` (default 0.4 m), its edge wavering */
    damp?: number
    dampHeight?: number
    /** soot: the tops of pieces blackened from `sootFrom` of their height up (default 0.6), toward `sootColor` */
    soot?: number
    sootFrom?: number
    sootColor?: string
    /** worn edges: lighter and rougher on the bevels of generated pieces */
    edges?: number
    /** a large-scale variation of the colour (a second, macro scale over the textures' repeats), its size (default 3 m) */
    vary?: number
    varyScale?: number
    /** the ground's world height (default 0) */
    ground?: number
    /** the noise's size, metres (default 0.7) */
    noise?: number
    /** faded by sun and rain: the colour washed toward its grey (0 none, 1 grey): a strong texture's dye toned down */
    fade?: number
}

/** The keys of GrammarWeatherData and their ranges */
export const WEATHER_KEYS: Record<keyof GrammarWeatherData, 'strength' | 'metres' | 'colour' | 'fraction' | 'height'> = {
    grime: 'strength', grimeHeight: 'metres', grimeColor: 'colour', damp: 'strength', dampHeight: 'metres', soot: 'strength',
    sootFrom: 'fraction', sootColor: 'colour', edges: 'strength', vary: 'strength', varyScale: 'metres', ground: 'height', noise: 'metres', fade: 'strength',
}

/** The parts of threepipe's namespace the extension needs (a colour's sRGB to linear) */
export interface WeatherNamespace {
    Color: new () => {setStyle(style: string, colorSpace?: string): unknown}
    SRGBColorSpace: string
}

const VERTEX_PARS = /* glsl */`
attribute vec2 weather;
varying vec2 vWeather;
varying vec3 vWeatherWorld;
`

const VERTEX = /* glsl */`
vWeather = weather;
vec4 weatherWorld = vec4(transformed, 1.0);
// in three's order (project_vertex): a BatchedMesh's piece matrix, then an InstancedMesh's (batchingMatrix is declared
// by batching_vertex at the top of main)
#ifdef USE_BATCHING
weatherWorld = batchingMatrix * weatherWorld;
#endif
#ifdef USE_INSTANCING
weatherWorld = instanceMatrix * weatherWorld;
#endif
vWeatherWorld = (modelMatrix * weatherWorld).xyz;
`

const FRAGMENT_PARS = /* glsl */`
varying vec2 vWeather;
varying vec3 vWeatherWorld;
uniform vec4 weatherGrime;      // strength, fade height, ground, noise size
uniform vec3 weatherGrimeColor;
uniform vec2 weatherDamp;       // strength, height
uniform vec2 weatherSoot;       // strength, from (a fraction of the piece's height)
uniform vec3 weatherSootColor;
uniform float weatherEdges;
uniform vec2 weatherVary;       // strength, size
uniform float weatherFade;
float weatherHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}
float weatherNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(weatherHash(i), weatherHash(i + vec2(1.0, 0.0)), u.x), mix(weatherHash(i + vec2(0.0, 1.0)), weatherHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`

// after the colour (and the maps' colour) is known: diffuseColor; the roughness change is kept for after the roughness
const FRAGMENT_COLOR = /* glsl */`
float weatherH = vWeatherWorld.y - weatherGrime.z;
vec2 weatherP = vec2(vWeatherWorld.x + vWeatherWorld.z, vWeatherWorld.y) / max(weatherGrime.w, 1e-3);
float weatherN = 0.65 * weatherNoise(weatherP) + 0.35 * weatherNoise(weatherP * 3.1 + 7.0);
float weatherGrimeF = weatherGrime.x * (1.0 - smoothstep(0.0, weatherGrime.y * (0.55 + 0.9 * weatherN), weatherH));
float weatherDampF = weatherDamp.x * (1.0 - smoothstep(-0.03, 0.03, weatherH - weatherDamp.y * (0.8 + 0.4 * weatherN)));
float weatherSootF = weatherSoot.x * smoothstep(weatherSoot.y, 1.0, vWeather.y + 0.2 * (weatherN - 0.5));
float weatherEdgeF = weatherEdges * smoothstep(0.15, 0.85, vWeather.x) * (0.5 + weatherN);
// the macro variation: two octaves of noise across the surfaces, metres apart (breaks a texture's visible repeats)
vec2 weatherQ = vec2(vWeatherWorld.x - 0.7 * vWeatherWorld.z, 0.6 * vWeatherWorld.y + vWeatherWorld.z) / max(weatherVary.y, 1e-3);
float weatherV = 0.7 * weatherNoise(weatherQ) + 0.3 * weatherNoise(weatherQ * 2.3 + 3.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), weatherFade);
diffuseColor.rgb *= 1.0 + weatherVary.x * 1.3 * (weatherV - 0.5);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * weatherGrimeColor, weatherGrimeF);
diffuseColor.rgb *= 1.0 - 0.55 * weatherDampF;
diffuseColor.rgb = mix(diffuseColor.rgb, weatherSootColor, weatherSootF);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(dot(diffuseColor.rgb, vec3(0.333))), diffuseColor.rgb, 0.6) * 1.35 + 0.03, clamp(weatherEdgeF, 0.0, 1.0));
float weatherRough = 0.2 * weatherGrimeF - 0.45 * weatherDampF + 0.1 * weatherSootF + 0.15 * weatherEdgeF;
`

const FRAGMENT_ROUGHNESS = /* glsl */`
roughnessFactor = clamp(roughnessFactor + weatherRough, 0.04, 1.0);
`

/** `code` put after the line `marker` of a shader (the marker kept); an error when the shader has no such line */
function after(shader: string, marker: string, code: string): string {
    const i = shader.indexOf(marker)
    if (i < 0) throw new Error(`grammar weather: the shader has no ${marker}`)
    return shader.slice(0, i + marker.length) + '\n' + code + shader.slice(i + marker.length)
}

/** The extension's shader changes, as strings (the include markers of three's physical material) */
export const WEATHER_SHADER = {
    vertexPars: VERTEX_PARS, vertex: VERTEX, vertexAfter: '#include <project_vertex>',
    fragmentPars: FRAGMENT_PARS, fragmentColor: FRAGMENT_COLOR, colorAfter: '#include <color_fragment>',
    fragmentRoughness: FRAGMENT_ROUGHNESS, roughnessAfter: '#include <roughnessmap_fragment>',
}

/**
 * The weathering of `data` as a threepipe material extension (register it on one material: its uniforms are that
 * material's). Colours are sRGB, the uniforms linear.
 */
export function weatherExtension(THREE: WeatherNamespace, data: GrammarWeatherData): MaterialExtension {
    const colour = (hex: string) => {
        const c = new THREE.Color() as unknown as {setStyle(s: string, cs?: string): {r: number, g: number, b: number}}
        const v = c.setStyle(hex, THREE.SRGBColorSpace)
        return [v.r, v.g, v.b]
    }
    // the uniforms' values as arrays (three.js takes an array for a vec2, vec3, vec4)
    const uniforms = {
        weatherGrime: {value: [data.grime ?? 0, data.grimeHeight ?? 1.2, data.ground ?? 0, data.noise ?? 0.7]},
        weatherGrimeColor: {value: colour(data.grimeColor ?? '#43362a')},
        weatherDamp: {value: [data.damp ?? 0, data.dampHeight ?? 0.4]},
        weatherSoot: {value: [data.soot ?? 0, data.sootFrom ?? 0.6]},
        weatherSootColor: {value: colour(data.sootColor ?? '#1b1814')},
        weatherEdges: {value: data.edges ?? 0},
        weatherVary: {value: [data.vary ?? 0, data.varyScale ?? 3]},
        weatherFade: {value: data.fade ?? 0},
    }
    return {
        extraUniforms: uniforms,
        parsVertexSnippet: VERTEX_PARS,
        parsFragmentSnippet: FRAGMENT_PARS,
        shaderExtender: shader => {
            shader.vertexShader = after(shader.vertexShader, WEATHER_SHADER.vertexAfter, VERTEX)
            shader.fragmentShader = after(after(shader.fragmentShader, WEATHER_SHADER.colorAfter, FRAGMENT_COLOR), WEATHER_SHADER.roughnessAfter, FRAGMENT_ROUGHNESS)
        },
        computeCacheKey: 'grammar-weather-3',
        isCompatible: (m: Material) => (m as {isMeshStandardMaterial?: boolean}).isMeshStandardMaterial === true,
    } as MaterialExtension
}
