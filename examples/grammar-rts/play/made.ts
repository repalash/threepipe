import {type NodeType, TILE} from '../sim/defs.js'
import {generateMap, heightAt, type MapKind, tileSpan} from '../sim/map.js'
import {Rng} from '../sim/rng.js'
import {type Big, BIG_SIZE} from './big.js'
import {flat} from './maps/flat.js'
import {largeLand, type MapName} from './maps/index.js'

// A land made from a seed: the older game's maps (sim/map.ts), without their water, for the new land and its game. Its hills, and
// what can be gathered on it: woods, berries, stone, ore, deer, the same round every start. Places are metres from the middle
// of the map. Plain data: field/land.ts makes the ground of it, items/game.ts what stands there.

export interface MadeLike {
    kind: MapName
    seed: number
    /** metres a side */
    size: number
    /** how many towns it has room for: their starts lie alike */
    towns: number
}
export type Gives = Exclude<NodeType, 'fish'>
/** one thing to gather: how large (1: as the table has it), how turned, and which of its shapes */
export interface Given {kind: Gives, x: number, z: number, size: number, turn: number, shape: number, /** a tree of just this species (items/species.ts) */ look?: string}
export interface Made {
    /** each town's middle */
    starts: [x: number, z: number][]
    given: Given[]
    height(x: number, z: number): number
    /** too steep to walk or to grow grass on */
    steep(x: number, z: number): boolean
    /** of the Big land: its rivers, what covers it (play/big.ts) */
    big?: Big
}
/** how large it is: the Big land has a size of its own */
export const sizeOf = (kind: MadeLike['kind'], size: number) => largeLand(kind) ? BIG_SIZE : size

/** level ground round a start, and how far on it eases into the land (metres) */
const LEVEL = 33, EASE = 18
/** how far apart those of a kind stand at least */
const APART: Record<Gives, number> = {tree: 1.7, berry: 1.9, stone: 3.7, ore: 3.4, deer: 1.5}
/** of a heap of stones in the older map one has a few large ones here */
const HEAP: Partial<Record<Gives, number>> = {stone: 3, ore: 3}

const kept = new Map<string, Made>()
export function made(like: MadeLike): Made {
    const key = JSON.stringify([like.kind, like.seed, like.size, like.towns])
    let m = kept.get(key)
    if (!m) {
        kept.set(key, m = like.kind === 'flat' ? flat(like) : largeLand(like.kind)?.(like) ?? make(like as MadeLike & {kind: MapKind}))
        if (kept.size > 3) kept.delete(kept.keys().next().value!)
    }
    return m
}

function make({kind, seed, size, towns}: MadeLike & {kind: MapKind}): Made {
    const tiles = Math.round(size / TILE), map = generateMap({size: tiles, players: towns, seed, kind, dry: true}), half = size / 2, W = tiles + 1
    // (one town's share of the land is worked out; the others have just that, turned round the middle)
    const turned = (x: number, z: number, k: number): [number, number] => { const a = k / towns * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [x * c - z * s, x * s + z * c] }
    const first: [number, number] = [map.starts[0].tx * TILE - half, map.starts[0].tz * TILE - half], starts = Array.from({length: towns}, (_, k) => turned(...first, k))
    const own = (x: number, z: number) => { const a = Math.atan2(z, x) - Math.atan2(first[1], first[0]); return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= Math.PI / towns + 1e-6 }
    // a town stands on level ground, wider than the older game's
    for (const [sx, sz] of starts) {
        const level = heightAt(map, sx + half, sz + half)
        for (let z = 0; z <= tiles; z++) for (let x = 0; x <= tiles; x++) {
            const d = Math.hypot(x * TILE - half - sx, z * TILE - half - sz), k = Math.min(1, Math.max(0, 1 - (d - LEVEL) / EASE)), t = k * k * (3 - 2 * k)
            if (t > 0) map.heights[z * W + x] += (level - map.heights[z * W + x]) * t
        }
    }
    const rng = new Rng(seed * 31 + 5), r = () => rng.next(), given: Given[] = [], cell = (x: number, z: number) => Math.floor(x / 4) * 4096 + Math.floor(z / 4), near = new Map<number, Given[]>(), heaps: {kind: Gives, x: number, z: number, n: number}[] = []
    const free = (x: number, z: number, apart: number) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of near.get(cell(x + a * 4, z + b * 4)) ?? []) if (Math.hypot(o.x - x, o.z - z) < Math.max(apart, APART[o.kind])) return false; return true }
    // (stone and ore first: they need the room; the woods stand round them)
    const order: Gives[] = ['stone', 'ore', 'berry', 'deer', 'tree']
    for (const kind_ of order) for (const n of map.nodes) if (n.type === kind_ && own(n.x - half, n.z - half)) {
        let x = n.x - half, z = n.z - half
        if (Math.max(Math.abs(x), Math.abs(z)) > half - 5) continue
        const most = HEAP[kind_]
        if (most) {
            let h = heaps.find(o => o.kind === kind_ && Math.hypot(o.x - x, o.z - z) < 9)
            if (!h) heaps.push(h = {kind: kind_, x, z, n: 0})
            if (h.n >= most) continue
            // (side by side round the first, not one in another)
            if (h.n) { const a = seed + h.n * 2.3; x = h.x + Math.cos(a) * 3.9; z = h.z + Math.sin(a) * 3.9 }
            h.n++
        }
        const places = starts.map((_, k) => turned(x, z, k))
        if (!places.every(p => free(...p, APART[kind_])) || places.some((p, k) => places.slice(k + 1).some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < APART[kind_]))) continue
        const like: Omit<Given, 'x' | 'z'> = {kind: kind_, size: +(kind_ === 'tree' ? 0.85 + r() * 0.75 : 0.88 + r() * 0.3).toFixed(2), turn: +(r() * 6.28).toFixed(2), shape: Math.floor(r() * 3)}
        for (const [a, b] of places) {
            const g: Given = {...like, x: +a.toFixed(2), z: +b.toFixed(2)}, k = cell(a, b), l = near.get(k)
            given.push(g)
            if (l) l.push(g)
            else near.set(k, [g])
        }
    }
    const c = (v: number) => Math.min(tiles - 1, Math.max(0, Math.floor((v + half) / TILE)))
    return {starts, given, height: (x, z) => heightAt(map, x + half, z + half), steep: (x, z) => { const [lo, hi] = tileSpan(map, c(x), c(z)); return hi - lo > 2.4 }}
}
