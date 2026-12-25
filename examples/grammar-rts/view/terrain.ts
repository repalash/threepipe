import {
    BufferAttribute, BufferGeometry, Color, DataTexture, Mesh, type MaterialExtension, PhysicalMaterial, PlaneGeometry, RepeatWrapping, RGBAFormat,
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
    lush: 'https://files.threepipe.org/a/edf418c52807a289/Grass01.pmat',
    grass: 'https://files.threepipe.org/a/c5c4fbd6875e12b4/sparse_grass.pmat',
    dirt: 'https://files.threepipe.org/a/46cd4267c287a763/dirt_floor.pmat',
    rock: 'https://files.threepipe.org/a/1aa05ac7a00be128/rock_boulder_dry.pmat',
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
float terrainHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float terrainNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(terrainHash(i), terrainHash(i + vec2(1.0, 0.0)), u.x), mix(terrainHash(i + vec2(0.0, 1.0)), terrainHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`
const FRAGMENT = /* glsl */`
{
    vec2 tp = vTerrainWorld.xz;
    float n = terrainNoise(tp / 9.0) * 0.6 + terrainNoise(tp / 3.1 + 7.0) * 0.4;
    // lush lawn, dry patches of sparse grass where a slow noise says (and on the heights)
    vec3 lush = texture2D(terrainLush, tp / 1.6).rgb * vec3(0.82, 0.9, 0.7);
    vec3 dry = texture2D(terrainGrass, tp / 2.0).rgb * 1.15;
    float dryness = smoothstep(0.45, 0.8, terrainNoise(tp / 23.0) * 0.7 + terrainNoise(tp / 6.0) * 0.3 + vTerrainWorld.y * 0.015);
    vec3 g = mix(lush, dry, dryness * 0.75) * (0.86 + 0.28 * n);
    vec3 d = texture2D(terrainDirt, tp / 2.07).rgb;
    vec3 r = texture2D(terrainRock, tp / 3.6).rgb;
    vec4 w = vSplat;
    // the splat's edges broken by the noise
    w.y = clamp(w.y + (n - 0.5) * 0.5 * w.y, 0.0, 1.0);
    float t = smoothstep(0.15, 0.85, vTrodden + (n - 0.5) * 0.35);
    vec3 ground = (g * w.x + d * w.y + r * w.z + terrainSand * (0.8 + 0.3 * n) * w.w) / max(1e-3, w.x + w.y + w.z + w.w);
    ground = mix(ground, mix(d, terrainPath, 0.35), t * 0.85);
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
    private _white: DataTexture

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

        this._white = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat, UnsignedByteType)
        this._white.needsUpdate = true
        const uniforms = {
            terrainGrass: {value: this._white as Texture}, terrainLush: {value: this._white as Texture}, terrainDirt: {value: this._white as Texture}, terrainRock: {value: this._white as Texture},
            terrainSand: {value: new Color('#d8c49a').convertSRGBToLinear()}, terrainPath: {value: new Color('#9a8264').convertSRGBToLinear()},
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

        // the textures from the catalog (the ground shows colours until they load)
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
            if (grass > 0 && n > 0.38) { const k = Math.min(grass, (n - 0.38) * 1.5); grass -= k; dirt += k }
            const s = grass + dirt + rock + sand
            this._splat.set([grass / s, dirt / s, rock / s, sand / s], i * 4)
            // a slow tint: lusher in the hollows, drier on the heights
            const h = m.heights[i]
            const lush = Math.max(0, Math.min(1, 0.6 - h * 0.05 + perlin2(perm, x / 23 + 50, z / 23) * 0.5))
            col.setXYZ(i, 0.92 + 0.08 * (1 - lush), 0.95 + 0.07 * lush, 0.86 + 0.05 * lush)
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
        for (let k = 0; k < n; k++) {
            const x = Math.round(points[k * 2] / TILE), z = Math.round(points[k * 2 + 1] / TILE)
            if (x < 0 || z < 0 || x > m.w || z > m.h) continue
            const i = z * W + x
            t[i] = Math.min(1, t[i] + 0.012)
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
