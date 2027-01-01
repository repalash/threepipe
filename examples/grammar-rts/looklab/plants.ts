import {BufferGeometry, BufferAttribute, LOD, Mesh, type PhysicalMaterial, Vector3} from 'threepipe'

// The look lab's planting as geometry: bushes of leaf sprigs in three kinds (round, tall, flowering), grass tufts and
// flowers. A leaf is lit as the mass it belongs to (its normal leans to the bush's own), lighter toward its tip and in
// the sprigs that stick out, so a bush has a loose bright edge over a dark inside.

const {sin, cos, PI, max} = Math
const tau = PI * 2
export type Rand = () => number

export {random} from './random.js'

type V3 = [number, number, number]

/** Triangles, each corner with its colour, a normal and (if any is given) its place on a texture in metres */
/** numbers laid one after another, as the graphics card has them: a plain list of millions takes twice the room, and as much again each time it
 * grows. They lie in pieces that stay where they are, and are put together once (`done`) */
export class Row {
    length = 0
    private _full: Float32Array[] = []
    private _a = new Float32Array(FIRST)
    private _k = 0
    /** the piece that is being filled */
    get at(): Float32Array<ArrayBuffer> { return this._a }
    /** room for so many more, side by side: where they begin in `at` */
    room(more: number): number {
        if (this._k + more > this._a.length) { this._full.push(this._a.subarray(0, this._k)); this._a = new Float32Array(Math.min(FIRST << 7, Math.max(FIRST, this._a.length * 2))); this._k = 0 }
        const from = this._k
        this._k += more
        this.length += more
        return from
    }
    push(a: number, b: number, c?: number) { const k = this.room(c === undefined ? 2 : 3); this._a[k] = a; this._a[k + 1] = b; if (c !== undefined) this._a[k + 2] = c }
    /** all of them in one */
    done(): Float32Array<ArrayBuffer> {
        if (this._full.length || this._a.length !== this.length) {
            const all = new Float32Array(this.length)
            let o = 0
            for (const f of [...this._full, this._a.subarray(0, this._k)]) { all.set(f, o); o += f.length }
            this._full = []
            this._a = all
            this._k = this.length
        }
        return this._a
    }
}
/** (so that a triangle, a corner and a place on a texture each fill it to the last) */
const FIRST = 576
export class Tris {
    p = new Row()
    n = new Row()
    c = new Row()
    uv = new Row()
    tri(a: V3, b: V3, c: V3, ca: V3, cb: V3, cc: V3, n: V3) {
        // (number by number: a hundred thousand of these are laid for one hall, and spreading lists took most of its time)
        const k = this.p.room(9), p = this.p.at, m = (this.n.room(9), this.n.at), q = (this.c.room(9), this.c.at)
        for (let d = 0; d < 3; d++) {
            p[k + d] = a[d]; p[k + 3 + d] = b[d]; p[k + 6 + d] = c[d]
            m[k + d] = m[k + 3 + d] = m[k + 6 + d] = n[d]
            q[k + d] = ca[d]; q[k + 3 + d] = cb[d]; q[k + 6 + d] = cc[d]
        }
    }
    /** a flat four-sided face in one tone, its own normal, its texture place by its corners in metres */
    quad(a: V3, b: V3, c: V3, d: V3, tone: number, uv: [number, number][]) {
        const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]
        const n = new Vector3(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]).normalize().toArray() as V3
        const t: V3 = [tone, tone, tone]
        this.tri(a, b, c, t, t, t, n)
        this.tri(a, c, d, t, t, t, n)
        for (const i of [0, 1, 2, 0, 2, 3]) this.uv.push(uv[i][0], uv[i][1])
    }
    get triangles() { return this.p.length / 9 }
    /** its numbers as they are */
    get raw() { return {p: this.p.done(), n: this.n.done(), c: this.c.done()} }
    mesh(name: string, m: PhysicalMaterial, shadows = true) {
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(this.p.done(), 3))
        g.setAttribute('normal', new BufferAttribute(this.n.done(), 3))
        g.setAttribute('color', new BufferAttribute(this.c.done(), 3))
        if (this.uv.length) g.setAttribute('uv', new BufferAttribute(this.uv.done(), 2))
        g.computeBoundingSphere()
        const mesh = new Mesh(g, m)
        mesh.name = name
        mesh.castShadow = shadows
        mesh.receiveShadow = true
        mesh.userData.__keepShadowDef = true
        return mesh
    }
}

/** Leaves as they are, and from afar: there three of five, a little larger, each of two triangles. `far`: metres off it changes */
export function leafy(t: Tris, name: string, m: PhysicalMaterial, far = 34, /** the round masses its leaves lie about: x, y, z, how wide (for its far versions) */ crowns: number[][] = []): LOD { return leafyOf(t.mesh(name, m), lighter(t.raw).mesh(name, m), far, crowns) }
/** the same of its two versions, made one after the other */
export function leafyOf(near: Mesh, away: Mesh, far = 34, crowns: number[][] = []): LOD {
    const l = new LOD(), {name} = near
    // (what items/afar.ts goes by: how many numbers a leaf takes, and the masses)
    Object.assign(near.geometry.userData, {leaf: 36, crowns})
    Object.assign(away.geometry.userData, {leaf: 18, crowns})
    away.visible = false
    l.name = name
    l.addLevel(near, 0)
    l.addLevel(away, far, 0.08)
    return l
}
/** leaves as from afar: three of five, a little larger, each of two triangles */
export function lighter(t: {p: ArrayLike<number>, n: ArrayLike<number>, c: ArrayLike<number>}): Tris {
    const CORNERS = 36, light = new Tris(), of = Math.floor(t.p.length / CORNERS), g = 1.3
    // (a leaf's corners as leaf() lays them: its foot, its left and right, its tip)
    const at = (from: ArrayLike<number>, i: number, k: number): V3 => [from[i * CORNERS + k * 3], from[i * CORNERS + k * 3 + 1], from[i * CORNERS + k * 3 + 2]]
    for (let i = 0; i < of; i++) {
        if (i * 7 % 5 > 2) continue
        const foot = at(t.p, i, 0), [right, left, tip] = [1, 2, 10].map(k => at(t.p, i, k).map((v, a) => foot[a] + (v - foot[a]) * g) as V3), n = at(t.n, i, 0)
        light.tri(foot, right, left, at(t.c, i, 0), at(t.c, i, 1), at(t.c, i, 2), n)
        light.tri(right, tip, left, at(t.c, i, 1), at(t.c, i, 10), at(t.c, i, 2), n)
    }
    return light
}

const LEAF: V3 = [0.09, 0.24, 0.05]
const shade = (k: number): V3 => [LEAF[0] * k, LEAF[1] * k, LEAF[2] * k]

/** One oval leaf from `p` along `d`, `side` across it */
function leaf(out: Tris, p: Vector3, d: Vector3, side: Vector3, l: number, w: number, tone: number, n: V3) {
    const at = (u: number, v: number): V3 => [p.x + d.x * u * l + side.x * v * w, p.y + d.y * u * l + side.y * v * w, p.z + d.z * u * l + side.z * v * w]
    const root = shade(tone * 0.72), mid = shade(tone), tip = shade(tone * 1.32)
    const r = at(0, 0), a = at(0.38, 0.5), b = at(0.38, -0.5), c = at(0.75, 0.34), e = at(0.75, -0.34), t = at(1, 0)
    out.tri(r, b, a, root, mid, mid, n); out.tri(b, e, a, mid, mid, mid, n); out.tri(e, c, a, mid, mid, mid, n); out.tri(e, t, c, mid, tip, mid, n)
}

/** A sprig: a rosette of leaves round `d` */
function sprig(out: Tris, rand: Rand, p: Vector3, d: Vector3, size: number, tone: number, leaves: number) {
    const a = new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(d).normalize(), b = new Vector3().crossVectors(d, a), l = new Vector3(), s = new Vector3()
    const n = d.clone().addScaledVector(new Vector3(0, 1, 0), 0.25).normalize(), turn = rand() * tau
    for (let k = 0; k < leaves; k++) {
        const q = turn + k * tau / leaves + (rand() - 0.5) * 0.5
        l.copy(a).multiplyScalar(cos(q)).addScaledVector(b, sin(q)).addScaledVector(d, 0.15 + rand() * 0.55).normalize()
        s.crossVectors(d, l).normalize()
        // each leaf a little its own way, so a sprig is not one flat star
        const nn = n.clone().addScaledVector(l, 0.35).normalize().toArray() as V3
        leaf(out, p, l, s, size * (0.75 + rand() * 0.45), size * (0.5 + rand() * 0.12), tone * (0.88 + rand() * 0.24), nn)
    }
}

/** A blossom of five petals facing `d` */
export function blossom(out: Tris, p: Vector3, d: Vector3, r: number, turn: number) {
    const a = new Vector3(d.z, 0.01, -d.x).normalize(), b = new Vector3().crossVectors(d, a), n = d.toArray() as V3
    const at = (q: number, k: number, h = 0): V3 => [p.x + (a.x * cos(q) + b.x * sin(q)) * r * k + d.x * h, p.y + (a.y * cos(q) + b.y * sin(q)) * r * k + d.y * h, p.z + (a.z * cos(q) + b.z * sin(q)) * r * k + d.z * h]
    const pale: V3 = [0.9, 0.82, 0.6], heart: V3 = [0.6, 0.5, 0.3]
    for (let k = 0; k < 5; k++) {
        const q = turn + k * tau / 5
        out.tri(at(q, 0), at(q - 0.56, 0.86, r * 0.25), at(q, 1.05, r * 0.3), heart, pale, pale, n)
        out.tri(at(q, 0), at(q, 1.05, r * 0.3), at(q + 0.56, 0.86, r * 0.25), heart, pale, pale, n)
    }
}

export type BushKind = 'round' | 'tall' | 'flowering'

/** A bush of radius r on the ground at (x, y, z); a flowering one puts its blossoms in `flowers` */
export function bush(out: Tris, flowers: Tris, rand: Rand, kind: BushKind, x: number, y: number, z: number, r: number) {
    const own = 0.9 + rand() * 0.25, p = new Vector3(), d = new Vector3()
    if (kind === 'tall') {
        // stems fanning up from one foot, leaf pairs smaller toward the top, a few carrying blossoms
        const stems = Math.round(7 + r * 9)
        for (let i = 0; i < stems; i++) {
            const a = rand() * tau, foot = Math.sqrt(rand()) * r * 0.45, h = r * (1.9 + rand() * 1.1), out0 = 0.12 + rand() * 0.3, bloom = rand() < 0.45
            const steps = Math.round(h / 0.1)
            for (let k = 1; k <= steps; k++) {
                const t = k / steps, q = a + k * 2.4
                p.set(x + cos(a) * (foot + out0 * h * t * t), y + h * t, z + sin(a) * (foot + out0 * h * t * t))
                d.set(cos(q), 0.55 + t * 0.5, sin(q)).normalize()
                if (bloom && t > 0.55) blossom(flowers, p.clone().addScaledVector(d, 0.05), d, 0.062 * (1.35 - t * 0.6), q)
                else sprig(out, rand, p, d, 0.15 * (1.25 - t * 0.6), own * (0.6 + 0.6 * t), 3)
            }
        }
        return
    }
    // an uneven mass: the radius swells and sinks round it
    const f = [rand() * tau, rand() * tau, rand() * tau], w = 1 + rand() * 0.35, tall = 0.78 + rand() * 0.25
    const swell = (v: Vector3) => 0.86 + 0.13 * sin(v.x * 3.1 + f[0]) * cos(v.z * 2.7 + f[1]) + 0.1 * sin(v.y * 4.3 + v.x * 3.7 + f[2]) + 0.07 * sin(v.z * 7.1 + v.y * 5.3 + f[0])
    const place = (k: number) => {
        const h = 1 - rand() * 1.5, a = rand() * tau, s = Math.sqrt(max(0, 1 - h * h))
        d.set(cos(a) * s, h, sin(a) * s)
        const q = r * swell(d) * k
        p.set(x + d.x * q * w, max(y + 0.05, y + r * 0.55 + d.y * q * tall), z + d.z * q)
    }
    const n = Math.round(430 * r * r) + 40, size = 0.125
    // the dark inside, close-set, so no light shows through
    // (a pot plant or a cabbage has no such inside)
    if (r > 0.3) for (let i = 0; i < n * 0.45; i++) { place(0.62 + rand() * 0.14); sprig(out, rand, p, d, size * 1.7, own * 0.42, 5) }
    for (let i = 0; i < n; i++) { place(0.86 + rand() * 0.16); sprig(out, rand, p, d, size, own * (0.74 + 0.3 * max(0, d.y) + rand() * 0.18), 5) }
    // the sprigs that stick out: the loose edge, and lighter
    for (let i = 0; i < n * 0.24; i++) { place(1.04 + rand() * 0.2); if (d.y > -0.1) sprig(out, rand, p, d, size * 0.92, own * (1.15 + rand() * 0.3), 4) }
    if (kind === 'flowering') for (let i = 0; i < n * 0.2; i++) { place(1.06 + rand() * 0.08); if (d.y > -0.2) blossom(flowers, p, d.clone().addScaledVector(new Vector3(0, 1, 0), 0.3).normalize(), 0.055 + rand() * 0.03, rand() * tau) }
}

/** A tuft of long grass, its blades bending out */
export function tuft(out: Tris, rand: Rand, x: number, y: number, z: number, h: number, blades = 11) {
    for (let i = 0; i < blades; i++) {
        const a = rand() * tau, l = h * (0.6 + rand() * 0.6), b = l * (0.25 + rand() * 0.45), w = 0.012 + rand() * 0.008, c = cos(a), s = sin(a), t = 0.85 + rand() * 0.35
        const foot: V3 = [x + c * 0.03, y, z + s * 0.03], mx = x + c * b * 0.4, mz = z + s * b * 0.4
        const m0: V3 = [mx - s * w, y + l * 0.6, mz + c * w], m1: V3 = [mx + s * w, y + l * 0.6, mz - c * w], tip: V3 = [x + c * b, y + l, z + s * b]
        const g = (k: number): V3 => [0.12 * k * t, 0.2 * k * t, 0.05 * k * t]
        out.tri(foot, m1, m0, g(0.55), g(1), g(1), [0, 1, 0])
        out.tri(m0, m1, tip, g(1), g(1), g(1.5), [0, 1, 0])
    }
}
