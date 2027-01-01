import {ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, MirroredRepeatWrapping, NearestFilter, RedFormat, RGBAFormat, UnsignedByteType} from 'threepipe'
import {Land} from './land.js'

// The state of the ground: what the land is now, over how it was made. Kept as what was done to it, stroke by stroke (`Stroke`),
// so that it can be saved, taken back and done again; and as numbers for every quarter of a metre, which is what is drawn:
//   heights and sand   in the land's own samples (land.ts)
//   near               how near water is: 1 at the bank, 0 from REACH metres on
//   along              when the water got there: its share of the stream's length; 0: long ago
//   worn               how trodden: 1 is bare earth
//   rock               how near a stone in the water is
//   crop               whether it is sown (from a half on), how far that has grown, and whether it is cut. Grown: from 128 on, so
//                      far (0..1); under it, still growing by itself since that tick (`TICK` seconds each, round and round)
// Nothing here draws. Who changes it (a hand, feet, a stream) makes no difference to it.

/** metres from the water's edge as far as `near` tells */
export const REACH = 9
export const TOOLS = {dig: 'Dig', raise: 'Raise', sand: 'Sand', grass: 'Grass', path: 'Path', road: 'Road', terrace: 'Terrace', pond: 'Pond', cut: 'Cut', sow: 'Sow', stream: 'Stream', rock: 'Rock', shape: 'Shape', wear: 'Tread', ruts: 'Ruts', wipe: 'Wipe'} as const
export type Tool = keyof typeof TOOLS
/** what a brush does as it goes; the others are made when the line is drawn */
export type Brush = Exclude<Tool, 'stream' | 'terrace' | 'pond'>
/** `at`: x, z, x, z …, metres; `wide`: across, metres */
export interface Stroke {tool: Tool, at: number[], wide: number, /** what is painted, of a rock (items/rocks.ts); of a shape: what it changed (sculpt.ts) */ like?: string}
/** what a painted rock does to the ground itself: earth at its foot; grass again where it is taken away */
export const footing = (like = ''): 'grass' | 'path' | null => like === 'none' ? 'grass' : /^(layered|crag|granite|basalt|rubble)/.test(like) ? 'path' : null
/** growing crops keep the time they were sown in ticks of so many seconds, of which there are 128; they are ripe after `RIPE` seconds */
export const TICK = 0.5, RIPE = 9
export type Rect = [i0: number, j0: number, i1: number, j1: number]

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** how much one pass of the brush digs or raises (metres), and the most of it */
const DIG = 0.34, MOST = 4

/** a part of the ground as it was */
export interface Taken {rect: Rect, out: (Uint8Array | null)[], wet: boolean, feet: Uint8Array}

export class GroundState {
    /** near, along, worn, rock */
    readonly map: DataTexture
    readonly data: Uint8Array<ArrayBuffer>
    readonly n: number
    /** crop, grown, cut, (snow) */
    readonly crops: DataTexture
    /** (four numbers a sample; one sample till somebody sows, as most lands have no field) */
    sown: Uint8Array<ArrayBuffer>
    /** there is a field, or was one */
    private _fields = false
    private _sows() {
        if (this._fields) return
        this._fields = true
        const {n, crops: t} = this
        this.sown = new Uint8Array(n * n * 4)
        // (a picture of another size: made anew on the card)
        t.dispose()
        t.image = {data: this.sown, width: n, height: n}
        t.needsUpdate = true
    }
    /** the water's level at each place, metres (−99: no water): what lies under it is seen through it (looklab/style.ts `UNDER`) */
    readonly levels: DataTexture
    private _levels: Uint16Array<ArrayBuffer>
    /** whether there is any water */
    wet = false
    /** what was dug (under 0) or raised by hand, metres */
    private _dug: Float32Array | null = null
    /** how trodden it is by what was painted, and by the lots that lie on it: one sees the more of the two. So a lot can go, or become
     * another, and the road that was painted across its edge stays */
    private _trod: Uint8Array
    private _lots: Uint8Array
    /** by feet (tread.ts); and by the brushes that do as feet and wheels do */
    readonly feet: Uint8Array
    private _brushed: Uint8Array

    constructor(readonly land: Land) {
        const n = this.n = land.side
        this.data = new Uint8Array(n * n * 4)
        this._trod = new Uint8Array(n * n)
        this._lots = new Uint8Array(n * n)
        this.feet = new Uint8Array(n * n)
        this._brushed = new Uint8Array(n * n)
        this.sown = new Uint8Array(4)
        const made = (d: Uint8Array<ArrayBuffer>, side: number) => {
            const t = new DataTexture(d, side, side, RGBAFormat, UnsignedByteType)
            t.minFilter = t.magFilter = LinearFilter
            t.wrapS = t.wrapT = land.open ? MirroredRepeatWrapping : ClampToEdgeWrapping
            t.generateMipmaps = false
            t.userData.disposeOnIdle = false
            t.needsUpdate = true
            return t
        }
        this.map = made(this.data, n)
        this.crops = made(this.sown, 1)
        this._levels = new Uint16Array(n * n).fill(DataUtils.toHalfFloat(-99))
        const l = this.levels = new DataTexture(this._levels, n, n, RedFormat, HalfFloatType)
        l.minFilter = l.magFilter = NearestFilter
        l.wrapS = l.wrapT = land.open ? MirroredRepeatWrapping : ClampToEdgeWrapping
        l.generateMipmaps = false
        l.unpackAlignment = 2
        l.userData.disposeOnIdle = false
        l.needsUpdate = true
    }

    /** the samples about a box in metres */
    rect(x0: number, z0: number, x1: number, z1: number): Rect {
        const half = this.land.like.size / 2, F = Land.FINE, c = (v: number) => Math.min(this.n - 1, Math.max(0, Math.round((v + half) * F)))
        return [c(x0), c(z0), c(x1), c(z1)]
    }

    /** One touch of a brush, `wide` across. What it changed: the samples, and whether the heights are among it */
    dab(tool: Brush, x: number, z: number, wide: number, /** now, in ticks; none: what is sown is ripe */ tick?: number): {rect: Rect, heights: boolean} {
        const {land, n} = this, r = wide / 2, reach = tool === 'sand' || tool === 'grass' ? r + 3 : tool === 'sow' || tool === 'cut' ? r + 1 : r * 1.35, rect = this.rect(x - reach, z - reach, x + reach, z + reach), half = land.like.size / 2, dug = tool === 'dig' || tool === 'raise' ? this._dug ??= new Float32Array(n * n) : null
        if (tool === 'sow') this._sows()
        for (let j = rect[1]; j <= rect[3]; j++) for (let i = rect[0]; i <= rect[2]; i++) {
            const k = j * n + i, d = Math.hypot(i / Land.FINE - half - x, j / Land.FINE - half - z)
            if (tool === 'sow') {
                const in_ = 255 * Math.min(1, Math.max(0, 0.5 + (r - d)))
                if (in_ > 127 && (this.sown[k * 4] <= 127 || this.sown[k * 4 + 2] > 127)) { this.sown[k * 4 + 1] = tick === undefined ? 255 : Math.floor(tick) % 128; this.sown[k * 4 + 2] = 0 }
                this.sown[k * 4] = Math.max(this.sown[k * 4], in_)
            } else if (tool === 'cut') { if (d < r && this._fields) this.sown[k * 4 + 2] = 255 } else if (tool === 'sand') {
                // (over trodden earth too)
                land.sand[k] = Math.max(land.sand[k], r - d)
                this._less(k, 255 * smooth(r * 0.75, r * 1.15, d))
            } else if (tool === 'grass') {
                land.sand[k] = Math.min(land.sand[k], d - r)
                this._less(k, 255 * smooth(r * 0.7, r * 1.2, d))
                if (this._fields) this.sown[k * 4] = Math.min(this.sown[k * 4], 255 * Math.min(1, Math.max(0, 0.5 + (d - r))))
            } else if (tool === 'path' || tool === 'road') { this._trod[k] = Math.max(this._trod[k], tool === 'road' ? 215 * (1 - smooth(r * 0.88, r * 1.12, d)) : 255 * (1 - smooth(r * 0.55, r * 1.25, d))); this.worn(k) } else if (tool === 'wear') {
                // (as many feet: a little each time it goes over, no two places alike)
                this._brushed[k] = Math.max(this._brushed[k], Math.min(226, this._brushed[k] + 24 * (1 - smooth(r * 0.35, r * 1.3, d)) * (0.75 + 0.5 * Math.abs(Math.sin(i * 1.7 + j * 2.9)))))
                this.worn(k)
            } else if (tool === 'ruts') {
                this._brushed[k] = Math.max(this._brushed[k], Math.min(190, this._brushed[k] + 70 * (1 - smooth(0.12, 0.36, d))))
                this.worn(k)
            } else if (tool === 'wipe') this._unstep(k, 255 * smooth(r * 0.75, r * 1.2, d)); else {
                const by = (tool === 'dig' ? -DIG : DIG) * (1 - smooth(0, reach, d)), was = dug![k], now = Math.min(MOST, Math.max(-MOST, was + by))
                dug![k] = now
                land.samples[k * 2] += now - was
            }
        }
        // (wear, ruts, wiping: who asks sends them on, part by part)
        if (tool === 'grass' || tool === 'sand' || tool === 'path' || tool === 'road') this.send(this.map, rect)
        if (this._fields && (tool === 'grass' || tool === 'sow' || tool === 'cut')) this.send(this.crops, rect)
        return {rect, heights: tool === 'dig' || tool === 'raise'}
    }

    /** a part of a picture is other now: it goes to the graphics card again (who draws it knows how to send a part alone) */
    send: (t: DataTexture, rect: Rect) => void = t => { t.needsUpdate = true }
    /** all that is known of a part of the ground, to be put back (`put`) */
    take(rect: Rect): Taken {
        const w = rect[2] - rect[0] + 1, all = this._arrays(), out = all.map(([a, size]) => a && new (a.constructor as Uint8ArrayConstructor)(w * (rect[3] - rect[1] + 1) * size))
        all.forEach(([a, size], n) => { if (a) for (let j = rect[1], o = 0; j <= rect[3]; j++, o += w * size) out[n]!.set((a as Uint8Array).subarray((j * this.n + rect[0]) * size, (j * this.n + rect[2] + 1) * size), o) })
        return {rect, out, wet: this.wet, feet: this.steps(rect).feet}
    }
    put({rect, out, wet, feet}: Taken) {
        const w = (rect[2] - rect[0] + 1)
        // (what was not there yet when it was kept was none)
        this._arrays().forEach(([a, size], n) => { if (a) for (let j = rect[1], o = 0; j <= rect[3]; j++, o += w * size) { const at = (j * this.n + rect[0]) * size, was = out[n]; if (was) (a as Uint8Array).set(was.subarray(o, o + w * size), at); else a.fill(0, at, at + w * size) } })
        // (where somebody walked since it stays trodden, and what was trodden before is so again)
        for (let j = rect[1], o = 0; j <= rect[3]; j++) for (let i = rect[0]; i <= rect[2]; i++, o++) { const k = j * this.n + i; this.feet[k] = Math.max(this.feet[k], feet[o]); this.worn(k) }
        this.wet = wet
        for (const t of this._fields ? [this.map, this.crops, this.levels] : [this.map, this.levels]) this.send(t, rect)
    }
    private _arrays(): [Uint8Array | Uint16Array | Float32Array | null, number][] { return [[this.data, 4], [this._fields ? this.sown : null, 4], [this._levels, 1], [this._dug, 1], [this._trod, 1], [this._lots, 1], [this._brushed, 1], [this.land.samples, 2], [this.land.sand, 1]] }

    /** water stands so high at a sample */
    /** how high water stands at each sample, as half floats */
    get highs() { return this._levels }
    level(k: number, high: number) { this._levels[k] = DataUtils.toHalfFloat(high); this.wet = true }
    worn(k: number) { this.data[k * 4 + 2] = Math.max(this._trod[k], this._lots[k], this.feet[k], this._brushed[k]) }
    /** how worn a sample is without what feet did */
    painted(k: number) { return Math.max(this._trod[k], this._lots[k], this._brushed[k]) }
    /** where a sample lies (metres) */
    metres(i: number, j: number): [x: number, z: number] { const half = this.land.like.size / 2; return [i / Land.FINE - half, j / Land.FINE - half] }
    /** (when the land is made again what was painted is painted again, what feet did since is there already: `anew`) */
    anew = false
    private _less(k: number, most: number) { this._trod[k] = Math.min(this._trod[k], most); this._lots[k] = Math.min(this._lots[k], most); this._unstep(k, most) }
    /** what feet and wheels did there goes, a road and a yard stay */
    private _unstep(k: number, most: number) { this._brushed[k] = Math.min(this._brushed[k], most); if (!this.anew) this.feet[k] = Math.min(this.feet[k], most); this.worn(k) }
    /** what feet and wheels did in a part of it, to be put back */
    steps([i0, j0, i1, j1]: Rect): {part: Rect, brushed: Uint8Array, feet: Uint8Array} { const w = i1 - i0 + 1, cut = (a: Uint8Array) => { const o = new Uint8Array(w * (j1 - j0 + 1)); for (let j = j0; j <= j1; j++) o.set(a.subarray(j * this.n + i0, j * this.n + i1 + 1), (j - j0) * w); return o }; return {part: [i0, j0, i1, j1], brushed: cut(this._brushed), feet: cut(this.feet)} }
    putBack({part: [i0, j0, i1, j1], brushed, feet}: ReturnType<GroundState['steps']>) { const w = i1 - i0 + 1; for (let j = j0; j <= j1; j++) { const at = j * this.n + i0, o = (j - j0) * w; this._brushed.set(brushed.subarray(o, o + w), at); this.feet.set(feet.subarray(o, o + w), at); for (let i = 0; i < w; i++) this.worn(at + i) } }
    /** a round of trodden ground, ragged at its edge: before a door, about a well */
    spot(x: number, z: number, r: number, much: number, within?: Rect): Rect {
        const rect = this.rect(x - r * 1.5, z - r * 1.5, x + r * 1.5, z + r * 1.5), [i0, j0, i1, j1] = within ? [Math.max(rect[0], within[0]), Math.max(rect[1], within[1]), Math.min(rect[2], within[2]), Math.min(rect[3], within[3])] : rect
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const [px, pz] = this.metres(i, j), k = j * this.n + i, a = Math.atan2(pz - z, px - x), far = Math.hypot(px - x, pz - z) / r + 0.13 * Math.sin(a * 3 + x * 1.7 + z) + 0.09 * Math.sin(a * 5 + z * 2.3)
            this._lots[k] = Math.max(this._lots[k], much * (1 - smooth(0.35, 1.25, far)))
            this.worn(k)
        }
        return rect
    }
    /** A yard: trodden earth over a lot, a little worn at its edge. Which samples it changed; `within`: only those of these. (Whoever asks for it sends them on) */
    yard(x: number, z: number, wide: number, deep: number, much = 235, /** its edge is a line, not worn */ even = false, within?: Rect): Rect {
        const rect = this.rect(x - wide / 2 - 0.6, z - deep / 2 - 0.6, x + wide / 2 + 0.6, z + deep / 2 + 0.6), {n} = this, half = this.land.like.size / 2, [i0, j0, i1, j1] = within ? [Math.max(rect[0], within[0]), Math.max(rect[1], within[1]), Math.min(rect[2], within[2]), Math.min(rect[3], within[3])] : rect
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const k = j * n + i, px = i / Land.FINE - half, pz = j / Land.FINE - half, out = Math.max(Math.abs(px - x) - wide / 2, Math.abs(pz - z) - deep / 2) + (even ? 0 : 0.35 * Math.sin(px * 1.9 + pz * 0.7) * Math.sin(pz * 2.3 - px * 0.6))
            this._lots[k] = Math.max(this._lots[k], much * (1 - (even ? smooth(0.1, 0.4, out) : smooth(-0.7, 0.25, out))))
            this.worn(k)
        }
        return rect
    }
    /** no lot lies there any more (those beside it are laid again: `yard` with `within`) */
    unyard(rect: Rect) { for (let j = rect[1]; j <= rect[3]; j++) for (let i = rect[0]; i <= rect[2]; i++) { const k = j * this.n + i; this._lots[k] = 0; this.worn(k) } }
    /** An acre: ripe corn over so much of the land, on turned earth. What was there, to be put back by `fallow` */
    acre(x: number, z: number, wide: number, deep: number): {rect: Rect, was: Uint8Array} {
        this._sows()
        const rect = this.rect(x - wide / 2 - 1, z - deep / 2 - 1, x + wide / 2 + 1, z + deep / 2 + 1), {n} = this, w = rect[2] - rect[0] + 1, was = new Uint8Array(w * (rect[3] - rect[1] + 1) * 4), half = this.land.like.size / 2
        for (let j = rect[1]; j <= rect[3]; j++) for (let i = rect[0]; i <= rect[2]; i++) {
            const k = (j * n + i) * 4, o = ((j - rect[1]) * w + i - rect[0]) * 4, out = Math.max(Math.abs(i / Land.FINE - half - x) - wide / 2, Math.abs(j / Land.FINE - half - z) - deep / 2), in_ = 255 * Math.min(1, Math.max(0, 0.5 - out))
            for (let c = 0; c < 4; c++) was[o + c] = this.sown[k + c]
            if (in_ <= this.sown[k]) continue
            this.sown[k] = in_
            this.sown[k + 1] = 255
            this.sown[k + 2] = 0
        }
        return {rect, was}
    }
    fallow({rect, was}: {rect: Rect, was: Uint8Array}) {
        if (!this._fields) return
        const w = rect[2] - rect[0] + 1
        for (let j = rect[1]; j <= rect[3]; j++) this.sown.set(was.subarray((j - rect[1]) * w * 4, (j - rect[1] + 1) * w * 4), (j * this.n + rect[0]) * 4)
    }
    /** how high the water stands at a place (null: it is dry) */
    waterAt(x: number, z: number): number | null {
        if (!this.wet) return null
        const [i, j] = this.rect(x, z, x, z), k = j * this.n + i, high = DataUtils.fromHalfFloat(this._levels[k])
        return high > -90 && this.land.samples[k * 2] < high - 0.02 ? high : null
    }
    /** a sheet of water over a square: wherever the land lies lower, or hardly higher */
    flood(x: number, z: number, side: number, high: number) {
        const [i0, j0, i1, j1] = this.rect(x - side / 2, z - side / 2, x + side / 2, z + side / 2), h = this.land.samples
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * this.n + i; if (h[k * 2] < high + 0.5) this.level(k, high) }
        this.levels.needsUpdate = true
    }

    /** a rock stands in the water there, so wide (its half, metres) */
    rock(x: number, z: number, half: number) {
        const [i0, j0, i1, j1] = this.rect(x - half - 0.8, z - half - 0.8, x + half + 0.8, z + half + 0.8), s = this.land.like.size / 2
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(i / Land.FINE - s - x, j / Land.FINE - s - z) - half, k = (j * this.n + i) * 4 + 3; this.data[k] = Math.max(this.data[k], 255 * Math.max(0, Math.min(1, 1 - d / 0.7))) }
        this.map.needsUpdate = true
    }

    /** the places a brush touches along a stroke: every so often, by its width */
    static dabs({at, wide}: Stroke): [number, number][] {
        const out: [number, number][] = [[at[0], at[1]]], every = Math.max(0.25, wide / 5)
        let [x, z] = out[0]
        for (let k = 2; k < at.length; k += 2) {
            for (let d = Math.hypot(at[k] - x, at[k + 1] - z); d >= every; d = Math.hypot(at[k] - x, at[k + 1] - z)) { x += (at[k] - x) / d * every; z += (at[k + 1] - z) / d * every; out.push([x, z]) }
        }
        return out
    }

    /** what has had its time is ripe for good (before its ticks come round again); whether any is still growing */
    ripen(tick: number): boolean {
        let some = false, more = false
        for (let k = 1; k < this.sown.length; k += 4) if (this.sown[k - 1] > 127 && this.sown[k] < 128) { if ((tick - this.sown[k] + 128) % 128 * TICK > RIPE + 1) { this.sown[k] = 255; some = true } else more = true }
        if (some) this.crops.needsUpdate = true
        return more
    }
    /** whether anything is sown on a square, by its corner */
    anyCrop(x: number, z: number, side: number): boolean {
        if (!this._fields) return false
        const [i0, j0, i1, j1] = this.rect(x, z, x + side, z + side)
        for (let j = j0; j <= j1; j += 2) for (let i = i0; i <= i1; i += 2) if (this.sown[(j * this.n + i) * 4] > 100) return true
        return false
    }

    /** the water that is there now has been there long */
    settle() { let some = false; for (let k = 1; k < this.data.length; k += 4) if (this.data[k]) { this.data[k] = 0; some = true } if (some) this.map.needsUpdate = true }
}
