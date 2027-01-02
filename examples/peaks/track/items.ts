import type {TrackProfile} from './profile.js'
import {rng} from './procedural.js'

/** Hill Climb Racing's coin values. */
export type CoinValue = 5 | 25 | 100 | 500

export interface Coin {
    id: number
    x: number
    y: number
    value: CoinValue
    taken: boolean
    /** Time it was taken (for the pick-up animation). */
    takenAt?: number
}

export interface FuelCan {
    id: number
    x: number
    y: number
    taken: boolean
    takenAt?: number
}

/** Coins, fuel cans and checkpoints along a track, generated or placed as the car needs them. */
export interface TrackItems {
    /** Make items exist up to x. */
    ensure(x: number): void
    readonly coins: Coin[]
    readonly fuel: FuelCan[]
    readonly checkpoints: number[]
}

/** Placed items of a fixed level. Coins in rows: {x, n, value, rows?, dy?, spacing?}. */
export interface CoinRow {
    x: number
    n: number
    value: CoinValue
    rows?: number
    /** Height of the lowest row above the ground. */
    dy?: number
    spacing?: number
    /** Coins follow a parabola of this height across the row (an arc over a jump). */
    arc?: number
}

const COIN_DY = 1.0
const COIN_SPACING = 0.9
const ROW_SPACING = 0.85

function placeRow(profile: TrackProfile, r: CoinRow, out: Coin[], nextId: () => number) {
    const sp = r.spacing ?? COIN_SPACING
    for (let i = 0; i < r.n; i++) {
        const x = r.x + i * sp
        const t = r.n > 1 ? i / (r.n - 1) : 0.5
        const arc = (r.arc ?? 0) * 4 * t * (1 - t)
        // follow the ground, but never dip into it between samples (the max of a few heights)
        const deck = (at: number) => profile.deck?.(at) ?? profile.height(at)
        const g = Math.max(deck(x - 0.3), deck(x), deck(x + 0.3))
        for (let k = 0; k < (r.rows ?? 1); k++) out.push({id: nextId(), x, y: g + (r.dy ?? COIN_DY) + k * ROW_SPACING + arc, value: r.value, taken: false})
    }
}

export class FixedItems implements TrackItems {
    readonly coins: Coin[] = []
    readonly fuel: FuelCan[] = []
    readonly checkpoints: number[]
    constructor(profile: TrackProfile, o: {coins: CoinRow[], fuel: number[], checkpoints?: number[]}) {
        let id = 0
        const next = () => id++
        for (const r of o.coins) placeRow(profile, r, this.coins, next)
        for (const x of o.fuel) this.fuel.push({id: next(), x, y: profile.deck?.(x) ?? profile.height(x), taken: false})
        this.checkpoints = o.checkpoints ?? []
    }
    ensure() {}
}

/**
 * Coin value mix by distance (mechanics spec 4.4): fives first, 25s from 250 m, 100s from 600 m, mostly 100s past
 * 1.2 km; a row of 500s every ~400 m is placed separately.
 */
export function coinValueAt(d: number, r: number): CoinValue {
    if (d < 250) return 5
    if (d < 600) return r < 0.6 ? 5 : 25
    if (d < 1200) return r < 0.55 ? 25 : 100
    return r < 0.15 ? 25 : 100
}

/** Fuel can spacing (spec 4.3): 90 m to 1.2 km, then 30 m more every 600 m, up to 300 m. */
export const fuelSpacing = (x: number) => Math.min(300, 90 + 30 * Math.max(0, Math.floor((x - 1200) / 600) + (x >= 1200 ? 1 : 0)))

/**
 * Items of an endless stage, as in Hill Climb Racing: a coin cluster every ~30 m (a line of 5 to 9 following the
 * ground 0.8 m up; an arc through the air after a kicker; a 2 x 7 jackpot grid now and then), a row of 500s every
 * ~400 m from ~350 m on, and fuel cans 90 m apart, growing further apart after 1.2 km. Never over a chasm.
 */
export class ProceduralItems implements TrackItems {
    readonly coins: Coin[] = []
    readonly fuel: FuelCan[] = []
    readonly checkpoints: number[] = []
    private _coinX = 40
    private _bigX = 350
    private _fuelX = 90
    private _id = 0
    private readonly _rand: () => number

    constructor(readonly profile: TrackProfile, seed = 1) {
        this._rand = rng(seed * 7919 + 13)
    }

    /** Over a chasm or a kicker's drop, move on to where the ground is driveable. */
    private _clear(x: number, len: number) {
        for (let k = 0; k < 40; k++) {
            const bad = this.profile.features(x - 2, x + len + 2).find(f => f.kind === 'chasm' || f.kind === 'jump')
            if (!bad) return x
            x = bad.x1 + 4
        }
        return x
    }

    ensure(x: number) {
        const p = this.profile
        const r = this._rand
        const next = () => this._id++
        while (this._coinX < x + 150) {
            const jump = p.features(this._coinX, this._coinX + 10).find(f => f.kind === 'jump')
            if (jump && r() < 0.8) {
                // an arc of coins through the air after the lip
                const lip = p.corners(jump.x0, jump.x1)[0] ?? jump.x0 + 20
                placeRow(p, {x: lip + 1.5, n: 7, value: coinValueAt(lip, r()), dy: 1.4, arc: 1.5, spacing: 1.2}, this.coins, next)
                this._coinX = jump.x1 + 20 + r() * 15
                continue
            }
            const big = this._coinX >= this._bigX
            const n = big ? 7 : 5 + Math.floor(r() * 5)
            const rows = big ? (r() < 0.3 ? 2 : 1) : r() < 0.1 ? 2 : 1
            const value = big ? 500 : coinValueAt(this._coinX, r())
            const len = n * COIN_SPACING
            const at = this._clear(this._coinX, len)
            placeRow(p, {x: at, n, value, rows, dy: 0.8}, this.coins, next)
            if (big) this._bigX = at + 330 + r() * 140
            this._coinX = at + len + 20 + r() * 14
        }
        while (this._fuelX < x + 200) {
            const at = this._clear(this._fuelX, 2)
            this.fuel.push({id: this._id++, x: at, y: p.height(at), taken: false})
            this._fuelX = at + fuelSpacing(at)
        }
    }
}
