import {stream} from '../looklab/random.js'
import type {Piece} from './plot.js'

// Between the houses: what stands in the yard by the door, in the kitchen garden, behind the house, along the fence and before it. The plot's
// grammar (plot.ts) says where the house, the path, the beds and the bushes are; this goes over what it left free, and changes none of it: a
// plot of an old game keeps all it had. Each thing knows where such a thing belongs (pots by the door, a butt under the eaves, hives with
// their backs to the far fence), is put at the first such place that has room for it, and else is not there. How many come is how full the
// garden is; which come first, its kind and who lives there. The same numbers give the same garden, and a pull moves what is there along.
// What each is made of: things/garden.ts.

/** what a garden is mostly for; `as-it-comes`: as who lives there */
export const KINDS = ['as-it-comes', 'kitchen', 'flowers', 'orchard', 'work'] as const
export type GardenKind = typeof KINDS[number]
/** what a garden is laid out by */
export interface GardenLike {
    /** how full: 0 … 1 */
    full: number
    kind: GardenKind
    /** of the house: 0 … 1, and its years */
    wealth: number
    age: number
    /** the house itself, without what stands about it: how wide and deep it is, how high its ridge is */
    house: [wide: number, deep: number, high: number]
    /** it is a hall, with wings: what leans on a wall finds none where a house has one */
    hall?: boolean
    /** the fence is a hedge */
    hedge?: boolean
    /** what was taken away by hand, or has no room for something else that stands there */
    not?: readonly string[]
}

/** how wide, how deep each is, as it stands with its front to the one who looks (things/garden.ts has the same: a test holds them together) */
export const SIZES: Record<string, [wide: number, deep: number]> = {
    pots: [0.8, 0.5], butt: [0.8, 0.75], tools: [1.2, 0.4], climber: [1.3, 0.4], ladder: [0.6, 0.9], table: [2, 1.5], logs: [2.1, 0.75], chop: [1.5, 1.3], barrow: [0.8, 1.6], heap: [1.5, 1.3], cart: [1.5, 3.4], churns: [1, 0.5], trough: [1.6, 0.7],
    line: [3.7, 0.9], hives: [2.1, 0.8], coop: [1.9, 2.2], rows: [3, 2.1], pumpkins: [2.4, 2], beans: [2.6, 1.3], border: [1.5, 0.7], tall: [1.5, 0.55], canes: [1.5, 0.6], arch: [2.1, 0.6], wild: [1.6, 0.6], nest: [1.1, 1.1], fruit: [1.7, 1.7], hedge: [1.5, 0.7],
}
/** what each is called */
export const NAMED: Record<string, string> = {pots: 'Flower pots', butt: 'Water butt', tools: 'Tools', climber: 'Climbing flowers', ladder: 'Ladder', table: 'Garden table', logs: 'Wood pile', chop: 'Chopping block', barrow: 'Wheelbarrow', heap: 'Compost', cart: 'Cart', churns: 'Milk churns', trough: 'Trough', line: 'Washing line', hives: 'Beehives', coop: 'Hen house', rows: 'Vegetable rows', pumpkins: 'Pumpkins', beans: 'Bean poles', border: 'Flowers', tall: 'Tall flowers', canes: 'Raspberries', arch: 'Flower arch', wild: 'Wild flowers', nest: 'Storks\' nest', fruit: 'Fruit tree', hedge: 'Hedge'}
/** how much each kind of garden wants of each: 1 as any, 0 none */
const WANTS: Record<Exclude<GardenKind, 'as-it-comes'>, Record<string, number>> = {
    kitchen: {beans: 2, rows: 2, pumpkins: 1.5, canes: 1.6, heap: 1.6, barrow: 1.5, coop: 1.2, border: 0.5, table: 0.3, hives: 0.7, chop: 0.8, cart: 0.5, tall: 0.9, arch: 0.3, fruit: 0.8},
    flowers: {border: 2.2, tall: 1.9, arch: 2.2, pots: 1.6, climber: 1.8, table: 1.7, hives: 1.3, rows: 0.3, beans: 0.5, pumpkins: 0.3, coop: 0.3, chop: 0.3, heap: 0.5, cart: 0, barrow: 0.8, logs: 0.7, canes: 0.5, wild: 1.6, fruit: 0.8},
    orchard: {fruit: 2.6, hives: 2, ladder: 2, barrow: 1.3, canes: 1.5, wild: 1.5, rows: 0.5, beans: 0.5, pumpkins: 0.5, border: 0.6, coop: 1, cart: 0.8, table: 1, tall: 0.6},
    work: {logs: 2, chop: 2.2, cart: 2.4, tools: 2, churns: 2, trough: 2, butt: 1.6, coop: 1.5, heap: 1.2, ladder: 1.5, barrow: 1.2, border: 0.3, arch: 0, table: 0.3, climber: 0.5, rows: 0.9, beans: 0.8, fruit: 0.5, hives: 0.5, pumpkins: 0.8},
}
/** who lives there wants this more the richer they are (over 1), or the poorer (under) */
const RICH: Record<string, number> = {arch: 2.2, table: 1.8, border: 1.6, climber: 1.3, pots: 1.3, tall: 1.1, coop: 0.7, chop: 0.7, cart: 0.8, heap: 0.7, rows: 0.8, logs: 0.9, line: 0.9}

type Rect = [x: number, z: number, wide: number, deep: number]
const FRONT = Math.PI, BACK = 0, LEFT = -Math.PI / 2, RIGHT = Math.PI / 2
const across = (turn: number) => Math.abs(Math.sin(turn)) > 0.7
/** what of a grammar's piece nothing else may stand on */
function taken(p: Piece): Rect | null {
    switch (p.name) {
    case 'House': case 'Fence': case 'Square': return null
    case 'Path': return [p.x, p.z, p.wide + 0.3, p.deep]
    case 'Bed': case 'Kitchen bed': return p.deep > p.wide ? [p.x, p.z, 2.1, 3.4] : [p.x, p.z, 3.4, 2.1]
    case 'Bush': return [p.x, p.z, 1.5, 1.5]
    case 'Tree': case 'Apple tree': return [p.x, p.z, 1.3, 1.3]
    case 'Wood pile': return [p.x, p.z, 1.1, 2.2]
    case 'Barrels': case 'Bench': return [p.x, p.z, 1.1, 1.8]
    case 'Flag': return [p.x, p.z, 1, 1]
    case 'Haystack': return [p.x, p.z, 2.8, 2.8]
    case 'Barn': return [p.x, p.z - 0.8, p.wide, p.deep + 1.6]
    default: return [p.x, p.z, p.wide, p.deep]
    }
}

/** What stands between the pieces the grammar laid on a plot so wide and deep */
export function between(pieces: readonly Piece[], wide: number, deep: number, seed: number, like: GardenLike): Piece[] {
    const house = pieces.find(p => p.name === 'House'), {full} = like
    if (!house || full <= 0) return []
    const r = stream(seed * 7919 + 17, 'between'), [W, D, high] = like.house, paved = pieces.find(p => p.name === 'Square')?.deep ?? 0, fenced = pieces.some(p => p.name === 'Fence'), not = new Set(like.not)
    // the fence's lines, and the walls
    const fx = wide / 2 - 0.15, fb = deep / 2 - 0.15, ff = -deep / 2 + paved + 0.15, hx = house.x, hz = house.z, wl = hx - W / 2, wr = hx + W / 2, wf = hz - D / 2, wb = hz + D / 2
    const four = pieces.filter(p => p.name === 'Fence').length > 6, all: Rect[] = [[hx, hz, W + 0.5, D + 0.5]], out: Piece[] = []
    for (const p of pieces) { const t = taken(p); if (t) all.push(t) }
    // (nothing in the door, in a gate, on the way from the one to the other)
    all.push([hx, (ff + wf) / 2, 1.9, Math.max(0.1, wf - ff) + 0.6], [hx, ff - 0.4, 2.1, 2.6])
    if (four) all.push([(fx + wr) / 2, 0, fx - wr + 1, 3], [-(fx - wl) / 2, 0, fx + wl + 1, 3], [0, (fb + wb) / 2, 3, fb - wb + 1])

    // who lives there: nobody is quite as rich as the next, and the kind of garden goes by it
    const rich = Math.min(1, Math.max(0, like.wealth + r.around(0.24))), any = r.next()
    const kind = like.kind !== 'as-it-comes' ? like.kind : (rich > 0.62 ? any < 0.66 ? 'flowers' : any < 0.86 ? 'orchard' : 'kitchen' : rich > 0.34 ? any < 0.34 ? 'kitchen' : any < 0.6 ? 'flowers' : any < 0.8 ? 'orchard' : 'work' : any < 0.5 ? 'kitchen' : any < 0.86 ? 'work' : 'orchard')
    const old = Math.min(1, like.age / 200)
    /** each has a number of its own, from its name: more of one thing changes nothing for the others */
    const own = (id: string) => stream(seed * 31 + 7, id)
    /** whether it is there at all: how full the garden is over how late this one comes (0 first … 1 last) */
    const comes = (sort: string, id: string, late: number) => {
        const want = (WANTS[kind][sort] ?? 1) * (1 + ((RICH[sort] ?? 1) - 1) * (rich * 2 - 0.6))
        return want > 0 && full * Math.max(0.1, want) > late * (0.55 + 0.9 * own(id).next())
    }
    const free = ([x, z, w, d]: Rect, inside = true, gap = 0.12): boolean => {
        if (inside ? Math.abs(x) + w / 2 > fx - 0.05 || z + d / 2 > fb - 0.05 || z - d / 2 < ff + 0.05 : false) return false
        for (const o of all) if (Math.abs(x - o[0]) < (w + o[2]) / 2 + gap && Math.abs(z - o[1]) < (d + o[3]) / 2 + gap) return false
        return true
    }
    const lay = (sort: string, id: string, x: number, z: number, turn: number, more: Partial<Piece> = {}, room = true) => {
        const [w, d] = SIZES[sort], s = more.size ?? 1, q = across(turn), rect: Rect = [x, z, (q ? d : w) * s, (q ? w : d) * s], k = own(id + '?')
        if (room) all.push(rect)
        out.push({name: sort, id, x, z, wide: rect[2], deep: rect[3], turn: turn + (more.turn ?? 0), look: k.int(0, 3), ...more.size ? {size: s} : {}, ...more.y ? {y: more.y} : {}})
    }
    /** at the first of these places that has room for it */
    const put = (sort: string, id: string, late: number, at: [x: number, z: number, turn: number][], {inside = true, size, gap}: {inside?: boolean, size?: number, gap?: number} = {}): boolean => {
        if (!comes(sort, id, late)) return false
        const [w, d] = SIZES[sort].map(v => v * (size ?? 1))
        for (const [n, [x, z, turn]] of at.entries()) {
            const q = across(turn)
            // (which place it is belongs to its name: one that has to go to another is another, and does not fly there)
            if (free([x, z, q ? d : w, q ? w : d], inside, gap)) { lay(sort, n ? id + '/' + n : id, x, z, turn, size ? {size} : {}); return true }
        }
        return false
    }
    /** places from a corner inwards: `to` is the way in, x and z */
    const from = (x: number, z: number, [dx, dz]: [number, number], turn: number, [nx, nz]: [number, number] = [5, 4], step = 0.8): [number, number, number][] => { const l: [number, number, number, number][] = []; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) l.push([x + dx * i * step, z + dz * j * step, turn, i + j]); return l.sort((a, b) => a[3] - b[3]).map(([a, b, c]) => [a, b, c]) }
    // (each garden the other way round than the next)
    const side = r.chance(0.5) ? 1 : -1, sx = (s: number) => s * side

    // ── the yard by the door
    for (const s of [-1, 1]) put('pots', 'pots ' + s, 0.16, [[hx + s * 1.3, wf - 0.62, FRONT]])
    if (!like.hall) put('butt', 'butt', 0.3, [-1, 1].map(s => [hx + sx(s) * (W / 2 - 0.1), wf - 0.72, FRONT]))
    if (!like.hall) put('climber', 'climber', 0.55, [-1, 1].map(s => [hx - sx(s) * (W / 2 - 0.85), wf - 0.46, FRONT]), {gap: 0})
    for (const s of [-1, 1]) for (let k = 0; 1.9 + k * 1.5 < W / 2; k++) put('border', `border ${s} ${k}`, 0.34, [[hx + s * (2.55 + k * 1.5), wf - 0.72, FRONT]], {gap: 0})
    // at its sides: wood by the chimney (at the right end of its roof), what one works with against the walls
    const walls = (sort: string): [number, number, number][] => { const o = SIZES[sort][1] / 2 + 0.34, l = SIZES[sort][0] / 2; return [[wr + o, hz - D / 2 + l + 0.3, RIGHT], [wl - o, hz - D / 2 + l + 0.3, LEFT], [wr + o, hz + D / 2 - l, RIGHT], [wl - o, hz + D / 2 - l, LEFT], [wr - l - 0.2, wb + o, BACK], [wl + l + 0.2, wb + o, BACK]] }
    if (!like.hall) {
        put('logs', 'logs', 0.42, walls('logs'))
        put('tools', 'tools', 0.36, side > 0 ? walls('tools').slice(1) : walls('tools').slice(3))
        put('ladder', 'ladder', 0.8, walls('ladder').slice(side > 0 ? 2 : 3))
    }
    if (!like.hall && own('nest').next() < 0.16 && comes('nest', 'nest', 0.3)) lay('nest', 'nest', hx - W * 0.28, hz, 0, {y: high + 0.34}, false)

    // ── behind the house and beside it, from the corners in
    const bl: [number, number] = [-fx + 0.3, fb - 0.3], yard = Math.max(0, fb - wb), corner = (s: number, sort: string, turn: number, n?: [number, number]) => { const [w, d] = SIZES[sort], q = across(turn), [a, b] = q ? [d, w] : [w, d]; return from(s < 0 ? bl[0] + a / 2 : -bl[0] - a / 2, bl[1] - b / 2, [-s, -1], turn, n) }
    put('coop', 'coop', 0.44, [...corner(sx(1), 'coop', FRONT, [2, 2]), ...corner(sx(-1), 'coop', FRONT, [2, 2])])
    put('heap', 'heap', 0.6, [...corner(sx(-1), 'heap', FRONT, [2, 2]), ...corner(sx(1), 'heap', FRONT, [3, 2])])
    // (a few trees, each with room for its crown; an old garden has large ones)
    const trees = kind === 'orchard' ? 7 : 2, grown = 0.62 + 0.34 * old
    for (let k = 0, n = 0; k < 14 && n < trees; k++) {
        const s = sx(k % 2 ? 1 : -1), x = s * (fx - 1.35 - (k >> 1) % 3 * 2.9), z = (k >> 1) < 3 ? fb - 1.35 : fb - 1.35 - 2.9 * ((k >> 1) - 2)
        if (out.every(o => o.name !== 'fruit' || Math.hypot(o.x - x, o.z - z) > 2.5) && pieces.every(p => !/tree/i.test(p.name) || Math.hypot(p.x - x, p.z - z) > 2.6) && put('fruit', 'fruit ' + k, kind === 'orchard' ? 0.35 + n * 0.14 : 0.5 + n * 0.2, [[x, z, own('fruit' + k).range(0, 6)]], {size: grown * own('grown' + k).range(0.88, 1.12)})) n++
    }
    // the line: where the wind comes to it
    put('line', 'line', 0.2, [[hx, wb + Math.min(yard - 0.9, 2.3), BACK], ...corner(sx(-1), 'line', BACK, [3, 3]), [sx(1) * (fx + W / 2 + Math.abs(hx)) / 2, hz + 0.3, RIGHT], [sx(-1) * (fx + W / 2 + Math.abs(hx)) / 2, hz + 0.3, RIGHT], [sx(1) * (fx - 2.4), ff + 1, BACK]])
    put('hives', 'hives', 0.62, [...corner(sx(-1), 'hives', FRONT, [6, 1]), [sx(-1) * (fx - 0.75), hz, sx(-1) > 0 ? LEFT : RIGHT]])
    // the kitchen garden: bed by bed
    const veg: [string, number][] = [['rows', 0.34], ['beans', 0.38], ['pumpkins', 0.62], ['rows', 0.66], ['beans', 0.86], ['rows', 0.9]]
    for (const [k, [sort, late]] of veg.entries()) put(sort, sort + ' ' + k, late, [...corner(sx(k % 2 ? -1 : 1), sort, BACK, [7, 5]), ...corner(sx(1), sort, RIGHT, [3, 9]), ...corner(sx(-1), sort, RIGHT, [3, 9])])
    put('chop', 'chop', 0.56, [[wr + 1.5, hz + D / 2 + 0.7, 0], [wl - 1.5, hz + D / 2 + 0.7, 0], ...corner(1, 'chop', 0, [4, 4])])
    put('barrow', 'barrow', 0.58, [[sx(1) * (W / 2 + 1.1), wb + 1, 0.5 * side], ...corner(sx(1), 'barrow', 0, [6, 4])].map(([x, z]) => [x, z, 0]))
    put('table', 'table', 0.66, [[sx(1) * (W / 4 + 1.1) + hx, (ff + wf) / 2 - 0.1, 0], [sx(-1) * (W / 4 + 1.1) + hx, (ff + wf) / 2 - 0.1, 0], [hx + sx(1) * 2, wb + 1.4, 0], ...corner(sx(1), 'table', 0, [5, 4])])

    // ── along the fence: one thing for each side, or nothing; a side that is left alone is a place for the eye
    if (fenced || like.hedge) {
        const ways: ['left' | 'right' | 'back' | 'front', number][] = [['left', 0.5], ['right', 0.56], ['back', 0.44], ['front', 0.38]]
        for (const [way, late] of ways) {
            const o = own(way), choose = kind === 'kitchen' ? ['canes', 'tall', 'border', 'tall'] : kind === 'flowers' ? ['border', 'tall', 'border', 'tall'] : kind === 'orchard' ? ['canes', 'border', 'canes', 'tall'] : ['tall', 'canes', 'border', 'canes'], sort = way === 'front' ? o.chance(0.75) ? 'border' : 'tall' : choose[o.int(0, 3)]
            if (!comes(sort, way, late)) continue
            const [w, d] = SIZES[sort], [lo, hi, at, turn] = way === 'left' ? [ff, fb, -fx + d / 2 + 0.16, RIGHT] : way === 'right' ? [ff, fb, fx - d / 2 - 0.16, LEFT] : way === 'back' ? [-fx, fx, fb - d / 2 - 0.16, FRONT] : [-fx, fx, ff + d / 2 + 0.16, FRONT], n = Math.floor((hi - lo - 0.8) / w), most = Math.round(1 + n * (0.25 + 0.6 * full) * (0.55 + 0.45 * o.next())), first = o.int(0, Math.max(0, n - most)), off = (hi - lo - n * w) / 2 + w / 2
            for (let k = first; k < first + most; k++) { const id = `${way} ${k}`, a = lo + off + k * w, [x, z] = way === 'back' || way === 'front' ? [a, at] : [at, a]; if (free([x, z, across(turn) ? d : w, across(turn) ? w : d], true, -0.02)) lay(sort, id, x, z, turn) }
        }
        // ── the gate, and the verge before the fence
        if (!four && fenced && !paved) {
            if (comes('arch', 'arch', 0.78)) lay('arch', 'arch', 0, ff, 0, {}, false)
            const verge = ff - 0.62
            put('churns', 'churns', 0.72, [sx(1), sx(-1)].map(s => [s * 1.75, verge, FRONT]), {inside: false})
            put('trough', 'trough', 0.84, [sx(-1), sx(1)].map(s => [s * 2.2, verge - 0.05, FRONT]), {inside: false})
            put('cart', 'cart', 1.05, [[sx(1) * (fx - 2.2), ff - 1.05, RIGHT]], {inside: false})
            const n = Math.floor((fx * 2 - 0.4) / 1.6)
            for (let k = 0; k < n; k++) put('wild', 'wild ' + k, 0.55 + 0.5 * own('wild' + k).next(), [[-fx + 0.2 + (fx * 2 - 0.4 - n * 1.6) / 2 + 0.8 + k * 1.6, ff - 0.42, FRONT]], {inside: false, gap: 0})
        }
    }
    // (what was taken away leaves its place free: nothing else moves for it)
    return not.size ? out.filter(p => !not.has(p.id!)) : out
}
/** Instead of a fence: bush by bush, as long as it was */
export function hedged(pieces: readonly Piece[]): Piece[] {
    return pieces.flatMap(p => {
        if (p.name !== 'Fence') return [p]
        const along = p.deep > p.wide, long = Math.max(p.wide, p.deep), n = Math.max(1, Math.round(long / 1.5)), one = long / n
        return Array.from({length: n}, (_, k): Piece => { const a = (k + 0.5) * one - long / 2; return {name: 'hedge', id: `hedge ${Math.sign(Math.round(p.x))} ${Math.sign(Math.round(p.z))} ${(along ? p.z : p.x) > 0 ? 1 : 0} ${k}`, x: p.x + (along ? 0 : a), z: p.z + (along ? a : 0), wide: along ? 0.7 : one, deep: along ? one : 0.7, turn: along ? Math.PI / 2 : 0, look: k % 4, size: one / 1.5} })
    })
}
/** under which nothing grows, as the bare ones of things/garden.ts */
export const BARE: readonly string[] = ['butt', 'table', 'logs', 'chop', 'heap', 'trough', 'coop', 'rows', 'pumpkins', 'beans', 'border', 'tall', 'canes', 'bed']
/** where people stand about by one of them: how far round, how much (as the spots of game.ts) */
export const ABOUT: Record<string, [r: number, much: number]> = {line: [1.5, 130], coop: [2.9, 210], chop: [1.5, 190], logs: [1.3, 150], butt: [0.9, 150], trough: [1.3, 185], table: [1.5, 140], heap: [1.1, 120], barrow: [0.8, 90], hives: [1, 60], beans: [1, 80], churns: [0.9, 130]}
