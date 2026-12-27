/**
 * The rules, with no 3D in them: a field, a garage, you, and four houses. Nothing happens by itself. A computer is there
 * because you took an old television, brought it to the bench, took it apart, put a computer together and carried it
 * out. Everybody lives by the day: up in the morning, two meals, work, out for food and a walk, to bed. The people of the
 * houses follow a plan with hours of their own; you decide yourself. Who walks past your stand sees what is for sale, and
 * buys it or not. Everybody has cash of their own, and it only ever goes from one hand to another. The same orders give the same game on every machine: time is ticks (20 a second), places are whole millimetres.
 */
export const TICKS = 20
/** An hour of the day takes ten seconds. The game starts at seven in the morning */
export const HOUR = 10 * TICKS, DAY = 24 * HOUR, START = 7
/** The field is SIZE × SIZE metres */
export const SIZE = 48
const MM = 1000
const SPEED = 160
/** Cells of half a metre, for finding the way */
const CELL = 500, CELLS = SIZE * MM / CELL

export interface Point {x: number, y: number}
interface Rect extends Point {w: number, h: number}

/** The garage: its outer walls, and the door in the front one (mm) */
export const GARAGE: Rect = {x: 19500, y: 17500, w: 9000, h: 7000}
export const WALL = 300
export const DOOR = {x: 24900, w: 2800}
const MID = {x: GARAGE.x + GARAGE.w / 2, y: GARAGE.y + GARAGE.h / 2}
export const BENCH: Rect = {x: MID.x - 2900, y: MID.y + 300, w: 2800, h: 1200}
const AT_BENCH: Point = {x: MID.x - 1500, y: MID.y - 350}
/** Where the old televisions stand, along the back wall */
export const TV_SPOTS: Point[] = [-3200, -1800, -400].map(x => ({x: MID.x + x, y: MID.y - 2550}))
/** Where finished computers are put, in front of the garage */
export const YARD: Point[] = [-300, -1900, -3500].map(x => ({x: MID.x + x, y: MID.y + 4700}))

/** What a computer costs */
export const PRICE = 40
/** What people here make and sell. A piece takes `by hand` or `with` a computer so many ticks of work; `most` fit beside the table */
export type Goods = 'book' | 'apples' | 'puzzles' | 'map'
export interface Craft {what: Goods, price: number, byHand: number, with: number, most: number, /** there from the start */ first: number}
export type Name = 'Rosa' | 'Omar' | 'Kenji' | 'Ada'
/** The plan of a day, in hours: everybody has the same one, with other hours in it. After midnight it goes on: 26 is two at night */
export interface Life {wakes: number, /** from when until when they are out */ out: [number, number][], dinner: number, /** after dinner: works on, or not */ evening: 'works' | 'rests', sleeps: number, /** why they go out when there is nothing to buy, one after the other */ goes: Errand[]}
/** To sit in a garden, to see a neighbour, to look at your stand once more, or without a goal */
export type Errand = 'garden' | 'visit' | 'stand' | 'roam'
export interface Home {name: Name, house: Rect, /** the table beside it, where they do what they do */ table: Rect, seat: Point, /** the way they look there */ looks: Point, savings: number
    life: Life
    /** How often they look at a computer before they are sure that they want it */
    sure: number
    craft: Craft}
const craft = (what: Goods, price: number, byHand: number, fast: number, most = 4, first = 1): Craft => ({what, price, byHand: byHand * TICKS, with: fast * TICKS, most, first})
const home = (name: Name, x: number, y: number, savings: number, life: Life, sure: number, does: Craft, behind = false): Home => ({
    name, savings, craft: does, life, sure, house: {x, y, w: 6000, h: 5000}, table: {x: x + 3450, y: y + 5900, w: 900, h: 1400},
    seat: behind ? {x: x + 3900, y: y + 5450} : {x: x + 5000, y: y + 6600}, looks: behind ? {x: 0, y: 1000} : {x: -1000, y: 0},
})
/** Rosa writes, Omar sells apples, Kenji plays chess, Ada counts stars */
export const HOMES: Home[] = [home('Rosa', 9500, 22000, 60, {wakes: 7, out: [[11, 15]], dinner: 18, evening: 'works', sleeps: 22.5, goes: ['garden', 'visit', 'garden', 'roam']}, 1, craft('book', 12, 55, 22)), home('Omar', 34000, 25500, 25, {wakes: 5.5, out: [[13, 15.5]], dinner: 17.5, evening: 'rests', sleeps: 21, goes: ['visit', 'garden']}, 1, craft('apples', 5, 24, 10, 12, 8), true), home('Kenji', 18000, 32500, 50, {wakes: 8, out: [[9.5, 12], [15.5, 18]], dinner: 19, evening: 'rests', sleeps: 23, goes: ['garden', 'visit', 'visit']}, 2, craft('puzzles', 8, 38, 15)), home('Ada', 30000, 8500, 70, {wakes: 10, out: [[14, 17.5]], dinner: 19.5, evening: 'works', sleeps: 26, goes: ['garden', 'roam', 'visit', 'garden']}, 2, craft('map', 14, 62, 25))]
/** Omar's place in the list: the food is from him. A bag of apples is that many meals */
export const OMAR = 1, MEALS = 3
/** Before the door of a house */
const doorOf = (h: Home): Point => ({x: h.house.x + 1300, y: h.house.y + h.house.h + 450})
/** Where one stands to buy from somebody: before their table */
const counter = (h: Home): Point => ({x: h.table.x + 450, y: h.table.y + 2300})
/** Where the path from the town comes in. Visitors bring what cash they want to spend */
export const TOWN: Point = {x: 1500, y: 31500}
export const VISITORS = 2, VISITOR_CASH = 30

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

/** Planks beside the garage, enough for a stand */
export const WOOD: Point = {x: 29300, y: 21500}
/** The scrap heap: people throw their old televisions there. That many lie on it */
export const HEAP: Rect = {x: 40300, y: 21000, w: 3400, h: 2600}
export const SCRAP = 6
/** The stand where things are for sale: a table with a sign over it. Its middle is where you want it */
export const STAND = {w: 4300, h: 1000}
/** Its three places for a computer, from its middle */
export const PLACES = [0, -1350, 1350]
/** From how far away one sees what is for sale */
export const SIGHT = 7500

/** Your bed and your box with food, at the back of the garage */
export const BED: Rect = {x: MID.x + 2500, y: MID.y - 3000, w: 1500, h: 2150}
export const FOOD_BOX: Point = {x: MID.x + 1150, y: MID.y - 2800}
const AT_BED: Point = {x: MID.x + 2050, y: MID.y - 1600}, AT_BOX: Point = {x: MID.x + 1150, y: MID.y - 1750}

/** What a computer is made of, in the order it goes in. All of it was in the television */
export const PIECES = ['board', 'power', 'screen', 'case'] as const
/** How long things take (ticks) */
export const TIME = {lift: 12, apart: 56, piece: 38, on: 26, pay: 22, look: 60, answer: 80, rest: 24, stand: 170, visit: 28 * TICKS, patience: 160, eat: 50, waits: 4 * HOUR}

export interface Bench {
    /** What lies on it: a television, its pieces with the computer they become, or a computer that works */
    has: 'nothing' | 'tv' | 'pieces' | 'computer'
    /** Pieces already in */
    pieces: number
    /** Ticks of work done on the present step. It stays when you walk away */
    done: number
}
export interface Person extends Point {
    /** Points still to walk to, the next one first */
    path: Point[]
    carries?: 'tv' | 'computer' | 'wood' | Goods
    /** Ticks into lifting something, or putting it down */
    lift: number
    faceX: number
    faceY: number
    cash: number
}
/** Somebody with a day: they eat, and sleep */
export interface Local extends Person {
    /** Meals they have */
    food: number
    /** When they ate last, on the clock */
    ate: number
}
export interface You extends Local {
    /**
     * Building a computer until it stands outside, selling one, building the stand, bringing computers to it, getting old televisions, or what everybody needs: buying
     * food, eating, sleeping
     */
    job?: 'make' | 'sell' | 'stand' | 'stock' | 'scrap' | 'buy' | 'eat' | 'sleep'
    asleep: boolean
    /** Who it is sold to: a place in `neighbours` */
    to: number
    /** At work on the bench now */
    busy: boolean
}
export interface Neighbour extends Local {
    name: Name
    /**
     * `home`: works at the table, or rests. `eats` there. To `bed`, then `sleeps` in the house. `strolls`: free time. Who sees the stand `comes` over and `looks`; then goes on with the
     * walk, or `waits` for you, `pays`, `fetches` the computer and `brings` it home. With cash to spare: `shops` at a neighbour's, then `buys`. `back`: on the way home
     */
    doing: 'home' | 'eats' | 'bed' | 'sleeps' | 'strolls' | 'comes' | 'looks' | 'waits' | 'pays' | 'fetches' | 'brings' | 'shops' | 'buys' | 'back'
    /** Ticks into what takes a while on the spot */
    wait: number
    /** Where they go in their free time, and what for */
    goal?: Goal
    /** How many times they have gone out for something */
    outings: number
    /** The place on the stand of the computer this is about, or -1 */
    spot: number
    /** Has been at the stand on this walk */
    seen: boolean
    /** How often they have looked at a computer, on the stand or at a neighbour's */
    visits: number
    /** Owns a computer */
    has: boolean
    /** Finished pieces beside the table, and ticks of work in the next one */
    goods: number
    made: number
    /** Whose goods this one wants: a place in `neighbours` */
    to: number
    /** Meals eaten since getting up */
    meals: number
    /** Bought something for fun today */
    shopped: boolean
}
/** Somebody from the town: comes to buy something or two, and goes again */
export interface Visitor extends Person {
    id: number
    doing: 'comes' | 'buys' | 'leaves'
    to: number
    wait: number
    /** Where they have been, as places in `neighbours` */
    been: number[]
}
export interface Goal extends Point {what: Errand, stay: number, looks: Point, /** a neighbour, by their place in the list */ who?: number}
export interface Stand extends Point {
    /** The planks are there */
    wood: boolean
    /** Ticks of work done, of `TIME.stand` */
    built: number
    /** Its places: a computer is there, or not */
    shelf: boolean[]
}
export interface Game {
    tick: number
    you: You
    neighbours: Neighbour[]
    visitors: Visitor[]
    /** All the cash that visitors have spent here: the only cash that comes in */
    fromTown: number
    /** What was sold between people in this tick: by whom, and for how much */
    sales: {by: number, cash: number}[]
    /** Old televisions in the garage, and on the scrap heap */
    tvs: number
    scrap: number
    bench: Bench
    /** The places on the grass before the garage: a computer stands there, or not */
    yard: boolean[]
    stand?: Stand
    /** For the walks people take */
    seed: number
    events: GameEvent[]
}
export type GameEvent = 'took' | 'laid' | 'apart' | 'piece' | 'on' | 'made' | 'empty' | 'sees' | 'asks' | 'sold' | 'home' | 'trade' | 'visitor' | 'wood' | 'stand' | 'shelf' | 'stored' | 'ate' | 'bought' | 'away' | 'left' | 'awake'
export type Order = {type: 'go', x: number, y: number} | {type: 'make'} | {type: 'sell', to: number} | {type: 'stand', x?: number, y?: number} | {type: 'stock'} | {type: 'scrap' | 'buy' | 'eat' | 'sleep'}

export const createGame = (seed = 1): Game => ({
    seed,
    tick: 0, tvs: TV_SPOTS.length, scrap: SCRAP, yard: YARD.map(() => false), events: [], bench: {has: 'nothing', pieces: 0, done: 0},
    you: {x: MID.x + 2300, y: MID.y + 6200, path: [], lift: 0, busy: false, faceX: 0, faceY: 1000, cash: 0, to: 0, food: 4, ate: -5 * HOUR, asleep: false},
    visitors: [], fromTown: 0, sales: [],
    neighbours: HOMES.map(h => {
        // at seven some sleep, and some are up and have eaten
        const up = isUp(h.life, START), at = up ? h.seat : doorOf(h)
        return {
            ...at, name: h.name, path: [], lift: 0, faceX: h.looks.x, faceY: h.looks.y, cash: h.savings, food: 3, ate: up && h.life.wakes < START ? h.life.wakes * HOUR : -5 * HOUR, doing: up ? 'home' : 'sleeps',
            wait: 0, outings: 0, spot: -1, seen: false, visits: 0, has: false, goods: h.craft.first, made: 0, to: -1, meals: up && h.life.wakes < START ? 1 : 0, shopped: false,
        }
    }),
})

const within = (p: Point, r: Rect, by = 0) => p.x > r.x - by && p.x < r.x + r.w + by && p.y > r.y - by && p.y < r.y + r.h + by
export const isInside = (p: Point) => within(p, GARAGE)
/** The time: ticks since midnight before the first day */
export const clock = (g: Game) => g.tick + START * HOUR
/** The hour of the day, 0 to 24 */
export const hourOf = (g: Game) => clock(g) % DAY / HOUR
/** The hour in somebody's plan, where the night belongs to the day before */
const planned = (l: Life, hour: number) => hour < l.wakes ? hour + 24 : hour
export const isUp = (l: Life, hour: number) => planned(l, hour) < l.sleeps
export const isOut = (l: Life, hour: number) => l.out.some(([from, to]) => hour >= from && hour < to)
/** Has not eaten for so long that work takes twice the time */
export const isHungry = (g: Game, p: Local) => clock(g) - p.ate > 14 * HOUR
/** Works this tick: who is hungry only every other one */
const works = (g: Game, p: Local) => !isHungry(g, p) || g.tick % 2 === 0
const count = (a: boolean[] = []) => a.filter(Boolean).length
/** Computers outside: on the grass, and on the stand */
export const onGrass = (g: Game) => count(g.yard)
export const onStand = (g: Game) => count(g.stand?.shelf)
export const isOpen = (g: Game) => !!g.stand && g.stand.built >= TIME.stand
/** Those who stand at the stand and want to buy */
export const waiting = (g: Game) => g.neighbours.filter(n => n.doing === 'waits')
/** The garage has room for another television, and there is one to get */
export const canFetch = (g: Game) => g.scrap > 0 && g.tvs < TV_SPOTS.length
/** Would buy it, now that they look at it: it is not too much, and they have thought about it */
export const likes = (n: Neighbour) => n.cash >= PRICE && n.visits + 1 >= HOMES.find(h => h.name === n.name)!.sure
const placeOf = (s: Point, i: number): Point => ({x: s.x + PLACES[i], y: s.y})
/** A place on the stand with a computer that nobody stands before */
const unclaimed = (g: Game) => isOpen(g) ? g.stand!.shelf.findIndex((there, i) => there && !g.neighbours.some(n => n.spot === i)) : -1
/** There is a television or half a computer to go on with */
export const canMake = (g: Game) => g.tvs > 0 || g.bench.has !== 'nothing' || !!g.you.carries
/** How far the computer on the bench is, 0 to 1 */
export function progress({has, pieces, done}: Bench): number {
    const all = TIME.apart + TIME.piece * PIECES.length + TIME.on
    return has === 'nothing' ? 0 : has === 'computer' ? 1 : ((has === 'tv' ? 0 : TIME.apart + pieces * TIME.piece) + done) / all
}

// ── the way ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const SOLID = [BENCH, BED, HEAP, ...GARDENS.flatMap(o => [o.middle, ...o.benches.map(benchRect)]), ...HOMES.flatMap(h => [h.house, h.table]), {x: WOOD.x - 350, y: WOOD.y - 1300, w: 700, h: 2600}]
const standRect = (s: Point): Rect => ({x: s.x - STAND.w / 2, y: s.y - STAND.h / 2, w: STAND.w, h: STAND.h})
/** The stand fits there: not on or right before anything, with room for people in front of it */
export function canPlace(x: number, y: number): boolean {
    const o = standRect({x, y}), room = {x: o.x - 900, y: o.y - 900, w: o.w + 1800, h: o.h + 4200}
    const others = [GARAGE, ...GARDENS, {x: GARAGE.x, y: GARAGE.y + GARAGE.h, w: GARAGE.w, h: 2900}, ...SOLID, ...HOMES.map(h => ({x: h.table.x - 600, y: h.house.y + h.house.h, w: 2900, h: 3600}))]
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
    const spots = [...TV_SPOTS.slice(0, g.tvs), ...YARD.filter((_, i) => g.yard[i])], stand = g.stand?.wood ? standRect(g.stand) : undefined
    return p => !!stand && within(p, stand, APART) || spots.some(s => Math.abs(s.x - p.x) < 800 && Math.abs(s.y - p.y) < 1000)
}
const blocked = (g: Game, p: Point) => fixed(p) || inTheWay(g)(p)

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

// ── a tick ───────────────────────────────────────────────────────────────────────────────────────────────────────────

function face(u: Person, x: number, y: number) {
    const dx = x - u.x, dy = y - u.y, d = Math.sqrt(dx * dx + dy * dy)
    if (!d) return
    u.faceX = Math.round(dx * 1000 / d)
    u.faceY = Math.round(dy * 1000 / d)
}

function walk(u: Person, speed = SPEED) {
    let left = speed
    while (u.path.length && left > 0) {
        const p = u.path[0], dx = p.x - u.x, dy = p.y - u.y, d = Math.sqrt(dx * dx + dy * dy)
        face(u, p.x, p.y)
        if (d <= left) {
            u.x = p.x
            u.y = p.y
            u.path.shift()
        } else {
            u.x += Math.round(dx * left / d)
            u.y += Math.round(dy * left / d)
        }
        left -= d
    }
}

/** Stands at `p` (else: sets off for it) */
function isAt(g: Game, u: Person, p: Point): boolean {
    if (u.x === p.x && u.y === p.y) return true
    u.path = findPath(g, u, p)
    return false
}

/** Lifting something, or putting it down, takes a moment */
function lifted(u: Person): boolean {
    if (++u.lift < TIME.lift) return false
    u.lift = 0
    return true
}

const frontOf = (s: Point): Point => ({x: s.x, y: s.y + 1150})
/** Your place at the stand while you build it */
const atStand = (s: Point): Point => ({x: s.x, y: s.y + 1200})

/** Brings what you hold to where it belongs: true when your hands are empty. Then you stand beside the stand, not before it */
function unload(g: Game): boolean {
    const u = g.you, s = g.stand
    if (!u.carries) return true
    if (u.carries === 'computer') {
        // on the stand if there is one with room, else on the grass
        const n = isOpen(g) ? s!.shelf.indexOf(false) : -1, i = n < 0 ? g.yard.indexOf(false) : n, spot = n < 0 ? YARD[i] : placeOf(s!, n)
        if (!isAt(g, u, frontOf(spot))) return false
        face(u, spot.x, spot.y)
        if (!lifted(u)) return false
        ;(n < 0 ? g.yard : s!.shelf)[i] = true
        g.events.push(n < 0 ? 'made' : 'shelf')
    } else if (u.carries === 'wood') {
        if (!isAt(g, u, atStand(s!))) return false
        face(u, s!.x, s!.y)
        if (!lifted(u)) return false
        s!.wood = true
        // from now on one walks around it
        for (const p of [u, ...g.neighbours, ...g.visitors]) if (p.path.length) p.path = findPath(g, p, p.path[p.path.length - 1])
        g.events.push('laid')
    } else if (u.job === 'scrap' || g.bench.has !== 'nothing') {
        // to the others at the back wall
        const spot = TV_SPOTS[g.tvs]
        if (!isAt(g, u, frontOf(spot))) return false
        face(u, spot.x, spot.y)
        if (!lifted(u)) return false
        g.tvs++
        g.events.push('stored')
    } else {
        if (!isAt(g, u, AT_BENCH)) return false
        face(u, u.x, u.y + 1)
        if (!lifted(u)) return false
        Object.assign(g.bench, {has: 'tv', pieces: 0, done: 0})
        g.events.push('laid')
    }
    if (u.carries === 'computer' && isOpen(g) && !onGrass(g)) u.path = findPath(g, u, {x: s!.x + STAND.w / 2 + 750, y: s!.y + 500})
    u.carries = undefined
    return true
}

/** The stand: planks from beside the garage, then a table and a sign, then what there is to sell */
function build(g: Game) {
    const u = g.you, s = g.stand!
    if (isOpen(g)) {
        u.job = 'stock'
        return
    }
    if (u.carries) return void unload(g)
    if (!s.wood) {
        if (!isAt(g, u, {x: WOOD.x + 1000, y: WOOD.y})) return
        face(u, WOOD.x, WOOD.y)
        if (!lifted(u)) return
        u.carries = 'wood'
        g.events.push('wood')
        return
    }
    if (!isAt(g, u, atStand(s))) return
    face(u, s.x, s.y)
    u.busy = true
    if (!works(g, u)) return
    if (++s.built >= TIME.stand) g.events.push('stand')
}

/** Old televisions from the scrap heap to the garage, one at a time, while there is room */
function fetch(g: Game) {
    const u = g.you
    if (u.carries) return void unload(g)
    if (!canFetch(g)) {
        u.job = undefined
        return
    }
    if (!isAt(g, u, {x: HEAP.x - 700, y: HEAP.y + HEAP.h / 2})) return
    face(u, HEAP.x, u.y)
    if (!lifted(u)) return
    g.scrap--
    u.carries = 'tv'
    g.events.push('took')
}

/** Computers from the grass to the stand */
function stock(g: Game) {
    const u = g.you, i = g.yard.indexOf(true)
    if (u.carries) {
        if (unload(g) && i < 0) u.job = undefined
        return
    }
    if (i < 0 || !g.stand!.shelf.includes(false)) {
        u.job = undefined
        return
    }
    if (!isAt(g, u, frontOf(YARD[i]))) return
    face(u, YARD[i].x, YARD[i].y)
    if (!lifted(u)) return
    g.yard[i] = false
    u.carries = 'computer'
    g.events.push('took')
}

/** The next thing to do for a computer: it follows from what there is, so you can leave and come back at any time */
function make(g: Game) {
    const u = g.you, b = g.bench
    if (u.carries === 'wood') return void unload(g)
    if (u.carries === 'computer') {
        if (unload(g)) u.job = undefined
        return
    }
    if (b.has === 'nothing' && !u.carries) {
        const spot = TV_SPOTS[g.tvs - 1]
        if (!isAt(g, u, frontOf(spot))) return
        face(u, spot.x, spot.y)
        if (!lifted(u)) return
        g.tvs--
        u.carries = 'tv'
        g.events.push('took')
        return
    }
    if (u.carries) return void unload(g)
    if (!isAt(g, u, AT_BENCH)) return
    face(u, u.x, u.y + 1)
    if (b.has === 'computer') {
        if (!lifted(u)) return
        Object.assign(b, {has: 'nothing', pieces: 0, done: 0})
        u.carries = 'computer'
        g.events.push('took')
    } else {
        u.busy = true
        if (!works(g, u)) return
        b.done++
        if (b.has === 'tv') {
            if (b.done < TIME.apart) return
            b.has = 'pieces'
            g.events.push('apart')
        } else if (b.pieces < PIECES.length) {
            if (b.done < TIME.piece) return
            b.pieces++
            g.events.push('piece')
        } else {
            if (b.done < TIME.on) return
            b.has = 'computer'
            g.events.push('on')
        }
        b.done = 0
    }
}

/** You go over to who wants one, and they pay */
function sell(g: Game) {
    const u = g.you, n = g.neighbours[u.to]
    if (n.doing !== 'waits' && n.doing !== 'pays') {
        u.job = undefined
        return
    }
    if (!isAt(g, u, {x: n.x, y: n.y + 1500})) return
    face(u, n.x, n.y)
    face(n, u.x, u.y)
    if (n.doing === 'waits') n.wait = 0
    n.doing = 'pays'
    if (++n.wait < TIME.pay) return
    n.wait = 0
    n.doing = 'fetches'
    n.cash -= PRICE
    u.cash += PRICE
    u.job = undefined
    g.events.push('sold')
}

/** Between 0 and 1, the next one in a row that `seed` starts */
function random(g: Game): number {
    g.seed = g.seed * 16807 % 2147483647
    return g.seed / 2147483647
}

/** What somebody goes out for next, and where that is */
function nextGoal(g: Game, n: Neighbour, at: Home): Goal {
    const {goes} = at.life, me = HOMES.indexOf(at)
    // still thinking about a computer, and able to pay it now: back to the stand, for that
    if (!n.has && !n.seen && n.visits && n.cash >= PRICE && isOpen(g)) return {what: 'stand', x: g.stand!.x, y: g.stand!.y + 2600, stay: 2 * TICKS, looks: {x: 0, y: -1000}}
    const what = goes[n.outings++ % goes.length]
    if (what === 'garden') {
        const free = GARDENS.flatMap(o => o.benches).filter(b => !g.neighbours.some(o => o !== n && o.goal?.x === b.x && o.goal.y === b.y))
        if (free.length) return {what, ...free[Math.floor(random(g) * free.length)], stay: 14 * TICKS}
    }
    if (what === 'visit') {
        const there = g.neighbours.map((_, i) => i).filter(i => i !== me && g.neighbours[i].doing === 'home' && !g.neighbours.some(o => o !== n && o.goal?.who === i))
        if (there.length) {
            const who = there[Math.floor(random(g) * there.length)], c = counter(HOMES[who])
            return {what, x: c.x - 1100, y: c.y - 200, stay: 9 * TICKS, looks: {x: 700, y: -700}, who}
        }
    }
    for (;;) {
        const p = {x: Math.round((7 + random(g) * 35) * MM), y: Math.round((9 + random(g) * 32) * MM)}
        if (!isInside(p) && !blocked(g, p)) return {what: 'roam', ...p, stay: TIME.rest, looks: {x: 0, y: 1000}}
    }
}

/** Who has something to sell that `p` can pay (Omar keeps the last apples for those who live here), is at home, and has nobody else there: the one with the most of it */
function seller(g: Game, p: Person, not: number[]): number {
    let best = -1, most = 0
    g.neighbours.forEach((n, i) => {
        const {price} = HOMES[i].craft, taken = g.neighbours.some(o => o !== p && (o.doing === 'shops' || o.doing === 'buys') && o.to === i) || g.visitors.some(v => v !== p && v.doing !== 'leaves' && v.to === i)
        if (n.doing !== 'home' || !n.goods || p.cash < price || taken || not.includes(i) || i === OMAR && 'been' in p && n.goods < 5 || n.goods * price <= most) return
        most = n.goods * price
        best = i
    })
    return best
}

/** Cash for goods */
function trade(g: Game, p: Person, by: number) {
    const {what, price} = HOMES[by].craft
    p.cash -= price
    g.neighbours[by].cash += price
    g.neighbours[by].goods--
    p.carries = what
    g.sales.push({by, cash: price})
    g.events.push('trade')
}

/** Somebody from the town: true when they are gone again */
function visit(g: Game, v: Visitor): boolean {
    if (v.path.length) {
        walk(v, 125)
        return false
    }
    if (v.doing === 'leaves') return isAt(g, v, TOWN)
    if (v.to < 0) {
        v.to = v.been.length < 2 ? seller(g, v, v.been) : -1
        v.doing = v.to < 0 ? 'leaves' : 'comes'
        return false
    }
    if (!isAt(g, v, counter(HOMES[v.to]))) return false
    face(v, v.x, v.y - 1)
    const n = g.neighbours[v.to], there = n.doing === 'home' && n.goods > 0
    v.doing = there ? 'buys' : 'comes'
    // nobody there: waits a while, then tries somebody else
    if (++v.wait < (there ? TIME.pay : TIME.patience)) return false
    if (there) {
        const {price} = HOMES[v.to].craft
        trade(g, v, v.to)
        g.fromTown += price
    }
    v.wait = 0
    v.been.push(v.to)
    v.to = -1
    return false
}

/** A meal: true when it is eaten */
function eats(g: Game, p: Local): boolean {
    if (++p.lift < TIME.eat) return false
    p.lift = 0
    p.food--
    p.ate = clock(g)
    return true
}

/** Somebody who lives here, after the plan of their day */
function live(g: Game, n: Neighbour, at: Home) {
    const {life} = at, hour = hourOf(g), up = isUp(life, hour), out = isOut(life, hour), me = HOMES.indexOf(at)
    const took = (ticks: number) => {
        if (++n.wait < ticks) return false
        n.wait = 0
        return true
    }
    const next = (doing: Neighbour['doing']) => {
        n.wait = n.lift = 0
        n.doing = doing
    }
    if (n.doing === 'strolls') {
        const s = g.stand, spot = n.has || n.seen || !s || Math.sqrt((s.x - n.x) ** 2 + (s.y - n.y) ** 2) > SIGHT ? -1 : unclaimed(g)
        if (spot >= 0) {
            // what is that there?
            n.spot = spot
            n.path = []
            next('comes')
            n.goal = undefined
        } else if (!out && n.goal && n.goal.what !== 'stand') {
            // time to go home, wherever they are
            n.path = []
            n.goal = undefined
        } else if (n.path.length) walk(n, n.goal?.what === 'roam' ? 95 : 125)
        else if (!n.goal) {
            // on to the next thing, while there is time
            if (out) n.goal = nextGoal(g, n, at)
            else next('back')
        } else if (isAt(g, n, n.goal)) {
            face(n, n.x + n.goal.looks.x, n.y + n.goal.looks.y)
            if (!took(n.goal.stay)) return
            // who sees one at a neighbour's knows of it from then on
            if (n.goal.who !== undefined && g.neighbours[n.goal.who].has) n.visits = Math.max(1, n.visits)
            n.goal = undefined
        }
        return
    }
    if (n.path.length) return walk(n, n.doing === 'comes' ? 125 : SPEED)
    const spot = n.spot < 0 ? n : placeOf(g.stand!, n.spot)
    if (n.doing === 'sleeps') {
        if (!up) return
        n.meals = 0
        n.shopped = false
        next('back')
    } else if (n.doing === 'bed') {
        if (isAt(g, n, doorOf(at))) next('sleeps')
    } else if (n.doing === 'eats') {
        if (!eats(g, n)) return
        n.meals++
        next('home')
        g.events.push('ate')
    } else if (n.doing === 'home') {
        if (!up) return next('bed')
        // Omar takes from the stand
        if (me === OMAR && !n.food && n.goods) {
            n.goods--
            n.food += MEALS
        }
        const meal = n.meals < 1 || n.meals < 2 && planned(life, hour) >= life.dinner
        if (meal && n.food) return next('eats')
        // food first, when it runs low; then something nice, if there is no computer to save for; then a walk
        if (me !== OMAR && (n.food < 1 || out && n.food < 3) && n.wait % TICKS === 0) {
            const all = g.neighbours.map((_, i) => i)
            if (seller(g, n, all.filter(i => i !== OMAR)) === OMAR) {
                n.to = OMAR
                return next('shops')
            }
        }
        if (out) {
            const from = n.has && !n.shopped ? seller(g, n, [me, OMAR]) : -1
            if (from >= 0) {
                n.to = from
                n.shopped = true
                return next('shops')
            }
            n.seen = false
            n.goal = undefined
            return next('strolls')
        }
        n.wait++
        // a piece now and then, while there is room beside the table
        if (n.meals > 1 && life.evening === 'rests' || n.goods >= at.craft.most || !works(g, n)) return
        if (++n.made < (n.has ? at.craft.with : at.craft.byHand)) return
        n.made = 0
        n.goods++
    } else if (n.doing === 'comes') {
        if (!isAt(g, n, {x: spot.x, y: spot.y + 1700})) return
        face(n, spot.x, spot.y)
        next('looks')
        g.events.push('sees')
    } else if (n.doing === 'looks') {
        const yes = likes(n)
        if (!took(yes ? TIME.look : TIME.look + TIME.answer)) return
        n.visits++
        n.seen = true
        next(yes ? 'waits' : 'strolls')
        if (yes) g.events.push('asks')
        else n.spot = -1
    } else if (n.doing === 'waits') {
        // not for ever, unless you are on the way
        if (g.you.job === 'sell' && g.you.to === me || !took(TIME.waits)) return
        n.spot = -1
        next('back')
        g.events.push('left')
    } else if (n.doing === 'fetches') {
        if (!isAt(g, n, frontOf(spot))) return
        face(n, spot.x, spot.y)
        if (!lifted(n)) return
        g.stand!.shelf[n.spot] = false
        n.spot = -1
        n.carries = 'computer'
        n.doing = 'brings'
    } else if (n.doing === 'shops') {
        if (!isAt(g, n, counter(HOMES[n.to]))) return
        face(n, n.x, n.y - 1)
        next('buys')
    } else if (n.doing === 'buys') {
        // the neighbour may have left: then another time
        const there = g.neighbours[n.to].doing === 'home' && g.neighbours[n.to].goods > 0
        if (there && !took(TIME.pay)) return
        if (there) trade(g, n, n.to)
        next('back')
    } else if (n.doing === 'brings' || n.doing === 'back') {
        if (!isAt(g, n, at.seat)) return
        face(n, n.x + at.looks.x, n.y + at.looks.y)
        if (n.carries && !lifted(n)) return
        if (n.carries === 'computer') {
            n.has = true
            g.events.push('home')
        }
        if (n.carries === 'apples') n.food += MEALS
        n.carries = undefined
        next('home')
    }
}

// ── you ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Apples from Omar, if he is there */
function buy(g: Game) {
    const u = g.you, omar = g.neighbours[OMAR]
    if (!isAt(g, u, counter(HOMES[OMAR]))) return
    face(u, u.x, u.y - 1)
    const there = omar.doing === 'home' && omar.goods > 0 && u.cash >= HOMES[OMAR].craft.price
    if (there && ++u.lift < TIME.pay) return
    u.lift = 0
    u.job = undefined
    if (!there) return void g.events.push('away')
    const held = u.carries
    trade(g, u, OMAR)
    u.carries = held
    u.food += MEALS
    g.events.push('bought')
}

/** What everybody needs: a meal from the box, or the bed */
function rest(g: Game) {
    const u = g.you
    if (u.carries) return void unload(g)
    if (u.job === 'sleep') {
        if (!isAt(g, u, AT_BED)) return
        u.asleep = true
        // until seven, or until you want something
        if (hourOf(g) !== START) return
        u.asleep = false
        u.job = undefined
        g.events.push('awake')
        return
    }
    if (!isAt(g, u, AT_BOX)) return
    face(u, u.x, u.y - 1)
    if (!eats(g, u)) return
    u.job = undefined
    g.events.push('ate')
}

/** Can be done now */
export function can(g: Game, o: Order): boolean {
    const u = g.you
    switch (o.type) {
    case 'go': return true
    case 'make': return canMake(g)
    case 'sell': return g.neighbours[o.to]?.doing === 'waits'
    case 'stock': return isOpen(g)
    case 'stand': return g.stand ? !isOpen(g) : o.x !== undefined && o.y !== undefined && canPlace(o.x, o.y)
    case 'scrap': return canFetch(g) || u.job === 'scrap'
    case 'buy': return u.cash >= HOMES[OMAR].craft.price
    // not one meal after the other
    case 'eat': return u.food > 0 && clock(g) - u.ate > 4 * HOUR
    case 'sleep': return true
    }
}

/** One tick (1/20 s) */
export function step(g: Game, orders: Order[] = []): Game {
    const u = g.you
    g.tick++
    g.events = []
    g.sales = []
    // while somebody counts out the cash, you stay
    for (const o of g.neighbours.some(n => n.doing === 'pays') ? [] : orders) {
        if (!can(g, o)) {
            g.events.push('empty')
            continue
        }
        u.asleep = false
        if (o.type === 'go') {
            u.job = undefined
            u.lift = 0
            u.path = findPath(g, u, {x: Math.round(o.x), y: Math.round(o.y)})
        } else if (u.job !== o.type || o.type === 'sell') {
            if (o.type === 'sell') u.to = o.to
            if (o.type === 'stand') g.stand ??= {x: Math.round(o.x!), y: Math.round(o.y!), wood: false, built: 0, shelf: PLACES.map(() => false)}
            u.job = o.type
            u.lift = 0
            u.path = []
        }
    }
    u.busy = false
    if (u.path.length) walk(u)
    else if (u.job === 'make') make(g)
    else if (u.job === 'sell') sell(g)
    else if (u.job === 'stand') build(g)
    else if (u.job === 'stock') stock(g)
    else if (u.job === 'scrap') fetch(g)
    else if (u.job === 'buy') buy(g)
    else if (u.job) rest(g)
    g.neighbours.forEach((n, i) => live(g, n, HOMES[i]))
    // word gets around in the town: when there is something to buy, somebody comes
    if (g.tick % TIME.visit === 0 && hourOf(g) >= 8 && hourOf(g) < 18 && g.visitors.length < VISITORS) {
        const v: Visitor = {...TOWN, id: g.tick / TIME.visit, path: [], lift: 0, faceX: 1000, faceY: 0, cash: VISITOR_CASH, doing: 'comes', to: -1, wait: 0, been: []}
        v.to = seller(g, v, [])
        if (v.to >= 0) {
            g.visitors.push(v)
            g.events.push('visitor')
        }
    }
    g.visitors = g.visitors.filter(v => !visit(g, v))
    return g
}
