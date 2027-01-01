import {EARTH, FOOT, GRASS, HOOF, Marks, SAND, SNOW, WHEEL} from './marks.js'
import {GroundState, type Rect, type Stroke, type Tool} from './state.js'
import {Tread} from './tread.js'

// What happens on the ground is remembered by it: who walks wears it (tread.ts) and leaves prints (marks.ts). Here is who does what to
// which ground, how fast each of it goes again, and the brushes that do the same by hand.

/** the brushes of feet and wheels: what they did can be taken back without making the land anew */
export const WORN: readonly Tool[] = ['wear', 'ruts', 'wipe']
/** who leaves traces: how far apart (metres), how far beside their way, what it is, and what each does to the grass */
export const GAIT = {
    foot: {every: 0.63, aside: 0.085, kind: FOOT, much: 4, reach: 0.42},
    hoof: {every: 0.46, aside: 0.13, kind: HOOF, much: 5, reach: 0.4},
    /** (light, and never the same way twice: prints, and no path) */
    deer: {every: 0.5, aside: 0.07, kind: HOOF, much: 0.4, reach: 0.25},
    wheel: {every: 0.4, aside: 0.62, kind: WHEEL, much: 7, reach: 0.3},
} as const
export type Gait = keyof typeof GAIT
/** half of how far apart a cart's wheels are */
const GAUGE = GAIT.wheel.aside
/** the weather, as far as the ground knows it: how much snow lies and how much falls, how wet it is, how well things grow (each 0 … 1) */
export interface Sky {snow: number, falls: number, wet: number, grows: number}
const TILE = 32

interface Walker {x: number, z: number, side: number, seen: number}
export class Wear {
    readonly marks: Marks
    tread!: Tread
    /** how quickly it wears and grows back, against what is meant by 1 (the item *Wearing rule*) */
    like = {wears: 1, grows: 1}
    sky: Sky = {snow: 0, falls: 0, wet: 0, grows: 1}
    private _of = ''
    private _walkers = new Map<number, Walker>()
    private _turn = 0
    constructor(size?: number) { this.marks = new Marks(size) }

    /** The land is made (again): `of` says which one it is. On the same one all that feet did is still there. Whether it is another */
    land(state: GroundState, of: string): boolean {
        const was = this.tread?.state, same = !!was && of === this._of && was.n === state.n
        if (same) { state.feet.set(was!.feet); this.marks.stay = new Map() } else { this.marks.clear(); this._walkers.clear() }
        this._of = of
        state.anew = true
        this.tread = new Tread(state)
        return !same
    }
    /** (and what was painted is painted again) */
    made(state: GroundState) { state.anew = false; this.tread.all() }

    /** which ground it is: what is pressed into it, or nothing (paving, water) */
    private _ground(x: number, z: number): number | null {
        const s = this.tread.state, [i, j] = s.rect(x, z, x, z), k = j * s.n + i, worn = s.painted(k)
        if (worn >= 200 && worn <= 216 || s.waterAt(x, z) !== null) return null
        return this.sky.snow > 0.3 ? SNOW : s.land.sand[k] > 0.3 ? SAND : Math.max(worn, s.feet[k]) > 130 ? EARTH : GRASS
    }
    /** somebody is there now: what they did since they were last seen; `id`: who */
    goes(id: number, gait: Gait, x: number, z: number) {
        const w = this._walkers.get(id), g = GAIT[gait]
        if (!w || Math.hypot(x - w.x, z - w.z) > 6) { this._walkers.set(id, {x, z, side: w?.side ?? 1, seen: this._turn}); return }
        w.seen = this._turn
        for (let far = Math.hypot(x - w.x, z - w.z); far >= g.every; far = Math.hypot(x - w.x, z - w.z)) {
            const dx = (x - w.x) / far, dz = (z - w.z) / far, turn = Math.atan2(dx, dz)
            w.x += dx * g.every
            w.z += dz * g.every
            w.side = -w.side
            for (const s of gait === 'wheel' ? [-1, 1] : [w.side]) this._set(g, w.x + dz * s * g.aside, w.z - dx * s * g.aside, gait === 'foot' ? turn + s * 0.1 : turn)
        }
    }
    private _set(g: typeof GAIT[Gait], x: number, z: number, turn: number) {
        const on = this._ground(x, z)
        if (on === null) return
        this.marks.add(g.kind, x, z, turn, on, g.kind === WHEEL ? g.every : 0)
        // (through deep snow nobody reaches the grass)
        this.tread.step(x, z, (on === SNOW ? 0.5 : 1) * g.much * this.like.wears, g.reach)
    }
    /** so many seconds of the game passed: what is not walked on goes again */
    pass(dt: number) {
        if (dt <= 0) return
        const {snow, falls, wet, grows} = this.sky
        this.marks.pass(dt, [1 / 16, 1 / (70 + 90 * wet), wet > 0.3 ? 1 / 420 : 1 / 60, snow > 0.05 ? 1 / 900 + falls / 40 : 1 / 4])
        this.tread.grow(dt, grows * this.like.grows)
        // (who was not seen any more is forgotten)
        if (++this._turn % 600 === 0) for (const [id, w] of this._walkers) if (w.seen < this._turn - 600) this._walkers.delete(id)
    }

    // ── by hand
    private _before = new WeakMap<Stroke, {tiles: Map<number, ReturnType<GroundState['steps']>>, stay: Marks['stay']}>()
    /** One touch of these brushes, from the last one to here (none: the first). Which part it changed */
    brush(s: Stroke, from: [number, number] | null, [x, z]: [number, number], keep = true): Rect | null {
        const {state} = this.tread, {wide} = s, r = s.tool === 'ruts' ? GAUGE + 0.5 : wide / 2 * 1.4, all = [from ?? [x, z], [x, z]], part = state.rect(Math.min(all[0][0], x) - r, Math.min(all[0][1], z) - r, Math.max(all[0][0], x) + r, Math.max(all[0][1], z) + r)
        if (keep) {
            let was = this._before.get(s)
            if (!was) this._before.set(s, was = {tiles: new Map(), stay: this.marks.stay})
            for (let b = Math.floor(part[1] / TILE); b <= Math.floor(part[3] / TILE); b++) for (let a = Math.floor(part[0] / TILE); a <= Math.floor(part[2] / TILE); a++) { const k = b * 4096 + a; if (!was.tiles.has(k)) was.tiles.set(k, state.steps([a * TILE, b * TILE, Math.min(state.n - 1, a * TILE + TILE - 1), Math.min(state.n - 1, b * TILE + TILE - 1)])) }
        }
        if (s.tool !== 'ruts') { state.dab(s.tool as 'wear', x, z, wide); if (s.tool === 'wipe') this.marks.wipe(x, z, wide / 2); return part }
        if (!from) return null
        const far = Math.hypot(x - from[0], z - from[1])
        if (far < 0.01) return null
        const dx = (x - from[0]) / far, dz = (z - from[1]) / far, turn = Math.atan2(dx, dz)
        for (const side of [-1, 1]) {
            const ox = dz * side * GAUGE, oz = -dx * side * GAUGE
            for (let d = 0; d < far; d += 0.22) state.dab('ruts', from[0] + dx * d + ox, from[1] + dz * d + oz, 0.6)
            this.marks.rut(x + ox, z + oz, turn, far)
        }
        return part
    }
    /** the whole stroke at once (from a save, or done again) */
    stroke(s: Stroke, keep: boolean): Rect | null {
        let last: [number, number] | null = null, all: Rect | null = null
        for (let k = 0; k < s.at.length; k += 2) {
            const p: [number, number] = [s.at[k], s.at[k + 1]], r = this.brush(s, last, p, keep)
            last = p
            if (r) all = all ? [Math.min(all[0], r[0]), Math.min(all[1], r[1]), Math.max(all[2], r[2]), Math.max(all[3], r[3])] : r
        }
        return all
    }
    /** as it was before that stroke: which parts (null: that is not known any more) */
    back(s: Stroke): Rect[] | null {
        const was = this._before.get(s)
        if (!was) return null
        for (const t of was.tiles.values()) this.tread.state.putBack(t)
        this.marks.stay = was.stay
        this.tread.all()
        return [...was.tiles.values()].map(t => t.part)
    }
}
