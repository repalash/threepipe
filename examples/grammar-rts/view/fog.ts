import {DataTexture, LinearFilter, type Material, type MaterialExtension, RedFormat, UnsignedByteType} from 'threepipe'
import type {Player} from '../sim/world.js'

// Fog of war on every material of the game (terrain, water, nature, buildings, units): a threepipe material extension
// that reads a texture over the map (a texel a tile: 0 never seen, 0.5 seen before, 1 in sight) at the fragment's world
// position: a parchment haze where unexplored (brushed by noise, nothing of what stands there showing), drained and
// dimmed where explored but not in sight, soft at the edges. One set of uniforms is
// shared by all materials, so one texture update fogs everything. The texture eases toward the player's vision, so
// the fog's edge slides instead of jumping.

const VERTEX_PARS = /* glsl */`
varying vec3 vFogWorld;
`
const VERTEX = /* glsl */`
vec4 fogWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
fogWorld = instanceMatrix * fogWorld;
#endif
#ifdef USE_BATCHING
fogWorld = batchingMatrix * fogWorld;
#endif
vFogWorld = (modelMatrix * fogWorld).xyz;
`
const FRAGMENT_PARS = /* glsl */`
varying vec3 vFogWorld;
uniform sampler2D warFogMap;
uniform float warFogNight; // 0 by day, 1 in the night: the mist goes dark with the land
uniform float warFogMist; // 0 the parchment haze, 1 the look's morning mist
uniform vec3 warFogSize; // the map's size in metres (x, z), on (1) or off (0)
`
const FRAGMENT = /* glsl */`
if (warFogSize.z > 0.5) {
    vec2 fogUv = vFogWorld.xz / warFogSize.xy;
    // (a few texels' blur: the tile grid's edge as a soft brushed border, not stairs)
    vec2 fogTx = 1.0 / warFogSize.xy * 2.0;
    float fogV = texture2D(warFogMap, fogUv).r * 0.4
        + (texture2D(warFogMap, fogUv + vec2(fogTx.x, 0.0)).r + texture2D(warFogMap, fogUv - vec2(fogTx.x, 0.0)).r
        + texture2D(warFogMap, fogUv + vec2(0.0, fogTx.y)).r + texture2D(warFogMap, fogUv - vec2(0.0, fogTx.y)).r) * 0.15;
    // a painterly wash: value noise in the world (two octaves), so the edge and the haze have brush strokes
    vec2 fogP = vFogWorld.xz * 0.07;
    vec2 fogI = floor(fogP), fogF = fract(fogP);
    vec2 fogS = fogF * fogF * (3.0 - 2.0 * fogF);
    #define FOG_H(q) fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453)
    float fogN = mix(mix(FOG_H(fogI), FOG_H(fogI + vec2(1.0, 0.0)), fogS.x), mix(FOG_H(fogI + vec2(0.0, 1.0)), FOG_H(fogI + vec2(1.0, 1.0)), fogS.x), fogS.y);
    vec2 fogP2 = fogP * 2.7 + 3.1;
    vec2 fogI2 = floor(fogP2), fogF2 = fract(fogP2), fogS2 = fogF2 * fogF2 * (3.0 - 2.0 * fogF2);
    fogN = fogN * 0.65 + 0.35 * mix(mix(FOG_H(fogI2), FOG_H(fogI2 + vec2(1.0, 0.0)), fogS2.x), mix(FOG_H(fogI2 + vec2(0.0, 1.0)), FOG_H(fogI2 + vec2(1.0, 1.0)), fogS2.x), fogS2.y);
    float fogEdge = fogV + (fogN - 0.5) * 0.18;
    // seen before, not now: the colours drained toward a cool grey and dimmed (what was there, as remembered)
    vec3 fogGrey = vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11)));
    vec3 fogMemory = mix(fogGrey * vec3(0.92, 0.96, 1.04), gl_FragColor.rgb, 0.18) * 0.62;
    fogMemory = mix(fogMemory, mix(fogGrey * vec3(0.86, 0.98, 1.22), gl_FragColor.rgb, 0.42) * 0.74 + vec3(0.012, 0.020, 0.040), warFogMist);
    vec3 fogLitCol = mix(fogMemory, gl_FragColor.rgb, smoothstep(0.62, 0.92, fogEdge));
    // never seen: a parchment haze over the land (none of what stands there shows through), darker in its depths,
    // its brush strokes from the noise
    vec3 fogHaze = mix(vec3(0.10, 0.095, 0.09), vec3(0.27, 0.24, 0.20), fogN * fogN) * (0.7 + 0.3 * smoothstep(0.0, 0.3, fogEdge));
    fogHaze = mix(fogHaze, mix(vec3(0.300, 0.400, 0.560), vec3(0.560, 0.660, 0.800), smoothstep(0.25, 0.8, fogN)) * mix(vec3(1.0), vec3(0.16, 0.20, 0.34), warFogNight), warFogMist);
    gl_FragColor.rgb = mix(fogHaze, fogLitCol, smoothstep(0.12, 0.42, fogEdge));
}
`

/**
 * The extension and its uniforms, one for the page: the materials of the catalog, the units and the trees are loaded
 * once and kept between matches, so each is extended once; a new match's fog only sets the uniforms' values
 */
const SHARED = (() => {
    const uniforms = {warFogMap: {value: null as DataTexture | null}, warFogSize: {value: [1, 1, 0]}, warFogMist: {value: 0}, warFogNight: {value: 0}}
    const extension = {
        extraUniforms: uniforms,
        parsVertexSnippet: VERTEX_PARS,
        parsFragmentSnippet: FRAGMENT_PARS,
        shaderExtender: (shader: {vertexShader: string, fragmentShader: string}) => {
            shader.vertexShader = after(shader.vertexShader, '#include <project_vertex>', VERTEX)
            shader.fragmentShader = after(shader.fragmentShader, '#include <opaque_fragment>', FRAGMENT)
        },
        computeCacheKey: 'rts-war-fog-4',
        isCompatible: () => true,
    } as MaterialExtension
    return {uniforms, extension, done: new WeakSet<Material>()}
})()

export class WarFog {
    readonly texture: DataTexture
    private _data: Uint8Array<ArrayBuffer>
    private _current: Float32Array
    readonly uniforms = SHARED.uniforms

    constructor(readonly w: number, readonly h: number, tile: number) {
        this._data = new Uint8Array(w * h)
        this._current = new Float32Array(w * h)
        this.texture = new DataTexture(this._data as Uint8Array<ArrayBuffer>, w, h, RedFormat, UnsignedByteType)
        this.texture.magFilter = this.texture.minFilter = LinearFilter
        this.texture.generateMipmaps = false
        this.texture.needsUpdate = true
        this.texture.userData.disposeOnIdle = false
        SHARED.uniforms.warFogMap.value = this.texture
        SHARED.uniforms.warFogSize.value = [w * tile, h * tile, 1]
        SHARED.uniforms.warFogMist.value = WarFog.dress ? 1 : 0
    }

    /** The game's look on each material as it comes (view/look.ts); unset: as they are */
    static dress?: (m: Material) => void

    /** Fogs a material (once for the page) */
    apply(m: Material | undefined) {
        if (!m || SHARED.done.has(m)) return
        SHARED.done.add(m)
        WarFog.dress?.(m)
        ;(m as any).registerMaterialExtensions?.([SHARED.extension])
    }

    set enabled(v: boolean) {
        this.uniforms.warFogSize.value[2] = v ? 1 : 0
    }

    /** Eases the texture toward the player's vision (call each frame; `k` the share of the way, 0..1) */
    update(p: Player, k: number, reveal: boolean) {
        const cur = this._current, data = this._data, vis = p.visible, exp = p.explored
        let changed = false
        for (let i = 0; i < cur.length; i++) {
            const target = reveal ? 1 : vis[i] ? 1 : exp[i] ? 0.5 : 0
            const c = cur[i]
            if (c === target) continue
            const n = Math.abs(target - c) < 0.01 ? target : c + (target - c) * k
            cur[i] = n
            const b = Math.round(n * 255)
            if (b !== data[i]) { data[i] = b; changed = true }
        }
        if (changed) this.texture.needsUpdate = true
    }

    /** The fog at once (a new game, a loaded one) */
    snap(p: Player, reveal: boolean) {
        for (let i = 0; i < this._current.length; i++) {
            const t = reveal ? 1 : p.visible[i] ? 1 : p.explored[i] ? 0.5 : 0
            this._current[i] = t
            this._data[i] = Math.round(t * 255)
        }
        this.texture.needsUpdate = true
    }
}

function after(shader: string, marker: string, code: string): string {
    const i = shader.indexOf(marker)
    if (i < 0) return shader
    return shader.slice(0, i + marker.length) + '\n' + code + shader.slice(i + marker.length)
}
