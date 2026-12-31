import {DataUtils, MathUtils} from 'threepipe'
import {makePull, type Pull, type PullPlace} from '../pull'
import {gaussian, seededRandom} from '@threepipe/plugin-human'
import {type FaceFolds, FoldMaker} from './folds'

interface Quantized {min: number[], size: number[]}
/** `model.json`: the ranges of the packed numbers */
export interface FaceModelInfo {
    modes: {count: number, vertices: number, scale: number[]}
    decoder: {layers: [number, number][], latent: number}
    sliders: string[]
    /** Teeth, gums and tongue: the range of their places, that of the modes, and the expressions that show them */
    mouth?: Quantized & {scale: number[], expressions: string[]}
    /** The head that the mesh was made from, in modes */
    start: number[]
    neighbours: number
    ages: number[]
    eyes: Record<string, [number[], number[]]>
    eyeRadius: number
    /** There are maps of the skin at half the size too, in `skin24/half`: for phones */
    halfSkins?: boolean
    /** Places on the head at the first age, for the skin */
    places: Record<string, number[]>
    position: Quantized
    shirt: Quantized
    hair_points: Quantized
    [k: string]: any
}

/** The shape of a face. Everything can be left out */
export interface FaceIdentity {
    /** Another number, another person */
    seed?: number
    /** 0: like the men, 1: like the women that the model was made from */
    feminine?: number
    /** Shares of four broad groups of ancestry: Middle Eastern, Asian, European, African */
    ancestry?: [number, number, number, number]
    /** How much this person differs from the average of their group. 0: the average, 1: like people do */
    variety?: number
    /** Steps on the named sliders ({@link FaceModel.sliders}): 1 is how much people differ in it (one standard deviation) */
    shape?: Partial<Record<FaceSlider, number>>
    /** Width of the neck: 1 is that of the man the mesh was made from, 0 much slimmer. Else it goes with {@link feminine} */
    neck?: number
    /** The numbers of a person, like from a fit to a scan or {@link FaceModel.Blend}, in place of seed, feminine, ancestry and variety */
    modes?: ArrayLike<number>
}
export type FaceSlider = 'faceWidth' | 'faceLength' | 'jawWidth' | 'chinWidth' | 'chinLength' | 'chinForward' | 'cheekbones' | 'cheeks' | 'foreheadHeight' |
    'browHeight' | 'browForward' | 'eyeSpacing' | 'noseWidth' | 'noseLength' | 'noseForward' | 'noseBridge' | 'noseTip' | 'mouthWidth' | 'lips' | 'mouthForward' | 'earSize' | 'earsOut'

export interface FaceShape {
    position: Float32Array
    normal: Float32Array
    /** Centers of the left and the right eyeball */
    eyes: [number[], number[]]
    /** What {@link FaceModel.lids} needs of this face */
    moves: {low: Float32Array, eyes: number[][], moved: Float32Array}
}
interface Weights {index: Uint16Array, weight: Uint16Array}

/** The normals of a mesh, smooth over the seams where vertices are doubled. `unique`: for each vertex the first one at its place */
export function smoothNormals(position: Float32Array, index: Uint32Array, unique: Uint32Array, out = new Float32Array(position.length)) {
    const n = new Float32Array(position.length)
    for (let t = 0; t < index.length; t += 3) {
        const a = 3 * index[t], b = 3 * index[t + 1], c = 3 * index[t + 2]
        const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2]
        const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2]
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
        for (let k = 0; k < 3; k++) {
            const i = 3 * unique[index[t + k]]
            n[i] += x
            n[i + 1] += y
            n[i + 2] += z
        }
    }
    for (let i = 0; i < unique.length; i++) {
        const u = 3 * unique[i], l = Math.sqrt(n[u] * n[u] + n[u + 1] * n[u + 1] + n[u + 2] * n[u + 2]) || 1
        out[3 * i] = n[u] / l
        out[3 * i + 1] = n[u + 1] / l
        out[3 * i + 2] = n[u + 2] / l
    }
    return out
}

const EYE_EDGE = [0.0145, 0.026] as const
/** How far women and men go beyond the average of theirs, as a share of the difference between the two */
const SEX = 0.35
/** How much the opening of the eyes changes with the face */
const EYE_SHAPE = 0.7

/**
 * A model of the shape of human heads on one detailed mesh. The numbers of a person (modes) are independent of each other
 * and differ by about 1 from person to person. What the numbers do is from GNM Head by Google (Apache 2.0), carried over
 * to the mesh of "nobody" by Ediz Ege Mercan (MIT). It has no graphics: it runs in Node.js too.
 */
export class FaceModel {
    readonly sliders: FaceSlider[]
    readonly count: number
    readonly index: Uint32Array
    readonly unique: Uint32Array
    private _modes: Int8Array
    private _decoder: {weights: Float32Array, bias: Float32Array, from: number, to: number}[] = []
    private _directions: Float32Array
    private _base: Float32Array
    private _fade: Uint8Array
    /** Vertices that are not doubles of another one, in the order of the weights */
    private _own: Uint32Array
    private _move: Weights
    private _lids: Uint32Array
    private _throat: Uint8Array
    private _closed: Record<'blink' | 'blinkHalf', Weights>
    private _signed = new Map<string, Float32Array>()

    /** @param read gives a file of the model by its name; the files of ages are asked for when they are needed */
    private constructor(readonly info: FaceModelInfo, readonly read: (name: string) => Promise<ArrayBuffer>, f: Record<string, ArrayBuffer>) {
        this.sliders = info.sliders as FaceSlider[]
        this.index = new Uint32Array(f.index)
        this.unique = new Uint32Array(f.unique)
        this.count = this.unique.length
        this._modes = new Int8Array(f.modes)
        this._directions = new Float32Array(f.sliders)
        this._base = FaceModel.Unpack(f.position, info.position)
        this._fade = new Uint8Array(f.fade)
        const own: number[] = []
        this.unique.forEach((u, i) => u === i && own.push(i))
        this._own = new Uint32Array(own)
        const weights = (name: string) => ({index: new Uint16Array(f[name + '_index']), weight: new Uint16Array(f[name + '_weight'])})
        this._move = weights('move')
        this._lids = new Uint32Array(f.lids)
        this._throat = new Uint8Array(f.throat)
        this._closed = {blink: weights('blink'), blinkHalf: weights('blinkHalf')}
        const decoder = Float32Array.from(new Uint16Array(f.decoder), v => DataUtils.fromHalfFloat(v))
        let at = 0
        for (const [from, to] of info.decoder.layers) {
            this._decoder.push({weights: decoder.subarray(at, at += from * to), bias: decoder.subarray(at, at += to), from, to})
        }
    }

    static readonly FILES = ['index', 'unique', 'modes', 'sliders', 'position', 'fade', 'move_index', 'move_weight', 'lids', 'throat', 'blink_index', 'blink_weight', 'blinkHalf_index', 'blinkHalf_weight', 'decoder']

    /** @param source the URL of the folder of the model, or a function that reads a file of it */
    static async Load(source: string | ((file: string) => Promise<ArrayBuffer>)): Promise<FaceModel> {
        const read = typeof source === 'function' ? source : async(file: string) => {
            const r = await fetch(source + file)
            if (!r.ok) throw new Error(`FaceModel: ${file}: ${r.status}`)
            return r.arrayBuffer()
        }
        const [info, ...files] = await Promise.all(['model.json', ...FaceModel.FILES.map(f => f + '.bin')].map(read))
        return new FaceModel(JSON.parse(new TextDecoder().decode(info)), read, Object.fromEntries(FaceModel.FILES.map((f, i) => [f, files[i]])))
    }

    static Unpack(data: ArrayBuffer, {min, size}: Quantized) {
        return Float32Array.from(new Uint16Array(data), (v, i) => min[i % 3] + v / 65535 * size[i % 3])
    }

    /** The vertices of the head that the faces are made from, at the first age */
    get rest(): Float32Array { return this._base }

    /** The terms of the data, which every head made from it keeps */
    get license(): string {
        return this.info.license ?? 'Head mesh and skin: "nobody", Copyright (c) 2026 Ediz Ege Mercan, MIT License, https://github.com/EddizEge/nobody. ' +
            'Shapes and expressions: GNM by Google, Apache License 2.0, https://github.com/google/gnm'
    }

    /** Movements of the vertices that are stored on their own: `age58`, `morph_smile`... Loaded once */
    async movement(name: string): Promise<Float32Array> {
        let d = this._signed.get(name)
        if (!d) {
            const s = this.info[name].scale / 32767
            this._signed.set(name, d = Float32Array.from(new Int16Array(await this.read(name + '.bin')), v => v * s))
        }
        return d
    }

    /** The numbers of a person */
    identity({seed = 0, feminine = 0.5, ancestry = [1, 1, 1, 1], variety = 1, shape = {}, modes}: FaceIdentity = {}): Float32Array {
        let out: Float32Array
        // those that a person has no number for, like one of an older model, are as in the mesh
        if (modes) out = Float32Array.from(this.info.start, (v, i) => modes[i] ?? v)
        else {
            const group = (z: number, sex = feminine) => {
                const random = seededRandom(seed * 7919 + 17), sum = ancestry.reduce((a, b) => a + b, 0)
                const x = new Float32Array(this.info.decoder.layers[0][0])
                for (let i = 0; i < this.info.decoder.latent; i++) x[i] = z * MathUtils.clamp(gaussian(random), -2.5, 2.5)
                x.set([sex, 1 - sex, ...ancestry.map(a => sum > 0 ? a / sum : 0.25)], this.info.decoder.latent)
                return this._decode(x)
            }
            const mean = group(0), own = variety ? group(1) : mean
            // the detail of the mesh is that of a man: women need more of what sets them apart, to read as such
            const woman = group(0, 1), man = group(0, 0), more = SEX * (2 * feminine - 1)
            out = mean.map((m, i) => m + variety * (own[i] - m) + more * (woman[i] - man[i]))
        }
        const n = this.info.modes.count
        for (const [name, amount] of Object.entries(shape)) {
            const k = this.sliders.indexOf(name as FaceSlider)
            if (k < 0) throw new Error(`FaceModel: no slider ${name}. There are: ${this.sliders.join(', ')}`)
            for (let i = 0; i < n; i++) out[i] += amount! * this._directions[k * n + i]
        }
        return out
    }

    private _decode(x: Float32Array) {
        this._decoder.forEach(({weights, bias, from, to}, l) => {
            const y = Float32Array.from(bias)
            for (let i = 0; i < from; i++) {
                const v = x[i]
                if (v) for (let j = 0; j < to; j++) y[j] += v * weights[i * to + j]
            }
            x = l < this._decoder.length - 1 ? y.map(v => Math.max(0, v)) : y
        })
        return x
    }

    /** How far a person is from the average: most people are between 0.7 and 1.3, above 2 there are none */
    static Unusual(modes: ArrayLike<number>) {
        return Math.sqrt(Array.from(modes).reduce((s, v) => s + v * v, 0) / modes.length)
    }

    /** A person between others: a child has half of each parent */
    static Blend(people: ArrayLike<number>[], shares: number[] = people.map(() => 1)): Float32Array {
        const sum = shares.reduce((a, b) => a + b, 0)
        return Float32Array.from({length: people[0].length}, (_, i) => people.reduce((s, p, k) => s + p[i] * shares[k] / sum, 0))
    }

    /** The vertex at the other side of the face */
    private _across(v: number): number {
        const b = this._base, x = -b[3 * v], y = b[3 * v + 1], z = b[3 * v + 2]
        let best = v, near = Infinity
        for (const o of this._own) {
            const d = (b[3 * o] - x) ** 2 + (b[3 * o + 1] - y) ** 2 + (b[3 * o + 2] - z) ** 2
            if (d < near) {
                near = d
                best = o
            }
        }
        return best
    }

    /** How a vertex moves with each number of a person, mm: three rows */
    private _movesOf(own: number): Float64Array {
        const {count: n, vertices, scale} = this.info.modes, K = this.info.neighbours, out = new Float64Array(3 * n), {index, weight} = this._move, f = 1000 * this._fade[this._own[own]] / 255 / 65535 / 127
        for (let k = K * own; k < K * own + K; k++) {
            const w = weight[k] * f, j = 3 * index[k]
            if (w) for (let m = 0; m < n; m++) for (let c = 0; c < 3; c++) out[c * n + m] += w * scale[m] * this._modes[3 * vertices * m + j + c]
        }
        return out
    }

    /**
     * Takes hold of a vertex of the face, and finds the most likely person that has it somewhere else: `modes` for a recipe.
     * @param modes the person of now, from {@link identity}
     * @param vertex number of a vertex, like from a raycast
     * @param symmetric both sides of the face move
     */
    pull(modes: ArrayLike<number>, vertex: number, symmetric = true): Pull {
        const low = this._field(modes), b = this._base, d = [0, 0, 0]
        // unique vertices come in order
        const find = (v: number) => {
            let a = 0, z = this._own.length - 1
            while (a < z) {
                const m = a + z >> 1
                if (this._own[m] < v) a = m + 1
                else z = m
            }
            return a
        }
        const place = (own: number): PullPlace => {
            const v = this._own[own], f = this._fade[v] / 255
            this._at(low, this._move, own, d, 0)
            return {at: d.map((m, k) => 1000 * (b[3 * v + k] + f * m)), moves: () => this._movesOf(own)}
        }
        const own = find(this.unique[vertex]), rest: PullPlace[] = []
        for (let i = 0; i < this._own.length; i += 401) if (this._fade[this._own[i]] > 250) rest.push(place(i))
        return makePull(modes, place(own), symmetric ? place(find(this._across(this._own[own]))) : undefined, rest)
    }

    /** What a person's numbers do to the vertices of the model */
    private _field(modes: ArrayLike<number>) {
        const {count, vertices, scale} = this.info.modes, low = new Float32Array(3 * vertices), m = this._modes
        for (let k = 0; k < count; k++) {
            const s = (modes[k] - this.info.start[k]) * scale[k] / 127, o = 3 * vertices * k
            for (let i = 0; i < low.length; i++) low[i] += s * m[o + i]
        }
        return low
    }

    private _at(low: Float32Array, {index, weight}: Weights, i: number, out: Float32Array | number[], o: number) {
        const K = this.info.neighbours
        let x = 0, y = 0, z = 0
        for (let k = K * i; k < K * i + K; k++) {
            const w = weight[k], j = 3 * index[k]
            x += w * low[j]
            y += w * low[j + 1]
            z += w * low[j + 2]
        }
        out[o] = x / 65535
        out[o + 1] = y / 65535
        out[o + 2] = z / 65535
    }

    private _ages(age: number): [number, number, number] {
        const {ages} = this.info, a = MathUtils.clamp(age, ages[0], ages[ages.length - 1])
        let i = 0
        while (i < ages.length - 2 && a > ages[i + 1]) i++
        return [ages[i], ages[i + 1], (a - ages[i]) / (ages[i + 1] - ages[i])]
    }

    /** The two ages of the data around an age, and the share of the second */
    agesAround(age: number) { return this._ages(age) }

    private _folds?: Promise<FoldMaker>
    /** Lines and folds of each person, made when they are asked for first */
    async folds(): Promise<FoldMaker> {
        return this._folds ??= this.read('uv.bin').then(uv => new FoldMaker({
            base: this._base, normal: smoothNormals(this._base, this.index, this.unique), uv: Float32Array.from(new Uint16Array(uv), v => v / 65535), index: this.index, unique: this.unique, own: this._own, move: this._move, info: this.info,
        }))
    }

    private async _aged(prefix: string, age: number, first: Float32Array | null, change?: (age: number, moved: Float32Array) => Promise<Float32Array>): Promise<Float32Array> {
        const [a, b, t] = this._ages(age)
        const [da, db] = await Promise.all([a, b].map(async(v, i) => i && t === 0 || v === this.info.ages[0] && first ? null : this.movement(prefix + v).then(async d => change ? change(v, d) : d)))
        const out = first ? first.slice() : new Float32Array(3 * this.count)
        if (da) for (let i = 0; i < out.length; i++) out[i] += da[i] * (1 - t)
        if (db) for (let i = 0; i < out.length; i++) out[i] += db[i] * t
        return out
    }

    /** The skin around each eyeball */
    private _rings?: Uint32Array[]

    /** How the eyeballs move with a person: like the skin around them */
    private _eyes(moved: Float32Array): [number[], number[]] {
        const base = this._base
        this._rings ??= this.info.eyes[this.info.ages[0]].map(c => this._own.filter(v => {
            const z = base[3 * v + 2] - c[2], r = Math.hypot(base[3 * v] - c[0], base[3 * v + 1] - c[1], z)
            return z >= 0 && r >= 0.012 && r <= 0.02
        }))
        return this._rings.map(ring => {
            const sum = [0, 0, 0]
            for (const v of ring) for (let k = 0; k < 3; k++) sum[k] += moved[3 * v + k]
            return sum.map(s => s / (ring.length || 1))
        }) as any
    }

    /** A point near an eyeball goes with it, and else only along its surface: the lids stay on it. Changes `d` */
    private _aroundEyes(x: number, y: number, z: number, d: Float32Array, o: number, eyes: number[][]) {
        this.info.eyes[this.info.ages[0]].forEach((c, e) => {
            const rx = x - c[0], ry = y - c[1], rz = z - c[2], r = Math.sqrt(rx * rx + ry * ry + rz * rz)
            if (r > EYE_EDGE[1]) return
            const w = 1 - MathUtils.smoothstep(r, EYE_EDGE[0], EYE_EDGE[1]), m = eyes[e]
            const ax = rx + EYE_SHAPE * (d[o] - m[0]), ay = ry + EYE_SHAPE * (d[o + 1] - m[1]), az = rz + EYE_SHAPE * (d[o + 2] - m[2])
            const l = r / (Math.sqrt(ax * ax + ay * ay + az * az) || 1)
            d[o] += w * (m[0] + ax * l - rx - d[o])
            d[o + 1] += w * (m[1] + ay * l - ry - d[o + 1])
            d[o + 2] += w * (m[2] + az * l - rz - d[o + 2])
        })
    }

    /** The head at the last age, with the folds of the last person */
    private _head?: {key: string, position: Float32Array}

    /**
     * The mesh of a person
     * @param options `rest`: called between its parts, to wait there. `neck`: see {@link FaceIdentity.neck}. `surface`: how much further each vertex goes, like to the surface of a scan.
     * `folds`: lines and folds of the person with this `seed`, else those of the head that the model was made from.
     */
    async shape(modes: ArrayLike<number>, age = this.info.ages[0], {neck = 1, surface = null as ArrayLike<number> | null, folds = undefined as FaceFolds | undefined, seed = 0, rest = undefined as (() => Promise<void>) | undefined} = {}): Promise<FaceShape> {
        const low = this._field(modes), {_own: own, _fade: fade, _base: base, unique} = this, d = new Float32Array(3 * this.count)
        await rest?.()
        for (let i = 0; i < own.length; i++) {
            if (rest && i % 16384 === 16383) await rest()
            if (fade[own[i]]) this._at(low, this._move, i, d, 3 * own[i])
        }
        // the neck comes closer to its axis
        const slim = -0.17 * (1 - neck)
        if (slim) {
            for (const v of own) {
                if (!fade[v]) continue // the body does not move at all
                const w = slim * this._throat[v] / 255
                d[3 * v] += w * base[3 * v]
                d[3 * v + 2] += w * (base[3 * v + 2] + 0.02)
            }
        }
        await rest?.()
        const eyes = this._eyes(d)
        for (const v of own) {
            const o = 3 * v, f = fade[v] / 255
            if (!f) continue
            this._aroundEyes(base[o], base[o + 1], base[o + 2], d, o, eyes)
            d[o] *= f
            d[o + 1] *= f
            d[o + 2] *= f
        }
        // several faces can be worked out at the same time: `this` may change while this one waits
        const key = JSON.stringify([age, folds, folds && seed]), head = this._head?.key === key ? this._head : {key, position: await this._aged('age', age, base, folds && (async(a, moved) => (await this.folds()).move(a, moved, folds, seed, rest)))}
        this._head = head
        await rest?.()
        const position = head.position.slice()
        if (surface) for (let i = 0; i < position.length; i++) position[i] += surface[i]
        for (let i = 0; i < unique.length; i++) {
            const u = 3 * unique[i], o = 3 * i
            position[o] += d[u]
            position[o + 1] += d[u + 1]
            position[o + 2] += d[u + 2]
        }
        const [a, b, t] = this._ages(age), {info} = this
        await rest?.()
        return {
            position, normal: smoothNormals(position, this.index, unique), moves: {low, eyes, moved: d},
            eyes: [0, 1].map(e => [0, 1, 2].map(k => MathUtils.lerp(info.eyes[a][e][k], info.eyes[b][e][k], t) + eyes[e][k])) as any,
        }
    }

    /** The movement of each vertex for closed eyes. `shape`: the face, from {@link shape}. The lids of every face meet */
    async lids(name: 'blink' | 'blinkHalf', age = this.info.ages[0], shape?: Pick<FaceShape, 'moves'>): Promise<Float32Array> {
        const out = await this._aged('morph_' + name, age, null), last = shape?.moves
        if (!last) return out
        const young = await this.movement(`morph_${name}${this.info.ages[0]}`), {_base: base, unique} = this, d = new Float32Array(3)
        const add = new Float32Array(3 * this.count)
        this._lids.forEach((v, i) => {
            const o = 3 * v
            this._at(last.low, this._closed[name], i, d, 0)
            this._aroundEyes(base[o] + young[o], base[o + 1] + young[o + 1], base[o + 2] + young[o + 2], d, 0, last.eyes)
            // only as far as the lids move at all, so nothing jumps where they end
            const w = MathUtils.smoothstep(Math.hypot(young[o], young[o + 1], young[o + 2]), 2e-4, 2e-3)
            for (let k = 0; k < 3; k++) add[o + k] = w * (d[k] - last.moved[o + k])
        })
        for (let i = 0; i < unique.length; i++) for (let k = 0; k < 3; k++) out[3 * i + k] += add[3 * unique[i] + k]
        return out
    }
}
