import {DataTexture, LinearFilter, type Material, type MaterialExtension, RedFormat, UnsignedByteType} from 'threepipe'
import type {Player} from '../sim/world.js'

// Fog of war on every material of the game (terrain, water, nature, buildings, units): a threepipe material extension
// that reads a texture over the map (a texel a tile: 0 never seen, 0.5 seen before, 1 in sight) at the fragment's world
// position and darkens it: black where unexplored, dimmed and a little grey where explored. One set of uniforms is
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
uniform vec3 warFogSize; // the map's size in metres (x, z), on (1) or off (0)
`
const FRAGMENT = /* glsl */`
if (warFogSize.z > 0.5) {
    vec2 fogUv = vFogWorld.xz / warFogSize.xy;
    float fogV = texture2D(warFogMap, fogUv).r;
    float fogLit = fogV < 0.5 ? fogV * 2.0 * 0.38 : 0.38 + (fogV - 0.5) * 2.0 * 0.62;
    vec3 fogGrey = vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11)));
    gl_FragColor.rgb = mix(fogGrey, gl_FragColor.rgb, smoothstep(0.35, 0.9, fogV)) * fogLit;
}
`

/**
 * The extension and its uniforms, one for the page: the materials of the catalog, the units and the trees are loaded
 * once and kept between matches, so each is extended once; a new match's fog only sets the uniforms' values
 */
const SHARED = (() => {
    const uniforms = {warFogMap: {value: null as DataTexture | null}, warFogSize: {value: [1, 1, 0]}}
    const extension = {
        extraUniforms: uniforms,
        parsVertexSnippet: VERTEX_PARS,
        parsFragmentSnippet: FRAGMENT_PARS,
        shaderExtender: (shader: {vertexShader: string, fragmentShader: string}) => {
            shader.vertexShader = after(shader.vertexShader, '#include <project_vertex>', VERTEX)
            shader.fragmentShader = after(shader.fragmentShader, '#include <opaque_fragment>', FRAGMENT)
        },
        computeCacheKey: 'rts-war-fog-2',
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
    }

    /** Fogs a material (once for the page) */
    apply(m: Material | undefined) {
        if (!m || SHARED.done.has(m)) return
        SHARED.done.add(m)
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
