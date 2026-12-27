/** Where things are, and finding the way. Places are whole millimetres */
import {NPCS, PLACES, PlaceId, PLAN, PLOT, PlotAt, plots} from './data.js'
import type {Game} from './engine.js'

export const MM = 1000
/** Cells of half a metre, for finding the way */
const CELL = 500

export interface Point {x: number, y: number}
export interface Rect extends Point {w: number, h: number}

/** The garage: its outer walls, and the door in the front one (mm) */
export const GARAGE: Rect = {x: 19500, y: 17500, w: 9000, h: 7000}
/** The corner of a plot: your garage is in the middle of its own, a little to the back */
const HOME = plots('Y')[0], cornerOf = ({col, row}: PlotAt): Point => ({x: (24 + (col - HOME.col - 0.5) * PLOT.w) * MM, y: (12 + (row - HOME.row) * PLOT.h) * MM})
/** All of the plots together, and a strip of grass around them */
export const FIELD: Rect = (() => {
    const o = cornerOf({what: '', col: 0, row: 0})
    return {x: o.x - 4 * MM, y: o.y - 4 * MM, w: (PLAN[0].length * PLOT.w + 8) * MM, h: (PLAN.length * PLOT.h + 8) * MM}
})()
const COLS = Math.round(FIELD.w / CELL), ROWS = Math.round(FIELD.h / CELL)
export const WALL = 300
export const DOOR = {x: 24900, w: 2800}
export const MID = {x: GARAGE.x + GARAGE.w / 2, y: GARAGE.y + GARAGE.h / 2}
export const BENCH: Rect = {x: MID.x - 2900, y: MID.y + 300, w: 2800, h: 1200}
export const AT_BENCH: Point = {x: MID.x - 1500, y: MID.y - 350}
/** Where things stand in the garage, along the back wall */
export const TV_SPOTS: Point[] = [-3200, -1800, -400].map(x => ({x: MID.x + x, y: MID.y - 2550}))
/** Where finished computers are put, in front of the garage */
export const YARD: Point[] = [-300, -1900, -3500].map(x => ({x: MID.x + x, y: MID.y + 4700}))

/** The house of somebody, the table where they do what they do, and the way they look there. Who runs a place has the table there */
export interface Home {house: Rect, table: Rect, seat: Point, looks: Point}
/** Not in rows like soldiers: each a little to the side, always the same */
const aside = (i: number, most: number) => ((i * 7919 + 13) % 101 / 100 - 0.5) * 2 * most * MM
export const HOMES: Home[] = NPCS.map(({house: plot, place, seat}, i) => {
    const o = cornerOf(plot), x = Math.round(o.x + 6 * MM + aside(i, 2.5)), y = Math.round(o.y + 4.5 * MM + aside(i + 50, 1.2)), behind = seat === 'stands', at = place && cornerOf(place)
    const table = at ? {x: at.x + 3300, y: at.y + 10600, w: 900, h: 1400} : {x: x + 3450, y: y + 5900, w: 900, h: 1400}
    return {house: {x, y, w: 6000, h: 5000}, table, seat: behind ? {x: table.x + 450, y: table.y - 450} : {x: table.x + 1550, y: table.y + 700}, looks: behind ? {x: 0, y: 1000} : {x: -1000, y: 0}}
})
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
/** Paths between all of it, as lines (m): one along each row of plots, some across, and one from every door. One can walk anywhere, but on a path it goes better */
export const PATHS: [number, number][][] = (() => {
    const o = cornerOf({what: '', col: 0, row: 0}), right = o.x + PLAN[0].length * PLOT.w * MM, line = (row: number) => o.y + ((row + 1) * PLOT.h + 1) * MM, lines: [number, number][][] = []
    PLAN.forEach((_, row) => lines.push([[o.x, line(row)], [right, line(row)]]))
    for (let col = 1; col < PLAN[0].length; col++) lines.push([[o.x + col * PLOT.w * MM, line(0)], [o.x + col * PLOT.w * MM, line(PLAN.length - 1)]])
    NPCS.forEach(({house}, i) => {
        const d = doorOf(HOMES[i])
        lines.push([[d.x, d.y + 300], [d.x, line(house.row)]])
    })
    for (const p of [...plots('P'), ...plots('F'), ...plots('M'), ...plots('C'), ...plots('T')]) {
        const c = cornerOf(p), x = c.x + PLOT.w / 2 * MM
        lines.push([[x, c.y + (p.what === 'T' ? 11 : p.what === 'C' ? 14.5 : 12.5) * MM], [x, line(p.row)]])
    }
    lines.push([[26300, 25200], [26300, line(HOME.row)]])
    return lines
})()
const HALF_PATH = 850

/** Planks beside the garage */
export const WOOD: Point = {x: 29300, y: 21500}
/** Where job posts stand, beside the path from the town */
export const POSTS: Point[] = [22300, 21200, 20100, 19000].map(x => ({x, y: 28900}))
/** Where your workers wait, before the garage */
export const WAITS: Point[] = [0, 1, 2, 3, 4, 5].map(i => ({x: 27900 + i % 3 * 900, y: 25900 + (i / 3 | 0) * 1000}))
/** The scrap heaps: people throw their old televisions there. The nearest is the last one, and is used up first */
export const HEAPS: Rect[] = plots('T').map(p => {
    const o = cornerOf(p)
    return {x: o.x + 8800, y: o.y + 6500, w: 3400, h: 2600}
}).sort((a, b) => Math.hypot(b.x - MID.x, b.y - MID.y) - Math.hypot(a.x - MID.x, a.y - MID.y))
/** So many old televisions fit on each */
export const EACH = PLACES.heap.room / HEAPS.length
/** The stand where things are for sale: a table with a sign over it. Its middle is where you want it */
export const STAND = {w: 4300, h: 1000}
/** Its places for what is for sale, from its middle */
export const SHELF = [0, -1350, 1350]
/** From how far away one sees what is for sale */
export const SIGHT = 11000

/** Your bed and your box with food, at the back of the garage */
export const BED: Rect = {x: MID.x + 2500, y: MID.y - 3000, w: 1500, h: 2150}
export const FOOD_BOX: Point = {x: MID.x + 1150, y: MID.y - 2800}
export const AT_BED: Point = {x: MID.x + 2050, y: MID.y - 1600}, AT_BOX: Point = {x: MID.x + 1150, y: MID.y - 1750}

/** Your desk, with the computer that you keep. You stand before it */
export const DESK: Rect = {x: MID.x + 2250, y: MID.y - 150, w: 1950, h: 850}
export const AT_DESK: Point = {x: MID.x + 3000, y: MID.y + 1250}
/** On the desk: the computer, and the disks beside it, from its middle */
export const ON_DESK = {computer: -430, disks: [230, 530, 830]}
/** Disks on the stand stand between the computers */
export const RACK = [-675, 675, 1980]

/** Where each spot of a place is */
export function spotOf(g: Game, place: PlaceId, i: number): Point {
    if (place === 'garage') return TV_SPOTS[i]
    if (place === 'grass') return YARD[i]
    if (place === 'stand') return {x: g.stand!.x + SHELF[i], y: g.stand!.y}
    if (place === 'rack') return {x: g.stand!.x + RACK[i], y: g.stand!.y}
    if (place === 'desk' || place === 'disks') return {x: DESK.x + DESK.w / 2 + (place === 'desk' ? ON_DESK.computer : ON_DESK.disks[i]), y: DESK.y + DESK.h / 2}
    if (place === 'posts') return POSTS[i]
    const o = HEAPS[Math.floor(i / EACH)]
    return place === 'heap' ? {x: o.x, y: o.y + o.h / 2} : WOOD
}
/** Where one stands to put something there, or to take it */
export function beside(g: Game, place: PlaceId, i: number): Point {
    const s = spotOf(g, place, i)
    if (place === 'desk' || place === 'disks') return AT_DESK
    return place === 'heap' ? {x: s.x - 700, y: s.y} : place === 'woodpile' ? {x: s.x + 1000, y: s.y} : {x: s.x, y: s.y + 1150}
}

export const within = (p: Point, r: Rect, by = 0) => p.x > r.x - by && p.x < r.x + r.w + by && p.y > r.y - by && p.y < r.y + r.h + by
export const isInside = (p: Point) => within(p, GARAGE)

// ── the way ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const SOLID = [BENCH, BED, DESK, ...HEAPS, ...GARDENS.flatMap(o => [o.middle, ...o.benches.map(benchRect)]), ...HOMES.flatMap(h => [h.house, h.table]), {x: WOOD.x - 350, y: WOOD.y - 1300, w: 700, h: 2600}]
const standRect = (s: Point): Rect => ({x: s.x - STAND.w / 2, y: s.y - STAND.h / 2, w: STAND.w, h: STAND.h})
/** The stand fits there: not on or right before anything, with room for people in front of it */
export function canPlace(x: number, y: number): boolean {
    const o = standRect({x, y}), room = {x: o.x - 900, y: o.y - 900, w: o.w + 1800, h: o.h + 4200}
    const others = [{x: 18400, y: 28300, w: 4500, h: 2000}, GARAGE, ...GARDENS, {x: GARAGE.x, y: GARAGE.y + GARAGE.h, w: GARAGE.w, h: 2900}, ...SOLID, ...HOMES.map(h => ({x: h.table.x - 600, y: h.house.y + h.house.h, w: 2900, h: 3600}))]
    if (room.x < FIELD.x + 3 * MM || room.y < FIELD.y + 3 * MM || room.x + room.w > FIELD.x + FIELD.w - 3 * MM || room.y + room.h > FIELD.y + FIELD.h - 3 * MM) return false
    return !others.some(b => room.x < b.x + b.w && b.x < room.x + room.w && room.y < b.y + b.h && b.y < room.y + room.h)
}
const APART = 250
/** What never moves is in the way: walls, houses, tables, the edge of the field */
function fixed(p: Point): boolean {
    if (!within(p, FIELD, -MM)) return true
    if (within(p, GARAGE, APART)) {
        const inner = {x: GARAGE.x + WALL, y: GARAGE.y + WALL, w: GARAGE.w - 2 * WALL, h: GARAGE.h - 2 * WALL}
        const inDoor = p.x > DOOR.x + APART && p.x < DOOR.x + DOOR.w - APART && p.y > MID.y
        if (!within(p, inner, -APART) && !inDoor) return true
    }
    return SOLID.some(o => within(p, o, APART))
}
const middleOf = (cell: number): Point => ({x: FIELD.x + (cell % COLS + 0.5) * CELL, y: FIELD.y + (Math.floor(cell / COLS) + 0.5) * CELL})
const cellOf = (p: Point) => Math.floor((p.y - FIELD.y) / CELL) * COLS + Math.floor((p.x - FIELD.x) / CELL)
/** The same for the middle of every cell, worked out once */
const FIXED = Array.from({length: COLS * ROWS}, (_, i) => fixed(middleOf(i)))
/** What comes and goes is in the way: televisions, computers, the stand */
function inTheWay(g: Game): (p: Point) => boolean {
    // so wide that there is no way between them and the wall behind them
    const spots = [...TV_SPOTS.filter((_, i) => g.places.garage[i]), ...YARD.filter((_, i) => g.places.grass[i])], stand = g.stand?.work || g.stand?.open ? standRect(g.stand) : undefined
    return p => !!stand && within(p, stand, APART) || spots.some(s => Math.abs(s.x - p.x) < 800 && Math.abs(s.y - p.y) < 1000)
}
export const blocked = (g: Game, p: Point) => fixed(p) || inTheWay(g)(p)

/** On a path */
export const onPath = (p: Point) => PATHS.some(line => line.some(([x, y], i) => {
    if (!i) return false
    const [x0, y0] = line[i - 1], dx = x - x0, dy = y - y0, k = Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / (dx * dx + dy * dy)))
    return (x0 + dx * k - p.x) ** 2 + (y0 + dy * k - p.y) ** 2 <= HALF_PATH * HALF_PATH
}))
const PAVED = FIXED.map((_, i) => onPath(middleOf(i)))

/** The cost of the best way to each cell so far, where one came from, and in which search that was: kept, so that nothing has to be made anew */
const COST = new Float64Array(COLS * ROWS), BEFORE = new Int32Array(COLS * ROWS), SEARCH = new Int32Array(COLS * ROWS)
let search = 0
/** The best way over free cells, where a path counts as shorter than grass; then with the corners cut that one can walk past. To the nearest free point if `to` is not free */
export function findPath(g: Game, from: Point, to: Point): Point[] {
    const things = inTheWay(g), mid = middleOf, stops = (p: Point) => fixed(p) || things(p)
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
    const isFree = (i: number) => !FIXED[i] && !things(mid(i))
    const nearest = (p: Point) => {
        const own = cellOf(p)
        if (within(p, FIELD) && isFree(own)) return own
        let best = 0, d = Infinity
        for (let i = 0; i < FIXED.length; i++) {
            if (FIXED[i]) continue
            const m = mid(i), e = (m.x - p.x) ** 2 + (m.y - p.y) ** 2
            if (e < d && !things(m)) {
                d = e
                best = i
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
    const id = ++search, first = left(start), rings: number[][] = [[start]]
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
            const n = i + dy * COLS + dx, v = c + (dx && dy ? PAVED[n] ? 14 : 24 : PAVED[n] ? 10 : 17)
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
        let k = way.length - 1
        // never off a path that the way takes
        while (k > i && !clear(at, way[k], paved.slice(i, k).includes(true))) k--
        out.push(at = way[k])
        i = k + 1
    }
    return out
}
