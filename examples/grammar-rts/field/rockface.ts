import {BufferGeometry, Float32BufferAttribute, type IMaterial, type MaterialExtension, Mesh, Object3D, PhysicalMaterial, RepeatWrapping, SRGBColorSpace, type Texture, TextureLoader} from 'threepipe'
import {dressMaterial, KIND} from '../looklab/style.js'
import {block} from './block.js'
import type {Land} from './land.js'
import {type Ask, type Carve, type Face, PIECE, rockFace, ROUND, type Stone, STONE_GLSL, WINDOW} from './rockmake.js'
import type {Rect} from './state.js'

// The rock of all walls one makes in the land (rockmake.ts carves it), piece by piece, made again where the land was moved.

const stones = (): Stone[] => [401, 412, 423, 434].map(s => { const a = block(s, true).attributes; return {p: a.position.array as Float32Array, n: a.normal.array as Float32Array, c: a.color.array as Float32Array} })

/** its pictures (tools/cliff-textures.py): the face of a cliff, how uneven it is, and the bare top of the rock */
export const PICTURES = {rkFace: {value: null as Texture | null}, rkRelief: {value: null as Texture | null}, rkTop: {value: null as Texture | null}}
const at = (name: string) => new URL('../textures/' + name, import.meta.url).href
let pictures: Promise<Carve> | undefined
export const load = () => pictures ??= Promise.all([...(['face', 'relief', 'top'] as const).map(async k => {
    const t = await new TextureLoader().loadAsync(at({face: 'cliff-face.webp', relief: 'cliff-relief.webp', top: 'rock-top.webp'}[k]))
    t.wrapS = t.wrapT = RepeatWrapping
    t.anisotropy = 8
    if (k !== 'relief') t.colorSpace = SRGBColorSpace
    t.userData.disposeOnIdle = false
    PICTURES[({face: 'rkFace', relief: 'rkRelief', top: 'rkTop'} as const)[k]].value = t
}), (async() => {
    const i = new Image()
    i.crossOrigin = 'anonymous'
    i.src = at('cliff-carve.png')
    await i.decode()
    const c = document.createElement('canvas'), n = c.width = c.height = i.width, g = c.getContext('2d')!
    g.drawImage(i, 0, 0)
    const d = g.getImageData(0, 0, n, n).data
    return {n, at: Float32Array.from({length: n * n}, (_, k) => d[k * 4] / 255)}
})()]).then(l => l[3] as Carve)

/** one that carves. (In a frame that has no address of its own, as the game's app shows it, a script of another place may not be one, nor
 * may one of ours import it: it gets the whole of it, written out) */
async function worker(): Promise<Worker> {
    const at_ = (n: string) => new URL('./' + n, import.meta.url).href
    try { return new Worker(at_('rockwork.js'), {type: 'module'}) } catch {
        const [make, work] = await Promise.all(['rockmake.js', 'rockwork.js'].map(async n => (await fetch(at_(n))).text()))
        return new Worker(URL.createObjectURL(new Blob([(make + work.replace(/^import .*$/m, '')).replace(/^export (?=const|function|class)/gm, '').replace(/^export \{.*$/gm, '')], {type: 'text/javascript'})))
    }
}

export class RockFaces {
    readonly root = new Object3D()
    private _pieces = new Map<number, Mesh>()
    /** to be made again; and what a worker is at now (`again`: the land was moved since) */
    private _due = new Set<number>()
    private _made: {key: number, face: Face | null}[] = []
    private _hands: {it: Worker, at: number | null}[] = []
    private _stones = stones()
    /** what it is carved by, once that is there: until then walls are as the ground is */
    private _carve: Carve | null = null
    private _material: PhysicalMaterial
    /** nothing new is begun for now */
    rests = false

    constructor(sea: number) {
        this.root.name = 'Rock faces'
        const m = this._material = new PhysicalMaterial({vertexColors: true, roughness: 0.95, metalness: 0})
        m.name = 'Rock face'
        m.userData.disposeOnIdle = false
        ;(m as unknown as IMaterial).registerMaterialExtensions([{
            computeCacheKey: 'rock-face-2', isCompatible: () => true, extraUniforms: PICTURES, parsFragmentSnippet: STONE_GLSL,
            shaderExtender: (s: {fragmentShader: string}) => {
                // (the pass that only draws depths and which way things look has no colours: there it is as it is carved)
                if (!s.fragmentShader.includes('#include <color_fragment>')) return
                s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', /* glsl */`
vec3 rkAt = cameraPosition - vViewPosition * mat3(viewMatrix), rkDx = dFdx(rkAt), rkDy = dFdy(rkAt), rkN = normalize(cross(rkDx, rkDy));
float rkSide = smoothstep(0.32, 0.68, vColor.g), rkUp = smoothstep(0.62, 0.86, abs(rkN.y));
vec3 rkSlope = vec3(0.0);
{
    vec4 other, one = rkOf(rkFace, rkAt, rkSide, other, rkDx, rkDy);
    vec3 face = mix(one, other, rkSide).rgb, flat_ = textureGrad(rkTop, rkAt.xz / 4.0, rkDx.xz / 4.0, rkDy.xz / 4.0).rgb;
    // (a loose stone has the bare rock's skin on every side)
    if (vColor.b > 0.5) { vec3 w = pow(abs(rkN), vec3(4.0)); w /= w.x + w.y + w.z; face = textureGrad(rkTop, rkAt.zy / 4.0, rkDx.zy / 4.0, rkDy.zy / 4.0).rgb * w.x + flat_ * w.y + textureGrad(rkTop, rkAt.xy / 4.0, rkDx.xy / 4.0, rkDy.xy / 4.0).rgb * w.z; } else {
        face = mix(face, flat_, rkUp);
        one = rkOf(rkRelief, rkAt, rkSide, other, rkDx, rkDy);
        vec2 a = (one.rg - 0.5) * 5.0 * (1.0 - rkSide), b = (other.rg - 0.5) * 5.0 * rkSide;
        rkSlope = vec3(a.x, a.y + b.y, b.x) * (1.0 - rkUp);
        // (what lies deep gets less light)
        face *= mix(0.52 + 0.55 * mix(one.b, other.b, rkSide), 1.0, rkUp);
    }
    diffuseColor.rgb *= face * vColor.r;
}`)
                // (the picture's own unevenness: the skin turned by how it slopes there, along the rock)
                s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
{ vec3 t = rkSlope - rkN * dot(rkSlope, rkN); normal = normalize(normal - (viewMatrix * vec4(t, 0.0)).xyz * 0.75); }`)
            },
        } as MaterialExtension])
        dressMaterial(m as unknown as IMaterial, {kind: KIND.rock, shore: sea, plain: true})
        void load().then(carve => { this._carve = carve; void this.hire(2) }, e => { console.warn('no pictures of the rock:', e) })
    }
    /** so many more that carve (a film wants all of it for every picture) */
    async hire(n: number) {
        try {
            while (n-- > 0) {
                const hand = {it: await worker(), at: null as number | null}
                hand.it.postMessage({stones: this._stones, carve: this._carve})
                hand.it.onmessage = e => { hand.at = null; this._made.push(e.data as {key: number, face: Face | null}) }
                hand.it.onerror = e => { console.warn('rock:', e.message); this._hands = this._hands.filter(o => o !== hand); if (hand.at !== null) this._due.add(hand.at) }
                this._hands.push(hand)
            }
        } catch (e) { console.warn('rock is carved in the page:', e) }
    }
    get triangles() { return [...this._pieces.values()].reduce((s, o) => s + o.geometry.attributes.position.count / 3, 0) }
    get waits() { return this._due.size + this._made.length + this._hands.filter(h => h.at !== null).length }
    private _turn = 0
    /** a little of it, for who makes its shader ready before it is there */
    get sample(): {geometry: BufferGeometry, material: PhysicalMaterial} { const geometry = new BufferGeometry(); for (const name of ['position', 'normal', 'color']) geometry.setAttribute(name, new Float32BufferAttribute(new Float32Array(9).fill(1), 3)); return {geometry, material: this._material} }
    clear() { for (const o of this._pieces.values()) { o.removeFromParent(); o.geometry.dispose() } this._pieces.clear(); this._due.clear(); this._made = []; this._turn++ }
    /** the land is another there */
    touch([a, b, c, d]: Rect) { const f = (v: number) => Math.max(0, Math.floor(v / PIECE)); for (let j = f(b - ROUND); j <= f(d + ROUND); j++) for (let i = f(a - ROUND); i <= f(c + ROUND); i++) this._due.add(j * 4096 + i) }

    private _ask(land: Land, moved: (k: number) => number, key: number, sea: number): Ask | null {
        const {samples, side} = land, i0 = (key & 4095) * PIECE, j0 = Math.floor(key / 4096) * PIECE, on = (v: number) => Math.min(side - 1, Math.max(0, v))
        if (i0 >= side || j0 >= side) return null
        const h = new Float32Array(WINDOW * WINDOW), by = new Uint8Array(WINDOW * WINDOW)
        let some = false
        for (let j = 0; j < WINDOW; j++) for (let i = 0; i < WINDOW; i++) { const k = on(j0 - ROUND + j) * side + on(i0 - ROUND + i), o = j * WINDOW + i; h[o] = samples[k * 2]; if (Math.abs(moved(k)) > 0.15) { by[o] = 1; some = true } }
        return some ? {h, by, i0, j0, half: (side - 1) / 2, sea} : null
    }
    private _put(key: number, face: Face | null) {
        const was = this._pieces.get(key)
        if (!face) { if (was) { was.removeFromParent(); was.geometry.dispose(); this._pieces.delete(key) } return }
        const g = new BufferGeometry()
        g.userData.disposeOnIdle = false
        for (const [name, a] of [['position', face.p], ['normal', face.n], ['color', face.c]] as const) g.setAttribute(name, new Float32BufferAttribute(a, 3))
        if (was) { was.geometry.dispose(); was.geometry = g; return }
        const o = new Mesh(g, this._material)
        o.name = 'Rock face'
        o.castShadow = o.receiveShadow = true
        o.userData.__keepShadowDef = true
        o.userData.userSelectable = false
        this.root.add(o)
        this._pieces.set(key, o)
    }
    /** each frame: what was made is put there, the next is asked for, those nearest to `eye` first; whether anything is other than before */
    step(land: Land, moved: (k: number) => number, eye: {x: number, z: number}, sea: number): boolean {
        const some = !!this._made.length
        for (const {key, face} of this._made.splice(0)) this._put(key, face)
        if (!this._due.size || !this._carve || this.rests) return some
        const half = land.like.size / 2, S = PIECE / 4, far = (k: number) => Math.hypot(((k & 4095) + 0.5) * S - half - eye.x, (Math.floor(k / 4096) + 0.5) * S - half - eye.z), free = this._hands.filter(h => h.at === null)
        if (this._hands.length && !free.length) return some
        const all = [...this._due].sort((a, b) => far(a) - far(b))
        let done = 0
        for (const key of all) {
            const hand = free.shift()
            if (!hand && this._hands.length) break
            this._due.delete(key)
            const ask = this._ask(land, moved, key, sea)
            if (!ask) { if (this._pieces.has(key)) { this._put(key, null); done++ } if (hand) free.unshift(hand); continue }
            if (hand) { hand.at = key; hand.it.postMessage({key, ask}, [ask.h.buffer, ask.by.buffer]) } else { this._put(key, rockFace(ask, this._stones, this._carve)); done++; break }
        }
        return some || !!done
    }
}
