import {BufferAttribute, BufferGeometry2, MathUtils, type Ray, Vector3} from 'threepipe'
import {seededRandom, gaussian} from '@threepipe/plugin-human'
import {HeadCage} from './HeadCage'
import type {Pull} from '../pull'
import {applyStencils, type QuadMesh, type Stencils, subdivide} from './subdivide'
import {FACE_LINES, type FaceLines, lineHeights} from './wrinkles'

/** What a brush does. `grab` moves clay with the hand, `smart` changes the person ({@link HeadCage.pull}), `lines` paints the lines of age, `erase` takes sculpting and painted lines away */
export type SculptBrush = 'smart' | 'grab' | 'build' | 'smooth' | 'crease' | 'lines' | 'erase'

export interface SculptHit {
    point: Vector3
    normal: Vector3
    /** The nearest point of the fine mesh */
    vertex: number
}
export interface SculptBrushSettings {
    /** In metres */
    radius: number
    /** 0 to 1 */
    strength: number
    /** Digs in place of building, and paints lines away */
    invert?: boolean
    /** The other side of the face goes along */
    symmetric?: boolean
}
/** Everything that makes this head, to save it or go back to it */
export interface SculptState {
    modes: Float32Array
    lines: FaceLines
    expressions: Record<string, number>
    clay: Float32Array
    painted: Float32Array
}

/**
 * A head to sculpt. It has three layers, that stay apart: the person (numbers of {@link HeadCage}), lines of age from rules, and
 * clay that is moved by hand. The clay is kept in the axes of the skin under it, so it goes along when the person changes.
 */
export class SculptHead {
    readonly geometry = new BufferGeometry2()
    modes: Float32Array
    /** Strength of the lines of age */
    lines: FaceLines = {}
    /** Strength of expressions, by the names in {@link HeadCageInfo.expressions} */
    expressions: Record<string, number> = {}
    /** Points of the fine mesh */
    readonly count: number

    private _steps: Stencils[] = []
    private _quads: Uint32Array
    private _mirror: Uint32Array
    /** The quads at each point: from `start[i]` to `start[i + 1]` */
    private _around: {start: Uint32Array, quad: Uint32Array}
    /** A neighbour of each point, for the axes of the skin */
    private _beside: Uint32Array
    /** For each vertex that is drawn, its point. A point at a seam of the UVs is drawn more than once */
    private _drawn: Uint32Array
    private _heights: Record<string, Float32Array>
    private _height: Float32Array
    private _cage: Float32Array
    private _levels: Float32Array[]
    private _smoothNormal: Float32Array
    private _position: Float32Array
    private _normal: Float32Array
    private _clay: Float32Array
    private _painted: Float32Array
    private _stamp: Uint32Array
    private _stampNow = 0

    constructor(readonly model: HeadCage, levels = 2) {
        let mesh: QuadMesh = {points: model.info.points, quads: model.quads, uvs: model.uvs, mirror: model.mirror}
        for (let i = 0; i < levels; i++) {
            const next = subdivide(mesh)
            this._steps.push(next.stencils)
            mesh = next
        }
        const n = this.count = mesh.points, q = this._quads = mesh.quads
        this._mirror = mesh.mirror!
        this.modes = new Float32Array(model.modes)
        this._cage = new Float32Array(3 * model.info.points)
        this._levels = this._steps.map(s => new Float32Array(3 * (s.start.length - 1)))
        ;[this._smoothNormal, this._position, this._normal, this._clay] = [0, 1, 2, 3].map(() => new Float32Array(3 * n))
        this._height = new Float32Array(n)
        this._painted = new Float32Array(n)
        this._stamp = new Uint32Array(n)
        const start = new Uint32Array(n + 1)
        for (const v of q) start[v + 1]++
        for (let i = 0; i < n; i++) start[i + 1] += start[i]
        const put = start.slice(), quad = new Uint32Array(q.length)
        this._beside = new Uint32Array(n)
        for (let f = 0; f < q.length; f += 4) {
            for (let i = 0; i < 4; i++) {
                quad[put[q[f + i]]++] = f / 4
                this._beside[q[f + i]] = q[f + (i + 1) % 4]
            }
        }
        this._around = {start, quad}
        this._drawn = this._makeGeometry(mesh)
        this._shape()
        const rest = this._levels[levels - 1].slice()
        this._heights = lineHeights(model, rest, (values, soft) => this._spread(values, soft))
        this.update()
    }

    private _makeGeometry({quads: q, uvs}: QuadMesh) {
        const drawn: number[] = [], uv: number[] = [], index = new Uint32Array(q.length * 1.5), known: number[][] = [], corner = new Uint32Array(q.length)
        for (let c = 0; c < q.length; c++) {
            const p = q[c], u = uvs![2 * c], v = uvs![2 * c + 1]
            let at = known[p]?.find(d => Math.abs(uv[2 * d] - u) < 1e-4 && Math.abs(uv[2 * d + 1] - v) < 1e-4)
            if (at === undefined) {
                ;(known[p] ??= []).push(at = drawn.length)
                drawn.push(p)
                uv.push(u, v)
            }
            corner[c] = at
        }
        for (let f = 0, o = 0; f < q.length; f += 4) for (const i of [0, 1, 2, 0, 2, 3]) index[o++] = corner[f + i]
        this.geometry.setAttribute('position', new BufferAttribute(new Float32Array(3 * drawn.length), 3))
        this.geometry.setAttribute('normal', new BufferAttribute(new Float32Array(3 * drawn.length), 3))
        this.geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
        this.geometry.setIndex(new BufferAttribute(index, 1))
        return new Uint32Array(drawn)
    }

    /** Values of the points of the cage for those of the fine mesh. `soft`: how many quads of the cage wide their edge gets */
    private _spread(values: Float32Array, soft = 2) {
        const c = this.model.quads, many = new Float32Array(values.length)
        for (const v of c) many[v] += 2
        for (let k = 0; k < soft * soft; k++) {
            const sum = new Float32Array(values.length)
            for (let f = 0; f < c.length; f += 4) for (let i = 0; i < 4; i++) sum[c[f + i]] += values[c[f + (i + 1) % 4]] + values[c[f + (i + 3) % 4]]
            values = values.map((v, i) => 0.5 * v + 0.5 * sum[i] / Math.max(1, many[i]))
        }
        let three: Float32Array = Float32Array.from({length: 3 * values.length}, (_, i) => i % 3 ? 0 : values[i / 3])
        for (const s of this._steps) three = applyStencils(s, three, new Float32Array(3 * (s.start.length - 1)))
        return Float32Array.from({length: this.count}, (_, i) => three[3 * i])
    }

    /** The smooth surface of the person, without lines and clay */
    private _shape() {
        this.model.shape(this.modes, this.expressions, this._cage)
        let from: Float32Array = this._cage
        this._steps.forEach((s, i) => from = applyStencils(s, from, this._levels[i]))
        this._normals(from, this._smoothNormal)
    }

    private _normals(p: Float32Array, out: Float32Array) {
        const q = this._quads
        out.fill(0)
        for (let f = 0; f < q.length; f += 4) {
            const a = 3 * q[f], b = 3 * q[f + 1], c = 3 * q[f + 2], d = 3 * q[f + 3]
            // the two diagonals: the normal of the quad, as long as its area
            const ux = p[c] - p[a], uy = p[c + 1] - p[a + 1], uz = p[c + 2] - p[a + 2], vx = p[d] - p[b], vy = p[d + 1] - p[b + 1], vz = p[d + 2] - p[b + 2]
            const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
            for (const o of [a, b, c, d]) {
                out[o] += x
                out[o + 1] += y
                out[o + 2] += z
            }
        }
        for (let o = 0; o < out.length; o += 3) unit(out, o)
    }

    /** Axes of the skin at a point: along it, along it, out of it. They follow from the mesh, so they turn with it */
    private _axes(i: number, a: Float64Array) {
        const n = this._smoothNormal, p = this._levels[this._levels.length - 1], o = 3 * i, b = 3 * this._beside[i]
        const nx = n[o], ny = n[o + 1], nz = n[o + 2]
        let x = p[b] - p[o], y = p[b + 1] - p[o + 1], z = p[b + 2] - p[o + 2]
        const d = x * nx + y * ny + z * nz
        x -= d * nx
        y -= d * ny
        z -= d * nz
        const l = Math.hypot(x, y, z) || 1
        a[0] = x / l
        a[1] = y / l
        a[2] = z / l
        a[3] = ny * a[2] - nz * a[1]
        a[4] = nz * a[0] - nx * a[2]
        a[5] = nx * a[1] - ny * a[0]
        a[6] = nx
        a[7] = ny
        a[8] = nz
    }

    private _place(i: number, a: Float64Array) {
        const p = this._levels[this._levels.length - 1], c = this._clay, o = 3 * i, n = this._smoothNormal
        let h = this._height[i]
        if (this._painted[i]) for (const k of FACE_LINES) if (k !== 'hollows') h += this._painted[i] * this._heights[k][i]
        let x = p[o] + h * n[o], y = p[o + 1] + h * n[o + 1], z = p[o + 2] + h * n[o + 2]
        if (c[o] || c[o + 1] || c[o + 2]) {
            this._axes(i, a)
            x += c[o] * a[0] + c[o + 1] * a[3] + c[o + 2] * a[6]
            y += c[o] * a[1] + c[o + 1] * a[4] + c[o + 2] * a[7]
            z += c[o] * a[2] + c[o + 1] * a[5] + c[o + 2] * a[8]
        }
        this._position[o] = x
        this._position[o + 1] = y
        this._position[o + 2] = z
    }

    /** Works the head out again, after a change of {@link modes}, {@link lines} or {@link expressions} */
    update() {
        this._shape()
        this._height.fill(0)
        for (const k of FACE_LINES) {
            const s = this.lines[k] ?? 0, h = this._heights[k]
            if (s) for (let i = 0; i < h.length; i++) this._height[i] += s * h[i]
        }
        const a = new Float64Array(9)
        for (let i = 0; i < this.count; i++) this._place(i, a)
        this._normals(this._position, this._normal)
        this._draw()
        this.geometry.computeBoundingSphere()
        this._stale = 'all'
    }

    private _draw() {
        const {position, normal} = this.geometry.attributes, p = position.array as Float32Array, n = normal.array as Float32Array, d = this._drawn
        for (let i = 0; i < d.length; i++) {
            const o = 3 * d[i], t = 3 * i
            for (let c = 0; c < 3; c++) {
                p[t + c] = this._position[o + c]
                n[t + c] = this._normal[o + c]
            }
        }
        position.needsUpdate = normal.needsUpdate = true
    }

    /** Only what changed: some points, and the normals of those around them */
    private _touch(points: number[]) {
        const a = new Float64Array(9), {start, quad} = this._around, q = this._quads, p = this._position, n = this._normal
        const now = ++this._stampNow, near: number[] = []
        for (const i of points) this._place(i, a)
        for (const i of points) {
            for (let k = start[i]; k < start[i + 1]; k++) {
                for (let j = 0; j < 4; j++) {
                    const v = q[4 * quad[k] + j]
                    if (this._stamp[v] === now) continue
                    this._stamp[v] = now
                    near.push(v)
                }
            }
        }
        for (const i of near) {
            let x = 0, y = 0, z = 0
            for (let k = start[i]; k < start[i + 1]; k++) {
                const f = 4 * quad[k], e = 3 * q[f], b = 3 * q[f + 1], c = 3 * q[f + 2], d = 3 * q[f + 3]
                const ux = p[c] - p[e], uy = p[c + 1] - p[e + 1], uz = p[c + 2] - p[e + 2], vx = p[d] - p[b], vy = p[d + 1] - p[b + 1], vz = p[d + 2] - p[b + 2]
                x += uy * vz - uz * vy
                y += uz * vx - ux * vz
                z += ux * vy - uy * vx
            }
            n[3 * i] = x
            n[3 * i + 1] = y
            n[3 * i + 2] = z
            unit(n, 3 * i)
        }
        this._draw()
        for (const i of points) {
            this.geometry.boundingSphere?.expandByPoint(P.fromArray(p, 3 * i))
            if (this._stale !== 'all') for (let k = start[i]; k < start[i + 1]; k++) this._stale.add(Math.floor(quad[k] / 4 ** this._steps.length))
        }
    }

    /** Spheres around the quads that come from one of the cage: x, y, z and the square of the radius */
    private _patches = new Float32Array(0)
    /** The ones that are not up to date */
    private _stale: 'all' | Set<number> = 'all'
    private _patchSpheres() {
        const q = this._quads, p = this._position, all = 4 ** this._steps.length, count = q.length / 4 / all
        if (this._patches.length !== 4 * count) this._patches = new Float32Array(4 * count)
        for (const g of this._stale === 'all' ? Array.from({length: count}, (_, i) => i) : this._stale) {
            const from = 4 * all * g, to = from + 4 * all
            let x = 0, y = 0, z = 0, r = 0
            for (let i = from; i < to; i++) {
                x += p[3 * q[i]]
                y += p[3 * q[i] + 1]
                z += p[3 * q[i] + 2]
            }
            x /= 4 * all
            y /= 4 * all
            z /= 4 * all
            for (let i = from; i < to; i++) r = Math.max(r, (p[3 * q[i]] - x) ** 2 + (p[3 * q[i] + 1] - y) ** 2 + (p[3 * q[i] + 2] - z) ** 2)
            this._patches.set([x, y, z, r * 1.0001], 4 * g)
        }
        this._stale = new Set()
        return this._patches
    }

    /** Where a ray meets the head, in its own space */
    hit(ray: Ray): SculptHit | undefined {
        const q = this._quads, p = this._position, {origin: o, direction: d} = ray, all = 4 ** this._steps.length, spheres = this._patchSpheres()
        let best = Infinity, found = -1
        // the quads that come from one of the cage lie together: most are left out by a sphere around them
        for (let g = 0; g < q.length; g += 4 * all) {
            const s4 = g / all, mx = spheres[s4] - o.x, my = spheres[s4 + 1] - o.y, mz = spheres[s4 + 2] - o.z, r2 = spheres[s4 + 3]
            const t = mx * d.x + my * d.y + mz * d.z, away = mx * mx + my * my + mz * mz - t * t
            if (away > r2 || t - Math.sqrt(r2) > best) continue
            for (let f = g; f < g + 4 * all; f += 4) {
                for (const [i, j, k] of TRIANGLES) {
                    const s = meet(p, 3 * q[f + i], 3 * q[f + j], 3 * q[f + k], o, d)
                    if (s > 0 && s < best) {
                        best = s
                        found = f
                    }
                }
            }
        }
        if (found < 0) return undefined
        const point = d.clone().multiplyScalar(best).add(o), at = (v: number) => point.distanceToSquared(P.fromArray(p, 3 * v))
        const vertex = [0, 1, 2, 3].map(i => q[found + i]).reduce((a, b) => at(b) < at(a) ? b : a)
        return {point, normal: new Vector3().fromArray(this._normal, 3 * vertex), vertex}
    }

    /** The same place on the other side of the face */
    mirrored(hit: SculptHit): SculptHit {
        const vertex = this._mirror[hit.vertex]
        return {vertex, point: new Vector3().fromArray(this._position, 3 * vertex), normal: new Vector3().fromArray(this._normal, 3 * vertex)}
    }

    /** Takes hold of the face at a hit, for {@link SculptBrush} `smart`: call the result with how far the hand moved, then {@link update} */
    pull(hit: SculptHit, symmetric = true): Pull {
        let mix = new Map([[hit.vertex, 1]])
        for (let s = this._steps.length - 1; s >= 0; s--) {
            const {start, index, weight} = this._steps[s], next = new Map<number, number>()
            for (const [v, w] of mix) for (let k = start[v]; k < start[v + 1]; k++) next.set(index[k], (next.get(index[k]) ?? 0) + w * weight[k])
            mix = next
        }
        return this.model.pull(this.modes, [...mix], symmetric)
    }

    /** Points under a brush and how much of it they get. Not those that look the other way, like the back of an ear */
    private _under({point, normal}: SculptHit, radius: number): [number[], number[]] {
        const p = this._position, n = this._normal, points: number[] = [], weights: number[] = [], r2 = radius * radius
        for (let i = 0, o = 0; i < this.count; i++, o += 3) {
            const x = p[o] - point.x, y = p[o + 1] - point.y, z = p[o + 2] - point.z, d = x * x + y * y + z * z
            if (d >= r2) continue
            const facing = MathUtils.smoothstep(n[o] * normal.x + n[o + 1] * normal.y + n[o + 2] * normal.z, -0.15, 0.3)
            if (facing <= 0) continue
            const t = 1 - d / r2
            points.push(i)
            weights.push(t * t * facing)
        }
        return [points, weights]
    }

    private _addClay(i: number, x: number, y: number, z: number, a: Float64Array, from = this._clay) {
        this._axes(i, a)
        const c = this._clay, o = 3 * i, x0 = from[o], y0 = from[o + 1], z0 = from[o + 2]
        c[o] = x0 + x * a[0] + y * a[1] + z * a[2]
        c[o + 1] = y0 + x * a[3] + y * a[4] + z * a[5]
        c[o + 2] = z0 + x * a[6] + y * a[7] + z * a[8]
    }

    /** Takes hold of the clay at a hit. Call the result with how far the hand moved since then */
    grab(hit: SculptHit, {radius, symmetric = true}: SculptBrushSettings) {
        const before = this.state.clay, other = symmetric ? this.mirrored(hit) : undefined
        const parts = [this._under(hit, radius)]
        // near the middle both sides are under one hand
        if (other && other.vertex !== hit.vertex) parts.push(this._under(other, radius))
        const w = new Map<number, [number, number]>(), all: number[] = []
        parts.forEach(([points, weights], side) => points.forEach((i, k) => {
            const both = w.get(i) ?? [0, 0]
            both[side] = weights[k]
            if (!w.has(i)) all.push(i)
            w.set(i, both)
        }))
        const middle = other?.vertex === hit.vertex
        return (move: Vector3) => {
            this._kept = undefined
            const a = new Float64Array(9)
            for (const i of all) {
                const [mine, its] = w.get(i)!, most = Math.max(1, mine + its)
                this._addClay(i, (middle ? 0 : mine - its) * move.x / most, (mine + its) * move.y / most, (mine + its) * move.z / most, a, before)
            }
            this._touch(all)
        }
    }

    /** One dab of a brush. Dabs a third of the radius apart make a stroke */
    dab(brush: Exclude<SculptBrush, 'smart' | 'grab'>, hit: SculptHit, settings: SculptBrushSettings) {
        const hits = [hit], other = settings.symmetric === false ? hit : this.mirrored(hit)
        if (other.vertex !== hit.vertex) hits.push(other)
        const touched = new Set<number>()
        for (const h of hits) {
            for (const i of this._dab(brush, h, settings)) touched.add(i)
            // the second one works on what the first one made, where they meet
            this._touch([...touched])
        }
    }

    private _dab(brush: SculptBrush, hit: SculptHit, {radius, strength, invert}: SculptBrushSettings): number[] {
        const [points, weights] = this._under(hit, radius), a = new Float64Array(9), p = this._position, sign = invert ? -1 : 1, {start, quad} = this._around, q = this._quads
        const moves: number[] = []
        this._kept = undefined
        points.forEach((i, k) => {
            const w = weights[k], o = 3 * i
            if (brush === 'build') {
                const h = sign * strength * w * radius * 0.05
                moves.push(h * hit.normal.x, h * hit.normal.y, h * hit.normal.z)
            } else if (brush === 'crease') {
                // narrow and deep, and the skin beside it comes closer
                const h = -sign * strength * w ** 5 * radius * 0.07, near = -0.05 * strength * w * w
                const x = p[o] - hit.point.x, y = p[o + 1] - hit.point.y, z = p[o + 2] - hit.point.z, out = x * hit.normal.x + y * hit.normal.y + z * hit.normal.z
                moves.push(h * hit.normal.x + near * (x - out * hit.normal.x), h * hit.normal.y + near * (y - out * hit.normal.y), h * hit.normal.z + near * (z - out * hit.normal.z))
            } else if (brush === 'smooth') {
                let x = 0, y = 0, z = 0, many = 0
                for (let j = start[i]; j < start[i + 1]; j++) {
                    for (let c = 0; c < 4; c++) {
                        const v = 3 * q[4 * quad[j] + c]
                        if (v === o) continue
                        x += p[v]
                        y += p[v + 1]
                        z += p[v + 2]
                        many++
                    }
                }
                const s = strength * w
                moves.push(s * (x / many - p[o]), s * (y / many - p[o + 1]), s * (z / many - p[o + 2]))
            } else moves.push(0, 0, 0)
        })
        points.forEach((i, k) => {
            const w = strength * weights[k]
            if (brush === 'lines') this._painted[i] = MathUtils.clamp(this._painted[i] + sign * 0.25 * w, -1, 1.5)
            else if (brush === 'erase') {
                for (let c = 0; c < 3; c++) this._clay[3 * i + c] *= 1 - 0.5 * w
                this._painted[i] *= 1 - 0.5 * w
            } else this._addClay(i, moves[3 * k], moves[3 * k + 1], moves[3 * k + 2], a)
        })
        return points
    }

    /** Another person, who does not exist. The clay and the lines stay */
    static RandomModes(model: HeadCage, seed: number, variety = 1) {
        const random = seededRandom(seed * 7919 + 17)
        return Float32Array.from({length: model.modes}, () => variety * MathUtils.clamp(gaussian(random), -2.5, 2.5))
    }

    /** The clay as it was when the last state was taken, until it changes: a history of states has each only once */
    private _kept?: Pick<SculptState, 'clay' | 'painted'>

    /** All that makes this head. It does not change with the head. Do not write into it */
    get state(): SculptState {
        this._kept ??= {clay: this._clay.slice(), painted: this._painted.slice()}
        return {modes: this.modes.slice(), lines: {...this.lines}, expressions: {...this.expressions}, ...this._kept}
    }
    set state(s: SculptState) {
        this.modes = s.modes.slice()
        this.lines = {...s.lines}
        this.expressions = {...s.expressions}
        this._clay.set(s.clay)
        this._painted.set(s.painted)
        this._kept = {clay: s.clay, painted: s.painted}
        this.update()
    }

    /** Takes all clay and painted lines away */
    clear() {
        this._clay.fill(0)
        this._painted.fill(0)
        this._kept = undefined
        this.update()
    }
}

const TRIANGLES = [[0, 1, 2], [0, 2, 3]] as const
const P = new Vector3()

function unit(a: Float32Array, o: number) {
    const l = Math.sqrt(a[o] * a[o] + a[o + 1] * a[o + 1] + a[o + 2] * a[o + 2]) || 1
    a[o] /= l
    a[o + 1] /= l
    a[o + 2] /= l
}

/** How far along a ray a triangle is, from its front, or -1 (Möller and Trumbore 1997) */
function meet(p: Float32Array, a: number, b: number, c: number, o: Vector3, d: Vector3) {
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    const hx = d.y * vz - d.z * vy, hy = d.z * vx - d.x * vz, hz = d.x * vy - d.y * vx, det = ux * hx + uy * hy + uz * hz
    if (det < 1e-14) return -1
    const sx = o.x - p[a], sy = o.y - p[a + 1], sz = o.z - p[a + 2], u = (sx * hx + sy * hy + sz * hz) / det
    if (u < 0 || u > 1) return -1
    const kx = sy * uz - sz * uy, ky = sz * ux - sx * uz, kz = sx * uy - sy * ux, v = (d.x * kx + d.y * ky + d.z * kz) / det
    return v < 0 || u + v > 1 ? -1 : (vx * kx + vy * ky + vz * kz) / det
}
