import {BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Float32BufferAttribute, IcosahedronGeometry, LatheGeometry, Matrix4, Mesh, Object3D, type PhysicalMaterial, PlaneGeometry, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3} from 'threepipe'
import {paint} from '../items/general.js'
import {type Rand, stream} from '../looklab/random.js'
import {KIND} from '../looklab/style.js'
import {life} from './life.js'

// Things made of many small parts: planks, stones, straws, each a shape, a surface, a place, a size and a colour. A thing is a list of
// calls to `add`; `build` makes one mesh for each surface of it, in the look of the game.
// The way of working and all shapes but the box are those of procedural-island-skills (github.com/proyecto26/procedural-island-skills,
// src/build/kit.js), MIT License, Copyright (c) 2026 Proyecto 26: see things/LICENSE.

export type V3 = [x: number, y: number, z: number]
export {type Rand, stream}
const tinted = new Color()
/** a colour moved a little, so that no two parts match */
export function vary(r: Rand, color: string | Color, amount = 0.1): Color {
    tinted.set(color as string)
    const k = 1 + r.around(amount)
    return new Color(tinted.r * k * (1 + r.around(amount * 0.3)), tinted.g * k, tinted.b * k * (1 + r.around(amount * 0.3)))
}

/** a box with its edges broken: a narrow face along each, as wide in metres whatever its size (so it is made for each size) */
const turned = (profile: [number, number][], sides = 14) => new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), sides)
const SHAPES: Record<string, () => BufferGeometry> = {
    box: () => new BoxGeometry(),
    shingle: () => new CylinderGeometry(0.5, 0.5, 1, 6, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI),
    cylinder: () => new CylinderGeometry(0.5, 0.5, 1, 12),
    cone: () => new ConeGeometry(0.5, 1, 12),
    ball: () => new SphereGeometry(0.5, 9, 6),
    bud: () => new IcosahedronGeometry(0.5, 0),
    // (round though it has few faces: each corner looks away from its middle)
    berry: () => { const g = new IcosahedronGeometry(0.5, 0); g.setAttribute('normal', g.attributes.position.clone()); g.normalizeNormals(); return g },
    apple: () => new SphereGeometry(0.5, 7, 5),
    post: () => new CylinderGeometry(0.5, 0.5, 1, 8),
    rod: () => new CylinderGeometry(0.5, 0.5, 1, 6, 1, true),
    sheet() {
        const g = new PlaneGeometry(1, 1, 12, 5).translate(0, -0.5, 0), p = g.attributes.position
        for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = -p.getY(i); p.setZ(i, (Math.sin(x * 15 + y) * 0.32 + Math.sin(x * 6.3 + 1) * 0.4) * (0.15 + y) + y * y * 0.7) }
        g.computeVertexNormals()
        return g
    },
    jar: () => turned([[0, -0.5], [0.27, -0.5], [0.4, -0.34], [0.485, -0.12], [0.47, 0.06], [0.36, 0.24], [0.25, 0.33], [0.235, 0.4], [0.3, 0.5], [0.25, 0.49], [0.19, 0.38], [0, 0.34]]),
    bowl: () => turned([[0, -0.5], [0.2, -0.5], [0.22, -0.42], [0.37, -0.2], [0.47, 0.18], [0.5, 0.5], [0.46, 0.48], [0.42, 0.2], [0.3, -0.12], [0, -0.26]]),
    sack: () => turned([[0, -0.5], [0.38, -0.49], [0.49, -0.36], [0.5, -0.14], [0.42, 0.1], [0.24, 0.29], [0.13, 0.37], [0.15, 0.42], [0.25, 0.5], [0.12, 0.46], [0, 0.43]]),
    barrel: () => turned([[0, -0.5], [0.4, -0.5], [0.455, -0.3], [0.485, -0.1], [0.485, 0.1], [0.455, 0.3], [0.4, 0.5], [0.4, 0.47], [0, 0.47]]),
    ring: () => new TorusGeometry(0.44, 0.06, 5, 16),
    cap: () => new CylinderGeometry(0.5, 0.5, 1, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2),
    spike: () => new ConeGeometry(0.5, 1, 5, 1, true),
    hoop: () => new TorusGeometry(0.44, 0.06, 3, 8),
    cloth: () => new PlaneGeometry(1, 1, 2, 2).translate(0, -0.5, 0),
    leaf() {
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, -0.28, 0.45, 0.06, 0, 0.5, -0.04, 0.28, 0.45, 0.06, 0, 1, 0.1], 3))
        g.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4])
        g.computeVertexNormals()
        return g
    },
}
const shapes = new Map<string, {p: Float32Array, n: Float32Array}>()
/** a shape's corners and the ways they face, three for each triangle */
function shape(name: string) {
    let s = shapes.get(name)
    if (!s) { const own = SHAPES[name](), g = own.index ? own.toNonIndexed() : own; shapes.set(name, s = {p: g.attributes.position.array as Float32Array, n: g.attributes.normal.array as Float32Array}) }
    return s
}
const BEVEL = 0.012
/** a box so large, its edges broken */
function box(w: number, h: number, d: number): {p: number[], n: number[]} {
    const half = [w / 2, h / 2, d / 2], b = Math.min(BEVEL, Math.min(...half) * 0.4), p: number[] = [], n: number[] = [], k = Math.SQRT1_2
    const face = (a: V3, c: V3, e: V3, f: V3, m: V3) => { p.push(...a, ...c, ...e, ...a, ...e, ...f); for (let i = 0; i < 6; i++) n.push(...m) }
    for (let axis = 0; axis < 3; axis++) for (const s of [1, -1]) {
        const u = (axis + 1) % 3, v = (axis + 2) % 3, at = (i: number, j: number): V3 => { const q: V3 = [0, 0, 0]; q[axis] = s * half[axis]; q[u] = i * (half[u] - b); q[v] = j * (half[v] - b); return q }, m: V3 = [0, 0, 0]
        m[axis] = s
        const c = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]
        if (s < 0) c.reverse()
        face(c[0], c[1], c[2], c[3], m)
        // the edge towards +u and -u (each edge once)
        for (const t of [1, -1]) {
            const one = (j: number): V3 => { const q: V3 = [0, 0, 0]; q[axis] = s * half[axis]; q[u] = t * (half[u] - b); q[v] = j * (half[v] - b); return q }, two = (j: number): V3 => { const q: V3 = [0, 0, 0]; q[axis] = s * (half[axis] - b); q[u] = t * half[u]; q[v] = j * (half[v] - b); return q }, o: V3 = [0, 0, 0]
            o[axis] = s * k
            o[u] = t * k
            const e = [one(-1), two(-1), two(1), one(1)]
            if (s * t < 0) e.reverse()
            face(e[0], e[1], e[2], e[3], o)
        }
    }
    return {p, n}
}

/** from half way out */
const COARSE: Record<string, string> = {cylinder: 'rod', ball: 'berry', apple: 'berry', barrel: 'rod', cone: 'spike', ring: 'hoop', sheet: 'cloth'}
/** what a surface is in our look */
const LOOK: Record<string, () => PhysicalMaterial> = {
    life,
    wood: () => paint('Thing wood', {kind: KIND.painted}, true), stone: () => paint('Thing stone', {kind: KIND.painted}, true), cloth: () => paint('Thing cloth', {kind: KIND.plain}, true),
    leaf: () => paint('Thing leaves', {kind: KIND.plain}, true), metal: () => paint('Thing metal', {kind: KIND.plain}, true), fire: () => { const m = paint('Thing fire', {kind: KIND.plain}, true); m.emissive.set('#ff9a12'); m.emissiveIntensity = 1.6; return m },
}
const SAME: Record<string, string> = {board: 'wood', paint: 'wood', lacquer: 'wood', brick: 'stone', flag: 'stone', tile: 'stone', limewash: 'stone', thatch: 'leaf', plain: 'cloth', glaze: 'metal', glass: 'metal', wick: 'fire'}

const hsl = {h: 0, s: 0, l: 0}
/** their colours are of an older, darker look: brighter and fuller they go with ours; what is nearly black turns to deep blue */
function ours(c: Color, surface: string): Color {
    c.getHSL(hsl)
    const l = surface === 'fire' ? hsl.l : Math.min(0.9, hsl.l < 0.12 ? hsl.l * 1.5 + 0.03 : hsl.l * 1.28 + 0.045), blue = hsl.l < 0.12 && hsl.s < 0.35
    // (wood stays wood: brown made fuller would be orange)
    const wood = hsl.h > 0.04 && hsl.h < 0.12 && hsl.s < 0.5
    return c.setHSL(blue ? 0.64 : hsl.h, Math.min(0.92, blue ? 0.3 : hsl.s * (wood ? 1.12 : hsl.s > 0.1 ? 1.42 : 1.15)), wood ? Math.min(0.9, l * 1.12) : l)
}

/** what a corner of something that lives does (life.ts): a plant over its foot, a cloth under its line, or a ball (a flower; a fruit) */
export type Lives = {foot: number} | {line: number} | 'flower' | 'fruit'
interface Part {shape: string, size: V3, at: Matrix4, color: Color, lives?: Lives}
const euler = new Euler(), turn = new Quaternion(), place = new Vector3(), one = new Vector3(1, 1, 1), v = new Vector3()
export class Kit {
    frame = new Matrix4()
    /** where it gives light after dark, where smoke rises */
    readonly lights: Vector3[] = []
    readonly smoke: Vector3[] = []
    readonly fires: (Vector3 | {x: number, y: number, z: number, size: number})[] = []
    private _sets = new Map<string, Part[]>()
    private _odd = 0
    /** `coarse`: as it is from half way out, its boards plain boxes, its round things with few sides */
    constructor(readonly coarse = false, /** all that does not live is of one surface */ private _plain = false) {}
    /** everything in the kit's frame that is added while it is drawn lives so */
    lives(how: Lives, draw: () => void) { const was = this._lives; this._lives = how; draw(); this._lives = was }
    private _lives?: Lives
    /** its colours are ours already; `older`: those of what is drawn meanwhile are not */
    bright = false
    older(draw: () => void) { const was = this.bright; this.bright = false; draw(); this.bright = was }

    place([x, y, z]: V3) { return new Vector3(x, y, z).applyMatrix4(this.frame) }
    light(at: V3, _reach = 7) { this.lights.push(this.place(at)) }
    /** `draw` with its origin moved there, and turned by ry, rx, rz. Calls nest */
    at([x, y, z]: V3, [ry = 0, rx = 0, rz = 0]: number[], draw: () => void) {
        const outer = this.frame
        this.frame = outer.clone().multiply(new Matrix4().makeRotationFromEuler(euler.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z))
        draw()
        this.frame = outer
    }
    /** a part: its middle, its size (metres), its colour, its turn */
    add(name: string, surface: string, [x, y, z]: V3, [w, h, d]: V3, color: string | Color, [rx = 0, ry = 0, rz = 0]: number[] = []) {
        const key = this._plain && surface !== 'life' ? 'wood' : SAME[surface] ?? surface, more = name === 'box' ? ((this._odd++ * 0.618034) % 1) * 0.004 : 0
        if (surface === 'wick') this.lights.push(this.place([x, y, z]))
        turn.setFromEuler(euler.set(rx, ry, rz, 'YXZ'))
        let l = this._sets.get(key)
        if (!l) this._sets.set(key, l = [])
        l.push({shape: name, size: [w + more, h + more, d + more], at: new Matrix4().compose(place.set(x, y, z), turn, one).premultiply(this.frame), color: this.bright ? new Color().set(color as string) : ours(new Color().set(color as string), key), ...key === 'life' ? {lives: this._lives ?? {foot: 0}} : {}})
    }
    get parts() { return [...this._sets.values()].reduce((s, l) => s + l.length, 0) }
    /** one mesh for each surface */
    build(): Object3D {
        const o = new Object3D()
        for (const [key, all] of this._sets) {
            const made = all.map(q => { if (q.shape === 'box' && !this.coarse) return box(...q.size); const s = shape(this.coarse ? COARSE[q.shape] ?? q.shape : this._plain && q.shape === 'cylinder' ? 'post' : q.shape), p = new Array<number>(s.p.length), n = new Array<number>(s.p.length); for (let i = 0; i < p.length; i++) { p[i] = s.p[i] * q.size[i % 3]; n[i] = s.n[i] / q.size[i % 3] } return {p, n} })
            const count = made.reduce((s, m) => s + m.p.length, 0), p = new Float32Array(count), n = new Float32Array(count), c = new Float32Array(count)
            let k = 0
            made.forEach((m, i) => {
                const {at, color} = all[i]
                for (let j = 0; j < m.p.length; j += 3, k += 3) {
                    v.set(m.p[j], m.p[j + 1], m.p[j + 2]).applyMatrix4(at).toArray(p, k)
                    v.set(m.n[j], m.n[j + 1], m.n[j + 2]).transformDirection(at).toArray(n, k)
                    color.toArray(c, k)
                }
            })
            const g = new BufferGeometry()
            g.setAttribute('position', new Float32BufferAttribute(p, 3))
            g.setAttribute('normal', new Float32BufferAttribute(n, 3))
            g.setAttribute('color', new Float32BufferAttribute(c, 3))
            if (key === 'life') {
                const does = new Float32Array(count / 3 * 2)
                let i = 0
                made.forEach((m, j) => { const how = all[j].lives!; for (let e = 0; e < m.p.length; e += 3, i++) if (typeof how === 'string') does[i * 2 + 1] = all[j].size[0] / 2 * (how === 'fruit' ? -1 : 1); else does[i * 2] = 'foot' in how ? Math.max(0.001, p[i * 3 + 1] - how.foot) : Math.min(-0.001, p[i * 3 + 1] - how.line) })
                g.setAttribute('uv', new Float32BufferAttribute(does, 2))
            }
            const m = new Mesh(g, (LOOK[key] ?? LOOK.wood)())
            m.name = key
            m.castShadow = key !== 'fire'
            m.receiveShadow = true
            m.userData.__keepShadowDef = true
            o.add(m)
        }
        return o
    }
}
