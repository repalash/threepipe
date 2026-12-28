import {erode} from '../field/erosion.js'
import {dunes} from '../field/sands.js'
import {TILE} from '../sim/defs.js'
import {Ground} from '../sim/map.js'
import {Rng} from '../sim/rng.js'
import {faceRot} from '../sim/world.js'
import {type Given, type Gives, type Made, made, type MadeLike} from './made.js'
import {LANDS, type LandKind, type Nature, nature, weather} from './nature.js'

// The Big land: a land that came about (nature.ts), made ready to be played on. All lands are on one map: the sea and its beach,
// meadow, woods, firs, mountains, desert. Every town begins alike: on level meadow, with the same round it as in a valley. Rivers
// can be crossed at their fords; the sea, deep water and steep rock cannot be walked on. Places are metres from the middle.

/** metres a side; how high its range stands */
export const BIG_SIZE = 600
const STEP = 4, HIGH = 46
/** level ground round a start, and how far on it eases into the land; nothing of another land that near */
const LEVEL = 33, EASE = 31, OWN = 62
/** so far apart are two towns, if there is room */
const TOWNS = 170
/** how much land drains through a river that is drawn (square metres) */
const RIVER = 15000
/** a ford every so often along a river, and how long it is (metres) */
const FORD = [46, 8] as const
/** a tile that rises more is rock nobody climbs (metres) */
const STEEP = 1.7

export interface River {/** Shares the sea surface with its other arms. */ tidal?: boolean, at: number[], /** how wide it is at its head and at its end (metres) */ wide: [number, number], /** places where one can wade through: along it, metres from its head */ fords: number[], long: number}
/** what the drawing needs to know of such a land */
export interface Big {
    rivers: River[]
    /** Height of permanent snow. Zero for a frost-free landscape. */
    snowLine?: number
    rockyShore?: boolean
    /** A path worn into the ground, in metres. */
    trail?: {at: number[], wide: number}
    kind(x: number, z: number): LandKind
    /** what covers a place: 0 grass, 1 bare rock and stones, 2 sand */
    cover(x: number, z: number): 0 | 1 | 2
    /** 0 … 1 each */
    wet(x: number, z: number): number
    warm(x: number, z: number): number
    /** what the rules see there: `Ground` (sim/map.ts) */
    ground(x: number, z: number): number
}

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const hash = (x: number, z: number, k: number) => { let v = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(k, 1274126177); v = Math.imul(v ^ v >>> 13, 1274126177); return ((v ^ v >>> 16) >>> 0) / 4294967296 }
const noise = (x: number, z: number, k: number) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return (hash(i, j, k) * (1 - u) + hash(i + 1, j, k) * u) * (1 - w) + (hash(i, j + 1, k) * (1 - u) + hash(i + 1, j + 1, k) * u) * w }

/** a square of numbers, `n` a side over the whole land, read between them (through them: Catmull and Rom) */
function curve(a: ArrayLike<number>, n: number, size: number) {
    const c = (v: number) => Math.min(n - 1, Math.max(0, v)), w = (t: number) => [((2 - t) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((4 - 3 * t) * t + 1) * t / 2, (t - 1) * t * t / 2]
    return (x: number, z: number) => {
        const fx = (x / size + 0.5) * (n - 1), fz = (z / size + 0.5) * (n - 1), i = Math.floor(fx), j = Math.floor(fz), u = w(fx - i), v = w(fz - j)
        let s = 0
        for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) s += u[p] * v[q] * a[c(j + q - 1) * n + c(i + p - 1)]
        return s
    }
}
const straight = (a: ArrayLike<number>, n: number, size: number) => (x: number, z: number) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x / size + 0.5) * (n - 1))), fz = Math.min(n - 1.001, Math.max(0, (z / size + 0.5) * (n - 1))), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * n + i
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + n] * (1 - u) + a[k + n + 1] * u) * v
}

/** a river along these places: how long it is, where one can cross it */
export function river(at: number[], wide: [number, number]): River {
    let long = 0
    for (let k = 2; k < at.length; k += 2) long += Math.hypot(at[k] - at[k - 2], at[k + 1] - at[k - 1])
    const n = Math.max(1, Math.round(long / FORD[0]))
    return {at, wide, long, fords: Array.from({length: n}, (_, k) => (k + 0.5) * long / n)}
}
/** it rises further down where a town needs the ground: what is left of it (none: null) */
function shorter(r: River, near: (x: number, z: number) => boolean): River | null {
    let last = -1
    for (let k = 0; k < r.at.length; k += 2) if (near(r.at[k], r.at[k + 1])) last = k
    if (last < 0) return r
    const at = r.at.slice(last + 2)
    if (at.length < 12) return null
    const o = river(at, r.wide)
    return o.long < 60 ? null : {...o, wide: [+(r.wide[0] + (r.wide[1] - r.wide[0]) * (1 - o.long / r.long)).toFixed(1), r.wide[1]]}
}
/** Its rivers: from where enough water has come together, down to the sea or into a larger one */
function traced(m: Nature): River[] {
    const {n, flow, height, size, step} = m, taken = new Uint8Array(n * n), out: River[] = [], place = (k: number): [number, number] => [k % n * step - size / 2, Math.floor(k / n) * step - size / 2]
    const about = (k: number) => { const i = k % n, j = Math.floor(k / n), l: number[] = []; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if ((a || b) && i + a >= 0 && j + b >= 0 && i + a < n && j + b < n) l.push(k + b * n + a); return l }
    /** down to where most of it goes on: more water, and not up */
    const next = (k: number) => { let best = -1; for (const q of about(k)) if (flow[q] > flow[k] && (best < 0 || height[q] < height[best])) best = q; return best }
    const heads = Array.from({length: n * n}, (_, k) => k).filter(k => flow[k] >= RIVER && height[k] > 0.4 && !about(k).some(q => flow[q] >= RIVER && flow[q] < flow[k]))
    const runs = heads.map(h => { const l = [h]; for (let k = h; height[k] > 0;) { k = next(k); if (k < 0 || l.includes(k)) break; l.push(k) } return l }).sort((a, b) => b.length - a.length)
    for (const all of runs) {
        const end = all.findIndex(k => taken[k]), l = end < 0 ? all : all.slice(0, end + 1)
        for (const k of l) { taken[k] = 1; for (const q of about(k)) taken[q] ||= height[q] > 0 ? 1 : 0 }
        if (l.length * step < 60) continue
        // (every other of its places: a river bends, it has no corners)
        const at = l.filter((_, k) => k % 2 === 0 || k === l.length - 1).flatMap(k => { const [x, z] = place(k); return [+(x + 2.6 * (hash(k, 1, 5) - 0.5)).toFixed(1), +(z + 2.6 * (hash(k, 2, 5) - 0.5)).toFixed(1)] })
        // (one that ends in the sea goes on into it)
        const last = l[l.length - 1]
        if (height[last] <= 0 && at.length > 7) { const [ax, az, bx, bz] = [...at.slice(-6, -4), ...at.slice(-2)], d = Math.hypot(bx - ax, bz - az) || 1; at.push(+(bx + (bx - ax) / d * 9).toFixed(1), +(bz + (bz - az) / d * 9).toFixed(1), +(bx + (bx - ax) / d * 18).toFixed(1), +(bz + (bz - az) / d * 18).toFixed(1)) }
        const wide = (k: number) => +(3.4 + 4.2 * smooth(RIVER, 90000, flow[k])).toFixed(1)
        out.push(river(at, [wide(l[0]), wide(l[Math.max(0, l.length - 3)])]))
    }
    return out
}
/** how far a place is from the middle of a river, so far along it (none within `most`: null) */
export function along(r: River, x: number, z: number, most: number): {far: number, at: number, wide: number} | null {
    let far = most, at = -1, sum = 0
    for (let k = 2; k < r.at.length; k += 2) {
        const ax = r.at[k - 2], az = r.at[k - 1], dx = r.at[k] - ax, dz = r.at[k + 1] - az, l = Math.hypot(dx, dz) || 1
        if (Math.abs(x - ax) < most + l && Math.abs(z - az) < most + l) { const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (l * l))), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < far) { far = d; at = sum + t * l } }
        sum += l
    }
    return at < 0 ? null : {far, at, wide: r.wide[0] + (r.wide[1] - r.wide[0]) * at / r.long}
}
/** how much of a ford a place along a river is (0 … 1) */
export const fording = (r: River, at: number) => r.fords.reduce((m, f) => Math.max(m, 1 - smooth(FORD[1] * 0.45, FORD[1] * 0.8, Math.abs(at - f))), 0)

/** always with room for four towns, however many there are: a number is one land. (One without that room gives the next that has it) */
export function big(like: MadeLike): Made {
    for (let k = 0; k < 60; k++) { const m = settleLand(like, nature({seed: like.seed + k * 7919, size: like.size, step: STEP, high: HIGH})); if (m) return m }
    throw new Error('big: no land for ' + like.seed)
}
const MOST = 4

/** A particular landscape supplies its bed and four sites. Keep the climate, levelling,
 * crags, walking grid and resources in one place for all large lands. */
interface Plan {
    starts: Made['starts']
    height(x: number, z: number): number
    rivers?: River[]
    snowLine?: number
    /** Space berry bushes singly across dry grass. */
    scrub?: boolean
    habitat?(x: number, z: number, kind: LandKind, height: number): LandKind
    /** Fraction of natural trees retained outside the towns. */
    trees?(x: number, z: number): number
    rockyShore?: boolean
    trail?: Big['trail']
    wind?: number
    climate?(x: number, z: number, warm: number, wet: number): [number, number]
}
export function landscape(like: MadeLike, plan: Plan): Made {
    const {seed, size} = like, n = Math.round(size / STEP) + 1, wind = plan.wind ?? 0
    const h = Float32Array.from({length: n * n}, (_, k) => plan.height(k % n * STEP - size / 2, Math.floor(k / n) * STEP - size / 2))
    const edge = (k: number) => k < n || k >= n * (n - 1) || k % n === 0 || k % n === n - 1
    const m = weather({seed, size, step: STEP, high: HIGH}, h, edge, Math.cos(wind), Math.sin(wind), plan.climate)
    if (plan.habitat) for (let k = 0; k < h.length; k++) {
        const x = k % n * STEP - size / 2, z = Math.floor(k / n) * STEP - size / 2
        if (h[k] > 0) m.kind[k] = LANDS.indexOf(plan.habitat(x, z, LANDS[m.kind[k]], h[k]))
    }
    const land = settleLand(like, m, plan)
    if (!land) throw new Error(like.kind + ': unreachable start for ' + seed)
    return land
}

function settleLand({seed, size, towns}: MadeLike, m: Nature, plan?: Plan): Made | null {
    const {n} = m, half = size / 2, tiles = Math.round(size / TILE), W = tiles + 1, K = (k: LandKind) => LANDS.indexOf(k)
    // (a hollow with no way out is filled: there are no lakes yet)
    const h0 = curve(m.height.map((v, k) => m.lake[k] > v && v > 0 ? m.lake[k] : v), n, size), wet = straight(m.wet, n, size), warm = straight(m.warm, n, size), drawn = plan ? plan.rivers ?? [] : traced(m)
    let rivers = drawn
    const kindAt = (x: number, z: number): LandKind => {
        // (its borders wander, they do not follow the squares it was reckoned on)
        const a = x + 9 * (noise(x / 11, z / 11, 1) - 0.5) + 4 * (noise(x / 4, z / 4, 2) - 0.5), b = z + 9 * (noise(x / 11, z / 11, 3) - 0.5) + 4 * (noise(x / 4, z / 4, 4) - 0.5), c = (v: number) => Math.min(n - 1, Math.max(0, Math.round((v / size + 0.5) * (n - 1))))
        return LANDS[m.kind[c(b) * n + c(a)]]
    }

    // ── the towns: where the land is level far enough, by no water, apart from one another
    const spots: {x: number, z: number, bad: number}[] = [], GOOD: Partial<Record<LandKind, number>> = {meadow: 0, steppe: 1.2, wood: 0.8, taiga: 1.6, marsh: 3, desert: 5, alpine: 4}, border = half - 74
    if (!plan) for (let z = -border; z <= border; z += 6) for (let x = -border; x <= border; x += 6) {
        let lo = Infinity, hi = -Infinity, bad = 0, c = 0
        for (let b = -66; b <= 66 && bad < 1e3; b += 11) for (let a = -66; a <= 66; a += 11) {
            if (Math.hypot(a, b) > 68) continue
            const i = Math.round(((x + a) / size + 0.5) * (n - 1)), j = Math.round(((z + b) / size + 0.5) * (n - 1)), k = j * n + i, y = m.height[k]
            if (y < 0.3 || m.kind[k] === K('beach')) { bad = 1e3; break }
            lo = Math.min(lo, y)
            hi = Math.max(hi, y)
            bad += GOOD[LANDS[m.kind[k]]] ?? 2
            c++
        }
        if (bad >= 1e3) continue
        const near = drawn.some(r => r.wide[1] > 5 && along(r, x, z, 72))
        spots.push({x, z, bad: bad / c * 3 + (hi - lo) * 1.1 + (near ? 7 : 0)})
    }
    spots.sort((a, b) => a.bad - b.bad || a.x - b.x || a.z - b.z)
    let starts: [number, number][] = []
    /** whether a town can lie there: the land comes down to its level without rock, and no water is near */
    const fits = new Map<number, boolean>(), fit = (n_: number) => {
        let ok = fits.get(n_)
        if (ok !== undefined) return ok
        const {x, z} = spots[n_], R = Math.ceil(OWN / TILE) + 1, w = 2 * R + 1, ys = new Float32Array(w * w), i0 = Math.round((x + half) / TILE) - R, j0 = Math.round((z + half) / TILE) - R
        let s = 0, c = 0
        for (let b = -30; b <= 30; b += 6) for (let a = -30; a <= 30; a += 6) if (Math.hypot(a, b) <= 31) { s += h0(x + a, z + b); c++ }
        ok = true
        for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const X = (i0 + i) * TILE - half, Z = (j0 + j) * TILE - half, y = h0(X, Z); ys[j * w + i] = y + (s / c - y) * (1 - smooth(LEVEL, LEVEL + EASE, Math.hypot(X - x, Z - z))) }
        for (let j = 0; j < w - 1 && ok; j++) for (let i = 0; i < w - 1; i++) { const k = j * w + i, l = [ys[k], ys[k + 1], ys[k + w], ys[k + w + 1]]; if (Math.hypot((i - R) * TILE, (j - R) * TILE) < OWN + 1 && (Math.max(...l) - Math.min(...l) > STEEP * 0.8 || Math.min(...l) < 0.2)) { ok = false; break } }
        fits.set(n_, ok)
        return ok
    }
    /** the best of so many towns so far apart: the first is the best place there is, or the second … */
    const settle = (first: number, apart: number) => { const l: typeof spots = []; for (let k = first; k < spots.length + first && l.length < MOST; k++) { const s = spots[k % spots.length]; if (l.every(o => Math.hypot(o.x - s.x, o.z - s.z) >= apart) && fit(k % spots.length)) l.push(s) } return l }

    // ── the land as it is then: level at the towns, dunes in the desert
    const heights = new Float32Array(W * W), dune = dunes(3.4, 25), sandy = new Float32Array(n * n)
    const lie = () => {
        // (how far inside the desert: dunes rise from its edge on, not on its hills)
        for (let k = 0; k < n * n; k++) { const i = k % n, j = Math.floor(k / n), s = i && j && i < n - 1 && j < n - 1 ? Math.hypot(m.height[k + 1] - m.height[k - 1], m.height[k + n] - m.height[k - n]) / (2 * STEP) : 0; sandy[k] = m.kind[k] === K('desert') ? 1 - smooth(0.10, 0.34, s) : 0 }
        for (let t = 0; t < 3; t++) { const was = sandy.slice(); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; sandy[k] = (was[k] * 2 + was[k - 1] + was[k + 1] + was[k - n] + was[k + n]) / 6 } }
        const share = straight(sandy, n, size), levels = starts.map(([x, z]) => { let s = 0, c = 0; for (let b = -30; b <= 30; b += 6) for (let a = -30; a <= 30; a += 6) if (Math.hypot(a, b) <= 31) { s += h0(x + a, z + b); c++ } return s / c })
        for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
            const x = i * TILE - half, z = j * TILE - half, s = share(x, z)
            let y = h0(x, z)
            if (s > 0.3) { const by = rivers.reduce((d, r) => Math.min(d, along(r, x, z, 26)?.far ?? 26), 26); y += dune(x, z) * smooth(0.35, 0.95, s) * smooth(9, 25, by) * starts.reduce((d, [a, b]) => Math.min(d, smooth(OWN - 6, OWN + 22, Math.hypot(x - a, z - b))), 1) }
            starts.forEach(([a, b], k) => { const t = 1 - smooth(LEVEL, LEVEL + EASE, Math.hypot(x - a, z - b)); y += (levels[k] - y) * t })
            heights[j * W + i] = y
        }
    }
    const height = straight(heights, W, size)

    // ── what the rules see: a tile of water, of a ford, of rock, or plain ground
    const lies = new Uint8Array(tiles * tiles), reach = new Uint8Array(tiles * tiles)
    const tiled = () => {
        const asked = new Uint8Array(tiles * tiles)
        for (let j = 0; j < tiles; j++) for (let i = 0; i < tiles; i++) {
            const k = j * W + i, a = heights[k], b = heights[k + 1], c = heights[k + W], d = heights[k + W + 1], lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d), mid = (a + b + c + d) / 4
            lies[j * tiles + i] = mid < -0.3 ? Ground.Water : mid < 0.15 ? Ground.Ford : hi - lo > STEEP ? Ground.Rock : Ground.Meadow
        }
        for (const [n_, r] of rivers.entries()) for (let k = 0; k < r.at.length; k += 2) for (let j = Math.floor((r.at[k + 1] + half) / TILE) - 8; j <= Math.floor((r.at[k + 1] + half) / TILE) + 8; j++) for (let i = Math.floor((r.at[k] + half) / TILE) - 8; i <= Math.floor((r.at[k] + half) / TILE) + 8; i++) {
            if (i < 0 || j < 0 || i >= tiles || j >= tiles || lies[j * tiles + i] === Ground.Water || asked[j * tiles + i] === n_ + 1) continue
            asked[j * tiles + i] = n_ + 1
            const q = along(r, (i + 0.5) * TILE - half, (j + 0.5) * TILE - half, 9)
            if (!q || q.far > q.wide / 2 + 1.6) continue
            lies[j * tiles + i] = q.far < Math.max(1.3, q.wide / 2 - 0.4) && fording(r, q.at) < 0.5 ? Ground.Water : Ground.Ford
        }
    }
    const tile = (x: number, z: number) => { const c = (v: number) => Math.min(tiles - 1, Math.max(0, Math.floor((v + half) / TILE))); return c(z) * tiles + c(x) }, open = (k: number) => lies[k] !== Ground.Water && lies[k] !== Ground.Rock
    /** all that can be walked to from the first town */
    const flood = () => {
        reach.fill(0)
        const l = [tile(...starts[0])]
        reach[l[0]] = 1
        while (l.length) { const k = l.pop()!, i = k % tiles; for (const q of [i ? k - 1 : -1, i < tiles - 1 ? k + 1 : -1, k - tiles, k + tiles]) if (q >= 0 && q < lies.length && !reach[q] && open(q)) { reach[q] = 1; l.push(q) } }
    }
    // (as far apart as there is room for, and all of them within reach of one another)
    const byTown = (x: number, z: number) => starts.some(([a, b]) => Math.hypot(x - a, z - b) < 72)
    let found = false
    if (plan) {
        starts = plan.starts
        lie()
        found = true
    } else if (spots.length) search: for (const [apart, worst] of [[TOWNS, 12], [150, 12], [130, 12], [116, 12], [150, 24], [116, 24]]) for (let first = 0; first < Math.min(spots.length, 60); first += 6) {
        const l = settle(first, apart)
        if (l.length < MOST || l.some(s => s.bad > worst)) continue
        starts = l.map(s => [s.x, s.z])
        rivers = drawn.flatMap(r => shorter(r, byTown) ?? [])
        // (a land with a river)
        if (!rivers.some(r => r.long > 180)) continue
        lie()
        tiled()
        flood()
        if (starts.every(s => reach[tile(...s)])) { found = true; break search }
    }
    if (!found) return null
    // its mountains as rock is: ledges, one over the other, and gullies that water has cut through them (as a rocky coast: field/cliffs.ts)
    const craggy = () => {
        const bare = new Float32Array(W * W), TOP = HIGH + 14, under = 11, lie_ = heights.slice()
        for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
            const k = j * W + i, x = i * TILE - half, z = j * TILE - half, y = heights[k], c = (v: number) => Math.min(W - 1, Math.max(0, v)), s = Math.hypot(heights[j * W + c(i + 2)] - heights[j * W + c(i - 2)], heights[c(j + 2) * W + i] - heights[c(j - 2) * W + i]) / (8 * TILE / 2), kin = kindAt(x, z), dry = kin === 'desert' || kin === 'beach'
            const b = bare[k] = smooth(5, 12, y) * smooth(0.22, 0.5, s + (kin === 'alpine' ? 0.2 : 0)) * (dry ? 0.6 : 1) * smooth(LEVEL + EASE, LEVEL + EASE + 16, away(x, z))
            if (!b) continue
            const L = 5.2, t = y / L + 0.9 * (noise(x / 31, z / 31, 31) - 0.5), step = Math.floor(t), ledge = (step + smooth(0.02, 0.42, t - step) * 0.82 + (t - step) * 0.18 - (t - y / L)) * L
            lie_[k] = y + b * (0.85 * (ledge - y) + 2.2 * (noise(x / 9, z / 9, 32) - 0.5) + 1.3 * (noise(x / 4.5, z / 4.5, 33) - 0.5))
        }
        const map = Float32Array.from(lie_, v => (v + under) / TOP)
        erode(map, W, {drops: 50000, radius: 3, capacity: 3, erode: 0.22, deposit: 0.2, life: 40}, seed, k => bare[k] < 0.15 ? 1 : 0.2 + 0.6 * smooth(0.35, 0.65, noise(k % W / 6, Math.floor(k / W) / 9, 34)), k => bare[k] > 0.15)
        // (what the water left lies at their feet; the plain stays as it was)
        for (let k = 0; k < heights.length; k++) heights[k] = bare[k] ? map[k] * TOP - under : heights[k]
    }
    const away = (x: number, z: number) => starts.reduce((d, [a, b]) => Math.min(d, Math.hypot(x - a, z - b)), 999)

    craggy()
    tiled()
    flood()
    if (plan && !starts.every(s => reach[tile(...s)])) return null
    const slope = (x: number, z: number) => Math.hypot(height(x + 2, z) - height(x - 2, z), height(x, z + 2) - height(x, z - 2)) / 4
    const kind = (x: number, z: number): LandKind => {
        if (height(x, z) < 0) return 'sea'
        if (away(x, z) < OWN - 8 + 16 * noise(x / 9, z / 9, 7)) return 'meadow'
        const k = kindAt(x, z)
        if (k === 'sea' || k === 'beach') return plan?.rockyShore ? 'meadow' : 'beach'
        return k
    }
    /** its heights are bare; the cold plain at their foot is heath */
    const cover = (x: number, z: number): 0 | 1 | 2 => {
        const y = height(x, z), k = kind(x, z), s = slope(x, z)
        // Fresh water sits in a rock basin. Grass comes down to its shallow banks.
        if (plan?.rockyShore && (y < 0.6 || kindAt(x, z) === 'beach')) return y < 0.15 || s > 0.28 ? 1 : 0
        // (low by the sea it is the beach's; a low valley is not)
        if (y < 0.15 || y < 0.6 && ['sea', 'beach'].includes(kindAt(x, z))) return 2
        if (s > 0.62 || k === 'alpine' && (s > 0.42 || y + 7 * (noise(x / 13, z / 13, 8) - 0.5) > 13)) return 1
        return k === 'desert' || k === 'beach' ? 2 : 0
    }

    // ── what stands there
    const rng = new Rng(seed * 37 + 11), r = () => rng.next(), given: Given[] = [], cells = new Map<number, Given[]>(), at = (x: number, z: number) => Math.floor(x / 6) * 4096 + Math.floor(z / 6)
    const free = (x: number, z: number, apart: number) => { for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const o of cells.get(at(x + a * 6, z + b * 6)) ?? []) if (Math.hypot(o.x - x, o.z - z) < Math.max(apart, o.kind === 'tree' || o.kind === 'berry' ? 0 : 3.5)) return false; return true }
    const put = (kind_: Gives, x: number, z: number, more: Partial<Given> = {}) => { const g: Given = {kind: kind_, x: +x.toFixed(2), z: +z.toFixed(2), size: +(kind_ === 'tree' ? 0.85 + r() * 0.75 : 0.88 + r() * 0.3).toFixed(2), turn: +(r() * 6.28).toFixed(2), shape: Math.floor(r() * 3), ...more}, k = at(x, z), l = cells.get(k); given.push(g); if (l) l.push(g); else cells.set(k, [g]) }
    const stands = (x: number, z: number, room = 0) => Math.max(Math.abs(x), Math.abs(z)) < half - 6 && [[0, 0], [room, 0], [-room, 0], [0, room], [0, -room]].every(([a, b]) => { const k = tile(+x.toFixed(2) + a, +z.toFixed(2) + b); return lies[k] === Ground.Meadow && !!reach[k] })
    // (as many as play; the other places stay empty meadow)
    starts = starts.slice(0, towns)
    // round every town the same, as in a valley: each has what the others have
    const vale = made({kind: 'vale', seed, size: 288, towns: 1}), [vx, vz] = vale.starts[0], own = vale.given.filter(g => Math.hypot(g.x - vx, g.z - vz) < OWN)
    for (const [x, z] of starts) {
        // (its front to the middle of the land, by quarters: as the town itself is turned)
        const q = starts[0][0] === x && starts[0][1] === z ? 0 : faceRot(x, z, 0, 0) * -Math.PI / 2, c = Math.round(Math.cos(q)), s = Math.round(Math.sin(q))
        for (const g of own) { const a = g.x - vx, b = g.z - vz, gx = x + a * c + b * s, gz = z - a * s + b * c; if (stands(gx, gz)) put(g.kind, gx, gz, {size: g.size, shape: g.shape, turn: g.turn}) }
    }
    // heaps at the mountains' feet, berries at the woods' edges, deer in the open
    const heaps: [number, number][] = [], many = (kind_: Gives, groups: number, each: [number, number], wide: number, apart: number, likes: (x: number, z: number) => boolean) => {
        for (let k = 0, t = 0; k < groups && t < 6000; t++) {
            const x = (r() - 0.5) * (size - 24), z = (r() - 0.5) * (size - 24)
            if (away(x, z) < OWN + 6 || !stands(x, z, 4) || !likes(x, z) || heaps.some(([a, b]) => Math.hypot(a - x, b - z) < apart)) continue
            heaps.push([x, z])
            k++
            for (let i = 0, c = each[0] + Math.floor(r() * (each[1] - each[0] + 1)); i < c; i++) { const a = i * 2.3 + x, f = i ? wide * (0.8 + 0.4 * r()) : 0, gx = x + Math.cos(a) * f, gz = z + Math.sin(a) * f; if (stands(gx, gz) && free(gx, gz, wide * 0.6)) put(kind_, gx, gz) }
        }
    }
    const rocky = (x: number, z: number) => [0, 1, 2, 3, 4, 5, 6, 7].some(k => cover(x + 17 * Math.cos(k * 0.785), z + 17 * Math.sin(k * 0.785)) === 1), woody = (x: number, z: number) => ['wood', 'taiga', 'marsh'].includes(kind(x, z))
    many('stone', 16, [3, 3], 3.9, 26, rocky)
    many('ore', 16, [3, 3], 3.9, 26, rocky)
    many('berry', 16, [3, 5], 2.3, 26, (x, z) => ['meadow', 'steppe', 'wood'].includes(kind(x, z)) && [0, 1, 2, 3].some(k => woody(x + 14 * Math.cos(k * 1.57), z + 14 * Math.sin(k * 1.57)) !== woody(x, z)))
    if (plan?.scrub) many('berry', 28, [1, 1], 2, 12, (x, z) => kind(x, z) === 'steppe')
    many('deer', 14, [3, 5], 3.4, 26, (x, z) => ['meadow', 'steppe', 'taiga'].includes(kind(x, z)))
    // the woods: thick where it is wet, in clearings and tongues at their edges; a few trees anywhere else
    const THICK: Partial<Record<LandKind, [every: number, share: number]>> = {wood: [4.7, 0.80], taiga: [4.9, 0.70], marsh: [6, 0.35], meadow: [6.5, 0.10], steppe: [8, 0.07], desert: [9, 0.022], alpine: [7, 0.10]}
    // (thrown at chance: on squares they would stand in rows)
    for (let t = Math.round(size * size / 5); t > 0; t--) {
        const x = (r() - 0.5) * size, z = (r() - 0.5) * size, near = away(x, z)
        if (near < OWN) continue
        const k = kind(x, z), like = THICK[k]
        if (!like) continue
        const clump = noise(x / 23, z / 23, 23) * 0.65 + noise(x / 9, z / 9, 24) * 0.35, much = like[1] > 0.3 ? like[1] * smooth(0.24, 0.42, clump) : like[1] * 3.4 * smooth(0.55, 0.70, clump)
        if (r() > much * (plan?.trees?.(x, z) ?? 1) || !stands(x, z) || cover(x, z) !== (k === 'desert' ? 2 : 0) || !free(x, z, like[0] * (0.62 + 0.38 * r()))) continue
        put('tree', x, z)
    }
    // Leave the whole width of the path clear of trees and heaps.
    const trail = plan?.trail, line = trail && river(trail.at, [trail.wide, trail.wide])
    const stock = line ? given.filter(g => !along(line, g.x, g.z, line.wide[0] / 2 + 2)) : given
    return {starts, given: stock, height, steep: (x, z) => lies[tile(x, z)] === Ground.Rock, big: {rivers, snowLine: plan?.snowLine, rockyShore: plan?.rockyShore, trail, kind, cover, wet, warm, ground: (x, z) => lies[tile(x, z)]}}
}
