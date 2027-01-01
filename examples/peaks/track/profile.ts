/**
 * The drivable profile: a height y(x) in metres, x to the right, y up. It is a chain of knots joined by cubic
 * Hermite segments. A smooth knot gets a Fritsch-Carlson tangent (no overshoot between knots, so a hill never
 * grows a dip at its foot); a sharp knot keeps a separate tangent on each side (the lip of a kicker, the edge of a
 * chasm). Fixed levels and the procedural generator write the same knots, so physics and rendering read one
 * function.
 */

export interface Knot {
    x: number
    y: number
    /** A corner: the curve keeps the slope of each neighbouring secant on its side. */
    sharp?: boolean
}

/**
 * What a stretch of track is, for scenery and items (no coins over a chasm). A `bridge` is a plank bridge from the
 * lip at x0 to the lip at x1 (physics/bridge.ts); it lies inside a `chasm` feature that keeps the scenery out.
 */
export type FeatureKind = 'mud' | 'start' | 'flat' | 'hill' | 'climb' | 'descent' | 'bumps' | 'jump' | 'chasm' | 'bridge' | 'finish'

export interface Feature {
    kind: FeatureKind
    x0: number
    x1: number
}

/** A log that carries the car over a gap: its top from knot to knot. Its ends lie on the ground, or end in the air (a ramp). */
export interface LogSpec {
    pts: [number, number][]
    /** Half its width, metres. */
    r: number
    /** The far end is broken off in the air: a ramp. */
    ramp?: boolean
}

/** A root or a step across the track: a bump the wheels climb. */
export interface RootSpec {
    x: number
    /** Height over the ground, metres, and half the width of the bump along the track. */
    h: number
    w?: number
    kind?: 'root' | 'step'
}

/** Water: a stream across the track (it runs toward the camera in the channel between x0 and x1), or a puddle. */
export interface WaterSpec {
    kind: 'stream' | 'puddle'
    x0: number
    x1: number
    /** Depth at the deepest point of the track's line, metres. */
    depth: number
    /** Puddle: half its width across the track. */
    wide?: number
}

/** A model placed by hand: what it is, where (z toward the camera), turned by yaw, scaled. */
export interface PlaceSpec {
    what: string
    x: number
    z: number
    yaw?: number
    scale?: number
    /** Metres over the ground. */
    up?: number
    /** Level, clear ground around it, at the track's height: metres. */
    pad?: number
}

/** The camera along a stretch of a level: metres of track across the screen, pitch in degrees, blur of the background (0..1). */
export interface ViewSpec {x: number, width: number, pitch?: number, far?: number}

/** A log's top as a curve. */
export class Log {
    readonly curve = new KnotCurve()
    readonly x0: number
    readonly x1: number
    constructor(readonly spec: LogSpec) {
        for (const [x, y] of spec.pts) this.curve.push({x, y})
        this.x0 = spec.pts[0][0]
        this.x1 = spec.pts[spec.pts.length - 1][0]
    }
    y(x: number) { return this.curve.eval(Math.min(this.x1, Math.max(this.x0, x)), _e).y }
    slope(x: number) { return this.curve.eval(Math.min(this.x1 - 0.01, Math.max(this.x0 + 0.01, x)), _e).dy }
}

export interface TrackProfile {
    /** Height of the drivable surface. */
    height(x: number): number
    /** What the car drives on at x: a log where there is one, else the ground (height). */
    deck?(x: number): number
    readonly logs?: Log[]
    readonly roots?: RootSpec[]
    readonly water?: WaterSpec[]
    readonly places?: PlaceSpec[]
    readonly views?: ViewSpec[]
    /** Slope dy/dx. */
    slope(x: number): number
    /** The x positions where the curve has a corner, between x0 and x1 (chain vertices must include them). */
    corners(x0: number, x1: number): number[]
    /** The features that overlap [x0, x1]. */
    features(x0: number, x1: number): Feature[]
    /** Where the car starts. */
    readonly startX: number
    /** Finish line, for fixed levels. */
    readonly finishX?: number
    /** The track ends here (fixed levels): a wall stops the car. */
    readonly endX?: number
}

/** Knots with tangents, appendable (the procedural generator adds knots ahead of the car). */
export class KnotCurve {
    readonly knots: Knot[] = []
    // tangents left (arriving) and right (leaving) of each knot; NaN = not computed yet
    private _tl: number[] = []
    private _tr: number[] = []
    private _last = 0

    push(k: Knot) {
        const n = this.knots.length
        if (n && k.x <= this.knots[n - 1].x + 1e-6) throw new Error(`knots must increase in x: ${k.x} after ${this.knots[n - 1].x}`)
        this.knots.push(k)
        this._tl.push(NaN)
        this._tr.push(NaN)
        // the tangents of the previous knot depend on this one
        if (n >= 1) this._tangent(n - 1)
    }

    get endX() {
        return this.knots.length ? this.knots[this.knots.length - 1].x : -Infinity
    }

    private _secant(i: number) {
        const a = this.knots[i], b = this.knots[i + 1]
        return (b.y - a.y) / (b.x - a.x)
    }

    private _tangent(i: number) {
        const k = this.knots, n = k.length
        const dl = i > 0 ? this._secant(i - 1) : NaN
        const dr = i < n - 1 ? this._secant(i) : NaN
        if (k[i].sharp || isNaN(dl) || isNaN(dr)) {
            this._tl[i] = isNaN(dl) ? dr : dl
            this._tr[i] = isNaN(dr) ? dl : dr
            if (k[i].sharp) return
            // an end knot: one-sided
            this._tl[i] = this._tr[i] = isNaN(dl) ? dr : isNaN(dr) ? dl : 0
            return
        }
        let m = 0
        if (dl * dr > 0) {
            // Fritsch-Carlson: weighted harmonic mean of the secants keeps the segment monotone
            const hl = k[i].x - k[i - 1].x, hr = k[i + 1].x - k[i].x
            const w1 = 2 * hr + hl, w2 = hr + 2 * hl
            m = (w1 + w2) / (w1 / dl + w2 / dr)
        }
        this._tl[i] = this._tr[i] = m
    }

    private _seg(x: number) {
        const k = this.knots
        const n = k.length
        if (n < 2) return -1
        if (x <= k[0].x) return 0
        if (x >= k[n - 1].x) return n - 2
        // last segment cache, then binary search
        const i = Math.min(this._last, n - 2)
        if (x >= k[i].x && x <= k[i + 1].x) return i
        if (i + 1 < n - 1 && x >= k[i + 1].x && x <= k[i + 2].x) return (this._last = i + 1)
        let lo = 0, hi = n - 2
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1
            if (k[mid].x <= x) lo = mid
            else hi = mid - 1
        }
        return (this._last = lo)
    }

    /** Height and slope at x (clamped flat beyond the ends). */
    eval(x: number, out = {y: 0, dy: 0}) {
        const i = this._seg(x)
        const k = this.knots
        if (i < 0) { out.y = 0; out.dy = 0; return out }
        const a = k[i], b = k[i + 1]
        if (x <= k[0].x && i === 0) { out.y = a.y; out.dy = 0; return out }
        if (x >= b.x && i === k.length - 2) { out.y = b.y; out.dy = 0; return out }
        const h = b.x - a.x, t = (x - a.x) / h
        const m0 = this._tr[i], m1 = isNaN(this._tl[i + 1]) ? this._secant(i) : this._tl[i + 1]
        const t2 = t * t, t3 = t2 * t
        out.y = (2 * t3 - 3 * t2 + 1) * a.y + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * b.y + (t3 - t2) * h * m1
        out.dy = ((6 * t2 - 6 * t) * a.y + (3 * t2 - 4 * t + 1) * h * m0 + (-6 * t2 + 6 * t) * b.y + (3 * t2 - 2 * t) * h * m1) / h
        return out
    }

    corners(x0: number, x1: number) {
        const out: number[] = []
        for (const k of this.knots) if (k.sharp && k.x >= x0 && k.x <= x1) out.push(k.x)
        return out
    }
}

/**
 * Small-scale roughness on top of the knots: a few octaves of smooth value noise, amplitude in metres. Wavelengths
 * stay above 3 m so the 0.5 m chain resolves them.
 */
export function roughness(seed: number) {
    const hash = (i: number) => {
        let h = (i * 374761393 + seed * 668265263) | 0
        h = (h ^ (h >>> 13)) * 1274126177
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296
    }
    const noise = (x: number) => {
        const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f)
        return hash(i) * (1 - u) + hash(i + 1) * u - 0.5
    }
    return (x: number, amp: number) => amp * (noise(x / 9) + 0.5 * noise(x / 4.3 + 17))
}

const _e = {y: 0, dy: 0}

/** A hand-authored level: knots, a start and a finish. */
export class FixedProfile implements TrackProfile {
    readonly curve = new KnotCurve()
    readonly startX: number
    readonly finishX: number
    readonly endX: number
    private readonly _features: Feature[]
    readonly logs: Log[]
    readonly roots: RootSpec[]
    readonly water: WaterSpec[]
    readonly places: PlaceSpec[]
    readonly views: ViewSpec[]

    constructor(o: {views?: ViewSpec[], knots: Knot[], startX: number, finishX: number, features?: Feature[], logs?: LogSpec[], roots?: RootSpec[], water?: WaterSpec[], places?: PlaceSpec[]}) {
        this.logs = (o.logs ?? []).map(l => new Log(l))
        this.roots = [...o.roots ?? []].sort((a, b) => a.x - b.x)
        this.water = o.water ?? []
        this.places = o.places ?? []
        this.views = o.views ?? []
        for (const k of o.knots) this.curve.push(k)
        this.startX = o.startX
        this.finishX = o.finishX
        this.endX = this.curve.endX
        this._features = o.features ?? []
    }

    /** The roots' bumps at x: height and slope. */
    private _bump(x: number) {
        let y = 0, dy = 0
        for (const r of this.roots) {
            const w = r.w ?? 0.42, d = (x - r.x) / w
            if (Math.abs(d) > 2.6) continue
            const e = r.h * Math.exp(-d * d)
            y += e
            dy -= 2 * d / w * e
        }
        return {y, dy}
    }

    height(x: number) { return this.curve.eval(x, _e).y + (this.roots.length ? this._bump(x).y : 0) }
    slope(x: number) { return this.curve.eval(x, _e).dy + (this.roots.length ? this._bump(x).dy : 0) }
    deck(x: number) {
        let y = this.height(x)
        for (const l of this.logs) if (x >= l.x0 && x <= l.x1) y = Math.max(y, l.y(x))
        return y
    }
    corners(x0: number, x1: number) {
        const out = this.curve.corners(x0, x1)
        if (!this.roots.length) return out
        // the ground's samples are 0.5 m apart: a root needs its own
        for (const r of this.roots) for (const k of [-1.6, -0.9, -0.45, 0, 0.45, 0.9, 1.6]) {
            const x = r.x + k * (r.w ?? 0.42)
            if (x >= x0 && x <= x1) out.push(x)
        }
        out.sort((a, b) => a - b)
        return out.filter((x, i) => !i || x - out[i - 1] > 0.02)
    }
    features(x0: number, x1: number) { return this._features.filter(f => f.x1 >= x0 && f.x0 <= x1) }
}

const levels = new WeakMap<WaterSpec, number>()
/** Height of a body of water on the track's line: its depth over the lowest ground there. */
export function waterLevel(profile: TrackProfile, w: WaterSpec) {
    let y = levels.get(w)
    if (y === undefined) {
        y = Infinity
        for (let x = w.x0; x <= w.x1; x += 0.25) y = Math.min(y, profile.height(x))
        levels.set(w, y += w.depth)
    }
    return y
}

/** The water of the stream at x, or -Infinity. */
export function streamLevel(profile: TrackProfile, x: number) {
    for (const w of profile.water ?? []) if (w.kind === 'stream' && x > w.x0 && x < w.x1) return waterLevel(profile, w)
    return -Infinity
}
