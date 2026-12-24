/**
 * The random numbers of the symbios-shape port (generators/src/lib/grammar/rng.ts) against rand_pcg 0.9.0, rand_core
 * 0.9.5 and rand 0.9.5 in Rust (fixtures/rng-golden.json): Pcg64 seeded with seed_from_u64, new and from_seed, its
 * u64 / u32 / f64 / f32 draws and random_range samples, and the interpreter's splitmix64, fork_state and fnv1a.
 */
import {describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fnv1a, forkState, Pcg64, splitmix64} from '../../../generators/src/lib/grammar/index.js'

interface Range {lo: number, hi: number, exclusive?: number, inclusive: number}
interface Stream {seed: string, u64: string[], f64: number[], f32: number[], u32: number[], ranges: Range[]}
interface RngGolden {
    streams: Stream[]
    new: {state: string, stream: string, u64: string[]}[]
    from_seed: {bytes: number[], u64: string[]}
    splitmix64: [string, string][]
    fork_state: [string, string, string][]
    fnv1a: [string, string][]
}

const golden: RngGolden = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/rng-golden.json'), 'utf8'))

describe('rng golden (rand_pcg Pcg64, rand 0.9)', () => {
    test('seed_from_u64: the same u64 stream for 10 seeds', () => {
        expect(golden.streams).toHaveLength(10)
        for (const s of golden.streams) {
            const r = Pcg64.seedFromU64(BigInt(s.seed))
            expect(s.u64.map(() => r.nextU64().toString()), `seed ${s.seed}`).toEqual(s.u64)
        }
    })

    test('random::<f64>(), random::<f32>() and next_u32: the same values', () => {
        for (const s of golden.streams) {
            let r = Pcg64.seedFromU64(BigInt(s.seed))
            expect(s.f64.map(() => r.randomF64()), `seed ${s.seed}`).toEqual(s.f64)
            r = Pcg64.seedFromU64(BigInt(s.seed))
            expect(s.f32.map(() => r.randomF32()), `seed ${s.seed}`).toEqual(s.f32)
            r = Pcg64.seedFromU64(BigInt(s.seed))
            expect(s.u32.map(() => r.nextU32()), `seed ${s.seed}`).toEqual(s.u32)
        }
    })

    test('random_range(lo..hi) and random_range(lo..=hi) for f64: the same samples', () => {
        for (const s of golden.streams) {
            const r = Pcg64.seedFromU64(BigInt(s.seed))
            for (const g of s.ranges) {
                if (g.exclusive !== undefined) expect(r.randomRangeF64(g.lo, g.hi), `seed ${s.seed} ${g.lo}..${g.hi}`).toBe(g.exclusive)
                expect(r.randomRangeInclusiveF64(g.lo, g.hi), `seed ${s.seed} ${g.lo}..=${g.hi}`).toBe(g.inclusive)
            }
        }
        expect(() => Pcg64.seedFromU64(1).randomRangeF64(2, 2)).toThrow('cannot sample empty range')
        expect(() => Pcg64.seedFromU64(1).randomRangeInclusiveF64(3, 2)).toThrow('cannot sample empty range')
        expect(() => Pcg64.seedFromU64(1).randomRangeF64(-Infinity, 0)).toThrow()
    })

    test('Pcg64::new(state, stream) and from_seed: the same streams', () => {
        for (const n of golden.new) {
            const r = Pcg64.new(BigInt(n.state), BigInt(n.stream))
            expect(n.u64.map(() => r.nextU64().toString())).toEqual(n.u64)
        }
        const r = Pcg64.fromSeed(golden.from_seed.bytes)
        expect(golden.from_seed.u64.map(() => r.nextU64().toString())).toEqual(golden.from_seed.u64)
    })

    test('clone continues the same stream', () => {
        const a = Pcg64.seedFromU64(42)
        a.nextU64()
        const b = a.clone()
        expect(b.nextU64()).toBe(a.nextU64())
    })

    test('splitmix64, fork_state and fnv1a: the same values', () => {
        for (const [z, out] of golden.splitmix64) expect(splitmix64(BigInt(z)).toString()).toBe(out)
        for (const [p, o, out] of golden.fork_state) expect(forkState(BigInt(p), BigInt(o)).toString()).toBe(out)
        for (const [s, out] of golden.fnv1a) expect(fnv1a(s).toString()).toBe(out)
        expect(golden.fork_state.length).toBe(40)
    })
})
