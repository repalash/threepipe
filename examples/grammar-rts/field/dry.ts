import {BufferGeometry, Color, Float32BufferAttribute, type IMaterial, Matrix4, Object3D, PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import {block} from './block.js'
import type {Kind, Layer, Many, One} from './many.js'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import type {Land} from './land.js'

// What stands and lies on dry sand, gathered in a few places with quiet ones between: stones with flat faces and layers,
// tufts of dry grass. One place decides all of it (`place`): a stone or two, small ones broken off about them, and grass
// where the wind leaves seed, in their lee.

/** A tuft of dry grass, 1 m high: stiff blades out of one foot, the outer ones lying over */
export function dryTuft(seed: number, blades: number, /** for far off: each so much wider, in so many pieces */ wider = 1, steps = 3): BufferGeometry {
    const r = random(seed), p: number[] = [], n: number[] = [], c: number[] = []
    for (let k = 0; k < blades; k++) {
        const a = r() * 6.283, out = Math.sqrt(r()), high = (1 - out * 0.45) * (0.6 + r() * 0.4), reach = out * (0.55 + r() * 0.35), bend = 0.15 + out * 0.5, w = (0.012 + r() * 0.01) * wider
        const dx = Math.cos(a), dz = Math.sin(a), sx = -dz * w, sz = dx * w, foot = 0.05 * out, tone = 0.8 + r() * 0.35
        const at = (t: number) => [dx * (foot + reach * (t * (1 - bend) + t * t * bend)), high * (t * (1 + bend * 0.6) - t * t * bend * 0.6), dz * (foot + reach * (t * (1 - bend) + t * t * bend))]
        for (let s = 0; s < steps; s++) {
            const A = at(s / steps), B = at((s + 1) / steps), wa = 1 - s / steps * 0.75, wb = s + 1 === steps ? 0 : 1 - (s + 1) / steps * 0.75
            const q = [[A[0] - sx * wa, A[1], A[2] - sz * wa], [A[0] + sx * wa, A[1], A[2] + sz * wa], [B[0] + sx * wb, B[1], B[2] + sz * wb], [B[0] - sx * wb, B[1], B[2] - sz * wb]]
            // (seen from both sides, lit as the tuft it belongs to)
            for (const i of wb ? [0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0] : [0, 1, 2, 2, 1, 0]) {
                p.push(...q[i])
                n.push(dx * 0.35, 0.9, dz * 0.35)
                // (dark at the foot, where the others stand about it)
                const d = tone * (0.74 + 0.38 * Math.min(1, q[i][1] * 2.4))
                c.push(d, d, d)
            }
        }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    g.setAttribute('color', new Float32BufferAttribute(c, 3))
    return g
}

/** A shell lying open: a fan, ribbed, hollow side down. 1 m across */
export function shell(seed: number): BufferGeometry {
    const r = random(seed), ribs = 9 + Math.floor(r() * 4), rings = 4, p: number[] = [], n: number[] = [], c: number[] = [], deep = 0.26 + r() * 0.12
    const at = (i: number, k: number) => { const a = (i / ribs - 0.5) * 2.5, t = k / rings, out = t * (1 - 0.10 * Math.abs(a)), up = deep * Math.sin(Math.min(1, t * 1.02) * Math.PI * 0.94) * (1 + (i % 2 ? 0.16 : -0.05) * t); return new Vector3(Math.sin(a) * out * 0.62, up, Math.cos(a) * out * 0.9 - 0.42) }
    for (let i = 0; i < ribs; i++) for (let k = 0; k < rings; k++) for (const t of [[[i, k], [i, k + 1], [i + 1, k + 1]], [[i, k], [i + 1, k + 1], [i + 1, k]]]) {
        const v = t.map(([a, b]) => at(a, b)), m = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]))
        if (m.lengthSq() < 1e-10) continue
        m.normalize()
        for (const q of v) { p.push(...q.toArray()); n.push(...m.toArray()); const d = (k % 2 ? 0.86 : 1.06) * (i % 2 ? 1.04 : 0.94); c.push(d, d, d) }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    g.setAttribute('color', new Float32BufferAttribute(c, 3))
    return g
}

export interface DryLike {
    /** for every 100 square metres: places with stones, places with grass, shells along the tide's line */
    rocky: number
    tufts: number
    shells: number
    /** the largest stone, metres across */
    stone: number
    /** the highest tuft, metres */
    tuft: number
    stones: [string, string]
    grass: [string, string]
}
export const DRY: DryLike = {rocky: 1.4, tufts: 1.2, shells: 0, stone: 1.9, tuft: 0.62, stones: ['#d2ab8c', '#b8a29a'], grass: ['#ecd08d', '#d9ae66']}

export interface Spot {kind: 'stone' | 'tuft' | 'shell', x: number, z: number, size: number, high: number, turn: number, tone: number}
/** All of it about a middle, so many metres each way; `sand`: how far inside the sand a place is (metres) */
export function place(like: DryLike, at: [number, number], reach: number, sand: (x: number, z: number) => number, seed = 5): Spot[] {
    const r = random(seed), out: Spot[] = [], area = reach * reach * 4 / 100, much = Math.round(area * (like.rocky + like.tufts)), wind: [number, number] = [0.8, 0.6]
    const put = (s: Spot, edge: number) => { if (sand(s.x, s.z) > edge) out.push(s) }
    for (let k = 0; k < much; k++) {
        const x = at[0] + (r() - 0.5) * reach * 2, z = at[1] + (r() - 0.5) * reach * 2, grand = r() ** 2, rocky = r() < like.rocky / (like.rocky + like.tufts)
        if (rocky) {
            const size = like.stone * (0.22 + 0.78 * grand)
            put({kind: 'stone', x, z, size, high: 0.75 + r() * 0.35, turn: r() * 6.28, tone: r()}, 0.6 + size / 2)
            if (r() < 0.5) put({kind: 'stone', x: x + size * (0.5 + r() * 0.3) * (r() < 0.5 ? -1 : 1), z: z + (r() - 0.5) * size, size: size * (0.35 + r() * 0.25), high: 0.7 + r() * 0.3, turn: r() * 6.28, tone: r()}, 0.6)
            for (let j = Math.floor(3 + r() * 8 * (0.4 + grand)); j > 0; j--) { const a = r() * 6.283, d = size * (0.55 + r() * r() * 1.6); put({kind: 'stone', x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, size: 0.06 + r() * r() * 0.2 * (0.5 + size), high: 0.6 + r() * 0.4, turn: r() * 6.28, tone: r()}, 0.2) }
        }
        // grass: in the lee of the stone, or a company of its own: one or two old tufts, young ones about them
        const n = Math.floor((rocky ? 2 : 4) + r() * 7), far = rocky ? like.stone * 0.5 : 0
        for (let j = 0; j < n; j++) {
            const a = r() * 6.283, d = Math.sqrt(r()) * (0.9 + n * 0.13), old = j < 2 ? 0.7 + r() * 0.3 : 0.25 + r() * 0.35
            put({kind: 'tuft', x: x + wind[0] * far + Math.cos(a) * d * 1.3, z: z + wind[1] * far + Math.sin(a) * d, size: like.tuft * old * (0.9 + r() * 0.4), high: like.tuft * old, turn: r() * 6.28, tone: r()}, 0.15)
        }
    }
    for (let k = Math.round(area * like.shells); k > 0; k--) put({kind: 'shell', x: at[0] + (r() - 0.5) * reach * 2, z: at[1] + (r() - 0.5) * reach * 2, size: 0.05 + r() ** 3 * 0.11, high: 1, turn: r() * 6.28, tone: r()}, 0)
    return out
}

const KINDS = 5
/** how far off a thing so large is still to be seen: where it is less than a dot of the page high (metres for each metre) */
export const SEEN = 1700
export class Dry {
    readonly root = new Object3D()
    private _kinds: Record<Spot['kind'], Kind[]>
    private _layer: Layer
    private _told = new Set<string>()

    constructor(many: Many) {
        this.root.name = 'Dry things'
        this._layer = many.layer('Dry things')
        const make = (name: string, kind: number, more = {}) => {
            const m = new PhysicalMaterial({vertexColors: true, roughness: 0.9, ...more})
            m.name = name
            m.userData.disposeOnIdle = false
            dressMaterial(m as unknown as IMaterial, {kind})
            return m
        }
        const all = (material: PhysicalMaterial, of: (k: number) => BufferGeometry, far = of) => Array.from({length: KINDS}, (_, k) => { const geometry = of(k); return many.kind([[{geometry, material}], [{geometry: far === of ? geometry : far(k), material}]])! })
        this._kinds = {stone: all(make('Dry stone', KIND.rock), k => block(211 + k * 7)), tuft: all(make('Dry grass', KIND.plain), k => dryTuft(3 + k * 5, 38 + k * 9), k => dryTuft(3 + k * 5, 9 + k * 2, 3.4, 1)), shell: all(make('Shell', KIND.plain), k => shell(5 + k))}
    }

    /** put anew on a land */
    set(like: DryLike, land: Land, at: [number, number], reach: number, sand: (x: number, z: number) => number, shells?: (x: number, z: number) => boolean, stands?: (x: number, z: number) => boolean) {
        const spots = place(like, at, reach, sand).filter(s => (s.kind === 'shell' ? shells : stands)?.(s.x, s.z) ?? true), m = new Matrix4(), q = new Quaternion(), tilt = new Quaternion(), UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), v = new Vector3(), size = new Vector3(), tint = new Color(), other = new Color()
        const groups = new Map<string, One[]>(), two = {stone: like.stones, tuft: like.grass, shell: ['#fff1e2', '#e7a99b']}
        spots.forEach((s, i) => {
            const key = Math.floor(s.x / SQUARE) + ',' + Math.floor(s.z / SQUARE), flat = s.kind === 'tuft' ? s.high : s.high * s.size, c = tint.set(two[s.kind][0]).lerp(other.set(two[s.kind][1]), s.tone)
            q.setFromAxisAngle(UP, s.turn).multiply(tilt.setFromAxisAngle(X, s.kind === 'stone' ? (s.tone - 0.5) * 0.3 : 0))
            const one: One = {kind: this._kinds[s.kind][i % KINDS], at: m.compose(v.set(s.x, land.height(s.x, s.z) + (s.kind === 'stone' ? 0.16 * flat : -0.01), s.z), q, size.set(s.size, flat, s.size)).toArray(), tint: [c.r, c.g, c.b], most: Math.max(s.size, flat) * SEEN}, l = groups.get(key)
            if (l) l.push(one); else groups.set(key, [one])
        })
        for (const key of this._told) if (!groups.has(key)) this._layer.set(key, [], [])
        for (const [key, l] of groups) this._layer.set(key, l, [FEWER, Infinity])
        this._told = new Set(groups.keys())
    }
    /** whether it is there at all */
    update(on: boolean) { this._layer.on = on && !!this.root.parent }
}
const SQUARE = 60
/** from so far off a tuft has fewer, wider blades (metres) */
export const FEWER = 95
