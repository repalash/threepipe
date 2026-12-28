/** Where things are, and finding the way. Places are whole millimetres */
import {BUILDINGS, NPCS, PLACES, PlaceId, PLAN, PLOT, plots, VIEW, WORKERS} from './data.js'
import {Game, sides} from './engine.js'

export const MM = 1000
/** Cells of half a metre, for finding the way */
const CELL = 500

export interface Point {x: number, y: number}
export interface Rect extends Point {w: number, h: number}
export const within = (p: Point, r: Rect, by = 0) => p.x > r.x - by && p.x < r.x + r.w + by && p.y > r.y - by && p.y < r.y + r.h + by

/** The corner of a plot: your garage is in the middle of its own, a little to the back */
const HOMES_ = plots('Y'), cornerOf = ({col, row}: {col: number, row: number}): Point => ({x: (24 + (col - HOMES_[0].col - 0.5) * PLOT.w) * MM, y: (12 + (row - HOMES_[0].row) * PLOT.h) * MM})
/** All of the plots together, and a strip of grass around them */
export const FIELD: Rect = (() => {
    const o = cornerOf({col: 0, row: 0})
    return {x: o.x - 4 * MM, y: o.y - 4 * MM, w: (PLAN[0].length * PLOT.w + 8) * MM, h: (PLAN.length * PLOT.h + 8) * MM}
})()
const COLS = Math.round(FIELD.w / CELL), ROWS = Math.round(FIELD.h / CELL)
export const TABLE = {w: 2400, h: 950}

/** What a company has on its land. All of them are the same, each in another place */
export interface Base {
    /** All of the ground that is theirs */
    lot: Rect
    /** The garage: its outer walls, and the door in the front one (mm) */
    garage: Rect
    door: {x: number, w: number}
    mid: Point
    /** Before the door of the garage: that is the way to bed */
    bed: Point
    /** A floor without a roof, with a low wall at the back and at the left. Everybody who works there has a table */
    office: Rect
    walls: Rect[]
    /** The middle of each table: the first belongs to who runs the company */
    tables: Point[]
    /** Where things lie on its floor: old televisions along the back wall, finished computers at the front, and a shelf with disks */
    parts: Point[]
    done: Point[]
    disks: Rect
    atDisks: Point
    /** Planks beside the garage */
    wood: Point
    /** Where job posts stand, beside the path */
    posts: Point[]
    /** The plot of the garage */
    home: {col: number, row: number}
}
/** So many stand side by side in the office; the others are on top of them */
export const ROW = {parts: 8, done: 6}
export const BASES: Base[] = HOMES_.map((home, side) => {
    const o = cornerOf(home), lots = ['L', 'Y', 'O', 'W'].flatMap(k => plots(k)).filter(p => p.side === side), cols = lots.map(p => p.col), rows = lots.map(p => p.row)
    const corner = cornerOf({col: Math.min(...cols), row: Math.min(...rows)}), garage = {x: o.x + 6 * MM, y: o.y + 5.5 * MM, w: 9000, h: 7000}, floor = cornerOf(plots('O').find(p => p.side === side)!), office = {x: floor.x + 2 * MM, y: floor.y + 2 * MM, w: 17 * MM, h: 13.5 * MM}
    const door = {x: garage.x + 5400, w: 2800}, disks = {x: office.x + office.w - 2900, y: office.y + 500, w: 2300, h: 700}
    return {
        home, garage, door, office, disks, lot: {...corner, w: (Math.max(...cols) - Math.min(...cols) + 1) * PLOT.w * MM, h: (Math.max(...rows) - Math.min(...rows) + 1) * PLOT.h * MM},
        mid: {x: garage.x + garage.w / 2, y: garage.y + garage.h / 2}, bed: {x: door.x + door.w / 2, y: garage.y + garage.h + 500}, atDisks: {x: disks.x + disks.w / 2, y: disks.y + 1500},
        walls: [{x: office.x, y: office.y, w: office.w, h: 200}, {x: office.x, y: office.y, w: 200, h: 7500}],
        tables: Array.from({length: WORKERS.most + 1}, (_, i) => ({x: office.x + 2700 + i % 4 * 3900, y: office.y + 5000 + (i >> 2) * 3900})),
        parts: Array.from({length: PLACES.parts.room}, (_, i) => ({x: office.x + 1700 + i % ROW.parts * 1500, y: office.y + 1100})),
        done: Array.from({length: PLACES.done.room}, (_, i) => ({x: office.x + 3000 + i % ROW.done * 2100, y: office.y + office.h - 2100})),
        wood: {x: garage.x + 9800, y: garage.y + 4000}, posts: [2800, 1700, 600, -500].map(x => ({x: garage.x + x, y: garage.y + 11400})),
    }
})
export const baseOf = (g: {side?: number}) => BASES[g.side ?? 0]
/** Yours */
export const [{garage: GARAGE, lot: LOT, door: DOOR, mid: MID, bed: AT_BED, office: OFFICE, tables: TABLES, parts: IN, done: OUT, disks: DISKS, atDisks: AT_DISKS, wood: WOOD, posts: POSTS}] = BASES
/** Where one stands behind a table */
export const atTable = (i: number, side = 0): Point => ({x: BASES[side].tables[i].x, y: BASES[side].tables[i].y - 1000})
/** On the land of a company: whose, or -1 */
export const landOf = (p: Point, by = 0) => BASES.findIndex(b => within(p, b.lot, by))

/** Where somebody lives, the table where they do what they do, and the way they look there. Who runs a place has the table there. In one building the tables stand in a row */
export interface Home {house: Rect, table: Rect, seat: Point, looks: Point}
/** Not in rows like soldiers: each building a little to the side, always the same */
const aside = (i: number, most: number) => ((i * 7919 + 13) % 101 / 100 - 0.5) * 2 * most * MM
const hasTable = (i: number) => !!NPCS[i].craft && !NPCS[i].place
export const HOMES: Home[] = NPCS.map(({house: plot, building, place, seat}, i) => {
    const o = cornerOf(plot), {w, h} = BUILDINGS[building], k = plot.row * PLAN[0].length + plot.col, x = Math.round(o.x + 2.5 * MM + aside(k, 1)), y = Math.round(o.y + 3 * MM + aside(k + 50, 0.8)), behind = seat === 'stands', at = place && cornerOf(place)
    // who has no table of their own stands before the house
    const row = NPCS.slice(0, i).filter((n, j) => n.house.col === plot.col && n.house.row === plot.row && hasTable(j)).length
    const table = at ? {x: at.x + 3300, y: at.y + 10600, w: 900, h: 1400} : {x: x + 3450 + row * 3700, y: y + h * MM + 900, w: 900, h: 1400}
    // without a table they are indoors when they are at home
    if (!hasTable(i) && !at) return {house: {x, y, w: w * MM, h: h * MM}, table, seat: {x: x + 1300, y: y + h * MM + 450}, looks: {x: 0, y: 1000}}
    return {house: {x, y, w: w * MM, h: h * MM}, table, seat: behind ? {x: table.x + 450, y: table.y - 450} : {x: table.x + 1550, y: table.y + 700}, looks: behind ? {x: 0, y: 1000} : {x: -1000, y: 0}}
})
/** Those with a table at home: only they have one there */
export const HAS_TABLE = NPCS.map((n, i) => hasTable(i) || !!n.place)
/** Before the door of a house */
export const doorOf = (h: Home): Point => ({x: h.house.x + 1300, y: h.house.y + h.house.h + 450})
/** Where one stands to buy from somebody: before their table */
export const counter = (h: Home): Point => ({x: h.table.x + 450, y: h.table.y + 2300})
/** Somewhere to spend time: benches around a pond or a bed of flowers, chairs before a screen, or around tables. One sits before the seat, looking away from its back */
export interface Garden extends Rect {what: 'pond' | 'flowers' | 'cinema' | 'cafe', middle: Rect, benches: (Point & {looks: Point})[], /** who runs it, and is paid for it: a place in NPCS */ host?: number}
const DOWN = {x: 0, y: 1000}, UP = {x: 0, y: -1000}, RIGHT = {x: 1000, y: 0}, LEFT = {x: -1000, y: 0}
const KINDS: Record<string, Garden['what']> = {P: 'pond', F: 'flowers', M: 'cinema', C: 'cafe'}
export const GARDENS: Garden[] = Object.keys(KINDS).flatMap(k => plots(k)).map(p => {
    const o = cornerOf(p), what = KINDS[p.what], host = NPCS.findIndex(n => n.place === p || n.place?.col === p.col && n.place.row === p.row)
    if (what === 'cinema') {
        // three rows, and the screen at the back
        const x = o.x + 5500, y = o.y + 2500, w = 11500, h = 9500
        return {what, x, y, w, h, host, middle: {x: x + 2000, y: y + 300, w: 7500, h: 500}, benches: [0, 1, 2].flatMap(r => [0, 1, 2, 3, 4].map(c => ({x: x + 2550 + c * 1600, y: y + 3700 + r * 1900, looks: UP})))}
    }
    if (what === 'cafe') {
        const x = o.x + 5500, y = o.y + 5000, w = 11000, h = 9000
        return {what, x, y, w, h, host, middle: {x: x + 5000, y: y + 4000, w: 1000, h: 1000}, benches: [[0, 0], [1, 0], [0, 1], [1, 1]].flatMap(([c, r]) => [{x: x + 1500 + c * 6000, y: y + 2300 + r * 4400, looks: RIGHT}, {x: x + 3900 + c * 6000, y: y + 2300 + r * 4400, looks: LEFT}])}
    }
    const w = 9000, h = 8000, x = o.x + 6000, y = o.y + 4000
    return {
        what, x, y, w, h, middle: {x: x + w / 2 - 1700, y: y + h / 2 - 1200, w: 3400, h: 2400},
        benches: [-2100, 0, 2100].map(a => ({x: x + w / 2 + a, y: y + 1000, looks: DOWN})).concat([-1100, 1100].flatMap(b => [{x: x + 900, y: y + h / 2 + b, looks: RIGHT}, {x: x + w - 900, y: y + h / 2 + b, looks: LEFT}])),
    }
})
const benchRect = ({x, y, looks}: Garden['benches'][0]): Rect => looks.x ? {x: looks.x > 0 ? x - 750 : x + 300, y: y - 600, w: 450, h: 1200} : {x: x - 600, y: looks.y > 0 ? y - 750 : y + 300, w: 1200, h: 450}
/** Paths, as lines: one from your door past your office and off your lot, and on from there to every place, the nearest first, each the shortest way along the plots to where there is a path already. One can walk anywhere, but on a path it goes better */
/** A piece of the way that a cable takes, from one end to the other */
export interface Wire {line: Point[]}
const NET: {ways: number[][], homes: {col: number, row: number, x: number, y: number, at: number}[], wide: number} = {ways: [], homes: [], wide: 1}
export const PATHS: [number, number][][] = (() => {
    const o = cornerOf({col: 0, row: 0}), wide = PLAN[0].length + 1, X_ = (col: number) => o.x + col * PLOT.w * MM, Y_ = (row: number) => o.y + ((row + 1) * PLOT.h + 1) * MM, lines: [number, number][][] = []
    const corner = (col: number, row: number) => row * wide + col, first = BASES[0].home, done = new Set<number>()
    NET.wide = wide
    /** The shortest way along the plots from one of these corners to where there is a path already, not across anybody's lot */
    const wayFrom = (open: number[]) => {
        const from = new Map<number, number>()
        open.forEach(c => from.set(c, -1))
        let end = open.find(c => done.has(c))
        for (let i = 0; end === undefined && i < open.length; i++) {
            const c = open[i], a = c % wide, b = Math.floor(c / wide)
            for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                const next = corner(a + dx, b + dy), mid = {x: X_(a + dx / 2), y: Y_(b + dy / 2)}
                if (a + dx < 0 || a + dx >= wide || b + dy < 0 || b + dy >= PLAN.length || from.has(next) || BASES.some(({home, lot}) => b + dy !== home.row && within(mid, lot, 500))) continue
                from.set(next, c)
                open.push(next)
                if (done.has(next)) {
                    end = next
                    break
                }
            }
        }
        const way: number[] = []
        for (let c = end ?? open[0]; c >= 0; c = from.get(c)!) way.push(c)
        return way
    }
    const add = (way: number[]) => {
        NET.ways.push(way)
        way.forEach(c => done.add(c))
    }
    BASES.forEach(({home, bed, office}, side) => {
        const own = [0, 1, 2].map(i => corner(home.col + i, home.row))
        lines.push([[bed.x, bed.y + 200], [bed.x, Y_(home.row)]], [[bed.x, Y_(home.row)], [X_(home.col + 2), Y_(home.row)]], [[office.x + office.w / 2, office.y + office.h], [office.x + office.w / 2, Y_(home.row)]], [[bed.x, bed.y + 1400], [office.x + 1000, bed.y + 1400]])
        // from the others' door a way to yours
        const way = side ? wayFrom([own[2]]) : []
        if (way.length) lines.push(way.map(c => [X_(c % wide), Y_(Math.floor(c / wide))]))
        add(own)
        if (way.length) add(way)
    })
    // every place: where the way to it begins, and its plot
    const places = [...new Map(NPCS.map(({house}, i) => [house.col + ',' + house.row, {x: doorOf(HOMES[i]).x, y: doorOf(HOMES[i]).y + 300, ...house}])).values(), ...['P', 'F', 'M', 'C', 'T'].flatMap(k => plots(k)).map(p => {
        const c = cornerOf(p)
        return {...p, x: c.x + PLOT.w / 2 * MM, y: c.y + (p.what === 'T' ? 11 : p.what === 'C' ? 14.5 : 12.5) * MM}
    })].sort((a, b) => Math.abs(a.col - first.col) + Math.abs(a.row - first.row) - Math.abs(b.col - first.col) - Math.abs(b.row - first.row))
    for (const {x, y, col, row} of places) {
        // on somebody's own lot straight to the path that is there
        const own = BASES.find(b => within({x, y}, b.lot))?.home
        if (own) {
            const side = X_(own.col + 1)
            lines.push(row > own.row ? [[x, y - 4000], [x, Y_(own.row)]] : [[x, y], [x, Y_(row)], [side, Y_(row)], [side, Y_(own.row)]])
            continue
        }
        // from both corners of the plot at once
        const way = wayFrom([corner(col, row), corner(col + 1, row)])
        lines.push([[x, y], [x, Y_(row)]], [...way.map(c => [X_(c % wide), Y_(Math.floor(c / wide))] as [number, number]), [x, Y_(row)]])
        NET.homes.push({col, row, x, y, at: way[way.length - 1]})
        add(way)
    }
    return lines
})()
const HALF_PATH = 850

/** Trees on the plots with nothing else */
export const TREES: (Point & {size: number})[] = plots('.').flatMap(p => {
    const o = cornerOf(p), k = p.row * PLAN[0].length + p.col
    return Array.from({length: 3 + k % 4}, (_, i) => ({x: Math.round(o.x + (3 + (i * 37 + k * 13) % 15) * MM), y: Math.round(o.y + (3 + (i * 23 + k * 7) % 12) * MM), size: 0.85 + (i * 5 + k) % 7 / 12}))
})
/** The scrap heaps: people throw their old televisions there. The nearest is the last one, and is used up first */
export const HEAPS: Rect[] = plots('T').map(p => {
    const o = cornerOf(p)
    return {x: o.x + 8800, y: o.y + 6500, w: 3400, h: 2600}
}).sort((a, b) => Math.hypot(b.x - MID.x, b.y - MID.y) - Math.hypot(a.x - MID.x, a.y - MID.y))
/** The same for each company, the nearest first: places in HEAPS */
export const HEAPS_OF = BASES.map(({mid}) => HEAPS.map((_, i) => i).sort((a, b) => Math.hypot(HEAPS[a].x - mid.x, HEAPS[a].y - mid.y) - Math.hypot(HEAPS[b].x - mid.x, HEAPS[b].y - mid.y)))
/** So many old televisions fit on each */
export const EACH = PLACES.heap.room / HEAPS.length
/** The stand where things are for sale: a table with a sign over it. Its middle is where you want it */
export const STAND = {w: 4300, h: 1000}
/** Its places for what is for sale, from its middle */
export const SHELF = [-500, 500, -1500, 1500]
/** From how far away one sees what is for sale */
export const SIGHT = 11000


/** Where each spot of a place is */
export function spotOf(g: Game, place: PlaceId, i: number): Point {
    const {parts, done, office, disks, posts, wood} = baseOf(g)
    if (place === 'parts') return parts[i]
    if (place === 'done') return done[i]
    if (place === 'cables') return {x: office.x + 1000, y: office.y + 8700 + i * 1050}
    if (place === 'stand') return {x: g.stand!.x + SHELF[i], y: g.stand!.y}
    if (place === 'disks') return {x: disks.x + 150 + i * 180, y: disks.y + disks.h / 2}
    if (place === 'posts') return posts[i]
    const o = HEAPS[Math.floor(i / EACH)]
    return place === 'heap' ? {x: o.x, y: o.y + o.h / 2} : wood
}
/** Where one stands to put something there, or to take it */
export function beside(g: Game, place: PlaceId, i: number): Point {
    const s = spotOf(g, place, i)
    if (place === 'disks') return baseOf(g).atDisks
    if (place === 'cables') return {x: s.x - 1500, y: s.y}
    return place === 'heap' ? {x: s.x - 700, y: s.y} : place === 'woodpile' ? {x: s.x + 1000, y: s.y} : {x: s.x, y: s.y + 1150}
}

/** In an office, or on the way in */
export const inOffice = (p: Point) => BASES.some(b => within(p, b.office, 1000))

// ── the way ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const SOLID = [...BASES.flatMap(({garage, walls, disks, tables, wood}) => [garage, ...walls, disks, ...tables.map(t => ({x: t.x - TABLE.w / 2, y: t.y - TABLE.h / 2, w: TABLE.w, h: TABLE.h})), {x: wood.x - 350, y: wood.y - 1300, w: 700, h: 2600}]), ...TREES.map(t => ({x: t.x - 300, y: t.y - 300, w: 600, h: 600})), ...HEAPS, ...GARDENS.flatMap(o => [o.middle, ...o.benches.map(benchRect)]), ...HOMES.flatMap((h, i) => HAS_TABLE[i] ? [h.house, h.table] : [h.house])]
const standRect = (s: Point): Rect => ({x: s.x - STAND.w / 2, y: s.y - STAND.h / 2, w: STAND.w, h: STAND.h})
/** The stand fits there: not on or right before anything, with room for people in front of it, and not on the land of others */
export function canPlace(x: number, y: number, side = 0): boolean {
    const o = standRect({x, y}), room = {x: o.x - 900, y: o.y - 900, w: o.w + 1800, h: o.h + 4200}
    const others = [...BASES.flatMap(({garage: b, office, lot}, i) => i === side ? [{x: b.x - 1100, y: b.y + 10800, w: 4500, h: 2000}, office, {x: b.x, y: b.y + b.h, w: b.w, h: 2900}] : [lot]), ...GARDENS, ...SOLID, ...HOMES.map(h => ({x: h.table.x - 600, y: h.house.y + h.house.h, w: 2900, h: 3600}))]
    if (room.x < FIELD.x + 3 * MM || room.y < FIELD.y + 3 * MM || room.x + room.w > FIELD.x + FIELD.w - 3 * MM || room.y + room.h > FIELD.y + FIELD.h - 3 * MM) return false
    return !others.some(b => room.x < b.x + b.w && b.x < room.x + room.w && room.y < b.y + b.h && b.y < room.y + room.h)
}
const APART = 250
/** So many cells ahead a way is made straight */
const AHEAD = 60
/** What never moves is in the way: walls, houses, tables, the edge of the field */
function fixed(p: Point): boolean {
    if (!within(p, FIELD, -MM)) return true
    return SOLID.some(o => within(p, o, APART))
}
const middleOf = (cell: number): Point => ({x: FIELD.x + (cell % COLS + 0.5) * CELL, y: FIELD.y + (Math.floor(cell / COLS) + 0.5) * CELL})
const cellOf = (p: Point) => Math.floor((p.y - FIELD.y) / CELL) * COLS + Math.floor((p.x - FIELD.x) / CELL)
/** The cells whose middle is in one of these, or so near to it */
function cellsIn(all: Rect[], by: number, has: (p: Point) => boolean): boolean[] {
    const out = Array.from({length: COLS * ROWS}, () => false)
    for (const o of all) for (let row = Math.max(0, Math.floor((o.y - by - FIELD.y) / CELL)); row < ROWS && FIELD.y + row * CELL < o.y + o.h + by; row++) for (let col = Math.max(0, Math.floor((o.x - by - FIELD.x) / CELL)); col < COLS && FIELD.x + col * CELL < o.x + o.w + by; col++) {
        const i = row * COLS + col
        out[i] ||= has(middleOf(i))
    }
    return out
}
/** The same for the middle of every cell, worked out once */
const FIXED = cellsIn([...SOLID, ...[[0, 0, 1, 0], [0, 1, 1, 0], [0, 0, 0, 1], [1, 0, 0, 1]].map(([x, y, w, h]) => ({x: FIELD.x + x * FIELD.w - MM, y: FIELD.y + y * FIELD.h - MM, w: w * FIELD.w + 2 * MM, h: h * FIELD.h + 2 * MM}))], APART, fixed)
/** Cells with something that never moves in them or right beside: only there one has to look closely */
const CLOSE = cellsIn([...SOLID, ...[[0, 0, 1, 0], [0, 1, 1, 0], [0, 0, 0, 1], [1, 0, 0, 1]].map(([x, y, w, h]) => ({x: FIELD.x + x * FIELD.w - MM, y: FIELD.y + y * FIELD.h - MM, w: w * FIELD.w + 2 * MM, h: h * FIELD.h + 2 * MM}))], APART + 2 * CELL, () => true)
/** What comes and goes is in the way: televisions, computers, the stand */
function inTheWay(g: Game): (p: Point) => boolean {
    const {spots, stands} = movable(g)
    return p => stands.some(o => within(p, o, APART)) || spots.some(s => Math.abs(s.x - p.x) < 700 && Math.abs(s.y - p.y) < 800)
}
function movable(g: Game): {spots: Point[], stands: Rect[]} {
    const spots: Point[] = [], stands: Rect[] = []
    for (const c of sides(g)) {
        const {parts, done} = baseOf(c)
        // so wide that there is no way between them and the wall behind them
        spots.push(...parts.filter((_, i) => c.places.parts[i]), ...done.filter((_, i) => c.places.done[i]))
        if (c.stand?.work || c.stand?.open) stands.push(standRect(c.stand))
    }
    return {spots, stands}
}
export const blocked = (g: Game, p: Point) => fixed(p) || inTheWay(g)(p)

/** On a path */
export const onPath = (p: Point) => PATHS.some(line => line.some(([x, y], i) => {
    if (!i) return false
    const [x0, y0] = line[i - 1], dx = x - x0, dy = y - y0, k = Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / (dx * dx + dy * dy)))
    return (x0 + dx * k - p.x) ** 2 + (y0 + dy * k - p.y) ** 2 <= HALF_PATH * HALF_PATH
}))
const PAVED = cellsIn(PATHS.flatMap(line => line.slice(1).map(([x1, y1], i) => ({x: Math.min(x1, line[i][0]), y: Math.min(y1, line[i][1]), w: Math.abs(x1 - line[i][0]), h: Math.abs(y1 - line[i][1])}))), HALF_PATH, onPath)

/** The land of the companies: who has nothing to do there goes around it */
const PRIVATE = cellsIn(BASES.map(b => b.lot), 0, p => landOf(p) >= 0)
/** The cost of the best way to each cell so far, where one came from, and in which search that was: kept, so that nothing has to be made anew */
const COST = new Float64Array(COLS * ROWS), BEFORE = new Int32Array(COLS * ROWS), SEARCH = new Int32Array(COLS * ROWS)
let search = 0
/** The best way over free cells, where a path counts as shorter than grass; then with the corners cut that one can walk past. To the nearest free point if `to` is not free */
export function findPath(g: Game, from: Point, to: Point): Point[] {
    const things = inTheWay(g), mid = middleOf, stops = (p: Point) => (!within(p, FIELD, -MM) || CLOSE[cellOf(p)]) && fixed(p) || things(p), {spots, stands} = movable(g), busy = new Set<number>()
    // the cells that they are in
    for (const o of [...stands, ...spots.map(p => ({x: p.x - 500, y: p.y - 500, w: 1000, h: 1000}))]) for (let y = o.y - 2 * CELL; y <= o.y + o.h + 2 * CELL; y += CELL) for (let x = o.x - 2 * CELL; x <= o.x + o.w + 2 * CELL; x += CELL) {
        const i = cellOf({x, y})
        if (things(mid(i))) busy.add(i)
    }
    const clear = (a: Point, b: Point, paved = false) => {
        const n = Math.ceil(Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2) / 100)
        for (let i = 1; i <= n; i++) {
            const p = {x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n}
            if (paved ? !PAVED[cellOf(p)] || things(p) || FIXED[cellOf(p)] && fixed(p) : stops(p)) return false
        }
        return true
    }
    // a few steps: straight
    if ((from.x - to.x) ** 2 + (from.y - to.y) ** 2 < 4000 ** 2 && !stops(to) && clear(from, to)) return [{...to}]
    const isFree = (i: number) => !FIXED[i] && !busy.has(i)
    const nearest = (p: Point) => {
        const own = cellOf(p)
        if (within(p, FIELD) && isFree(own)) return own
        // ring after ring around it, and one more once there is one: a corner is further away than a side
        const col = Math.max(0, Math.min(COLS - 1, Math.floor((p.x - FIELD.x) / CELL))), row = Math.max(0, Math.min(ROWS - 1, Math.floor((p.y - FIELD.y) / CELL)))
        let best = row * COLS + col, d = Infinity
        for (let ring = 0, last = Infinity; ring <= Math.min(last, COLS + ROWS); ring++) for (let y = row - ring; y <= row + ring; y++) for (let x = col - ring; x <= col + ring; x += !ring || y === row - ring || y === row + ring ? 1 : 2 * ring) {
            const i = y * COLS + x
            if (x < 0 || y < 0 || x >= COLS || y >= ROWS || FIXED[i]) continue
            const m = mid(i), e = (m.x - p.x) ** 2 + (m.y - p.y) ** 2
            if (e < d && !things(m)) {
                d = e
                best = i
                last = Math.min(last, Math.ceil(ring * 1.5) + 1)
            }
        }
        return best
    }
    const start = nearest(from), end = nearest(to), endX = end % COLS, endY = Math.floor(end / COLS)
    // what is left at least: straight steps on a path cost 10, slanted ones 14
    const left = (i: number) => {
        const dx = Math.abs(i % COLS - endX), dy = Math.abs(Math.floor(i / COLS) - endY)
        return 10 * Math.max(dx, dy) + 4 * Math.min(dx, dy)
    }
    // one ring of cells after the other, by what the whole way costs at least; more on grass
    const strange = landOf(from) < 0 && landOf(to) < 0, id = ++search, first = left(start), rings: number[][] = [[start]]
    COST[start] = 0
    SEARCH[start] = id
    BEFORE[start] = -1
    for (let ring = 0, found = start === end; ring < rings.length && !found; ring++) for (const list = rings[ring] ?? []; list.length;) {
        const i = list.pop()!, c = COST[i]
        if (c + left(i) !== ring + first) continue
        if (i === end) {
            found = true
            break
        }
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const n = i + dy * COLS + dx, v = c + (dx && dy ? PAVED[n] ? 14 : 24 : PAVED[n] ? 10 : 17) + (strange && PRIVATE[n] ? 25 : 0)
            if (SEARCH[n] === id && v >= COST[n] || !isFree(n) || dx && dy && !(isFree(i + dx) && isFree(i + dy * COLS))) continue
            COST[n] = v
            SEARCH[n] = id
            BEFORE[n] = i
            ;(rings[v + left(n) - first] ??= []).push(n)
        }
    }
    const way = [stops(to) ? mid(end) : to], paved = [false]
    for (let i = SEARCH[end] === id ? BEFORE[end] : -1; i >= 0 && i !== start; i = BEFORE[i]) {
        way.unshift(mid(i))
        paved.unshift(PAVED[i])
    }
    const out: Point[] = []
    let at = from
    for (let i = 0; i < way.length;) {
        // not further than one looks ahead: the corners are not further apart than that
        let k = Math.min(way.length - 1, i + AHEAD)
        // never off a path that the way takes
        while (k > i && !clear(at, way[k], paved.slice(i, k).includes(true))) k--
        out.push(at = way[k])
        i = k + 1
    }
    return out
}

// ── what you have seen ───────────────────────────────────────────────────────────────────────────────────────────────

/** The field in squares of two metres: which of them you have seen */
export const SQUARE = 2000, SEEN = {cols: Math.ceil(FIELD.w / SQUARE), rows: Math.ceil(FIELD.h / SQUARE)}
const squareOf = (p: Point) => Math.floor((p.y - FIELD.y) / SQUARE) * SEEN.cols + Math.floor((p.x - FIELD.x) / SQUARE)
/** At the start: their lot, and a little around it */
export const firstSeen = (side = 0): boolean[] => Array.from({length: SEEN.cols * SEEN.rows}, (_, i) => !VIEW.on || within({x: FIELD.x + (i % SEEN.cols + 0.5) * SQUARE, y: FIELD.y + (Math.floor(i / SEEN.cols) + 0.5) * SQUARE}, BASES[side].lot, 5000))
/** Somebody of yours is there, and looks around */
export function lookAround(g: Game, p: Point) {
    const far = VIEW.far * MM
    for (let y = p.y - far; y <= p.y + far; y += SQUARE) for (let x = p.x - far; x <= p.x + far; x += SQUARE) {
        const o = {x, y}
        if (within(o, FIELD) && (x - p.x) ** 2 + (y - p.y) ** 2 <= far * far) g.seen[squareOf(o)] = true
    }
}
export const isSeen = (g: Game, p: Point) => within(p, FIELD) && g.seen[squareOf(p)]
/** Any corner of it, or its middle */
export const isFound = (g: Game, o: Rect) => [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]].some(([a, b]) => isSeen(g, {x: o.x + a * o.w, y: o.y + b * o.h}))

// ── cables ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The pieces that a company can put up. And for each building with homes the pieces from its office to the door, in order. The buildings are the same for all of them */
export interface Net {wires: Wire[], routes: {house: Rect, wires: number[]}[]}
export const NETS: Net[] = BASES.map(({office, home}) => {
    const o = cornerOf({col: 0, row: 0}), at = (c: number): Point => ({x: o.x + c % NET.wide * PLOT.w * MM, y: o.y + ((Math.floor(c / NET.wide) + 1) * PLOT.h + 1) * MM}), wires: Wire[] = [], next = new Map<number, [number, number][]>()
    const root = home.row * NET.wide + home.col + 2, mid = office.x + office.w / 2
    wires.push({line: [{x: mid, y: office.y + office.h}, {x: mid, y: at(root).y}, at(root)]})
    for (const way of NET.ways) way.slice(1).forEach((b, i) => {
        const a = way[i]
        if (next.get(a)?.some(([c]) => c === b)) return
        const id = wires.push({line: [at(a), at(b)]}) - 1
        next.set(a, [...next.get(a) ?? [], [b, id]])
        next.set(b, [...next.get(b) ?? [], [a, id]])
    })
    // the shortest way from the office to every corner
    const from = new Map<number, [number, number] | undefined>([[root, undefined]]), open = [root]
    for (const c of open) for (const [b, id] of next.get(c) ?? []) if (!from.has(b)) {
        from.set(b, [c, id])
        open.push(b)
    }
    const routes: Net['routes'] = []
    HOMES.forEach(({house}, i) => {
        const {house: plot, building} = NPCS[i], place = NET.homes.find(h => h.col === plot.col && h.row === plot.row)
        if (building === 'quarters' || !place || routes.some(q => q.house.x === house.x && q.house.y === house.y)) return
        const pieces: number[] = []
        for (let c = place.at, step = from.get(c); step; c = step[0], step = from.get(c)) pieces.unshift(step[1])
        const road = {x: place.x, y: at(place.at).y}
        // the cable goes along the last wire that is already there, as far as the way to the door
        routes.push({house, wires: [0, ...pieces, wires.push({line: [at(place.at), road, {x: place.x, y: place.y}]}) - 1]})
    })
    return {wires, routes}
})
/** Yours */
export const [{wires: WIRES, routes: ROUTES}] = NETS
export const netOf = (g: {side?: number}) => NETS[g.side ?? 0]
/** Which of the buildings somebody lives in, a place in ROUTES, or -1 */
export const ROUTE_OF = HOMES.map(({house}) => ROUTES.findIndex(q => q.house.x === house.x && q.house.y === house.y))
/** The cable of a company goes all the way to a building */
export const isConnected = (g: Game, route: number) => route >= 0 && netOf(g).routes[route].wires.every(i => g.wires[i])
