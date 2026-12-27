/**
 * The rules of the fight, with no 3D in them: the same orders give the same fight on every machine. Positions are whole
 * millimetres and time is ticks (20 a second); the only maths is on whole numbers and Math.sqrt, which IEEE 754 rounds
 * the same everywhere. The page, the AI and a second player all act by sending orders to `step`.
 */
export const TICKS = 20
/** Half the size of the map (mm) */
export const HALF_W = 22000, HALF_H = 14000
export const ROUND_TICKS = 90 * TICKS
export const DRAFT = 12
const UNIT_CAP = 20
/** Ticks of holding one crowd for one new hire */
const HIRE_TICKS = 6 * TICKS
/** Ticks of holding every crowd that win the round */
export const MONOPOLY_TICKS = 10 * TICKS
export const CROWD_RADIUS = 3800
/** Users in one crowd */
export const CROWD_USERS = 10
/** How far a crowd's share goes to each side: a side owns it at the end, and keeps it until the middle */
export const FULL_SHARE = 1000

export type Side = 0 | 1
export type Kind = 'sales' | 'ads' | 'open'
export const KINDS: Kind[] = ['sales', 'ads', 'open']

export interface KindStats {
    /** Hits it can take */
    health: number
    damage: number
    /** Extra damage to the kind it beats */
    bonus: number
    beats: Kind
    /** Ticks between two hits */
    every: number
    /** mm, from edge to edge */
    range: number
    /** mm a tick */
    speed: number
    sight: number
    radius: number
    /** Extra damage of the first hit after a run of CHARGE_RUN */
    charge: number
    /** mm a tick of its shot (0: it hits by hand) */
    shot: number
}
export type Stats = Record<Kind, KindStats>

export const STATS: Stats = {
    sales: {health: 260, damage: 9, bonus: 8, beats: 'ads', every: 18, range: 500, speed: 285, sight: 9000, radius: 900, charge: 30, shot: 0},
    ads: {health: 125, damage: 7, bonus: 5, beats: 'open', every: 22, range: 7000, speed: 170, sight: 9500, radius: 700, charge: 0, shot: 700},
    open: {health: 200, damage: 7, bonus: 14, beats: 'sales', every: 20, range: 900, speed: 165, sight: 8000, radius: 700, charge: 0, shot: 0},
}
export const defaultStats = (): Stats => JSON.parse(JSON.stringify(STATS))

/** A run this long makes the next hit a charge (mm) */
const CHARGE_RUN = 5000
/** An open sourcer that stood still this long stops a charge, and hits back at once (ticks) */
const BRACE_TICKS = 12

export type UnitOrder = 'idle' | 'move' | 'fight' | 'attack'
export interface Unit {
    id: number
    side: Side
    kind: Kind
    x: number
    y: number
    health: number
    order: UnitOrder
    /** Where the order goes */
    toX: number
    toY: number
    /** The unit it was told to hit, or chose (0: none) */
    target: number
    /** Ticks to its next hit */
    wait: number
    /** Ticks it stood still */
    still: number
    /** mm it ran without stopping */
    run: number
    faceX: number
    faceY: number
    /** What is left of a push (mm a tick) */
    pushX: number
    pushY: number
}
interface Shot {id: number, side: Side, x: number, y: number, dx: number, dy: number, left: number, damage: number, bonus: number, beats: Kind}
export interface Crowd {x: number, y: number, /** −1000 all side 0's … 1000 all side 1's */ share: number, owner: Side | -1}

export type FightEvent =
    | {type: 'hit', from: Kind, side: Side, /** who hit (0: a shot) */ by: number, to: number, x: number, y: number, damage: number, strong: boolean, charge: boolean}
    | {type: 'brace', x: number, y: number, side: Side, id: number}
    | {type: 'shoot', id: number, side: Side, x: number, y: number}
    | {type: 'quit', unit: Unit}
    | {type: 'hire', unit: Unit}
    | {type: 'crowd', index: number, owner: Side | -1}
    | {type: 'end'}

export type Order =
    | {type: 'go', side: Side, ids: number[], x: number, y: number, /** hit what is on the way */ fight?: boolean}
    | {type: 'attack', side: Side, ids: number[], target: number}
    | {type: 'stop', side: Side, ids: number[]}
    | {type: 'hire', side: Side, kind: Kind}

export type Draft = Record<Kind, number>
export type EndReason = 'quit' | 'monopoly' | 'time'
export interface Fight {
    tick: number
    nextId: number
    stats: Stats
    units: Unit[]
    shots: Shot[]
    crowds: Crowd[]
    hire: {kind: Kind, progress: number}[]
    monopoly: [number, number]
    /** −1: still on; 2: a draw */
    winner: -1 | Side | 2
    reason?: EndReason
    /** What happened in the last step, for the picture and the sound */
    events: FightEvent[]
    /** Damage by kind, for the numbers after a match: [side][kind] */
    dealt: [Record<Kind, number>, Record<Kind, number>]
}

const length = (x: number, y: number) => Math.floor(Math.sqrt(x * x + y * y))
const clamp = (v: number, lo: number, hi: number) => v < lo ? lo : v > hi ? hi : v
const other = (s: Side): Side => s ? 0 : 1

function addUnit(f: Fight, side: Side, kind: Kind, x: number, y: number): Unit {
    const u: Unit = {
        id: f.nextId++, side, kind, x, y, health: f.stats[kind].health, order: 'idle', toX: x, toY: y, target: 0,
        wait: 0, still: 0, run: 0, faceX: side ? -1000 : 1000, faceY: 0, pushX: 0, pushY: 0,
    }
    f.units.push(u)
    return u
}

/** A new round: each side's draft in rows at its edge, open sourcers in front, ads behind */
export function createFight(drafts: [Draft, Draft], stats: Stats = defaultStats()): Fight {
    const f: Fight = {
        tick: 0, nextId: 1, stats, units: [], shots: [],
        crowds: [-9000, 0, 9000].map(y => ({x: 0, y, share: 0, owner: -1})),
        hire: [{kind: 'open', progress: 0}, {kind: 'open', progress: 0}],
        monopoly: [0, 0], winner: -1, events: [],
        dealt: [{sales: 0, ads: 0, open: 0}, {sales: 0, ads: 0, open: 0}],
    }
    // both sides in turn, so that neither side's units are always first
    const rows: Kind[] = ['open', 'sales', 'ads']
    const places = [0, 1].map(s => rows.flatMap((kind, row) => Array.from({length: drafts[s][kind]}, (_, i) => ({
        kind, x: (s ? 1 : -1) * (12500 + row * 3000), y: Math.round((i - (drafts[s][kind] - 1) / 2) * 2100),
    }))))
    for (let i = 0; i < Math.max(places[0].length, places[1].length); i++) {
        for (const s of [0, 1] as Side[]) {
            const p = places[s][i]
            if (p) addUnit(f, s, p.kind, p.x, p.y)
        }
    }
    return f
}

/** The users each side has won, of all of them */
export function usersOf(f: Fight): [number, number] {
    const users: [number, number] = [0, 0]
    for (const c of f.crowds) {
        const n = Math.round(Math.abs(c.share) * CROWD_USERS / FULL_SHARE)
        if (c.share) users[c.share < 0 ? 0 : 1] += n
    }
    return users
}

function giveOrder(f: Fight, o: Order, byId: Map<number, Unit>) {
    if (o.type === 'hire') {
        f.hire[o.side].kind = o.kind
        return
    }
    const units = o.ids.map(id => byId.get(id)).filter((u): u is Unit => !!u && u.side === o.side)
    if (o.type === 'stop') {
        for (const u of units) Object.assign(u, {order: 'idle', target: 0, toX: u.x, toY: u.y})
    } else if (o.type === 'attack') {
        const t = byId.get(o.target)
        if (t && t.side !== o.side) for (const u of units) Object.assign(u, {order: 'attack', target: t.id, toX: t.x, toY: t.y})
    } else {
        // places in a block around the point, given out by where the units stand, so that they don't cross
        const n = units.length, cols = Math.max(1, Math.ceil(Math.sqrt(n / 1.6))), gap = 1750
        units.sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id)
        const perRow = Math.ceil(n / cols)
        units.forEach((u, i) => {
            const row = i % perRow, col = Math.floor(i / perRow)
            // columns go along the height first: a line facing the enemy
            u.toY = clamp(o.y + (col - (cols - 1) / 2) * gap | 0, -HALF_H + 500, HALF_H - 500)
            u.toX = clamp(o.x + (row - (perRow - 1) / 2) * gap | 0, -HALF_W + 500, HALF_W - 500)
            u.order = o.fight ? 'fight' : 'move'
            u.target = 0
        })
    }
}

interface Hit {by: number, from: {side: Side, kind: Kind, damage: number, bonus: number, beats: Kind}, to: Unit, extra: number, charge: boolean, pushX: number, pushY: number}

/** The hits of a tick land together, after everybody acted: two units that reach each other both hit */
function land(f: Fight, {by, from, to, extra, charge, pushX, pushY}: Hit) {
    if (to.health <= 0) return
    if (charge) {
        to.pushX = pushX
        to.pushY = pushY
    }
    const strong = to.kind === from.beats
    const damage = from.damage + (strong ? from.bonus : 0) + extra
    f.dealt[from.side][from.kind] += Math.min(damage, to.health)
    to.health -= damage
    f.events.push({type: 'hit', from: from.kind, side: from.side, by, to: to.id, x: to.x, y: to.y, damage, strong, charge})
}

/** The nearest enemy in sight, a little further when it is of the kind the unit beats */
function chooseTarget(f: Fight, u: Unit): Unit | undefined {
    const s = f.stats[u.kind]
    let best: Unit | undefined, bestD = Infinity
    for (const t of f.units) {
        if (t.side === u.side || t.health <= 0) continue
        const d = length(t.x - u.x, t.y - u.y)
        if (d > s.sight) continue
        const v = t.kind === s.beats ? Math.floor(d * 7 / 10) : d
        if (v < bestD) {
            bestD = v
            best = t
        }
    }
    return best
}

function walk(u: Unit, x: number, y: number, speed: number): boolean {
    const dx = x - u.x, dy = y - u.y, d = length(dx, dy)
    if (d <= speed) {
        u.x = x
        u.y = y
        return true
    }
    u.x += Math.trunc(dx * speed / d)
    u.y += Math.trunc(dy * speed / d)
    u.faceX = Math.trunc(dx * 1000 / d)
    u.faceY = Math.trunc(dy * 1000 / d)
    u.run += speed
    u.still = 0
    return false
}

function act(f: Fight, u: Unit, byId: Map<number, Unit>, hits: Hit[]) {
    const s = f.stats[u.kind]
    if (u.wait > 0) u.wait--
    u.still++
    if (u.pushX || u.pushY) {
        u.x += u.pushX
        u.y += u.pushY
        u.pushX = Math.trunc(u.pushX * 7 / 10)
        u.pushY = Math.trunc(u.pushY * 7 / 10)
    }
    let t = u.target ? byId.get(u.target) : undefined
    if (t && t.health <= 0) t = undefined
    if (!t && u.order === 'attack') Object.assign(u, {order: 'fight', toX: u.x, toY: u.y})
    if (u.order === 'move') {
        u.target = 0
        if (walk(u, u.toX, u.toY, s.speed)) u.order = 'idle'
        return
    }
    if (u.order !== 'attack' && (!t || (f.tick + u.id) % 8 === 0)) t = chooseTarget(f, u)
    u.target = t ? t.id : 0
    if (!t) {
        if (u.order === 'fight' && walk(u, u.toX, u.toY, s.speed)) u.order = 'idle'
        else if (u.order === 'idle') u.run = 0
        return
    }
    const dx = t.x - u.x, dy = t.y - u.y, d = length(dx, dy)
    if (d > s.range + s.radius + f.stats[t.kind].radius) {
        // an open sourcer with no order lets a sales rep that rides come to it: standing still is what stops a charge
        if (u.order === 'idle' && u.kind === 'open' && t.kind === 'sales' && !t.still) return
        walk(u, t.x, t.y, s.speed)
        return
    }
    if (d) {
        u.faceX = Math.trunc(dx * 1000 / d)
        u.faceY = Math.trunc(dy * 1000 / d)
    }
    if (u.wait > 0) return
    u.wait = s.every
    if (s.shot) {
        const reach = s.range + s.radius + 1800, k = d || 1
        f.shots.push({
            id: f.nextId++, side: u.side, x: u.x, y: u.y, left: Math.ceil(reach / s.shot),
            dx: Math.trunc(dx * s.shot / k), dy: Math.trunc(dy * s.shot / k), damage: s.damage, bonus: s.bonus, beats: s.beats,
        })
        f.events.push({type: 'shoot', id: u.id, side: u.side, x: u.x, y: u.y})
        return
    }
    let charge = s.charge > 0 && u.run >= CHARGE_RUN
    if (charge && t.kind === 'open' && t.still >= BRACE_TICKS) {
        // it ran into someone who stood and waited: no charge, and a hit back at once
        charge = false
        f.events.push({type: 'brace', x: t.x, y: t.y, side: t.side, id: t.id})
        hits.push({by: t.id, from: {side: t.side, kind: 'open', ...f.stats.open}, to: u, extra: 0, charge: false, pushX: 0, pushY: 0})
        t.wait = f.stats.open.every
    }
    const k = d || 1
    hits.push({
        by: u.id, from: {side: u.side, kind: u.kind, ...s}, to: t, extra: charge ? s.charge : 0, charge,
        pushX: Math.trunc(dx * 330 / k), pushY: Math.trunc(dy * 330 / k),
    })
    u.run = 0
}

/** No two units on one place: each of a pair gives way by half of the overlap */
function separate(f: Fight) {
    const n = f.units.length
    for (let i = 0; i < n; i++) {
        const a = f.units[i], ra = f.stats[a.kind].radius
        for (let j = i + 1; j < n; j++) {
            const b = f.units[j], min = ra + f.stats[b.kind].radius
            let dx = b.x - a.x, dy = b.y - a.y
            if (dx >= min || dx <= -min || dy >= min || dy <= -min) continue
            let d = length(dx, dy)
            if (d >= min) continue
            if (!d) {
                dy = 1
                dx = 0
                d = 1
            }
            const px = Math.trunc(dx * (min - d) / d / 2), py = Math.trunc(dy * (min - d) / d / 2)
            a.x -= px
            a.y -= py
            b.x += px
            b.y += py
        }
    }
    for (const u of f.units) {
        const r = f.stats[u.kind].radius
        u.x = clamp(u.x, -HALF_W + r, HALF_W - r)
        u.y = clamp(u.y, -HALF_H + r, HALF_H - r)
    }
}

function moveShots(f: Fight, hits: Hit[]) {
    for (const s of f.shots) {
        s.x += s.dx
        s.y += s.dy
        s.left--
        let hit: Unit | undefined, best = Infinity
        for (const u of f.units) {
            if (u.side === s.side || u.health <= 0) continue
            const d = length(u.x - s.x, u.y - s.y)
            if (d < f.stats[u.kind].radius + 250 && d < best) {
                best = d
                hit = u
            }
        }
        if (hit) {
            hits.push({by: 0, from: {side: s.side, kind: 'ads', damage: s.damage, bonus: s.bonus, beats: s.beats}, to: hit, extra: 0, charge: false, pushX: 0, pushY: 0})
            s.left = 0
        }
    }
    f.shots = f.shots.filter(s => s.left > 0)
}

function moveCrowds(f: Fight) {
    f.crowds.forEach((c, index) => {
        const near = [0, 0]
        for (const u of f.units) if (length(u.x - c.x, u.y - c.y) <= CROWD_RADIUS) near[u.side]++
        // one unit talks a neutral crowd round in 12 seconds, four or more in 3
        c.share = clamp(c.share + clamp(near[1] - near[0], -4, 4) * 4, -FULL_SHARE, FULL_SHARE)
        const owner = c.share === -FULL_SHARE ? 0 : c.share === FULL_SHARE ? 1 :
            c.owner === 0 && c.share >= 0 || c.owner === 1 && c.share <= 0 ? -1 : c.owner
        if (owner !== c.owner) {
            c.owner = owner
            f.events.push({type: 'crowd', index, owner})
        }
    })
    for (const side of [0, 1] as Side[]) {
        const owned = f.crowds.filter(c => c.owner === side).length
        f.monopoly[side] = owned === f.crowds.length ? f.monopoly[side] + 1 : 0
        const h = f.hire[side]
        if (f.units.filter(u => u.side === side).length >= UNIT_CAP) continue
        h.progress += owned
        if (h.progress < HIRE_TICKS) continue
        h.progress -= HIRE_TICKS
        const edge = (HALF_W - 1000) * (side ? 1 : -1)
        // new hires come in at the edge, on one of five places in turn, and walk to the start line
        const u = addUnit(f, side, h.kind, edge, (Math.floor(f.tick / 7) % 5 - 2) * 1500)
        Object.assign(u, {order: 'fight', toX: (side ? 1 : -1) * 13000, toY: u.y})
        f.events.push({type: 'hire', unit: u})
    }
}

function judge(f: Fight) {
    const alive = [0, 1].map(s => f.units.filter(u => u.side === s).length)
    const end = (winner: Side | 2, reason: EndReason) => {
        f.winner = winner
        f.reason = reason
        f.events.push({type: 'end'})
    }
    if (!alive[0] || !alive[1]) return end(!alive[0] && !alive[1] ? 2 : alive[0] ? 0 : 1, 'quit')
    if (f.monopoly[0] >= MONOPOLY_TICKS) return end(0, 'monopoly')
    if (f.monopoly[1] >= MONOPOLY_TICKS) return end(1, 'monopoly')
    if (f.tick >= ROUND_TICKS) {
        const [a, b] = usersOf(f)
        end(a === b ? 2 : a > b ? 0 : 1, 'time')
    }
}

/** One tick (1/20 s) */
export function step(f: Fight, orders: Order[] = []): Fight {
    f.events = []
    if (f.winner !== -1) return f
    f.tick++
    const byId = new Map(f.units.map(u => [u.id, u]))
    for (const o of orders) giveOrder(f, o, byId)
    const hits: Hit[] = [], n = f.units.length
    for (let i = 0; i < n; i++) {
        const u = f.units[(i + f.tick * 7) % n]
        if (u.health > 0) act(f, u, byId, hits)
    }
    separate(f)
    moveShots(f, hits)
    for (const h of hits) land(f, h)
    for (const u of f.units) if (u.health <= 0) f.events.push({type: 'quit', unit: u})
    f.units = f.units.filter(u => u.health > 0)
    moveCrowds(f)
    judge(f)
    return f
}

/** A number for the whole state: two machines that played the same orders have the same one */
export function checksum(f: Fight): number {
    let h = f.tick
    const add = (v: number) => {
        h = Math.imul(h ^ v, 0x01000193) >>> 0
    }
    for (const u of f.units) [u.id, u.x, u.y, u.health, u.wait].forEach(add)
    for (const s of f.shots) [s.x, s.y].forEach(add)
    for (const c of f.crowds) add(c.share)
    return h
}

export {other as otherSide}
