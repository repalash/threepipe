import {Feature, FeatureKind, KnotCurve, roughness, TrackProfile} from './profile.js'

/** Seeded PRNG (mulberry32), [0, 1). */
export function rng(seed: number) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t, 0, 1)
const DEG = Math.PI / 180

/**
 * How hard the track is at a distance from the start, after Hill Climb Racing's countryside: gentle rolling hills
 * first, then longer and steeper hills, bumps, kickers, and chasms to jump from about 1.2 km on.
 */
export interface Difficulty {
    /** Steepest slope a hill may reach, degrees. */
    maxSlope: number
    /** Hill height range, metres. */
    amp: [number, number]
    /** Hill length range, metres. */
    len: [number, number]
    /** Weights of the feature kinds. */
    weights: Partial<Record<FeatureKind, number>>
    /** Roughness amplitude on top of the knots, metres. */
    rough: number
}

export function difficultyAt(d: number): Difficulty {
    const t1 = clamp(d / 1000, 0, 1) // first kilometre
    const t2 = clamp((d - 1000) / 3000, 0, 1) // 1 to 4 km
    return {
        maxSlope: lerp(16, 30, t1) + lerp(0, 10, t2),
        amp: [lerp(1.5, 3, t1) + 2 * t2, lerp(4, 10, t1) + 8 * t2],
        len: [lerp(34, 26, t1), lerp(70, 70, t1) + 30 * t2],
        weights: {
            hill: 5,
            climb: d > 250 ? 1.5 + 2 * t2 : 0,
            descent: d > 250 ? 1 + t2 : 0,
            bumps: d > 150 ? 1 + t1 : 0,
            jump: d > 400 ? 0.8 + 1.5 * t2 : 0,
            chasm: d > 1200 ? 0.6 + 1.6 * t2 : 0,
            flat: 0.6,
        },
        rough: lerp(0.08, 0.25, t1) + 0.2 * t2,
    }
}

/**
 * A biome's track character: the slopes, the hill heights and the roughness scaled, the feature mix re-weighted
 * (multipliers of the default weights), the share of chasms that get a plank bridge.
 */
export interface TrackCharacter {
    slope?: number
    amp?: number
    rough?: number
    weights?: Partial<Record<FeatureKind, number>>
    bridges?: number
    /** Features placed in order (repeating) instead of picked by weight: a track made in the editor. */
    sequence?: FeatureKind[]
}

function withCharacter(D: Difficulty, c: TrackCharacter): Difficulty {
    if (!c.slope && !c.amp && !c.rough && !c.weights) return D
    const w = {...D.weights}
    for (const [k, v] of Object.entries(c.weights ?? {})) (w as any)[k] = ((w as any)[k] ?? 0) * (v as number)
    return {
        ...D,
        maxSlope: D.maxSlope * (c.slope ?? 1),
        amp: [D.amp[0] * (c.amp ?? 1), D.amp[1] * (c.amp ?? 1)],
        rough: D.rough * (c.rough ?? 1),
        weights: w,
    }
}

/**
 * The infinite track: features appended in order as the car needs them, each one a few knots, all from one seed,
 * so a seed always gives the same track (and the best distance means the same thing).
 */
export class ProceduralProfile implements TrackProfile {
    readonly curve = new KnotCurve()
    readonly startX = 0
    private readonly _rand: () => number
    private readonly _rough: (x: number, amp: number) => number
    private readonly _features: Feature[] = []
    private _y = 0
    private _x = 0
    private _e = {y: 0, dy: 0}
    /** Features placed from the character's sequence so far. */
    private _placed = 0

    constructor(readonly seed = 1, readonly character: TrackCharacter = {}) {
        this._rand = rng(seed)
        this._rough = roughness(seed)
        // a wall behind the start, then a flat run-up
        this.curve.push({x: -60, y: 14})
        this.curve.push({x: -44, y: 3.5, sharp: true})
        this.curve.push({x: -40, y: 0})
        this.curve.push({x: 25, y: 0})
        this._features.push({kind: 'start', x0: -60, x1: 25})
        this._x = 25
        this._y = 0
    }

    /** Make sure knots exist up to x. */
    ensure(x: number) {
        while (this.curve.endX < x + 60) this._next()
    }

    private _r(a: number, b: number) {
        return a + (b - a) * this._rand()
    }

    private _pick(w: Partial<Record<FeatureKind, number>>): FeatureKind {
        const entries = Object.entries(w).filter(([, v]) => (v ?? 0) > 0) as [FeatureKind, number][]
        let s = entries.reduce((a, [, v]) => a + v, 0) * this._rand()
        for (const [k, v] of entries) if ((s -= v) <= 0) return k
        return entries[0][0]
    }

    private _knot(dx: number, dy: number, sharp = false) {
        this._x += dx
        this._y += dy
        this.curve.push({x: this._x, y: this._y, sharp})
    }

    /** A height change over a length, limited to the slope (the average slope is kept well under the peak). */
    private _rise(len: number, want: number, maxSlope: number) {
        const lim = Math.tan(maxSlope * DEG) * len * 0.62
        return clamp(want, -lim, lim)
    }

    private _next() {
        const d = this._x
        const D = withCharacter(difficultyAt(d), this.character)
        // drift: stay within a band so the track does not climb into the sky for ever (and the far scenery fits)
        const bias = clamp(-this._y / 60, -0.6, 0.6)
        const seq = this.character.sequence
        const kind = seq?.length ? seq[this._placed++ % seq.length] : this._pick(D.weights)
        const x0 = this._x
        switch (kind) {
        case 'hill': {
            const L = this._r(D.len[0], D.len[1])
            const A = this._r(D.amp[0], D.amp[1]) * (this._rand() < 0.5 + bias * 0.5 ? 1 : -1)
            const up = this._rise(L / 2, A, D.maxSlope)
            this._knot(L / 2, up)
            this._knot(L / 2, -up * this._r(0.6, 1.25) + bias * 3)
            break
        }
        case 'climb': {
            // a long climb in steps of growing steepness, the top of each a short easing
            const n = 2 + Math.floor(this._rand() * 3)
            for (let i = 0; i < n; i++) {
                const L = this._r(14, 26)
                this._knot(L, this._rise(L, Math.tan(this._r(0.65, 1) * D.maxSlope * DEG) * L, D.maxSlope))
                this._knot(this._r(4, 8), this._r(0, 0.5))
            }
            break
        }
        case 'descent': {
            const n = 2 + Math.floor(this._rand() * 2)
            for (let i = 0; i < n; i++) {
                const L = this._r(14, 24)
                this._knot(L, -this._rise(L, Math.tan(this._r(0.6, 1) * D.maxSlope * DEG) * L, D.maxSlope))
                this._knot(this._r(3, 7), -this._r(0, 0.4))
            }
            break
        }
        case 'bumps': {
            const n = 3 + Math.floor(this._rand() * 4)
            const a = this._r(0.3, 0.55 + D.rough * 2)
            for (let i = 0; i < n; i++) {
                this._knot(this._r(1.8, 2.8), a)
                this._knot(this._r(1.8, 2.8), -a)
            }
            this._knot(6, 0)
            break
        }
        case 'jump': {
            // run-up, a kicker with a sharp lip, a drop onto a down-slope landing
            this._knot(this._r(12, 20), this._r(-0.5, 0.5))
            const h = this._r(1.2, 2.2 + 1.5 * clamp((d - 400) / 2000, 0, 1))
            const kl = h / Math.tan(this._r(22, 30) * DEG)
            this._knot(kl * 0.45, h * 0.25)
            this._knot(kl * 0.55, h * 0.75, true)
            const drop = this._r(2.5, 5)
            this._knot(this._r(1.2, 2.5), -0.3, true)
            this._knot(this._r(10, 16), -drop)
            this._knot(this._r(8, 12), -this._r(0, 0.8))
            break
        }
        case 'chasm': {
            if (d > 500 && this._rand() < (this.character.bridges ?? 0.4)) {
                // a ravine with a plank bridge (physics/bridge.ts): a run-up, two lips at about the same height
                this._knot(this._r(12, 18), this._r(-0.4, 0.4), true)
                const lip = this._x, lipY = this._y, w = this._r(9, 15), depth = this._r(7, 10)
                this._knot(0.6, -depth, true)
                this._knot(w - 1.2, this._r(-0.4, 0.4), true)
                this._knot(0.6, lipY + this._r(-0.3, 0.3) - this._y, true)
                const far = this._x
                this._knot(this._r(8, 14), this._r(-0.5, 0.5))
                this._features.push({kind: 'chasm', x0: lip - 2, x1: far + 2}, {kind: 'bridge', x0: lip, x1: far})
                return
            }
            // a kicker and a gap with a pit too deep to drive out of; the far lip a little lower
            this._knot(this._r(18, 26), this._r(-0.5, 0.3))
            const h = this._r(1.5, 2.5)
            const kl = h / Math.tan(this._r(20, 26) * DEG)
            this._knot(kl * 0.45, h * 0.25)
            this._knot(kl * 0.55, h * 0.75, true)
            const lip = this._y
            const w = this._r(5, 8 + 6 * clamp((d - 1200) / 3000, 0, 1))
            const depth = this._r(9, 13)
            this._knot(0.6, -0.15, true)
            this._knot(0.5, -depth, true)
            this._knot(w, this._r(-0.3, 0.3), true)
            // up the far wall to the far lip, a little below the take-off
            this._knot(0.5, lip - this._r(0.5, 2.0) - this._y, true)
            this._knot(0.8, -0.1, true)
            this._knot(this._r(10, 16), -this._r(0.5, 2))
            break
        }
        case 'flat':
        default:
            this._knot(this._r(15, 30), this._r(-0.6, 0.6))
            break
        }
        this._features.push({kind, x0, x1: this._x})
    }

    height(x: number) {
        this.ensure(x)
        return this.curve.eval(x, this._e).y + this._detail(x)
    }

    slope(x: number) {
        const e = 0.05
        return (this.height(x + e) - this.height(x - e)) / (2 * e)
    }

    /** Roughness, off near sharp knots (a lip stays a lip) and on the start. */
    private _detail(x: number) {
        if (x < 20) return 0
        const D = difficultyAt(x)
        return this._rough(x, D.rough)
    }

    corners(x0: number, x1: number) {
        this.ensure(x1)
        return this.curve.corners(x0, x1)
    }

    features(x0: number, x1: number) {
        this.ensure(x1)
        return this._features.filter(f => f.x1 >= x0 && f.x0 <= x1)
    }
}
