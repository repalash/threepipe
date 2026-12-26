import {
    BufferAttribute, BufferGeometry, Color, DataTexture, type ITexture, Mesh, type MaterialExtension, PhysicalMaterial, PlaneGeometry, RepeatWrapping, RGBAFormat,
    SRGBColorSpace, type Texture, type ThreeViewer, UnsignedByteType,
} from 'threepipe'
import {TILE} from '../sim/defs.js'
import {type GameMap, Ground} from '../sim/map.js'
import {perlin2, permutation} from '../sim/rng.js'
import type {WarFog} from './fog.js'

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
const FRAGMENT_PARS = /* glsl */`
varying vec4 vSplat;
varying float vTrodden;
varying vec3 vTerrainWorld;
uniform sampler2D terrainGrass;
uniform sampler2D terrainLush;
uniform sampler2D terrainDirt;
uniform sampler2D terrainRock;
uniform vec3 terrainSand;
uniform vec3 terrainPath;
uniform float terrainWater;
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
    ground = mix(ground, d, terrainBlend(w.y + (meso - 0.5) * 0.3, gh));
    ground = mix(ground, sand, terrainBlend(w.w + (micro - 0.5) * 0.25, 0.5));
    ground = mix(ground, r, max(terrainBlend(w.z, 0.4), steep));
    // lanes worn by the traffic: packed earth through the grass
    float t = vTrodden + (meso - 0.5) * 0.25 + (micro - 0.5) * 0.15;
    ground = mix(ground, mix(d, terrainPath, 0.4), terrainBlend(t * 1.15, gh * 0.9) * 0.9);
    // banks: wet and darker at the water's edge
    float wet = 1.0 - smoothstep(0.02, 0.7, vTerrainWorld.y - terrainWater);
    ground = mix(ground, ground * vec3(0.55, 0.6, 0.62), wet * 0.8);
    diffuseColor.rgb *= ground;
}
`

export class TerrainView {
    readonly mesh: Mesh
    readonly water: Mesh
    readonly geometry: BufferGeometry
    private _splat: Float32Array
    private _trodden: Float32Array
    private _troddenAttr: BufferAttribute
    material: PhysicalMaterial
    private _plain: DataTexture[] = []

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
            terrainGrass: {value: plain('#7d8f4e')}, terrainLush: {value: plain('#6f8f45')}, terrainDirt: {value: plain('#8a7559')}, terrainRock: {value: plain('#86827a')},
            terrainSand: {value: new Color('#cdb88f').convertSRGBToLinear()}, terrainPath: {value: new Color('#9a8264').convertSRGBToLinear()},
            terrainWater: {value: map.waterLevel},
        }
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
            computeCacheKey: 'rts-terrain-1',
            isCompatible: () => true,
        } as MaterialExtension])
        fog.apply(this.material)
        this.mesh = new Mesh(g, this.material)
        this.mesh.name = 'Ground'
        this.mesh.receiveShadow = true
        this.mesh.castShadow = true
        this.mesh.userData.userSelectable = false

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
        const wm = new PhysicalMaterial({color: '#2f5a63', roughness: 0.06, metalness: 0, transparent: true, opacity: 0.86})
        wm.name = 'Water'
        wm.userData.disposeOnIdle = false
        fog.apply(wm)
        this.water = new Mesh(wg, wm)
        this.water.name = 'Water'
        this.water.receiveShadow = true
        this.water.userData.userSelectable = false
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
                if (near < 3) sand += near < 1.6 ? 2.5 : 0.9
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

    /** A footprint's ground worn (a building's yard) */
    wear(tx: number, tz: number, w: number, h: number, v: number) {
        const W = this.map.w + 1
        for (let z = tz; z <= tz + h; z++) for (let x = tx; x <= tx + w; x++) {
            const i = z * W + x
            if (i >= 0 && i < this._trodden.length) this._trodden[i] = Math.max(this._trodden[i], v)
        }
        this._troddenAttr.needsUpdate = true
    }

    get troddenData() {
        return this._trodden
    }
}
