// Which tree stands where. A wood is not a bag of trees: each kind keeps to the ground it likes, wet or dry, low or high, and to
// its own company; the big ones have room, and between and under them stand their young and the small kinds of the wood's edge.

export interface Kind {id: string, /** how wet it likes the ground, how high up it grows (0 … 1) */ wet: number, high: number, /** a small one: it stands under and beside the others */ small: boolean}
export interface Stands {kind: string, /** times its own height */ size: number, /** which of its kind's shapes: 0 young, 1 and 2 grown, 3 old (items/species.ts) */ shape: number}

const hash = (x: number, z: number, k: number) => { const v = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v) }
const noise = (x: number, z: number, k: number) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return (hash(i, j, k) * (1 - u) + hash(i + 1, j, k) * u) * (1 - w) + (hash(i, j + 1, k) * (1 - u) + hash(i + 1, j + 1, k) * u) * w }
/** metres a big one keeps to the next */
export const ROOM = 3.6
/** … and a patch of wood, as the woods are drawn (woods.ts: SQUARE) */
const PATCH = 40

/** For each place of a tree, which it is and how large; `ground`: how wet and how high it is there (0 … 1) */
export function forest(places: {x: number, z: number}[], kinds: Kind[], ground: (x: number, z: number) => {wet: number, high: number}): Stands[] {
    const big = kinds.filter(k => !k.small), small = kinds.filter(k => k.small), out: Stands[] = [], cells = new Map<string, {x: number, z: number, kind: string}[]>()
    /** the best for a place: what the ground is like, and that like stands by like for some way */
    const best = (all: Kind[], x: number, z: number, way: number) => {
        const g = ground(x, z)
        let most = -1, id = all[0].id
        all.forEach((k, n) => { const fits = Math.exp(-(((g.wet - k.wet) / 0.24) ** 2) - ((g.high - k.high) / 0.34) ** 2), s = fits * (0.12 + noise(x / way, z / way, 20 + n) ** 2) + 0.05 * hash(x, z, 40 + n) * fits; if (s > most) { most = s; id = k.id } })
        return id
    }
    // (in an order of chance: the big ones take their room where they come first)
    const order = places.map((p, k) => ({k, at: hash(p.x, p.z, 1)})).sort((a, b) => a.at - b.at)
    for (const {k} of order) {
        const {x, z} = places[k], i = Math.floor(x / ROOM), j = Math.floor(z / ROOM), by: {x: number, z: number, kind: string}[] = []
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) by.push(...cells.get((i + a) + ',' + (j + b)) ?? [])
        const near = by.filter(o => Math.hypot(o.x - x, o.z - z) < ROOM), chance = hash(x, z, 2)
        if (big.length && !near.length) {
            const kind = best(big, x, z, 26), key = i + ',' + j, l = cells.get(key), one = {x, z, kind}
            if (l) l.push(one); else cells.set(key, [one])
            // (an old one here and there, with the largest)
            // (one grown shape for a patch of wood, each tree turned its own way: every other shape there is drawn by itself)
            const size = 0.82 + 0.42 * hash(x, z, 3), patch = hash(Math.floor(x / PATCH), Math.floor(z / PATCH), 5)
            out[k] = {kind, size, shape: size > 1.12 && hash(x, z, 5) < 0.4 ? 3 : patch < 0.5 ? 1 : 2}
        } else if (small.length && (!near.length || chance < 0.42)) out[k] = {kind: best(small, x, z, 14), size: 0.7 + 0.45 * hash(x, z, 3), shape: Math.floor(hash(Math.floor(x / PATCH), Math.floor(z / PATCH), 6) * 4)}
        // (a young one of the kind beside it)
        else out[k] = {kind: near[0]?.kind ?? big[0].id, size: 0.34 + 0.26 * hash(x, z, 3), shape: 0}
    }
    return out
}
