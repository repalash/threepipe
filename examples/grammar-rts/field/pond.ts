import {BufferGeometry, Float32BufferAttribute} from 'threepipe'
import {Land} from './land.js'
import {type GroundState, REACH, type Rect} from './state.js'

// A pond: water that stands. Where the land has a hollow it is filled until it would run over; elsewhere a bed is dug along what
// was painted, its shore a little uneven, and filled to just under the lowest place of its rim.

export interface Pond {
    rect: Rect
    /** for every sample of it: metres from the shore, under 0 in the water */
    off: Float32Array
    level: number
    /** metres it is dug (0: a hollow that was there) */
    deep: number
    /** where the water comes in, and how far it has to go from there */
    from: [x: number, z: number]
    far: number
}
/** a hollow is worth filling from this depth (metres) */
const WORTH = 0.35
/** so far under its rim the water stands */
const UNDER_RIM = 0.12
/** the largest hollow that is filled: metres across */
const MOST = 110

const hash = (x: number, z: number) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v) }
const noise = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - w) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * w }

/** The hollow a place lies in, as far as it holds water: found on metres, then drawn at the land's own samples. Null: it runs off */
export function hollow(x: number, z: number, land: Land, /** how far under its rim it stands, by how deep it is */ under: (deep: number) => number = () => UNDER_RIM, worth = WORTH): Pond | null {
    const N = MOST, half = land.like.size / 2, x0 = Math.round(x) - N / 2, z0 = Math.round(z) - N / 2, h = (i: number, j: number) => land.height(x0 + i, z0 + j)
    // down to its lowest place
    let i = N / 2, j = N / 2, low = h(i, j)
    for (let go = true, k = 0; go && k < 200; k++) { go = false; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const v = h(i + a, j + b); if (v < low - 1e-4) { low = v; i += a; j += b; go = true; break } } }
    // the water rises: always over the lowest place of its edge, until it finds one that lies lower than it stands
    const seen = new Uint8Array((N + 1) ** 2), heap: [high: number, k: number][] = [], inside: number[] = []
    const push = (v: number, k: number) => { heap.push([v, k]); let c = heap.length - 1; while (c) { const p = c - 1 >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p } }
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let c = 0; for (;;) { let s = c; for (const q of [c * 2 + 1, c * 2 + 2]) if (q < heap.length && heap[q][0] < heap[s][0]) s = q; if (s === c) break; [heap[s], heap[c]] = [heap[c], heap[s]]; c = s } } return top }
    let level = low
    push(low, j * (N + 1) + i)
    seen[j * (N + 1) + i] = 1
    // (a lower place it comes to may only be another low place of the same hollow: it is filled too, and if the water rises over where it
    // came in, they are one; if it goes on down from there, or out of sight, that is where the water runs off)
    let spill: number | null = null, upto = 0
    while (heap.length) {
        const [v, k] = pop(), a = k % (N + 1), b = Math.floor(k / (N + 1)), out = !a || !b || a === N || b === N || Math.abs(x0 + a) > half - 2 || Math.abs(z0 + b) > half - 2 || v < low - 0.5
        if (spill !== null && v > spill) spill = null
        if (spill === null && (out || v < level - 0.02)) { spill = level; upto = inside.length }
        if (out) break
        level = Math.max(level, v)
        inside.push(k)
        for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = k + p + q * (N + 1); if (!seen[o]) { seen[o] = 1; push(h(a + p, b + q), o) } }
    }
    if (spill !== null) { level = spill; inside.length = upto }
    if (level - low - UNDER_RIM < worth) return null
    level -= under(level - low)
    const F = Land.FINE, wet = inside.filter(k => h(k % (N + 1), Math.floor(k / (N + 1))) < level)
    if (wet.length < 3) return null
    let [a0, b0, a1, b1] = [N, N, 0, 0]
    for (const k of wet) { const a = k % (N + 1), b = Math.floor(k / (N + 1)); a0 = Math.min(a0, a); b0 = Math.min(b0, b); a1 = Math.max(a1, a); b1 = Math.max(b1, b) }
    const c = (v: number) => Math.min(land.side - 1, Math.max(0, Math.round((v + half) * F))), more = REACH + 1, rect: Rect = [c(x0 + a0 - more), c(z0 + b0 - more), c(x0 + a1 + more), c(z0 + b1 + more)], w = rect[2] - rect[0] + 1, d = rect[3] - rect[1] + 1, off = new Float32Array(w * d).fill(99), is = new Set(wet)
    // (a sample is in it if it lies lower than the water and one of the metres about it is)
    for (let q = 0; q < d; q++) for (let p = 0; p < w; p++) {
        const px = (p + rect[0]) / F - half, pz = (q + rect[1]) / F - half, m = Math.floor(px - x0), n = Math.floor(pz - z0)
        if (land.samples[((q + rect[1]) * land.side + p + rect[0]) * 2] < level && [0, 1, N + 1, N + 2].some(o => is.has(n * (N + 1) + m + o))) off[q * w + p] = 0
    }
    shores(off, w, d)
    return ran({rect, off, level, deep: 0, from: [x0 + i, z0 + j], far: 1}, land)
}
/** metres from the edge of what is 0: outwards over it, inwards under it (two passes each way) */
function shores(off: Float32Array, w: number, d: number) {
    const wet = Uint8Array.from(off, v => v === 0 ? 1 : 0), S = 1 / Land.FINE, D = S * Math.SQRT2
    const spread = (from: (k: number) => boolean) => {
        const o = Float32Array.from(off, (_, k) => from(k) ? 0 : 99)
        for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) { const k = b * w + a; if (a) o[k] = Math.min(o[k], o[k - 1] + S); if (b) { o[k] = Math.min(o[k], o[k - w] + S); if (a) o[k] = Math.min(o[k], o[k - w - 1] + D); if (a < w - 1) o[k] = Math.min(o[k], o[k - w + 1] + D) } }
        for (let b = d - 1; b >= 0; b--) for (let a = w - 1; a >= 0; a--) { const k = b * w + a; if (a < w - 1) o[k] = Math.min(o[k], o[k + 1] + S); if (b < d - 1) { o[k] = Math.min(o[k], o[k + w] + S); if (a < w - 1) o[k] = Math.min(o[k], o[k + w + 1] + D); if (a) o[k] = Math.min(o[k], o[k + w - 1] + D) } }
        return o
    }
    const out = spread(k => !!wet[k]), in_ = spread(k => !wet[k])
    for (let k = 0; k < off.length; k++) off[k] = wet[k] ? -in_[k] : out[k]
}
/** how far the water has to go in it */
function ran(p: Pond, land: Land): Pond {
    const w = p.rect[2] - p.rect[0] + 1, half = land.like.size / 2, F = Land.FINE
    for (let k = 0; k < p.off.length; k++) if (p.off[k] < 0) p.far = Math.max(p.far, Math.hypot((k % w + p.rect[0]) / F - half - p.from[0], (Math.floor(k / w) + p.rect[1]) / F - half - p.from[1]))
    return p
}

/** What a stroke makes: one touch in a hollow fills it; else a pond as it was painted. `water`: how high water stands at a place already (null: none) */
export function pond(at: number[], wide: number, land: Land, water: (x: number, z: number) => number | null = () => null): Pond | null {
    if (at.length <= 4 && Math.hypot(at[at.length - 2] - at[0], at[at.length - 1] - at[1]) < 1) { const own = hollow(at[0], at[1], land); if (own) return own }
    const r = Math.max(1, wide / 2), half = land.like.size / 2, F = Land.FINE, xs = at.filter((_, k) => !(k % 2)), zs = at.filter((_, k) => k % 2), more = r + REACH + 1, c = (v: number) => Math.min(land.side - 1, Math.max(0, Math.round((v + half) * F)))
    const rect: Rect = [c(Math.min(...xs) - more), c(Math.min(...zs) - more), c(Math.max(...xs) + more), c(Math.max(...zs) + more)], w = rect[2] - rect[0] + 1, d = rect[3] - rect[1] + 1, off = new Float32Array(w * d).fill(99)
    for (let s = 0; s < Math.max(1, xs.length - 1); s++) {
        const [ax, az, bx, bz] = [xs[s], zs[s], xs[s + 1] ?? xs[s], zs[s + 1] ?? zs[s]], ll = (bx - ax) ** 2 + (bz - az) ** 2
        for (let q = Math.max(0, c(Math.min(az, bz) - more) - rect[1]); q <= Math.min(d - 1, c(Math.max(az, bz) + more) - rect[1]); q++) for (let p = Math.max(0, c(Math.min(ax, bx) - more) - rect[0]); p <= Math.min(w - 1, c(Math.max(ax, bx) + more) - rect[0]); p++) {
            const x = (p + rect[0]) / F - half, z = (q + rect[1]) / F - half, t = ll ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ll)) : 0, k = q * w + p
            off[k] = Math.min(off[k], Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)) - r)
        }
    }
    // (no shore is a compass's: it goes in and out a little)
    const own = Math.min(0.9, r * 0.28)
    let level = Infinity, stands = Infinity
    for (let k = 0; k < off.length; k++) {
        if (off[k] > REACH + 1) continue
        const x = (k % w + rect[0]) / F - half, z = (Math.floor(k / w) + rect[1]) / F - half
        off[k] += own * 2 * (noise(x / 3.1, z / 3.1) - 0.5) + own * 0.8 * (noise(x / 1.2 + 40, z / 1.2) - 0.5)
        const there = off[k] < 0.4 ? water(x, z) : null
        if (there !== null) stands = Math.min(stands, there); else if (off[k] >= 0 && off[k] < 0.7) level = Math.min(level, land.height(x, z) - UNDER_RIM)
    }
    // (its bed goes down from the shore, not from the edge of each stroke)
    const in_ = Float32Array.from(off, v => v < 0 ? 0 : 99)
    shores(in_, w, d)
    for (let turn = 0; turn < 2; turn++) { const was = in_.slice(); for (let q = 1; q < d - 1; q++) for (let p = 1; p < w - 1; p++) { const k = q * w + p; if (was[k] < 0) in_[k] = (was[k] * 2 + was[k - 1] + was[k + 1] + was[k - w] + was[k + w]) / 6 } }
    for (let k = 0; k < off.length; k++) if (off[k] < 0) off[k] = Math.min(-0.01, in_[k])
    if (stands < Infinity) level = stands
    if (!isFinite(level)) return null
    return ran({rect, off, level, deep: Math.min(2.6, 0.55 + r * 0.26), from: [at[0], at[1]], far: 1}, land)
}

/** Digs it (if it is to be dug) and says so in the ground's state. The samples it changed */
export function fill(p: Pond, state: GroundState, /** (its pictures are sent by who asks) */ quiet = false): Rect {
    const {land, n, data} = state, w = p.rect[2] - p.rect[0] + 1, half = land.like.size / 2, F = Land.FINE, bank = 1.4
    p.off.forEach((d, k) => {
        if (d > REACH) return
        const i = k % w + p.rect[0], j = Math.floor(k / w) + p.rect[1], at = j * n + i, was = land.samples[at * 2]
        if (p.deep) {
            if (d < 0) land.samples[at * 2] = Math.min(was, p.level - p.deep * Math.min(1, -d / Math.max(0.9, p.deep * 1.5)) ** 0.8)
            else if (d < bank) { const t = d / bank, s = t * t * (3 - 2 * t); land.samples[at * 2] = Math.max(p.level + 0.05 * Math.min(1, d * 4), (p.level + 0.05) * (1 - s) + was * s) }
        }
        if (d < (p.deep ? 1 : 0.3)) state.level(at, p.level)
        // (one that came by itself has a bed of sand, and the sand about it stays: no stream's gravel, no bank that turns green)
        if (quiet) return
        const near = Math.round(255 * (1 - Math.max(0, d) / REACH))
        if (near > data[at * 4]) { data[at * 4] = near; data[at * 4 + 1] = Math.max(1, Math.round(255 * Math.min(1, Math.hypot(i / F - half - p.from[0], j / F - half - p.from[1]) / p.far))) }
    })
    if (!quiet) state.map.needsUpdate = state.levels.needsUpdate = true
    return p.rect
}

/** Its water: a sheet at its level, row by row, a little wider than it is (where the ground is higher none is seen). The same as a stream's (`ribbon`), but it goes nowhere */
export function sheet(p: Pond, land: Land, wider = 0.5, EACH = 2): BufferGeometry {
    const w = p.rect[2] - p.rect[0] + 1, d = p.rect[3] - p.rect[1] + 1, half = land.like.size / 2, F = Land.FINE, at: number[] = [], s: number[] = [], f: number[] = [], nn: number[] = [], idx: number[] = []
    const wet = (a: number, b: number) => { for (let q = b; q < Math.min(d, b + EACH); q++) for (let i = a; i < Math.min(w, a + EACH); i++) if (p.off[q * w + i] < wider) return true; return false }
    for (let b = 0; b < d; b += EACH) for (let a = 0; a < w; a += EACH) {
        if (!wet(a, b)) continue
        const from = a
        // (as long as it goes, but not so long that where the water got to is told wrong)
        while (a + EACH < w && a - from < 24 && wet(a + EACH, b)) a += EACH
        const [x0, x1, z0, z1] = [from + p.rect[0], a + EACH + p.rect[0], b + p.rect[1], b + EACH + p.rect[1]].map(v => (v - 0.5) / F - half), k = at.length / 3
        for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { at.push(x, p.level, z); s.push(x, z, 0, Math.min(1, Math.hypot(x - p.from[0], z - p.from[1]) / p.far)); f.push(0.1, 0.06); nn.push(0, 1, 0) }
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(at, 3))
    g.setAttribute('normal', new Float32BufferAttribute(nn, 3))
    g.setAttribute('stream', new Float32BufferAttribute(s, 4))
    g.setAttribute('flow', new Float32BufferAttribute(f, 2))
    g.setIndex(idx)
    return g
}
/** places on its shore, all round it: about one each `every` metres */
export function shore(p: Pond, land: Land, every = 0.5): {x: number, z: number}[] {
    const w = p.rect[2] - p.rect[0] + 1, half = land.like.size / 2, F = Land.FINE, cells = new Map<string, {x: number, z: number}>()
    p.off.forEach((d, k) => { if (Math.abs(d) < 0.2) { const x = (k % w + p.rect[0]) / F - half, z = (Math.floor(k / w) + p.rect[1]) / F - half, key = Math.floor(x / every) + ',' + Math.floor(z / every); if (!cells.has(key)) cells.set(key, {x, z}) } })
    return [...cells.values()]
}
