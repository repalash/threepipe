// The random numbers of symbios-shape, bit for bit: rand_pcg's Pcg64, seeded as rand_core does, sampled as rand does,
// and the per-shape seed streams of the interpreter.
// Ported from rand_pcg 0.9.0 src/pcg128.rs (Lcg128Xsl64), rand_core 0.9.5 src/lib.rs (SeedableRng::seed_from_u64)
// and src/le.rs, rand 0.9.5 src/distr/float.rs (StandardUniform for f64 and f32) and src/distr/uniform_float.rs
// (UniformFloat::sample_single, sample_single_inclusive) — MIT OR Apache-2.0, the Rand Project Developers — and from
// symbios-shape 0.5.0 src/interpreter.rs (splitmix64, fork_state, fnv1a; MIT, TheJanusStream).
// 64- and 128-bit integers are BigInts.

const MASK64 = (1n << 64n) - 1n
const MASK128 = (1n << 128n) - 1n
/** The default multiplier of PCG for 128-bit state */
const MULTIPLIER = 0x2360ED051FC65DA44385DF649FCCF645n

function rotr64(x: bigint, r: bigint): bigint {
    return (x >> r | x << (64n - r)) & MASK64
}

function rotr32(x: number, r: number): number {
    return (x >>> r | x << (32 - r)) >>> 0
}

/** A 64-bit unsigned integer from a number or a BigInt (wrapped to 64 bits). */
export function u64(v: number | bigint): bigint {
    return BigInt.asUintN(64, typeof v === 'bigint' ? v : BigInt(v))
}

/**
 * The PCG XSL RR 128/64 (LCG) generator, rand_pcg's `Pcg64` (`Lcg128Xsl64`): 128 bits of state and a 128-bit
 * stream increment. The same seed gives the same numbers as the Rust crate.
 */
export class Pcg64 {
    /** The LCG state (u128) */
    state: bigint
    /** The LCG increment (u128, odd) */
    increment: bigint

    private constructor(state: bigint, increment: bigint) {
        this.state = state
        this.increment = increment
    }

    /** rand_pcg's `from_state_incr`: moves away from the initial value by one step. */
    private static _fromStateIncr(state: bigint, increment: bigint): Pcg64 {
        const pcg = new Pcg64(state, increment)
        pcg.state = pcg.state + pcg.increment & MASK128
        pcg._step()
        return pcg
    }

    /** `Pcg64::new(state, stream)`: a PCG generator with a seed and a stream (its highest bit is dropped). */
    static new(state: bigint, stream: bigint): Pcg64 {
        return Pcg64._fromStateIncr(BigInt.asUintN(128, state), (BigInt.asUintN(128, stream) << 1n | 1n) & MASK128)
    }

    /** `SeedableRng::from_seed`: the state and the increment from 32 little-endian bytes (one seed bit is ignored). */
    static fromSeed(seed: ArrayLike<number>): Pcg64 {
        if (seed.length !== 32) throw new Error('Pcg64 seed must be 32 bytes')
        const words: bigint[] = []
        for (let w = 0; w < 4; w++) {
            let v = 0n
            for (let b = 7; b >= 0; b--) v = v << 8n | BigInt(seed[w * 8 + b] & 0xff)
            words.push(v)
        }
        const state = words[0] | words[1] << 64n
        const incr = words[2] | words[3] << 64n
        return Pcg64._fromStateIncr(state, incr | 1n)
    }

    /** `SeedableRng::seed_from_u64`: the 32 seed bytes from a PCG32 stream started at `seed`, as rand_core does. */
    static seedFromU64(seed: number | bigint): Pcg64 {
        let state = u64(seed)
        const bytes = new Uint8Array(32)
        for (let chunk = 0; chunk < 8; chunk++) {
            state = state * 6364136223846793005n + 11634580027462260723n & MASK64
            const xorshifted = Number((state >> 18n ^ state) >> 27n & 0xffffffffn)
            const rot = Number(state >> 59n)
            const x = rotr32(xorshifted, rot)
            bytes[chunk * 4] = x & 0xff
            bytes[chunk * 4 + 1] = x >>> 8 & 0xff
            bytes[chunk * 4 + 2] = x >>> 16 & 0xff
            bytes[chunk * 4 + 3] = x >>> 24 & 0xff
        }
        return Pcg64.fromSeed(bytes)
    }

    private _step(): void {
        this.state = this.state * MULTIPLIER + this.increment & MASK128
    }

    /** A copy with the same state (Rust's `Clone`). */
    clone(): Pcg64 {
        return new Pcg64(this.state, this.increment)
    }

    /** The next 64 random bits (`RngCore::next_u64`). */
    nextU64(): bigint {
        this._step()
        // output_xsl_rr: xorshift low (bits), random rotation
        const s = this.state
        const rot = s >> 122n
        const xsl = (s >> 64n ^ s) & MASK64
        return rot === 0n ? xsl : rotr64(xsl, rot)
    }

    /** The next 32 random bits (`RngCore::next_u32`: the low half of `next_u64`). */
    nextU32(): number {
        return Number(this.nextU64() & 0xffffffffn)
    }

    /** `rng.random::<f64>()`: a number in [0, 1) from the 53 high bits of `next_u64`. */
    randomF64(): number {
        return Number(this.nextU64() >> 11n) * 2 ** -53
    }

    /** `rng.random::<f32>()`: an f32 in [0, 1) from the 24 high bits of `next_u32` (exact as a JavaScript number). */
    randomF32(): number {
        return (this.nextU32() >>> 8) * 2 ** -24
    }

    /**
     * `rng.random_range(lo..hi)` for f64 (rand's `UniformFloat::sample_single`, which samples like the inclusive
     * range): `(u >> 12) · 2⁻⁵² · (hi - lo) + lo`. Throws where Rust panics (an empty or non-finite range).
     */
    randomRangeF64(lo: number, hi: number): number {
        if (!(lo < hi)) throw new Error('cannot sample empty range')
        return this._sampleSingleInclusive(lo, hi)
    }

    /** `rng.random_range(lo..=hi)` for f64 (rand's `UniformFloat::sample_single_inclusive`). */
    randomRangeInclusiveF64(lo: number, hi: number): number {
        if (!(lo <= hi)) throw new Error('cannot sample empty range')
        return this._sampleSingleInclusive(lo, hi)
    }

    private _sampleSingleInclusive(lo: number, hi: number): number {
        // rand's `#[cfg(debug_assertions)]` finiteness check of the bounds is folded into the scale check: both panic
        if (!Number.isFinite(lo) || !Number.isFinite(hi)) throw new Error('Non-finite range in uniform distribution')
        const scale = hi - lo
        if (!Number.isFinite(scale)) throw new Error('Non-finite range in uniform distribution')
        // A value in [1, 2) from 52 random bits, minus 1: exactly (u >> 12) · 2⁻⁵²
        const value01 = Number(this.nextU64() >> 12n) * 2 ** -52
        return value01 * scale + lo
    }
}

/** symbios-shape's SplitMix64 finalizer: cheap, well-distributed mixing of a u64 state. */
export function splitmix64(z: bigint): bigint {
    z = z + 0x9E3779B97F4A7C15n & MASK64
    z = (z ^ z >> 30n) * 0xBF58476D1CE4E5B9n & MASK64
    z = (z ^ z >> 27n) * 0x94D049BB133111EBn & MASK64
    return z ^ z >> 31n
}

/** The seed state of the `ordinal`-th child of a shape whose state is `parent` (interpreter.rs `fork_state`). */
export function forkState(parent: bigint, ordinal: bigint): bigint {
    return splitmix64(parent ^ ((ordinal + 1n & MASK64) * 0x9E3779B97F4A7C15n & MASK64))
}

/** The FNV-1a hash of a string's UTF-8 bytes: the stable key hash of `Pick` (interpreter.rs `fnv1a`). */
export function fnv1a(s: string): bigint {
    let h = 0xcbf29ce484222325n
    for (const b of new TextEncoder().encode(s)) {
        h ^= BigInt(b)
        h = h * 0x100000001B3n & MASK64
    }
    return h
}
