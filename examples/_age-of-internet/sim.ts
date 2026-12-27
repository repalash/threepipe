/**
 * The rules of the start of a match, with no 3D in them: a garage in a small city. Interns fetch scrap and pizza, the
 * garage makes computers, a courier sells them. Everybody has things of their own: companies earn, pay wages and buy,
 * people work, save and buy a computer from the shop. The same orders give the same game on every machine: time is
 * ticks (20 a second), places are whole millimetres, and the player acts only by the orders of `step`.
 */
export const TICKS = 20
/** Streets every STREET metres, three wide, with a block between them */
const STREET = 20, WIDE = 3, BLOCKS = 4
/** The map is SIZE × SIZE cells of one metre */
export const SIZE = STREET * BLOCKS + WIDE + 1
const MM = 1000
export const PEOPLE_MOST = 40

export type Res = 'parts' | 'pizza' | 'cash'
export const RESOURCES: Res[] = ['parts', 'pizza', 'cash']
export type Cost = Partial<Record<Res, number>>
export type UnitKind = 'intern' | 'courier'
export type BuildingKind = 'garage' | 'office' | 'store' | 'work' | 'oven'
export type PlaceKind = 'house' | 'shop' | 'pizzeria' | 'school' | 'news' | 'bank'
export type TechKind = 'coffee' | 'era'

interface BuildingInfo {w: number, h: number, cost: Cost, /** ticks of work of one intern */ work: number, room: number, drop: boolean, bench: boolean, sight: number}
export const BUILDINGS: Record<BuildingKind, BuildingInfo> = {
    garage: {w: 9, h: 7, cost: {}, work: 1, room: 5, drop: true, bench: true, sight: 25},
    office: {w: 5, h: 4, cost: {cash: 70}, work: 10 * TICKS, room: 5, drop: false, bench: false, sight: 5},
    store: {w: 6, h: 5, cost: {cash: 50}, work: 10 * TICKS, room: 0, drop: true, bench: false, sight: 6},
    work: {w: 7, h: 5, cost: {cash: 120}, work: 16 * TICKS, room: 0, drop: false, bench: true, sight: 6},
    oven: {w: 4, h: 4, cost: {cash: 40}, work: 8 * TICKS, room: 0, drop: false, bench: false, sight: 4},
}
export const UNITS: Record<UnitKind, {cost: Cost, time: number, speed: number, sight: number, /** computers it carries */ hands: number}> = {
    intern: {cost: {pizza: 10}, time: 3 * TICKS, speed: 165, sight: 6, hands: 1},
    courier: {cost: {pizza: 10, cash: 40}, time: 4 * TICKS, speed: 320, sight: 9, hands: 2},
}
export const TECHS: Record<TechKind, {at: BuildingKind, cost: Cost, time: number}> = {
    coffee: {at: 'garage', cost: {cash: 50}, time: 12 * TICKS},
    era: {at: 'garage', cost: {cash: 400}, time: 20 * TICKS},
}
/** People who use your computers, to have before the next era */
export const ERA_USERS = 30

/** A computer: what goes in, how long a bench takes, and how many wait on the shelf at most */
export const COMPUTER = {parts: 20, time: 9 * TICKS, shelf: 12}
/** What one carries, and how much of it an intern gathers in 1000 ticks */
const LOAD = 10
const RATE = {heap: 60, pizzeria: 130, oven: 45}
export const HEAP = {w: 4, h: 4, left: 220, room: 5}
/** What a pizza costs at the pizzeria */
export const PIZZA_PRICE = 0.5

interface PlaceInfo {
    name: string
    w: number
    h: number
    cash: number
    /** Computers it wants for itself (a shop: on its shelf, to sell on) */
    want: number
    /** What it pays you for one */
    price: number
    staff: number
    /** What its own trade brings in, every ten seconds */
    trade: number
}
export const PLACES: Record<PlaceKind, PlaceInfo> = {
    house: {name: 'House', w: 6, h: 5, cash: 25, want: 1, price: 0, staff: 0, trade: 0},
    shop: {name: 'Corner shop', w: 8, h: 6, cash: 120, want: 3, price: 40, staff: 1, trade: 3},
    pizzeria: {name: 'Pizzeria', w: 8, h: 6, cash: 70, want: 1, price: 45, staff: 1, trade: 3},
    school: {name: 'School', w: 12, h: 7, cash: 130, want: 3, price: 45, staff: 4, trade: 8},
    news: {name: 'Newspaper', w: 8, h: 7, cash: 160, want: 4, price: 50, staff: 3, trade: 9},
    bank: {name: 'Bank', w: 9, h: 8, cash: 320, want: 6, price: 65, staff: 4, trade: 16},
}
/** What people pay for a computer in the shop, and what a day of work earns them */
export const SHOP_PRICE = 60, WAGE = 12
export const INVESTOR_CASH = 80

export interface Thing {id: number, /** its first cell, and its size in cells */ x: number, y: number, w: number, h: number}
/** A heap of old televisions, radios and boards: free to take */
export interface Heap extends Thing {type: 'heap', left: number}
export interface Task {what: UnitKind | TechKind, left: number, time: number}
export interface Building extends Thing {
    type: 'building'
    kind: BuildingKind
    /** Ticks of work done, of `BUILDINGS[kind].work` */
    built: number
    done: boolean
    queue: Task[]
    /** Ticks to the next computer from its bench (0: it waits for parts) */
    bench: number
    /** Where new people go: a place (mm), and what they start on there */
    rally?: {x: number, y: number, target: number}
}
/** A house or a company of the city, with things of its own */
export interface Place extends Thing {
    type: 'place'
    kind: PlaceKind
    look: number
    /** Its name plate */
    name: string
    cash: number
    computers: number
    pizza: number
    /** You sold it something */
    customer: boolean
}
/** Somebody with a briefcase: gives cash to who finds them */
export interface Investor extends Thing {type: 'investor', found: boolean}
export interface Tree {x: number, y: number, look: number}
/** Somebody of the city */
export interface Citizen {
    id: number
    home: number
    /** Where they work (0: they look for a job) */
    work: number
    x: number
    y: number
    path: Point[]
    doing: 'home' | 'toWork' | 'work' | 'toShop' | 'toHome'
    wait: number
    cash: number
    computer: boolean
    /** The shop it is on the way to */
    shop: number
    look: number
    faceX: number
    faceY: number
}
interface Point {x: number, y: number}
export type Job = {type: 'go'} | {type: 'gather', target: number} | {type: 'build', target: number} | {type: 'deliver'} | {type: 'sell', target: number, /** on the way with computers, or with the cash */ leg: 'fetch' | 'there' | 'back'}
export interface Unit {
    id: number
    kind: UnitKind
    x: number
    y: number
    /** Points still to walk to (mm), the next one first */
    path: Point[]
    job?: Job
    /** Working on the spot now */
    busy: boolean
    /** Thousandths gathered of the next one */
    part: number
    load: number
    loadOf: 'parts' | 'pizza'
    computers: number
    cash: number
    /** What to go back to after bringing the load home */
    back?: number
    /** The heap that ran out under it: the next one is looked for near there */
    was?: Heap
    faceX: number
    faceY: number
}

export type GameEvent =
    | {type: 'brought', x: number, y: number, res: Res, n: number}
    | {type: 'made', building: Building}
    | {type: 'sold', place: Place, n: number, cash: number}
    | {type: 'user', place: Place}
    | {type: 'found', x: number, y: number, cash: number}
    | {type: 'hired', unit: Unit}
    | {type: 'placed' | 'finished', building: Building}
    | {type: 'learned', what: TechKind}
    | {type: 'told', text: string}
    | {type: 'refused', why: string}

export type Order =
    | {type: 'go', ids: number[], x: number, y: number}
    | {type: 'work', ids: number[], target: number}
    | {type: 'build', ids: number[], kind: BuildingKind, x: number, y: number}
    | {type: 'train', at: number, what: UnitKind | TechKind}
    | {type: 'cancel', at: number}
    | {type: 'rally', at: number, x: number, y: number, target: number}

export interface Game {
    tick: number
    nextId: number
    era: 1 | 2
    stock: Record<Res, number>
    /** Finished computers on your shelf */
    computers: number
    units: Unit[]
    citizens: Citizen[]
    buildings: Building[]
    heaps: Heap[]
    places: Place[]
    investors: Investor[]
    trees: Tree[]
    /** 1: somebody of yours was near, by cell */
    seen: Uint8Array
    /** Counts the changes of `seen` */
    seenCount: number
    /** 1: nobody walks there, by cell */
    solid: Uint8Array
    /** 1: a street, by cell */
    road: Uint8Array
    learned: Set<TechKind>
    events: GameEvent[]
}

const cell = (mm: number) => Math.floor(mm / MM)
const at = (x: number, y: number) => y * SIZE + x
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE
const length = (x: number, y: number) => Math.floor(Math.sqrt(x * x + y * y))
/** Cells from a cell to the nearest cell of a thing */
const gap = (t: Thing, x: number, y: number) => Math.max(t.x - x, x - (t.x + t.w - 1), t.y - y, y - (t.y + t.h - 1), 0)
export const middleOf = (t: Thing) => ({x: (t.x + t.w / 2) * MM, y: (t.y + t.h / 2) * MM})

function random(seed: number) {
    let a = seed >>> 0
    return () => {
        a = a + 0x6D2B79F5 >>> 0
        let t = Math.imul(a ^ a >>> 15, 1 | a)
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}

// ── the map ──────────────────────────────────────────────────────────────────────────────────────────────────────────

function fill(g: Game, t: Thing, v: 0 | 1) {
    for (let y = t.y; y < t.y + t.h; y++) for (let x = t.x; x < t.x + t.w; x++) if (inside(x, y)) g.solid[at(x, y)] = v
}

/** Nothing stands on the cells, nor within `margin` of them, and no street runs there */
function free(g: Game, x: number, y: number, w: number, h: number, margin: number): boolean {
    for (let j = y - margin; j < y + h + margin; j++) for (let i = x - margin; i < x + w + margin; i++) {
        if (!inside(i, j) || g.solid[at(i, j)]) return false
        if (g.road[at(i, j)] && i >= x && i < x + w && j >= y && j < y + h) return false
    }
    return true
}

const NAMES = ['Miller', 'Okafor', 'Rossi', 'Chen', 'Garcia', 'Novak', 'Haddad', 'Silva', 'Larsen', 'Patel', 'Kim', 'Dubois', 'Mbeki', 'Ivanov', 'Tanaka', 'Walsh', 'Moreau', 'Costa', 'Fischer', 'Ali']
type Block = 'homes' | 'shops' | 'school' | 'news' | 'bank' | 'scrap' | 'park' | 'lot'

export function createGame(seed = 1): Game {
    const g: Game = {
        tick: 0, nextId: 1, era: 1, stock: {parts: 20, pizza: 10, cash: 60}, computers: 0, units: [], citizens: [], buildings: [], heaps: [], places: [],
        investors: [], trees: [], seen: new Uint8Array(SIZE * SIZE), seenCount: 0, solid: new Uint8Array(SIZE * SIZE), road: new Uint8Array(SIZE * SIZE),
        learned: new Set(), events: [],
    }
    const rand = random(seed)
    const shuffle = <T>(a: T[]) => {
        for (let i = a.length - 1; i > 0; i--) {
            const k = Math.floor(rand() * (i + 1))
            ;[a[i], a[k]] = [a[k], a[i]]
        }
        return a
    }
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (x % STREET < WIDE || y % STREET < WIDE) g.road[at(x, y)] = 1

    // the garage has a block of its own; what one needs first is always next door
    const hx = 1 + Math.floor(rand() * 2), hy = 1 + Math.floor(rand() * 2), plan = new Map<string, Block>()
    const beside = shuffle<Block>(['shops', 'scrap', 'homes', 'lot'])
    ;[[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy], i) => plan.set(`${hx + dx},${hy + dy}`, beside[i]))
    const rest = shuffle<Block>(['homes', 'homes', 'homes', 'shops', 'school', 'news', 'bank', 'scrap', 'park', 'park', 'lot'])
    const place = (kind: PlaceKind, x: number, y: number, variant = 0) => {
        const {name, w, h, cash} = PLACES[kind]
        const p: Place = {type: 'place', id: g.nextId++, kind, look: variant, name, x, y, w, h, cash, computers: 0, pizza: kind === 'pizzeria' ? 30 : 0, customer: false}
        g.places.push(p)
        fill(g, p, 1)
        return p
    }
    let house = 0
    const names = shuffle([...NAMES])
    for (let j = 0; j < BLOCKS; j++) for (let i = 0; i < BLOCKS; i++) {
        const x = i * STREET + WIDE, y = j * STREET + WIDE
        if (i === hx && j === hy) {
            const b = addBuilding(g, 'garage', x + 1, y + 1)
            b.done = true
            b.built = BUILDINGS.garage.work
            continue
        }
        const block = plan.get(`${i},${j}`) ?? rest.pop()!
        if (block === 'homes') {
            for (const [dx, dy] of [[1, 2], [10, 2], [1, 10], [10, 10]]) {
                const p = place('house', x + dx, y + dy, house % 3)
                p.name = `The ${names[house % names.length]} house`
                p.cash += Math.floor(rand() * 20)
                house++
            }
        } else if (block === 'shops') {
            place('shop', x, y + 4)
            place('pizzeria', x + 9, y + 4)
        } else if (block === 'school') place('school', x + 2, y + 4)
        else if (block === 'news') place('news', x + 4, y + 4)
        else if (block === 'bank') place('bank', x + 4, y + 3)
        else if (block === 'scrap') {
            for (const [dx, dy] of [[1, 1], [11, 1], [6, 6], [1, 11], [11, 11]]) {
                const h: Heap = {type: 'heap', id: g.nextId++, x: x + dx + Math.floor(rand() * 2), y: y + dy + Math.floor(rand() * 2), w: HEAP.w, h: HEAP.h, left: HEAP.left}
                g.heaps.push(h)
                fill(g, h, 1)
            }
        } else if (block === 'park') g.investors.push({type: 'investor', id: g.nextId++, x: x + 6 + Math.floor(rand() * 5), y: y + 6 + Math.floor(rand() * 5), w: 1, h: 1, found: false})
        // trees where nothing else is; an empty lot keeps its middle free to build on
        for (let k = 0, n = block === 'park' ? 20 : block === 'scrap' ? 3 : 6; k < n; k++) {
            const tx = x + Math.floor(rand() * 17), ty = y + Math.floor(rand() * 17)
            if (block === 'lot' && tx > x + 1 && tx < x + 15 && ty > y + 1 && ty < y + 15) continue
            // never before a door
            if (!free(g, tx, ty, 1, 1, 1) || g.places.some(p => tx >= p.x - 1 && tx <= p.x + p.w && ty >= p.y + p.h && ty < p.y + p.h + 3) || g.investors.some(o => Math.abs(o.x - tx) < 2 && Math.abs(o.y - ty) < 2)) continue
            g.trees.push({x: tx, y: ty, look: block === 'park' && k % 2 ? 0 : 1})
            g.solid[at(tx, ty)] = 1
        }
    }
    // two people in every house: one with a job while there are jobs, one without
    const jobs = shuffle(g.places.flatMap(p => Array.from({length: PLACES[p.kind].staff}, () => p.id))), houses = shuffle(g.places.filter(p => p.kind === 'house'))
    houses.forEach((h, i) => [jobs[i] ?? 0, 0].forEach((job, k) => {
        const d = doorOf(h)
        g.citizens.push({id: g.nextId++, home: h.id, work: job, x: d.x, y: d.y, path: [], doing: 'home', wait: 30 + (i * 53 + k * 97) % 260, cash: 0, computer: false, shop: 0, look: (i + k) % 3, faceX: 0, faceY: 1000})
    }))
    const garage = g.buildings[0], front = {x: garage.x + 1, y: garage.y + garage.h + 1}
    for (let i = 0; i < 3; i++) addUnit(g, 'intern', (front.x + i * 1.7) * MM | 0, front.y * MM)
    addUnit(g, 'courier', (front.x + 6.2) * MM | 0, front.y * MM)
    look(g)
    return g
}

/** The point in front of a place where people go in and out (mm) */
export const doorOf = (t: Thing) => ({x: (t.x + (t.w >> 1)) * MM + MM / 2, y: (t.y + t.h) * MM + MM / 2})

function addBuilding(g: Game, kind: BuildingKind, x: number, y: number): Building {
    const {w, h} = BUILDINGS[kind]
    const b: Building = {type: 'building', id: g.nextId++, kind, x, y, w, h, built: 0, done: false, queue: [], bench: 0}
    g.buildings.push(b)
    fill(g, b, 1)
    return b
}

function addUnit(g: Game, kind: UnitKind, x: number, y: number): Unit {
    const u: Unit = {id: g.nextId++, kind, x, y, path: [], busy: false, part: 0, load: 0, loadOf: 'parts', computers: 0, cash: 0, faceX: 0, faceY: 1000}
    g.units.push(u)
    return u
}

function see(g: Game, cx: number, cy: number, r: number) {
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
        if (!inside(x, y) || g.seen[at(x, y)] || (x - cx) ** 2 + (y - cy) ** 2 > r * r + r) continue
        g.seen[at(x, y)] = 1
        g.seenCount++
    }
}

/** What is around everybody of yours is seen from now on */
function look(g: Game) {
    for (const u of g.units) see(g, cell(u.x), cell(u.y), UNITS[u.kind].sight)
    for (const b of g.buildings) if (b.done) see(g, b.x + (b.w >> 1), b.y + (b.h >> 1), BUILDINGS[b.kind].sight)
    for (const i of g.investors) {
        if (i.found || !g.units.some(u => gap(i, cell(u.x), cell(u.y)) <= 2)) continue
        i.found = true
        g.stock.cash += INVESTOR_CASH
        g.events.push({type: 'found', x: i.x * MM, y: i.y * MM, cash: INVESTOR_CASH})
    }
}
export const isSeen = (g: Game, t: Thing) => {
    for (let y = t.y; y < t.y + t.h; y++) for (let x = t.x; x < t.x + t.w; x++) if (g.seen[at(x, y)]) return true
    return false
}

// ── the way ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The straight line between two cells crosses nothing solid (and cuts no corner) */
function clear(g: Game, ax: number, ay: number, bx: number, by: number): boolean {
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 3
    for (let i = 1; i <= n; i++) {
        const x = ax + (bx - ax) * i / n, y = ay + (by - ay) * i / n
        for (const [dx, dy] of [[0.34, 0.34], [-0.34, 0.34], [0.34, -0.34], [-0.34, -0.34]]) {
            const cx = Math.floor(x + 0.5 + dx), cy = Math.floor(y + 0.5 + dy)
            if (!inside(cx, cy) || g.solid[at(cx, cy)] && !(cx === ax && cy === ay)) return false
        }
    }
    return true
}

const cost = new Int32Array(SIZE * SIZE), from = new Int32Array(SIZE * SIZE)

/**
 * A* over the cells to the first one that is an end. Around houses and fields, never between two that touch at a
 * corner. When there is no way it leads to the nearest cell it can reach.
 */
function findPath(g: Game, x: number, y: number, isEnd: (x: number, y: number) => boolean, guess: (x: number, y: number) => number): {x: number, y: number}[] | undefined {
    cost.fill(-1)
    const heap: [number, number][] = []
    const push = (f: number, c: number) => {
        let i = heap.length
        heap.push([f, c])
        while (i && heap[(i - 1) >> 1][0] > heap[i][0]) {
            const p = (i - 1) >> 1
            ;[heap[p], heap[i]] = [heap[i], heap[p]]
            i = p
        }
    }
    const pop = () => {
        const top = heap[0], last = heap.pop()!
        if (heap.length) {
            heap[0] = last
            for (let i = 0; ;) {
                let k = i * 2 + 1
                if (k >= heap.length) break
                if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++
                if (heap[k][0] >= heap[i][0]) break
                ;[heap[k], heap[i]] = [heap[i], heap[k]]
                i = k
            }
        }
        return top
    }
    const start = at(x, y)
    cost[start] = 0
    from[start] = -1
    push(guess(x, y) * 10, start)
    let best = start, bestGuess = guess(x, y), end = -1
    while (heap.length) {
        const [f, c] = pop(), cx = c % SIZE, cy = (c - cx) / SIZE, far = guess(cx, cy)
        if (f > cost[c] + far * 10) continue
        if (far < bestGuess) {
            bestGuess = far
            best = c
        }
        if (isEnd(cx, cy)) {
            end = c
            break
        }
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue
            const nx = cx + dx, ny = cy + dy
            if (!inside(nx, ny) || g.solid[at(nx, ny)] || dx && dy && (g.solid[at(nx, cy)] || g.solid[at(cx, ny)])) continue
            const n = at(nx, ny), pace = g.road[n] ? 10 : 13, v = cost[c] + (dx && dy ? Math.round(pace * 1.4) : pace)
            if (cost[n] >= 0 && cost[n] <= v) continue
            cost[n] = v
            from[n] = c
            push(v + guess(nx, ny) * 10, n)
        }
    }
    if (end < 0) end = best
    if (end === start) return isEnd(x, y) ? [] : undefined
    const cells: number[] = []
    for (let c = end; c !== -1; c = from[c]) cells.push(c)
    cells.reverse()
    // straight where it can be
    const out: Point[] = []
    for (let i = 0; i < cells.length - 1;) {
        let k = cells.length - 1
        const ax = cells[i] % SIZE, ay = (cells[i] - ax) / SIZE
        while (k > i + 1 && !clear(g, ax, ay, cells[k] % SIZE, Math.floor(cells[k] / SIZE))) k--
        const bx = cells[k] % SIZE
        out.push({x: bx * MM + MM / 2, y: (cells[k] - bx) / SIZE * MM + MM / 2})
        i = k
    }
    return out
}

const far = (dx: number, dy: number) => Math.max(Math.abs(dx), Math.abs(dy)) + Math.min(Math.abs(dx), Math.abs(dy)) * 0.4

function goTo(g: Game, u: {x: number, y: number, path: Point[]}, x: number, y: number): boolean {
    const cx = Math.max(0, Math.min(SIZE - 1, cell(x))), cy = Math.max(0, Math.min(SIZE - 1, cell(y)))
    const path = findPath(g, cell(u.x), cell(u.y), (i, j) => i === cx && j === cy, (i, j) => far(i - cx, j - cy))
    u.path = path ?? []
    return !!path
}

/** To a cell beside a thing that nobody else works on */
function goBeside(g: Game, u: Unit, t: Thing): boolean {
    const taken = new Set(g.units.filter(o => o !== u && o.kind === 'intern' && o.job).map(o => {
        const p = o.path[o.path.length - 1] ?? o
        return at(cell(p.x), cell(p.y))
    }))
    const end = (x: number, y: number) => gap(t, x, y) === 1 && !taken.has(at(x, y))
    const guess = (x: number, y: number) => {
        const dx = Math.max(t.x - x, x - (t.x + t.w - 1), 0), dy = Math.max(t.y - y, y - (t.y + t.h - 1), 0)
        return Math.max(0, far(dx, dy) - 1)
    }
    const path = findPath(g, cell(u.x), cell(u.y), end, guess)
    u.path = path ?? []
    return !!path
}

// ── orders ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export const canPay = (g: Game, c: Cost) => RESOURCES.every(r => g.stock[r] >= (c[r] ?? 0))
const pay = (g: Game, c: Cost, sign = -1) => RESOURCES.forEach(r => {
    g.stock[r] += sign * (c[r] ?? 0)
})
export const room = (g: Game) => Math.min(PEOPLE_MOST, g.buildings.reduce((n, b) => n + (b.done ? BUILDINGS[b.kind].room : 0), 0))
/** Your people, with those about to start */
export const people = (g: Game) => g.units.length + g.buildings.reduce((n, b) => n + b.queue.filter(t => t.what in UNITS).length, 0)
export const placeOf = (g: Game, id: number) => g.places.find(p => p.id === id)
export const homePeople = (g: Game, p: Place) => g.citizens.filter(c => c.home === p.id)
export const staffOf = (g: Game, p: Place) => g.citizens.filter(c => c.work === p.id)
/** People without a job in the houses you know */
export const jobless = (g: Game) => g.citizens.filter(c => !c.work && isSeen(g, placeOf(g, c.home)!))
/** How many people use your computers: one for each in a company, everybody at home */
export const users = (g: Game) => g.places.reduce((n, p) => n + (p.kind === 'shop' ? 0 : p.kind === 'house' ? p.computers ? Math.max(1, homePeople(g, p).length) : 0 : p.computers), 0)
/** Computers a place would take now, and has the cash for */
export const wants = (p: Place) => p.kind === 'house' ? 0 : Math.max(0, PLACES[p.kind].want - p.computers)
export const affords = (p: Place) => Math.min(wants(p), Math.floor(p.cash / PLACES[p.kind].price))
const thing = (g: Game, id: number): Heap | Building | Place | undefined => g.heaps.find(n => n.id === id) ?? g.buildings.find(b => b.id === id) ?? placeOf(g, id)
/** Where interns fetch something: heaps, pizzerias, an oven of yours */
type Source = Heap | Building | Place
const isSource = (t: Source) => t.type === 'heap' || t.kind === 'pizzeria' || t.kind === 'oven'
const roomAt = (t: Source) => t.type === 'heap' ? HEAP.room : t.type === 'building' ? 1 : 4
export const workersOn = (g: Game, id: number) => g.units.filter(u => u.job?.type === 'gather' && u.job.target === id || u.job?.type === 'deliver' && u.back === id).length

/** A building may stand there: on seen, free land beside the streets, with a way around it */
export function canPlace(g: Game, kind: BuildingKind, x: number, y: number): boolean {
    const {w, h} = BUILDINGS[kind]
    if (!free(g, x, y, w, h, 1)) return false
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (!g.seen[at(i, j)]) return false
    // not before somebody's door
    return ![...g.places, ...g.buildings].some(t => {
        const d = doorOf(t), dx = cell(d.x), dy = cell(d.y)
        return dx >= x - 1 && dx <= x + w && dy >= y - 1 && dy <= y + h
    })
}

function gather(g: Game, u: Unit, target: Source): boolean {
    if (g.units.filter(o => o !== u && (o.job?.type === 'gather' && o.job.target === target.id || o.job?.type === 'deliver' && o.back === target.id)).length >= roomAt(target)) {
        const other = nextTo(g, target)
        return other ? gather(g, u, other) : false
    }
    u.job = {type: 'gather', target: target.id}
    u.back = target.id
    u.busy = false
    return goBeside(g, u, target)
}

/** Another one of the same, near, with room */
function nextTo(g: Game, was: Source): Source | undefined {
    const spots: Source[] = was.type === 'heap' ? g.heaps.filter(n => isSeen(g, n)) : was.type === 'building' ? g.buildings.filter(b => b.kind === 'oven' && b.done) : g.places.filter(p => p.kind === 'pizzeria' && isSeen(g, p))
    const open = spots.filter(s => s !== was && workersOn(g, s.id) < roomAt(s))
    const d = (s: Thing) => length(middleOf(s).x - middleOf(was).x, middleOf(s).y - middleOf(was).y)
    const best = open.reduce<Source | undefined>((a, b) => !a || d(b) < d(a) ? b : a, undefined)
    return best && d(best) < (was.type === 'heap' ? 60 : 30) * MM ? best : undefined
}

function go(g: Game, u: Unit, x: number, y: number) {
    u.job = {type: 'go'}
    u.busy = false
    goTo(g, u, x, y)
}

/** To the nearest door of yours where things are brought and fetched */
function goHome(g: Game, u: Unit): boolean {
    const homes = g.buildings.filter(b => b.done && BUILDINGS[b.kind].drop)
    const d = (b: Building) => gap(b, cell(u.x), cell(u.y))
    u.busy = false
    return goBeside(g, u, homes.reduce((a, b) => d(b) < d(a) ? b : a))
}

function sell(g: Game, u: Unit, p: Place) {
    u.load = 0
    u.back = undefined
    u.job = {type: 'sell', target: p.id, leg: u.computers ? 'there' : 'fetch'}
    u.busy = false
    if (u.computers) goBeside(g, u, p)
    else goHome(g, u)
}

/** What a tap on something means for one of your people */
function work(g: Game, u: Unit, t: Heap | Building | Place) {
    const refuse = (why: string) => void g.events.push({type: 'refused', why})
    if (t.type === 'place' && t.kind === 'house') return refuse('People buy their computers in the shop')
    if (t.type === 'place' && (t.kind !== 'pizzeria' || u.kind === 'courier')) return sell(g, u, t)
    if (u.kind !== 'intern') return go(g, u, doorOf(t).x, doorOf(t).y)
    if (t.type === 'building' && !t.done) {
        u.job = {type: 'build', target: t.id}
        u.busy = false
        goBeside(g, u, t)
    } else if (!isSource(t)) {
        if (u.load && t.type === 'building' && BUILDINGS[t.kind].drop) {
            u.job = {type: 'deliver'}
            goHome(g, u)
        } else go(g, u, doorOf(t).x, doorOf(t).y)
    } else {
        // something else in hand is left behind
        const res = t.type === 'heap' ? 'parts' : 'pizza'
        if (u.loadOf !== res) u.load = 0
        u.loadOf = res
        if (!gather(g, u, t)) refuse('There is no room for more there')
    }
}

/** The nearest free cell beside a building, for somebody who stands where its walls go (mm) */
function stepAside(g: Game, b: Building, u: Point): Point {
    let best = {x: u.x, y: u.y}, d = Infinity
    for (let y = b.y - 1; y <= b.y + b.h; y++) for (let x = b.x - 1; x <= b.x + b.w; x++) {
        const px = x * MM + MM / 2, py = y * MM + MM / 2, e = length(px - u.x, py - u.y)
        if (inside(x, y) && !g.solid[at(x, y)] && e < d) {
            d = e
            best = {x: px, y: py}
        }
    }
    return best
}

function order(g: Game, o: Order) {
    const refuse = (why: string) => void g.events.push({type: 'refused', why})
    const short = (c: Cost) => refuse(`Not enough ${RESOURCES.find(r => g.stock[r] < (c[r] ?? 0))}`)
    if (o.type === 'train') {
        const b = g.buildings.find(q => q.id === o.at)
        if (!b?.done) return
        const unit = o.what in UNITS ? UNITS[o.what as UnitKind] : undefined, tech = unit ? undefined : TECHS[o.what as TechKind], c = (unit ?? tech!).cost
        if (unit && b.kind !== 'garage' || tech && tech.at !== b.kind) return
        if (tech && (g.learned.has(o.what as TechKind) || g.buildings.some(q => q.queue.some(t => t.what === o.what)))) return
        if (o.what === 'era' && users(g) < ERA_USERS) return refuse(`${ERA_USERS} people have to use your computers first. Now it is ${users(g)}`)
        if (unit && people(g) >= room(g)) return refuse(room(g) >= PEOPLE_MOST ? 'The company is full' : 'No room for more people. Build an office')
        if (unit && jobless(g).length <= people(g) - g.units.length) return refuse('Nobody you know looks for a job. Find more houses')
        if (!canPay(g, c)) return short(c)
        if (b.queue.length >= 5) return refuse('Five at a time')
        pay(g, c)
        const time = (unit ?? tech!).time
        b.queue.push({what: o.what, left: time, time})
        return
    }
    if (o.type === 'cancel') {
        const b = g.buildings.find(q => q.id === o.at), t = b?.queue.pop()
        if (t) pay(g, t.what in UNITS ? UNITS[t.what as UnitKind].cost : TECHS[t.what as TechKind].cost, 1)
        return
    }
    if (o.type === 'rally') {
        const b = g.buildings.find(q => q.id === o.at)
        if (b) b.rally = {x: o.x, y: o.y, target: o.target}
        return
    }
    const units = o.ids.map(id => g.units.find(u => u.id === id)).filter((u): u is Unit => !!u)
    if (o.type === 'go') {
        // places around the point, so that a group doesn't stand on one spot
        units.forEach((u, i) => {
            const ring = i ? Math.ceil(i / 6) * 1300 : 0, a = i * 1.047
            go(g, u, o.x + Math.round(Math.cos(a) * ring), o.y + Math.round(Math.sin(a) * ring))
        })
    } else if (o.type === 'work') {
        const t = thing(g, o.target)
        if (t) units.forEach(u => work(g, u, t))
    } else {
        const interns = units.filter(u => u.kind === 'intern'), c = BUILDINGS[o.kind].cost
        if (!interns.length) return
        if (!canPay(g, c)) return short(c)
        if (!canPlace(g, o.kind, o.x, o.y)) return refuse('It does not fit there')
        pay(g, c)
        const b = addBuilding(g, o.kind, o.x, o.y)
        g.events.push({type: 'placed', building: b})
        for (const u of [...g.units, ...g.citizens]) {
            if (gap(b, cell(u.x), cell(u.y)) === 0) {
                // stood where the walls go: aside first, then on with it
                const aside = stepAside(g, b, u)
                if ('kind' in u) {
                    u.path = [aside]
                    u.busy = false
                } else Object.assign(u, aside)
            }
            const last = u.path[u.path.length - 1]
            if (last && gap(b, cell(u.x), cell(u.y)) > 0) goTo(g, u, last.x, last.y)
        }
        interns.forEach(u => work(g, u, b))
    }
}

// ── a tick ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Walks on; true when it is there */
function walk(u: Unit | Citizen, speed: number): boolean {
    let left = speed
    while (u.path.length && left > 0) {
        const p = u.path[0], dx = p.x - u.x, dy = p.y - u.y, d = length(dx, dy)
        if (d <= left) {
            u.x = p.x
            u.y = p.y
            u.path.shift()
            left -= d
        } else {
            u.x += Math.trunc(dx * left / d)
            u.y += Math.trunc(dy * left / d)
            left = 0
        }
        if (d) {
            u.faceX = Math.trunc(dx * 1000 / d)
            u.faceY = Math.trunc(dy * 1000 / d)
        }
    }
    return !u.path.length
}
const face = (u: Unit, t: Thing) => {
    const m = middleOf(t), dx = m.x - u.x, dy = m.y - u.y, d = length(dx, dy) || 1
    u.faceX = Math.trunc(dx * 1000 / d)
    u.faceY = Math.trunc(dy * 1000 / d)
}

/** The next customer you know who wants a computer and can pay for it, the nearest first */
function nextCustomer(g: Game, u: Unit, not = 0): Place | undefined {
    const open = g.places.filter(p => p.id !== not && isSeen(g, p) && affords(p) > 0 && !g.units.some(o => o !== u && o.job?.type === 'sell' && o.job.target === p.id && o.job.leg !== 'back'))
    const d = (p: Place) => gap(p, cell(u.x), cell(u.y))
    return open.reduce<Place | undefined>((a, b) => !a || d(b) < d(a) ? b : a, undefined)
}

function selling(g: Game, u: Unit, job: Job & {type: 'sell'}) {
    const p = placeOf(g, job.target)!
    if (job.leg === 'there') {
        face(u, p)
        const n = Math.min(u.computers, affords(p)), cash = n * PLACES[p.kind].price
        if (n) {
            p.cash -= cash
            p.computers += n
            u.computers -= n
            u.cash += cash
            if (!p.customer && p.kind === 'news') {
                // the paper knows everybody: the companies of the city are on your map
                for (const o of g.places) if (o.kind !== 'house') see(g, o.x + (o.w >> 1), o.y + (o.h >> 1), 8)
                g.events.push({type: 'told', text: 'The newspaper showed you every company in the city'})
            }
            p.customer = true
            g.events.push({type: 'sold', place: p, n, cash})
            if (p.kind !== 'shop') g.events.push({type: 'user', place: p})
        }
        // some left: on to somebody else with them, else home with the cash
        const other = u.computers ? nextCustomer(g, u, p.id) : undefined
        if (other) {
            job.target = other.id
            return void goBeside(g, u, other)
        }
        job.leg = 'back'
        return void goHome(g, u)
    }
    if (job.leg === 'back') {
        if (u.cash) {
            g.stock.cash += u.cash
            g.events.push({type: 'brought', x: u.x, y: u.y, res: 'cash', n: u.cash})
            u.cash = 0
        }
        g.computers += u.computers
        u.computers = 0
        job.leg = 'fetch'
    }
    // at the shelf: waits for a computer and for somebody who wants it. The one it was sent to comes first
    if ((g.tick + u.id) % 10) return
    const to = affords(p) > 0 ? p : u.kind === 'courier' || wants(p) === 0 ? nextCustomer(g, u) : undefined
    if (!g.computers || !to) return
    const n = Math.min(UNITS[u.kind].hands, g.computers, Math.max(1, affords(to)))
    g.computers -= n
    u.computers = n
    job.target = to.id
    job.leg = 'there'
    goBeside(g, u, to)
}

function act(g: Game, u: Unit) {
    let speed = UNITS[u.kind].speed
    if (g.learned.has('coffee')) speed = Math.floor(speed * 1.15)
    if (!walk(u, speed) || !u.job) return
    const job = u.job
    if (job.type === 'go') {
        u.job = undefined
    } else if (job.type === 'sell') selling(g, u, job)
    else if (job.type === 'deliver') {
        if (u.load) {
            g.stock[u.loadOf] += u.load
            g.events.push({type: 'brought', x: u.x, y: u.y, res: u.loadOf, n: u.load})
            u.load = 0
        }
        const back = u.back === undefined ? undefined : thing(g, u.back)
        u.job = undefined
        if (back && isSource(back)) gather(g, u, back)
        else if (u.back !== undefined) again(g, u)
    } else if (job.type === 'gather') {
        const t = thing(g, job.target)
        if (!t || !isSource(t)) {
            if (!u.load) return void again(g, u)
            u.job = {type: 'deliver'}
            return void goHome(g, u)
        }
        face(u, t)
        if (gap(t, cell(u.x), cell(u.y)) > 1) return void gather(g, u, t)
        if (t.type === 'place' && !u.load) {
            // a pizzeria is a company like the others: it wants to be paid, before it bakes
            const price = LOAD * PIZZA_PRICE
            if (g.stock.cash < price || t.pizza < LOAD) {
                if (u.busy && g.stock.cash < price) g.events.push({type: 'refused', why: 'No cash for pizza'})
                u.busy = false
                return
            }
            if (!u.busy || !u.part) {
                g.stock.cash -= price
                t.cash += price
                t.pizza -= LOAD
            }
        }
        u.busy = true
        let rate = t.type === 'heap' ? RATE.heap : t.type === 'building' ? RATE.oven : RATE.pizzeria
        if (g.learned.has('coffee')) rate = Math.floor(rate * 1.15)
        u.part += rate
        while (u.part >= 1000 && u.load < LOAD) {
            u.part -= 1000
            u.load++
            if (t.type === 'heap' && --t.left <= 0) {
                g.heaps.splice(g.heaps.indexOf(t), 1)
                fill(g, t, 0)
                for (const o of g.units) if (o.back === t.id) o.was = t
                if (!g.heaps.some(h => isSeen(g, h))) g.events.push({type: 'told', text: 'No scrap left that you know of. Send the courier to find another yard'})
                break
            }
        }
        if (u.load >= LOAD || !thing(g, job.target)) {
            u.part = 0
            u.job = {type: 'deliver'}
            goHome(g, u)
        }
    } else {
        const b = g.buildings.find(q => q.id === job.target)
        if (!b || b.done) return next(g, u, b)
        face(u, b)
        if (gap(b, cell(u.x), cell(u.y)) > 1) return void work(g, u, b)
        u.busy = true
        // the second and third pair of hands help less than the first
        const hands = g.units.filter(o => o.busy && o.job?.type === 'build' && o.job.target === b.id).length
        b.built += hands > 1 ? Math.round((hands + 2) / 3 / hands * 1000) / 1000 : 1
        if (b.built >= BUILDINGS[b.kind].work) {
            b.built = BUILDINGS[b.kind].work
            b.done = true
            g.events.push({type: 'finished', building: b})
            look(g)
        }
    }
}

function again(g: Game, u: Unit) {
    const t = u.was && nextTo(g, u.was)
    u.job = undefined
    u.busy = false
    u.back = undefined
    if (t) gather(g, u, t)
}

/** After a building: the next site near, else the work the building is for, else nothing */
function next(g: Game, u: Unit, b?: Building) {
    u.busy = false
    u.job = undefined
    const site = g.buildings.find(q => !q.done && gap(q, cell(u.x), cell(u.y)) < 14)
    if (site) return work(g, u, site)
    if (b?.kind === 'oven' && !workersOn(g, b.id)) return work(g, u, b)
    if (b?.kind === 'store') {
        const d = (n: Heap) => gap(n, b.x + 3, b.y + 2)
        const spot = g.heaps.filter(n => d(n) < 14 && isSeen(g, n) && workersOn(g, n.id) < HEAP.room).sort((p, q) => d(p) - d(q))[0]
        if (spot) work(g, u, spot)
    }
}

function runBuilding(g: Game, b: Building) {
    if (!b.done) return
    if (BUILDINGS[b.kind].bench) {
        // a bench makes computers by itself, while there are parts and a free place on the shelf
        if (b.bench > 0 && --b.bench === 0) {
            g.computers++
            g.events.push({type: 'made', building: b})
        }
        if (!b.bench && g.stock.parts >= COMPUTER.parts && g.computers < COMPUTER.shelf) {
            g.stock.parts -= COMPUTER.parts
            b.bench = COMPUTER.time
        }
    }
    const t = b.queue[0]
    if (!t || --t.left > 0) return
    b.queue.shift()
    if (t.what in TECHS) {
        g.learned.add(t.what as TechKind)
        if (t.what === 'era') g.era = 2
        g.events.push({type: 'learned', what: t.what as TechKind})
        return
    }
    // somebody without a job comes out of the nearest house and walks over
    const door = doorOf(b), d = (c: Citizen) => length(placeOf(g, c.home)!.x * MM - door.x, placeOf(g, c.home)!.y * MM - door.y)
    const c = jobless(g).reduce<Citizen | undefined>((a, o) => !a || d(o) < d(a) ? o : a, undefined)
    if (!c) return void pay(g, UNITS[t.what as UnitKind].cost, 1)
    g.citizens.splice(g.citizens.indexOf(c), 1)
    const u = addUnit(g, t.what as UnitKind, c.x, c.y)
    g.events.push({type: 'hired', unit: u})
    const target = b.rally?.target ? thing(g, b.rally.target) : undefined
    if (target) work(g, u, target)
    else go(g, u, b.rally?.x ?? door.x, b.rally?.y ?? door.y + 1500)
}

// ── the city ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const CITIZEN_SPEED = 115
function live(g: Game, c: Citizen) {
    const home = placeOf(g, c.home)!, send = (doing: Citizen['doing'], p: Place) => {
        c.doing = doing
        const d = doorOf(p)
        goTo(g, c, d.x, d.y)
    }
    if (c.doing === 'home' || c.doing === 'work') {
        if (--c.wait > 0) return
        if (c.doing === 'work') {
            const w = placeOf(g, c.work)!
            c.cash = Math.min(WAGE, w.cash)
            w.cash -= c.cash
            return send('toHome', home)
        }
        // enough saved: one of the house goes to the shop
        const shop = !home.computers && home.cash >= SHOP_PRICE && !g.citizens.some(o => o.home === c.home && o.doing === 'toShop') &&
            g.places.filter(p => p.kind === 'shop' && p.computers > 0).sort((a, b) => length(a.x - home.x, a.y - home.y) - length(b.x - home.x, b.y - home.y))[0]
        if (shop) {
            c.shop = shop.id
            return send('toShop', shop)
        }
        if (c.work) return send('toWork', placeOf(g, c.work)!)
        c.wait = 5 * TICKS
        return
    }
    if (!walk(c, CITIZEN_SPEED)) return
    if (c.doing === 'toWork') {
        c.doing = 'work'
        c.wait = 14 * TICKS + c.id % 5 * TICKS
    } else if (c.doing === 'toShop') {
        const shop = placeOf(g, c.shop)!
        if (shop.computers > 0 && home.cash >= SHOP_PRICE) {
            shop.computers--
            shop.cash += SHOP_PRICE
            home.cash -= SHOP_PRICE
            c.computer = true
        }
        send('toHome', home)
    } else {
        home.cash += c.cash
        c.cash = 0
        if (c.computer) {
            c.computer = false
            home.computers++
            g.events.push({type: 'user', place: home})
        }
        c.doing = 'home'
        c.wait = 6 * TICKS + c.id % 7 * TICKS
    }
}

/** One tick (1/20 s) */
export function step(g: Game, orders: Order[] = []): Game {
    g.events = []
    g.tick++
    for (const o of orders) order(g, o)
    for (const u of g.units) act(g, u)
    for (const b of g.buildings) runBuilding(g, b)
    for (const c of g.citizens) live(g, c)
    for (const p of g.places) {
        if (p.kind === 'pizzeria' && g.tick % 14 === 0 && p.pizza < 40) p.pizza++
        if (g.tick % (10 * TICKS) === 0) p.cash += PLACES[p.kind].trade
    }
    if (g.tick % 4 === 0) look(g)
    return g
}

export const idle = (g: Game) => g.units.filter(u => u.kind === 'intern' && !u.job)
