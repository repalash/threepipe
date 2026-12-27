/**
 * The rules, with no 3D in them: a field, a garage, you, and four houses. Nothing happens by itself. A computer is there
 * because you took an old television, brought it to the bench, took it apart, put a computer together and carried it
 * out. People work at home and stroll about in their free time. Who walks past your stand sees what is for sale, and buys
 * it or not. Everybody has cash of their own, and it only ever goes from one hand to another. The same orders give the same game on every machine: time is ticks (20 a second), places are whole millimetres.
 */
export const TICKS = 20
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
export interface Home {name: Name, house: Rect, /** the table beside it, where they do what they do */ table: Rect, seat: Point, /** the way they look there */ looks: Point, savings: number
    /** How long they work between two walks, and before the first one (ticks) */
    works: number, first: number
    /** How often they look at a computer before they are sure that they want it */
    sure: number
    craft: Craft}
const craft = (what: Goods, price: number, byHand: number, fast: number, most = 4, first = 1): Craft => ({what, price, byHand: byHand * TICKS, with: fast * TICKS, most, first})
const home = (name: Name, x: number, y: number, savings: number, works: number, first: number, sure: number, does: Craft, behind = false): Home => ({
    name, savings, craft: does, works: works * TICKS, first: first * TICKS, sure, house: {x, y, w: 6000, h: 5000}, table: {x: x + 3450, y: y + 5900, w: 900, h: 1400},
    seat: behind ? {x: x + 3900, y: y + 5450} : {x: x + 5000, y: y + 6600}, looks: behind ? {x: 0, y: 1000} : {x: -1000, y: 0},
})
/** Rosa writes, Omar sells apples, Kenji plays chess, Ada counts stars */
export const HOMES: Home[] = [home('Rosa', 9500, 22000, 60, 32, 14, 1, craft('book', 12, 55, 22)), home('Omar', 34000, 25500, 25, 55, 38, 1, craft('apples', 5, 24, 15, 12, 8), true), home('Kenji', 18000, 32500, 50, 28, 4, 2, craft('puzzles', 8, 38, 15)), home('Ada', 30000, 8500, 70, 36, 24, 2, craft('map', 14, 62, 25))]
/** Where one stands to buy from somebody: before their table */
const counter = (h: Home): Point => ({x: h.table.x + 450, y: h.table.y + 2300})
/** Where the path from the town comes in. Visitors bring what cash they want to spend */
export const TOWN: Point = {x: 1500, y: 31500}
export const VISITORS = 2, VISITOR_CASH = 30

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

/** What a computer is made of, in the order it goes in. All of it was in the television */
export const PIECES = ['board', 'power', 'screen', 'case'] as const
/** How long things take (ticks) */
export const TIME = {lift: 12, apart: 56, piece: 38, on: 26, pay: 22, look: 60, answer: 80, rest: 24, stand: 170, visit: 28 * TICKS, patience: 160}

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
export interface You extends Person {
    /** Building a computer until it stands outside, selling one, building the stand, bringing computers to it, or getting old televisions */
    job?: 'make' | 'sell' | 'stand' | 'stock' | 'scrap'
    /** Who it is sold to: a place in `neighbours` */
    to: number
    /** At work on the bench now */
    busy: boolean
}
export interface Neighbour extends Person {
    name: Name
    /**
     * `home`: works at the table. `strolls`: free time. Who sees the stand `comes` over and `looks`; then goes on with the
     * walk, or `waits` for you, `pays`, `fetches` the computer and `brings` it home. With cash to spare: `shops` at a neighbour's, then `buys`. `back`: on the way home
     */
    doing: 'home' | 'strolls' | 'comes' | 'looks' | 'waits' | 'pays' | 'fetches' | 'brings' | 'shops' | 'buys' | 'back'
    /** Ticks into what takes a while on the spot */
    wait: number
    /** Where the walk still goes */
    route: Point[]
    /** The place on the stand of the computer this is about, or -1 */
    spot: number
    /** Has been at the stand on this walk */
    seen: boolean
    /** How often in all */
    visits: number
    /** Owns a computer */
    has: boolean
    /** Finished pieces beside the table, and ticks of work in the next one */
    goods: number
    made: number
    /** Whose goods this one wants: a place in `neighbours` */
    to: number
    /** Went shopping last time: now a walk */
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
export type GameEvent = 'took' | 'laid' | 'apart' | 'piece' | 'on' | 'made' | 'empty' | 'sees' | 'asks' | 'sold' | 'home' | 'trade' | 'visitor' | 'wood' | 'stand' | 'shelf' | 'stored'
export type Order = {type: 'go', x: number, y: number} | {type: 'make'} | {type: 'sell', to: number} | {type: 'stand', x?: number, y?: number} | {type: 'stock'} | {type: 'scrap'}

export const createGame = (seed = 1): Game => ({
    seed,
    tick: 0, tvs: TV_SPOTS.length, scrap: SCRAP, yard: YARD.map(() => false), events: [], bench: {has: 'nothing', pieces: 0, done: 0},
    you: {x: MID.x + 2300, y: MID.y + 6200, path: [], lift: 0, busy: false, faceX: 0, faceY: 1000, cash: 0, to: 0},
    visitors: [], fromTown: 0, sales: [],
    neighbours: HOMES.map(({name, seat, looks, savings, works, first, craft: c}) => ({...seat, name, path: [], lift: 0, faceX: looks.x, faceY: looks.y, cash: savings, doing: 'home', wait: works - first, route: [], spot: -1, seen: false, visits: 0, has: false, goods: c.first, made: 0, to: -1, shopped: false})),
})

const within = (p: Point, r: Rect, by = 0) => p.x > r.x - by && p.x < r.x + r.w + by && p.y > r.y - by && p.y < r.y + r.h + by
export const isInside = (p: Point) => within(p, GARAGE)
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

const SOLID = [BENCH, HEAP, ...HOMES.flatMap(h => [h.house, h.table]), {x: WOOD.x - 350, y: WOOD.y - 1300, w: 700, h: 2600}]
const standRect = (s: Point): Rect => ({x: s.x - STAND.w / 2, y: s.y - STAND.h / 2, w: STAND.w, h: STAND.h})
/** The stand fits there: not on or right before anything, with room for people in front of it */
export function canPlace(x: number, y: number): boolean {
    const o = standRect({x, y}), room = {x: o.x - 900, y: o.y - 900, w: o.w + 1800, h: o.h + 4200}
    const others = [GARAGE, {x: GARAGE.x, y: GARAGE.y + GARAGE.h, w: GARAGE.w, h: 2900}, ...SOLID, ...HOMES.map(h => ({x: h.table.x - 600, y: h.house.y + h.house.h, w: 2900, h: 3600}))]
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

/** The shortest way over free cells, then with the corners cut that one can walk past. To the nearest free point if `to` is not free */
export function findPath(g: Game, from: Point, to: Point): Point[] {
    const things = inTheWay(g), mid = middleOf, stops = (p: Point) => fixed(p) || things(p)
    const clear = (a: Point, b: Point) => {
        const n = Math.ceil(Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2) / 100)
        for (let i = 1; i <= n; i++) if (stops({x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n})) return false
        return true
    }
    // most ways are straight
    if (!stops(to) && clear(from, to)) return [{...to}]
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
    // one ring of cells after the other: straight steps cost 10, slanted ones 14
    const rings: number[][] = [[start]]
    cost[start] = 0
    for (let c = 0; c < rings.length; c++) for (const i of rings[c] ?? []) {
        if (cost[i] !== c) continue
        if (i === end) {
            c = rings.length
            break
        }
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const n = i + dy * CELLS + dx, v = c + (dx && dy ? 14 : 10)
            if (!free[n] || v >= cost[n] || dx && dy && !(free[i + dx] && free[i + dy * CELLS])) continue
            cost[n] = v
            before[n] = i
            ;(rings[v] ??= []).push(n)
        }
    }
    const way = [stops(to) ? mid(end) : to]
    for (let i = before[end]; i >= 0 && i !== start; i = before[i]) way.unshift(mid(i))
    const out: Point[] = []
    let at = from
    for (let i = 0; i < way.length;) {
        let k = way.length - 1
        while (k > i && !clear(at, way[k])) k--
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
    if (!isAt(g, u, {x: n.x, y: n.y + 1500})) return
    face(u, n.x, n.y)
    face(n, u.x, u.y)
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

/** A few places in the neighbourhood, one after the other */
function walkAbout(g: Game): Point[] {
    const out: Point[] = []
    while (out.length < 4) {
        const p = {x: Math.round((7 + random(g) * 35) * MM), y: Math.round((9 + random(g) * 32) * MM)}
        if (!isInside(p) && !blocked(g, p)) out.push(p)
    }
    return out
}

/** Who has something to sell that `p` can pay, is at home, and has nobody else there: the one with the most of it */
function seller(g: Game, p: Person, not: number[]): number {
    let best = -1, most = 0
    g.neighbours.forEach((n, i) => {
        const {price} = HOMES[i].craft, taken = g.neighbours.some(o => o !== p && (o.doing === 'shops' || o.doing === 'buys') && o.to === i) || g.visitors.some(v => v !== p && v.doing !== 'leaves' && v.to === i)
        if (n.doing !== 'home' || !n.goods || p.cash < price || taken || not.includes(i) || n.goods * price <= most) return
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

/** Somebody who lives here */
function live(g: Game, n: Neighbour, at: Home) {
    const took = (ticks: number) => {
        if (++n.wait < ticks) return false
        n.wait = 0
        return true
    }
    if (n.doing === 'strolls') {
        const s = g.stand, spot = n.has || n.seen || !s || Math.sqrt((s.x - n.x) ** 2 + (s.y - n.y) ** 2) > SIGHT ? -1 : unclaimed(g)
        if (spot >= 0) {
            // what is that there?
            n.spot = spot
            n.path = []
            n.wait = 0
            n.doing = 'comes'
        } else if (n.path.length) walk(n, 95)
        else if (took(TIME.rest)) {
            const next = n.route.shift()
            if (next) n.path = findPath(g, n, next)
            else n.doing = 'back'
        }
        return
    }
    if (n.path.length) return walk(n, n.doing === 'comes' ? 125 : SPEED)
    const spot = n.spot < 0 ? n : placeOf(g.stand!, n.spot)
    if (n.doing === 'home') {
        // a piece now and then, while there is room beside the table
        if (n.goods < at.craft.most && ++n.made >= (n.has ? at.craft.with : at.craft.byHand)) {
            n.made = 0
            n.goods++
        }
        if (!took(at.works)) return
        // no need to save any more: something from a neighbour every other time, else a walk
        const from = n.has && !n.shopped ? seller(g, n, [g.neighbours.indexOf(n), n.to]) : -1
        n.shopped = from >= 0
        if (from >= 0) {
            n.to = from
            n.doing = 'shops'
        } else {
            n.doing = 'strolls'
            n.seen = false
            n.route = walkAbout(g)
        }
    } else if (n.doing === 'comes') {
        if (!isAt(g, n, {x: spot.x, y: spot.y + 1700})) return
        face(n, spot.x, spot.y)
        n.doing = 'looks'
        g.events.push('sees')
    } else if (n.doing === 'looks') {
        const yes = likes(n)
        if (!took(yes ? TIME.look : TIME.look + TIME.answer)) return
        n.visits++
        n.seen = true
        n.doing = yes ? 'waits' : 'strolls'
        if (yes) g.events.push('asks')
        else n.spot = -1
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
        n.doing = 'buys'
    } else if (n.doing === 'buys') {
        // the neighbour may have left: then another time
        const there = g.neighbours[n.to].doing === 'home' && g.neighbours[n.to].goods > 0
        if (there && !took(TIME.pay)) return
        if (there) trade(g, n, n.to)
        n.wait = 0
        n.doing = 'back'
    } else if (n.doing === 'brings' || n.doing === 'back') {
        if (!isAt(g, n, at.seat)) return
        face(n, n.x + at.looks.x, n.y + at.looks.y)
        if (n.carries && !lifted(n)) return
        if (n.carries === 'computer') {
            n.has = true
            g.events.push('home')
        }
        n.carries = undefined
        n.doing = 'home'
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
        if (o.type === 'go') {
            u.job = undefined
            u.lift = 0
            u.path = findPath(g, u, {x: Math.round(o.x), y: Math.round(o.y)})
        } else if (o.type === 'make' && !canMake(g)) g.events.push('empty')
        else if (o.type === 'stand' && !g.stand && o.x !== undefined && o.y !== undefined && !canPlace(o.x, o.y)) g.events.push('empty')
        else if (o.type === 'make' ? u.job !== 'make' : o.type === 'sell' ? g.neighbours[o.to]?.doing === 'waits' : o.type === 'stock' ? isOpen(g) : o.type === 'scrap' ? u.job !== 'scrap' && (canFetch(g) || !!u.carries) : g.stand ? !isOpen(g) : o.x !== undefined && o.y !== undefined) {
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
    g.neighbours.forEach((n, i) => live(g, n, HOMES[i]))
    // word gets around in the town: when there is something to buy, somebody comes
    if (g.tick % TIME.visit === 0 && g.visitors.length < VISITORS) {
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
