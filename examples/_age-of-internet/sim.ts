/**
 * The rules, with no 3D in them: a field, a garage, you, and a house where Rosa lives. Nothing happens by itself. A
 * computer is there because you took an old television, brought it to the bench, took it apart, put a computer together
 * and carried it out. Cash is there because Rosa walked over and paid with savings of her own. The same orders give the same game on every machine: time is ticks (20 a second), places are whole millimetres.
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

/** Rosa's house, and the table beside it where she writes */
export const HOUSE: Rect = {x: 9500, y: 22000, w: 6000, h: 5000}
export const TABLE: Rect = {x: 12950, y: 27900, w: 900, h: 1400}
export const SEAT: Point = {x: 14500, y: 28600}
/** What a computer costs, and what Rosa has saved */
export const PRICE = 40, SAVINGS = 60

/** What a computer is made of, in the order it goes in. All of it was in the television */
export const PIECES = ['board', 'power', 'screen', 'case'] as const
/** How long things take (ticks) */
export const TIME = {lift: 12, apart: 56, piece: 38, on: 26, notice: 30, pay: 22}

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
    carries?: 'tv' | 'computer'
    /** Ticks into lifting something, or putting it down */
    lift: number
    faceX: number
    faceY: number
    cash: number
}
export interface You extends Person {
    /** Building a computer until it stands outside, or on the way to Rosa to sell one */
    job?: 'make' | 'sell'
    /** At work on the bench now */
    busy: boolean
}
export interface Rosa extends Person {
    /** Writes on the typewriter, comes over, waits for you, pays, fetches the computer, brings it home, writes on it */
    doing: 'types' | 'comes' | 'waits' | 'pays' | 'fetches' | 'brings' | 'uses'
    /** Ticks into noticing a computer, or into paying */
    wait: number
    /** The place in the yard of the computer she wants */
    spot: number
}
export interface Game {
    tick: number
    you: You
    rosa: Rosa
    /** Old televisions left in the garage */
    tvs: number
    bench: Bench
    /** The places in the yard: a computer stands there, or not */
    yard: boolean[]
    events: GameEvent[]
}
export type GameEvent = 'took' | 'laid' | 'apart' | 'piece' | 'on' | 'made' | 'empty' | 'asks' | 'sold' | 'home'
export type Order = {type: 'go', x: number, y: number} | {type: 'make'} | {type: 'sell'}

export const createGame = (): Game => ({
    tick: 0, tvs: TV_SPOTS.length, yard: YARD.map(() => false), events: [], bench: {has: 'nothing', pieces: 0, done: 0},
    you: {x: MID.x + 2300, y: MID.y + 6200, path: [], lift: 0, busy: false, faceX: 0, faceY: 1000, cash: 0},
    rosa: {...SEAT, path: [], lift: 0, faceX: -1000, faceY: 0, cash: SAVINGS, doing: 'types', wait: 0, spot: 0},
})

const within = (p: Point, r: Rect, by = 0) => p.x > r.x - by && p.x < r.x + r.w + by && p.y > r.y - by && p.y < r.y + r.h + by
export const isInside = (p: Point) => within(p, GARAGE)
/** Computers that stand outside */
export const computers = (g: Game) => g.yard.filter(Boolean).length
/** Rosa stands there, and wants to buy */
export const canSell = (g: Game) => g.rosa.doing === 'waits'
/** There is a television or half a computer to go on with */
export const canMake = (g: Game) => g.tvs > 0 || g.bench.has !== 'nothing' || !!g.you.carries
/** How far the computer on the bench is, 0 to 1 */
export function progress({has, pieces, done}: Bench): number {
    const all = TIME.apart + TIME.piece * PIECES.length + TIME.on
    return has === 'nothing' ? 0 : has === 'computer' ? 1 : ((has === 'tv' ? 0 : TIME.apart + pieces * TIME.piece) + done) / all
}

// ── the way ──────────────────────────────────────────────────────────────────────────────────────────────────────────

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
    return [BENCH, HOUSE, TABLE].some(o => within(p, o, by)) || TV_SPOTS.slice(0, g.tvs).some(near) || YARD.some((s, i) => g.yard[i] && near(s))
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

/** You go over to Rosa, and she pays */
function sell(g: Game) {
    const u = g.you, r = g.rosa, spot = YARD[r.spot]
    if (!isAt(g, u, {x: spot.x + 1600, y: spot.y + 2300})) return
    face(u, r.x, r.y)
    face(r, u.x, u.y)
    r.doing = 'pays'
    if (++r.wait < TIME.pay) return
    r.wait = 0
    r.doing = 'fetches'
    r.cash -= PRICE
    u.cash += PRICE
    u.job = undefined
    g.events.push('sold')
}

/** Rosa writes, until she sees a computer. She has one wish, and savings of her own */
function live(g: Game) {
    const r = g.rosa, spot = YARD[r.spot]
    if (r.path.length) return walk(r)
    if (r.doing === 'types') {
        if (!computers(g) || ++r.wait < TIME.notice) return
        r.wait = 0
        r.spot = g.yard.indexOf(true)
        r.doing = 'comes'
    } else if (r.doing === 'comes') {
        if (!isAt(g, r, {x: spot.x, y: spot.y + 2400})) return
        face(r, spot.x, spot.y)
        r.doing = 'waits'
        g.events.push('asks')
    } else if (r.doing === 'fetches') {
        if (!isAt(g, r, frontOf(spot))) return
        face(r, spot.x, spot.y)
        if (!lifted(r)) return
        g.yard[r.spot] = false
        r.carries = 'computer'
        r.doing = 'brings'
    } else if (r.doing === 'brings') {
        if (!isAt(g, r, SEAT)) return
        face(r, r.x - 1, r.y)
        if (!lifted(r)) return
        r.carries = undefined
        r.doing = 'uses'
        g.events.push('home')
    }
}

/** One tick (1/20 s) */
export function step(g: Game, orders: Order[] = []): Game {
    const u = g.you
    g.tick++
    g.events = []
    // while Rosa counts out the cash, you stay
    for (const o of g.rosa.doing === 'pays' ? [] : orders) {
        if (o.type === 'go') {
            u.job = undefined
            u.lift = 0
            u.path = findPath(g, u, {x: Math.round(o.x), y: Math.round(o.y)})
        } else if (o.type === 'make' && !canMake(g)) g.events.push('empty')
        else if (u.job !== o.type && (o.type === 'make' || canSell(g))) {
            u.job = o.type
            u.lift = 0
            u.path = []
        }
    }
    u.busy = false
    if (u.path.length) walk(u)
    else if (u.job === 'make') make(g)
    else if (u.job === 'sell') sell(g)
    live(g)
    return g
}
