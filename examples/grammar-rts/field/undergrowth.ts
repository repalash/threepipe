import {BufferGeometry, type Camera, Color, DoubleSide, Float32BufferAttribute, type IMaterial, InstancedMesh, type Material, Matrix4, Object3D, PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {block} from './block.js'
import type {Outline} from './border.js'
import type {Meadow} from './meadow.js'
import {shownIn, sight} from './squares.js'

// What grows between grass and trees, each where it would: ferns in a wood's shade, tall flower spikes and leafy weeds at its edge
// and against walls, tufts gone to seed where nobody mows, a few stones on the dry places. The meadow's own picture says where
// (meadow.ts). Small things, many of them: all alike in a square of the land are drawn at once, and only as far as they are seen.

type V = [number, number, number]
/** triangles with a colour each */
class Leaves {
    p: number[] = []
    c: number[] = []
    n: number[] = []
    tri(a: V, b: V, d: V, colour: Color, bright: number, up = 0.75) {
        const e = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), f = new Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]), n = e.cross(f).normalize()
        if (n.y < 0) n.negate()
        // (lit by the mass it belongs to more than by its own turn)
        n.lerp(new Vector3(0, 1, 0), up).normalize()
        for (const v of [a, b, d]) { this.p.push(...v); this.n.push(n.x, n.y, n.z); this.c.push(colour.r * bright, colour.g * bright, colour.b * bright) }
    }
    /** a leaf from its foot out: folded along its middle, its tip hanging a little */
    leaf(x: number, y: number, z: number, turn: number, long: number, wide: number, rise: number, colour: Color, bright: number) {
        const dx = Math.cos(turn), dz = Math.sin(turn), mid: V = [x + dx * long * 0.5, y + rise * 0.62, z + dz * long * 0.5], tip: V = [x + dx * long, y + rise * 0.55, z + dz * long], foot: V = [x, y, z]
        this.tri(foot, [mid[0] - dz * wide / 2, mid[1] + wide * 0.16, mid[2] + dx * wide / 2], tip, colour, bright)
        this.tri(foot, tip, [mid[0] + dz * wide / 2, mid[1] + wide * 0.16, mid[2] - dx * wide / 2], colour, bright * 0.86)
    }
    geometry() {
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(this.p, 3))
        g.setAttribute('normal', new Float32BufferAttribute(this.n, 3))
        g.setAttribute('color', new Float32BufferAttribute(this.c, 3))
        g.userData.disposeOnIdle = false
        return g
    }
}
const GREEN = new Color('#3f8a3c'), PALE = new Color('#7fae45'), FERN = new Color('#4c9a3a'), STRAW = new Color('#cdbb6a')

/** a leafy weed: a few stalks, leaves all the way up them, smaller towards the top */
function weed(seed: number) {
    const r = random(seed), out = new Leaves()
    for (let s = 0, n = 4 + Math.floor(r() * 3); s < n; s++) {
        const a = r() * 6.28, lean = 0.05 + r() * 0.16, high = 0.34 + r() * 0.42, x0 = Math.cos(a) * 0.06, z0 = Math.sin(a) * 0.06
        for (let k = 0, m = 7; k < m; k++) { const t = 0.12 + 0.88 * k / (m - 1), big = 0.26 * (1 - 0.55 * t) * (0.8 + r() * 0.4); out.leaf(x0 + Math.cos(a) * lean * t, high * t, z0 + Math.sin(a) * lean * t, k * 2.4 + r(), big, big * 0.52, 0.09, k > 4 ? PALE : GREEN, 0.7 + 0.5 * t) }
    }
    return out.geometry()
}
/** a fern: fronds that arch out of one place, leaflets on both sides of each */
function fern(seed: number) {
    const r = random(seed), out = new Leaves(), n = 9
    for (let f = 0; f < n; f++) {
        const a = f / n * 6.28 + r() * 0.4, long = 0.55 + r() * 0.3, high = 0.30 + r() * 0.16, dx = Math.cos(a), dz = Math.sin(a), at = (t: number): V => [dx * long * t, high * Math.sin(Math.min(1, t * 1.15) * 2.3), dz * long * t]
        for (let k = 1; k < 9; k++) {
            const t = k / 9, [x, y, z] = at(t), next = at(t + 0.09), w = 0.17 * Math.sin(Math.min(1, t * 1.5) * 1.9) * (1.05 - t) + 0.015
            for (const s of [-1, 1]) out.tri([x, y, z], next, [x + dx * w * 0.45 - dz * w * s, y - w * 0.28, z + dz * w * 0.45 + dx * w * s], FERN, 0.72 + 0.45 * t)
        }
    }
    return out.geometry()
}
/** a tuft gone to seed: long blades, some of them stalks with a pale ear */
function tuft(seed: number) {
    const r = random(seed), out = new Leaves()
    for (let k = 0; k < 26; k++) {
        const a = r() * 6.28, lean = 0.08 + r() * 0.30, high = 0.45 + r() * 0.42, w = 0.012 + r() * 0.010, x = (r() - 0.5) * 0.16, z = (r() - 0.5) * 0.16, dx = Math.cos(a), dz = Math.sin(a), mid: V = [x + dx * lean * 0.35, high * 0.6, z + dz * lean * 0.35], tip: V = [x + dx * lean, high, z + dz * lean]
        out.tri([x - dz * w, 0, z + dx * w], [x + dz * w, 0, z - dx * w], mid, GREEN, 0.75, 0.9)
        out.tri([mid[0] - dz * w, mid[1], mid[2] + dx * w], [mid[0] + dz * w, mid[1], mid[2] - dx * w], tip, PALE, 0.95, 0.9)
        if (k % 3 === 0) for (const s of [0, 1.57]) { const e = 0.022, px = Math.cos(a + s) * e, pz = Math.sin(a + s) * e; out.tri([tip[0] - px, tip[1] - 0.02, tip[2] - pz], [tip[0] + px, tip[1] - 0.02, tip[2] + pz], [tip[0] + dx * 0.05, tip[1] + 0.13, tip[2] + dz * 0.05], STRAW, 1, 0.9) }
    }
    return out.geometry()
}
/** a tall flower spike or three out of a rosette of leaves */
function spike(seed: number, colour: string) {
    const r = random(seed), out = new Leaves(), c = new Color(colour)
    for (let k = 0; k < 9; k++) { const long = 0.24 + r() * 0.12; out.leaf(0, 0.03, 0, k * 0.7 + r() * 0.3, long, long * 0.4, 0.1, GREEN, 0.75 + r() * 0.3) }
    for (let s = 0, n = 2 + Math.floor(r() * 2); s < n; s++) {
        const a = r() * 6.28, x = Math.cos(a) * 0.09, z = Math.sin(a) * 0.09, high = 0.75 + r() * 0.45, w = 0.011
        out.tri([x - w, 0, z], [x + w, 0, z], [x, high, z], GREEN, 0.8)
        for (let k = 0; k < 17; k++) { const t = k / 17, y = high * (0.42 + 0.58 * t), e = 0.075 * (1.08 - t), b = k * 2.4, bx = x + Math.cos(b) * e, bz = z + Math.sin(b) * e; out.tri([x, y + 0.02, z], [bx - Math.sin(b) * e * 0.5, y - 0.012, bz + Math.cos(b) * e * 0.5], [bx + Math.sin(b) * e * 0.5, y - 0.012, bz - Math.cos(b) * e * 0.5], c, 0.85 + 0.3 * r()) }
    }
    return out.geometry()
}

const SQUARE = 36
/** how far off one is still seen (metres) */
const SEEN = {weed: 120, fern: 110, tuft: 120, spike: 150, stone: 170} as const
export type Sort = keyof typeof SEEN
export interface Grows {sort: Sort, shape: number, x: number, z: number, size: number, turn: number}
const hash = (x: number, z: number, k: number) => { const v = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v) }

/** what grows at a place (null: only grass): `patch` is the same for some metres, `roll`, `one` and `two` are its own chances */
function sortAt({lush, shade, long, bare, edge, patch, roll, one, two}: {lush: number, shade: number, long: number, bare: boolean, edge: boolean, patch: number, roll: number, one: number, two: number}): Sort | null {
    if (shade > 0.5) return roll < 0.16 + 0.42 * lush * patch ? 'fern' : roll > 0.975 ? 'stone' : null
    if (bare) return roll < 0.30 ? 'stone' : null
    if (edge && patch > 0.45 && roll < 0.13) return 'spike'
    if (edge && roll < 0.38) return two < 0.7 ? 'weed' : 'fern'
    if (long > 0.12 && roll < 0.75 * long) return one < 0.62 ? 'tuft' : 'weed'
    if (lush > 0.55 && patch > 0.62 && roll < 0.26) return 'weed'
    return patch > 0.5 && roll < 0.035 ? 'tuft' : roll > 0.9965 ? 'stone' : null
}
/** a part of the land, metres */
export type Box = [x0: number, z0: number, x1: number, z1: number]
const ALL: Box = [-Infinity, -Infinity, Infinity, Infinity]
/** What grows where: a place in each cell of a metre and a half, and what the meadow is there. `free`: grass grows at it (nothing stands, no sand, no way) */
export function growing(m: Meadow, wood: (x: number, z: number) => number, free: (x: number, z: number) => boolean, /** only in the cells whose place may lie there (metres) */ [x0, z0, x1, z1]: Box = ALL): Grows[] {
    const out: Grows[] = [], half = m.size / 2, C = 1.55, n = Math.floor(m.size / C), c = (v: number) => Math.min(n - 2, Math.max(1, v))
    for (let j = c(Math.floor((z0 + half) / C) - 1); j <= c(Math.ceil((z1 + half) / C)); j++) for (let i = c(Math.floor((x0 + half) / C) - 1); i <= c(Math.ceil((x1 + half) / C)); i++) {
        const x = (i + 0.15 + 0.7 * hash(i, j, 1)) * C - half, z = (j + 0.15 + 0.7 * hash(i, j, 2)) * C - half
        if (x < x0 || x > x1 || z < z0 || z > z1) continue
        const k = (Math.round(z + half) * m.n + Math.round(x + half)) * 4, [lush, , , grass] = [m.data[k] / 255, 0, 0, m.data[k + 3] / 255], shade = wood(x, z), roll = hash(i, j, 3), patch = hash(Math.floor(x / 7), Math.floor(z / 7), 9)
        const long = Math.max(0, (grass - 0.4) / 0.6), bare = grass < 0.2, edge = shade > 0.05 && shade < 0.75 ? 1 : 0
        const sort = sortAt({lush, shade, long, bare, edge: edge > 0, patch, roll, one: hash(i, j, 4), two: hash(i, j, 8)})
        if (!sort || !free(x, z)) continue
        out.push({sort, shape: Math.floor(hash(i, j, 5) * 4), x, z, size: (sort === 'stone' ? 0.16 + 0.42 * hash(i, j, 6) ** 2 : 0.8 + 0.55 * hash(i, j, 6)) * (sort === 'fern' ? 1.15 : 1), turn: hash(i, j, 7) * 6.28})
    }
    return out
}

interface Square {x: number, z: number, y: number, meshes: {mesh: InstancedMesh, far: number, /** what it was made of */ by: string}[]}
export class Undergrowth {
    readonly root = new Object3D()
    private _shapes?: Record<Sort, [BufferGeometry[], Material]>
    private _squares: Square[] = []

    constructor(private _rock: () => Material) { this.root.name = 'Undergrowth' }
    private _make() {
        const of = (name: string, kind: number) => { const o = new PhysicalMaterial({vertexColors: true, side: DoubleSide, roughness: 1}); o.name = name; o.userData.disposeOnIdle = false; o.userData.renderToGBuffer = false; dressMaterial(o as unknown as IMaterial, {kind, ref: 0.17}); return o }
        // (what flowers keeps its own colours; the rest takes the greens of leaves, their shade and their autumn)
        const m = of('Undergrowth', KIND.leaf), flowers = of('Flower spikes', KIND.figure)
        const four = (f: (seed: number) => BufferGeometry) => [11, 23, 37, 51].map(f), stone = (seed: number) => { const g = block(seed, true).clone(); g.computeBoundingBox(); const s = g.boundingBox!.getSize(new Vector3()); g.scale(1 / s.x, 0.72 / s.y, 0.9 / s.z).translate(0, 0.2, 0); g.userData.disposeOnIdle = false; return g }
        const spikes = ['#9a6fe0', '#f07fb4', '#ffffff', '#6f8cf0']
        return {weed: [four(weed), m], fern: [four(fern), m], tuft: [four(tuft), m], spike: [spikes.map((c, k) => spike(61 + k, c)), flowers], stone: [four(stone), this._rock()]} as Record<Sort, [BufferGeometry[], Material]>
    }
    private _all: Grows[] = []
    /** what grows in one part of it is other now */
    patch(part: Box, now: Grows[], height: Outline) { const [x0, z0, x1, z1] = part; this.set([...this._all.filter(g => g.x < x0 || g.x > x1 || g.z < z0 || g.z > z1), ...now], height, part) }
    /** All that grows; what is drawn already stays as it is. `part`: only there something is other (the squares it touches are gone through, not all the land) */
    set(all: Grows[], height: Outline, part?: Box) {
        this._all = all
        const shapes = this._shapes ??= this._make(), by = new Map<string, Grows[]>(), squares = new Map<string, Square>()
        const in_ = (x: number, z: number) => !part || x + SQUARE / 2 >= part[0] && x - SQUARE / 2 <= part[2] && z + SQUARE / 2 >= part[1] && z - SQUARE / 2 <= part[3], mid = (v: number) => (Math.floor(v / SQUARE) + 0.5) * SQUARE, same = this._squares.filter(s => !in_(s.x, s.z)), was = new Map(this._squares.filter(s => in_(s.x, s.z)).flatMap(s => s.meshes.map(m => [m.by, m])))
        for (const g of all) { if (!in_(mid(g.x), mid(g.z))) continue; const key = [Math.floor(g.x / SQUARE), Math.floor(g.z / SQUARE), g.sort, g.shape].join(), l = by.get(key); if (l) l.push(g); else by.set(key, [g]) }
        const at = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), one = new Vector3()
        for (const [key, l] of by) {
            const [i, j, sort, shape] = key.split(','), k = i + ',' + j, [gs, m] = shapes[sort as Sort], places = l.map(g => [g.x, height(g.x, g.z), g.z].map(v => v.toFixed(3)).join()).sort(), made = key + ' ' + places.join(' '), old = was.get(made)
            let s = squares.get(k)
            if (!s) squares.set(k, s = {x: (+i + 0.5) * SQUARE, z: (+j + 0.5) * SQUARE, y: height((+i + 0.5) * SQUARE, (+j + 0.5) * SQUARE), meshes: []})
            if (old) { s.meshes.push(old); was.delete(made); continue }
            const mesh = new InstancedMesh(gs[+shape], m as PhysicalMaterial, l.length)
            l.forEach((g, n) => mesh.setMatrixAt(n, at.compose(p.set(g.x, height(g.x, g.z) - (sort === 'stone' ? 0.06 * g.size : 0.01), g.z), q.setFromAxisAngle(up, g.turn), one.setScalar(g.size))))
            mesh.name = 'Undergrowth ' + sort
            mesh.castShadow = sort !== 'tuft'
            mesh.receiveShadow = true
            mesh.userData.__keepShadowDef = true
            mesh.userData.userSelectable = false
            mesh.computeBoundingSphere()
            s.meshes.push({mesh, far: SEEN[sort as Sort], by: made})
        }
        for (const {mesh} of was.values()) { mesh.removeFromParent(); mesh.dispose() }
        this._squares = [...same, ...squares.values()]
    }
    /** the ground moved there: what grows goes with it */
    lift([x0, z0, x1, z1]: Box, height: Outline) {
        for (const s of this._squares) {
            if (s.x + SQUARE < x0 || s.x - SQUARE > x1 || s.z + SQUARE < z0 || s.z - SQUARE > z1) continue
            for (const {mesh} of s.meshes) { const a = mesh.instanceMatrix.array; for (let k = 12; k < a.length; k += 16) if (a[k] >= x0 && a[k] <= x1 && a[k + 2] >= z0 && a[k + 2] <= z1) a[k + 1] = height(a[k], a[k + 2]) - 0.02; mesh.instanceMatrix.needsUpdate = true }
        }
    }
    /** which squares are near enough to be seen; whether that changed. `sharp`: 1 on a screen as the game is made for, less when a metre has fewer dots */
    update(camera: Camera, sharp = 1): boolean {
        const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld)
        const seen = sight(camera)
        let changed = false
        for (const s of this._squares) {
            const now = seen(s.x, s.y, s.z, SQUARE * 0.71 + 6)
            const far = Math.max(0, Math.hypot(eye.x - s.x, eye.y, eye.z - s.z) - SQUARE * 0.7)
            for (const o of s.meshes) { const on = now && far < o.far * sharp; if (on !== !!o.mesh.parent) { shownIn(this.root, o.mesh, on); changed = true } }
        }
        return changed
    }
    get triangles() { let n = 0; for (const s of this._squares) for (const {mesh} of s.meshes) if (mesh.parent) n += mesh.count * mesh.geometry.attributes.position.count / 3; return n }
}
