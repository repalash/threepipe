// Seeded randomness for the simulation: mulberry32 (Tommy Ettinger, public domain), as generators/src/lib/random.ts,
// with its state kept in the object so a saved game goes on with the same numbers. Gradient noise is Stefan
// Gustavson's noise1234.c `noise2` (public domain), as generators/src/lib/noise.ts ports it.

export class Rng {
    state: number
    constructor(seed: number) {
        this.state = (Math.floor(seed) * 2654435761) >>> 0
    }
    /** A number in [0, 1) */
    next(): number {
        this.state = (this.state + 0x6D2B79F5) >>> 0
        let t = this.state
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    range(a: number, b: number) {
        return a + (b - a) * this.next()
    }
    int(n: number) {
        return Math.floor(this.next() * n)
    }
    pick<T>(a: readonly T[]): T {
        return a[this.int(a.length)]
    }
    chance(p: number) {
        return this.next() < p
    }
}

/** A value in [0, 1) for integers (a, b, c): the same cell always gets the same value */
export function hash3(a: number, b: number, c: number): number {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647)) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** A permutation of 0..255, twice (noise1234's perm[]), shuffled by the seed */
export function permutation(seed: number): Uint8Array {
    const rng = new Rng(seed)
    const p = new Uint8Array(256)
    for (let i = 0; i < 256; i++) p[i] = i
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1))
        const t = p[i]; p[i] = p[j]; p[j] = t
    }
    const perm = new Uint8Array(512)
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255]
    return perm
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
const lerp = (t: number, a: number, b: number) => a + t * (b - a)
function grad2(hash: number, x: number, y: number) {
    const h = hash & 7
    const u = h < 4 ? x : y
    const v = h < 4 ? y : x
    return (h & 1 ? -u : u) + (h & 2 ? -2 * v : 2 * v)
}

/** Classic gradient noise in about −1..1 (noise1234.c noise2) */
export function perlin2(perm: Uint8Array, x: number, y: number): number {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx0 = x - ix, fy0 = y - iy, fx1 = fx0 - 1, fy1 = fy0 - 1
    const ix0 = ix & 0xff, iy0 = iy & 0xff, ix1 = (ix + 1) & 0xff, iy1 = (iy + 1) & 0xff
    const t = fade(fy0), s = fade(fx0)
    const n0 = lerp(t, grad2(perm[ix0 + perm[iy0]], fx0, fy0), grad2(perm[ix0 + perm[iy1]], fx0, fy1))
    const n1 = lerp(t, grad2(perm[ix1 + perm[iy0]], fx1, fy0), grad2(perm[ix1 + perm[iy1]], fx1, fy1))
    return 0.507 * lerp(s, n0, n1)
}

/** Fractal sums of gradient noise, about −1..1 */
export function fbm(perm: Uint8Array, x: number, y: number, octaves = 4, lacunarity = 2, gain = 0.5): number {
    let sum = 0, amp = 1, freq = 1, norm = 0
    for (let i = 0; i < octaves; i++) {
        sum += perlin2(perm, x * freq + i * 17.31, y * freq - i * 9.77) * amp
        norm += amp
        amp *= gain
        freq *= lacunarity
    }
    return sum / norm
}
