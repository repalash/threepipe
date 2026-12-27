/**
 * The rules of the start of a match, with no 3D in them: a garage, three interns, a dark map, and the way to the next
 * era. The same orders give the same game on every machine: time is ticks (20 a second), places are whole millimetres,
 * and the player acts only by the orders of `step`.
 */
export const TICKS = 20
/** The map is SIZE × SIZE cells of one metre */
export const SIZE = 84
const MM = 1000
export const PEOPLE_MOST = 60

export type Res = 'users' | 'silicon' | 'cash'
export const RESOURCES: Res[] = ['users', 'silicon', 'cash']
export type Cost = Partial<Record<Res, number>>
export type UnitKind = 'intern' | 'courier'
export type BuildingKind = 'garage' | 'desks' | 'depot' | 'list' | 'hub'
export type NodeKind = 'club' | 'chips' | 'cash'
export type TechKind = 'coffee' | 'mouth' | 'era'

interface BuildingInfo {w: number, h: number, cost: Cost, /** ticks of work of one intern */ work: number, beds: number, drop: boolean, sight: number}
export const BUILDINGS: Record<BuildingKind, BuildingInfo> = {
    garage: {w: 9, h: 7, cost: {}, work: 1, beds: 5, drop: true, sight: 13},
    desks: {w: 5, h: 4, cost: {silicon: 30}, work: 9 * TICKS, beds: 5, drop: false, sight: 5},
    depot: {w: 6, h: 5, cost: {silicon: 80}, work: 12 * TICKS, beds: 0, drop: true, sight: 6},
    list: {w: 4, h: 4, cost: {silicon: 50}, work: 7 * TICKS, beds: 0, drop: false, sight: 4},
    hub: {w: 7, h: 6, cost: {silicon: 130}, work: 18 * TICKS, beds: 0, drop: false, sight: 7},
}
export const UNITS: Record<UnitKind, {cost: Cost, time: number, speed: number, sight: number}> = {
    intern: {cost: {users: 50}, time: 9 * TICKS, speed: 165, sight: 6},
    courier: {cost: {users: 80}, time: 12 * TICKS, speed: 330, sight: 10},
}
export const TECHS: Record<TechKind, {at: BuildingKind, cost: Cost, time: number}> = {
    coffee: {at: 'garage', cost: {silicon: 60, cash: 40}, time: 15 * TICKS},
    mouth: {at: 'hub', cost: {silicon: 60, cash: 50}, time: 15 * TICKS},
    era: {at: 'garage', cost: {users: 400, cash: 100}, time: 25 * TICKS},
}
/** Different buildings of these to have before the next era */
export const ERA_NEEDS = 2
const ERA_KINDS: BuildingKind[] = ['depot', 'list', 'hub']
/** What one takes with it, and how much of it an intern gathers in 1000 ticks */
const LOAD = 10
const RATE: Record<NodeKind | 'list', number> = {club: 47, chips: 43, cash: 38, list: 36}
const NODE: Record<NodeKind, {w: number, h: number, res: Res, left: number, room: number}> = {
    club: {w: 4, h: 4, res: 'users', left: 250, room: 6}, chips: {w: 2, h: 2, res: 'silicon', left: 140, room: 4}, cash: {w: 3, h: 2, res: 'cash', left: 300, room: 5},
}
/** A town comes online when somebody is this near (cells); its users come over at once */
const TOWN_REACH = 5
export const TOWN_USERS = 25

export interface Thing {id: number, /** its first cell, and its size in cells */ x: number, y: number, w: number, h: number}
export interface Node extends Thing {type: 'node', kind: NodeKind, left: number}
export interface Task {what: UnitKind | TechKind, left: number, time: number}
export interface Building extends Thing {
    type: 'building'
    kind: BuildingKind
    /** Ticks of work done, of `BUILDINGS[kind].work` */
    built: number
    done: boolean
    queue: Task[]
    /** Where new people go: a place (mm), and what they start on there */
    rally?: {x: number, y: number, target: number}
}
export interface Town extends Thing {type: 'town', look: number, online: boolean}
export interface Tree {x: number, y: number, look: number}
export type Job = {type: 'go'} | {type: 'gather', target: number} | {type: 'build', target: number} | {type: 'deliver'}
export interface Unit {
    id: number
    kind: UnitKind
    x: number
    y: number
    /** Points still to walk to (mm), the next one first */
    path: {x: number, y: number}[]
    job?: Job
    /** Working on the spot now */
    busy: boolean
    /** Thousandths gathered of the next one */
    part: number
    load: number
    loadOf: Res
    /** What to go back to after bringing the load home */
    back?: number
    /** The spot that ran out under it: the next one is looked for near there */
    was?: Node
    faceX: number
    faceY: number
}

export type GameEvent =
    | {type: 'brought', x: number, y: number, res: Res, n: number}
    | {type: 'trained', unit: Unit}
    | {type: 'placed' | 'finished', building: Building}
    | {type: 'learned', what: TechKind}
    | {type: 'online', town: Town}
    | {type: 'empty', node: Node}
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
    units: Unit[]
    buildings: Building[]
    nodes: Node[]
    towns: Town[]
    trees: Tree[]
    /** 1: online (seen once), by cell */
    seen: Uint8Array
    /** Counts the changes of `seen` */
    seenCount: number
    /** 1: nobody walks there, by cell */
    solid: Uint8Array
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

/** Nothing stands on the cells, nor within `margin` of them */
function free(g: Game, x: number, y: number, w: number, h: number, margin: number): boolean {
    for (let j = y - margin; j < y + h + margin; j++) for (let i = x - margin; i < x + w + margin; i++) {
        if (!inside(i, j) || g.solid[at(i, j)]) return false
    }
    return !g.buildings.some(b => x - margin < b.x + b.w && x + w + margin > b.x && y - margin < b.y + b.h && y + h + margin > b.y)
}

export function createGame(seed = 1): Game {
    const g: Game = {
        tick: 0, nextId: 1, era: 1, stock: {users: 200, silicon: 160, cash: 60}, units: [], buildings: [], nodes: [], towns: [], trees: [],
        seen: new Uint8Array(SIZE * SIZE), seenCount: 0, solid: new Uint8Array(SIZE * SIZE), learned: new Set(), events: [],
    }
    const rand = random(seed), home = {x: SIZE / 2, y: SIZE / 2}
    const garage = addBuilding(g, 'garage', home.x - 4, home.y - 3)
    garage.done = true
    garage.built = BUILDINGS.garage.work
    const node = (kind: NodeKind, x: number, y: number, margin = 1) => {
        const {w, h, left} = NODE[kind]
        if (!free(g, x, y, w, h, margin)) return false
        const n: Node = {type: 'node', id: g.nextId++, kind, x, y, w, h, left}
        g.nodes.push(n)
        fill(g, n, 1)
        return true
    }
    /** `n` nodes of a kind around a place */
    const field = (kind: NodeKind, cx: number, cy: number, n: number, spread: number) => {
        for (let i = 0, tries = 0; i < n && tries < 300; tries++) {
            // no place yet: a little wider each time
            const wide = spread * (1 + tries / 80)
            if (node(kind, Math.round(cx + (rand() - 0.5) * wide), Math.round(cy + (rand() - 0.5) * wide), kind === 'club' ? 2 : 1)) i++
        }
    }
    // near home, always: two clubs, a silicon field, some cash, each on its own side
    const turn = rand() * Math.PI * 2
    const near = (part: number, far: number) => ({x: home.x + Math.cos(turn + part * Math.PI * 2) * far - 1, y: home.y + Math.sin(turn + part * Math.PI * 2) * far - 1})
    const c = near(0, 10.5), s = near(0.36, 11.5), m = near(0.68, 10)
    field('cash', m.x, m.y, 1, 2)
    field('club', c.x, c.y, 2, 7)
    field('chips', s.x, s.y, 7, 8)
    // further out: more of each, and the towns to bring online
    for (let i = 0; i < 9; i++) {
        const a = turn + (i + 0.5) / 9 * Math.PI * 2, far = 25 + rand() * 9
        const p = {x: Math.round(home.x + Math.cos(a) * far), y: Math.round(home.y + Math.sin(a) * far)}
        if (i % 3 === 0) field('club', p.x, p.y, 2, 9)
        else if (i % 3 === 1) field('chips', p.x, p.y, 8, 10)
        else field('cash', p.x, p.y, 2, 7)
    }
    for (let i = 0, tries = 0; i < 9 && tries < 900; tries++) {
        const x = Math.floor(rand() * (SIZE - 10)) + 1, y = Math.floor(rand() * (SIZE - 8)) + 1
        if (length(x + 4 - home.x, y + 3 - home.y) < 17 || !free(g, x, y, 8, 6, 2)) continue
        if (g.towns.some(t => length(t.x - x, t.y - y) < 14)) continue
        const t: Town = {type: 'town', id: g.nextId++, x, y, w: 8, h: 6, look: i % 4, online: false}
        g.towns.push(t)
        fill(g, t, 1)
        i++
    }
    for (let i = 0; i < 260; i++) {
        const x = Math.floor(rand() * SIZE), y = Math.floor(rand() * SIZE)
        if (length(x - home.x, y - home.y) < 11 || !free(g, x, y, 1, 1, 1)) continue
        g.trees.push({x, y, look: rand() > 0.5 ? 1 : 0})
        g.solid[at(x, y)] = 1
    }
    for (let i = 0; i < 3; i++) addUnit(g, 'intern', (home.x - 1.5 + i * 1.6) * MM | 0, (home.y + 5.4) * MM | 0)
    addUnit(g, 'courier', (home.x + 5) * MM, (home.y + 5.4) * MM | 0)
    look(g)
    return g
}

function addBuilding(g: Game, kind: BuildingKind, x: number, y: number): Building {
    const {w, h} = BUILDINGS[kind]
    const b: Building = {type: 'building', id: g.nextId++, kind, x, y, w, h, built: 0, done: false, queue: []}
    g.buildings.push(b)
    // people walk over a mailing list: it is a field
    if (kind !== 'list') fill(g, b, 1)
    return b
}

function addUnit(g: Game, kind: UnitKind, x: number, y: number): Unit {
    const u: Unit = {id: g.nextId++, kind, x, y, path: [], busy: false, part: 0, load: 0, loadOf: 'users', faceX: 0, faceY: 1000}
    g.units.push(u)
    return u
}

/** Brings the land around everybody online */
function look(g: Game) {
    const see = (cx: number, cy: number, r: number) => {
        for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
            if (!inside(x, y) || g.seen[at(x, y)] || (x - cx) ** 2 + (y - cy) ** 2 > r * r + r) continue
            g.seen[at(x, y)] = 1
            g.seenCount++
        }
    }
    for (const u of g.units) see(cell(u.x), cell(u.y), UNITS[u.kind].sight)
    for (const b of g.buildings) if (b.done) see(b.x + (b.w >> 1), b.y + (b.h >> 1), BUILDINGS[b.kind].sight)
    for (const t of g.towns) {
        if (t.online || !g.units.some(u => gap(t, cell(u.x), cell(u.y)) <= TOWN_REACH)) continue
        t.online = true
        g.stock.users += TOWN_USERS
        see(t.x + 4, t.y + 3, 8)
        g.events.push({type: 'online', town: t})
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
            const n = at(nx, ny), v = cost[c] + (dx && dy ? 14 : 10)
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
    const out: {x: number, y: number}[] = []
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

function goTo(g: Game, u: Unit, x: number, y: number): boolean {
    const cx = Math.max(0, Math.min(SIZE - 1, cell(x))), cy = Math.max(0, Math.min(SIZE - 1, cell(y)))
    const path = findPath(g, cell(u.x), cell(u.y), (i, j) => i === cx && j === cy, (i, j) => far(i - cx, j - cy))
    u.path = path ?? []
    return !!path
}

/** To a cell beside a thing (on a mailing list: onto it) that nobody else works on */
function goBeside(g: Game, u: Unit, t: Thing, onto = false): boolean {
    const taken = new Set(g.units.filter(o => o !== u && o.kind === 'intern' && o.job).map(o => {
        const p = o.path[o.path.length - 1] ?? o
        return at(cell(p.x), cell(p.y))
    }))
    const end = (x: number, y: number) => gap(t, x, y) === (onto ? 0 : 1) && !taken.has(at(x, y))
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
export const beds = (g: Game) => Math.min(PEOPLE_MOST, g.buildings.reduce((n, b) => n + (b.done ? BUILDINGS[b.kind].beds : 0), 0))
/** People, with those in training */
export const people = (g: Game) => g.units.length + g.buildings.reduce((n, b) => n + b.queue.filter(t => t.what in UNITS).length, 0)
export const eraKinds = (g: Game) => ERA_KINDS.filter(k => g.buildings.some(b => b.kind === k && b.done)).length
const thing = (g: Game, id: number): Node | Building | undefined => g.nodes.find(n => n.id === id) ?? g.buildings.find(b => b.id === id)
export const workersOn = (g: Game, id: number) => g.units.filter(u => u.job?.type === 'gather' && u.job.target === id || u.job?.type === 'deliver' && u.back === id).length

/** A building may stand there: on seen, free land, with a way around it */
export function canPlace(g: Game, kind: BuildingKind, x: number, y: number): boolean {
    const {w, h} = BUILDINGS[kind]
    if (!free(g, x, y, w, h, 1)) return false
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (!g.seen[at(i, j)]) return false
    return true
}

function gather(g: Game, u: Unit, target: Node | Building): boolean {
    const room = target.type === 'node' ? NODE[target.kind].room : 1
    if (g.units.filter(o => o !== u && (o.job?.type === 'gather' && o.job.target === target.id || o.job?.type === 'deliver' && o.back === target.id)).length >= room) {
        const other = nextTo(g, target)
        return other ? gather(g, u, other) : false
    }
    u.job = {type: 'gather', target: target.id}
    u.back = target.id
    u.busy = false
    return goBeside(g, u, target, target.type === 'building')
}

/** Another one of the same, near, with room */
function nextTo(g: Game, was: Node | Building): Node | Building | undefined {
    const spots: (Node | Building)[] = was.type === 'node' ? g.nodes.filter(n => n.kind === was.kind && isSeen(g, n)) : g.buildings.filter(b => b.kind === 'list' && b.done)
    const open = spots.filter(s => s !== was && workersOn(g, s.id) < (s.type === 'node' ? NODE[s.kind].room : 1))
    const d = (s: Thing) => length(middleOf(s).x - middleOf(was).x, middleOf(s).y - middleOf(was).y)
    const best = open.reduce<Node | Building | undefined>((a, b) => !a || d(b) < d(a) ? b : a, undefined)
    return best && d(best) < 18 * MM ? best : undefined
}

function work(g: Game, u: Unit, t: Node | Building) {
    if (u.kind !== 'intern') return void go(g, u, middleOf(t).x, middleOf(t).y)
    if (t.type === 'building' && !t.done) {
        u.job = {type: 'build', target: t.id}
        u.busy = false
        goBeside(g, u, t, t.kind === 'list')
    } else if (t.type === 'building' && t.kind !== 'list') {
        if (u.load && BUILDINGS[t.kind].drop) deliver(g, u)
        else go(g, u, middleOf(t).x, middleOf(t).y)
    } else {
        // another resource in hand is left behind
        const res = t.type === 'node' ? NODE[t.kind].res : 'users'
        if (u.loadOf !== res) u.load = 0
        u.loadOf = res
        if (!gather(g, u, t)) g.events.push({type: 'refused', why: 'There is no room for more there'})
    }
}

function go(g: Game, u: Unit, x: number, y: number) {
    u.job = {type: 'go'}
    u.busy = false
    goTo(g, u, x, y)
}

function deliver(g: Game, u: Unit): boolean {
    const homes = g.buildings.filter(b => b.done && BUILDINGS[b.kind].drop)
    const d = (b: Building) => gap(b, cell(u.x), cell(u.y))
    const home = homes.reduce((a, b) => d(b) < d(a) ? b : a)
    u.job = {type: 'deliver'}
    u.busy = false
    return goBeside(g, u, home)
}

function order(g: Game, o: Order) {
    const refuse = (why: string) => void g.events.push({type: 'refused', why})
    if (o.type === 'train') {
        const b = g.buildings.find(q => q.id === o.at)
        if (!b?.done) return
        const unit = o.what in UNITS ? UNITS[o.what as UnitKind] : undefined, tech = unit ? undefined : TECHS[o.what as TechKind], c = (unit ?? tech!).cost
        if (unit && b.kind !== 'garage' || tech && tech.at !== b.kind) return
        if (tech && (g.learned.has(o.what as TechKind) || g.buildings.some(q => q.queue.some(t => t.what === o.what)))) return
        if (o.what === 'era' && eraKinds(g) < ERA_NEEDS) return refuse(`Build ${ERA_NEEDS} of these first: a depot, a mailing list, a hub`)
        if (!canPay(g, c)) return refuse(`Not enough ${RESOURCES.find(r => g.stock[r] < (c[r] ?? 0))}`)
        if (unit && people(g) >= beds(g)) return refuse(beds(g) >= PEOPLE_MOST ? 'The company is full' : 'No desk free. Build desks')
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
        if (!canPay(g, c)) return refuse(`Not enough ${RESOURCES.find(r => g.stock[r] < (c[r] ?? 0))}`)
        if (!canPlace(g, o.kind, o.x, o.y)) return refuse('It does not fit there')
        pay(g, c)
        const b = addBuilding(g, o.kind, o.x, o.y)
        g.events.push({type: 'placed', building: b})
        for (const u of g.units) {
            // out of the way of the new walls, and around them for those whose way led through
            if (o.kind !== 'list' && gap(b, cell(u.x), cell(u.y)) === 0) {
                // stood where the walls go: aside first, then on with it
                u.path = findPath(g, cell(u.x), cell(u.y), (i, j) => !g.solid[at(i, j)], () => 0) ?? []
                u.busy = false
                continue
            }
            const last = u.path[u.path.length - 1]
            if (o.kind !== 'list' && last && u.job?.type !== 'build') goTo(g, u, last.x, last.y)
        }
        interns.forEach(u => work(g, u, b))
    }
}

// ── a tick ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Walks on; true when it is there */
function walk(g: Game, u: Unit): boolean {
    let left = UNITS[u.kind].speed
    if (g.learned.has('coffee')) left = Math.floor(left * 1.12)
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

function act(g: Game, u: Unit) {
    if (!walk(g, u) || !u.job) return
    const job = u.job
    if (job.type === 'go') {
        u.job = undefined
    } else if (job.type === 'deliver') {
        if (u.load) {
            g.stock[u.loadOf] += u.load
            g.events.push({type: 'brought', x: u.x, y: u.y, res: u.loadOf, n: u.load})
            u.load = 0
        }
        const back = u.back === undefined ? undefined : thing(g, u.back)
        u.job = undefined
        if (back) gather(g, u, back)
        else if (u.back !== undefined) again(g, u)
    } else if (job.type === 'gather') {
        const t = thing(g, job.target)
        if (!t) return u.load ? void deliver(g, u) : void again(g, u)
        face(u, t)
        if (gap(t, cell(u.x), cell(u.y)) > 1) return void gather(g, u, t)
        u.busy = true
        const kind = t.type === 'node' ? t.kind : 'list'
        let rate = RATE[kind]
        if (g.learned.has('coffee')) rate = Math.floor(rate * 1.12)
        if (u.loadOf === 'users' && g.learned.has('mouth')) rate = Math.floor(rate * 1.2)
        u.part += rate
        while (u.part >= 1000 && u.load < LOAD) {
            u.part -= 1000
            u.load++
            if (t.type === 'node' && --t.left <= 0) {
                g.nodes.splice(g.nodes.indexOf(t), 1)
                fill(g, t, 0)
                g.events.push({type: 'empty', node: t})
                for (const o of g.units) if (o.back === t.id) o.was = t
                break
            }
        }
        if (u.load >= LOAD || !thing(g, job.target)) deliver(g, u)
    } else {
        const b = g.buildings.find(q => q.id === job.target)
        if (!b || b.done) return next(g, u, b)
        face(u, b)
        if (gap(b, cell(u.x), cell(u.y)) > 1) return void work(g, u, b)
        u.busy = true
        // the second and third pair of hands help less than the first
        const hands = g.units.filter(o => o.busy && o.job?.type === 'build' && o.job.target === b.id).length
        b.built += hands > 1 ? Math.max(1, Math.round((hands + 2) / 3 / hands * 1000)) / 1000 : 1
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
    if (b?.kind === 'list' && !workersOn(g, b.id)) return work(g, u, b)
    if (b?.kind === 'depot') {
        const spot = g.nodes.filter(n => gap(n, b.x + 3, b.y + 2) < 9 && isSeen(g, n) && workersOn(g, n.id) < NODE[n.kind].room)
            .sort((p, q) => gap(p, b.x + 3, b.y + 2) - gap(q, b.x + 3, b.y + 2))[0]
        if (spot) work(g, u, spot)
    }
}

function runQueue(g: Game, b: Building) {
    const t = b.queue[0]
    if (!t || !b.done) return
    if (--t.left > 0) return
    b.queue.shift()
    if (t.what in TECHS) {
        g.learned.add(t.what as TechKind)
        if (t.what === 'era') g.era = 2
        g.events.push({type: 'learned', what: t.what as TechKind})
        return
    }
    // out of the door, at the front
    let x = b.x + (b.w >> 1), y = b.y + b.h
    for (let k = 0; k < 40 && (!inside(x, y) || g.solid[at(x, y)]); k++) {
        x = b.x - 1 + k % (b.w + 2)
        y = b.y + b.h + Math.floor(k / (b.w + 2))
    }
    const u = addUnit(g, t.what as UnitKind, x * MM + 500, y * MM + 500)
    g.events.push({type: 'trained', unit: u})
    if (!b.rally) return
    const target = b.rally.target ? thing(g, b.rally.target) : undefined
    if (target && u.kind === 'intern') work(g, u, target)
    else go(g, u, b.rally.x, b.rally.y)
}

/** One tick (1/20 s) */
export function step(g: Game, orders: Order[] = []): Game {
    g.events = []
    g.tick++
    for (const o of orders) order(g, o)
    for (const u of g.units) act(g, u)
    for (const b of g.buildings) runQueue(g, b)
    if (g.tick % 4 === 0) look(g)
    return g
}

export const idle = (g: Game) => g.units.filter(u => u.kind === 'intern' && !u.job)
