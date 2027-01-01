/** numbers from 0 to 1, the same ones for the same seed */
export function random(seed: number): () => number {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = Math.imul(a ^ (a >>> 15), a | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}
export type Rand = ReturnType<typeof stream>
/** numbers from a seed, in the forms one asks for them */
export function stream(seed: number, name = '') {
    let h = seed >>> 0
    for (const ch of name) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0
    const next = random(h)
    return {
        next, range: (lo: number, hi: number) => lo + next() * (hi - lo), int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)), chance: (p: number) => next() < p,
        pick: <T>(list: T[]) => list[Math.floor(next() * list.length)], around: (amount: number) => (next() * 2 - 1) * amount,
    }
}
