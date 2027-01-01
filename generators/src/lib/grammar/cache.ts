// Ported from bevy_symbios_shape 0.11.0 src/cache.rs (MIT, TheJanusStream; LICENSE-bevy_symbios_shape), lines
// 1–293 (all but the tests): the mesh cache shared across spawns. Its key is the terminal's profile and size as f32
// bit patterns, the UV stretch and the round tessellation; its map is bounded, least recently used entries going
// first, with hit, miss and eviction counters. The value is generic (Bevy's is a `Handle<Mesh>`): spawn.ts keeps the
// MeshData, three.ts its geometry by it.

import type {FaceProfile} from './model.js'

const bits32 = new DataView(new ArrayBuffer(4))

/** `f32::to_bits` of a value (rounded to f32 first, as `x as f32`) */
export function f32Bits(x: number): number {
    bits32.setFloat32(0, x)
    return bits32.getUint32(0)
}

/** A face profile, hash-stable (`ProfileKey`): its numbers as f32 bit patterns. */
export type ProfileKey =
    | 'Rectangle'
    | {Taper: number}
    | {Triangle: number}
    | {Trapezoid: [number, number]}
    | {Polygon: [number, number][]}

/** `ProfileKey::from_profile` */
export function profileKeyFromProfile(profile: FaceProfile): ProfileKey {
    if (profile === 'Rectangle') return 'Rectangle'
    if ('Taper' in profile) return {Taper: f32Bits(profile.Taper)}
    if ('Triangle' in profile) return {Triangle: f32Bits(profile.Triangle.peak_offset)}
    if ('Trapezoid' in profile) return {Trapezoid: [f32Bits(profile.Trapezoid.top_width), f32Bits(profile.Trapezoid.offset_x)]}
    return {Polygon: profile.Polygon.map(p => [f32Bits(p[0]), f32Bits(p[1])])}
}

/** The cache key (`MeshCacheKey`). */
export interface MeshCacheKey {
    profile: ProfileKey
    size_x_bits: number
    size_y_bits: number
    size_z_bits: number
    stretch_uvs: boolean
    /** 0: a box section; ≥ 3: an elliptical prism of that many segments */
    round_segments: number
    /** A scope's footprint polygon (threepipe's, `buildFootprintMesh`): its points as f32 bit patterns; absent for none */
    footprint?: [number, number][]
}

/** `MeshCacheKey::boxed`: the box-section key */
export function meshCacheKeyBoxed(profile: ProfileKey, size: readonly [number, number, number], stretchUvs: boolean): MeshCacheKey {
    return {profile, size_x_bits: f32Bits(size[0]), size_y_bits: f32Bits(size[1]), size_z_bits: f32Bits(size[2]), stretch_uvs: stretchUvs, round_segments: 0}
}

/** A string equal for equal keys (`Eq` + `Hash`) */
export function meshCacheKeyString(key: MeshCacheKey): string {
    const k: unknown[] = [key.profile, key.size_x_bits, key.size_y_bits, key.size_z_bits, key.stretch_uvs, key.round_segments]
    if (key.footprint) k.push(key.footprint)
    return JSON.stringify(k)
}

/** The default entry ceiling (`DEFAULT_MESH_CACHE_CAPACITY`) */
export const DEFAULT_MESH_CACHE_CAPACITY = 8192

/** The bounded cross-spawn mesh cache (`ShapeMeshCache`). */
export class ShapeMeshCache<V> {
    /** value and last-used tick (the tick drives LRU eviction), by key */
    private _entries = new Map<string, {key: MeshCacheKey, value: V, tick: number}>()
    /** monotonic access counter; every get-or-insert and insert stamps and advances it */
    private _clock = 0
    private _capacity: number | undefined = DEFAULT_MESH_CACHE_CAPACITY
    private _hits = 0
    private _misses = 0
    private _evictions = 0

    /** A cache with an explicit entry ceiling (`with_capacity`; at least 1) */
    static withCapacity<V>(capacity: number): ShapeMeshCache<V> {
        const c = new ShapeMeshCache<V>()
        c._capacity = Math.max(capacity, 1)
        return c
    }

    /** A cache that never evicts (`unbounded`) */
    static unbounded<V>(): ShapeMeshCache<V> {
        const c = new ShapeMeshCache<V>()
        c._capacity = undefined
        return c
    }

    /** The entry ceiling, undefined when eviction is off */
    capacity(): number | undefined {
        return this._capacity
    }

    /** Sets the ceiling (at least 1; undefined: no eviction), evicting now if the map is over it */
    setCapacity(capacity: number | undefined): void {
        this._capacity = capacity === undefined ? undefined : Math.max(capacity, 1)
        this._evictToCapacity()
    }

    /** A look-up without counting or refreshing the entry's recency */
    get(key: MeshCacheKey): V | undefined {
        return this._entries.get(meshCacheKeyString(key))?.value
    }

    /** Inserts a value for `key`, returning the previous one */
    insert(key: MeshCacheKey, value: V): V | undefined {
        this._clock += 1
        const k = meshCacheKeyString(key)
        const prev = this._entries.get(k)
        this._entries.set(k, {key, value, tick: this._clock})
        this._evictToCapacity()
        return prev?.value
    }

    /** The cached value (a hit), or `build()`'s inserted (a miss); both refresh the entry's recency */
    getOrInsertWith(key: MeshCacheKey, build: () => V): V {
        this._clock += 1
        const tick = this._clock
        const k = meshCacheKeyString(key)
        const e = this._entries.get(k)
        if (e) {
            e.tick = tick
            this._hits += 1
            return e.value
        }
        this._misses += 1
        const value = build()
        this._entries.set(k, {key, value, tick})
        this._evictToCapacity()
        return value
    }

    /**
     * Evicts the least recently used entries until the map fits, overshooting by 10% of the ceiling so a workload at
     * the ceiling does not scan on every insert.
     */
    private _evictToCapacity(): void {
        const cap = this._capacity
        if (cap === undefined) return
        if (this._entries.size <= cap) return
        const target = Math.max(cap - Math.floor(cap / 10), 1)
        const excess = this._entries.size - target
        // ticks are unique, so dropping everything at or below the excess-th oldest drops exactly `excess`
        const ticks = [...this._entries.values()].map(e => e.tick).sort((a, b) => a - b)
        const cutoff = ticks[excess - 1]
        const before = this._entries.size
        for (const [k, e] of this._entries) if (e.tick <= cutoff) this._entries.delete(k)
        this._evictions += before - this._entries.size
    }

    /** Drops every entry (the counters stay) */
    clear(): void {
        this._entries.clear()
    }

    /** The number of entries */
    len(): number {
        return this._entries.size
    }

    isEmpty(): boolean {
        return this._entries.size === 0
    }

    /** Hits since construction (or the last `resetStats`) */
    hits(): number {
        return this._hits
    }

    misses(): number {
        return this._misses
    }

    /** Entries dropped by eviction */
    evictions(): number {
        return this._evictions
    }

    /** Resets the counters, keeping the entries */
    resetStats(): void {
        this._hits = 0
        this._misses = 0
        this._evictions = 0
    }
}
