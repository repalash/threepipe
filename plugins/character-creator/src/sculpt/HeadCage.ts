import {makePull, type Pull, type PullPlace} from '../pull'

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
        const now = this.shape(modes), spot = (list: [number, number][]) => {
            const p = [0, 0, 0]
            for (const [v, w] of list) for (let c = 0; c < 3; c++) p[c] += 1000 * w * now[3 * v + c]
            return p
        }
        const other = place.map(([p, w]) => [this.mirror[p], w] as [number, number]), rest: PullPlace[] = []
        for (let p = 0; p < this.info.points; p += 23) rest.push({at: [1000 * now[3 * p], 1000 * now[3 * p + 1], 1000 * now[3 * p + 2]], moves: () => this._moves([[p, 1]])})
        return makePull(modes, {at: spot(place), moves: () => this._moves(place)}, symmetric ? {at: spot(other), moves: () => this._moves(other)} : undefined, rest)
    }
}
