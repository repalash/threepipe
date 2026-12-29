import {MathUtils} from 'threepipe'

/** `head.json` */
export interface HeadCageInfo {
    version: number
    license: string
    points: number
    quads: number
    modes: {count: number, scale: number[]}
    eyes: {center: number[], radius: number, modes: number[][]}[]
    regions: string[]
    sliders: string[]
    expressions: string[]
    expressionScale: number[]
}

/** The numbers of a person when one place of the face is moved by x, y, z. See {@link HeadCage.pull} */
export type Pull = (x: number, y: number, z: number) => Float32Array

/** Lengths in mm that say what a pull is: how exactly it follows the hand, and how much the rest of the face may move */
const FOLLOW = 0.25, REST = 1.1
/** Around the place all may move, from here on it should stay (mm) */
const NEAR = 16, FAR = 60
/** People differ from the average by about 1. A pull does not go beyond this, where faces stop to look human */
const MOST = 1.75

/**
 * The head model that others are made from: a coarse mesh of quads, the numbers that turn it into different people (modes, which
 * are independent of each other and vary by about 1), expressions and named regions. It is GNM Head by Google (Apache 2.0),
 * packed by scripts/face-model/cage.py. It has no graphics and runs in Node.js too.
 */
export class HeadCage {
    readonly points: Float32Array
    readonly quads: Uint32Array
    readonly uvs: Float32Array
    readonly mirror: Uint32Array
    private _modes: Int8Array
    private _expressions: Int8Array
    private _regions: Uint32Array
    private _sliders: Float32Array

    static readonly FILES = ['points', 'quads', 'uvs', 'mirror', 'modes', 'expressions', 'regions', 'sliders']

    constructor(readonly info: HeadCageInfo, f: Record<string, ArrayBuffer>) {
        this.points = new Float32Array(f.points)
        this.quads = Uint32Array.from(new Uint16Array(f.quads))
        this.uvs = Float32Array.from(new Uint16Array(f.uvs), v => v / 65535)
        this.mirror = Uint32Array.from(new Uint16Array(f.mirror))
        this._modes = new Int8Array(f.modes)
        this._expressions = new Int8Array(f.expressions)
        this._regions = new Uint32Array(f.regions)
        this._sliders = new Float32Array(f.sliders)
    }

    /** @param source the URL of the folder of the model, or a function that reads a file of it */
    static async Load(source: string | ((file: string) => Promise<ArrayBuffer>)): Promise<HeadCage> {
        const read = typeof source === 'function' ? source : async(file: string) => {
            const r = await fetch(source + file)
            if (!r.ok) throw new Error(`HeadCage: ${file}: ${r.status}`)
            return r.arrayBuffer()
        }
        const [info, ...files] = await Promise.all(['head.json', ...HeadCage.FILES.map(f => f + '.bin')].map(read))
        return new HeadCage(JSON.parse(new TextDecoder().decode(info)), Object.fromEntries(HeadCage.FILES.map((f, i) => [f, files[i]])))
    }

    get modes() { return this.info.modes.count }

    /** The points of a person, with expressions from 0 to 1 */
    shape(modes: ArrayLike<number>, expressions: Record<string, number> = {}, out: Float32Array = new Float32Array(this.points.length)): Float32Array {
        out.set(this.points)
        const n = out.length, add = (from: Int8Array, k: number, s: number) => {
            if (!s) return
            for (let i = 0, o = n * k; i < n; i++) out[i] += s * from[o + i]
        }
        for (let k = 0; k < this.modes; k++) add(this._modes, k, modes[k] * this.info.modes.scale[k] / 127)
        this.info.expressions.forEach((name, k) => add(this._expressions, k, (expressions[name] ?? 0) * this.info.expressionScale[k] / 127))
        return out
    }

    /** Center and radius of the left and the right eyeball of a person */
    eyes(modes: ArrayLike<number>) {
        return this.info.eyes.map(({center, radius, modes: m}) => ({center: center.map((c, i) => c + m.reduce((s, d, k) => s + d[i] * modes[k], 0)), radius}))
    }

    /** 1 for the points of a region, 0 for others. Regions like `cheek` have a `left_` and a `right_` one: without that it is both */
    region(name: string): Float32Array {
        let bits = 0
        this.info.regions.forEach((r, k) => { if (r === name || r === 'left_' + name || r === 'right_' + name) bits |= 1 << k })
        if (!bits) throw new Error(`HeadCage: no region ${name}. There are: ${this.info.regions.join(', ')}`)
        return Float32Array.from(this._regions, b => b & bits ? 1 : 0)
    }

    /** The numbers of a person after steps on named sliders, like `{noseWidth: 1}`: 1 is how much people differ in it */
    slide(modes: ArrayLike<number>, steps: Record<string, number>): Float32Array {
        const out = Float32Array.from(modes), n = this.modes
        for (const [name, amount] of Object.entries(steps)) {
            const k = this.info.sliders.indexOf(name)
            if (k < 0) throw new Error(`HeadCage: no slider ${name}. There are: ${this.info.sliders.join(', ')}`)
            for (let i = 0; i < n; i++) out[i] += amount * this._sliders[k * n + i]
        }
        return out
    }

    /** How far a person is from the average: most people are between 0.7 and 1.3 */
    static Unusual(modes: ArrayLike<number>) {
        return Math.sqrt(Array.from(modes).reduce((s, v) => s + v * v, 0) / modes.length)
    }

    /** What each mode does to a mix of points, in mm: 3 rows of `modes` numbers */
    private _moves(points: [number, number][]) {
        const n = this.modes, out = new Float64Array(3 * n)
        for (let k = 0; k < n; k++) {
            const s = 1000 * this.info.modes.scale[k] / 127, o = this.points.length * k
            for (const [p, w] of points) for (let c = 0; c < 3; c++) out[c * n + k] += s * w * this._modes[o + 3 * p + c]
        }
        return out
    }

    /**
     * Takes hold of a place of the face. The result gives the most likely person that has this place somewhere else, while what is
     * far from it stays. As it only ever changes the numbers of the person, the face stays that of a human.
     * @param modes the numbers of the person now
     * @param place the place, as a mix of points: `[[point, weight], …]`
     * @param symmetric the other side of the face goes along
     */
    pull(modes: ArrayLike<number>, place: [number, number][], symmetric = true): Pull {
        const n = this.modes, now = this.shape(modes), at = [0, 0, 0], start = Float32Array.from(modes)
        for (const [p, w] of place) for (let c = 0; c < 3; c++) at[c] += 1000 * w * now[3 * p + c]
        const other = place.map(([p, w]) => [this.mirror[p], w] as [number, number]), there = [0, 0, 0]
        for (const [p, w] of other) for (let c = 0; c < 3; c++) there[c] += 1000 * w * now[3 * p + c]
        // on the middle line both are the same place
        const two = symmetric && Math.hypot(at[0] - there[0], at[1] - there[1], at[2] - there[2]) > 4
        const middle = symmetric && !two
        // least squares: numbers near those of now, and the rest of the face where it is
        const A = new Float64Array(n * n), J = this._moves(place), step = 23
        for (let k = 0; k < n; k++) A[k * n + k] = 1
        const samples: Float64Array[] = []
        for (let p = 0; p < this.info.points; p += step) {
            const d = Math.min(...(two ? [at, there] : [at]).map(q => Math.hypot(1000 * now[3 * p] - q[0], 1000 * now[3 * p + 1] - q[1], 1000 * now[3 * p + 2] - q[2])))
            const w = MathUtils.smoothstep(d, NEAR, FAR)
            if (w > 0) samples.push(this._moves([[p, Math.sqrt(w)]]))
        }
        const much = 3 * n / 4 / (REST * REST * Math.max(1, samples.length))
        for (const s of samples) {
            for (let c = 0; c < 3; c++) {
                for (let i = 0; i < n; i++) {
                    const v = much * s[c * n + i]
                    if (v) for (let j = 0; j <= i; j++) A[i * n + j] += v * s[c * n + j]
                }
            }
        }
        const L = cholesky(A, n), rows: Float64Array[] = [0, 1, 2].map(c => J.slice(c * n, c * n + n))
        if (two) {
            const K = this._moves(other)
            for (let c = 0; c < 3; c++) rows.push(K.slice(c * n, c * n + n))
        }
        // how the numbers follow the hand: the same for the whole pull
        const r = rows.length, back = rows.map(j => solve(L, n, j)), S = new Float64Array(r * r)
        for (let i = 0; i < r; i++) for (let j = 0; j < r; j++) S[i * r + j] = rows[i].reduce((s, v, k) => s + v * back[j][k], 0) + (i === j ? FOLLOW * FOLLOW : 0)
        const LS = cholesky(S, r), most = Math.max(MOST, HeadCage.Unusual(modes))
        return (x, y, z) => {
            const d = two ? [x, y, z, -x, y, z] : [middle ? 0 : x, y, z], y0 = solve(LS, r, Float64Array.from(d, v => 1000 * v)), move = new Float32Array(n)
            for (let i = 0; i < r; i++) for (let k = 0; k < n; k++) move[k] += y0[i] * back[i][k]
            const to = (t: number) => start.map((v, k) => v + t * move[k])
            if (HeadCage.Unusual(to(1)) <= most) return to(1)
            let low = 0, high = 1
            for (let i = 0; i < 12; i++) {
                const t = (low + high) / 2
                if (HeadCage.Unusual(to(t)) <= most) low = t
                else high = t
            }
            return to(low)
        }
    }
}

/** The lower triangle L of A = L Lᵀ, from the lower triangle of A */
function cholesky(A: Float64Array, n: number) {
    const L = new Float64Array(n * n)
    for (let i = 0; i < n; i++) {
        for (let j = 0; j <= i; j++) {
            let s = A[i * n + j]
            for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k]
            L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j * n + j]
        }
    }
    return L
}
function solve(L: Float64Array, n: number, b: ArrayLike<number>) {
    const x = Float64Array.from(b)
    for (let i = 0; i < n; i++) {
        for (let k = 0; k < i; k++) x[i] -= L[i * n + k] * x[k]
        x[i] /= L[i * n + i]
    }
    for (let i = n - 1; i >= 0; i--) {
        for (let k = i + 1; k < n; k++) x[i] -= L[k * n + i] * x[k]
        x[i] /= L[i * n + i]
    }
    return x
}
