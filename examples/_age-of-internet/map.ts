/** Where things are, and finding the way. Places are whole millimetres */
import {NPCS, PlaceId} from './data.js'
import type {Game} from './engine.js'

/** The field is SIZE × SIZE metres */
export const SIZE = 48
export const MM = 1000
/** Cells of half a metre, for finding the way */
const CELL = 500, CELLS = SIZE * MM / CELL

export interface Point {x: number, y: number}
export interface Rect extends Point {w: number, h: number}

/** The garage: its outer walls, and the door in the front one (mm) */
export const GARAGE: Rect = {x: 19500, y: 17500, w: 9000, h: 7000}
export const WALL = 300
export const DOOR = {x: 24900, w: 2800}
export const MID = {x: GARAGE.x + GARAGE.w / 2, y: GARAGE.y + GARAGE.h / 2}
export const BENCH: Rect = {x: MID.x - 2900, y: MID.y + 300, w: 2800, h: 1200}
export const AT_BENCH: Point = {x: MID.x - 1500, y: MID.y - 350}
/** Where things stand in the garage, along the back wall */
export const TV_SPOTS: Point[] = [-3200, -1800, -400].map(x => ({x: MID.x + x, y: MID.y - 2550}))
/** Where finished computers are put, in front of the garage */
export const YARD: Point[] = [-300, -1900, -3500].map(x => ({x: MID.x + x, y: MID.y + 4700}))

/** The house of somebody, the table beside it where they do what they do, and the way they look there */
export interface Home {house: Rect, table: Rect, seat: Point, looks: Point}
export const HOMES: Home[] = NPCS.map(({house: [hx, hy], seat}) => {
    const x = hx * MM, y = hy * MM, behind = seat === 'stands'
    return {
        house: {x, y, w: 6000, h: 5000}, table: {x: x + 3450, y: y + 5900, w: 900, h: 1400},
        seat: behind ? {x: x + 3900, y: y + 5450} : {x: x + 5000, y: y + 6600}, looks: behind ? {x: 0, y: 1000} : {x: -1000, y: 0},
    }
})
/** Before the door of a house */
export const doorOf = (h: Home): Point => ({x: h.house.x + 1300, y: h.house.y + h.house.h + 450})
/** Where one stands to buy from somebody: before their table */
export const counter = (h: Home): Point => ({x: h.table.x + 450, y: h.table.y + 2300})
/** Where the path from the town comes in */
export const TOWN: Point = {x: 1500, y: 31500}

/** Two gardens: in each a pond or a bed of flowers in the middle, and benches. One sits before the bench, looking away from it */
export interface Garden extends Rect {middle: Rect, benches: (Point & {looks: Point})[]}
const garden = (x: number, y: number, w: number, h: number): Garden => ({
    x, y, w, h, middle: {x: x + w / 2 - 1300, y: y + h / 2 - 900, w: 2600, h: 1800},
    benches: [{x: x + w / 2 - 800, y: y + 900, looks: {x: 0, y: 1000}}, {x: x + w / 2 + 800, y: y + 900, looks: {x: 0, y: 1000}}, {x: x + 900, y: y + h / 2, looks: {x: 1000, y: 0}}],
})
export const GARDENS: Garden[] = [garden(26500, 37000, 6500, 6000), garden(38300, 13300, 5600, 5400)]
const benchRect = ({x, y, looks}: Garden['benches'][0]): Rect => looks.x ? {x: x - 750, y: y - 600, w: 450, h: 1200} : {x: x - 600, y: y - 750, w: 1200, h: 450}
/** Paths between all of it, as lines. One can walk anywhere, but on a path it goes better */
export const PATHS: [number, number][][] = [
    [[-30, 31.5], [13.4, 31.5], [24.6, 31.4], [31.5, 31.5], [32.4, 34], [37.9, 34.4]], [[13.4, 30.4], [13.4, 31.5]], [[26.3, 25.2], [24.9, 27.6], [24.6, 31.4]],
    [[16.4, 31.5], [16.2, 38.5], [17.8, 41], [21.9, 41.1], [26.5, 40.6]], [[31.5, 31.5], [31.4, 22.3], [31.6, 17.8], [33.9, 17], [38.3, 16.2]], [[31.4, 22.3], [39.7, 22.3]], [[32.4, 34], [31, 37]],
].map(line => line.map(([x, y]) => [x * 1000, y * 1000]))
const HALF_PATH = 850

/** Planks beside the garage */
export const WOOD: Point = {x: 29300, y: 21500}
/** Where job posts stand, beside the path from the town */
export const POSTS: Point[] = [22300, 21200, 20100, 19000].map(x => ({x, y: 28900}))
/** Where your workers wait, before the garage */
export const WAITS: Point[] = [0, 1, 2, 3, 4, 5].map(i => ({x: 27900 + i % 3 * 900, y: 25900 + (i / 3 | 0) * 1000}))
/** The scrap heap: people throw their old televisions there */
export const HEAP: Rect = {x: 40300, y: 21000, w: 3400, h: 2600}
/** The stand where things are for sale: a table with a sign over it. Its middle is where you want it */
export const STAND = {w: 4300, h: 1000}
/** Its places for what is for sale, from its middle */
export const SHELF = [0, -1350, 1350]
/** From how far away one sees what is for sale */
export const SIGHT = 7500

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
    return place === 'heap' ? {x: HEAP.x, y: HEAP.y + HEAP.h / 2} : WOOD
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

const SOLID = [BENCH, BED, DESK, HEAP, ...GARDENS.flatMap(o => [o.middle, ...o.benches.map(benchRect)]), ...HOMES.flatMap(h => [h.house, h.table]), {x: WOOD.x - 350, y: WOOD.y - 1300, w: 700, h: 2600}]
const standRect = (s: Point): Rect => ({x: s.x - STAND.w / 2, y: s.y - STAND.h / 2, w: STAND.w, h: STAND.h})
/** The stand fits there: not on or right before anything, with room for people in front of it */
export function canPlace(x: number, y: number): boolean {
    const o = standRect({x, y}), room = {x: o.x - 900, y: o.y - 900, w: o.w + 1800, h: o.h + 4200}
    const others = [{x: 18400, y: 28300, w: 4500, h: 2000}, GARAGE, ...GARDENS, {x: GARAGE.x, y: GARAGE.y + GARAGE.h, w: GARAGE.w, h: 2900}, ...SOLID, ...HOMES.map(h => ({x: h.table.x - 600, y: h.house.y + h.house.h, w: 2900, h: 3600}))]
    if (room.x < 3 * MM || room.y < 3 * MM || room.x + room.w > (SIZE - 3) * MM || room.y + room.h > (SIZE - 3) * MM) return false
    return !others.some(b => room.x < b.x + b.w && b.x < room.x + room.w && room.y < b.y + b.h && b.y < room.y + room.h)
}
const APART = 250
/** What never moves is in the way: walls, houses, tables, the edge of the field */
function fixed(p: Point): boolean {
    if (p.x < MM || p.y < MM || p.x > (SIZE - 1) * MM || p.y > (SIZE - 1) * MM) return true
    if (within(p, GARAGE, APART)) {
        const inner = {x: GARAGE.x + WALL, y: GARAGE.y + WALL, w: GARAGE.w - 2 * WALL, h: GARAGE.h - 2 * WALL}
        const inDoor = p.x > DOOR.x + APART && p.x < DOOR.x + DOOR.w - APART && p.y > MID.y
        if (!within(p, inner, -APART) && !inDoor) return true
    }
    return SOLID.some(o => within(p, o, APART))
}
const middleOf = (cell: number): Point => ({x: (cell % CELLS + 0.5) * CELL, y: (Math.floor(cell / CELLS) + 0.5) * CELL})
/** The same for the middle of every cell, worked out once */
const FIXED = Array.from({length: CELLS * CELLS}, (_, i) => fixed(middleOf(i)))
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

/** The best way over free cells, where a path counts as shorter than grass; then with the corners cut that one can walk past. To the nearest free point if `to` is not free */
export function findPath(g: Game, from: Point, to: Point): Point[] {
    const things = inTheWay(g), mid = middleOf, stops = (p: Point) => fixed(p) || things(p)
    const clear = (a: Point, b: Point, paved = false) => {
        const n = Math.ceil(Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2) / 100)
        for (let i = 1; i <= n; i++) {
            const p = {x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n}
            if (stops(p) || paved && !PAVED[Math.floor(p.y / CELL) * CELLS + Math.floor(p.x / CELL)]) return false
        }
        return true
    }
    // a few steps: straight
    if ((from.x - to.x) ** 2 + (from.y - to.y) ** 2 < 4000 ** 2 && !stops(to) && clear(from, to)) return [{...to}]
    const free = FIXED.map((no, i) => !no && !things(mid(i)))
    const nearest = (p: Point) => {
        const own = Math.floor(p.y / CELL) * CELLS + Math.floor(p.x / CELL)
        if (p.x >= 0 && p.x < SIZE * MM && free[own]) return own
        let best = 0, d = Infinity
        for (let i = 0; i < free.length; i++) {
            if (!free[i]) continue
            const m = mid(i), e = (m.x - p.x) ** 2 + (m.y - p.y) ** 2
            if (e < d) {
                d = e
                best = i
            }
        }
        return best
    }
    const start = nearest(from), end = nearest(to), before = new Int32Array(free.length).fill(-1), cost = new Float64Array(free.length).fill(Infinity)
    // one ring of cells after the other: straight steps cost 10, slanted ones 14, and more on grass
    const rings: number[][] = [[start]]
    cost[start] = 0
    for (let c = 0; c < rings.length; c++) for (const i of rings[c] ?? []) {
        if (cost[i] !== c) continue
        if (i === end) {
            c = rings.length
            break
        }
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const n = i + dy * CELLS + dx, v = c + (dx && dy ? PAVED[n] ? 14 : 24 : PAVED[n] ? 10 : 17)
            if (!free[n] || v >= cost[n] || dx && dy && !(free[i + dx] && free[i + dy * CELLS])) continue
            cost[n] = v
            before[n] = i
            ;(rings[v] ??= []).push(n)
        }
    }
    const way = [stops(to) ? mid(end) : to], paved = [false]
    for (let i = before[end]; i >= 0 && i !== start; i = before[i]) {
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
