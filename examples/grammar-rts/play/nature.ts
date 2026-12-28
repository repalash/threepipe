// A land that comes about: raised, worn down by its rivers, flooded by a sea; then warm or cold, wet or dry at each place, and
// from that what kind of land it is. Plain numbers from a seed, the same each time; nobody draws a border.
//
// The rivers: Braun & Willett 2013, "A very efficient O(n), implicit and parallel method to solve the stream power equation":
// each place drains to its lowest neighbour; the more land drains through it, the faster it is cut down. Basins are filled
// first (Barnes et al. 2014, priority-flood), so that every drop finds the sea.

export interface NatureLike {seed: number, /** metres a side, and metres between two samples */ size: number, step: number, /** how high the range stands over the sea (metres) */ high: number}
export const LANDS = ['sea', 'beach', 'meadow', 'wood', 'taiga', 'alpine', 'steppe', 'desert', 'marsh'] as const
export type LandKind = typeof LANDS[number]
export interface Nature {
    n: number
    step: number
    size: number
    /** metres over the sea; how much land drains through a place (square metres); how high water stands there (−99: none) */
    height: Float32Array
    flow: Float32Array
    lake: Float32Array
    /** warm, wet (0 … 1) */
    warm: Float32Array
    wet: Float32Array
    kind: Uint8Array
}

export const smooth = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k) }
/** noise of a seed: soft, in all its sizes */
function noises(seed: number) {
    const h = (x: number, z: number, k: number) => { let v = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(k + seed * 31, 1274126177); v = Math.imul(v ^ v >>> 13, 1274126177); return ((v ^ v >>> 16) >>> 0) / 4294967296 }
    const one = (x: number, z: number, k: number) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * f * (f * (f * 6 - 15) + 10), w = g * g * g * (g * (g * 6 - 15) + 10); return (h(i, j, k) * (1 - u) + h(i + 1, j, k) * u) * (1 - w) + (h(i, j + 1, k) * (1 - u) + h(i + 1, j + 1, k) * u) * w }
    const many = (x: number, z: number, k: number, times = 5) => { let s = 0, a = 0.5, f = 1, t = 0; for (let o = 0; o < times; o++) { s += a * one(x * f + o * 17.3, z * f - o * 9.1, k + o); t += a; a *= 0.5; f *= 2.03 } return s / t }
    return {h, one, many}
}

/** a heap of places, the lowest first */
class Heap {
    private _k: number[] = []
    private _v: number[] = []
    get size() { return this._k.length }
    push(k: number, v: number) { const K = this._k, V = this._v; let i = K.length; K.push(k); V.push(v); while (i) { const p = i - 1 >> 1; if (V[p] <= v) break; K[i] = K[p]; V[i] = V[p]; i = p } K[i] = k; V[i] = v }
    pop(): number { const K = this._k, V = this._v, top = K[0], k = K.pop()!, v = V.pop()!, n = K.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && V[c + 1] < V[c]) c++; if (V[c] >= v) break; K[i] = K[c]; V[i] = V[c]; i = c } K[i] = k; V[i] = v } return top }
}
const NEAR = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, 1, Math.SQRT2]]

/** Where each place's water goes (itself: out of the land), and all places from the outlets up. `h` filled so far that it always goes on; how high the water would stand in a basin */
function drained(h: Float32Array, n: number, open: (k: number) => boolean): {to: Int32Array, order: Int32Array, full: Float32Array} {
    const N = n * n, to = new Int32Array(N).fill(-1), order = new Int32Array(N), full = Float32Array.from(h), heap = new Heap()
    let m = 0
    for (let k = 0; k < N; k++) if (open(k)) { to[k] = k; heap.push(k, h[k]) }
    while (heap.size) {
        const k = heap.pop(), i = k % n, j = (k - i) / n
        order[m++] = k
        for (const [a, b] of NEAR) {
            const x = i + a, z = j + b, q = z * n + x
            if (x < 0 || z < 0 || x >= n || z >= n || to[q] !== -1) continue
            to[q] = k
            full[q] = Math.max(h[q], full[k] + 1e-4)
            heap.push(q, full[q])
        }
    }
    // (out of what is lower, the steepest way)
    for (let o = 0; o < m; o++) {
        const k = order[o], i = k % n, j = (k - i) / n
        if (to[k] === k) continue
        let best = 0
        for (const [a, b, d] of NEAR) { const x = i + a, z = j + b, q = z * n + x; if (x < 0 || z < 0 || x >= n || z >= n) continue; const s = (full[k] - full[q]) / d; if (s > best) { best = s; to[k] = q } }
    }
    return {to, order, full}
}
/** how much drains through each place */
function gathered(to: Int32Array, order: Int32Array, rain: (k: number) => number): Float32Array {
    const a = new Float32Array(to.length)
    for (let k = 0; k < a.length; k++) a[k] = rain(k)
    for (let o = order.length - 1; o >= 0; o--) { const k = order[o]; if (to[k] !== k) a[to[k]] += a[k] }
    return a
}

export function nature({seed, size, step, high}: NatureLike): Nature {
    const n = Math.round(size / step) + 1, N = n * n, {many, h: hash} = noises(seed), cell = step * step
    // the lie of it: the range on one side, the sea on the other, which side is the seed's; the north is cold
    const turn = (hash(1, 2, 3) - 0.5) * 1.3 + (hash(4, 5, 6) < 0.5 ? 0 : Math.PI), dx = Math.cos(turn), dz = Math.sin(turn)
    const up = new Float32Array(N), h = new Float32Array(N), across = new Float32Array(N)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, x = i / (n - 1) - 0.5, z = j / (n - 1) - 0.5, bx = x + 0.62 * (many(x * 2.3, z * 2.3, 1) - 0.5), bz = z + 0.62 * (many(x * 2.3, z * 2.3, 9) - 0.5)
        // −0.6 (out at sea) … 0.6 (behind the range)
        const s = bx * dx + bz * dz
        across[k] = s
        const range = smooth(0.12, 0.46, s) * (0.30 + 0.95 * smooth(0.30, 0.70, many(bx * 3.4, bz * 3.4, 20, 3))), hills = smooth(-0.30, -0.05, s) * smooth(0.50, 0.76, many(bx * 4.4 + 7, bz * 4.4, 30, 3)) * 0.34
        up[k] = 0.030 * smooth(-0.36, -0.22, s) + range + hills
        h[k] = (s + 0.34) * 2 + 1.1 * many(x * 9, z * 9, 40) + 0.25 * hash(i, j, 41)
    }
    const sea = (k: number) => across[k] < -0.33, out = (k: number) => sea(k) || k % n === 0 && across[k] < 0.1 || k % n === n - 1 && across[k] < 0.1
    // raised and worn, over and over
    const ROUNDS = 46, wear = 0.030
    for (let t = 0; t < ROUNDS; t++) {
        const {to, order, full} = drained(h, n, out), area = gathered(to, order, () => cell)
        for (let o = 0; o < N; o++) {
            const k = order[o]
            if (to[k] === k) { h[k] = Math.min(h[k], (across[k] + 0.34) * 2); continue }
            const d = (Math.abs(to[k] - k) === 1 || Math.abs(to[k] - k) === n ? 1 : Math.SQRT2) * step, F = wear * Math.pow(Math.max(0, area[k] - 180), 0.47) * 20 / d
            h[k] = (Math.max(h[k], full[k] - 0.4) + up[k] * 2.1 + F * h[to[k]]) / (1 + F)
        }
        // (slopes creep: no knife's edges)
        for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; h[k] += 0.17 * ((h[k - 1] + h[k + 1] + h[k - n] + h[k + n]) / 4 - h[k]) }
    }
    let top = 0
    for (let k = 0; k < N; k++) top = Math.max(top, h[k])
    for (let k = 0; k < N; k++) {
        const v = Math.max(0, h[k]) / top
        // a plain low down for the towns; the heights keep their shape
        h[k] = across[k] < -0.33 && h[k] <= 0.05 ? -9 * smooth(-0.33, -0.55, across[k]) - 0.25 : high * (0.72 * Math.pow(v, 1.5) + 0.28 * v) + 0.3
    }
    return weather({seed, size, step, high}, h, out, dx, dz)
}

/** Drainage and climate on an already raised relief. Wind blows along (dx, dz). */
export function weather({seed, size, step, high}: NatureLike, h: Float32Array, out: (k: number) => boolean, dx: number, dz: number, climate?: (x: number, z: number, warm: number, wet: number) => [number, number]): Nature {
    const n = Math.round(size / step) + 1, N = n * n, {many, one, h: hash} = noises(seed), cell = step * step
    const {to, order, full} = drained(h, n, k => h[k] < 0 || out(k)), lake = new Float32Array(N).fill(-99)
    for (let k = 0; k < N; k++) if (h[k] < 0) lake[k] = 0; else if (full[k] - h[k] > 0.35) lake[k] = full[k]
    // the rain comes off the sea, falls where the land rises, and is spent behind it
    const warm = new Float32Array(N), wet = new Float32Array(N), damp = new Float32Array(N), north = hash(7, 7, 7) < 0.5 ? 1 : -1
    const order_ = Int32Array.from({length: N}, (_, k) => k).sort((a, b) => a % n * dx + Math.floor(a / n) * dz - b % n * dx - Math.floor(b / n) * dz)
    for (const k of order_) {
        // (from upwind, and a little from either side: rain spreads)
        const i = k % n, j = (k - i) / n
        let d = 0, was = 0, m = 0
        for (const [b, w] of [[-1.1, 1], [0, 2], [1.1, 1]]) {
            const u = i - dx * 1.5 - dz * b, v = j - dz * 1.5 + dx * b, a = Math.floor(u), c = Math.floor(v), f = u - a, g = v - c
            if (a < 0 || c < 0 || a >= n - 1 || c >= n - 1) continue
            const q = c * n + a, at = (o: Float32Array) => (o[q] * (1 - f) + o[q + 1] * f) * (1 - g) + (o[q + n] * (1 - f) + o[q + n + 1] * f) * g
            d += w * at(damp)
            was += w * Math.max(0, at(h))
            m += w
        }
        d = h[k] < 0 ? 1 : m ? d / m : 0.92
        const rise = m && h[k] > 0 ? Math.max(0, h[k] - was / m) : 0
        damp[k] = h[k] < 0 ? 1 : Math.max(0.02, d * (1 - 0.0026 * step - 0.026 * rise))
    }
    for (let k = 0; k < N; k++) {
        const x = k % n / (n - 1) - 0.5, z = Math.floor(k / n) / (n - 1) - 0.5, side = -x * dz + z * dx
        warm[k] = Math.min(1, Math.max(0, 0.5 + north * 1.0 * side + 0.24 * (many(x * 3, z * 3, 50) - 0.5) - 0.013 * Math.max(0, h[k])))
        wet[k] = damp[k] * 0.72 + 0.20 * (many(x * 5, z * 5, 60) - 0.5)
        if (climate) {
            const [heat, rain] = climate(x * size, z * size, warm[k], wet[k])
            warm[k] = heat
            wet[k] = rain
        }
    }
    const flow = gathered(to, order, k => cell * (0.3 + 1.2 * Math.max(0, wet[k]))), kind = new Uint8Array(N)
    // near a river, and in a hollow, it is wetter
    const by = new Float32Array(N)
    // how far the sea is, so many places; the beach is only where its waves come
    const shore = new Float32Array(N).fill(99)
    for (let k = 0; k < N; k++) if (h[k] < 0) shore[k] = 0
    for (let t = 0; t < 14; t++) for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; shore[k] = Math.min(shore[k], 1 + Math.min(shore[k - 1], shore[k + 1], shore[k - n], shore[k + n])) }
    for (let k = 0; k < N; k++) by[k] = h[k] < 0 ? 0.3 : smooth(5000, 40000, flow[k])
    for (let t = 0; t < 7; t++) for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; by[k] = Math.max(by[k], 0.86 * Math.max(by[k - 1], by[k + 1], by[k - n], by[k + n])) }
    for (let k = 0; k < N; k++) {
        const i = k % n, j = (k - i) / n, slope = i && j && i < n - 1 && j < n - 1 ? Math.hypot(h[k + 1] - h[k - 1], h[k + n] - h[k - n]) / (2 * step) : 0
        wet[k] = Math.min(1, Math.max(0, wet[k] + 0.30 * by[k] * (1 - smooth(0.3, 0.8, slope)) - 0.12 * warm[k] + 0.06))
        const W = wet[k] + 0.05 * (one(i / 7, j / 7, 70) - 0.5), T = warm[k] + 0.05 * (one(i / 9, j / 9, 71) - 0.5), L = (o: LandKind) => LANDS.indexOf(o)
        kind[k] = h[k] < 0 ? L('sea') : shore[k] * step < 9 + 9 * one(i / 12, j / 12, 72) && slope < 0.25 ? L('beach')
            : T < 0.10 || slope > 0.95 && h[k] > high * 0.42 ? L('alpine')
                : by[k] > 0.62 && W > 0.80 && slope < 0.06 && h[k] < 5 ? L('marsh')
                    : T < 0.38 ? W > 0.24 ? L('taiga') : L('alpine')
                        : T > 0.52 && W < 0.36 ? L('desert') : W < 0.37 ? L('steppe') : W > 0.60 ? L('wood') : L('meadow')
    }
    return {n, step, size, height: h, flow, lake, warm, wet, kind}
}
