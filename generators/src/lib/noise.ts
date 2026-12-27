/**
 * 2D noise for texture generators, ported from public reference implementations, seeded and (where the algorithm
 * allows) periodic, so a texture tiles:
 * - classic gradient noise and its periodic form: Stefan Gustavson's noise1234.c (`noise2`, `pnoise2`, public domain,
 *   https://github.com/stegu/perlin-noise), Ken Perlin's improved noise with 2D gradients;
 * - simplex noise: Gustavson's simplexnoise1234.c (`snoise2`, public domain), not periodic;
 * - cellular (Worley) noise F1 and F2: the jittered 3x3 cell search of webgl-noise's cellular2D.glsl (Gustavson, MIT,
 *   https://github.com/stegu/webgl-noise), on the CPU with the cells wrapped for a period;
 * - value noise: a lattice of hashed values with Perlin's fade curve.
 * The seed shuffles the permutation table (Fisher-Yates on a seeded generator) or offsets the cells (cellular).
 */
import {random} from './random.js'

/** A permutation of 0..255, twice (512 entries, as noise1234's perm[]), shuffled by the seed */
export function permutation(seed: number): Uint8Array<ArrayBuffer> {
    const rnd = random(seed)
    const p = new Uint8Array(256)
    for (let i = 0; i < 256; i++) p[i] = i
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1))
        const t = p[i]; p[i] = p[j]; p[j] = t
    }
    const perm = new Uint8Array(512)
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255]
    return perm
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
const lerp = (t: number, a: number, b: number) => a + t * (b - a)

/** noise1234.c grad2: 8 gradient directions from the low 3 bits of the hash */
function grad2(hash: number, x: number, y: number) {
    const h = hash & 7
    const u = h < 4 ? x : y
    const v = h < 4 ? y : x
    return (h & 1 ? -u : u) + (h & 2 ? -2 * v : 2 * v)
}

/** The integer cell and its period: x mod period in 0..period-1 (also for negative x), then wrapped to the table */
const wrap = (i: number, period: number) => ((i % period) + period) % period & 0xff

/**
 * Classic (Perlin) gradient noise in about -1..1 (noise1234.c `noise2`); with a period (`px`, `py`, whole numbers of
 * cells) it repeats every px, py (`pnoise2`)
 */
export function perlin2(perm: Uint8Array<ArrayBuffer>, x: number, y: number, px = 256, py = 256): number {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx0 = x - ix, fy0 = y - iy
    const fx1 = fx0 - 1, fy1 = fy0 - 1
    const ix0 = wrap(ix, px), iy0 = wrap(iy, py)
    const ix1 = wrap(ix + 1, px), iy1 = wrap(iy + 1, py)
    const t = fade(fy0), s = fade(fx0)
    const n0 = lerp(t, grad2(perm[ix0 + perm[iy0]], fx0, fy0), grad2(perm[ix0 + perm[iy1]], fx0, fy1))
    const n1 = lerp(t, grad2(perm[ix1 + perm[iy0]], fx1, fy0), grad2(perm[ix1 + perm[iy1]], fx1, fy1))
    return 0.507 * lerp(s, n0, n1)
}

const F2 = 0.366025403 // 0.5 * (sqrt(3) - 1)
const G2 = 0.211324865 // (3 - sqrt(3)) / 6

/** Simplex noise in about -1..1 (simplexnoise1234.c `snoise2`). It does not repeat: a texture made of it doesn't tile */
export function simplex2(perm: Uint8Array<ArrayBuffer>, x: number, y: number): number {
    const s = (x + y) * F2
    const i = Math.floor(x + s), j = Math.floor(y + s)
    const t = (i + j) * G2
    const x0 = x - (i - t), y0 = y - (j - t)
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2
    const x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2
    const ii = i & 0xff, jj = j & 0xff
    let n = 0
    let t0 = 0.5 - x0 * x0 - y0 * y0
    if (t0 >= 0) { t0 *= t0; n += t0 * t0 * grad2(perm[ii + perm[jj]], x0, y0) }
    let t1 = 0.5 - x1 * x1 - y1 * y1
    if (t1 >= 0) { t1 *= t1; n += t1 * t1 * grad2(perm[ii + i1 + perm[jj + j1]], x1, y1) }
    let t2 = 0.5 - x2 * x2 - y2 * y2
    if (t2 >= 0) { t2 *= t2; n += t2 * t2 * grad2(perm[ii + 1 + perm[jj + 1]], x2, y2) }
    return 40 * n
}

/** Value noise in 0..1: a hashed value at each lattice point, blended with the fade curve; periodic as perlin2 */
export function value2(perm: Uint8Array<ArrayBuffer>, x: number, y: number, px = 256, py = 256): number {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = fade(x - ix), fy = fade(y - iy)
    const ix0 = wrap(ix, px), iy0 = wrap(iy, py), ix1 = wrap(ix + 1, px), iy1 = wrap(iy + 1, py)
    const v = (a: number, b: number) => perm[a + perm[b]] / 255
    return lerp(fy, lerp(fx, v(ix0, iy0), v(ix1, iy0)), lerp(fx, v(ix0, iy1), v(ix1, iy1)))
}

const mod289 = (x: number) => x - Math.floor(x * (1 / 289)) * 289
const permute289 = (x: number) => mod289((34 * x + 10) * x)
const fract = (x: number) => x - Math.floor(x)
const K = 0.142857142857 // 1/7
const Ko = 0.428571428571 // 3/7

/**
 * Cellular (Worley) noise (webgl-noise cellular2D.glsl): the distances to the nearest and second nearest feature
 * point, [F1, F2], each feature point jittered (`jitter`, 0..1) in its cell. With a period (whole cells) the cells wrap,
 * so the pattern repeats; `offset` moves the cells (the seed).
 */
export function cellular2(x: number, y: number, jitter = 1, px = 0, py = 0, offset = 0): [number, number] {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    let f1 = Infinity, f2 = Infinity
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const cx = px ? ((ix + i) % px + px) % px : ix + i
        const cy = py ? ((iy + j) % py + py) % py : iy + j
        const p = permute289(mod289(permute289(mod289(cx + offset)) + mod289(cy + offset * 7)))
        const ox = fract(p * K) - Ko
        const oy = (Math.floor(p * K) % 7 + 7) % 7 * K - Ko
        const dx = fx - (i + 0.5) + jitter * ox
        const dy = fy - (j + 0.5) + jitter * oy
        const d = dx * dx + dy * dy
        if (d < f1) { f2 = f1; f1 = d } else if (d < f2) f2 = d
    }
    return [Math.sqrt(f1), Math.sqrt(f2)]
}

/** The noise kinds a texture can use */
export type NoiseKind = 'perlin' | 'simplex' | 'value' | 'cellular' | 'cellular-edges'

/**
 * One octave of a kind of noise in 0..1 at (x, y), repeating every (px, py) cells when the kind can (all but simplex;
 * 0: no period). Cellular is F1 (the distance to the nearest point), cellular-edges F2 - F1 (dark along the cell edges).
 */
export function noise01(kind: NoiseKind, perm: Uint8Array<ArrayBuffer>, seed: number, x: number, y: number, px = 0, py = 0): number {
    switch (kind) {
    case 'perlin': return perlin2(perm, x, y, px || 256, py || 256) * 0.5 + 0.5
    case 'simplex': return simplex2(perm, x, y) * 0.5 + 0.5
    case 'value': return value2(perm, x, y, px || 256, py || 256)
    case 'cellular': return Math.min(1, cellular2(x, y, 1, px, py, seed)[0])
    case 'cellular-edges': { const [a, b] = cellular2(x, y, 1, px, py, seed); return Math.min(1, b - a) }
    default: return 0
    }
}

/**
 * Fractal (fBm) noise in 0..1: `octaves` octaves, each `lacunarity` times the frequency and `gain` times the amplitude
 * of the one before; `ridged` folds each octave (1 - |2n - 1|: sharp ridges), `turbulence` takes its magnitude
 * (|2n - 1|: Perlin's turbulence, sharp valleys, "An Image Synthesizer", 1985). Periodic with whole-number lacunarity:
 * each octave's period is the base period times its frequency.
 */
export function fbm(kind: NoiseKind, perm: Uint8Array<ArrayBuffer>, seed: number, x: number, y: number,
    {octaves = 4, lacunarity = 2, gain = 0.5, ridged = false, turbulence = false, px = 0, py = 0} = {}): number {
    let sum = 0, amp = 1, norm = 0, freq = 1
    for (let o = 0; o < octaves; o++) {
        let n = noise01(kind, perm, seed + o, x * freq, y * freq, px * freq, py * freq)
        if (ridged) n = 1 - Math.abs(2 * n - 1)
        else if (turbulence) n = Math.abs(2 * n - 1)
        sum += n * amp
        norm += amp
        amp *= gain
        freq *= lacunarity
    }
    return norm ? sum / norm : 0
}
