import {BufferAttribute, BufferGeometry, type Camera, type Material, Matrix4, Mesh, Object3D, type PhysicalMaterial, Vector3} from 'threepipe'
import {shadowOf} from '../things/life.js'
import {lighter} from '../looklab/plants.js'
import {heart, mesh as leavesMesh, thin} from './woods.js'

// Homes from afar. The nearer ones are drawn each by itself, in every piece. From where a board is a few dots wide it has no cut
// corners any more, and fewer, larger leaves stand before the dark of a crown, as those of the woods do (woods.ts); and all that
// stand together on a square of the land are drawn at once. All of it is made from the pieces of that very home: its size, its roof,
// its garden and its colours are its own at any distance.

/** `near`: as it is; `light`: with the leaves a garden has from there; `far`, `off`: its main shapes, simpler */
export type How = 'near' | 'light' | 'far' | 'off'
/** from so many metres on each of them is drawn */
export const FROM: Record<Exclude<How, 'near'>, number> = {light: 45, far: 105, off: 260}
export const howFar = (metres: number): How => metres > FROM.off ? 'off' : metres > FROM.far ? 'far' : metres > FROM.light ? 'light' : 'near'
interface Part {geometry: BufferGeometry, material: Material}

const keep = (g: BufferGeometry) => { g.userData.disposeOnIdle = false; return g }
const made = new WeakMap<BufferGeometry, Partial<Record<How, BufferGeometry>>>()

/** a piece's shape as it is from there */
export function simpler(g: BufferGeometry, how: How): BufferGeometry {
    if (how === 'near') return g
    // (what stands in gardens brings its own plain shape: things/garden.ts)
    if (g.userData.far) return how === 'light' ? g : g.userData.far as BufferGeometry
    let own = made.get(g)
    if (!own) made.set(g, own = {})
    if (g.userData.leaf) return own[how] ??= foliage(g, how)
    return how === 'light' ? g : own.far ??= boards(g)
}
/** fewer and larger leaves, before the dark of the crowns they grow on */
function foliage(g: BufferGeometry, how: How): BufferGeometry {
    const {position, normal, color} = g.attributes, crowns = g.userData.crowns as number[][] | undefined ?? []
    let base = g
    if (g.userData.leaf === 36) { const l = lighter({p: position.array, n: normal.array, c: color.array}); base = leavesMesh(l) }
    if (how === 'light') return base
    const out = how === 'far' ? crowns.length ? thin(base, 2, 1.3) : thin(base, 5, 1.9) : thin(base, 18, 2.8)
    for (const c of crowns) if (how === 'far') heart(out, c, 0.74, 2, 1.3); else heart(out, c, 0.95, 1, 1.35)
    return leavesMesh(out)
}

const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3()
/** no wider than this is a board or a post (metres) */
const BOARD = 0.42
/** Its boards and posts as plain boxes, everything else as it is. A board is what hangs together by its corners and is long and thin */
export function boards(g: BufferGeometry): BufferGeometry {
    const p = g.attributes.position, ix = g.index, count = ix?.count ?? p.count, at = (k: number) => ix ? ix.getX(k) : k, of = new Int32Array(count / 3).map((_, k) => k), top = (k: number) => { while (of[k] !== k) k = of[k] = of[of[k]]; return k }, seen = new Map<number, number>()
    if (count < 60) return g
    for (let t = 0; t < of.length; t++) for (let q = 0; q < 3; q++) {
        const k = at(t * 3 + q), key = (Math.round(p.getX(k) * 500) * 40009 + Math.round(p.getY(k) * 500)) * 40009 + Math.round(p.getZ(k) * 500), was = seen.get(key)
        if (was === undefined) seen.set(key, t); else of[top(t)] = top(was)
    }
    const all = new Map<number, number[]>()
    for (let t = 0; t < of.length; t++) { const k = top(t), l = all.get(k); if (l) l.push(t); else all.set(k, [t]) }
    const names = Object.keys(g.attributes), out = Object.fromEntries(names.map(k => [k, [] as number[]]))
    const copy = (k: number) => { for (const w of names) { const from = g.attributes[w]; for (let d = 0; d < from.itemSize; d++) out[w].push(from.getComponent(k, d)) } }
    let less = false
    for (const l of all.values()) {
        const box = l.length > 12 ? boxOf(p, l.flatMap(t => [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)])) : null
        if (!box) { for (const t of l) for (let q = 0; q < 3; q++) copy(at(t * 3 + q)); continue }
        less = true
        // (each colour by how much of the board has it; its place on the wood's photo from the corner that is nearest)
        const {mid, axes, half, corners} = box, tone = names.filter(w => !['position', 'normal', 'uv'].includes(w)).map(w => {
            const from = g.attributes[w], sum = new Array<number>(from.itemSize).fill(0)
            let whole = 0
            for (const t of l) {
                const [i, j, k] = [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)], big = b.fromBufferAttribute(p, j).sub(a.fromBufferAttribute(p, i)).cross(c.fromBufferAttribute(p, k).sub(a)).length()
                whole += big
                for (let d = 0; d < sum.length; d++) sum[d] += big * (from.getComponent(i, d) + from.getComponent(j, d) + from.getComponent(k, d)) / 3
            }
            return [w, sum.map(s => s / (whole || 1))] as const
        })
        for (let f = 0; f < 6; f++) {
            const u = f >> 1, s = f & 1 ? 1 : -1, v = (u + 1) % 3, w = (u + 2) % 3
            n.copy(axes[u]).multiplyScalar(s)
            for (const [x, y] of s > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] : [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) {
                a.copy(mid).addScaledVector(n, half[u]).addScaledVector(axes[v], half[v] * x).addScaledVector(axes[w], half[w] * y)
                out.position.push(a.x, a.y, a.z)
                out.normal?.push(n.x, n.y, n.z)
                for (const [name, value] of tone) out[name].push(...value)
                if (out.uv) { let near = corners[0], far = Infinity; for (const k of corners) { const d = b.fromBufferAttribute(p, k).distanceToSquared(a); if (d < far) { far = d; near = k } } out.uv.push(g.attributes.uv.getX(near), g.attributes.uv.getY(near)) }
            }
        }
    }
    if (!less) return g
    const r = new BufferGeometry()
    for (const k of names) r.setAttribute(k, new BufferAttribute(new Float32Array(out[k]), g.attributes[k].itemSize))
    return keep(r)
}
/** The box a board lies in, along itself (null: it is no board) */
function boxOf(p: BufferGeometry['attributes'][string], corners: number[]): {mid: Vector3, axes: Vector3[], half: number[], corners: number[]} | null {
    const mid = new Vector3(), m = [0, 0, 0, 0, 0, 0], q = new Vector3()
    for (const k of corners) mid.add(q.fromBufferAttribute(p, k))
    mid.divideScalar(corners.length)
    for (const k of corners) { q.fromBufferAttribute(p, k).sub(mid); m[0] += q.x * q.x; m[1] += q.x * q.y; m[2] += q.x * q.z; m[3] += q.y * q.y; m[4] += q.y * q.z; m[5] += q.z * q.z }
    // the way most of it goes, then the way most of the rest does
    const turned = (v: Vector3) => q.set(m[0] * v.x + m[1] * v.y + m[2] * v.z, m[1] * v.x + m[3] * v.y + m[4] * v.z, m[2] * v.x + m[4] * v.y + m[5] * v.z), one = new Vector3(0.61, 0.55, 0.57), two = new Vector3(-0.3, 0.8, -0.52)
    for (let k = 0; k < 24; k++) { if (turned(one).lengthSq() < 1e-16) return null; one.copy(q).normalize() }
    for (let k = 0; k < 24; k++) { turned(two).addScaledVector(one, -q.dot(one)); if (q.lengthSq() < 1e-16) { q.set(one.y, one.z, -one.x).addScaledVector(one, -(one.y * one.x + one.z * one.y - one.x * one.z)) } two.copy(q).normalize() }
    const axes = [one, two, new Vector3().crossVectors(one, two)], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    const sum = [0, 0, 0]
    for (const k of corners) { q.fromBufferAttribute(p, k).sub(mid); axes.forEach((x, i) => { const d = q.dot(x); lo[i] = Math.min(lo[i], d); hi[i] = Math.max(hi[i], d); sum[i] += d * d }) }
    // (as thick as most of it: a trunk is thinner at its top, a round post is no square one)
    const half = axes.map((_, i) => i ? Math.min((hi[i] - lo[i]) / 2, 1.2 * Math.sqrt(sum[i] / corners.length)) : (hi[i] - lo[i]) / 2), wide = Math.max(half[1], half[2])
    if (wide * 2 > BOARD || half[0] < wide * 2) return null
    axes.forEach((x, i) => mid.addScaledVector(x, (hi[i] + lo[i]) / 2))
    return {mid, axes, half, corners: [...new Set(corners)]}
}

/** a piece at its place */
export interface Laid extends Part {matrix: Matrix4}
/** Pieces at their places as one for each material, bit by bit: the caller goes on when it has time. What some have and others lack is
 * one (a colour) or nothing (a place on a photo) */
export function* gathering(all: Laid[]): Generator<void, Part[]> {
    const by = new Map<Material, Laid[]>(), out: Part[] = []
    for (const p of all) { const l = by.get(p.material); if (l) l.push(p); else by.set(p.material, [p]) }
    for (const [material, l] of by) {
        const sizes = new Map<string, number>(), geometry = new BufferGeometry()
        let corners = 0, count = 0, from = 0, k = 0
        for (const {geometry: g} of l) { corners += g.attributes.position.count; count += g.index?.count ?? g.attributes.position.count; for (const [name, v] of Object.entries(g.attributes)) sizes.set(name, v.itemSize) }
        const index = new Uint32Array(count), to = [...sizes].map(([name, size]) => [name, size, new Float32Array(corners * size)] as const)
        for (const {geometry: g, matrix} of l) {
            const many = g.attributes.position.count, x = g.index, ends = x?.count ?? many, turned = matrix.determinant() < 0
            for (const [name, size, into] of to) laid(g, name, size, into, from, matrix.elements)
            for (let i = 0; i < ends; i++) { const q = turned ? i - i % 3 + (i % 3 ? 3 - i % 3 : 0) : i; index[k++] = from + (x ? x.getX(q) : q) }
            from += many
            yield
        }
        for (const [name, size, into] of to) geometry.setAttribute(name, new BufferAttribute(into, size))
        geometry.setIndex(new BufferAttribute(index, 1))
        geometry.computeBoundingSphere()
        out.push({geometry: keep(geometry), material})
        yield
    }
    return out
}
/** one attribute of a piece as it lies there, from corner `at` on */
function laid(g: BufferGeometry, name: string, size: number, to: Float32Array, at: number, e: ArrayLike<number>) {
    const has = g.attributes[name], from = has?.itemSize === size ? has : null, many = g.attributes.position.count
    let k = at * size
    if (!from) { if (name === 'color') to.fill(1, k, k + many * size); return }
    const own = from.array instanceof Float32Array && !(from as {isInterleavedBufferAttribute?: boolean}).isInterleavedBufferAttribute ? from.array : null
    if (name === 'position' || name === 'normal') {
        const place = name === 'position'
        for (let i = 0; i < many; i++, k += 3) {
            const x = own ? own[i * 3] : from.getX(i), y = own ? own[i * 3 + 1] : from.getY(i), z = own ? own[i * 3 + 2] : from.getZ(i)
            let p = e[0] * x + e[4] * y + e[8] * z, q = e[1] * x + e[5] * y + e[9] * z, w = e[2] * x + e[6] * y + e[10] * z
            if (place) { p += e[12]; q += e[13]; w += e[14] } else { const long = Math.sqrt(p * p + q * q + w * w) || 1; p /= long; q /= long; w /= long }
            to[k] = p
            to[k + 1] = q
            to[k + 2] = w
        }
    } else if (own) to.set(own.length === many * size ? own : own.subarray(0, many * size), k); else for (let i = 0; i < many; i++) for (let d = 0; d < size; d++) to[k++] = from.getComponent(i, d)
}
/** the same at once */
export function gathered(all: Laid[]): Part[] { const g = gathering(all); for (;;) { const r = g.next(); if (r.done) return r.value } }

/** one that can be drawn with its neighbours */
export interface Home {id: number, x: number, z: number, /** what it looks like: another one is another key */ key: string, place: Matrix4, /** what it is made of, each piece as it was made (its geometry from there: `simpler`) */ pieces(how: 'far' | 'off'): Laid[], /** it can be drawn by itself at once, as it should be from here */ ready: boolean}
interface Square {of: string, meshes: Mesh[], used: number}
/** a square of the land, so many metres a side: what stands in it is drawn at once; farther off the larger one */
const SIDE = {far: 80, off: 160}

/** All homes that are far off, by squares of the land */
export class Afar {
    readonly root = new Object3D()
    private _squares = new Map<string, Square>()
    /** those still to be made, the nearest first; the first of them is being made */
    private _due: {k: string, of: string, homes: Home[], how: 'far' | 'off', far: number}[] = []
    private _now: {of: string, k: string, go: Generator<void, Part[]>} | null = null
    constructor() { this.root.name = 'Homes afar' }

    /** Draws those it can and says which (`drawn`); and those that need a version of their own from here (`own`): somebody of their square
     * is near. What is to come next is made first (`step`): till then the square stays as it was, or each is drawn by itself */
    draw(homes: Home[], camera: Camera, now = performance.now()): {drawn: Set<number>, own: Set<number>} {
        const eye = a.setFromMatrixPosition(camera.matrixWorld).clone(), drawn = new Set<number>(), own = new Set<number>(), shown = new Set<Square>()
        this._due = []
        const groups = (l: Home[], how: 'far' | 'off') => { const by = new Map<string, Home[]>(); for (const h of l) { const k = `${how} ${Math.floor(h.x / SIDE[how])} ${Math.floor(h.z / SIDE[how])}`, o = by.get(k); if (o) o.push(h); else by.set(k, [h]) } return by }
        const near = (l: Home[]) => Math.min(...l.map(h => Math.hypot(eye.x - h.x, eye.y - h.place.elements[13], eye.z - h.z)))
        const key = (l: Home[]) => l.map(h => `${h.id} ${h.key} ${[12, 13, 14, 0, 2].map(i => h.place.elements[i].toFixed(2)).join()}`).join('|')
        /** the square, if it is made as it is now; else it is asked for */
        const square = (k: string, l: Home[], how: 'far' | 'off', far: number, wanted: boolean) => { const of = key(l), s = this._squares.get(k); if (s?.of === of) return s; if (wanted) this._due.push({k, of, homes: l, how, far}); return null }
        const show = (s: Square, l: Home[]) => { s.used = now; shown.add(s); for (const h of l) drawn.add(h.id) }
        for (const [k, all] of groups(homes, 'off')) {
            const far = near(all), off = far > FROM.off, whole = square(k, all, 'off', far, off)
            if (off && whole) { show(whole, all); continue }
            let ok = true
            const then: (() => void)[] = []
            for (const [q, l] of groups(all, 'far')) {
                const d = near(l), away = d > FROM.far, s = square(q, l, 'far', d, away && !off)
                if (away) { if (s) then.push(() => show(s, l)); else ok = false; continue }
                for (const h of l) own.add(h.id)
                if (l.some(h => !h.ready)) { ok = false; if (s) then.push(() => show(s, l)) }
            }
            if (whole && !ok) show(whole, all); else for (const f of then) f()
        }
        this._due.sort((p, q) => p.far - q.far)
        for (const [k, s] of this._squares) {
            const on = shown.has(s)
            for (const m of s.meshes) m.visible = on
            // (one that was not looked at for a while is made again when it is)
            if (!on && now - s.used > 20000) this._away(k, s)
        }
        return {drawn, own}
    }
    /** some squares are still to be made */
    get waits() { return this._due.length > 0 }
    /** Goes on with the squares that are still to be made, for so many milliseconds; whether one of them is ready to be drawn */
    step(ms: number): boolean {
        const until = performance.now() + ms
        if (this._now && !this._due.some(d => d.k === this._now!.k && d.of === this._now!.of)) this._now = null
        while (this._due.length) {
            const d = this._now ? this._due.find(q => q.k === this._now!.k)! : this._due[0]
            this._now ??= {k: d.k, of: d.of, go: this._make(d.homes, d.how)}
            let r = this._now.go.next()
            while (!r.done && performance.now() < until) r = this._now.go.next()
            if (!r.done) return false
            const was = this._squares.get(d.k)
            if (was) this._away(d.k, was)
            this._squares.set(d.k, {of: d.of, used: performance.now(), meshes: r.value.map(p => this._mesh(p, d.k))})
            this._now = null
            this._due.splice(this._due.indexOf(d), 1)
            return true
        }
        return false
    }
    private* _make(homes: Home[], how: 'far' | 'off'): Generator<void, Part[]> {
        const all: Laid[] = []
        for (const h of homes) for (const p of h.pieces(how)) { all.push({geometry: simpler(p.geometry, how), material: p.material, matrix: p.matrix.clone().premultiply(h.place)}); yield }
        return yield* gathering(all)
    }
    private _mesh(p: Part, k: string) {
        const m = new Mesh(p.geometry, p.material as PhysicalMaterial)
        m.name = 'Homes ' + k
        m.visible = false
        m.castShadow = m.receiveShadow = true
        const shadow = shadowOf(p.material)
        if (shadow) m.customDepthMaterial = shadow
        m.matrixAutoUpdate = false
        m.userData.__keepShadowDef = true
        m.userData.userSelectable = false
        // (what a ray meets here is asked of each home: buildings.ts)
        m.raycast = () => { /* nothing */ }
        this.root.add(m)
        return m
    }
    private _away(k: string, s: Square) { for (const m of s.meshes) { m.removeFromParent(); m.geometry.dispose() } this._squares.delete(k) }
    clear() { for (const [k, s] of [...this._squares]) this._away(k, s); this._due = []; this._now = null }
}
