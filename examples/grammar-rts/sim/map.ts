// The map: a height field on the tile corners, water, ground classes, the players' starts and the resources, all from a
// seed (the same seed and options always give the same map). Plain TypeScript: the simulation and the tests use it.

import {NODE_AMOUNT, type NodeType, TILE} from './defs.js'
import {fbm, perlin2, permutation, Rng} from './rng.js'

export type MapKind = 'vale' | 'highlands' | 'fens'
export const MAP_KINDS: Record<MapKind, string> = {
    vale: 'River vale: a river with fords, meadows and woods',
    highlands: 'Highlands: hills, rich stone and ore, small tarns',
    fens: 'Fens: many ponds and shallows, fish and berries, scattered copses',
}

export interface MapOptions {
    /** tiles a side */
    size: number
    players: number
    seed: number
    kind?: MapKind
}

/** Ground classes of a tile */
export const Ground = {Grass: 0, Meadow: 1, Sand: 2, Rock: 3, Water: 4, Ford: 5} as const

export interface MapNode {type: NodeType, tx: number, tz: number, x: number, z: number, variant: number, amount: number}

export interface GameMap {
    w: number
    h: number
    seed: number
    kind: MapKind
    /** heights of the tile corners, (w + 1) × (h + 1), metres */
    heights: Float32Array
    /** ground class per tile */
    ground: Uint8Array
    waterLevel: number
    /** start tiles (the hall's centre) per player */
    starts: {tx: number, tz: number}[]
    nodes: MapNode[]
}

const idx = (m: {w: number}, tx: number, tz: number) => tz * m.w + tx

/** The ground height (m) at a point in metres, bilinear over the tile corners */
export function heightAt(m: GameMap, x: number, z: number): number {
    const fx = Math.min(m.w - 1e-3, Math.max(0, x / TILE)), fz = Math.min(m.h - 1e-3, Math.max(0, z / TILE))
    const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz
    const W = m.w + 1, H = m.heights
    const a = H[iz * W + ix], b = H[iz * W + ix + 1], c = H[(iz + 1) * W + ix], d = H[(iz + 1) * W + ix + 1]
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
}

/** Whether a tile is land a unit can walk on (not water nor rock) */
export function walkableGround(m: GameMap, tx: number, tz: number): boolean {
    if (tx < 0 || tz < 0 || tx >= m.w || tz >= m.h) return false
    const g = m.ground[idx(m, tx, tz)]
    return g !== Ground.Water && g !== Ground.Rock
}

/** The heights of a tile's corners: lowest and highest */
export function tileSpan(m: GameMap, tx: number, tz: number): [number, number] {
    const W = m.w + 1, H = m.heights
    const a = H[tz * W + tx], b = H[tz * W + tx + 1], c = H[(tz + 1) * W + tx], d = H[(tz + 1) * W + tx + 1]
    return [Math.min(a, b, c, d), Math.max(a, b, c, d)]
}

/**
 * Flattens the corners of a footprint (tiles tx..tx+w, tz..tz+h) to their mean, and eases a ring of `ring` tiles round
 * it toward that level; returns the level. Buildings stand on flattened ground.
 */
export function flatten(m: GameMap, tx: number, tz: number, w: number, h: number, ring = 2, level?: number): number {
    const W = m.w + 1, H = m.heights
    if (level === undefined) {
        let sum = 0, n = 0
        for (let z = tz; z <= tz + h; z++) for (let x = tx; x <= tx + w; x++) { sum += H[z * W + x]; n++ }
        level = sum / n
    }
    for (let z = Math.max(0, tz - ring); z <= Math.min(m.h, tz + h + ring); z++) {
        for (let x = Math.max(0, tx - ring); x <= Math.min(m.w, tx + w + ring); x++) {
            const dx = Math.max(tx - x, 0, x - (tx + w)), dz = Math.max(tz - z, 0, z - (tz + h))
            const d = Math.max(dx, dz)
            const k = d === 0 ? 1 : Math.max(0, 1 - d / (ring + 1))
            const s = k * k * (3 - 2 * k)
            H[z * W + x] = H[z * W + x] * (1 - s) + level * s
        }
    }
    return level
}

/** Generates a map (deterministic for its options) */
export function generateMap(opts: MapOptions): GameMap {
    const kind = opts.kind ?? 'vale'
    const w = opts.size, h = opts.size, W = w + 1
    const rng = new Rng(opts.seed * 7919 + 13)
    const perm = permutation(opts.seed), perm2 = permutation(opts.seed + 101), perm3 = permutation(opts.seed + 202)
    const heights = new Float32Array(W * (h + 1))
    const ground = new Uint8Array(w * h)
    const waterLevel = 0
    const cx = w / 2, cz = h / 2

    // ── The starts: a ring round the centre, evenly spaced from a random turn
    const starts: {tx: number, tz: number}[] = []
    const turn = rng.next() * Math.PI * 2
    const radius = w * (opts.players > 2 ? 0.33 : 0.31)
    for (let i = 0; i < opts.players; i++) {
        const a = turn + i / opts.players * Math.PI * 2
        starts.push({tx: Math.round(cx + Math.cos(a) * radius), tz: Math.round(cz + Math.sin(a) * radius)})
    }

    // ── Heights: rolling ground (fbm); the kind adds hills, a river or ponds
    const s = 1 / 48
    // a river: a wandering line across the map, between the starts (perpendicular to the first start's direction)
    const riverAngle = turn + Math.PI / 2 + (opts.players === 2 ? 0 : Math.PI / opts.players)
    const ra = [Math.cos(riverAngle), Math.sin(riverAngle)]
    for (let z = 0; z <= h; z++) {
        for (let x = 0; x <= w; x++) {
            let y = 2.5 + fbm(perm, x * s, z * s, 4) * 4
            if (kind === 'highlands') y += Math.max(0, fbm(perm2, x * s * 0.7 + 3, z * s * 0.7 - 5, 4)) * 16 + Math.abs(perlin2(perm3, x * s * 1.6, z * s * 1.6)) * 3
            if (kind === 'vale') {
                // distance to the river's centre line, which wanders by noise
                const px = x - cx, pz = z - cz
                const along = px * ra[0] + pz * ra[1], across = -px * ra[1] + pz * ra[0]
                const wander = perlin2(perm2, along / 30, 0.5) * 14
                const d = Math.abs(across - wander)
                const bank = Math.min(1, d / 6)
                y = y * (0.3 + 0.7 * bank * bank) - (1 - Math.min(1, d / 3.2)) * 3.2
                y += Math.max(0, fbm(perm3, x * s * 0.8, z * s * 0.8, 3)) * 6
            }
            if (kind === 'fens') {
                y = 1.4 + fbm(perm, x * s * 1.3, z * s * 1.3, 4) * 3
                const pond = fbm(perm2, x / 14, z / 14, 3)
                if (pond > 0.18) y -= (pond - 0.18) * 14
            }
            heights[z * W + x] = y
        }
    }
    // the land round each start: level, dry and open (the hall's ground and room to build)
    for (const st of starts) {
        const R = 15
        for (let z = Math.max(0, st.tz - R - 6); z <= Math.min(h, st.tz + R + 6); z++) {
            for (let x = Math.max(0, st.tx - R - 6); x <= Math.min(w, st.tx + R + 6); x++) {
                const d = Math.hypot(x - st.tx, z - st.tz)
                const k = d < R ? 1 : Math.max(0, 1 - (d - R) / 6)
                const t = k * k * (3 - 2 * k)
                heights[z * W + x] = heights[z * W + x] * (1 - t) + Math.max(2.2, Math.min(4.5, heights[z * W + x])) * t
            }
        }
    }
    // the map's edge rises a little (a frame for the camera)
    for (let z = 0; z <= h; z++) for (let x = 0; x <= w; x++) {
        const e = Math.min(x, z, w - x, h - z)
        if (e < 4) heights[z * W + x] = Math.max(heights[z * W + x], 1.2 + (4 - e) * 0.8)
    }

    const m: GameMap = {w, h, seed: opts.seed, kind, heights, ground, waterLevel, starts, nodes: []}
    classify(m)

    // ── Every start reaches every other: fords where water or rock cuts them apart
    for (let i = 1; i < starts.length; i++) {
        if (!connected(m, starts[0], starts[i])) carveFord(m, starts[0], starts[i])
    }
    // a vale's river gets fords every ~40 tiles along it anyway (more crossings: more paths to raid and defend)
    if (kind === 'vale') {
        for (let k = -2; k <= 2; k++) {
            const t = k * 0.22 * w
            const ax = cx + ra[0] * t, az = cz + ra[1] * t
            carveFord(m, {tx: Math.round(ax - ra[1] * 14), tz: Math.round(az + ra[0] * 14)}, {tx: Math.round(ax + ra[1] * 14), tz: Math.round(az - ra[0] * 14)}, true)
        }
        for (let i = 1; i < starts.length; i++) if (!connected(m, starts[0], starts[i])) carveFord(m, starts[0], starts[i])
    }

    // ── Resources
    const taken = new Uint8Array(w * h)
    const nearStart = (tx: number, tz: number, r: number) => starts.some(st => Math.hypot(tx - st.tx, tz - st.tz) < r)
    const free = (tx: number, tz: number) => tx > 1 && tz > 1 && tx < w - 2 && tz < h - 2 && !taken[idx(m, tx, tz)] && m.ground[idx(m, tx, tz)] <= Ground.Sand
    const put = (type: NodeType, tx: number, tz: number, amount = NODE_AMOUNT[type]) => {
        if (!free(tx, tz)) return false
        if (type !== 'deer') taken[idx(m, tx, tz)] = 1
        const j = type === 'tree' ? 0.5 : 0.25
        m.nodes.push({type, tx, tz, x: (tx + 0.5 + rng.range(-j, j)) * TILE, z: (tz + 0.5 + rng.range(-j, j)) * TILE, variant: rng.int(64), amount})
        return true
    }
    // the halls' ground stays clear
    for (const st of starts) for (let z = st.tz - 6; z <= st.tz + 6; z++) for (let x = st.tx - 6; x <= st.tx + 6; x++) if (x >= 0 && z >= 0 && x < w && z < h) taken[idx(m, x, z)] = 1
    const cluster = (type: NodeType, tx: number, tz: number, n: number, spread: number) => {
        let placed = 0
        for (let k = 0; k < n * 6 && placed < n; k++) {
            const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * spread
            if (put(type, Math.round(tx + Math.cos(a) * r), Math.round(tz + Math.sin(a) * r))) placed++
        }
        return placed
    }
    const forest = (tx: number, tz: number, size: number, density: number) => {
        for (let z = tz - size; z <= tz + size; z++) for (let x = tx - size; x <= tx + size; x++) {
            const d = Math.hypot(x - tx, z - tz) / size + perlin2(perm3, x / 5, z / 5) * 0.35
            if (d < 1 && rng.next() < density * (1 - d * 0.45)) put('tree', x, z)
        }
    }
    // the same resources round every start, turned with it: fair starts
    const startAngle = (i: number) => Math.atan2(starts[i].tz - cz, starts[i].tx - cx)
    const around = (i: number, angle: number, dist: number): [number, number] => {
        const a = startAngle(i) + angle
        return [Math.round(starts[i].tx + Math.cos(a) * dist), Math.round(starts[i].tz + Math.sin(a) * dist)]
    }
    starts.forEach((_, i) => {
        cluster('berry', ...around(i, 0.9, 9), 7, 1.8)
        for (let k = 0; k < 4; k++) put('deer', ...around(i, -1.1 + k * 0.08, 15 + k * 0.6))
        put('deer', ...around(i, 2.4, 17))
        put('deer', ...around(i, 2.5, 17.5))
        forest(...around(i, Math.PI * 0.8, 18), 5, 0.75)
        forest(...around(i, Math.PI * 0.45, 20), 4, 0.7)
        forest(...around(i, -Math.PI * 0.65, 21), 4, 0.7)
        cluster('stone', ...around(i, -0.45, 13), 5, 1.4)
        cluster('ore', ...around(i, 0.35, 16), 5, 1.4)
    })
    // forests over the map where a slow noise is high, away from the starts
    const forestLevel = kind === 'fens' ? 0.3 : kind === 'highlands' ? 0.22 : 0.2
    for (let z = 2; z < h - 2; z++) for (let x = 2; x < w - 2; x++) {
        if (nearStart(x, z, 16)) continue
        const f = fbm(perm2, x / 22 + 40, z / 22 - 17, 3) + perlin2(perm3, x / 4.5, z / 4.5) * 0.18
        if (f > forestLevel && rng.next() < 0.5) put('tree', x, z)
    }
    // stone and ore in the uplands (and anywhere on a flat map), herds, thickets, fish at the shores
    const extra = Math.round(w * h / 1400)
    for (let k = 0, tries = 0; k < extra && tries < 2000; tries++) {
        const tx = 4 + rng.int(w - 8), tz = 4 + rng.int(h - 8)
        if (nearStart(tx, tz, 20) || !free(tx, tz)) continue
        const high = heights[tz * W + tx] > (kind === 'highlands' ? 6 : 3)
        if (!high && rng.next() < 0.6) continue
        cluster(k % 2 ? 'ore' : 'stone', tx, tz, 4 + rng.int(3), 1.5)
        k++
    }
    for (let k = 0, tries = 0; k < extra && tries < 2000; tries++) {
        const tx = 4 + rng.int(w - 8), tz = 4 + rng.int(h - 8)
        if (nearStart(tx, tz, 20) || !free(tx, tz)) continue
        if (k % 2) cluster('berry', tx, tz, 6, 1.8)
        else for (let d = 0; d < 4; d++) put('deer', tx + rng.int(3) - 1, tz + rng.int(3) - 1)
        k++
    }
    // fish: water tiles next to land, a shoal every so often
    for (let z = 2; z < h - 2; z++) for (let x = 2; x < w - 2; x++) {
        if (m.ground[idx(m, x, z)] !== Ground.Water) continue
        const shore = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => walkableGround(m, x + dx, z + dz))
        if (shore && rng.next() < (kind === 'fens' ? 0.05 : 0.025) && !m.nodes.some(n => n.type === 'fish' && Math.abs(n.tx - x) + Math.abs(n.tz - z) < 5)) {
            m.nodes.push({type: 'fish', tx: x, tz: z, x: (x + 0.5) * TILE, z: (z + 0.5) * TILE, variant: rng.int(64), amount: NODE_AMOUNT.fish})
        }
    }
    return m
}

/** Ground classes from the heights: water below the water level, rock where too steep, sand at the shore */
export function classify(m: GameMap) {
    for (let z = 0; z < m.h; z++) for (let x = 0; x < m.w; x++) {
        const [lo, hi] = tileSpan(m, x, z)
        const mid = (lo + hi) / 2
        let g: number = Ground.Grass
        if (mid < m.waterLevel - 0.05) g = Ground.Water
        else if (hi - lo > 2.4) g = Ground.Rock
        else if (mid < m.waterLevel + 0.6) g = Ground.Sand
        else if (hi - lo > 1.2) g = Ground.Meadow
        m.ground[idx(m, x, z)] = g
    }
}

/** Whether two tiles are connected over walkable ground (a flood fill) */
export function connected(m: GameMap, a: {tx: number, tz: number}, b: {tx: number, tz: number}): boolean {
    const seen = new Uint8Array(m.w * m.h)
    const stack = [idx(m, a.tx, a.tz)]
    seen[stack[0]] = 1
    const goal = idx(m, b.tx, b.tz)
    while (stack.length) {
        const i = stack.pop()!
        if (i === goal) return true
        const x = i % m.w, z = (i / m.w) | 0
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx, nz = z + dz
            if (!walkableGround(m, nx, nz)) continue
            const j = idx(m, nx, nz)
            if (!seen[j]) { seen[j] = 1; stack.push(j) }
        }
    }
    return false
}

/** A ford: the ground along the line from a to b raised just out of the water (3 tiles wide), steep spots eased */
export function carveFord(m: GameMap, a: {tx: number, tz: number}, b: {tx: number, tz: number}, onlyWater = false) {
    const W = m.w + 1
    const n = Math.ceil(Math.hypot(b.tx - a.tx, b.tz - a.tz))
    for (let k = 0; k <= n; k++) {
        const t = k / Math.max(1, n)
        const x = Math.round(a.tx + (b.tx - a.tx) * t), z = Math.round(a.tz + (b.tz - a.tz) * t)
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
            const vx = x + dx, vz = z + dz
            if (vx < 0 || vz < 0 || vx > m.w || vz > m.h) continue
            const i = vz * W + vx
            if (m.heights[i] < m.waterLevel + 0.25) m.heights[i] = m.waterLevel + 0.25
            else if (!onlyWater && m.heights[i] > 6) m.heights[i] = m.heights[i] * 0.6 + 2.4
        }
    }
    classify(m)
    // the raised tiles are a ford: shallow ground with water round it
    for (let k = 0; k <= n; k++) {
        const t = k / Math.max(1, n)
        const x = Math.round(a.tx + (b.tx - a.tx) * t), z = Math.round(a.tz + (b.tz - a.tz) * t)
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            const tx = x + dx, tz = z + dz
            if (tx < 0 || tz < 0 || tx >= m.w || tz >= m.h) continue
            const [lo] = tileSpan(m, tx, tz)
            if (m.ground[idx(m, tx, tz)] === Ground.Sand && lo < m.waterLevel + 0.3) m.ground[idx(m, tx, tz)] = Ground.Ford
        }
    }
}
