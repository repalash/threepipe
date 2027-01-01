import {Land} from './land.js'
import type {GroundState, Rect} from './state.js'

// Where people really walk the grass gets short, then thin, then there is trodden earth; where nobody walks any more it grows back,
// slowly. It is written into the ground's state (state.ts: how worn a place is), step by step, as they are taken; the state keeps what
// feet did apart from what was painted and from the lots, and shows the most worn of them.
// The land is looked after in tiles of 8 metres: only those that somebody has walked on cost anything.

const FINE = Land.FINE
/** samples a side of a tile (a quarter of a metre each) */
const TILE = 32
/** no feet wear deeper than this (of 255; from 160 on it is bare earth) */
const MOST = 232
/** how much grows back a second, in summer: bare earth is grown over in 25 minutes */
export const GROWS = 0.05
/** a step's reach (metres): its foot, and what the next one beside it does */
const REACH = 0.42
/** what lies there keeps feet off the ground: paving, a yard */
const PAVED = 200

export class Tread {
    /** which tiles were walked on, and when each was last seen to */
    private _tiles = new Map<number, number>()
    /** those to be sent to the graphics card */
    private _due = new Set<number>()
    /** samples that turned bare, or green again, since what grows there was last asked: by tile */
    private _turned = new Map<number, number>()
    private _n: number
    private _time = 0
    private _dither = 0.5

    constructor(readonly state: GroundState) { this._n = Math.ceil(state.n / TILE); this.all() }
    /** all tiles with something in them (it was put there from a save) */
    all() { this._tiles.clear(); const {n, feet} = this.state; for (let k = 0; k < feet.length; k++) if (feet[k]) { this.state.worn(k); this._tiles.set(Math.floor(Math.floor(k / n) / TILE) * this._n + Math.floor(k % n / TILE), this._time) } }

    private _rect(t: number): Rect { const n = this.state.n, i = t % this._n * TILE, j = Math.floor(t / this._n) * TILE; return [i, j, Math.min(n - 1, i + TILE - 1), Math.min(n - 1, j + TILE - 1)] }
    /** A foot was set down there (`much`: what it does to the grass, of 255; some feet are heavier), on ground that can wear */
    step(x: number, z: number, much = 4, reach = REACH) {
        const {state: s} = this, half = s.land.like.size / 2, [i0, j0, i1, j1] = s.rect(x - reach, z - reach, x + reach, z + reach)
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const k = j * s.n + i, far = Math.hypot(i / FINE - half - x, j / FINE - half - z) / reach
            if (far >= 1 || s.painted(k) >= PAVED) continue
            // (the longer it is walked on the less is left to wear; the part of one that does not count yet counts now and then)
            const was = s.feet[k], by = much * (1 - far * far) * (1 - was / 320)
            this._dither = (this._dither + 0.618034) % 1
            const now = Math.min(Math.max(was, MOST), was + Math.floor(by + this._dither))
            if (now === was) continue
            s.feet[k] = now
            s.worn(k)
            const t = Math.floor(j / TILE) * this._n + Math.floor(i / TILE)
            if (!this._tiles.has(t)) this._tiles.set(t, this._time)
            this._due.add(t)
            if (was < 60 !== now < 60) this._turned.set(t, (this._turned.get(t) ?? 0) + 1)
        }
    }
    /** So many seconds passed (`grows`: how well it grows now: 0 in winter, 1 in summer). One tile at a time is seen to */
    grow(dt: number, grows: number) {
        this._time += dt * grows
        const [first] = this._tiles
        if (!first) return
        const [t, since] = first, by = Math.floor((this._time - since) * GROWS)
        // (the one that waited longest is the first)
        this._tiles.delete(t)
        if (by < 1) { this._tiles.set(t, since); return }
        const {state: s} = this, [i0, j0, i1, j1] = this._rect(t)
        let some = false, turned = 0
        for (let j = j0; j <= j1; j++) for (let i = i0, k = j * s.n + i0; i <= i1; i++, k++) {
            const was = s.feet[k]
            if (!was) continue
            const now = s.feet[k] = Math.max(0, was - by)
            s.worn(k)
            if (now) some = true
            if (was < 60 !== now < 60) turned++
        }
        this._due.add(t)
        if (turned) this._turned.set(t, (this._turned.get(t) ?? 0) + turned)
        if (some) this._tiles.set(t, since + by / GROWS)
    }
    /** the next part that is other than what one sees (null: none) */
    next(): Rect | null { const [t] = this._due; if (t === undefined) return null; this._due.delete(t); return this._rect(t) }
    /** a tile in which so much turned bare or green that what grows on it should be asked again (null: none) */
    outgrown(least = 24): Rect | null { for (const [t, n] of this._turned) if (n >= least) { this._turned.delete(t); return this._rect(t) } return null }
    get busy() { return this._tiles.size }
}

// ── kept with a game: in sixteen steps, tile by tile, runs of the same together. (As fine as it is drawn: by half metres a narrow path came
// back as a broad stain.) A run: how worn in the upper half of a number, in the lower how many more there are; 15: the next number says how many on top
const LONGEST = 15 + 256
export function keepTread(s: GroundState): string | undefined {
    const {n, feet} = s, W = Math.ceil(n / TILE), out: number[] = [], cells = new Uint8Array(TILE * TILE)
    for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) {
        let some = false
        for (let q = 0, c = 0; q < TILE; q++) for (let p = 0; p < TILE; p++, c++) { const i = a * TILE + p, j = b * TILE + q, v = i < n && j < n ? Math.min(15, Math.round(feet[j * n + i] / 16)) : 0; cells[c] = v; if (v) some = true }
        if (!some) continue
        out.push(a, b)
        for (let k = 0; k < cells.length;) { let e = k + 1; while (e < cells.length && e - k < LONGEST && cells[e] === cells[k]) e++; const more = e - k - 1; if (more < 15) out.push(cells[k] << 4 | more); else out.push(cells[k] << 4 | 15, more - 15); k = e }
    }
    if (!out.length) return undefined
    let text = ''
    for (const v of out) text += String.fromCharCode(v)
    return btoa(text)
}
export function readTread(s: GroundState, kept?: string) {
    s.feet.fill(0)
    if (!kept) return
    const {n, feet} = s, all = Uint8Array.from(atob(kept), c => c.charCodeAt(0))
    for (let at = 0; at + 2 < all.length;) {
        const a = all[at++], b = all[at++]
        for (let k = 0; k < TILE * TILE && at < all.length;) {
            const v = all[at] >> 4, more = all[at++] & 15, end = k + 1 + (more < 15 ? more : 15 + all[at++])
            for (; k < end; k++) if (v) { const i = a * TILE + k % TILE, j = b * TILE + Math.floor(k / TILE); if (i < n && j < n) feet[j * n + i] = Math.min(MOST, v * 16) }
        }
    }
}
