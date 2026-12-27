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
    /** no water: a vale without its river, no fords, no fish */
    dry?: boolean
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
    const waterLevel = opts.dry ? -99 : 0
    const cx = w / 2, cz = h / 2

    // ── The starts: a ring round the centre, evenly spaced from a random turn
    const starts: {tx: number, tz: number}[] = []
    const turn = rng.next() * Math.PI * 2
    const radius = w * (opts.players > 2 ? 0.33 : 0.31)
    starts.push({tx: Math.round(cx + Math.cos(turn) * radius), tz: Math.round(cz + Math.sin(turn) * radius)})
    // the others: the first's tile turned about the middle, as the resources are (rounding each on its own put the
    // second start a tile off its mirror: its resources and ground were not quite the first's)
    for (let i = 1; i < opts.players; i++) {
        const t = i / opts.players * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t)
        const fx = starts[0].tx + 0.5 - cx, fz = starts[0].tz + 0.5 - cz
        starts.push({tx: Math.floor(cx + fx * c - fz * sn), tz: Math.floor(cz + fx * sn + fz * c)})
    }

    // ── Heights: rolling ground (fbm); the kind adds hills, a river or ponds
    const s = 1 / 48
    // a river: a wandering line across the map, between the starts (perpendicular to the first start's direction)
    const riverAngle = turn + Math.PI / 2 + (opts.players === 2 ? 0 : Math.PI / opts.players)
    const ra = [Math.cos(riverAngle), Math.sin(riverAngle)]
    const base = (x: number, z: number): number => {
        let y = 2.5 + fbm(perm, x * s, z * s, 4) * 4
        if (kind === 'highlands') y += Math.max(0, fbm(perm2, x * s * 0.7 + 3, z * s * 0.7 - 5, 4)) * 16 + Math.abs(perlin2(perm3, x * s * 1.6, z * s * 1.6)) * 3
        if (kind === 'vale') {
            // distance to the river's centre line, which wanders by noise
            const px = x - cx, pz = z - cz
            const along = px * ra[0] + pz * ra[1], across = -px * ra[1] + pz * ra[0]
            // (an odd wander: the river turned half round lies on itself, so two players' halves match)
            const wander = (perlin2(perm2, along / 30, 0.5) - perlin2(perm2, -along / 30, 0.5)) * 9
            const d = Math.abs(across - wander)
            const bank = Math.min(1, d / 6)
            y = y * (0.3 + 0.7 * bank * bank) - (opts.dry ? 0 : (1 - Math.min(1, d / 3.2)) * 3.2)
            y += Math.max(0, fbm(perm3, x * s * 0.8, z * s * 0.8, 3)) * 6
        }
        if (kind === 'fens') {
            y = 1.4 + fbm(perm, x * s * 1.3, z * s * 1.3, 4) * 3
            const pond = fbm(perm2, x / 14, z / 14, 3)
            if (pond > 0.18) y -= (pond - 0.18) * 14
        }

        return y
    }
    // the same land round every start: each point blends the base at its turns into the first start's sector
    // (weighted by how near each turn falls to that sector's middle: one sample in the middle, two at a border)
    const N = Math.max(1, opts.players), a0 = turn
    for (let z = 0; z <= h; z++) {
        for (let x = 0; x <= w; x++) {
            if (N === 1) { heights[z * W + x] = base(x, z); continue }
            let sum = 0, wsum = 0
            for (let k = 0; k < N; k++) {
                const t = -k / N * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t)
                const rx = cx + (x - cx) * c - (z - cz) * sn, rz = cz + (x - cx) * sn + (z - cz) * c
                let da = Math.atan2(rz - cz, rx - cx) - a0
                da = Math.atan2(Math.sin(da), Math.cos(da))
                const wk = Math.exp(-((da / (Math.PI / N)) ** 2) * 4)
                sum += base(rx, rz) * wk
                wsum += wk
            }
            heights[z * W + x] = sum / Math.max(1e-6, wsum)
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
    if (kind === 'vale' && !opts.dry) {
        for (let k = -2; k <= 2; k++) {
            const t = k * 0.22 * w
            const ax = cx + ra[0] * t, az = cz + ra[1] * t
            carveFord(m, {tx: Math.round(ax - ra[1] * 14), tz: Math.round(az + ra[0] * 14)}, {tx: Math.round(ax + ra[1] * 14), tz: Math.round(az - ra[0] * 14)}, true)
        }
        for (let i = 1; i < starts.length; i++) if (!connected(m, starts[0], starts[i])) carveFord(m, starts[0], starts[i])
    }

    // ── Resources: made in the first start's sector (its start's and the land's share), then turned onto every other
    // start's: every player finds the same berries, herds, forests, outcrops and fish round them
    const taken = new Uint8Array(w * h), claim = new Uint8Array(w * h)
    const nearStart = (tx: number, tz: number, r: number) => starts.some(st => Math.hypot(tx - st.tx, tz - st.tz) < r)
    const ok = (tx: number, tz: number, mark: Uint8Array) => tx > 1 && tz > 1 && tx < w - 2 && tz < h - 2 && !mark[idx(m, tx, tz)] && m.ground[idx(m, tx, tz)] <= Ground.Sand
    const inSector = (tx: number, tz: number) => {
        if (N === 1) return true
        let da = Math.atan2(tz + 0.5 - cz, tx + 0.5 - cx) - a0
        da = Math.atan2(Math.sin(da), Math.cos(da))
        return Math.abs(da) <= Math.PI / N
    }
    const canon: {type: NodeType, tx: number, tz: number, amount: number, j: number, variant: number}[] = []
    const want = (type: NodeType, tx: number, tz: number, amount = NODE_AMOUNT[type]) => {
        if (!ok(tx, tz, claim)) return false
        if (type !== 'deer') claim[idx(m, tx, tz)] = 1
        canon.push({type, tx, tz, amount, j: rng.next(), variant: rng.int(64)})
        return true
    }
    // the halls' ground stays clear
    for (const st of starts) for (let z = st.tz - 6; z <= st.tz + 6; z++) for (let x = st.tx - 6; x <= st.tx + 6; x++) if (x >= 0 && z >= 0 && x < w && z < h) { taken[idx(m, x, z)] = 1; claim[idx(m, x, z)] = 1 }
    const cluster = (type: NodeType, tx: number, tz: number, n: number, spread: number) => {
        let placed = 0
        for (let k = 0; k < n * 6 && placed < n; k++) {
            const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * spread
            if (want(type, Math.round(tx + Math.cos(a) * r), Math.round(tz + Math.sin(a) * r))) placed++
        }
        return placed
    }
    const forest = (tx: number, tz: number, size: number, density: number) => {
        for (let z = tz - size; z <= tz + size; z++) for (let x = tx - size; x <= tx + size; x++) {
            const d = Math.hypot(x - tx, z - tz) / size + perlin2(perm3, x / 5, z / 5) * 0.35
            if (d < 1 && rng.next() < density * (1 - d * 0.45)) want('tree', x, z)
        }
    }
    // the first start's own resources (berries near, a herd, three woods, stone and ore)
    const around = (angle: number, dist: number): [number, number] => {
        const a = a0 + angle
        return [Math.round(starts[0].tx + Math.cos(a) * dist), Math.round(starts[0].tz + Math.sin(a) * dist)]
    }
    cluster('berry', ...around(0.9, 9), 7, 1.8)
    for (let k = 0; k < 4; k++) want('deer', ...around(-1.1 + k * 0.08, 15 + k * 0.6))
    want('deer', ...around(2.4, 17))
    want('deer', ...around(2.5, 17.5))
    forest(...around(Math.PI * 0.8, 18), 5, 0.75)
    forest(...around(Math.PI * 0.45, 20), 4, 0.7)
    forest(...around(-Math.PI * 0.65, 21), 4, 0.7)
    cluster('stone', ...around(-0.45, 13), 5, 1.4)
    cluster('ore', ...around(0.35, 16), 5, 1.4)
    // forests over the sector where a slow noise is high, away from the starts
    const forestLevel = kind === 'fens' ? 0.3 : kind === 'highlands' ? 0.22 : 0.2
    for (let z = 2; z < h - 2; z++) for (let x = 2; x < w - 2; x++) {
        if (!inSector(x, z) || nearStart(x, z, 16)) continue
        const f = fbm(perm2, x / 22 + 40, z / 22 - 17, 3) + perlin2(perm3, x / 4.5, z / 4.5) * 0.18
        if (f > forestLevel && rng.next() < 0.5) want('tree', x, z)
    }
    // stone and ore in the uplands (and anywhere on a flat map), herds, thickets: the sector's share
    const extra = Math.max(1, Math.round(w * h / 1400 / N))
    for (let k = 0, tries = 0; k < extra && tries < 2000; tries++) {
        const tx = 4 + rng.int(w - 8), tz = 4 + rng.int(h - 8)
        if (!inSector(tx, tz) || nearStart(tx, tz, 20) || !ok(tx, tz, claim)) continue
        const high = heights[tz * W + tx] > (kind === 'highlands' ? 6 : 3)
        if (!high && rng.next() < 0.6) continue
        cluster(k % 2 ? 'ore' : 'stone', tx, tz, 4 + rng.int(3), 1.5)
        k++
    }
    for (let k = 0, tries = 0; k < extra && tries < 2000; tries++) {
        const tx = 4 + rng.int(w - 8), tz = 4 + rng.int(h - 8)
        if (!inSector(tx, tz) || nearStart(tx, tz, 20) || !ok(tx, tz, claim)) continue
        if (k % 2) cluster('berry', tx, tz, 6, 1.8)
        else for (let d = 0; d < 4; d++) want('deer', tx + rng.int(3) - 1, tz + rng.int(3) - 1)
        k++
    }
    // turned onto every start's sector (a tile that is not free there: left out)
    for (let k = 0; k < N; k++) {
        const t = k / N * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t)
        for (const n of canon) {
            const fx = n.tx + 0.5 - cx, fz = n.tz + 0.5 - cz
            let tx = Math.floor(cx + fx * c - fz * sn), tz = Math.floor(cz + fx * sn + fz * c)
            // (a turn off the grid can land two on one tile, or one on the water's edge: the nearest free next to it)
            if (!ok(tx, tz, taken)) {
                const near = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([dx, dz]) => [tx + dx, tz + dz]).find(([x, z]) => ok(x, z, taken))
                if (!near) continue
                ;[tx, tz] = near
            }
            if (n.type !== 'deer') taken[idx(m, tx, tz)] = 1
            const jit = (n.type === 'tree' ? 0.5 : 0.25) * (n.j * 2 - 1)
            m.nodes.push({type: n.type, tx, tz, x: (tx + 0.5 + jit) * TILE, z: (tz + 0.5 - jit * 0.7) * TILE, variant: (n.variant + k * 13) % 64, amount: n.amount})
        }
    }
    // fish: water tiles next to land in the sector, a shoal every so often, turned the same way
    const fish: [number, number][] = []
    for (let z = 2; z < h - 2; z++) for (let x = 2; x < w - 2; x++) {
        if (!inSector(x, z) || m.ground[idx(m, x, z)] !== Ground.Water) continue
        const shore = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => walkableGround(m, x + dx, z + dz))
        if (shore && rng.next() < (kind === 'fens' ? 0.05 : 0.025) && !fish.some(f => Math.abs(f[0] - x) + Math.abs(f[1] - z) < 5)) fish.push([x, z])
    }
    for (let k = 0; k < N; k++) {
        const t = k / N * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t)
        for (const [x, z] of fish) {
            const fx = x + 0.5 - cx, fz = z + 0.5 - cz
            const tx = Math.floor(cx + fx * c - fz * sn), tz = Math.floor(cz + fx * sn + fz * c)
            if (tx < 1 || tz < 1 || tx >= w - 1 || tz >= h - 1 || m.ground[idx(m, tx, tz)] !== Ground.Water) continue
            m.nodes.push({type: 'fish', tx, tz, x: (tx + 0.5) * TILE, z: (tz + 0.5) * TILE, variant: rng.int(64), amount: NODE_AMOUNT.fish})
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
