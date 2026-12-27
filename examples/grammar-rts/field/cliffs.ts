import {Color, type IMaterial, InstancedMesh, Matrix4, Object3D, PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {block} from './block.js'
import {erode} from './erosion.js'
import type {Table} from '../items/table.js'
import type {Outline} from './border.js'

// Rock as it stands in a cliff: not one skin but blocks, split along the same joints, large ones first, middle ones in the gaps,
// small ones and rubble on the ledges and at the foot. The land under them is a relief worn by water (erosion.ts): where it is
// steep there is rock, where the water left what it carried there is rubble, where it lies level grass.

export interface CliffLike {
    /** metres: how high the land behind stands over the sea, how far it is from the water up to there */
    high: number
    deep: number
    /** how many ledges on the way up */
    ledges: number
    /** 0..1: how much water has worn it */
    worn: number
    /** the largest blocks, metres across */
    block: number
    seed: number
    colours: [string, string]
}
export const CLIFF: CliffLike = {high: 21, deep: 25, ledges: 3, worn: 0.45, block: 5.6, seed: 4, colours: ['#cfc0ae', '#b3a8a2']}

export const cliffLike = (t: Table): CliffLike => { const n = (k: string) => t.number('rocky-coast', k); return {high: n('high'), deep: n('deep'), ledges: n('ledges'), worn: n('worn'), block: n('block'), seed: n('seed'), colours: [t.colour('rocky-coast', 'pale'), t.colour('rocky-coast', 'dark')]} }

const fract = (v: number) => v - Math.floor(v), hash = (x: number, z: number) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453)
const noise = (x: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** A relief on a grid of a metre: its height over the sea, and what water left there (over 0) or took */
export class Relief {
    readonly n: number
    readonly height: Float32Array
    readonly left: Float32Array

    /** the sea lies towards −z of about `z` */
    constructor(readonly size: number, readonly like: CliffLike, readonly z: number) {
        const n = this.n = size + 1, h = this.height = new Float32Array(n * n), {high, deep, ledges, seed: s} = like, top = high + 9, under = 11
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            const x = i - size / 2, y = j - size / 2
            // from the water's edge inland: headlands and coves
            const d = y - z + 9 * (noise(x / 34 + s, 1.5) - 0.5) + 6 * (noise(x / 13 + s, 4.5) - 0.5) + 2.5 * (noise(x / 5, y / 5 + s) - 0.5)
            const t = Math.min(1, Math.max(0, d / deep)), up = t * ledges + 0.5 * (noise(x / 15, y / 15 + s * 3) - 0.5) * smooth(0, 0.2, t) * smooth(1, 0.8, t), step = Math.floor(up)
            // each ledge: up steeply, then a way nearly level
            const wall = (step + smooth(-0.04, 0.36, up - step) * 0.80 + (up - step) * 0.20) / ledges
            const rough = 1.6 * (noise(x / 7, y / 7 + 9) - 0.5) + 0.9 * (noise(x / 3, y / 3) - 0.5)
            const inner = d > deep ? smooth(0, 70, d - deep) * 5 + 2.4 * (noise(x / 26, y / 26 + s) - 0.5) * smooth(0, 20, d - deep) : 0
            h[j * n + i] = d < 0 ? Math.max(-under, d > -9 ? d * 0.42 - 0.5 : d * 0.24 - 2.1) : high * wall + rough * smooth(0, 0.15, t) * smooth(1.25, 0.95, d / deep) + inner
        }
        const lie = Float32Array.from(h, v => (v + under) / top)
        this.left = erode(lie, n, {drops: Math.round(n * n * 1.6 * like.worn), radius: 3, capacity: 3, erode: 0.2, deposit: 0.2, life: 46}, s,
            // (rock withstands, more here than there: ribs stay between the gullies; under the sea nothing is moved)
            k => { const x = k % n, y = Math.floor(k / n); return h[k] < 0.5 ? 1 : 0.25 + 0.65 * smooth(0.35, 0.65, noise(x / 11 + s, y / 19)) })
        for (let k = 0; k < h.length; k++) { h[k] = lie[k] * top - under; this.left[k] *= top }
    }

    private _of(a: Float32Array, x: number, z: number) {
        // (a smooth curve through the metres: B-spline)
        const n = this.n, fx = x + this.size / 2, fz = z + this.size / 2, i = Math.floor(fx), j = Math.floor(fz), w = (t: number) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6], u = w(fx - i), v = w(fz - j), c = (q: number) => Math.min(n - 1, Math.max(0, q))
        let s = 0
        for (let b = 0; b < 4; b++) for (let q = 0; q < 4; q++) s += u[q] * v[b] * a[c(j + b - 1) * n + c(i + q - 1)]
        return s
    }
    readonly at: Outline = (x, z) => this._of(this.height, x, z)
    readonly rubble: Outline = (x, z) => this._of(this.left, x, z)
    /** how much grass there is (0..1): where it is level and nothing loose lies, above the sea */
    cover(x: number, z: number): number { return (1 - smooth(0.42, 0.72, this.slope(x, z, 1)[2])) * (1 - smooth(0.10, 0.32, this.rubble(x, z) + 0.25 * (noise(x / 3, z / 3) - 0.5)) * smooth(0.22, 0.45, this.slope(x, z, 5)[2])) * smooth(2.4, 4.5, this.at(x, z)) }
    slope(x: number, z: number, by = 1.5): [dx: number, dz: number, steep: number] { const dx = (this.at(x + by, z) - this.at(x - by, z)) / by / 2, dz = (this.at(x, z + by) - this.at(x, z - by)) / by / 2; return [dx, dz, Math.hypot(dx, dz)] }
}

export interface Block {x: number, y: number, z: number, wide: number, high: number, deep: number, turn: number, tip: number, tone: number, plain: boolean, /** lies there by itself: not one of the standing ones */ loose?: boolean}
/** The blocks of a relief within a box: sizes from large to small, each where there is room left for it */
export function quarry(relief: Relief, box: [x0: number, z0: number, x1: number, z1: number]): Block[] {
    const {like} = relief, r = random(like.seed * 31 + 5), out: Block[] = [], cell = like.block, grid = new Map<string, Block[]>(), [x0, z0, x1, z1] = box, area = (x1 - x0) * (z1 - z0)
    const room = (x: number, z: number, size: number, near: number) => {
        const i = Math.floor(x / cell), j = Math.floor(z / cell)
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const o of grid.get((i + a) + ',' + (j + b)) ?? []) if (Math.hypot(o.x - x, o.z - z) < (o.wide + size) / 2 * near) return false
        return true
    }
    const put = (b: Block, keep: boolean) => { out.push(b); if (keep) { const key = Math.floor(b.x / cell) + ',' + Math.floor(b.z / cell); grid.set(key, [...grid.get(key) ?? [], b]) } }
    // the joints run one way through all of it: blocks look out of the slope, but only turn so far
    const stand = (x: number, z: number, size: number, sunk: number, loose: number, plain: boolean): Block => {
        const [dx, dz] = relief.slope(x, z, Math.max(1, size * 0.5)), out_ = Math.atan2(-dx, -dz), joint = Math.round(out_ / 0.7) * 0.7
        return {x, z, y: relief.at(x, z) - size * (sunk + (plain ? 0 : (r() - 0.5) * 0.30)), wide: size * (0.92 + r() * 0.45), high: size * (0.78 + r() * 0.62), deep: size * (0.85 + r() * 0.35), turn: out_ * 0.6 + joint * 0.4 + (r() - 0.5) * loose, tip: (r() - 0.5) * loose * (plain ? 0.35 : 0.6), tone: r(), plain}
    }
    for (const [least, most, tries, near, steep, sunk] of [[0.66, 1.15, 1.6, 0.46, 0.52, 0.14], [0.34, 0.60, 5, 0.50, 0.42, 0.07], [0.15, 0.30, 14, 0.58, 0.36, 0.02]]) {
        for (let k = Math.round(area * tries / cell); k > 0; k--) {
            const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), size = like.block * (least + r() * (most - least)), s = relief.slope(x, z, 2)[2], y = relief.at(x, z)
            // (gullies stay open: what water left there is loose)
            if (s < steep * (0.85 + 0.3 * noise(x / 6, z / 6)) || y < -2.6 || relief.rubble(x, z) > 0.8 || !room(x, z, size, near)) continue
            put(stand(x, z, size, sunk, 0.35, false), true)
        }
    }
    // rubble: under steep places, in the gullies, in the water before them
    for (let k = Math.round(area * 1.5); k > 0; k--) {
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), y = relief.at(x, z), s = relief.slope(x, z, 1)[2], above = relief.slope(x, z, 4)[2], gather = noise(x / 5 + 7, z / 5)
        const likely = (relief.rubble(x, z) > 0.12 ? 0.62 : 0) + (above > 0.4 && s < 0.6 ? 0.42 : 0) + (y < 0.5 && y > -2.4 ? 0.34 : 0)
        if (y > like.high * 0.94 || r() > likely * smooth(0.35, 0.75, gather) * 1.3) continue
        const size = 0.16 + r() ** 4 * (y < 0.4 ? 2.4 : 1.0) + (y < -0.4 ? 0.5 * r() - y * 0.35 : 0)
        put({...stand(x, z, size, 0.02, size > 0.75 ? 1.2 : 3, size <= 0.75), y: y + size * 0.12, loose: true}, false)
    }
    return out
}

const SHAPES = 9
export class Cliffs {
    readonly root = new Object3D()
    readonly material: PhysicalMaterial
    private _shapes = Array.from({length: SHAPES}, (_, k) => block(17 + k * 13))
    private _plain = Array.from({length: 4}, (_, k) => block(301 + k * 11, true))
    blocks: Block[] = []

    /** `sea`: its level (what is under it, or washed by it, is dark and green) */
    constructor(sea: number) {
        this.root.name = 'Cliffs'
        const m = this.material = new PhysicalMaterial({vertexColors: true, roughness: 0.92})
        m.name = 'Cliff rock'
        m.userData.disposeOnIdle = false
        dressMaterial(m as unknown as IMaterial, {kind: KIND.rock, shore: sea})
    }

    set(relief: Relief, box: [number, number, number, number]) {
        for (const o of [...this.root.children] as InstancedMesh[]) { o.removeFromParent(); o.dispose() }
        this.blocks = quarry(relief, box)
        const m = new Matrix4(), q = new Quaternion(), tip = new Quaternion(), UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), tint = new Color(), a = new Color(relief.like.colours[0]), b = new Color(relief.like.colours[1])
        for (const plain of [false, true]) for (let k = 0; k < (plain ? 4 : SHAPES); k++) {
            const shapes = plain ? this._plain : this._shapes, mine = this.blocks.filter((o, i) => o.plain === plain && i % shapes.length === k)
            if (!mine.length) continue
            const mesh = new InstancedMesh(shapes[k], this.material, mine.length)
            mine.forEach((o, i) => {
                q.setFromAxisAngle(UP, o.turn).multiply(tip.setFromAxisAngle(X, o.tip))
                mesh.setMatrixAt(i, m.compose(new Vector3(o.x, o.y, o.z), q, new Vector3(o.wide, o.high, o.deep)))
                mesh.setColorAt(i, tint.copy(a).lerp(b, o.tone))
            })
            mesh.name = plain ? 'Rubble' : 'Blocks'
            mesh.castShadow = mesh.receiveShadow = true
            mesh.userData.userSelectable = false
            this.root.add(mesh)
        }
    }
    get triangles() { return (this.root.children as InstancedMesh[]).reduce((s, o) => s + o.count * o.geometry.attributes.position.count / 3, 0) }
}
