import {
    BufferAttribute, BufferGeometry, Color, DataTexture, type ITexture, Mesh, type MaterialExtension, PhysicalMaterial, PlaneGeometry, RepeatWrapping, RGBAFormat,
    LinearFilter, SRGBColorSpace, type Texture, type ThreeViewer, UnsignedByteType, Vector3,
} from 'threepipe'
import {TILE} from '../sim/defs.js'
import {type GameMap, Ground} from '../sim/map.js'
import {hash3, perlin2, permutation} from '../sim/rng.js'
import type {WarFog} from './fog.js'

// The water (after the Meadow waterfront's: its waves, its Fresnel and its sun glint; the mirror left out, as the view
// looks down on the river and the sky's reflection, from the environment, carries it): a material extension on the
// water's plane. Waves are a sum of four travelling sines in the world (their slope the surface's normal, so the
// sun and the sky glint on them); the colour goes from a clear sandy green at the bank to a deep blue-green with the
// depth under it (a texture of the depth below the water level per tile corner); a broken foam line where it is
// shallowest; more opaque with depth, more reflective at a grazing view.
const WATER_VERTEX_PARS = 'varying vec3 vWaterWorld;'
const WATER_VERTEX = 'vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;'
/** What the look's shading takes from the ground's and the water's own (looklab/style.ts has the same lines) */
const GIVEN = /* glsl */`
#ifndef LAB_GIVEN
#define LAB_GIVEN
// (for the look's shading, looklab/style.ts: how much is grass here, the clean colour of what is not; the water's depth)
float labGrass = 0.0; vec3 labBare = vec3(-1.0); float labDepth = -1.0; float labFoam = 0.0;
#endif
`
const WATER_FRAGMENT_PARS = GIVEN + `
varying vec3 vWaterWorld;
uniform float waterTime;
uniform sampler2D waterDepth;
uniform vec2 waterSize; // the depth texture's size (tile corners, 2 m apart)
float waterHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float waterNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), u.x), mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// the waves' slope (d height / dx, dz)
vec2 waterSlope(vec2 p, float t) {
    vec2 g = vec2(0.0);
    vec4 dx = vec4(0.83, -0.41, 0.21, -0.68), dz = vec4(0.27, 0.71, -0.93, -0.33);
    vec4 k = vec4(0.62, 0.95, 1.6, 2.7), a = vec4(0.05, 0.034, 0.02, 0.011), w = vec4(1.1, 1.45, 2.1, 2.9);
    for (int i = 0; i < 4; i++) {
        float ph = (p.x * dx[i] + p.y * dz[i]) * k[i] - t * w[i];
        g += vec2(dx[i], dz[i]) * k[i] * a[i] * cos(ph);
    }
    return g;
}
`
const WATER_NORMAL = `
{
    vec2 wSlope = waterSlope(vWaterWorld.xz, waterTime);
    wSlope += (vec2(waterNoise(vWaterWorld.xz * 1.7 + waterTime * 0.3), waterNoise(vWaterWorld.zx * 1.7 - waterTime * 0.27)) - 0.5) * 0.08;
    vec3 wN = normalize(vec3(-wSlope.x, 1.0, -wSlope.y));
    normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);
}
`
const WATER_COLOR = `
{
    float wDepth = texture2D(waterDepth, (vWaterWorld.xz / 2.0 + 0.5) / waterSize).r * 4.0;
    vec3 wShallow = vec3(0.15, 0.2, 0.15), wDeep = vec3(0.026, 0.06, 0.066);
    diffuseColor.rgb = mix(wShallow, wDeep, smoothstep(0.05, 2.2, wDepth));
    // foam: a broken line at the bank, moving
    float wFoam = (1.0 - smoothstep(0.01, 0.09, wDepth)) * smoothstep(0.55, 0.8, waterNoise(vWaterWorld.xz * 2.3 + vec2(waterTime * 0.4, -waterTime * 0.25)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.82, 0.78), wFoam * 0.6);
    // more opaque with depth and at a grazing view (the Fresnel), the bank's sand showing through the shallows
    float wFresnel = 0.174 + 0.56 * pow(1.0 - abs(dot(normalize(vViewPosition), vec3(0.0, 0.0, 1.0))), 2.48);
    labDepth = wDepth; labFoam = wFoam;
    diffuseColor.a = clamp(mix(0.32, 0.92, smoothstep(0.0, 1.2, wDepth)) + wFresnel * 0.12 + wFoam * 0.4, 0.0, 1.0);
}
`

// The ground: a mesh on the map's tile corners, its look a blend of the catalog's grass, dirt and rock (Poly Haven,
// CC0) by per-vertex weights (grass, dirt, rock, sand) from the ground classes, the height and the slope, with a slow
// tint across it so the textures don't show their repeats. Paths appear where units walk often (a trodden weight per
// vertex that grows with the traffic and fades slowly), so a village wears its own lanes. Water is a plane over the
// low ground. The ground follows the map's heights when a building flattens its lot.

const URLS = {
    dirt: 'https://files.threepipe.org/a/46cd4267c287a763/dirt_floor.pmat',
    rock: 'https://files.threepipe.org/a/1aa05ac7a00be128/rock_boulder_dry.pmat',
}
/**
 * The grass: clover lawn (lush) and meadow (drier), from Palash's "Meadow" studies (the river port's clover.png, the
 * cottage's meadow.png; MIT), as images
 */
const GRASS = {
    lush: new URL('../textures/clover.jpg', import.meta.url).href,
    grass: new URL('../textures/meadow.jpg', import.meta.url).href,
    // the river port's worn soil (port-wear.jpg: a trodden path with leaves, twigs and ruts; MIT): lanes and yards
    soil: new URL('../textures/soil.jpg', import.meta.url).href,
}

const VERTEX_PARS = /* glsl */`
attribute vec4 splat;
attribute float trodden;
varying vec4 vSplat;
varying float vTrodden;
varying vec3 vTerrainWorld;
`
const VERTEX = /* glsl */`
vSplat = splat;
vTrodden = trodden;
vTerrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
`
const FRAGMENT_PARS = GIVEN + /* glsl */`
varying vec4 vSplat;
varying float vTrodden;
varying vec3 vTerrainWorld;
uniform sampler2D terrainGrass;
uniform sampler2D terrainLush;
uniform sampler2D terrainDirt;
uniform sampler2D terrainRock;
uniform sampler2D terrainSoil;
uniform vec3 terrainSand;
uniform vec3 terrainPath;
uniform float terrainWater;
uniform vec3 terrainGrassTint;
uniform float terrainGrassSat;
uniform float terrainLawn;
uniform float terrainLawnScale;
uniform vec3 terrainLawnColor;
float terrainHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float terrainNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(terrainHash(i), terrainHash(i + vec2(1.0, 0.0)), u.x), mix(terrainHash(i + vec2(0.0, 1.0)), terrainHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
/* a texture at two scales, the second turned, so its repeats don't line up */
vec3 terrainTwice(sampler2D t, vec2 p, float s) {
    vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * p;
    return mix(texture2D(t, p / s).rgb, texture2D(t, q / (s * 2.9) + 0.37).rgb, 0.42);
}
/* a height blend: b shows through a where its weight beats a's own height (grass blades over soil) */
float terrainBlend(float w, float h) { return smoothstep(h - 0.12, h + 0.12, w); }
`
const FRAGMENT = /* glsl */`
{
    vec2 tp = vTerrainWorld.xz;
    // breakup at three scales: macro hue (~45 m), meso patches (~11 m), micro light (~2.5 m)
    float macro = terrainNoise(tp / 47.0 + 3.1);
    float meso = terrainNoise(tp / 11.0) * 0.65 + terrainNoise(tp / 5.3 + 9.0) * 0.35;
    float micro = terrainNoise(tp / 2.4 + 1.7);
    vec3 lush = terrainTwice(terrainLush, tp, 1.7) * vec3(0.94, 0.98, 0.86);
    vec3 dry = terrainTwice(terrainGrass, tp, 2.1) * 1.02;
    float dryness = smoothstep(0.55, 0.85, meso) * 0.55 + smoothstep(0.6, 0.9, macro) * 0.25;
    vec3 g = mix(lush, dry, dryness);
    // the cottage editor's lawn (the key art's): the meadow image at one scale, sharp, tinted, in slow light patches
    // (lush, dry) instead of the two images blended at two scales
    if (terrainLawn > 0.0) {
        vec3 lawn = texture2D(terrainGrass, tp / terrainLawnScale).rgb * terrainLawnColor;
        lawn *= (0.9 + 0.2 * meso) * mix(vec3(1.0, 1.02, 0.94), vec3(1.06, 0.98, 0.84), smoothstep(0.45, 0.85, macro));
        g = mix(g, lawn, terrainLawn);
    }
    // the grass's grade (the art direction's: less saturated, a little olive)
    g = mix(vec3(dot(g, vec3(0.3, 0.59, 0.11))), g, terrainGrassSat) * terrainGrassTint;
    g *= mix(vec3(0.97, 1.02, 0.94), vec3(1.05, 1.0, 0.9), macro) * (0.9 + 0.2 * micro);
    float gh = dot(g, vec3(0.3, 0.59, 0.11)) * 2.2;
    vec3 d = terrainTwice(terrainDirt, tp, 2.07) * (0.92 + 0.16 * micro);
    vec3 r = terrainTwice(terrainRock, tp, 3.6);
    vec3 sand = terrainSand * (0.85 + 0.25 * micro);
    vec4 w = vSplat;
    // steep ground shows its rock (the slope from the surface's own normal)
    vec3 wn = normalize(cross(dFdx(vTerrainWorld), dFdy(vTerrainWorld)));
    float steep = smoothstep(0.22, 0.42, 1.0 - abs(wn.y));
    vec3 ground = g;
    labGrass = 1.0;
    labBare = vec3(0.520, 0.340, 0.190);
    float share = terrainBlend(w.y + (meso - 0.5) * 0.3, gh);
    ground = mix(ground, d, share); labGrass *= 1.0 - share;
    share = terrainBlend(w.w + (micro - 0.5) * 0.25, 0.5);
    ground = mix(ground, sand, share); labGrass *= 1.0 - share; labBare = mix(labBare, vec3(0.690, 0.530, 0.330), share);
    share = max(terrainBlend(w.z, 0.4), steep);
    ground = mix(ground, r, share); labGrass *= 1.0 - share; labBare = mix(labBare, vec3(0.480, 0.430, 0.510), share);
    // lanes and yards worn by the traffic: the port's trodden soil (leaves, twigs, ruts) through the grass, its edge
    // broken by the grass's own height; where it is most trodden and low in the noise, mud (darker, wetter)
    float t = vTrodden + (meso - 0.5) * 0.25 + (micro - 0.5) * 0.15;
    vec3 soil = mix(terrainTwice(terrainSoil, tp, 3.2), d, 0.25) * (0.94 + 0.12 * micro);
    share = terrainBlend(t * 1.15, gh * 0.9) * 0.92;
    ground = mix(ground, soil, share); labGrass *= 1.0 - share; labBare = mix(labBare, vec3(0.610, 0.440, 0.250), share);
    float mud = smoothstep(0.62, 0.9, vTrodden) * smoothstep(0.55, 0.3, meso + (micro - 0.5) * 0.3);
    ground = mix(ground, soil * vec3(0.58, 0.55, 0.52), mud * 0.75);
    // banks: wet and darker at the water's edge
    float wet = 1.0 - smoothstep(0.02, 0.7, vTerrainWorld.y - terrainWater);
    ground = mix(ground, ground * vec3(0.55, 0.6, 0.62), wet * 0.8);
    labBare *= mix(vec3(1.0), vec3(0.62, 0.68, 0.78), wet * 0.8);
    diffuseColor.rgb *= ground;
}
`

export class TerrainView {
    readonly mesh: Mesh
    /** the land beyond the map, out to the haze */
    readonly skirt: Mesh
    readonly water: Mesh
    readonly geometry: BufferGeometry
    private _splat: Float32Array
    private _trodden: Float32Array
    private _troddenAttr: BufferAttribute
    material: PhysicalMaterial
    private _plain: DataTexture[] = []
    /** the grass's grade: a tint (linear) and a saturation */
    readonly grassTint = new Color(1, 1, 1)
    grassUniforms!: {tint: {value: Color}, saturation: {value: number}}
    /** the cottage editor's lawn instead of the game's blend (0 the game's, 1 the editor's: the key art), its scale and tint */
    lawnUniforms!: {lawn: {value: number}, scale: {value: number}, color: {value: Color}}
    /** the water's uniforms (its time set each frame: game.ts) */
    waterUniforms!: {waterTime: {value: number}, waterDepth: {value: Texture}, waterSize: {value: number[]}}

    constructor(private _viewer: ThreeViewer, readonly map: GameMap, fog: WarFog) {
        const W = map.w + 1, H = map.h + 1
        const g = new BufferGeometry()
        const pos = new Float32Array(W * H * 3)
        this._splat = new Float32Array(W * H * 4)
        this._trodden = new Float32Array(W * H)
        const colour = new Float32Array(W * H * 3)
        for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
            const i = z * W + x
            pos[i * 3] = x * TILE
            pos[i * 3 + 1] = map.heights[i]
            pos[i * 3 + 2] = z * TILE
        }
        const idx = new Uint32Array(map.w * map.h * 6)
        let k = 0
        for (let z = 0; z < map.h; z++) for (let x = 0; x < map.w; x++) {
            const a = z * W + x, b = a + 1, c = a + W, d = c + 1
            // the diagonal along the smaller height difference (no ridges across a valley)
            if (Math.abs(map.heights[a] - map.heights[d]) < Math.abs(map.heights[b] - map.heights[c])) { idx.set([a, c, d, a, d, b], k) } else { idx.set([a, c, b, b, c, d], k) }
            k += 6
        }
        g.setAttribute('position', new BufferAttribute(pos, 3))
        g.setAttribute('splat', new BufferAttribute(this._splat, 4))
        this._troddenAttr = new BufferAttribute(this._trodden, 1)
        g.setAttribute('trodden', this._troddenAttr)
        g.setAttribute('color', new BufferAttribute(colour, 3))
        g.setIndex(new BufferAttribute(idx, 1))
        this.geometry = g
        this.computeLook()
        g.computeVertexNormals()
        g.computeBoundingSphere()
        g.computeBoundingBox()

        // until each image loads (and if it never does: a phone out of memory showed the dirt round the hall white),
        // its average colour, one pixel
        const plain = (hex: string) => {
            const c = new Color(hex)
            const t = new DataTexture(new Uint8Array([c.r * 255, c.g * 255, c.b * 255, 255].map(Math.round)), 1, 1, RGBAFormat, UnsignedByteType)
            t.colorSpace = SRGBColorSpace
            t.needsUpdate = true
            this._plain.push(t)
            return t as Texture
        }
        const uniforms = {
            terrainGrass: {value: plain('#7d8f4e')}, terrainLush: {value: plain('#6f8f45')}, terrainDirt: {value: plain('#8a7559')}, terrainRock: {value: plain('#86827a')}, terrainSoil: {value: plain('#6e5d4b')},
            terrainSand: {value: new Color('#a99b7c').convertSRGBToLinear()}, terrainPath: {value: new Color('#9a8264').convertSRGBToLinear()},
            terrainWater: {value: map.waterLevel},
            terrainGrassTint: {value: this.grassTint}, terrainGrassSat: {value: 1},
            terrainLawn: {value: 0}, terrainLawnScale: {value: 3.2}, terrainLawnColor: {value: new Color(1, 1, 1)},
        }
        this.grassUniforms = {tint: uniforms.terrainGrassTint, saturation: uniforms.terrainGrassSat}
        this.lawnUniforms = {lawn: uniforms.terrainLawn, scale: uniforms.terrainLawnScale, color: uniforms.terrainLawnColor}
        this.material = new PhysicalMaterial({color: '#ffffff', roughness: 0.96, metalness: 0, vertexColors: true})
        this.material.name = 'Terrain'
        this.material.userData.disposeOnIdle = false
        ;(this.material as any).registerMaterialExtensions([{
            extraUniforms: uniforms,
            parsVertexSnippet: VERTEX_PARS,
            parsFragmentSnippet: FRAGMENT_PARS,
            shaderExtender: (shader: {vertexShader: string, fragmentShader: string}) => {
                shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERTEX)
                shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAGMENT)
            },
            computeCacheKey: 'rts-terrain-5',
            isCompatible: () => true,
        } as MaterialExtension])
        fog.apply(this.material)
        this.mesh = new Mesh(g, this.material)
        this.mesh.name = 'Ground'
        this.mesh.receiveShadow = true
        this.mesh.castShadow = true
        this.mesh.userData.userSelectable = false
        this.skirt = new Mesh(this._skirtGeometry(), this.material)
        this.skirt.name = 'Land beyond'
        this.skirt.receiveShadow = true
        this.skirt.userData.userSelectable = false

        // the grass images (the ground shows colours until they load)
        for (const [key, url] of Object.entries(GRASS)) {
            _viewer.load<ITexture>(url).then(t => {
                if (!t) return
                t.wrapS = t.wrapT = RepeatWrapping
                t.colorSpace = SRGBColorSpace
                t.anisotropy = 4
                t.needsUpdate = true
                t.userData.disposeOnIdle = false
                ;(uniforms as any)['terrain' + key[0].toUpperCase() + key.slice(1)].value = t
                _viewer.setDirty()
            }).catch(e => console.warn('terrain: could not load', url, e))
        }
        // the textures from the catalog
        for (const [key, url] of Object.entries(URLS)) {
            _viewer.import(url).then((m: any) => {
                const t = m?.map as Texture | undefined
                if (!t) return
                const c = t.clone()
                c.wrapS = c.wrapT = RepeatWrapping
                c.repeat.set(1, 1)
                c.colorSpace = SRGBColorSpace
                c.needsUpdate = true
                c.userData.disposeOnIdle = false
                ;(uniforms as any)['terrain' + key[0].toUpperCase() + key.slice(1)].value = c
                _viewer.setDirty()
            }).catch(e => console.warn('terrain: could not load', url, e))
        }

        // water over the low ground, and the land beyond the map
        const size = map.w * TILE
        const wg = new PlaneGeometry(size * 3, size * 3)
        wg.rotateX(-Math.PI / 2)
        wg.translate(size / 2, map.waterLevel - 0.15, size / 2)
        // (the sky's reflection stronger on the water than on the land: the scene's environment is turned down)
        const wm = new PhysicalMaterial({color: '#ffffff', roughness: 0.05, metalness: 0, transparent: true, opacity: 1, envMapIntensity: 2})
        wm.name = 'Water'
        wm.userData.disposeOnIdle = false
        // the depth under the water per tile corner (0..4 m in a byte), for its colour, clarity and foam
        const DW = map.w + 1, Hh = map.h + 1, depth = new Uint8Array(DW * Hh * 4)
        for (let i = 0; i < DW * Hh; i++) {
            const d = Math.max(0, Math.min(1, (map.waterLevel - map.heights[i]) / 4))
            depth[i * 4] = Math.round(d * 255)
            depth[i * 4 + 3] = 255
        }
        const depthTex = new DataTexture(depth, DW, Hh, RGBAFormat, UnsignedByteType)
        depthTex.magFilter = depthTex.minFilter = LinearFilter
        depthTex.needsUpdate = true
        this._plain.push(depthTex)
        this.waterUniforms = {waterTime: {value: 0}, waterDepth: {value: depthTex as Texture}, waterSize: {value: [DW, Hh]}}
        ;(wm as any).registerMaterialExtensions([{
            extraUniforms: this.waterUniforms,
            parsVertexSnippet: WATER_VERTEX_PARS,
            parsFragmentSnippet: WATER_FRAGMENT_PARS,
            shaderExtender: (shader: {vertexShader: string, fragmentShader: string}) => {
                shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + WATER_VERTEX)
                shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + WATER_NORMAL)
                    .replace('#include <color_fragment>', '#include <color_fragment>\n' + WATER_COLOR)
            },
            computeCacheKey: 'rts-water-2',
            isCompatible: () => true,
        } as MaterialExtension])
        fog.apply(wm)
        this.water = new Mesh(wg, wm)
        this.water.name = 'Water'
        this.water.receiveShadow = true
        this.water.userData.userSelectable = false
    }

    /**
     * The land beyond the map, out to the haze (a low view saw the map end in a sea): rings of vertices along rays from
     * the map's centre through each corner of its edge (the first ring the edge itself, so the two meet without a
     * crack), the ground going from the edge's height to low rolling country rising gently to far hills; where the edge
     * is under water the river runs on out. Grass and meadow, sand by the water; the terrain's own material
     */
    private _skirtGeometry(): BufferGeometry {
        const m = this.map, W = m.w + 1, size = m.w * TILE, c = size / 2
        const perm = permutation(m.seed + 91)
        // the edge's corners in order round the map
        const edge: number[] = []
        for (let x = 0; x < m.w; x++) edge.push(x, 0)
        for (let z = 0; z < m.h; z++) edge.push(m.w, z)
        for (let x = m.w; x > 0; x--) edge.push(x, m.h)
        for (let z = m.h; z > 0; z--) edge.push(0, z)
        const N = edge.length / 2
        const RINGS = [0, 3, 8, 16, 28, 45, 70, 105, 150, 210, 290, 400, 560]
        const K = RINGS.length
        let mean = 0
        for (const h of m.heights) mean += Math.max(h, m.waterLevel)
        mean /= m.heights.length
        const pos = new Float32Array(N * K * 3), splat = new Float32Array(N * K * 4), col = new Float32Array(N * K * 3)
        for (let i = 0; i < N; i++) {
            const ex = edge[i * 2], ez = edge[i * 2 + 1]
            const x0 = ex * TILE, z0 = ez * TILE, h0 = m.heights[ez * W + ex]
            const dl = Math.hypot(x0 - c, z0 - c), dx = (x0 - c) / dl, dz = (z0 - c) / dl
            const wet = h0 < m.waterLevel
            for (let k = 0; k < K; k++) {
                const d = RINGS[k], x = x0 + dx * d, z = z0 + dz * d
                const far = perlin2(perm, x / 60, z / 60) * 5 + perlin2(perm, x / 23 + 7, z / 23) * 1.6 + Math.max(0, d - 120) * 0.05
                const t = Math.min(1, d / 90)
                let h = h0 + (mean + far - h0) * t * t * (3 - 2 * t)
                // a river leaving the map: its bed stays under the water
                if (wet) h = Math.min(h, m.waterLevel - 0.6 - Math.min(1.5, d * 0.05))
                const j = i * K + k
                pos.set([x, h, z], j * 3)
                const n = perlin2(perm, x / 31 + 20, z / 31)
                const sand = h < m.waterLevel + 0.35 ? 1 : 0
                const g = Math.max(0, 1 - sand), dirt = Math.max(0, n * 0.8) * g
                splat.set([g - dirt, dirt, 0, sand], j * 4)
                col.set([0.96, 0.98, 0.94], j * 3)
            }
        }
        const idx: number[] = []
        for (let i = 0; i < N; i++) {
            const a = i, b = (i + 1) % N
            for (let k = 0; k < K - 1; k++) idx.push(a * K + k, b * K + k, a * K + k + 1, b * K + k, b * K + k + 1, a * K + k + 1)
        }
        this._skirtShape = {N, K, rings: RINGS}
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(pos, 3))
        g.setAttribute('splat', new BufferAttribute(splat, 4))
        g.setAttribute('trodden', new BufferAttribute(new Float32Array(N * K), 1))
        g.setAttribute('color', new BufferAttribute(col, 3))
        g.setIndex(idx)
        g.computeVertexNormals()
        g.computeBoundingSphere()
        return g
    }

    private _skirtShape = {N: 0, K: 0, rings: [] as number[]}

    /**
     * Points on the land beyond the map for woods: `n` tries over its quads out to `reach` metres, kept where a slow
     * noise makes woodland (clumps and belts) and the ground is dry (each a point in a quad, between its corners)
     */
    woodsBeyond(n: number, reach = 320, seed = 3): Vector3[] {
        const {N, K, rings} = this._skirtShape
        const p = (this.skirt.geometry.getAttribute('position') as BufferAttribute).array as Float32Array
        const perm = permutation(this.map.seed + 17 + seed)
        const kMax = Math.max(2, rings.findIndex(r => r > reach))
        const out: Vector3[] = []
        for (let t = 0; t < n; t++) {
            const i = Math.floor(hash3(t, 1, seed) * N), k = 1 + Math.floor(hash3(t, 2, seed) * (kMax - 1))
            const u = hash3(t, 3, seed), v = hash3(t, 4, seed)
            const a = (i * K + k) * 3, b = (((i + 1) % N) * K + k) * 3, c = (i * K + k + 1) * 3, d = (((i + 1) % N) * K + k + 1) * 3
            const at = (o: number) => (p[a + o] * (1 - u) + p[b + o] * u) * (1 - v) + (p[c + o] * (1 - u) + p[d + o] * u) * v
            const x = at(0), y = at(1), z = at(2)
            if (y < this.map.waterLevel + 0.6) continue
            const wood = perlin2(perm, x / 70, z / 70) + perlin2(perm, x / 19 + 4, z / 19) * 0.35
            if (wood < 0.08) continue
            out.push(new Vector3(x, y - 0.25, z))
        }
        return out
    }

    /** Ground weights and tints from the map: grass, dirt (meadow, slopes), rock (steep), sand (shore) */
    computeLook() {
        const m = this.map, W = m.w + 1, H = m.h + 1
        const perm = permutation(m.seed + 55)
        const col = this.geometry.getAttribute('color') as BufferAttribute
        for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
            const i = z * W + x
            // the ground classes of the four tiles round the corner
            let grass = 0, dirt = 0, rock = 0, sand = 0
            for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
                const tx = Math.min(m.w - 1, Math.max(0, x + dx)), tz = Math.min(m.h - 1, Math.max(0, z + dz))
                const gc = m.ground[tz * m.w + tx]
                if (gc === Ground.Rock) rock++
                else if (gc === Ground.Sand || gc === Ground.Water || gc === Ground.Ford) sand++
                else if (gc === Ground.Meadow) { dirt += 0.5; grass += 0.5 } else grass++
            }
            const n = perlin2(perm, x / 9, z / 9)
            if (grass > 0 && n > 0.42) { const k = Math.min(grass, (n - 0.42) * 1.2); grass -= k; dirt += k }
            // the banks: sand within a tile or two of the water
            if (sand === 0) {
                let near = 9
                for (let dz = -3; dz <= 2; dz++) for (let dx = -3; dx <= 2; dx++) {
                    const tx = x + dx, tz = z + dz
                    if (tx < 0 || tz < 0 || tx >= m.w || tz >= m.h || m.ground[tz * m.w + tx] !== Ground.Water) continue
                    near = Math.min(near, Math.max(Math.abs(dx + 0.5), Math.abs(dz + 0.5)))
                }
                if (near < 3) sand += near < 1.6 ? 1.3 : 0.35
            }
            const s = grass + dirt + rock + sand
            this._splat.set([grass / s, dirt / s, rock / s, sand / s], i * 4)
            // a slow tint: lusher in the hollows, drier on the heights (gently)
            const h = m.heights[i]
            const lush = Math.max(0, Math.min(1, 0.6 - h * 0.04 + perlin2(perm, x / 23 + 50, z / 23) * 0.3))
            col.setXYZ(i, 0.95 + 0.05 * (1 - lush), 0.97 + 0.04 * lush, 0.93 + 0.03 * lush)
        }
        col.needsUpdate = true
        ;(this.geometry.getAttribute('splat') as BufferAttribute).needsUpdate = true
    }

    /** The heights again from the map (after a building flattened its ground) over tiles x0..x1, z0..z1 */
    refreshHeights(x0: number, z0: number, x1: number, z1: number) {
        const m = this.map, W = m.w + 1
        const pos = this.geometry.getAttribute('position') as BufferAttribute
        for (let z = Math.max(0, z0); z <= Math.min(m.h, z1); z++) for (let x = Math.max(0, x0); x <= Math.min(m.w, x1); x++) {
            const i = z * W + x
            pos.setY(i, m.heights[i])
        }
        pos.needsUpdate = true
        this.geometry.computeVertexNormals()
        this._viewer.renderManager.resetShadows()
    }

    /** Wear paths where units walk: positions in metres (x z pairs); `fade` the share lost since the last call */
    tread(points: Float32Array, n: number, fade: number) {
        const m = this.map, W = m.w + 1, t = this._trodden
        if (fade > 0) for (let i = 0; i < t.length; i++) if (t[i] > 0) t[i] = Math.max(0, t[i] - fade)
        // each walker's step spread over the four corners round it (smooth lanes, not dots)
        for (let k = 0; k < n; k++) {
            const fx = points[k * 2] / TILE, fz = points[k * 2 + 1] / TILE
            const x = Math.floor(fx), z = Math.floor(fz), u = fx - x, v = fz - z
            if (x < 0 || z < 0 || x >= m.w || z >= m.h) continue
            const add = (i: number, a: number) => { t[i] = Math.min(1, t[i] + 0.03 * a) }
            add(z * W + x, (1 - u) * (1 - v)); add(z * W + x + 1, u * (1 - v)); add((z + 1) * W + x, (1 - u) * v); add((z + 1) * W + x + 1, u * v)
        }
        this._troddenAttr.needsUpdate = true
    }

    /** A footprint's ground worn (a building's yard), and round it a margin fading out over `margin` tiles (feet at its gate and fences) */
    wear(tx: number, tz: number, w: number, h: number, v: number, margin = 2) {
        const W = this.map.w + 1, H = this.map.h + 1
        for (let z = tz - margin; z <= tz + h + margin; z++) for (let x = tx - margin; x <= tx + w + margin; x++) {
            if (x < 0 || z < 0 || x >= W || z >= H) continue
            const d = Math.max(tx - x, x - tx - w, tz - z, z - tz - h, 0)
            // (a ragged edge: the margin's reach varies along it)
            const reach = margin * (0.55 + 0.45 * hash3(x, z, 91))
            const k = d === 0 ? 1 : Math.max(0, 1 - d / (reach + 0.5))
            const i = z * W + x
            this._trodden[i] = Math.max(this._trodden[i], v * k)
        }
        this._troddenAttr.needsUpdate = true
    }

    get troddenData() {
        return this._trodden
    }
}
