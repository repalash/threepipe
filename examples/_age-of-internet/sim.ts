/**
 * The rules, with no 3D in them: a field, a garage, you, and four houses. Nothing happens by itself. A computer is there
 * because you took an old television, brought it to the bench, took it apart, put a computer together and carried it
 * out. Everybody has cash of their own, and it only ever goes from one hand to another. The same orders give the same game on every machine: time is ticks (20 a second), places are whole millimetres.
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

/** What a computer costs, and a bag of apples */
export const PRICE = 40, APPLES_PRICE = 5
export type Name = 'Rosa' | 'Omar' | 'Kenji' | 'Ada'
export interface Home {name: Name, house: Rect, /** the table beside it, where they do what they do */ table: Rect, seat: Point, /** the way they look there */ looks: Point, savings: number}
const home = (name: Name, x: number, y: number, savings: number, behind = false): Home => ({
    name, savings, house: {x, y, w: 6000, h: 5000}, table: {x: x + 3450, y: y + 5900, w: 900, h: 1400},
    seat: behind ? {x: x + 3900, y: y + 5450} : {x: x + 5000, y: y + 6600}, looks: behind ? {x: 0, y: 1000} : {x: -1000, y: 0},
})
/** Rosa writes, Omar sells apples, Kenji plays chess, Ada counts stars. Who comes first here is the first to see a computer */
export const HOMES: Home[] = [home('Rosa', 9500, 22000, 60), home('Omar', 34000, 25500, 25, true), home('Kenji', 18000, 32500, 50), home('Ada', 30000, 8500, 70)]
const OMAR = 1
/** Bags of apples Omar has, and where one stands to buy them */
export const APPLES = 12
const AT_STAND: Point = {x: HOMES[OMAR].table.x + 450, y: HOMES[OMAR].table.y + 2300}

/** What a computer is made of, in the order it goes in. All of it was in the television */
export const PIECES = ['board', 'power', 'screen', 'case'] as const
/** How long things take (ticks) */
export const TIME = {lift: 12, apart: 56, piece: 38, on: 26, notice: 30, pay: 22, look: 110, between: 260}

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
    carries?: 'tv' | 'computer' | 'apples'
    /** Ticks into lifting something, or putting it down */
    lift: number
    faceX: number
    faceY: number
    cash: number
}
export interface You extends Person {
    /** Building a computer until it stands outside, or on the way to somebody to sell one */
    job?: 'make' | 'sell'
    /** Who it is sold to: a place in `neighbours` */
    to: number
    /** At work on the bench now */
    busy: boolean
}
export interface Neighbour extends Person {
    name: Name
    /**
     * `home`: busy at the table. For a computer: `comes` over, then `waits` for you, `pays`, `fetches` it and `brings` it home.
     * Without the cash for it: `looks` at it, and goes `back`. For apples: `shops`, then `buys`, and goes `back`
     */
    doing: 'home' | 'comes' | 'waits' | 'looks' | 'pays' | 'fetches' | 'brings' | 'shops' | 'buys' | 'back'
    /** Ticks into what takes a while on the spot */
    wait: number
    /** The place in the yard of the computer this is about, or -1 */
    spot: number
    /** Owns a computer */
    has: boolean
    /** Was there once without enough cash */
    looked: boolean
}
export interface Game {
    tick: number
    you: You
    neighbours: Neighbour[]
    /** Bags of apples left at Omar's stand */
    apples: number
    /** Old televisions left in the garage */
    tvs: number
    bench: Bench
    /** The places in the yard: a computer stands there, or not */
    yard: boolean[]
    events: GameEvent[]
}
export type GameEvent = 'took' | 'laid' | 'apart' | 'piece' | 'on' | 'made' | 'empty' | 'asks' | 'sold' | 'home' | 'apples'
export type Order = {type: 'go', x: number, y: number} | {type: 'make'} | {type: 'sell', to: number}

export const createGame = (): Game => ({
    tick: 0, tvs: TV_SPOTS.length, yard: YARD.map(() => false), events: [], bench: {has: 'nothing', pieces: 0, done: 0},
    you: {x: MID.x + 2300, y: MID.y + 6200, path: [], lift: 0, busy: false, faceX: 0, faceY: 1000, cash: 0, to: 0},
    apples: APPLES,
    neighbours: HOMES.map(({name, seat, looks, savings}) => ({...seat, name, path: [], lift: 0, faceX: looks.x, faceY: looks.y, cash: savings, doing: 'home', wait: 0, spot: -1, has: false, looked: false})),
})

const within = (p: Point, r: Rect, by = 0) => p.x > r.x - by && p.x < r.x + r.w + by && p.y > r.y - by && p.y < r.y + r.h + by
export const isInside = (p: Point) => within(p, GARAGE)
/** Computers that stand outside */
export const computers = (g: Game) => g.yard.filter(Boolean).length
/** Those who stand in the yard and want to buy */
export const waiting = (g: Game) => g.neighbours.filter(n => n.doing === 'waits')
/** The places in the yard with a computer that nobody stands before */
const unclaimed = (g: Game) => g.yard.findIndex((there, i) => there && !g.neighbours.some(n => n.spot === i))
/** There is a television or half a computer to go on with */
export const canMake = (g: Game) => g.tvs > 0 || g.bench.has !== 'nothing' || !!g.you.carries
/** How far the computer on the bench is, 0 to 1 */
export function progress({has, pieces, done}: Bench): number {
    const all = TIME.apart + TIME.piece * PIECES.length + TIME.on
    return has === 'nothing' ? 0 : has === 'computer' ? 1 : ((has === 'tv' ? 0 : TIME.apart + pieces * TIME.piece) + done) / all
}

// ── the way ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const SOLID = [BENCH, ...HOMES.flatMap(h => [h.house, h.table])]
/** Nobody walks through a wall, the bench, or what stands about */
function blocked(g: Game, p: Point): boolean {
    const by = 250
    if (p.x < MM || p.y < MM || p.x > (SIZE - 1) * MM || p.y > (SIZE - 1) * MM) return true
    if (within(p, GARAGE, by)) {
        const inner = {x: GARAGE.x + WALL, y: GARAGE.y + WALL, w: GARAGE.w - 2 * WALL, h: GARAGE.h - 2 * WALL}
        const inDoor = p.x > DOOR.x + by && p.x < DOOR.x + DOOR.w - by && p.y > MID.y
        if (!within(p, inner, -by) && !inDoor) return true
    }
    // so wide that there is no way between them and the wall behind them
    const near = (s: Point) => Math.abs(s.x - p.x) < 800 && Math.abs(s.y - p.y) < 1000
    return SOLID.some(o => within(p, o, by)) || TV_SPOTS.slice(0, g.tvs).some(near) || YARD.some((s, i) => g.yard[i] && near(s))
}

function clear(g: Game, a: Point, b: Point): boolean {
    const n = Math.ceil(Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2) / 100)
    for (let i = 1; i <= n; i++) if (blocked(g, {x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n})) return false
    return true
}

/** The shortest way over free cells, then with the corners cut that one can walk past. To the nearest free point if `to` is not free */
export function findPath(g: Game, from: Point, to: Point): Point[] {
    const mid = (i: number): Point => ({x: (i % CELLS + 0.5) * CELL, y: (Math.floor(i / CELLS) + 0.5) * CELL})
    const free = Array.from({length: CELLS * CELLS}, (_, i) => !blocked(g, mid(i)))
    const nearest = (p: Point) => {
        let best = 0, d = Infinity
        for (let i = 0; i < free.length; i++) {
            const m = mid(i), e = (m.x - p.x) ** 2 + (m.y - p.y) ** 2
            if (free[i] && e < d) {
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
    const way = [blocked(g, to) ? mid(end) : to]
    for (let i = before[end]; i >= 0 && i !== start; i = before[i]) way.unshift(mid(i))
    const out: Point[] = []
    let at = from
    for (let i = 0; i < way.length;) {
        let k = way.length - 1
        while (k > i && !clear(g, at, way[k])) k--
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

function walk(u: Person) {
    let left = SPEED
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

/** The next thing to do for a computer: it follows from what there is, so you can leave and come back at any time */
function make(g: Game) {
    const u = g.you, b = g.bench
    if (u.carries === 'computer') {
        const n = g.yard.indexOf(false), spot = YARD[n]
        if (!isAt(g, u, frontOf(spot))) return
        face(u, spot.x, spot.y)
        if (!lifted(u)) return
        u.carries = undefined
        u.job = undefined
        g.yard[n] = true
        g.events.push('made')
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
    if (!isAt(g, u, AT_BENCH)) return
    face(u, u.x, u.y + 1)
    if (u.carries) {
        if (!lifted(u)) return
        u.carries = undefined
        Object.assign(b, {has: 'tv', pieces: 0, done: 0})
        g.events.push('laid')
    } else if (b.has === 'computer') {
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
    const u = g.you, n = g.neighbours[u.to], spot = YARD[n.spot]
    if (!isAt(g, u, {x: spot.x, y: spot.y + 3900})) return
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

/** Somebody who lives here: busy at home, until there is something to buy */
function live(g: Game, n: Neighbour, at: Home) {
    if (n.path.length) return walk(n)
    const spot = YARD[n.spot], took = (ticks: number) => {
        if (++n.wait < ticks) return false
        n.wait = 0
        return true
    }
    if (n.doing === 'home') {
        if (!n.has) {
            const to = n.cash >= PRICE || !n.looked ? unclaimed(g) : -1
            // sees it, and a moment later gets up; who is earlier in the list gets there first
            if (to < 0) n.wait = 0
            else if (++n.wait >= TIME.notice) {
                n.wait = 0
                n.spot = to
                n.doing = 'comes'
            }
        } else if (at !== HOMES[OMAR] && n.cash >= APPLES_PRICE && g.apples && took(TIME.between)) {
            // no need to save any more: apples, when Omar is there and nobody else is
            if (g.neighbours[OMAR].doing === 'home' && !g.neighbours.some(o => o.doing === 'shops' || o.doing === 'buys')) n.doing = 'shops'
        }
    } else if (n.doing === 'comes') {
        if (!isAt(g, n, {x: spot.x, y: spot.y + 2400})) return
        face(n, spot.x, spot.y)
        n.doing = n.cash >= PRICE ? 'waits' : 'looks'
        g.events.push('asks')
    } else if (n.doing === 'looks') {
        if (!took(TIME.look)) return
        n.looked = true
        n.spot = -1
        n.doing = 'back'
    } else if (n.doing === 'fetches') {
        if (!isAt(g, n, frontOf(spot))) return
        face(n, spot.x, spot.y)
        if (!lifted(n)) return
        g.yard[n.spot] = false
        n.spot = -1
        n.carries = 'computer'
        n.doing = 'brings'
    } else if (n.doing === 'shops') {
        if (!isAt(g, n, AT_STAND)) return
        face(n, n.x, n.y - 1)
        n.doing = 'buys'
    } else if (n.doing === 'buys') {
        // Omar may have left for a computer: then another time
        if (g.neighbours[OMAR].doing !== 'home') {
            n.wait = 0
            n.doing = 'back'
            return
        }
        if (!took(TIME.pay)) return
        n.cash -= APPLES_PRICE
        g.neighbours[OMAR].cash += APPLES_PRICE
        g.apples--
        n.carries = 'apples'
        n.doing = 'back'
        g.events.push('apples')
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
    // while somebody counts out the cash, you stay
    for (const o of g.neighbours.some(n => n.doing === 'pays') ? [] : orders) {
        if (o.type === 'go') {
            u.job = undefined
            u.lift = 0
            u.path = findPath(g, u, {x: Math.round(o.x), y: Math.round(o.y)})
        } else if (o.type === 'make' && !canMake(g)) g.events.push('empty')
        else if (o.type === 'make' ? u.job !== 'make' : g.neighbours[o.to]?.doing === 'waits') {
            if (o.type === 'sell') u.to = o.to
            u.job = o.type
            u.lift = 0
            u.path = []
        }
    }
    u.busy = false
    if (u.path.length) walk(u)
    else if (u.job === 'make') make(g)
    else if (u.job === 'sell') sell(g)
    g.neighbours.forEach((n, i) => live(g, n, HOMES[i]))
    return g
}
