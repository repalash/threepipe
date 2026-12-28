/** mulberry32: random numbers from 0 to 1 that are the same for the same seed */
export function seededRandom(seed: number) {
    let a = seed >>> 0
    return () => {
        a = a + 0x6d2b79f5 >>> 0
        let t = Math.imul(a ^ a >>> 15, 1 | a)
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}
/** Smooth noise from -1 to 1 that repeats after `nx` and `ny` cells */
export function periodicNoise(random: () => number, nx: number, ny: number) {
    const v = Float32Array.from({length: nx * ny}, () => random() * 2 - 1), wrap = (a: number, n: number) => (a % n + n) % n
    return (x: number, y: number) => {
        const i = Math.floor(x), j = Math.floor(y)
        let f = x - i, g = y - j
        f = f * f * (3 - 2 * f)
        g = g * g * (3 - 2 * g)
        const a = wrap(i, nx), b = wrap(i + 1, nx), c = wrap(j, ny) * nx, d = wrap(j + 1, ny) * nx
        return (v[c + a] * (1 - f) + v[c + b] * f) * (1 - g) + (v[d + a] * (1 - f) + v[d + b] * f) * g
    }
}
export const gaussian = (random: () => number) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
