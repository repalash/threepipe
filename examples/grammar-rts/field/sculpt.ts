import {Land} from './land.js'

// Shaping the land by hand, so much a second while the brush is held. After Shadeland's terrain (https://github.com/xikhar/shadeland,
// src/world/terrain.js and island.js), ported to our samples:
//   MIT License, Copyright (c) 2026 Shikhar. Permission is hereby granted, free of charge, to any person obtaining a copy of this software
//   and associated documentation files, to deal in the Software without restriction, including without limitation the rights to use, copy,
//   modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, subject to the above copyright notice and this
//   permission notice being included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT
//   WARRANTY OF ANY KIND.
// Raised ground slides until it lies at a slope of its own, with spurs and gullies; dug ground slides in; a cliff rises in blocks.
// Ours: any size of map, what is flat and what is water is told (`zero`), a stroke is kept as what it changed (`Shape`).

export type Shaping = 'raise' | 'lower' | 'push' | 'smooth' | 'flatten' | 'cliff' | 'roughen'
export interface Work {tool: Shaping, x: number, z: number, radius: number, /** metres a second in the middle (raise, lower, cliff); else how briskly, 1 is brisk */ strength: number, /** seconds */ dt: number, /** what flatten and cliff aim at */ level: number, /** push: how far */ dx: number, dz: number}
/** a part of the samples: x0, z0 to x1, z1, both in it */
type Part = [x0: number, z0: number, x1: number, z1: number]
/** what a stroke changed: heights in 1/256 m, by rows */
export interface Shape {part: Part, by: Int16Array}

const TAU = Math.PI * 2, C = 1 / Land.FINE
const clamp = (x: number, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const hash2 = (x: number, y: number, seed: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 974711) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296 }

const PERM = new Uint8Array(512), GRAD_X = new Float32Array(256), GRAD_Z = new Float32Array(256)
for (let i = 0; i < 256; i++) PERM[i] = i
for (let i = 255; i > 0; i--) { const j = Math.floor(hash2(i, 5, 11) * (i + 1)), t = PERM[i]; PERM[i] = PERM[j]; PERM[j] = t }
PERM.copyWithin(256, 0, 256)
for (let i = 0; i < 256; i++) { GRAD_X[i] = 1.5 * Math.cos(i / 256 * TAU); GRAD_Z[i] = 1.5 * Math.sin(i / 256 * TAU) }
/** gradient noise, about -1 to 1 */
function noise(x: number, z: number, seed = 0): number {
    const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
    const s = PERM[seed & 255] + (seed >> 8), a = PERM[i + s & 255], b = PERM[i + 1 + s & 255], k = j + s * 7 & 255, l = k + 1 & 255, g0 = PERM[a + k], g1 = PERM[b + k], g2 = PERM[a + l], g3 = PERM[b + l]
    const p = GRAD_X[g0] * fx + GRAD_Z[g0] * fz, q = GRAD_X[g1] * (fx - 1) + GRAD_Z[g1] * fz, r = GRAD_X[g2] * fx + GRAD_Z[g2] * (fz - 1), t = GRAD_X[g3] * (fx - 1) + GRAD_Z[g3] * (fz - 1), m = p + (q - p) * u
    return m + (r + (t - r) * u - m) * v
}
const CELL = 5.2, BLOCKS = 128
let jitter: Float32Array | null = null
/** blocks of rock: each pushed in or out by its own amount, narrow joints between; [-1 … 1, 0 … 1] */
function crag(x: number, z: number, out: [number, number]) {
    const J = jitter ??= Float32Array.from({length: BLOCKS * BLOCKS * 4}, (_, k) => { const v = hash2((k >> 2) % BLOCKS, Math.floor(k / 4 / BLOCKS), 31 + (k & 3)); return k & 2 ? v : 0.1 + 0.8 * v })
    const u = x / CELL, v = z / CELL, i0 = Math.floor(u), j0 = Math.floor(v)
    let near = 1e9, w = 0, a = 0, b = 0
    for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
        const c = ((j & BLOCKS - 1) * BLOCKS + (i & BLOCKS - 1)) * 4, x0 = i + J[c] - u, z0 = j + J[c + 1] - v, d = Math.sqrt(x0 * x0 + z0 * z0) * CELL
        if (d > near + 1.2) continue
        if (d < near - 1.2) w = a = b = 0
        near = Math.min(near, d)
        const k = Math.exp(-5 * d)
        w += k; a += k * J[c + 2]; b += k * J[c + 3]
    }
    out[0] = a / w * 2 - 1
    out[1] = b / w
}
function blur(f: Float32Array, w: number, h: number, r: number, tmp: Float32Array) {
    const line = (src: Float32Array, dst: Float32Array, o: number, step: number, n: number) => {
        let sum = 0
        for (let k = -r; k <= r; k++) sum += src[o + clamp(k, 0, n - 1) * step]
        for (let i = 0; i < n; i++) { dst[o + i * step] = sum / (2 * r + 1); sum += src[o + Math.min(i + r + 1, n - 1) * step] - src[o + Math.max(i - r, 0) * step] }
    }
    for (let pass = 0; pass < 2; pass++) { for (let j = 0; j < h; j++) line(f, tmp, j * w, 1, w); for (let i = 0; i < w; i++) line(tmp, f, i, w, h) }
}
/** rough ground about 0: humps so wide with creases between, smaller ones on those */
function relief(x: number, z: number, wave: number) { let sum = 0; for (let w = wave, seed = 61, high = 1; w > 0.9 && seed < 65; w /= 2.3, high *= 0.75, seed++) sum += w * high * (0.2 * Math.abs(noise(x / w, z / w, seed)) + 0.2 * noise(z / w, x / w, seed) - 0.05); return sum }
const catmull = (a: number, b: number, c: number, d: number, x: number) => b + 0.5 * x * (c - a + x * (2 * a - 5 * b + 4 * c - d + x * (3 * (b - c) + d - a)))
function cubic(f: Float32Array, w: number, h: number, u: number, v: number) {
    const i = clamp(Math.floor(u), 1, w - 3), j = clamp(Math.floor(v), 1, h - 3), s = clamp(u - i), a = (j - 1) * w + i, b = a + w, c = b + w, d = c + w, r = (o: number) => catmull(f[o - 1], f[o], f[o + 1], f[o + 2], s)
    return catmull(r(a), r(b), r(c), r(d), clamp(v - j))
}
/** 1 for a brush that models a knoll or a pool, 0 for one that makes hills */
const smallness = (radius: number) => smoothstep(6, 2, radius)

class Extent {
    x0 = 1e9; z0 = 1e9; x1 = -1; z1 = -1
    reset() { this.x0 = this.z0 = 1e9; this.x1 = this.z1 = -1 }
    add(i: number, j: number) { if (i < this.x0) this.x0 = i; if (i > this.x1) this.x1 = i; if (j < this.z0) this.z0 = j; if (j > this.z1) this.z1 = j }
    merge(o: Extent) { if (o.x1 >= o.x0) { this.add(o.x0, o.z0); this.add(o.x1, o.z1) } }
    get part(): Part | null { return this.x1 >= this.x0 ? [this.x0, this.z0, this.x1, this.z1] : null }
}
interface Pile {sign: 1 | -1, radius: number, i: number, j: number, reach: number, top: number, crown: number}
interface Flow {x0: number, z0: number, x1: number, z1: number, pile: Pile, found: Extent, turn: number, row: number}

const LUMPS = 32, CROWN = 0.42, PATCH = 0.5, /** samples of sliding ground one step may work through */ SWEEP = 36000, CREASE = 0.02, /** how far down one can dig, how high a hill gets (metres from where it began) */ DEEP = 9, HIGH = 34

export class Sculpt {
    private _n: number
    private _S: Float32Array
    /** the heights before this stroke */
    private _B: Float32Array
    private _C: Float32Array
    private _K: Uint8Array | null = null
    private _patches: number
    private _lump = new Float32Array((LUMPS + 1) ** 2)
    private _row = new Float32Array(LUMPS + 1)
    private _profile = new Float32Array(800)
    private _strata = new Float32Array(800)
    private _eased = 0
    private _stroke = 0
    private _hub: {x: number, z: number, radius: number, ground: number, spot: [number, number], held: number} | null = null
    private _flow: Flow | null = null
    private _now = new Extent()
    private _all = new Extent()
    private _work = {old: new Float32Array(0), mask: new Float32Array(0), work: new Float32Array(0), tmp: new Float32Array(0)}

    /** `zero`: the height the gentle foot of a slope is at: the sea's, or null: that of the ground where a stroke begins */
    constructor(private _land: Land, private _zero: number | null = null) {
        const n = this._n = _land.side
        this._S = _land.samples
        this._B = new Float32Array(n * n)
        for (let o = 0; o < n * n; o++) this._B[o] = this._S[o * 2]
        this._patches = Math.ceil(n * C / PATCH) + 2
        this._C = new Float32Array(this._patches ** 2)
    }
    /** it is still this land's */
    of(land: Land) { return land === this._land && land.samples === this._S }

    /** what stands there and keeps its ground: middle, width, depth (metres); set before a stroke */
    private _kept: [x: number, z: number, wide: number, deep: number][] = []
    private _by: [number, number, number, number][] = []
    /** 0 under a house, 1 from two metres off it */
    private _free(i: number, j: number) {
        let k = 1
        for (const [a, b, w, d] of this._by) { const x = Math.max(0, Math.abs(i - a) - w), z = Math.max(0, Math.abs(j - b) - d); if (x > 8 || z > 8) continue; k = Math.min(k, smoothstep(0, 8, Math.sqrt(x * x + z * z))) }
        return k
    }
    /** a new landform begins */
    begin(kept: [x: number, z: number, wide: number, deep: number][] = []) { this._kept = kept.map(([x, z, w, d]) => [this._index(x), this._index(z), w / 2 * Land.FINE, d / 2 * Land.FINE]); this._stroke++; this._hub = this._flow = null; this._C.fill(0); this._K?.fill(0); this._all.reset() }
    /** one moment of the brush; the samples that are other now */
    brush({tool, x, z, radius, strength, dt, level, dx, dz}: Work): Part | null {
        const hub = this._hub ??= {x, z, radius, ground: this._land.height(x, z), spot: [x, z], held: 0}
        hub.x = x; hub.z = z
        if (Math.hypot(x - hub.spot[0], z - hub.spot[1]) > radius * 0.4) { hub.spot = [x, z]; hub.held = 0 }
        hub.held += dt
        this._now.reset()
        const ci = this._index(x), cj = this._index(z), far = (radius * 2.5 + 8) * Land.FINE
        this._by = this._kept.filter(([a, b, w, d]) => Math.abs(a - ci) < w + far && Math.abs(b - cj) < d + far)
        if (tool === 'raise' || tool === 'lower') this._pile(tool === 'raise' ? 1 : -1, x, z, radius, strength * dt)
        else if (tool === 'cliff') this._cliff(x, z, radius, strength * dt, level)
        else if (tool === 'push') { const steps = Math.ceil(Math.hypot(dx, dz) / (radius * 0.2)); for (let i = 0; i < steps; i++) this._shove(tool, x + dx * (i / steps - 1), z + dz * (i / steps - 1), radius, Math.min(1, strength), level, dx / steps, dz / steps) } else this._shove(tool, x, z, radius, strength * dt, level, 0, 0)
        this._all.merge(this._now)
        return this._now.part
    }
    /** how far this stroke has moved a sample */
    by(o: number) { return this._S[o * 2] - this._B[o] }
    /** ground that still slides comes to rest a little more; null: it lies */
    rest(): Part | null {
        const f = this._flow
        if (!f) return null
        this._now.reset()
        this._slump(f.x0, f.z0, f.x1, f.z1, f.pile)
        this._all.merge(this._now)
        return this._now.part ?? [f.x0, f.z0, f.x0, f.z0]
    }
    /** the stroke is over: what it changed (null: nothing) */
    end(): Shape | null {
        const p = this._all.part, n = this._n, {_S: S, _B: B} = this
        this._flow = this._hub = null
        if (!p) return null
        const w = p[2] - p[0] + 1, by = new Int16Array(w * (p[3] - p[1] + 1))
        let some = false
        for (let j = p[1], k = 0; j <= p[3]; j++) for (let i = p[0]; i <= p[2]; i++, k++) {
            const o = j * n + i, v = by[k] = clamp(Math.round((S[o * 2] - B[o]) * 256), -32000, 32000)
            some ||= v !== 0
            // (exactly as it will be when it is opened again)
            S[o * 2] = B[o] = B[o] + v / 256
        }
        this._all.reset()
        return some ? {part: p, by} : null
    }
    /** the ground was changed by something else there (or everywhere) */
    moved(p: Part = [0, 0, this._n - 1, this._n - 1]) { for (let j = p[1]; j <= p[3]; j++) for (let i = p[0]; i <= p[2]; i++) { const o = j * this._n + i; this._B[o] = this._S[o * 2] } }

    private _border(i: number, j: number) { const n = this._n, b = smoothstep(0, 14 * Land.FINE, Math.min(i, j, n - 1 - i, n - 1 - j)); return this._by.length ? b * this._free(i, j) : b }
    private _index(v: number) { return v * Land.FINE + (this._n - 1) / 2 }
    private get _foot() { return this._zero ?? this._hub!.ground }

    /** the brush's weights over the ground about it */
    private _block(x: number, z: number, radius: number, margin: number) {
        const n = this._n, ci = this._index(x), cj = this._index(z), r = radius / C, i0 = clamp(Math.floor(ci - r) - margin, 0, n - 1), i1 = clamp(Math.ceil(ci + r) + margin, 0, n - 1), j0 = clamp(Math.floor(cj - r) - margin, 0, n - 1), j1 = clamp(Math.ceil(cj + r) + margin, 0, n - 1), w = i1 - i0 + 1, h = j1 - j0 + 1
        if (this._work.old.length < w * h) { const room = Math.ceil(w * h * 1.6), a = () => new Float32Array(room); this._work = {old: a(), mask: a(), work: a(), tmp: a()} }
        const {old, mask} = this._work
        for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) {
            old[o] = this._S[((j0 + j) * n + i0 + i) * 2]
            const di = i0 + i - ci, dj = j0 + j - cj
            let q = (di * di + dj * dj) / (r * r)
            mask[o] = 0
            if (q >= 1) continue
            q *= 1 + 0.42 * q * (0.5 + 0.5 * noise((i0 + i) * 0.21, (j0 + j) * 0.21, 12))
            if (q < 1) mask[o] = (1 - q) * (1 - q) * this._border(i0 + i, j0 + j)
        }
        return {i0, j0, w, h}
    }
    /** moves what is there about: push, smooth, flatten, roughen */
    private _shove(tool: Shaping, x: number, z: number, radius: number, amount: number, level: number, dx: number, dz: number) {
        const n = this._n, S = this._S, own = tool === 'smooth' || tool === 'roughen', brisk = 1 + 1.5 * smallness(radius), wave = clamp(0.5 * radius, 1.3, 12), span = Math.ceil((tool === 'roughen' ? 0.23 * wave : 0.2 + 0.1 * radius) / C)
        const {i0, j0, w, h} = this._block(x, z, radius, tool === 'push' ? Math.ceil(Math.hypot(dx, dz) / C) + 3 : own ? span * 2 : 1), {old, mask, work, tmp} = this._work
        if (own) { work.set(old.subarray(0, w * h)); blur(work, w, h, span, tmp) }
        if (tool === 'push') { blur(mask, w, h, radius > 2 ? 2 : 1, tmp); for (let i = 0; i < w; i++) mask[i] = mask[(h - 1) * w + i] = 0; for (let j = 0; j < h; j++) mask[j * w] = mask[j * w + w - 1] = 0 }
        const depth = amount * Math.min(0.2 + 0.35 * radius, 1.6), low = this._foot - DEEP, high = this._foot + HIGH
        for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
            const o = j * w + i, m = mask[o], a = old[o], p = ((j0 + j) * n + i0 + i) * 2
            let v: number
            if (tool === 'push') {
                // carries what is there along, and a heap of loose ground before it that leaves a hollow where it was taken up
                const next = Math.max(0, cubic(mask, w, h, i - dx / C, j - dz / C))
                if (m <= 0 && next <= 0) continue
                v = cubic(old, w, h, i - amount * m * dx / C, j - amount * m * dz / C) + depth * (next - m)
            } else if (m <= 0) continue
            else if (tool === 'flatten') v = lerp(a, level, 1 - Math.exp(-8 * amount * m))
            else if (tool === 'smooth') v = lerp(a, work[o], 1 - Math.exp(-9 * brisk * amount * m))
            else v = lerp(a, work[o] + relief((i0 + i) * C, (j0 + j) * C, wave), 1 - Math.exp(-5 * brisk * amount * m))
            v = v > a ? Math.max(a, Math.min(v, high)) : Math.min(a, Math.max(v, low))
            if (v !== a) { S[p] = v; this._now.add(i0 + i, j0 + j) }
        }
        if (tool === 'push') this._slump(i0, j0, i0 + w - 1, j0 + h - 1, {sign: 1, radius, i: this._index(x), j: this._index(z), reach: radius / C, top: high, crown: 0})
    }
    /** raises (1) or digs (-1): a lumpy patch that belongs to the ground, so that nothing comes out round */
    private _pile(sign: 1 | -1, x: number, z: number, radius: number, amount: number) {
        const n = this._n, S = this._S, B = this._B, L = this._lump, row = this._row, N = LUMPS + 1, seed = 41 + this._stroke * 7, ci = this._index(x), cj = this._index(z), r = radius / C, mesh = LUMPS / (2 * r), small = smallness(radius), hub = this._hub!
        const held = sign < 0 ? smoothstep(0.2, 1.2, hub.held) : 0, peak = (1.2 + 0.25 * small) * amount, foot = this._foot, bed = hub.ground - Math.min(DEEP, 1.2 + radius * 0.55), top0 = foot + HIGH
        for (let b = 0, k = 0; b < N; b++) for (let a = 0; a < N; a++, k++) {
            const u = 2 * a / LUMPS - 1, v = 2 * b / LUMPS - 1, d = u * u + v * v
            if (d >= 1) { L[k] = 0; continue }
            const s = x / radius + u, t = z / radius + v, lump = noise(s / 0.75, t / 0.75, seed) + 0.2 * noise(s / 0.29, t / 0.29, seed + 8), q = clamp(d * (1.25 + 0.75 * lump) + 0.25 * lump)
            L[k] = peak * (1 - q) * lerp(1 - q, 1 + q, held) * this._border(ci + u * r, cj + v * r)
        }
        const i0 = clamp(Math.ceil(ci - r), 0, n - 1), i1 = clamp(Math.floor(ci + r), 0, n - 1), j0 = clamp(Math.ceil(cj - r), 0, n - 1), j1 = clamp(Math.floor(cj + r), 0, n - 1)
        let top = -Infinity, thick = 0
        for (let j = j0; j <= j1; j++) {
            const v = (j - cj + r) * mesh, b = Math.min(v | 0, LUMPS - 1)
            for (let a = 0; a < N; a++) row[a] = lerp(L[b * N + a], L[b * N + N + a], v - b)
            for (let i = i0; i <= i1; i++) {
                const u = (i - ci + r) * mesh, a = Math.min(u | 0, LUMPS - 1), m = lerp(row[a], row[a + 1], u - a), o = j * n + i, was = S[o * 2]
                if (m > 0) {
                    // (it grows more slowly as the pile outgrows its brush)
                    const tall = (was - B[o]) / Math.max(radius, 2.6), rate = m / (1 + (1.5 + 1.5 * small) * tall * tall)
                    const now = sign > 0 ? Math.max(was, was + rate * clamp((top0 - was) / 6)) : was - rate * clamp((was - bed) / 1.5)
                    if (now !== was) { S[o * 2] = now; this._now.add(i, j) }
                }
                const h = sign * S[o * 2]
                if (h > top) { top = h; thick = Math.abs(S[o * 2] - B[o]) }
            }
        }
        this._slump(i0, j0, i1, j1, {sign, radius, i: ci, j: cj, reach: r, top, crown: CROWN * thick})
    }

    /** how the slope at which ground lies changes with height: gentle at the foot, then treads and risers */
    private _ease(radius: number) {
        if (this._eased === radius) return
        this._eased = radius
        const gentle = lerp(0.27, 0.62, smallness(radius)), foot = clamp(0.45 * radius, 0.8, 5.5), step = clamp(0.32 * radius, 0.7, 5)
        for (let i = 0; i < 800; i++) {
            const h = i / 16 - 10, wave = noise(h / step, 0.5, 67) + 0.6 * noise(h / step * 2.7, 0.5, 68)
            this._profile[i] = h < 0.3 ? lerp(1.4, gentle, smoothstep(-2, -0.4, h)) : lerp(gentle, 1, smoothstep(0.5, 0.5 + foot, h))
            this._strata[i] = 1 + clamp(2.2 * wave, -0.6, 0.7) * smoothstep(0.5, 0.8 + 0.5 * foot, h)
        }
    }
    private _restAt(i: number, j: number) {
        const half = (this._n - 1) / 2 * C, P = this._patches, u = i * C / PATCH, v = j * C / PATCH, a = u | 0, b = v | 0, k = b * P + a, K = this._C
        const at = (o: number, x: number, z: number) => K[o] || (K[o] = this._restNear(x * PATCH - half, z * PATCH - half))
        return lerp(lerp(at(k, a, b), at(k + 1, a + 1, b), u - a), lerp(at(k + P, a, b + 1), at(k + P + 1, a + 1, b + 1), u - a), v - b)
    }
    /** gentle along a few ridges that run out from the brush, steep between: a pile sends out spurs, those smaller ones, and those again */
    private _restNear(x: number, z: number) {
        const {x: cx, z: cz, radius} = this._hub!, L = clamp(radius / 12, 0.14, 1.6), seed = 41 + this._stroke * 7
        const u = x + 4 * L * noise(x / 17 / L, z / 17 / L, seed + 1) + 1.2 * L * noise(x / 6 / L, z / 6 / L, seed + 7), v = z + 4 * L * noise(x / 17 / L, z / 17 / L, seed + 2) + 1.2 * L * noise(x / 6 / L, z / 6 / L, seed + 8)
        const dx = (u - cx) / L, dz = (v - cz) / L, r = Math.sqrt(dx * dx + dz * dz + 1), turn = (0.85 + r / 70) / r, p = dx * turn + 0.03 * cx / L, q = dz * turn + 0.03 * cz / L, spur = (k: number, s: number) => smoothstep(0, 0.4, Math.abs(noise(p * k, q * k, s)))
        const flank = 0.7 + 0.2 * clamp(1.5 * noise(x / 27 / L, z / 27 / L, seed + 5), -1, 1)
        let rest = lerp(0.36, 1.25 * flank, spur(1, seed + 3)) * (1 + 0.4 * noise(x / 12 / L, z / 12 / L, seed + 6))
        for (let k = 2, least = Math.max(0.9, 1.2 * L); k <= 16; k *= 2) { const on = smoothstep(least, 2 * least, r * L / k); if (on) rest *= 1 + on * lerp(-0.4, 0.3, spur(k, seed + 9 + k)) }
        return lerp(0.55, clamp(rest, 0.26, 1.15), smoothstep(1, 5, r)) * (1 + 0.3 * smallness(radius))
    }
    /** Fresh ground spreads until it lies at its slope (dug: the ground about the hole slides in). What was there before never moves. In quarters outward from the brush; what is too much for one step goes on in the next */
    private _slump(i0: number, j0: number, i1: number, j1: number, pile: Pile) {
        const n = this._n, start = (x0: number, z0: number, x1: number, z1: number): Flow => this._flow = {x0, z0, x1, z1, pile, found: new Extent(), turn: 0, row: -1}
        let f = this._flow
        if (!f || f.pile.sign !== pile.sign || f.x0 > i1 || f.x1 < i0 || f.z0 > j1 || f.z1 < j0) f = start(i0, j0, i1, j1)
        f.pile = pile
        i0 = Math.max(1, Math.min(i0, f.x0) - 8); i1 = Math.min(n - 2, Math.max(i1, f.x1) + 8)
        j0 = Math.max(1, Math.min(j0, f.z0) - 8); j1 = Math.min(n - 2, Math.max(j1, f.z1) + 8)
        this._ease(pile.radius)
        const ci = clamp(Math.round(pile.i), i0, i1), cj = clamp(Math.round(pile.j), j0, j1), lap = Math.min(8, Math.ceil(pile.reach / 4)), moved = new Extent()
        for (let room = SWEEP; room > 0 && f.turn < 4;) {
            const di = f.turn & 1 ? 1 : -1, dj = f.turn & 2 ? 1 : -1, i2 = di > 0 ? i1 : i0, j2 = dj > 0 ? j1 : j0, a = clamp(ci - lap * di, i0, i1), b = f.row < 0 ? clamp(cj - lap * dj, j0, j1) : f.row, wide = (i2 - a) * di + 1, rows = Math.min((j2 - b) * dj + 1, Math.ceil(room / wide))
            if (rows > 0) this._spread(a, b, i2, b + dj * (rows - 1), di, dj, pile, moved)
            room -= Math.max(1, rows) * wide
            f.row = b + dj * rows
            if ((j2 - f.row) * dj >= 0) continue
            f.turn++
            f.row = -1
        }
        f.found.merge(moved)
        if (moved.part) { f.x0 = Math.min(f.x0, moved.x0); f.x1 = Math.max(f.x1, moved.x1); f.z0 = Math.min(f.z0, moved.z0); f.z1 = Math.max(f.z1, moved.z1) }
        if (f.turn > 3) { const p = f.found.part; if (p) start(...p); else this._flow = null }
        this._now.merge(moved)
    }
    private _spread(i0: number, j0: number, i1: number, j1: number, di: number, dj: number, pile: Pile, moved: Extent) {
        const n = this._n, S = this._S, B = this._B, F = this._profile, T = this._strata, {sign: s, crown} = pile, bed = s > 0 ? 0 : 0.12, summit = pile.top - crown, crease = Math.max(CREASE, 0.48 / pile.reach), foot = this._foot, high = foot + HIGH
        const fresh = (o: number) => s * (S[o * 2] - B[o]) >= 0.005
        for (let j = j0; (j1 - j) * dj >= 0; j += dj) for (let i = i0, o = j * n + i0; (i1 - i) * di >= 0; i += di, o += di) {
            const own = s * S[o * 2], west = s * S[o * 2 - 2], east = s * S[o * 2 + 2], north = s * S[(o - n) * 2], south = s * S[(o + n) * 2]
            let h = own, a = west > east ? west : east, b = north > south ? north : south, up = a > b ? a : b
            if (up > h) {
                const share = this._restAt(i, j), at = clamp((s * up - foot + 10) * 16, 0, 799), level = clamp(at + 50 * share - 25, 0, 799)
                let rest = (bed + share * F[at | 0] * T[level | 0]) * C
                if (crown > 0 && up > summit) { const away = Math.hypot(i - pile.i, j - pile.j) / pile.reach; if (away < 1.4) rest *= lerp(Math.sqrt(Math.max(0, pile.top - up) / crown + 0.03), 1, smoothstep(1, 1.4, away)) }
                const steepX = a > h ? a - h : 0, steepZ = b > h ? b - h : 0
                if (steepX * steepX + steepZ * steepZ > rest * rest * 1.0001) {
                    // only moved ground pushes on; a pile on a slope thins out downhill
                    const bed0 = s * B[o]
                    let da = 0, db = 0
                    a = b = -1e3
                    if (fresh(o + 1)) { a = east; da = s * B[o + 1] - bed0 }
                    if (west > a && fresh(o - 1)) { a = west; da = s * B[o - 1] - bed0 }
                    if (fresh(o - n)) { b = north; db = s * B[o - n] - bed0 }
                    if (south > b && fresh(o + n)) { b = south; db = s * B[o + n] - bed0 }
                    up = a > b ? a : b
                    if (up > h) {
                        if (da < 0) da = 0
                        if (db < 0) db = 0
                        const slope = Math.sqrt(da * da + db * db), fall = Math.max(rest, slope + Math.min(0.6 * slope, 0.35 * Math.max(0.1 * C, C - slope))), gap = a - b
                        h = Math.max(h, gap >= fall || -gap >= fall ? up - fall : (a + b - Math.sqrt(2 * fall * fall - gap * gap)) / 2)
                    }
                }
            }
            // (pools between the spurs silt up; sharp crests lose their edge)
            if (s > 0 && h - B[o] > 0.05) { const low = Math.min(west, east, north, south); if (low > h) h = low }
            if (h - s * B[o] > 0.05) { const bend = (west + east + north + south) / 4 - h, sharp = bend > 0 ? bend - crease : bend + crease; if (bend * sharp > 0) h += 0.3 * sharp }
            if (h > own && s > 0) h = Math.max(own, Math.min(h, high))
            const move = this._by.length ? (h - own) * this._free(i, j) : h - own
            if (move < 5e-4 && move > -5e-4) continue
            S[o * 2] = s * (own + move)
            moved.add(i, j)
        }
    }
    /** lifts a plateau about `level`; each place has a goal of its own, so rubbing on settles it. Its wall steps from block to block, with ledges and gullies */
    private _cliff(x: number, z: number, radius: number, amount: number, level: number) {
        const n = this._n, S = this._S, K = this._K ??= new Uint8Array(n * n * 4), reach = radius + 4, one: [number, number] = [0, 0], fine: [number, number] = [0, 0], blend = 1 - Math.exp(-1.5 * amount), half = (n - 1) / 2 * C, hub = this._hub!
        const lift = level - hub.ground, wild = smoothstep(2, 6, lift) * smoothstep(3, 8, hub.radius), roll = wild * Math.min(1.6, 0.08 * lift), broad = smoothstep(2.5, 6, hub.radius), dense = lerp(2.4, 1, broad), jut = lerp(0.35, 0.6, broad), at = (v: number) => clamp(Math.round(this._index(v)), 0, n - 1)
        const i0 = at(x - reach), i1 = at(x + reach), j0 = at(z - reach), j1 = at(z + reach)
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const o = j * n + i, a = S[o * 2], wx = i * C - half, wz = j * C - half, dx = wx - x, dz = wz - z, out = Math.sqrt(dx * dx + dz * dz) - radius * 0.8
            if (out > reach - radius * 0.8 || level + 0.6 + roll - 4.5 * Math.max(0, out - 4.4) < a) continue
            let goal = level + 0.3 * noise(wx / 6, wz / 6, 64)
            if (roll) goal += roll * clamp(2.4 * noise(wx / 14, wz / 14, 71), -1, 1)
            if (out > -3) {
                const k = o * 4
                if (!K[k]) { crag(wx * dense, wz * dense, one); crag(wx * dense * 2.6 + 40, wz * dense * 2.6, fine); K[k] = 128 + 126 * one[0]; K[k + 1] = 254 * one[1]; K[k + 2] = 128 + 126 * fine[0]; K[k + 3] = 254 * fine[1] }
                let e = out + Math.min(1.9, 0.3 + radius * 0.25) * (K[k] / 126 - 1) + jut * (K[k + 2] / 126 - 1)
                const ledge = broad * K[k + 1] / 141
                if (roll) { const rim = smoothstep(-3, -1, out), notch = rim * smoothstep(0.16, 0.05, Math.abs(noise(wx / 11, wz / 11, 72))) * smoothstep(-0.05, 0.1, noise(wx / 19, wz / 19, 73)); goal -= roll * (0.7 * rim * (K[k + 1] / 254) + notch); e += 0.9 * wild * notch }
                goal += 0.4 * (K[k + 3] / 254 - 0.5) - 4.5 * (clamp(e, 0, 1) + Math.max(0, e - 1 - ledge))
            }
            if (goal <= a) continue
            S[o * 2] = a + Math.min(goal - a, (goal - a) * blend + 1.5 * amount) * this._border(i, j)
            if (S[o * 2] !== a) this._now.add(i, j)
        }
    }
}

/** How fast a brush so wide works, at a strength of 0 to 1: a wide one builds a hill in the time a small one builds a mound */
export const pace = (tool: Shaping, r: number, s: number) => tool === 'raise' || tool === 'lower' || tool === 'cliff' ? s * Math.min(3.4 * r * r, 2.7 + 0.75 * r, 11) : tool === 'push' ? 0.3 + 0.7 * s : s

/** one after another, as one: a game kept grows with what is other now, not with how often one touched it */
export function together(all: Shape[]): Shape | null {
    if (!all.length) return null
    const part = all.reduce<Part>((p, {part: q}) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])], [1e9, 1e9, -1, -1]), w = part[2] - part[0] + 1, by = new Int16Array(w * (part[3] - part[1] + 1))
    for (const o of all) for (let j = o.part[1], k = 0; j <= o.part[3]; j++) for (let i = o.part[0]; i <= o.part[2]; i++, k++) by[(j - part[1]) * w + i - part[0]] += o.by[k]
    return {part, by}
}

// ── a shape as text, for a saved game: rows foretold from their neighbours, small numbers as one byte, runs of nothing as two
const told = (v: Int16Array, o: number, w: number) => { const left = o % w ? v[o - 1] : 0, up = o >= w ? v[o - w] : 0; return left && up ? left + up - v[o - w - 1] : left || up }
export function packed({part, by}: Shape): string {
    const bytes: number[] = [], w = part[2] - part[0] + 1, put = (v: number) => { for (; v > 127; v >>>= 7) bytes.push(v & 127 | 128); bytes.push(v) }
    let run = 0
    for (let o = 0; o < by.length; o++) { const d = by[o] - told(by, o, w); if (!d) { run++; continue } if (run) { put(0); put(run); run = 0 } put(d > 0 ? d * 2 : -d * 2 - 1) }
    if (run) { put(0); put(run) }
    let text = ''
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.slice(i, i + 0x8000))
    return part.join(',') + ':' + btoa(text)
}
export function unpacked(text: string): Shape | null {
    const [head, body] = text.split(':'), part = head.split(',').map(Number) as Part
    if (!body || part.length !== 4 || part.some(v => !Number.isInteger(v) || v < 0) || part[2] < part[0] || part[3] < part[1]) return null
    const w = part[2] - part[0] + 1, by = new Int16Array(w * (part[3] - part[1] + 1)), bin = atob(body)
    let at = 0
    const get = () => { let v = 0; for (let shift = 0; shift < 28; shift += 7) { const b = bin.charCodeAt(at++); v |= (b & 127) << shift; if (b < 128) break } return v }
    for (let o = 0; o < by.length && at < bin.length;) { const v = get(), run = v ? 1 : get(), d = v & 1 ? -(v + 1) / 2 : v / 2; for (const end = Math.min(by.length, o + run); o < end; o++) by[o] = told(by, o, w) + d }
    return {part, by}
}
