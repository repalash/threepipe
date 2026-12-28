import {type Object3D} from 'threepipe'
import {random} from '../looklab/plants.js'
import {Rocks} from './formations.js'

// Rock that is painted (NATURE.md): one body that grows out of the ground where the brush goes, not things put side by side.
// The brush says where and how much; what kind of rock it is says the rest. The deeper inside, the higher and the larger its blocks;
// at the edge it breaks up; beyond it lie stones. Its joints and layers run one way through all of it, and so does a vein.
// Each block is known by its place: painting more never changes what is there already, and taking away opens it. So it can be made
// a square of the land at a time (items/rocks.ts).

/** a touch of the brush: where, how far round, how much ore is in it (0 to 1) */
export type Dab = [x: number, z: number, r: number, ore?: number]
export type Area = [x0: number, z0: number, x1: number, z1: number]
export interface Rock {
    /** how high it gets (metres) */ high: number
    /** how thick a layer is, how long and how deep its blocks are (metres) */ layer: number, long: number, deep: number
    /** which way its layers run, how far they lean (radians) */ way: number, lean: number
    /** 0: its top is level; 1: peaks and gaps */ rough: number
    /** 0: whole; 1: rubble */ broken: number
    /** beds: each its own colour, its top level with the next */ flat?: boolean
    /** its corners: 1 sharp, less: weathered */ worn: number
    moss: number
    colours: string[]
    /** columns with six sides, not blocks */ columns?: boolean
    seed: number
}
const GREY = ['#aaa3a8', '#98929c', '#b8b0ae'], WARM = ['#cbbfae', '#b9ab99', '#d6ccbc'], GOLD = ['#d2a05a', '#b57a52', '#c99350']
export const ROCKS: Record<string, Rock> = {
    layered: {high: 3.4, layer: 0.6, long: 2.7, deep: 1.7, way: 0.3, lean: 0.07, rough: 0.3, broken: 0.2, flat: true, worn: 1, moss: 0.5, colours: [...GREY, WARM[0]], seed: 3},
    crag: {high: 5.6, layer: 1.25, long: 1.7, deep: 1.5, way: -0.3, lean: 0.1, rough: 0.95, broken: 0.6, worn: 1, moss: 0.35, colours: GREY, seed: 5},
    granite: {high: 3.8, layer: 0.95, long: 1.9, deep: 1.7, way: 0.5, lean: 0.03, rough: 0.75, broken: 0.3, worn: 0.55, moss: 0.6, colours: [GREY[0], WARM[1], GREY[2]], seed: 8},
    basalt: {high: 4.4, layer: 0.4, long: 0.72, deep: 0.62, way: 0, lean: 0.04, rough: 0.5, broken: 0.4, worn: 1, moss: 0, colours: ['#6d6a78', '#797584', '#625f6e'], columns: true, seed: 2},
    pavement: {high: 0.45, flat: true, layer: 0.5, long: 1.4, deep: 1.15, way: 0.2, lean: 0, rough: 0, broken: 0.25, worn: 1, moss: 0.2, colours: WARM, seed: 6},
    rubble: {high: 1.3, layer: 0.42, long: 0.85, deep: 0.75, way: 0.9, lean: 0.25, rough: 0.7, broken: 1, worn: 1, moss: 0.1, colours: [...GREY, '#6d6a78'], seed: 9},
}
/** veins: how far from each other (metres) */
const EVERY = 5.2

/** a number from 0 to 1 that belongs to a place */
const of = (a: number, b: number, c = 0, d = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647) ^ Math.imul(d | 0, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); h = Math.imul(h ^ h >>> 15, 2246822519); return ((h ^ h >>> 16) >>> 0) / 4294967296 }
const ease = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u) }
const cloud = (x: number, z: number, s: number) => { const i = Math.floor(x), j = Math.floor(z), u = ease(x - i), v = ease(z - j); return (of(i, j, s) * (1 - u) + of(i + 1, j, s) * u) * (1 - v) + (of(i, j + 1, s) * (1 - u) + of(i + 1, j + 1, s) * u) * v }
/** how softly touches grow together */
const SOFT = 2.6
/** how far beyond a touch's own rim anything of it lies */
export const REACH = 4
/** how much ore there is at a place: as in the touches nearest to it */
const oreAt = (dabs: Dab[], x: number, z: number) => { let a = 0, b = 0; for (const [u, v, r, ore = 0] of dabs) { const w = Math.exp((r - Math.hypot(x - u, z - v)) * SOFT); a += w * ore; b += w } return b > 1e-12 ? a / b : 0 }
const VEINS = 0.86
/** whether a vein goes through a place: at that height, along and across the rock's layers */
const veined = (dabs: Dab[], k: Rock, x: number, z: number, y: number) => { const share = oreAt(dabs, x, z); if (share <= 0) return false; const c = Math.cos(k.way), s = Math.sin(k.way), u = x * c + z * s, v = -x * s + z * c, w = u * VEINS + v * 0.5 + y * 0.35 + 0.8 * Math.sin(v * 0.5 + k.seed), m = ((w % EVERY) + EVERY) % EVERY; return Math.abs(m - EVERY / 2) < EVERY * share * 0.5 + 0.1 }
/** what a place in it gives */
export function gives(dabs: Dab[], k: Rock, x: number, z: number): 'stone' | 'ore' { let n = 0; for (let a = 0; a < 9; a++) if (veined(dabs, k, x + (a % 3 - 1) * 0.9, z + (Math.floor(a / 3) - 1) * 0.9, 0.8)) n++; return n >= 4 ? 'ore' : 'stone' }
/** how far inside what is painted a place is (metres; under 0: outside); dabs that touch grow together */
export function inside(dabs: Dab[], x: number, z: number, seed = 0): number {
    let sum = 0
    for (const [a, b, r] of dabs) sum += Math.exp((r - Math.hypot(x - a, z - b)) * SOFT)
    return Math.log(sum || 1e-9) / SOFT + (cloud(x * 0.7, z * 0.7, seed) - 0.5) * 1.3
}
const box = (dabs: Dab[], more: number): Area => [Math.min(...dabs.map(d => d[0] - d[2])) - more, Math.min(...dabs.map(d => d[1] - d[2])) - more, Math.max(...dabs.map(d => d[0] + d[2])) + more, Math.max(...dabs.map(d => d[1] + d[2])) + more]

/** the rock where it is painted; `ground`: how high the land lies there */
export function rockOf(dabs: Dab[], k: Rock, ground: (x: number, z: number) => number = () => 0, /** dug away: there it is open down to the ground */ dug: Dab[] = [], /** only what belongs to this part of the land */ part?: Area): Object3D | null {
    const o = new Rocks(random(k.seed), k.seed), c = Math.cos(k.way), s = Math.sin(k.way), [x0, z0, x1, z1] = part ?? box(dabs, 2.5), mine = (x: number, z: number) => !part || x >= x0 && x < x1 && z >= z0 && z < z1
    const xz = (u: number, v: number): [number, number] => [u * c - v * s, u * s + v * c], uv = (x: number, z: number): [number, number] => [x * c + z * s, -x * s + z * c]
    /** how high it is there: more the deeper inside, in ridges that run as its layers do */
    const high = (u: number, v: number) => {
        const d = inside(dabs, ...xz(u, v), k.seed)
        if (d <= 0) return 0
        if (dug.length) { const [x, z] = xz(u, v), q = Math.max(...dug.map(([a, b, r]) => r - Math.hypot(x - a, z - b))); if (q > 0) return 0 }
        const ridge = cloud(u * 0.28 + 7, v * 0.62, k.seed + 1) * 0.65 + cloud(u * 0.8, v * 0.95 + 3, k.seed + 2) * 0.35
        // (beds go up in steps, so that each is seen; else it rises fast and then no more)
        const up = k.flat && k.high > 1 ? Math.min(k.high, d * 1.15) : k.high * (1 - Math.exp(-d * 0.62))
        return up * (1 - k.rough + k.rough * 2 * ridge * ridge * 1.25) + 0.12
    }
    const vein = (x: number, z: number, y: number) => veined(dabs, k, x, z, y)
    const corners = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => uv(x, z)), u0 = Math.min(...corners.map(p => p[0])), u1 = Math.max(...corners.map(p => p[0])), v0 = Math.min(...corners.map(p => p[1])), v1 = Math.max(...corners.map(p => p[1]))
    const row = k.columns ? k.deep * 1.3 : k.deep, j0 = Math.floor(v0 / row) - 1, j1 = Math.ceil(v1 / row) + 1, i0 = Math.floor(u0 / k.long) - 1, i1 = Math.ceil(u1 / k.long) + 1, tall = Math.ceil(k.high * 1.7 / k.layer)
    if (k.columns) {
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const u = (i + (j & 1) * 0.5) * k.long, v = j * row, h = high(u, v), [x, z] = xz(u, v), q = of(i, j, k.seed)
            if (h < 0.15 || !mine(x, z)) continue
            const up = Math.max(0.2, Math.round(h / k.layer) * k.layer + (q - 0.5) * 0.25), ore = vein(x, z, up)
            o.column([x, ground(x, z) - 0.3, z], k.long * 1.13, up + 0.3, [k.lean, 0.5236 - k.way, 0], ore ? GOLD[Math.floor(q * 3)] : k.colours[Math.floor(q * k.colours.length)])
            if (ore && q > 0.35) o.crystal([x, ground(x, z) + up + 0.1, z], 0.4 + q * 0.3, [q - 0.5, q * 9, 0.3])
        }
    } else for (let n = 0; n <= tall; n++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        // (as in a wall: the joints of one layer are not those of the next; each block a little its own way)
        const q = of(i, j, n, k.seed), q2 = of(j, i, n + 40, k.seed), q3 = of(i + 9, j, n + 80, k.seed), u = (i + ((j + n) & 1) * 0.5 + (q - 0.5) * 0.3) * k.long, v = (j + (q2 - 0.5) * 0.25 + n * 0.13) * k.deep, y = n * k.layer, [x, z] = xz(u, v)
        if (!mine(x, z)) continue
        const h = high(u, v)
        if (h <= y || k.broken > 0.5 && n > 0 && q3 < (k.broken - 0.5) * 0.5) continue
        // (what is shut in on all sides nobody sees)
        const over = y + k.layer * 1.6
        if (h > over && high(u + k.long, v) > over && high(u - k.long, v) > over && high(u, v + k.deep) > over && high(u, v - k.deep) > over) continue
        const top = h < y + k.layer, shrink = top ? 0.8 + q * 0.25 : 1.12, ore = vein(x, z, y), colour = ore ? GOLD[Math.floor(q2 * GOLD.length)] : k.colours[(n + (q3 > 0.8 && !k.flat ? 1 : 0)) % k.colours.length]
        const loose = k.flat ? 0.25 : 1, size = [k.long * shrink * (1 + q3 * 0.18), k.layer * (n ? 1.45 : 1.9), k.deep * shrink * 1.15], turn = [k.lean + (q - 0.5) * 0.1 * (1 + k.broken) * loose, -k.way + (q2 - 0.5) * (0.12 + k.broken * 0.5) * loose, (q3 - 0.5) * 0.12 * (1 + k.broken) * loose], at = [x, ground(x, z) + y + k.layer * 0.35, z]
        o.next = 1000 + Math.floor(q * 40)
        if (k.flat) o.slab([at[0], ground(x, z) + y + k.layer * (n ? 0.5 : 0.3), at[2]], [k.long * (0.98 + q3 * 0.12), k.layer * (n ? 1.04 : 1.5), k.deep * (1.02 + q * 0.12)], turn, colour, top && !ore ? k.moss * (q3 > 0.45 ? 1 : 0) : 0)
        else if (k.worn < 1) o.round(at, size, turn, colour, top ? k.moss : 0, k.worn); else o.block(at, size, turn, colour, top && !ore ? k.moss * (q3 > 0.35 ? 1 : 0) : 0)
        // (it has grown into the open where the vein comes to the day)
        if (ore && top) for (let a = 0; a < 3; a++) { const b = of(i, j, n, a + 200), e = of(j, i, n, a + 300); o.crystal([x + (b - 0.5) * k.long * 0.7, at[1] + size[1] * 0.42, z + (e - 0.5) * k.deep * 0.7], 0.34 + b * 0.34, [(e - 0.5) * 0.9, b * 6, (b - 0.5) * 0.9]) }
    }
    // about it: what broke off, larger near it, on into the grass
    const G = 0.62
    for (let j = Math.floor(z0 / G); j <= z1 / G; j++) for (let i = Math.floor(x0 / G); i <= x1 / G; i++) {
        const q = of(i, j, 500, k.seed), q2 = of(j, i, 501, k.seed), x = (i + q) * G, z = (j + q2) * G
        if (!mine(x, z)) continue
        const d = inside(dabs, x, z, k.seed)
        // (on the floor of what is dug lies a little too)
        const pit = dug.some(([a, b, r]) => Math.hypot(x - a, z - b) < r - 0.3)
        if (pit ? of(i, j, 504, k.seed) > 0.14 : d > 0.35 || d < -2.4 || of(i, j, 502, k.seed) > (0.1 + k.broken * 0.5) * Math.exp((d - 0.35) * 0.95)) continue
        const w = (0.2 + of(i, j, 503, k.seed) * 0.55) * (1 + d * 0.22), at = [x, ground(x, z) + w * 0.18, z], size = [w * 1.3, w * 0.85, w], turn = [(q - 0.5) * 0.6, q2 * 6.28, (q2 - 0.5) * 0.6], colour = vein(x, z, 0.3) ? GOLD[0] : k.colours[Math.floor(q * k.colours.length)]
        o.next = 1000 + Math.floor(q2 * 40)
        if (k.worn < 1) o.round(at, size, turn, colour, k.moss, 0.8); else o.block(at, size, turn, colour, k.moss * 0.4)
    }
    return o.any ? o.done() : null
}
