import type {Table} from '../items/table.js'
import {circle, type Outline, Shares} from './border.js'
import {made, type MadeLike} from '../play/made.js'
import type {Big} from '../play/big.js'
import {type Coast, dunes, inland, sea, shore} from './sands.js'
import {type CliffLike, Relief} from './cliffs.js'
import {pond, type PondLike} from './water.js'

// The land under the field, by its cells: squares two metres a side, never seen as such. Each has a height, what grows
// on it, and how it goes down to lower neighbours: smooth (a slope), a bank (round, over a metre or so) or a step
// (nearly upright, its earth bare). The surface is one smooth curve through the cells' heights (a quadratic B-spline);
// a bank or a step gathers the way down round the line halfway between two levels, which is a curve of its own and
// does not follow the squares. Nothing here draws (ground.ts does, grass.ts grows on it).

export const EDGES = ['smooth', 'bank', 'step'] as const
export type Edge = typeof EDGES[number]
export const COVERS = ['grass', 'bare', 'sand'] as const
export type Cover = typeof COVERS[number]
export interface Cell {x: number, z: number, height: number, edge: Edge, cover: Cover}
const shapeOf = (s: string): 'square' => { if (s !== 'square') throw new Error(`land: no ${s} cells yet`); return s }
const edgeOf = (s: string): Edge => { const e = EDGES.find(o => o === s); if (!e) throw new Error(`land: no edge ${s}`); return e }
/** What was changed by hand: a cell's place in the grid, its height, edge and cover */
export type Change = [x: number, z: number, height: number, edge: number, cover: number]

export interface LandLike {
    /** the cells' outline: only squares so far */
    shape: 'square'
    /** how a cell goes down to a lower one, where nothing else is said of it */
    edge: Edge
    size: number
    cell: number
    /** the height of one step or bank */
    step: number
    /** how wide a bank and a step are on the ground (metres) */
    bank: number
    upright: number
    /** the lie of this land: how high its gentle waves, its hill and its terrace are, how deep its hollow */
    rolling: number
    hill: number
    terrace: number
    hollow: number
    /** a round of sand, an exact one: its radius (0: none) */
    sand: number
    /** a pond, and its middle */
    pond?: PondLike & {at: [x: number, z: number]} | null
    /** dunes on its sand: how high, how far apart (metres) */
    dune?: [high: number, apart: number]
    /** a beach along one side, and the sea */
    coast?: Coast | null
    /** a rocky coast instead of all of it: a relief worn by water, the sea towards −z of `z`, its level 0 */
    relief?: CliffLike & {z: number} | null
    /** made from a seed instead: its hills, bare where it is steep (play/made.ts) */
    made?: MadeLike | null
}
/** the pond's middle, if it is not moved: past the cottage's lane, on nearly level ground */
export const POND_AT: [x: number, z: number] = [42, 3]
/** the middle of that round */
export const SAND_AT: [x: number, z: number] = [2, 6]
export const landLike = (t: Table): LandLike => ({
    shape: shapeOf(t.choice('ground-cell', 'shape')), edge: edgeOf(t.choice('ground-cell', 'edge')),
    size: t.number('map-shape', 'size'), cell: t.number('ground-cell', 'size'), step: t.number('ground-cell', 'step'), bank: t.number('bank-edge', 'width'), upright: t.number('step-edge', 'width'),
    rolling: t.number('map-shape', 'rolling'), hill: t.number('map-shape', 'hill'), terrace: t.number('map-shape', 'terrace'), hollow: t.number('map-shape', 'hollow'), sand: t.number('map-shape', 'sand'),
})

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

export class Land {
    /** cells a side */
    readonly n: number
    readonly level: Float32Array
    readonly edge: Uint8Array
    readonly cover: Uint8Array
    /** samples a metre, a side, and height and cover of each (what is drawn and grown on) */
    static readonly FINE = 4
    readonly side: number
    readonly samples: Float32Array
    /** its heights before anything was dug or raised (field.ts), to tell where that was */
    raw?: Float32Array
    /** how far inside sand each sample is, in metres (under 0: outside): by the cells, or by an exact shape over them */
    readonly sand: Float32Array
    /** the exact shapes: what they are, and the square each reaches */
    private _shapes: {of: Outline, about: [x: number, z: number, reach: number]}[] = []
    /** the levels evened out over the cells about each: where a bank or a step runs, without the squares' corners */
    private _even: Float32Array
    /** the edge a cell takes part in: its own, or that of one near it (the foot of a step is the step's too) */
    private _near: Uint8Array
    /** the pond in it: how much lower each place is for it, and its water, a square sheet at a level */
    private _pond: Outline | null = null
    private _dune: Outline | null = null
    private _shore: Outline | null = null
    relief: Relief | null = null
    water: {at: [x: number, z: number], side: number, level: number} | null = null
    private _hand = new Map<number, Change>()
    /** the Big land (play/big.ts): its sea at 0, its edge as high as it is */
    readonly big: Big | null
    /** a land made to be played on goes on past its edge (beyond.ts); a garden or a scene of an item does not */
    get open() { return !!this.like.made }
    /** some cells have an edge of their own: a bank, a step */
    private _edged = false

    /** `sampled` false: to ask for `surface` here and there only (a picture of a few cells), not to draw and grow on */
    constructor(readonly like: LandLike, sampled = true) {
        const n = this.n = Math.round(like.size / like.cell)
        this.big = like.made ? made(like.made).big ?? null : null
        this.level = new Float32Array(n * n)
        this.edge = new Uint8Array(n * n)
        this.cover = new Uint8Array(n * n)
        this._even = new Float32Array(n * n)
        this._near = new Uint8Array(n * n)
        this._lie()
        this._evenOut(0, 0, n - 1, n - 1)
        this.side = Math.round(like.size * Land.FINE) + 1
        this.samples = new Float32Array(sampled ? this.side * this.side * 2 : 0)
        this.sand = new Float32Array(sampled ? this.side * this.side : 0)
        if (like.sand > 0) this._shapes.push({of: circle(...SAND_AT, like.sand), about: [...SAND_AT, like.sand]})
        if (like.pond) {
            const [x, z] = like.pond.at, p = pond(like.pond), ground = this.surface(x, z)[0]
            this.water = {at: [x, z], side: like.pond.across * 1.3, level: ground + p.level}
            this._pond = (a, b) => p.bed(a - x, b - z)
            if (like.pond.sand > 0) this._shapes.push({of: (a, b) => p.sandy(a - x, b - z), about: [x, z, like.pond.across * 0.7 + like.pond.sand]})
        }
        if (this.big) this.water = {at: [0, 0], side: like.size, level: 0}
        if (like.coast) {
            const c = like.coast, far = inland(c)
            this._shore = shore(c)
            // (the sheet lies as high as a wave runs up: water.ts leaves out what is dry)
            this.water = {at: [0, c.z - like.size / 2 + 12], side: like.size, level: sea(c)}
            this._shapes.push({of: (x, z) => c.wide - far(x, z), about: [0, 0, like.size]})
        }
        if (like.relief) {
            this.relief = new Relief(like.size, like.relief, like.relief.z)
            this.water = {at: [0, like.relief.z - like.size / 2 + 40], side: like.size, level: 0}
        }
        if (like.dune && like.dune[0] > 0) {
            // (they die away towards the sand's edge, and before the water)
            const high = dunes(...like.dune), c = like.coast, far = c && inland(c)
            this._dune = (x, z) => { const s = this._shapes.reduce((a, o) => Math.max(a, o.of(x, z)), -99); return s <= 0 ? 0 : high(x, z) * smooth(0.5, 11, s) * (far ? smooth(c!.wide * 0.5, c!.wide * 0.8, far(x, z)) : 1) }
        }
        if (sampled) this._sample(0, 0, this.side - 1, this.side - 1)
    }

    /** the land as it lies: a hill to the back, a terrace beside it, a hollow in front; flat where the cottage is to stand */
    private _lie() {
        const {n, like: l} = this, q = l.step
        if (l.made) {
            const m = made(l.made)
            for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const [x, z] = this.middle(i, j), k = j * n + i; this.level[k] = m.height(x, z); this.cover[k] = m.big ? m.big.cover(x, z) : m.steep(x, z) ? 1 : 0 }
            return
        }
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            const [x, z] = this.middle(i, j), k = j * n + i
            // a slope up a round hill
            const hill = l.hill * smooth(34, 4, Math.hypot(x + 46, (z - 52) * 1.15))
            // levels with an outline of their own: whole steps
            const out = Math.hypot((x - 78) / 1.15, z - 44) + 2.5 * Math.sin(Math.atan2(z - 44, x - 78) * 3 + 1), up = Math.round(l.terrace / q)
            const terrace = up > 0 ? Math.min(up, Math.max(0, Math.ceil((24 - out) / 9))) * q : 0
            const down = Math.hypot((x + 6) / 2.2, z + 46) + 1.8 * Math.sin(x * 0.16), deep = Math.round(l.hollow / q)
            const hollow = deep > 0 && down < 13 ? -deep * q : 0
            this.level[k] = hill + terrace + hollow
            // (the rim of the hollow is a bank: its cells and those about them)
            this.edge[k] = terrace ? 2 : down < 17 ? 1 : EDGES.indexOf(l.edge)
        }
    }

    private _evenOut(i0: number, j0: number, i1: number, j1: number) {
        const {n, level, edge} = this, w = [1, 4, 6, 4, 1], c = (v: number) => Math.min(n - 1, Math.max(0, v))
        for (let j = c(j0); j <= c(j1); j++) for (let i = c(i0); i <= c(i1); i++) {
            let s = 0, e = 0
            for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const k = c(j + b) * n + c(i + a); s += w[a + 2] * w[b + 2] * level[k]; e = Math.max(e, edge[k]) }
            this._even[j * n + i] = s / 256
            this._near[j * n + i] = e
        }
    }

    /** the middle of a cell, in metres from the land's own middle */
    middle(i: number, j: number): [number, number] { const {cell, size} = this.like; return [(i + 0.5) * cell - size / 2, (j + 0.5) * cell - size / 2] }
    /** the cell at a place (null: off the land) */
    at(x: number, z: number): Cell | null {
        const {cell, size} = this.like, i = Math.floor((x + size / 2) / cell), j = Math.floor((z + size / 2) / cell)
        if (i < 0 || j < 0 || i >= this.n || j >= this.n) return null
        const k = j * this.n + i
        return {x: i, z: j, height: this.level[k], edge: EDGES[this.edge[k]], cover: COVERS[this.cover[k]]}
    }

    /** the gentle waves of all of it, nothing where the cottage is to stand nor at the edge */
    private _waves(x: number, z: number) {
        const {rolling, size} = this.like
        if (!rolling || this.like.made) return 0
        const w = Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.038 + 0.4) * 0.6 + Math.sin(x * 0.09 - z * 0.07 + 2) * 0.4
        return rolling * w * smooth(24, 50, Math.hypot(x - 26, z - 22)) * this._rim(x, z, size)
    }
    private _rim(x: number, z: number, size: number) { return this.big ? 1 : smooth(size / 2, size / 2 - 22, Math.max(Math.abs(x), Math.abs(z))) }

    /** The height and the cover (0 bare … 1 grown) at a place, from the cells about it */
    surface(x: number, z: number): [height: number, cover: number] {
        const {like: l, n} = this, fx = (x + l.size / 2) / l.cell - 0.5, fz = (z + l.size / 2) / l.cell - 0.5, i = Math.round(fx), j = Math.round(fz), u = fx - i, v = fz - j
        const wx = [0.5 * (0.5 - u) ** 2, 0.75 - u * u, 0.5 * (0.5 + u) ** 2], wz = [0.5 * (0.5 - v) ** 2, 0.75 - v * v, 0.5 * (0.5 + v) ** 2]
        const dx = [u - 0.5, -2 * u, 0.5 + u], dz = [v - 0.5, -2 * v, 0.5 + v]
        let height = 0, line = 0, gx = 0, gz = 0, bank = 0, step = 0, grown = 0
        for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
            const k = Math.min(n - 1, Math.max(0, j + b - 1)) * n + Math.min(n - 1, Math.max(0, i + a - 1)), w = wx[a] * wz[b]
            height += w * this.level[k]
            line += w * this._even[k]
            gx += dx[a] * wz[b] * this._even[k]
            gz += wx[a] * dz[b] * this._even[k]
            if (this._near[k] === 1) bank += w
            else if (this._near[k] === 2) step += w
            if (this.cover[k] !== 1) grown += w
        }
        const gathered = smooth(0.1, 0.75, bank + step)
        if (gathered > 0) {
            // between two levels: all of the way down within the edge's width, about the line halfway
            // (the line wanders a little, as ground does)
            const wander = 0.17 * Math.sin(x * 1.05 + 1.7 * Math.sin(z * 0.61)) + 0.13 * Math.sin(z * 1.27 + 1.4 * Math.sin(x * 0.83 + 2))
            const t = line / l.step + 1e-4, low = Math.floor(t), wide = (l.bank * bank + l.upright * step) / (bank + step) / 2
            // how far the line halfway is from here, in metres: by how fast the levels change
            const off = (t - low - 0.5) / Math.max(0.02, Math.hypot(gx, gz) / (l.step * l.cell)) + wander
            height += ((low + smooth(-wide, wide, off)) * l.step - height) * gathered
        }
        if (this.relief) return [this.relief.at(x, z), this.relief.cover(x, z)]
        return [height * this._rim(x, z, l.size) + this._waves(x, z) + (this._pond && Math.hypot(x - l.pond!.at[0], z - l.pond!.at[1]) < l.pond!.across ? this._pond(x, z) : 0) + (this._shore?.(x, z) ?? 0) + (this._dune?.(x, z) ?? 0), grown]
    }

    private _sample(i0: number, j0: number, i1: number, j1: number) {
        const {side, samples, like: {size}} = this
        if (this.big && !this._edged) this._curved(Math.max(0, i0), Math.max(0, j0), Math.min(side - 1, i1), Math.min(side - 1, j1))
        else for (let j = Math.max(0, j0); j <= Math.min(side - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(side - 1, i1); i++) {
            const [h, c] = this.surface(i / Land.FINE - size / 2, j / Land.FINE - size / 2), k = (j * side + i) * 2
            samples[k] = h
            samples[k + 1] = c
        }
        this._sandy(i0, j0, i1, j1)
    }

    /** the same as `surface` for a land with nothing but its curve: row by row, there are millions */
    private _curved(i0: number, j0: number, i1: number, j1: number) {
        const {side, samples: s, n, level, cover, like: {cell}} = this, per = cell * Land.FINE, c = (v: number) => Math.min(n - 1, Math.max(0, v)), of = (u: number) => [0.5 * (0.5 - u) ** 2, 0.75 - u * u, 0.5 * (0.5 + u) ** 2], h = new Float64Array(n), g = new Float64Array(n)
        const across = Array.from({length: i1 - i0 + 1}, (_, q) => { const f = (q + i0) / per - 0.5, i = Math.round(f), w = of(f - i); return {a: c(i - 1), b: c(i), d: c(i + 1), w} })
        for (let j = j0; j <= j1; j++) {
            const f = j / per - 0.5, r = Math.round(f), [u, v, w] = of(f - r), a = c(r - 1) * n, b = c(r) * n, d = c(r + 1) * n
            for (let i = 0; i < n; i++) { h[i] = u * level[a + i] + v * level[b + i] + w * level[d + i]; g[i] = (cover[a + i] === 1 ? 0 : u) + (cover[b + i] === 1 ? 0 : v) + (cover[d + i] === 1 ? 0 : w) }
            for (let i = i0, k = (j * side + i0) * 2; i <= i1; i++, k += 2) { const o = across[i - i0]; s[k] = o.w[0] * h[o.a] + o.w[1] * h[o.b] + o.w[2] * h[o.d]; s[k + 1] = o.w[0] * g[o.a] + o.w[1] * g[o.b] + o.w[2] * g[o.d] }
        }
    }

    private _sandy(i0: number, j0: number, i1: number, j1: number) {
        const {side, sand, n, like: {size, cell}} = this, F = Land.FINE, c = (v: number) => Math.min(side - 1, Math.max(0, v)), shares = new Shares(Array.from(this.cover, v => v === 2 ? 1 : 0), n, cell)
        const plain = Array.from({length: n * n}, (_, k) => shares.plain(k % n, Math.floor(k / n)))
        for (let j = c(j0); j <= c(j1); j++) for (let i = c(i0); i <= c(i1); i++) {
            const x = i / F, z = j / F
            sand[j * side + i] = plain[Math.min(n - 1, Math.floor(z / cell)) * n + Math.min(n - 1, Math.floor(x / cell))] ?? shares.at(x, z)[1]
        }
        for (const {of, about: [x, z, reach]} of this._shapes) {
            const at = (v: number) => Math.round((v + size / 2) * F), r = reach + 6
            for (let j = Math.max(c(j0), at(z - r)); j <= Math.min(c(j1), at(z + r)); j++) for (let i = Math.max(c(i0), at(x - r)); i <= Math.min(c(i1), at(x + r)); i++) sand[j * side + i] = Math.max(sand[j * side + i], of(i / F - size / 2, j / F - size / 2))
        }
    }

    /** whether there is any sand on a square, by its corner (or so near that its border's wandering may reach it) */
    anySand(x: number, z: number, side: number): boolean {
        const F = Land.FINE, n = this.side, s = this.like.size / 2, c = (v: number) => Math.min(n - 1, Math.max(0, Math.round((v + s) * F)))
        for (let j = c(z); j <= c(z + side); j += 2) for (let i = c(x); i <= c(x + side); i += 2) if (this.sand[j * n + i] > -1.2) return true
        return false
    }

    /** the height at a place, between the samples */
    height(x: number, z: number): number {
        const {side, samples: s, like: {size}} = this, fx = Math.min(side - 1.001, Math.max(0, (x + size / 2) * Land.FINE)), fz = Math.min(side - 1.001, Math.max(0, (z + size / 2) * Land.FINE)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = (j * side + i) * 2
        return (s[k] * (1 - u) + s[k + 2] * u) * (1 - v) + (s[k + side * 2] * (1 - u) + s[k + side * 2 + 2] * u) * v
    }

    /** Changes cells by hand; the part of the samples made again: [i0, j0, i1, j1] */
    change(cells: {x: number, z: number, height?: number, edge?: Edge, cover?: Cover}[]): [number, number, number, number] {
        const {n} = this
        let i0 = Infinity, j0 = Infinity, i1 = -1, j1 = -1
        for (const c of cells) {
            if (c.x < 0 || c.z < 0 || c.x >= n || c.z >= n) continue
            const k = c.z * n + c.x
            if (c.height !== undefined) this.level[k] = Math.min(this.big ? 60 : 30, Math.max(-10, c.height))
            if (c.edge) { this.edge[k] = EDGES.indexOf(c.edge); this._edged ||= this.edge[k] > 0 }
            if (c.cover) this.cover[k] = COVERS.indexOf(c.cover)
            this._hand.set(k, [c.x, c.z, this.level[k], this.edge[k], this.cover[k]])
            i0 = Math.min(i0, c.x); j0 = Math.min(j0, c.z); i1 = Math.max(i1, c.x); j1 = Math.max(j1, c.z)
        }
        const r = this.reach(cells)
        if (i1 >= 0) {
            this._evenOut(i0 - 2, j0 - 2, i1 + 2, j1 + 2)
            if (this.samples.length) this._sample(...r)
        }
        return r
    }

    /** the samples that change with these cells: a cell shows in those about it */
    reach(cells: {x: number, z: number}[]): [number, number, number, number] {
        const {n} = this, f = this.like.cell * Land.FINE
        let i0 = Infinity, j0 = Infinity, i1 = -1, j1 = -1
        for (const c of cells) if (c.x >= 0 && c.z >= 0 && c.x < n && c.z < n) { i0 = Math.min(i0, c.x); j0 = Math.min(j0, c.z); i1 = Math.max(i1, c.x); j1 = Math.max(j1, c.z) }
        return [Math.floor((i0 - 3.5) * f), Math.floor((j0 - 3.5) * f), Math.ceil((i1 + 4.5) * f), Math.ceil((j1 + 4.5) * f)]
    }

    /** what was changed by hand, to keep, and put back */
    get changes(): Change[] { return [...this._hand.values()] }
    restore(changes: Change[]) {
        this.change(changes.filter(c => Array.isArray(c) && c.length === 5 && c.every(Number.isFinite)).map(([x, z, height, e, c]) => ({x, z, height, edge: EDGES[e] ?? 'smooth', cover: COVERS[c] ?? 'grass'})))
    }
}
