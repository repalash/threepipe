/**
 * A seeded random number generator: mulberry32 (Tommy Ettinger, public domain), numbers in [0, 1). The same seed gives
 * the same sequence, so a generator's output depends only on its parameters and seed.
 */
export function random(seed: number): () => number {
    let a = (Math.floor(seed) * 2654435761) >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/** A value in [0, 1) for a cell (i, j) and a seed: the same cell always gets the same value (a tile's shade) */
export function hash2(i: number, j: number, seed: number): number {
    let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(seed | 0, 2147483647)) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
