/** Seeded noise of the Peaks example (examples/peaks/kit/noise.ts): gradient noise and its fractal sum. The same seed gives the same wood. */

/** mulberry32: numbers in [0, 1) */
export function random(seed: number) {
    let a = seed >>> 0
    return () => {
        a = a + 0x6D2B79F5 >>> 0
        let t = a
        t = Math.imul(t ^ t >>> 15, t | 1)
        t ^= t + Math.imul(t ^ t >>> 7, t | 61)
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}

/** 2D gradient noise of a seed, in octaves, about -1 to 1 */
export function noise(seed: number) {
    const r = random(seed), perm = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256)
    const p = Uint8Array.from({length: 256}, (_, i) => i)
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(r() * (i + 1)), t = p[i]
        p[i] = p[j]
        p[j] = t
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255]
    for (let i = 0; i < 256; i++) {
        const a = r() * Math.PI * 2
        gx[i] = Math.cos(a)
        gy[i] = Math.sin(a)
    }
    const at = (x: number, y: number) => {
        const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255
        const g = (h: number, dx: number, dy: number) => gx[h] * dx + gy[h] * dy
        const n00 = g(perm[X + perm[Y]], xf, yf), n10 = g(perm[X + 1 + perm[Y]], xf - 1, yf)
        const n01 = g(perm[X + perm[Y + 1]], xf, yf - 1), n11 = g(perm[X + 1 + perm[Y + 1]], xf - 1, yf - 1)
        const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)
        const a = n00 + u * (n10 - n00)
        return a + v * (n01 + u * (n11 - n01) - a)
    }
    return (x: number, y: number, octaves = 3) => {
        let sum = 0, amp = 1, norm = 0
        for (let i = 0; i < octaves; i++) {
            sum += at(x, y) * amp
            norm += amp
            amp *= 0.5
            x = x * 2 + 17.3
            y = y * 2 - 9.1
        }
        return sum / norm * 1.6
    }
}

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const smoothstep = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)
}
