/**
 * What people do. Nothing happens by itself. A computer is there because you took an old television, brought it to the
 * table in the office, took it apart, put a computer together and put it with the others. Everybody lives by the day: the others follow a plan
 * with hours of their own, and you decide yourself. Who walks past your stand sees what is for sale, and buys it or not.
 *
 * No 3D in here. What there is, is in the tables of `data.ts`; `engine.ts` runs them; `map.ts` is where it all stands. The
 * same orders give the same game on every machine: time is ticks (20 a second), places are whole millimetres.
 */
import {Act, AGES, Amounts, COMPANIES, DAY, ErrandId, FLOWS, HOUR, Job, LevelId, Life, Make, Move, NPCS, ONLINE, Opens, PlaceId, ResourceId, RESOURCES, RoutineId, ROUTINES, START, State, TICKS, TIME, Trigger, VIEW, What, Wish, WISHES, WORKDAY, WORKERS} from './data.js'
import {
    add, age, amount, begin, clock, Company, count, Doer, Doing, gain, Game, GameEvent, Goal, hourOf, isSpent, lay, made, missing, newPerson, newPlaces, Npc, packs, pay, Person, pocket, isA, isLow, priceOf, room, rowFor, sides, spend, Tie, trade, things, trait, use, walkSpeed, Want,
    Work, work, Worker, You,
} from './engine.js'
import {
    atTable, BASES, baseOf, beside, blocked, canPlace, counter, doorOf, EACH, FIELD, findPath, firstSeen, isConnected, isFound, landOf, lookAround, within, Garden, GARDENS, HEAPS, HEAPS_OF, HOMES, MM, netOf, NETS, Point, ROUTE_OF, SIGHT, spotOf, STAND,
} from './map.js'

export * from './data.js'
export * from './engine.js'
export * from './map.js'

export type Order = {type: 'go', x: number, y: number, /** a worker, or else you */ who?: number} | /** the answer to somebody's question, as they are shown */ {type: 'answer', to: number, choice: number} | {type: 'stand', x?: number, y?: number} | {type: 'improve', what: ResourceId} | {type: Exclude<Job, 'stand' | 'improve'>, /** only one, and then you go on with your task */ once?: boolean} | /** not this job any more */ {type: 'stop', job: Job} | /** pauses a routine, goes on with it, removes it or adds it again */ {type: 'routine', id: RoutineId, set: 'on' | 'pause' | 'remove'} | /** the task of a worker, or none */ {type: 'task', who: number, job?: Job, x?: number, y?: number} | /** lets a worker go */ {type: 'dismiss', who: number}

// ── what one can ask about the game ──────────────────────────────────────────────────────────────────────────────────

/** The hour in somebody's plan, where the night belongs to the day before */
export const planned = (l: Life, hour: number) => hour < l.wakes ? hour + 24 : hour
export const isUp = (l: Life, hour: number) => planned(l, hour) < l.sleeps
export const isOut = (l: Life, hour: number) => l.out.some(([from, to]) => hour >= from && hour < to)
/** After dinner time, somebody who does not work in the evening */
export const isResting = (l: Life, hour: number) => l.evening === 'rests' && planned(l, hour) >= l.dinner
export const lifeOf = (n: Npc) => NPCS[n.id].life
/** What somebody works on, if they have work, and what they make and sell */
export const craftOf = (n: Npc) => NPCS[n.id].craft
export const waresOf = (n: Npc) => WARES[n.id]!
const WARES = NPCS.map(({craft}) => craft && Object.keys((FLOWS[craft] as Make).gives)[0] as ResourceId)
export const owns = (p: Person, what: What) => amount(p.has, what) > 0

/** The stand is there */
export const isBuilt = (g: Game) => !!g.stand?.open
/** Your place at the stand: beside it, where people see you */
const postAt = (s: Point): Point => ({x: Math.round(s.x + STAND.w / 2 + 750), y: s.y + 500})
/** You and those who work for you */
export const team = (g: Game): Doer[] => [g.you, ...g.workers]
/** Who stands at the stand and keeps it open. Only then one can buy something */
export const keeper = (g: Game) => team(g).find(u => u.job === 'tend' && u.opened)
export const isOpen = (g: Game) => !!keeper(g)
/** It is you who stands there */
export const isMine = (g: Game) => keeper(g) === g.you
/** How much of something is yours: in your pocket, in the hands of all who work for you, and in your office */
export const yours = (g: Game, what: ResourceId) => amount(g.you.has, what) + team(g).reduce((n, u) => n + (u.holds?.what === what ? u.holds.n : 0), 0) + g.tables.reduce((n, t) => n + (t.ready === what ? 1 : 0) + amount(t.lies, what), 0) +
    (Object.keys(g.places) as PlaceId[]).filter(k => k !== 'heap').reduce((n, k) => n + count(g.places[k], what), 0)
export const onGrass = (g: Game) => count(g.places.done, 'computers')
export const onStand = (g: Game) => count(g.places.stand, 'computers')
/** All that is for sale */
export const forSale = (g: Game) => SHOWS.reduce((n, id) => n + g.places[(FLOWS[id] as Move).to].filter(o => o && !isOutdated(g, o)).length, 0)
/** What can be put on the stand: one flow for each kind of thing */
const SHOWS = (['stock', 'show'] as const).filter(id => id in FLOWS)
/** Who is at this stand, or on the way to it, and does this */
const thoseWho = (g: Game, ...doing: Doing[]) => g.npcs.filter(n => n.shop === g.side && doing.includes(n.doing))
/** What somebody knows of this company */
export const tieOf = (g: {side: number}, n: Npc): Tie => n.ties[g.side]
/** Those who wait for an answer of yours */
export const asking = (g: Game) => thoseWho(g, 'asks')
/** Nobody wants this any more: there is something better in its place since this age */
export const isOutdated = (g: Game, k: ResourceId) => WISHES.some(w => w.instead && (w.age ?? 0) <= heard(g) && isA(k, w.instead) && !isA(k, w.what))
/** What somebody wants from a company next: the first thing that they do not have yet, if they have what it runs on. Only what is made there */
export const wishOf = (n: Npc, side = n.shop): Wish | undefined => WISHES.find(w => (w.age ?? 0) <= n.ties[side].age && !owns(n, w.what) && (!w.runsOn || owns(n, w.runsOn)))
function questionsOf(n: Npc) {
    const w = wishOf(n)
    return w ? NPCS[n.id].asks?.[w.what] ?? w.asks : []
}
/** The place on the stand for it */
const placeFor = (what: What): PlaceId => (FLOWS[SHOWS.find(id => isA(things(what)[0], (FLOWS[id] as Move).what))!] as Move).to
/** What somebody asks now, and the answers in the order they are shown in */
export function questionOf(n: Npc): {asks: string, answers: string[], good: number} | undefined {
    const q = questionsOf(n)[n.convinced]
    return q && n.answers && {asks: q.asks, answers: n.answers.map(i => q.answers[i]), good: n.answers.indexOf(0)}
}
type MoveId = 'fetch' | 'stock' | 'show'
/** Somebody at the stand has chosen this one */
const isClaimed = (g: Game, place: PlaceId, i: number) => (place === 'stand' || place === 'rack') && g.npcs.some(n => n.shop === g.side && n.spot === i && !!wishOf(n) && placeFor(wishOf(n)!.what) === place)
/** The top one of the nearest heap that has some: only where you have been */
function inHeaps(g: Game, what: What): number {
    for (const k of HEAPS_OF[g.side]) {
        if (!isFound(g, HEAPS[k])) continue
        for (let i = (k + 1) * EACH - 1; i >= k * EACH; i--) if (g.places.heap[i] && isA(g.places.heap[i]!, what)) return i
    }
    return -1
}
/** The last one of it there. On the scrap heaps only where you have been */
const findAt = (g: Game, place: PlaceId, what: What) => place === 'heap' ? inHeaps(g, what) :
    // what nobody wants any more only if one asks for just that, and nothing that somebody is about to buy
    g.places[place].findLastIndex((o, i) => o && isA(o, what) && (o === what || !isOutdated(g, o)) && !isClaimed(g, place, i))
/** A flow that carries things: there is one to get, and room for it */
export function canMove(g: Game, id: MoveId, u: Doer = g.you): boolean {
    const {what, from, to} = FLOWS[id] as Move
    return findAt(g, from, what) >= 0 && hasRoom(g, to, what, u)
}
/** There is a place for one more, also when the others have put down what they carry: nobody picks up what they cannot put down again */
const hasRoom = (g: Game, place: PlaceId, what: What, u: Doer) => g.places[place].filter(o => !o).length > team(g).filter(o => o !== u && o.holds && isA(o.holds.what, what)).length
/** Where a computer to keep for yourself comes from */
const spare = (g: Game): [PlaceId, What] | undefined => (['computer', 'computers'] as What[]).flatMap(what => (['done', 'stand'] as PlaceId[]).map((k): [PlaceId, What] => [k, what])).find(([k, what]) => findAt(g, k, what) >= 0)
/** There is a computer on their table, or one to put there, and room for the disk */
export const canCode = (g: Game, u: Doer = g.you) => 'code' in FLOWS && hasRoom(g, 'disks', 'programs', u) && (!!g.places.desk[u.table] || !!u.holds && !u.holds.from || !!u.holds && isA(u.holds.what, 'computers') || !!spare(g))
/** What one makes at a table in the office, from things that lie about there */
export type Making = 'build' | 'desktop' | 'wire'
const makingOf = (u: Doer): Making | undefined => u.job === 'build' || u.job === 'desktop' || u.job === 'wire' ? u.job : undefined
/** Where the finished ones go */
const GOES: Record<Making, [PlaceId, What]> = {build: ['done', 'computers'], desktop: ['done', 'computers'], wire: ['cables', 'cable']}
/** The office is full, but it can go straight to the stand: old computers do not keep new ones on the tables */
const straight = (g: Game, u: Doer, what: ResourceId) => isA(what, 'computers') && !isOutdated(g, what) && isBuilt(g) && hasRoom(g, 'stand', 'computers', u)
/** There will be room for it: also when one of what it is made of leaves its spot for it */
const fits = (g: Game, u: Doer, flow: Making) => hasRoom(g, ...GOES[flow], u) || (Object.keys((FLOWS[flow] as Make).takes) as ResourceId[]).some(k => k in RESOURCES && isA(k, GOES[flow][1]) && count(g.places[GOES[flow][0]], k) > 0)
const goesFor = (what: ResourceId) => isA(what, 'cable') ? GOES.wire : GOES.build
/** Where the things for that are, the first place first: what nobody buys any more goes off the stand */
const FROM: PlaceId[] = ['parts', 'stand', 'done', 'disks', 'rack']
/** The next thing that their table needs, and where there is one */
function toTable(g: Game, u: Doer, flow: Making): [PlaceId, What] | undefined {
    for (const what of Object.keys(missing(g.tables[u.table].lies, flow)) as What[]) {
        const from = FROM.find(k => g.places[k] && findAt(g, k, what) >= 0)
        if (from) return [from, what]
    }
    return
}
/** Too tired for work: one has to rest or sleep first */
export const isTired = (p: Person) => energyOf(p) < 5
/** So many computers that nobody buys any more may lie there, to be made into something better. The rest of the room is for that */
const OLD = 3
/** There is a place for the next one. All that is needed is there or on their table, or there is something to go on with */
export function canMake(g: Game, u: Doer = g.you, flow: Making = 'build'): boolean {
    const t = g.tables[u.table], [gives] = Object.keys((FLOWS[flow] as Make).gives) as ResourceId[], holds = u.job === flow && !!u.holds
    if (((FLOWS[flow] as Make).age ?? 0) > g.age || !fits(g, u, flow)) return false
    if (isOutdated(g, gives) && g.places.done.filter(o => o === gives).length >= OLD && !t.work && !t.ready && !holds) return false
    return !!t.work || !!t.ready || holds || Object.entries(missing(t.lies, flow)).every(([k, n]) => FROM.reduce((m, place) => m + (g.places[place] ? count(g.places[place], k as What) : 0), 0) >= n)
}
/** What all who work there get each day */
export const wagesOf = (g: Game) => hired(g).length * FLOWS.shop.gives.cash!
/** So much cash it takes to begin with it: its price, and what your workers get in two days, so that nobody leaves because of it */
export const agePrice = (g: Game) => (nextAge(g)?.costs.cash ?? 0) + 2 * wagesOf(g)
/** Who a building is online with, or -1. With two cables it is the better one, and of two that are as good the first */
export function lineOf(g: Game, route: number): number {
    const all = route < 0 ? [] : sides(g).filter(c => c.since[route] !== undefined && !c.over)
    return all.sort((a, b) => lineGrade(b) - lineGrade(a) || a.since[route]! - b.since[route]!)[0]?.side ?? -1
}
/** A cable of theirs would be of use there: nobody else has one, or theirs is better */
const wantsLine = (g: Game, route: number) => sides(g).every(c => c === g || c.over || c.since[route] === undefined || lineGrade(g) > lineGrade(c))
/** Somebody is online with this company: with a desktop, in a home that is connected */
export const isOnline = (g: Game, n: Npc) => owns(n, 'desktops') && lineOf(g, ROUTE_OF[n.id]) === g.side
export const online = (g: Game) => g.npcs.filter(n => isOnline(g, n)).length
/** The next piece of cable that somebody can put up: towards the home that you know and that takes the fewest. Not one that somebody else is at */
function nextWire(g: Game, u: Doer): number {
    const free = (i: number) => !g.wires[i] && !team(g).some(o => o !== u && o.wire === i && o.job === 'connect')
    if (u.wire !== undefined && u.wire >= 0 && free(u.wire)) return u.wire
    const open = netOf(g).routes.map(({house, wires}, i) => ({known: isFound(g, house) && wantsLine(g, i), left: wires.filter(k => !g.wires[k])})).filter(o => o.known && o.left.length).sort((a, b) => a.left.length - b.left.length)
    for (const {left} of open) {
        const i = left.find(free)
        if (i !== undefined) return i
    }
    return -1
}
/** What the improvements of a company do for all of them together: 1 is nothing */
export const teamHas = (g: Game, key: 'works' | 'walks' | 'sees') => BETTER.reduce((v, k) => owns(g.you, k) ? v * (trait(k, 'team')![key] ?? 1) : v, 1)
/** All improvements there are */
export const BETTER = things('improvements')
/** Those that can be had now, and are not there yet */
export const betterNow = (g: Game) => BETTER.filter(k => (trait(k, 'from') ?? 0) <= g.age && !owns(g.you, k))
const lineGrade = (g: Game) => BETTER.reduce((v, k) => v + (owns(g.you, k) ? trait(k, 'team')!.line ?? 0 : 0), 0)
/** Cash for something from outside: it goes to the people around, a little to each */
function paysAll(g: Game, cash: number) {
    const all = g.npcs.filter(n => n.doing !== 'works')
    all.forEach((n, i) => pay(g.you, n, Math.floor(cash / all.length) + (i < cash % all.length ? 1 : 0)))
}
/** What the next age costs, if there is one */
export const nextAge = (g: Game) => AGES[g.age + 1] as (typeof AGES)[number] | undefined
export const isOn = (g: Game, id: RoutineId) => !!g.you.routines[id]?.on
/** How much of the time for an answer is left, 1 to 0 */
export const timeLeft = (n: Npc) => 1 - n.wait / TIME.waits
/** All that they wanted to know is answered */
export const isConvinced = (n: Npc) => n.convinced >= questionsOf(n).length
export const canPay = (n: Npc) => amount(n.has, 'money') >= priceOf(wishOf(n)!.what)
/** There is room for a meal in them. Partly wasted if they are nearly full */
const MEAL = FLOWS.eat.gives.fed!, FULL = trait('fed', 'most')!
export const energyOf = (p: Person) => amount(p.has, 'energy'), fedOf = (p: Person) => amount(p.has, 'fed')
export const wantsMeal = (p: Person) => fedOf(p) <= FULL - MEAL + 5
/** At mealtimes people eat unless they are nearly full */
const PECKISH = FULL - MEAL / 2

/** A company at its start */
function newCompany(side: number): Company {
    const {x, y} = atTable(0, side)
    return {
        side, places: newPlaces(), tables: BASES[side].tables.map(() => ({lies: {}})), events: [], workers: [], notice: {}, age: 0, wires: NETS[side].wires.map(() => false), since: NETS[side].routes.map(() => undefined), seen: firstSeen(side), earned: 0, deals: 0,
        you: {...newPerson('main', {x, y}), table: 0, todo: [], worn: false, busy: false, opened: false, asleep: false, routines: {}, known: [], open: []},
    }
}
/** One company for each garage on the plan */
export function createGame(seed = 1, level: LevelId = 'normal', name = 'Your company'): Game {
    const g: Game = {
        ...newCompany(0), others: BASES.slice(1).map((_, i) => newCompany(i + 1)), seed, level, names: [name, ...BASES.slice(1).map((_, i) => COMPANIES[(seed + i) % COMPANIES.length])], tick: 0, net: {}, sales: [], log: [],
        npcs: NPCS.map((o, id) => {
            // at seven some sleep, and some are up and have eaten
            const {life} = o, h = HOMES[id], up = isUp(life, START), p = newPerson(o.kind, up ? h.seat : doorOf(h), o.owns)
            if (up && life.wakes < START) p.has.fed = Math.min(FULL, fedOf(p) + MEAL)
            return {
                ...p, id, name: o.name, faceX: h.looks.x, faceY: h.looks.y, doing: up ? 'home' : 'sleeps', wait: 0, outings: 0, spot: -1, shop: 0,
                ties: BASES.map(() => ({seen: false, age: 0, visits: 0})), convinced: 0, to: -1, shopped: false, tired: false,
            }
        }),
    }
    // some work there already, and are there
    for (const c of sides(g)) {
        const {mid} = baseOf(c), who = g.npcs.filter(o => !craftOf(o) && o.doing !== 'works' && (NPCS[o.id].building !== 'quarters' || NPCS[o.id].house.side === c.side))
        for (const n of who.sort((a, b) => far(HOMES[a.id].house, mid) - far(HOMES[b.id].house, mid)).slice(0, WORKERS.start)) {
            const w = hire(c, n)
            Object.assign(w, atTable(w.table, c.side), {todo: [], faceX: 0, faceY: 1000})
        }
        c.events = []
    }
    // an empty garage, and those who would work there look for something else
    if (level === 'alone') for (const c of sides(g).slice(1)) c.over = true
    return g
}

// ── moving ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Millimetres in a tick: in an hour of the game one gets about 56 metres far */
const SPEED = {walk: 280, comes: 220, strolls: 150}

function face(u: Person, x: number, y: number) {
    const dx = x - u.x, dy = y - u.y, d = Math.sqrt(dx * dx + dy * dy)
    if (!d) return
    u.faceX = Math.round(dx * 1000 / d)
    u.faceY = Math.round(dy * 1000 / d)
}

function walk(u: Person, speed = SPEED.walk) {
    let left = Math.round(speed * walkSpeed(u))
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

/** What takes a moment: lifting something, putting it down, paying */
function took(u: Person, ticks = TIME.lift): boolean {
    if (++u.lift < ticks) return false
    u.lift = 0
    return true
}

/** Goes to a place and takes the last one of it there: true when it is in the hands */
function take(g: Game, u: Person, place: PlaceId, what: What, i = findAt(g, place, what)): boolean {
    if (i < 0 || !isAt(g, u, beside(g, place, i))) return false
    const s = spotOf(g, place, i)
    face(u, s.x, s.y)
    if (!took(u)) return false
    u.holds = {what: g.places[place][i]!, n: 1, from: place}
    g.places[place][i] = undefined
    if (u === g.you) g.events.push('took')
    return true
}

/** Goes to a place with room, and puts there what is in the hands: true when it is done */
function put(g: Game, u: Person, place: PlaceId, i = room(g, place)): boolean {
    // no room: wait for it
    if (i < 0 || !isAt(g, u, beside(g, place, i))) return false
    const s = spotOf(g, place, i)
    face(u, s.x, s.y)
    if (!took(u)) return false
    g.places[place][i] = u.holds!.what
    u.holds = undefined
    g.events.push('put')
    return true
}

// ── you ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const atSite = (s: Point): Point => ({x: s.x, y: s.y + 1200})

/** Where each type of thing belongs that you hold: true when your hands are empty */
/** On their table, if what they make there needs it. The work begins when all is there. Nothing, if it does not */
function laysDown(g: Game, u: Doer): boolean | undefined {
    const flow = makingOf(u), t = g.tables[u.table]
    if (!flow || !u.holds!.from || t.work || t.ready || !Object.keys(missing(t.lies, flow)).some(k => isA(u.holds!.what, k as What))) return
    if (!isAt(g, u, atTable(u.table, g.side))) return false
    face(u, u.x, u.y + 1)
    if (!took(u)) return false
    lay(u, t.lies)
    t.work = begin(g, t.lies, flow)
    g.events.push('laid')
    return true
}
const BELONGS: Partial<Record<What, (g: Game, u: Doer) => boolean>> = {
    // on the stand or on their table when that is what they are doing, else to the finished ones
    computers: (g, u) => laysDown(g, u) ?? (u.job === 'code' && !g.places.desk[u.table] ? put(g, u, 'desk', u.table) : put(g, u, u.job === 'stock' && room(g, 'stand') >= 0 || room(g, 'done') < 0 && straight(g, u, u.holds!.what) ? 'stand' : 'done')),
    programs: (g, u) => laysDown(g, u) ?? put(g, u, u.job === 'stock' && room(g, 'rack') >= 0 ? 'rack' : 'disks'),
    // where the stand will be
    materials(g, u) {
        const s = g.stand!
        if (!isAt(g, u, atSite(s))) return false
        face(u, s.x, s.y)
        if (!took(u)) return false
        const planks: Amounts = {}
        lay(u, planks)
        s.work = begin(g, planks, 'stand')
        // from now on one walks around it
        for (const p of [...sides(g).flatMap(team), ...g.npcs]) if (p.path.length) p.path = findPath(g, p, p.path[p.path.length - 1])
        g.events.push('laid')
        return true
    },
    cable: (g, u) => put(g, u, 'cables'),
    // to the others at the back wall
    goods: (g, u) => laysDown(g, u) ?? put(g, u, 'parts'),
}
const unload = (g: Game, u: Doer) => !u.holds || rowFor(BELONGS, u.holds.what)!(g, u)

/** A tick of work of yours: true when all of it is done */
function works(g: Game, u: Doer, w: Work): boolean {
    u.busy = true
    const done = work(g, u, w, (AGES[g.age].speeds ?? 1) * teamHas(g, 'works'))
    if (done) g.events.push(done)
    return done === 'made'
}

/** Holds something on the way to where this flow brings it: from anywhere but there */
const isBringing = (u: Doer, {what, to}: Move) => !!u.holds && isA(u.holds.what, what) && u.holds.from !== to
/** There is one to carry, or already in your hands, and room for it */
const canCarry = (g: Game, id: MoveId, u: Doer) => canMove(g, id, u) || isBringing(u, FLOWS[id] as Move) && room(g, (FLOWS[id] as Move).to) >= 0
/** Carries one thing from one place to another, by the first of these flows that can be done */
const carries = (...ids: MoveId[]) => (g: Game, u: Doer) => {
    if (u.holds) {
        const flow = ids.map(id => FLOWS[id] as Move).find(f => isBringing(u, f))
        if (!unload(g, u) || !flow) return
        if (flow.teaches) gain(g, u, flow.teaches, 1)
        u.job = undefined
        return
    }
    const id = ids.find(k => canMove(g, k, u))
    if (id) take(g, u, (FLOWS[id] as Move).from, (FLOWS[id] as Move).what)
    else u.job = undefined
}

/** Gets what it takes, makes it at their table, and puts it with the finished ones. What was begun there before is finished first */
const makes = (flow: Making) => (g: Game, u: Doer) => {
    const t = g.tables[u.table], held = u.holds
    if (held) {
        // the finished one is with the others: done. Not so with one that they had taken from there
        if (unload(g, u) && !held.from) u.job = undefined
    } else if (!t.work && !t.ready) {
        // all of it may lie there already
        t.work = begin(g, t.lies, flow)
        if (t.work) return
        const next_ = toTable(g, u, flow)
        if (next_) take(g, u, ...next_)
        else u.job = undefined
    } else if (isAt(g, u, atTable(u.table, g.side))) {
        face(u, u.x, u.y + 1)
        if (t.work) {
            const {gives} = FLOWS[t.work.flow] as Make
            if (!works(g, u, t.work)) return
            t.ready = Object.keys(gives)[0] as ResourceId
            t.work = undefined
        } else if ((hasRoom(g, ...goesFor(t.ready!), u) || straight(g, u, t.ready!)) && took(u)) {
            u.holds = {what: t.ready!, n: 1}
            t.ready = undefined
            g.events.push('took')
        }
    }
}

/** Has done one of these: that is how one learns */
const learn = (g: Game, u: Doer, id: 'tend' | 'buy') => gain(g, u, (FLOWS[id] as Act).teaches!, 1)

/** What you can be told to do: when that is possible, and a tick of it. One order is one job: at its end you have none, and wait
 * for the next order. You can leave anything and come back to it later */
type DayJob = 'come' | 'lunch' | 'shop' | 'leave'
const WORK: Record<Exclude<Job, DayJob>, {can(g: Game, o: Order, u: Doer): boolean, run(g: Game, u: Doer): void}> = {
    build: {can: (g, _o, u) => canMake(g, u), run: makes('build')},
    // from a computer and a program
    desktop: {can: (g, _o, u) => canMake(g, u, 'desktop'), run: makes('desktop')},
    // from the copper of an old television
    wire: {can: (g, _o, u) => canMake(g, u, 'wire'), run: makes('wire')},
    // with a roll of cable to where the next piece belongs
    connect: {
        can: (g, _o, u) => (FLOWS.connect.age ?? 0) <= g.age && nextWire(g, u) >= 0 && (u.holds?.what === 'cable' || count(g.places.cables, 'cable') > 0),
        run(g, u) {
            const t = g.tables[u.table]
            if (u.holds && u.holds.what !== 'cable') return void unload(g, u)
            u.wire = nextWire(g, u)
            if (u.wire < 0) {
                if (!u.holds || unload(g, u)) u.job = undefined
                return
            }
            if (!u.holds) {
                if (count(g.places.cables, 'cable')) take(g, u, 'cables', 'cable')
                else u.job = undefined
                return
            }
            const {line} = netOf(g).wires[u.wire], a = line[line.length - 2], b = line[line.length - 1]
            // something may stand on that very spot
            const mid = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}
            if (far(u, mid) > 2 * MM) return void (u.path = findPath(g, u, mid))
            face(u, b.x, b.y)
            t.poles ??= begin(g, {}, 'connect')
            if (!works(g, u, t.poles!)) return
            t.poles = undefined
            g.wires[u.wire] = true
            u.wire = undefined
            u.used = (u.used ?? 0) + 1
            if (u.used >= ONLINE.roll) {
                made(g, {cable: 1}, -1)
                u.holds = undefined
                u.used = undefined
                u.job = undefined
            }
            g.events.push('put')
            g.since.forEach((then, i) => {
                if (then !== undefined || !isConnected(g, i)) return
                g.since[i] = g.tick
                g.events.push('online')
                // a cable to the house, and nothing to put it in: they come to see what you have
                for (const n of g.npcs) if (ROUTE_OF[n.id] === i) knows(g, n)
            })
        },
    },
    // you alone, at your table. It is paid when it begins, and all that you buy for it comes from the people around you
    advance: {
        can: (g, _o, u) => u === g.you && !!nextAge(g) && (!!g.plan || amount(u.has, 'money') >= agePrice(g)),
        run(g, u) {
            if (u.holds) unload(g, u)
            else if (isAt(g, u, atTable(u.table, g.side))) {
                face(u, u.x, u.y + 1)
                if (!g.plan) {
                    if (amount(u.has, 'money') < agePrice(g)) return void (u.job = undefined)
                    paysAll(g, nextAge(g)!.costs.cash!)
                    g.plan = begin(g, {}, 'advance')
                }
                if (!works(g, u, g.plan!)) return
                g.plan = undefined
                g.age++
                u.job = undefined
                g.events.push('age')
            }
        },
    },
    // at your table: something that helps all who work for you
    improve: {
        can: (g, o, u) => u === g.you && (!!g.order || (o.type === 'improve' && 'what' in o ? [o.what] : u.todo.filter(w => w.job === 'improve').map(w => w.what!)).some(k => betterNow(g).includes(k) && amount(u.has, 'money') >= priceOf(k))),
        run(g, u) {
            if (u.holds) return void unload(g, u)
            if (!isAt(g, u, atTable(u.table, g.side))) return
            face(u, u.x, u.y + 1)
            if (!g.order) {
                const what = u.todo.findLast(w => w.job === 'improve')?.what
                if (!what || amount(u.has, 'money') < priceOf(what)) return void (u.job = undefined)
                paysAll(g, priceOf(what))
                g.order = {what, work: begin(g, {}, 'improve')!}
            }
            if (!works(g, u, g.order.work)) return
            const {what} = g.order
            g.order = undefined
            gain(g, u, what, 1)
            if (trait(what, 'team')!.tells) for (const n of g.npcs) knows(g, n)
            u.job = undefined
            g.events.push('better')
        },
    },
    // planks from beside the garage, then a table and a sign
    stand: {
        can: (g, o) => g.stand ? !g.stand.open : o.type === 'stand' && o.x !== undefined && o.y !== undefined && canPlace(o.x, o.y, g.side),
        run(g, u) {
            const s = g.stand!
            if (u.holds) unload(g, u)
            else if (!s.work) take(g, u, 'woodpile', 'materials')
            else if (isAt(g, u, atSite(s))) {
                face(u, s.x, s.y)
                if (!works(g, u, s.work)) return
                s.work = undefined
                s.open = true
                u.job = undefined
                g.events.push('stand')
            }
        },
    },
    fetch: {can: (g, _o, u) => canCarry(g, 'fetch', u), run: carries('fetch')},
    stock: {can: (g, _o, u) => isBuilt(g) && SHOWS.some(id => canCarry(g, id, u)), run: carries(...SHOWS)},
    // at the computer on their table. The first time they take a finished one and keep it there
    code: {
        can: (g, _o, u) => canCode(g, u),
        run(g, u) {
            const t = g.tables[u.table], held = u.holds
            if (held) {
                // the new disk is with the others: done
                if (unload(g, u) && isA(held.what, 'programs') && !held.from) u.job = undefined
            } else if (!g.places.desk[u.table]) {
                const from = spare(g)
                if (from) take(g, u, ...from)
                else u.job = undefined
            } else if (isAt(g, u, atTable(u.table, g.side))) {
                face(u, u.x, u.y + 1)
                t.code ??= begin(g, {}, 'code')
                if (!works(g, u, t.code!)) return
                t.code = undefined
                u.holds = {what: Object.keys(FLOWS.code.gives)[0] as ResourceId, n: 1}
            }
        },
    },
    // at your place beside the stand, until you want something else. The rest is up to who comes
    tend: {
        // one is enough there
        can: (g, _o, u) => isBuilt(g) && forSale(g) > 0 && !team(g).some(o => o !== u && o.job === 'tend'),
        run(g, u) {
            if (u.holds) unload(g, u)
            // all is sold: nothing to stand there for
            else if (!forSale(g)) u.job = undefined
            else if (isAt(g, u, postAt(g.stand!))) {
                if (!u.opened) {
                    u.opened = true
                    learn(g, u, 'tend')
                    // who lives there sees from the window that it is open
                    for (const n of g.npcs) if (far(HOMES[n.id].house, g.stand!) < NEAR_HOME && wishOf(n, g.side)) knows(g, n)
                    g.events.push('stand')
                }
                const who = thoseWho(g, 'asks', 'pays')[0] ?? thoseWho(g, 'looks', 'thinks')[0]
                if (who) face(u, who.x, who.y)
                else face(u, u.x - 500, u.y + 1000)
            }
        },
    },
    // food, from who grows it
    buy: {
        can: (g, _o, u) => knowsFood(g) && amount(u.has, 'money') >= priceOf(waresOf(grower(g))) && isServing(grower(g)),
        run(g, u) {
            const n = grower(g, u), what = waresOf(n)
            u.from = n.id
            if (!isAt(g, u, counter(HOMES[n.id]))) return
            face(u, u.x, u.y - 1)
            const there = n.doing === 'home' && packs(n, what) > 0 && amount(u.has, 'money') >= priceOf(what)
            if (there && !took(u, TIME.pay)) return
            u.job = undefined
            if (!there) return void g.events.push('away')
            const held = u.holds
            u.holds = undefined
            shop(g, n, u)
            pocket(u)
            u.holds = held
            learn(g, u, 'buy')
            g.events.push('bought')
        },
    },
    eat: {
        can: (_g, _o, u) => owns(u, 'food') && fedOf(u) < FULL - 5,
        run(g, u) {
            if (u.holds) unload(g, u)
            else {
                // wherever they are
                if (!use(g, u, 'eat')) return
                u.job = undefined
                gain(g, u, 'canEat', 1)
                g.events.push('ate')
            }
        },
    },
    sleep: {
        can: () => true,
        run(g, u) {
            if (u.holds) unload(g, u)
            else if (isAt(g, u, baseOf(g).bed)) {
                u.asleep = true
                // until seven, by day until you have slept enough, or until you want something
                const hour = hourOf(g)
                if (hour !== START && !(hour > START && hour < 20 && energyOf(u) >= 100)) return
                u.asleep = false
                u.job = undefined
                gain(g, u, 'canSleep', 1)
                g.events.push('awake')
            }
        },
    },
    // one more post beside the path, if there is room and work for one more
    post: {
        can: g => postsFree(g) > 0,
        run(g, u) {
            const i = room(g, 'posts')
            if (u.holds) unload(g, u)
            else if (isAt(g, u, {x: baseOf(g).posts[i].x, y: baseOf(g).posts[i].y - 900})) {
                face(u, u.x, u.y + 1)
                g.notice.work ??= begin(g, {}, 'post')
                if (!works(g, u, g.notice.work!)) return
                g.notice.work = undefined
                g.places.posts[i] = 'post'
                g.events.push('put')
                u.job = undefined
            }
        },
    },
}
/** So many more job posts can be put up */
const postsFree = (g: Game) => Math.min(g.places.posts.filter(o => !o).length, WORKERS.most - hired(g).length - count(g.places.posts, 'post'))
/** The same less what you are about to put up */
export const postsLeft = (g: Game) => postsFree(g) - g.you.todo.filter(w => w.job === 'post').length
export const hired = (g: Game) => g.workers.filter(w => !w.quits)
/** Hard work: not when you are too tired */
const HARD: Job[] = ['build', 'stand', 'fetch', 'stock', 'code', 'desktop', 'wire', 'connect', 'advance', 'improve', 'post']
export const isTooHard = (g: Game, job: Job, u: Doer = g.you) => HARD.includes(job) && isTired(u)
/** The steps of each job, in words. The one you are at is the last one that is true; the first always is */
export const PLANS: Record<Job, [name: string, now?: (g: Game, u: Doer) => boolean][]> = {
    build: [['Get old TV'], ['To the table', (_g, u) => !!u.holds], ['Take apart', (g, u) => g.tables[u.table].work?.step === 0], ['Put together', (g, u) => (g.tables[u.table].work?.step ?? 0) > 0],
        ['Switch on', (g, u) => !!g.tables[u.table].ready || g.tables[u.table].work?.step === FLOWS.build.steps.length - 1], ['Carry out', (_g, u) => !!u.holds && isA(u.holds.what, 'computers')]],
    desktop: [['Get a computer'], ['Get a program', (g, u) => !!g.tables[u.table].lies.computer], ['Put the program in', (g, u) => g.tables[u.table].work?.flow === 'desktop'], ['Add a mouse', (g, u) => g.tables[u.table].work?.flow === 'desktop' && g.tables[u.table].work!.step > 1], ['Try it out', (g, u) => g.tables[u.table].ready === 'desktop' || g.tables[u.table].work?.flow === 'desktop' && g.tables[u.table].work!.step > 2], ['Carry out', (_g, u) => u.holds?.what === 'desktop']],
    wire: [['Get old TV'], ['Open it', (g, u) => g.tables[u.table].work?.flow === 'wire'], ['Pull out the copper', (g, u) => g.tables[u.table].work?.flow === 'wire' && g.tables[u.table].work!.step > 0], ['Roll it up', (g, u) => g.tables[u.table].work?.flow === 'wire' && g.tables[u.table].work!.step > 1], ['Put it down', (g, u) => g.tables[u.table].ready === 'cable' || u.holds?.what === 'cable']],
    connect: [['Get cable'], ['Carry it there', (_g, u) => u.holds?.what === 'cable'], ['Put up a pole', (g, u) => !!g.tables[u.table].poles], ['Hang up the cable', (g, u) => (g.tables[u.table].poles?.step ?? 0) > 0]],
    advance: [['Go to your table'], ['Think about it', g => !!g.plan], ['Draw a plan', g => (g.plan?.step ?? 0) > 0], ['Order what you need', g => (g.plan?.step ?? 0) > 1], ['Set it up', g => (g.plan?.step ?? 0) > 2]],
    improve: [['Go to your table'], ['Choose the best', g => !!g.order], ['Order it', g => (g.order?.work.step ?? 0) > 0]],
    stand: [['Get wood'], ['Carry it there', (_g, u) => !!u.holds], ['Build a table', g => !!g.stand?.work], ['Put up a sign', g => (g.stand?.work?.step ?? 0) > 1]],
    stock: [['Get one'], ['Put on the stand', (_g, u) => !!u.holds]],
    tend: [['Go to the stand'], ['Wait for people', (_g, u) => u.opened], ['Answer questions', g => thoseWho(g, 'asks').length > 0], ['Get the cash', g => thoseWho(g, 'pays').length > 0]],
    code: [['Bring a computer'], ['Go to the table', (g, u) => !!g.places.desk[u.table]], ['Think it up', (g, u) => g.tables[u.table].code?.step === 0], ['Type it in', (g, u) => (g.tables[u.table].code?.step ?? 0) > 0], ['Try it out', (g, u) => (g.tables[u.table].code?.step ?? 0) > 1], ['Copy to a disk', (g, u) => (g.tables[u.table].code?.step ?? 0) > 2 || !!u.holds && isA(u.holds.what, 'programs')]],
    fetch: [['Walk to the heap'], ['Pull one out', (_g, u) => !!u.lift && !u.holds], ['Carry to the office', (_g, u) => !!u.holds]],
    buy: [['Walk there'], ['Buy a bag', (_g, u) => u.lift > 0]],
    eat: [['Eat']],
    sleep: [['Go to bed'], ['Sleep', (_g, u) => u.asleep]],
    post: [['Go to the path'], ['Write it', g => !!g.notice.work], ['Put it up', g => (g.notice.work?.step ?? 0) > 0]],
    come: [['Come to the office']],
    lunch: [['Eat lunch']],
    shop: [['Go shopping'], ['Buy something', (_g, u) => u.lift > 0]],
    leave: [['Go home']],
}
/** Which step of your job you are at */
export const stepOf = (g: Game, job: Job, u: Doer = g.you) => PLANS[job].reduce((at, [, now], i) => now?.(g, u) ? i : at, 0)

/** Can be done now */
export function can(g: Game, o: Order, u: Doer = g.you): boolean {
    if (o.type === 'go' || o.type === 'routine' || o.type === 'stop') return true
    if (o.type === 'answer') return isMine(g) && asking(g).some(n => n.id === o.to)
    if (o.type === 'task' || o.type === 'dismiss') return hired(g).some(w => w.id === o.who)
    return !isTooHard(g, o.type, u) && JOBS[o.type].can(g, o, u)
}
/** Who you buy food from: once you are on the way, the one you have chosen. Else the nearest who will still be there when you come, or who is there now, or the nearest at all */
export function grower(g: Game, u: Doer = g.you): Npc {
    if (u.job === 'buy' && u.from !== undefined) return g.npcs[u.from]
    // only those that you have found
    const all = GROWERS.filter(i => !knowsFood(g) || isFound(g, HOMES[i].table)).map(i => g.npcs[i]).sort((a, b) => far(HOMES[a.id].table, u) - far(HOMES[b.id].table, u))
    return all.find(n => isServing(n) && stays(g, n, u)) ?? all.find(isServing) ?? all[0]
}
/** You have found somebody who sells food */
export const knowsFood = (g: Game) => GROWERS.some(i => isFound(g, HOMES[i].table))
/** There are old televisions where you have been */
export const knowsHeap = (g: Game) => findAt(g, 'heap', 'computerParts') >= 0
/** You have found somebody's home */
export const knowsPeople = (g: Game) => HOMES.some((h, i) => NPCS[i].building !== 'quarters' && isFound(g, h.house))
/** Somebody who looks out for you: they and the open stand see so far, and your lot is never out of sight */
export const eyes = (g: Game): Point[] => [...team(g).filter(u => !u.asleep && !(u as Worker).away), ...g.stand?.open ? [g.stand] : []]
export const sees = (all: Point[], p: Point, side = 0) => !VIEW.on || within(p, BASES[side].lot, 5000) || all.some(o => (o.x - p.x) ** 2 + (o.y - p.y) ** 2 < (VIEW.far * MM) ** 2)
/** All who sell food */
const GROWERS = NPCS.map((_, i) => i).filter(i => WARES[i] && isA(WARES[i]!, 'food'))

/** Which day it is, the first is 0 */
const dayOf = (g: Game) => Math.floor(clock(g) / DAY)
/** Somebody hears an answer of yours, and makes up their mind */
function hear(g: Game, n: Npc, choice: number) {
    const q = questionOf(n)!, good = q.good === choice
    n.heard = {asks: q.asks, words: q.answers[choice]}
    gain(g, g.you, 'canAnswer', 1)
    g.events.push(good ? 'good' : 'poor')
    n.answers = undefined
    if (good) n.convinced++
    else tieOf(g, n).poor = dayOf(g)
    if (good && !isConvinced(n)) ask(g, n)
    else next(n, good && canPay(n) ? 'pays' : 'thinks')
}
/** The next question, with its answers in some order */
function ask(g: Game, n: Npc) {
    const left = questionsOf(n)[n.convinced].answers.map((_, i) => i)
    n.answers = []
    while (left.length) n.answers.push(left.splice(Math.floor(random(g) * left.length), 1)[0])
    next(n, 'asks')
    g.events.push('asks')
}

function obey(g: Game, u: You, o: Order) {
    if (!can(g, o) && !(o.type in FLOWS && canGet(g, o.type as Job)) || o.type === 'post' && postsLeft(g) <= 0) return void g.events.push('empty')
    if (o.type === 'task' || o.type === 'dismiss') {
        const w = g.workers.find(p => p.id === o.who)!
        const had = w.task
        w.worn = false
        w.task = o.type === 'task' && o.job ? {job: o.job} : undefined
        if (o.type === 'dismiss') w.quits = true
        // something that is done once, and then their task goes on
        if (o.type === 'task' && o.job && !lasts(o.job)) {
            w.task = had
            if (o.job === 'stand') g.stand ??= {x: Math.round(o.x!), y: Math.round(o.y!), open: false}
            return want(w, {job: o.job})
        }
        // without a task they wait at their table
        if (!w.task && !w.away) want(w, {job: w.quits ? 'leave' : 'come'})
        return
    }
    if (o.type === 'answer') return hear(g, g.npcs[o.to], o.choice)
    if (o.type === 'routine') {
        if (o.set === 'remove') delete u.routines[o.id]
        else u.routines[o.id] = {on: o.set === 'on'}
        return
    }
    if (o.type === 'stop') {
        u.todo = u.todo.filter(w => w.job !== o.job)
        if (u.task?.job === o.job) u.task = undefined
        return
    }
    if (o.type === 'go') {
        // on foot: nothing else until you want it
        const p = g.workers.find(w => w.id === o.who) ?? u
        p.task = undefined
        p.todo = []
        begins(p)
        p.path = findPath(g, p, {x: Math.round(o.x), y: Math.round(o.y)})
        return
    }
    if (o.type === 'stand') g.stand ??= {x: Math.round(o.x!), y: Math.round(o.y!), open: false}
    want(u, {job: o.type, ...o.type === 'improve' ? {what: o.what} : {}}, 'once' in o && !!o.once || !lasts(o.type))
}
/** Can go on and on */
export const lasts = (job: Job) => !!(FLOWS[job] as Make).lasts
/** You want something: it is your task from now on, or comes before that. What a routine was about to do is over then, unless this is a routine too */
function want(u: Doer, w: Want, once = !lasts(w.job)) {
    // what you had begun yourself is still there afterwards
    if (once) u.todo = [...u.todo.filter(o => (o.job !== w.job || (FLOWS[w.job] as Make).stacks) && (w.routine || !o.routine)), w]
    else u.task = w
    // another task: what you had begun before is over, but not what your body asks for
    if (!once) u.todo = u.todo.filter(o => w.routine && o.routine)
    if (!w.routine) u.worn = false
}
/** Something new, from the beginning */
function begins(u: Doer, job?: Job) {
    u.asleep = u.opened = false
    u.job = job
    u.from = undefined
    u.lift = 0
    u.path = []
}
/** Can be done now, and you are not worn out */
const isReady = (g: Game, u: Doer, {job}: Want) => can(g, {type: job} as Order, u) && !(u.worn && HARD.includes(job))
/** Which work gets or makes this: from the tables */
const MAKER = Object.fromEntries((Object.keys(RESOURCES) as ResourceId[]).map(k => [k, (Object.keys(FLOWS) as Job[]).filter(id => lasts(id)).find(id => {
    const f = FLOWS[id] as Make | Move
    return f.kind === 'make' ? !!f.gives[k] : f.kind === 'move' && f.to === 'parts' && isA(k, f.what)
})])) as Partial<Record<ResourceId, Job>>
/** What is missing for a job: nowhere to be had, so that it cannot go on */
function lacks(g: Game, u: Doer, job: Job): What[] {
    if (job === 'connect') return nextWire(g, u) >= 0 && !count(g.places.cables, 'cable') ? ['cable'] : []
    if (job === 'code') return hasRoom(g, 'disks', 'programs', u) && !g.places.desk[u.table] && !spare(g) ? ['computer'] : []
    const flow = makingOf({...u, job})
    if (!flow || !fits(g, u, flow)) return []
    return (Object.entries(missing(g.tables[u.table].lies, flow)) as [What, number][]).filter(([k, n]) => FROM.reduce((m, at) => m + (g.places[at] ? count(g.places[at], k) : 0), 0) < n).map(([k]) => k)
}
/** Something is missing for what they shall do: then they get or make that first, and what is missing for it before. Only what you have learned */
function helps(g: Game, u: Doer, job: Job, deep = 0): Job | undefined {
    for (const what of lacks(g, u, job)) for (const k of things(what)) {
        const id = MAKER[k]
        if (!id || !amount(g.you.has, (FLOWS[id] as Make).teaches!)) continue
        const now = isReady(g, u, {job: id}) ? id : deep < 4 ? helps(g, u, id, deep + 1) : undefined
        if (now) return now
    }
    return
}
/** It can be done, or what is missing for it can be had: whoever does it gets that first */
export const canGet = (g: Game, job: Job, u: Doer = g.you) => can(g, {type: job} as Order, u) || !isTooHard(g, job, u) && (FLOWS[job] as Make).age !== undefined && (FLOWS[job] as Make).age! <= g.age && !!helps(g, u, job)
/** Up to which age people have heard of what is new: they hear of a thing once you have made the first. Until then they buy what they know */
function heard(g: Game): number {
    const unmade = WISHES.filter(w => w.age && !things(w.what).some(k => MAKER[k] && amount(g.you.has, (FLOWS[MAKER[k]!] as Make).teaches!))).map(w => w.age! - 1)
    return Math.min(g.age, ...unmade)
}
/** A job post that nobody is on the way to, or -1 */
const freePost = (g: Game) => hired(g).length >= WORKERS.most ? -1 : g.places.posts.findIndex((o, i) => !!o && !thoseWho(g, 'reads').some(p => p.post === i) && !g.npcs.some(p => p.goal?.post === i && p.goal.shop === g.side))
/** What you do now: the last thing that came up, and after all of those your task; what cannot be done has to wait. With nothing left you wait too */
function choose(g: Game, u: Doer) {
    // on foot, and nothing has come up
    if (u.path.length && !u.job && !u.todo.length && !u.task) return
    if (energyOf(u) >= 25) u.worn = false
    const all = [...u.todo].reverse()
    if (u.task) all.push(u.task)
    let first = all.find(w => w.job === u.job || isReady(g, u, w))
    if (!first && !u.worn) for (const w of all) {
        const job = helps(g, u, w.job)
        if (!job) continue
        u.todo.push(first = {job})
        break
    }
    // rests before the next piece of work, not after each bit of it
    if (!first && all.some(w => isTooHard(g, w.job, u))) u.worn = true
    if (u === g.you) g.you.routine = first?.routine
    if (first?.job !== u.job) begins(u, first?.job)
}

// ── your routines ────────────────────────────────────────────────────────────────────────────────────────────────────

/** What begins a routine is so now */
function isTime(g: Game, u: You, when: Trigger): boolean {
    if ('at' in when) return hourOf(g) === when.at
    if ('asked' in when) return isMine(g) && asking(g).length > 0
    // nobody gets up for it, and who is counting out the cash may finish that
    return !u.asleep && amount(u.has, when.low) <= when.to && !(isMine(g) && thoseWho(g, 'pays').length > 0)
}
/** You need it now */
const isNeeded = (g: Game, u: You, o: Opens) => 'at' in o ? hourOf(g) >= o.at : 'low' in o ? amount(u.has, o.low) <= o.to : 'high' in o ? amount(u.has, o.high) >= o.to : GROWERS.some(i => isA(WARES[i]!, o.found) && isFound(g, HOMES[i].table))
/** Those that you can have now: at the start, or from the first time that you did it yourself */
function addNew(g: Game, u: You) {
    for (const id of Object.keys(ROUTINES) as RoutineId[]) {
        const {after} = ROUTINES[id]
        if (u.known.includes(id) || after && !amount(u.has, after)) continue
        u.known.push(id)
        u.routines[id] = {on: true}
        if (after) g.events.push('added')
    }
    for (const k of things('skills')) {
        if (u.open.includes(k) || !trait(k, 'opens')?.some(o => isNeeded(g, u, o))) continue
        u.open.push(k)
        g.events.push('opened')
    }
}
/** What you would do by yourself now, but cannot */
export const stuck = (g: Game) => (Object.keys(ROUTINES) as RoutineId[]).filter(id => isOn(g, id) && 'low' in ROUTINES[id].when && isTime(g, g.you, ROUTINES[id].when) && !can(g, {type: ROUTINES[id].does} as Order))
/**
 * You do what is due by yourself. At a time of day that is once, and what you want after that comes first. What a level is about comes
 * first for as long as it is so low, whatever you want: to change that you pause the routine
 */
function follow(g: Game, u: You) {
    for (const id of Object.keys(ROUTINES) as RoutineId[]) {
        const mine = u.routines[id], {when, does} = ROUTINES[id]
        if (!mine?.on) continue
        const now = isTime(g, u, when)
        if (does === 'answer') {
            // the best of the answers, at once
            if (now) for (const n of asking(g)) hear(g, n, questionOf(n)!.good)
            continue
        }
        const due = now && can(g, {type: does} as Order)
        if (now && !due && 'at' in when) {
            u.skipped = id
            g.events.push('skipped')
        }
        if (!due || u.job === does || u.todo.some(w => w.job === does && w.routine)) continue
        want(u, {job: does, routine: id})
        g.events.push('routine')
    }
}

// ── buying from people ───────────────────────────────────────────────────────────────────────────────────────────────

/** Further than this one goes only for what cannot wait (mm) */
const FAR = 80 * MM
/** Later than this nobody expects a stand to be open */
const CLOSES = 20.5
/** From so near people talk to each other (mm) */
const TALK = 7 * MM
/** Who lives so near to the stand knows of it (mm) */
const NEAR_HOME = 30 * MM
/** So many hours one walks there. The way is a little longer than straight */
const hoursTo = (from: Point, to: Point) => far(from, to) * 1.25 / SPEED.walk / HOUR
/** Somebody will still be at home when one gets there */
function stays(g: Game, n: Npc, from: Point): boolean {
    const then = hourOf(g) + hoursTo(from, HOMES[n.id].table), l = lifeOf(n)
    return isUp(l, then) && !isOut(l, then)
}
/** So far it is from one to the other (mm) */
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
/** Who sells `what` for no more than `most`, is there, and has nobody else before them: the nearest, or any of so many nearest */
function seller(g: Game, p: Person, what: What, most = amount(p.has, 'money'), of = 1, not: number[] = []): number {
    const open: [number, number][] = []
    for (const n of g.npcs) {
        // nobody buys what they make themselves
        if (n === p || !isServing(n) || p.kind !== 'main' && 'id' in p && WARES[p.id as number] === WARES[n.id] || !isA(waresOf(n), what) || priceOf(waresOf(n)) > most || not.includes(n.id) || !stays(g, n, p)) continue
        // with something left to eat one rather waits for somebody near
        if (far(p, HOMES[n.id].table) > FAR && owns(p, 'food')) continue
        if (!g.npcs.some(o => o !== p && (o.doing === 'shops' || o.doing === 'buys') && o.to === n.id)) open.push([far(p, HOMES[n.id].table), n.id])
    }
    open.sort(([a], [b]) => a - b)
    return open.length ? open[of > 1 ? Math.floor(random(g) * Math.min(of, open.length)) : 0][1] : -1
}
/** Somebody buys what somebody sells. It is a long way for food: two bags, if there is cash and food for that */
function shop(g: Game, from: Npc, to: Person) {
    const what = waresOf(from)
    trade(g, from, to, what)
    if (isA(what, 'food') && packs(from, what) > 0 && amount(to.has, 'money') >= 2 * priceOf(what)) trade(g, from, to, what)
}
const isServing = (n: Npc) => n.doing === 'home' && !!craftOf(n) && packs(n, waresOf(n)) > 0

// ── those who work for you ───────────────────────────────────────────────────────────────────────────────────────────

/** For each their family, without them: places in NPCS */
const FAMILY = NPCS.map(({family}, i) => NPCS.flatMap((o, k) => k !== i && o.family === family ? [k] : []))
/** The same for everybody else in their building */
const NEIGHBOURS = NPCS.map(({house}, i) => NPCS.flatMap((o, k) => k !== i && o.house.col === house.col && o.house.row === house.row ? [k] : []))
/** Who has nothing to eat takes it from their family */
function shares(g: Game, n: Npc) {
    if (owns(n, 'food')) return
    const from = FAMILY[n.id].map(i => g.npcs[i]).find(o => amount(o.has, 'food') > 1), what = from && things('food').find(k => owns(from, k))
    if (!from || !what) return
    from.has[what]!--
    add(n.has, {[what]: 1})
}
/** Eats a meal at home, if they are hungry */
function eatsAtHome(g: Game, w: Worker) {
    if (wantsMeal(w)) shares(g, g.npcs[w.id])
    if (!owns(w, 'food') || !wantsMeal(w)) return
    made(g, spend(w.has, FLOWS.eat.takes), -1)
    gain(g, w, 'fed', MEAL)
}
/** Whoever works for you lives in the house on your land for that time, if there is one */
const QUARTERS = BASES.map((_, side) => NPCS.findIndex(n => n.building === 'quarters' && n.house.side === side))
/** What only workers do, by themselves */
const DAYS: Record<DayJob, {can(g: Game, o: Order, u: Doer): boolean, run(g: Game, u: Doer): void}> = {
    come: {
        can: () => true,
        run(g, u) {
            if (u.holds) unload(g, u)
            else if (isAt(g, u, atTable(u.table, g.side))) {
                face(u, u.x, u.y + 1)
                u.job = undefined
            }
        },
    },
    lunch: {
        can: (_g, _o, u) => owns(u, 'food'),
        run(g, u) {
            // wherever they are, and what they carry stays with them
            if (use(g, u, 'eat')) u.job = undefined
        },
    },
    // first their pay. Then food for the next days, and something nice when there is enough left
    shop: {
        can: () => true,
        run(g, u) {
            const w = u as Worker, wage = FLOWS.shop.gives.cash!
            // a roll of cable is for tomorrow too
            if (u.holds && u.holds.what !== 'cable') return void unload(g, u)
            if (!w.paid) {
                w.paid = true
                w.been = []
                w.to = -1
                if (amount(g.you.has, 'money') < wage) {
                    // once they can wait for it, but not a second time
                    w.quits = !!w.waits
                    w.waits = true
                    g.events.push(w.quits ? 'quit' : 'owes')
                    w.job = undefined
                    return
                }
                pay(g.you, w, wage)
                w.waits = false
                g.events.push('paid')
            }
            if (w.to < 0) {
                w.to = w.been.length > 2 ? -1 : amount(w.has, 'food') < 4 ? seller(g, w, 'food', undefined, 1, w.been) : amount(w.has, 'money') > 25 && !w.been.length ? seller(g, w, 'crafts', undefined, 3) : -1
                w.wait = 0
                if (w.to < 0) w.job = undefined
                return
            }
            if (!isAt(g, w, counter(HOMES[w.to]))) return
            face(w, w.x, w.y - 1)
            const n = g.npcs[w.to], there = isServing(n) && amount(w.has, 'money') >= priceOf(waresOf(n))
            if (++w.wait < (there ? TIME.pay : TIME.patience)) return
            if (there) {
                const held = w.holds
                w.holds = undefined
                shop(g, n, w)
                pocket(w)
                w.holds = held
            }
            w.been.push(w.to)
            w.to = -1
        },
    },
    leave: {
        can: () => true,
        run(g, u) {
            const w = u as Worker
            if (w.holds && w.holds.what !== 'cable') unload(g, w)
            else if (isAt(g, w, doorOf(HOMES[QUARTERS[g.side] < 0 ? w.id : QUARTERS[g.side]]))) {
                w.job = undefined
                w.todo = []
                w.away = true
                eatsAtHome(g, w)
            }
        },
    },
}
const JOBS = {...WORK, ...DAYS}
/** What somebody does in a tick, on foot or at a job */
function acts(g: Game, u: Doer) {
    u.busy = false
    if (u.path.length) return walk(u, SPEED.walk * teamHas(g, 'walks'))
    if (!u.job) return
    const {job} = u
    JOBS[job].run(g, u)
    // done: one thing less to do
    if (!u.job) {
        const i = u.todo.findLastIndex(w => w.job === job)
        if (i >= 0) u.todo.splice(i, 1)
    } else if (HARD.includes(job) && energyOf(u) <= 0) {
        // nothing left in the middle of it: that is it for now
        begins(u)
        u.worn = true
        g.events.push('tired')
    }
}
/** What you hear of what a worker does. The small sounds of their work are not for you */
const HEARD: GameEvent[] = ['owes', 'quit', 'paid', 'good', 'poor', 'sold', 'trade']
/** A tick of somebody who works for you */
function toils(g: Game, w: Worker) {
    const hour = hourOf(g)
    if (w.away) {
        age(g, w, 'asleep')
        if (hour !== WORKDAY[0].when.at) return
        w.away = w.paid = false
        eatsAtHome(g, w)
    }
    const before = g.events.length
    age(g, w, stateOf(w))
    acts(g, w)
    if (!w.away) {
        // the last of the same hour is the last thing they do
        for (const o of [...WORKDAY].reverse()) if (hour === o.when.at && JOBS[o.does].can(g, {type: o.does} as Order, w)) want(w, {job: o.does})
        if (w.opened) for (const n of asking(g)) hear(g, n, questionOf(n)!.good)
    }
    if (!w.away) choose(g, w)
    g.events = [...g.events.slice(0, before), ...g.events.slice(before).filter(e => HEARD.includes(e))]
}
/** Somebody without work takes a job post: from now on they work for you */
function hire(g: Game, n: Npc): Worker {
    // what they have just bought is theirs, not yours
    pocket(n)
    const {x, y, faceX, faceY, has, holds, kind} = n
    // the same person, and all that is theirs
    const w: Worker = {table: g.tables.findIndex((_, i) => i > 0 && !g.workers.some(o => o.table === i)), x, y, faceX, faceY, has, holds, kind, path: [], lift: 0, id: n.id, name: n.name, todo: [], worn: false, asleep: false, opened: false, busy: false, away: false, quits: false, paid: false, to: -1, been: [], wait: 0}
    want(w, {job: 'come'})
    g.workers.push(w)
    n.path = []
    n.shop = g.side
    next(n, 'works')
    g.events.push('hired')
    return w
}
/** Who does not work for you any more lives as before */
function isFree(g: Game, w: Worker) {
    const n = g.npcs[w.id]
    Object.assign(n, {x: w.x, y: w.y, has: w.has, holds: w.holds, goal: undefined, spot: -1})
    next(n, 'sleeps')
}

// ── the others ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Between 0 and 1, the next one in a row that `seed` starts */
function random(g: Game): number {
    g.seed = g.seed * 16807 % 2147483647
    return g.seed / 2147483647
}
const oneOf = <T>(g: Game, a: T[]): T | undefined => a[Math.floor(random(g) * a.length)]
/** One of so many that are nearest to somebody's house */
const nearby = <T extends Point>(g: Game, n: Npc, a: T[], of: number): T | undefined => oneOf(g, [...a].sort((p, q) => far(p, HOMES[n.id].house) - far(q, HOMES[n.id].house)).slice(0, of))
/** A seat there that nobody sits on or goes to */
function seatIn(g: Game, o: Garden | undefined, stay = 14 * TICKS): Goal | undefined {
    const seat = o && oneOf(g, o.benches.filter(b => !g.npcs.some(p => p.goal?.x === b.x && p.goal.y === b.y)))
    return seat && {what: 'garden', ...seat, stay}
}
/** What somebody can spend for fun: not what they need for food, and not what they save up for something of yours */
function forFun(n: Npc): number {
    const w = n.ties.map((t, i) => t.visits ? wishOf(n, i) : undefined).find(Boolean)
    return amount(n.has, 'money') - 12 - (w ? priceOf(w.what) : 0)
}

/** Straight there leads over the land of a company */
const crosses = (a: Point, b: Point) => Array.from({length: 40}, (_, i) => i / 39).some(k => landOf({x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k}, -2 * MM) >= 0)
/** The way from somebody's home to a garden leads over the land of a company. Neither of them moves: worked out once */
const OVER = new Map<string, boolean>()
function leadsOver(g: Game, n: Npc, garden: number): boolean {
    const key = `${n.id} ${garden}`, known = OVER.get(key)
    if (known !== undefined) return known
    const from = doorOf(HOMES[n.id]), way = findPath(g, from, GARDENS[garden].benches[0]), over = way.some((p, i) => crosses(i ? way[i - 1] : from, p))
    OVER.set(key, over)
    return over
}
/** They know of this company from now on */
const knows = (g: Game, n: Npc) => tieOf(g, n).visits = Math.max(1, tieOf(g, n).visits)
/** The nearest company where that is so */
const nearestOf = (g: Game, n: Npc, is: (c: Game) => Point | undefined): Game | undefined => sides(g).filter(c => is(c)).sort((a, b) => far(is(a)!, n) - far(is(b)!, n))[0]

/** What somebody can go out for: where that is, or nothing if it cannot be done now */
const ERRANDS: Record<ErrandId, (g: Game, n: Npc) => Goal | undefined> = {
    // still thinking about something, and able to pay it now: back to the stand, for that
    stand(g, n) {
        const c = nearestOf(g, n, o => {
            const w = wishOf(n, o.side), t = tieOf(o, n)
            return w && !t.seen && t.poor !== dayOf(g) && t.visits && amount(n.has, 'money') >= priceOf(w.what) && isBuilt(o) && count(o.places[placeFor(w.what)], w.what) && hourOf(g) + hoursTo(n, o.stand!) < CLOSES ? o.stand : undefined
        })
        return c && {what: 'stand', x: c.stand!.x, y: c.stand!.y + 2600, stay: HOUR, looks: {x: 0, y: -1000}, shop: c.side}
    },
    garden(g, n) {
        return seatIn(g, nearby(g, n, GARDENS.filter((o, i) => o.host === undefined && far(o, HOMES[n.id].house) < FAR && !leadsOver(g, n, i)), 3))
    },
    // where one pays: first to who runs it, and with what one has bought to a seat
    treat(g, n) {
        if (goShopping(g, n, 'treats', forFun(n), 3)) return {what: 'treat', x: n.x, y: n.y, stay: 0, looks: {x: 0, y: 1000}}
        return
    },
    visit(g, n) {
        const who = nearby(g, n, g.npcs.filter(o => o !== n && o.doing === 'home' && craftOf(o) && !g.npcs.some(q => q !== n && q.goal?.who === o.id)), 5)?.id
        if (who === undefined) return
        const c = counter(HOMES[who])
        return {what: 'visit', x: c.x - 1100, y: c.y - 200, stay: 9 * TICKS, looks: {x: 700, y: -700}, who}
    },
    // to look for work: at your job posts, one for each of them, else anywhere on the field
    seek(g, n) {
        const c = nearestOf(g, n, o => freePost(o) >= 0 ? baseOf(o).posts[freePost(o)] : undefined)
        if (c) {
            const post = freePost(c), {x, y} = baseOf(c).posts[post]
            return {what: 'seek', x, y: y + 900, stay: TIME.rest, looks: {x: 0, y: -1000}, post, shop: c.side}
        }
        for (;;) {
            const p = {x: Math.round(FIELD.x + (0.05 + random(g) * 0.9) * FIELD.w), y: Math.round(FIELD.y + (0.05 + random(g) * 0.9) * FIELD.h)}
            // not on anybody's land, unless there is a post
            if (!blocked(g, p) && landOf(p, 8000) < 0) return {what: 'seek', ...p, stay: TIME.rest, looks: {x: 0, y: 1000}}
        }
    },
    // not far from home
    roam(g, n) {
        const h = HOMES[n.id].house
        for (;;) {
            const p = {x: Math.round(h.x + (random(g) * 50 - 22) * MM), y: Math.round(h.y + (random(g) * 46 - 20) * MM)}
            if (!blocked(g, p)) return {what: 'roam', ...p, stay: TIME.rest, looks: {x: 0, y: 1000}}
        }
    },
}
function nextGoal(g: Game, n: Npc): Goal | undefined {
    const l = lifeOf(n), hour = hourOf(g), until = l.out.find(([from, to]) => hour >= from && hour < to)?.[1] ?? hour, inTime = (o: Goal) => hour + hoursTo(n, o) < until
    const goal = (l.goes.includes('seek') && sides(g).some(c => freePost(c) >= 0) ? ERRANDS.seek(g, n) : undefined) ?? ERRANDS.stand(g, n) ?? ERRANDS[l.goes[n.outings++ % l.goes.length]](g, n) ?? ERRANDS.garden(g, n)
    // they have gone to buy something first
    if (n.doing !== 'strolls') return
    if (goal && (goal.what === 'stand' || goal.post !== undefined || inTime(goal))) return goal
    // too late for that way: some steps, if there is time for them
    for (let i = 0; i < 8; i++) {
        const some = ERRANDS.roam(g, n)!
        if (inTime(some)) return some
    }
    return
}

function next(n: Npc, doing: Doing) {
    n.wait = n.lift = 0
    n.doing = doing
}
/** Something that takes a while on the spot */
function waited(n: Npc, ticks: number): boolean {
    if (++n.wait < ticks) return false
    n.wait = 0
    return true
}
/** Off to buy `what`, or something nice: false if nobody sells it now */
function goShopping(g: Game, n: Npc, what: What, most?: number, of?: number): boolean {
    const to = seller(g, n, what, most, of)
    // for fun only if there is time to come home before bed
    if (to < 0 || !isA(waresOf(g.npcs[to]), 'food') && planned(lifeOf(n), hourOf(g)) + hoursTo(n, HOMES[to].table) + hoursTo(HOMES[to].table, HOMES[n.id].table) > lifeOf(n).sleeps) return false
    n.to = to
    next(n, 'shops')
    return true
}
/** Goes on with the walk */
function leaves(n: Npc) {
    n.spot = -1
    n.answers = undefined
    next(n, 'strolls')
}
/** You are not there any more: they go on */
function closed(g: Game, n: Npc): boolean {
    if (isOpen(g)) return false
    leaves(n)
    return true
}
/** A place on the stand with what they want, that nobody stands before */
function unclaimed(g: Game, n: Npc): number {
    const w = wishOf(n, g.side)
    if (!w || !isOpen(g)) return -1
    const place = placeFor(w.what)
    return g.places[place].findIndex((o, i) => o && isA(o, w.what) && !g.npcs.some(p => p.shop === g.side && p.spot === i && placeFor(wishOf(p)!.what) === place))
}

/** A tick of what somebody is doing. All of them but the walk begin when they have arrived */
const DOES: Record<Doing, (g: Game, n: Npc) => void> = {
    sleeps(g, n) {
        // who went to bed early sleeps on until the morning
        const life = lifeOf(n), hour = hourOf(g)
        if (!isUp(life, hour) || planned(life, hour) >= life.dinner) return
        n.shopped = false
        n.tired = false
        next(n, 'back')
    },
    bed(g, n) {
        if (isAt(g, n, doorOf(HOMES[n.id]))) next(n, 'sleeps')
    },
    eats(g, n) {
        if (!use(g, n, 'eat')) return
        next(n, 'home')
        g.events.push('ate')
    },
    home(g, n) {
        const life = lifeOf(n), hour = hourOf(g), now = planned(life, hour), out = isOut(life, hour)
        if (!isUp(life, hour)) return next(n, 'bed')
        // after getting up and in the evening, or when they are really hungry
        const mealtime = now < life.wakes + 4 || now >= life.dinner && now < life.dinner + 3
        if (mealtime && fedOf(n) <= PECKISH || isLow(n, 'fed')) shares(g, n)
        // what the family has is for all of them, and one of them goes to buy more
        const food = amount(n.has, 'food'), all = FAMILY[n.id].reduce((sum, i) => sum + amount(g.npcs[i].has, 'food'), food)
        if (food && (mealtime && fedOf(n) <= PECKISH || isLow(n, 'fed'))) return next(n, 'eats')
        // food first, when it runs low; then something nice, if there is no computer to save for; then out for something else
        if ((all < 1 || out && all < 3 * (FAMILY[n.id].length + 1)) && n.wait % TICKS === 0 && !FAMILY[n.id].some(i => g.npcs[i].doing === 'shops' || g.npcs[i].doing === 'buys') && goShopping(g, n, 'food')) return
        // not for the last hour of it: one would only turn around
        if (out && isOut(life, hour + 1)) {
            // once a day, or more often with a lot of cash
            if ((!n.shopped || forFun(n) > 50) && goShopping(g, n, 'crafts', forFun(n), 8)) {
                n.shopped = true
                return
            }
            for (const t of n.ties) t.seen = false
            n.goal = undefined
            return next(n, 'strolls')
        }
        n.wait++
        // nothing left: a rest, or in the evening to bed
        if (n.tired ? energyOf(n) >= 25 : !!craftOf(n) && isSpent(n, craftOf(n)!)) n.tired = !n.tired
        if (n.tired && now >= life.dinner) return next(n, 'bed')
        if (n.tired) return
        const craft = craftOf(n)
        // without work one has all day
        if (!craft) return
        const {most, gives} = FLOWS[craft] as Make
        // a piece now and then, while there is room beside the table
        if (isResting(life, hour) || packs(n, waresOf(n)) >= most!) return
        n.work ??= begin(g, n.has, craft)
        if (!n.work) {
            // something for it is missing: they get it from whoever makes it
            if (n.wait % TICKS === 0) (Object.keys(missing(n.has, craft)) as What[]).some(k => goShopping(g, n, k))
        } else if (work(g, n, n.work) === 'made') {
            add(n.has, gives)
            n.work = undefined
        }
    },
    strolls(g, n) {
        const out = isOut(lifeOf(n), hourOf(g)), all = sides(g)
        if (!craftOf(n)) for (const c of all) {
            // a job post, and nobody else on the way to it
            const post = hired(c).length >= WORKERS.most ? -1 : c.places.posts.findIndex((o, i) => o && far(baseOf(c).posts[i], n) < SIGHT && !thoseWho(c, 'reads').some(p => p.post === i))
            if (post >= 0) {
                n.post = post
                n.shop = c.side
                n.path = []
                n.goal = undefined
                return next(n, 'reads')
            }
        }
        const spots = all.map(c => !c.stand || far(c.stand, n) > SIGHT * teamHas(c, 'sees') || !wishOf(n, c.side) || tieOf(c, n).seen || tieOf(c, n).poor === dayOf(g) ? -1 : unclaimed(c, n)), side = spots.findIndex(i => i >= 0)
        if (side >= 0) {
            // what is that there?
            n.shop = side
            n.spot = spots[side]
            n.path = []
            n.goal = undefined
            next(n, 'comes')
        } else if (!out && (n.goal?.what === 'roam' || n.goal?.what === 'seek' && (n.goal.post === undefined || !all[n.goal.shop!].places.posts[n.goal.post]))) {
            // time to go home. Who has set out for a garden or a neighbour still gets there, and stays a while
            n.path = []
            n.goal = undefined
        } else if (n.path.length) walk(n, n.goal?.what === 'roam' ? SPEED.strolls : SPEED.comes)
        else if (!n.goal) {
            // on to the next thing, while there is time
            if (!out) return next(n, 'back')
            n.goal = nextGoal(g, n)
            if (!n.goal && n.doing === 'strolls') next(n, 'back')
        } else if (isAt(g, n, n.goal)) {
            face(n, n.x + n.goal.looks.x, n.y + n.goal.looks.y)
            if (!waited(n, n.goal.stay)) return
            // what they have bought for it is used up now
            if (n.holds) usesUp(g, n)
            // once a day is enough, also when it was closed
            if (n.goal.what === 'stand') n.ties[n.goal.shop!].seen = true
            // who sees at a neighbour's what they want knows of it from then on
            if (n.goal.who !== undefined) for (const c of all) if (wishOf(n, c.side) && owns(g.npcs[n.goal.who], wishOf(n, c.side)!.what)) knows(c, n)
            n.goal = undefined
        }
    },
    comes(g, n) {
        const s = spotOf(g, placeFor(wishOf(n)!.what), n.spot)
        if (closed(g, n) || !isAt(g, n, {x: s.x, y: s.y + 1700})) return
        face(n, s.x, s.y)
        next(n, 'looks')
        g.events.push('sees')
    },
    // a first look, then what they want to know. Who knows it all already has only been saving up
    looks(g, n) {
        if (closed(g, n) || !waited(n, TIME.look)) return
        tieOf(g, n).visits++
        tieOf(g, n).seen = true
        n.heard = undefined
        if (!isConvinced(n)) ask(g, n)
        else next(n, canPay(n) ? 'pays' : 'thinks')
    },
    // they wait for what you say, but not for ever
    asks(g, n) {
        if (closed(g, n) || !waited(n, TIME.waits)) return
        leaves(n)
        g.events.push('left')
    },
    // says why not, and goes on
    thinks(_g, n) {
        if (waited(n, TIME.answer)) leaves(n)
    },
    pays(g, n) {
        if (closed(g, n)) return
        const who = keeper(g)!
        face(n, who.x, who.y)
        if (!waited(n, TIME.decide)) return
        const {what} = wishOf(n)!, cash = priceOf(what)
        pay(n, g.you, cash)
        g.earned += cash
        g.deals++
        g.sold = {what: g.places[placeFor(what)][n.spot]!, cash}
        next(n, 'fetches')
        g.events.push('sold')
    },
    fetches(g, n) {
        const {what} = wishOf(n)!
        if (!take(g, n, placeFor(what), what, n.spot)) return
        n.spot = -1
        n.doing = 'brings'
    },
    shops(g, n) {
        if (!isAt(g, n, counter(HOMES[n.to]))) return
        face(n, n.x, n.y - 1)
        next(n, 'buys')
    },
    buys(g, n) {
        // the neighbour may have left: then another time
        const from = g.npcs[n.to], there = isServing(from)
        if (there && !waited(n, TIME.pay)) return
        if (there) shop(g, from, n)
        // with a treat to a seat there
        const place = GARDENS.find(o => o.host === n.to), seat = there && isA(waresOf(from), 'treats') ? seatIn(g, place, place?.what === 'cinema' ? 20 * TICKS : 12 * TICKS) : undefined
        next(n, seat ? 'strolls' : 'back')
        n.goal = seat
    },
    reads(g, n) {
        const i = n.post!
        if (!g.places.posts[i]) return next(n, 'strolls')
        const {x, y} = baseOf(g).posts[i]
        if (!isAt(g, n, {x, y: y + 900})) return
        face(n, n.x, n.y - 1)
        if (!waited(n, TIME.look)) return
        g.places.posts[i] = undefined
        made(g, {post: 1}, -1)
        hire(g, n)
    },
    works: () => {},
    brings: goesHome,
    back: goesHome,
}
/** A treat is gone when one has had it */
function usesUp(g: Game, n: Npc) {
    if (!n.holds || !isA(n.holds.what, 'treats')) return
    made(g, {[n.holds.what]: n.holds.n}, -1)
    n.holds = undefined
}
function goesHome(g: Game, n: Npc) {
    const h = HOMES[n.id]
    if (!isAt(g, n, h.seat)) return
    face(n, n.x + h.looks.x, n.y + h.looks.y)
    usesUp(g, n)
    if (n.holds && !took(n)) return
    // what they wanted from you. The next wish begins from the beginning
    if (n.doing === 'brings') {
        g.events.push('home')
        n.convinced = 0
        // the old one goes to a scrap heap. What is in it is as good as an old television
        const old = n.holds && WISHES.find(w => w.instead && isA(n.holds!.what, w.what))?.instead, k = old && things(old).find(o => o !== n.holds!.what && owns(n, o)), free = g.places.heap.lastIndexOf(undefined)
        if (k) {
            made(g, {[k]: 1}, -1)
            add(n.has, {[k]: -1})
            if (free >= 0) {
                g.places.heap[free] = 'tv'
                made(g, {tv: 1})
            }
        }
        // they know where you are now
        tieOf(g, n).visits = 1
        // everybody in the building hears of it, and comes to see it when they have the cash
        for (const i of NEIGHBOURS[n.id]) {
            const w = wishOf(g.npcs[i], g.side)
            if (n.holds && w && isA(n.holds.what, w.what)) knows(g, g.npcs[i])
        }
        n.heard = undefined
    }
    pocket(n)
    next(n, 'home')
}

// ── a tick ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What you are doing, as far as your body is concerned. With nothing to do you rest */
const stateOf = (u: Doer): State => u.asleep ? 'asleep' : u.holds ? 'carrying' : u.job || u.path.length ? 'awake' : 'resting'
function npcState(g: Game, n: Npc): State {
    if (n.doing === 'sleeps') return 'asleep'
    if (n.holds) return 'carrying'
    const sits = n.doing === 'strolls' && n.goal?.what === 'garden' && !n.path.length
    return sits || n.doing === 'home' && (n.tired || isResting(lifeOf(n), hourOf(g))) ? 'resting' : 'awake'
}

/** What people do at a stand or a job post: that is a matter of the company it belongs to */
const DEALS: Doing[] = ['comes', 'looks', 'asks', 'thinks', 'pays', 'fetches', 'brings', 'reads']
/** The first half of a tick of a company: who runs it */
function leads(g: Game, orders: Order[]) {
    const u = g.you
    for (const o of orders) obey(g, u, o)
    if (orders.length) choose(g, u)
    age(g, u, stateOf(u))
    acts(g, u)
    addNew(g, u)
    follow(g, u)
    choose(g, u)
}
/** Whoever works for a company tells the people they meet, and those at home where they walk past, of the stand */
function tells(g: Game) {
    const all = team(g).filter(u => !u.asleep && !(u as Worker).away)
    let homes = 0
    for (const n of g.npcs) {
        if (tieOf(g, n).visits || n.doing === 'works' || n.doing === 'sleeps' || !wishOf(n, g.side)) continue
        const home = n.doing === 'home' || n.doing === 'eats', p = home ? HOMES[n.id].house : n
        if (!all.some(u => far(p, u) < (home ? 2 * TALK : TALK))) continue
        knows(g, n)
        if (home) homes++
    }
    if (homes) g.events.push('told')
}
/** The second half: what comes in, what people hear of it, and those who work there */
function goesOn(g: Game) {
    const u = g.you
    // who is online pays for it every morning
    if (hourOf(g) === ONLINE.at) {
        let bill = 0
        for (const n of g.npcs) if (n.doing !== 'works' && isOnline(g, n) && amount(n.has, 'money') >= ONLINE.pays) {
            pay(n, u, ONLINE.pays)
            bill += ONLINE.pays
        }
        if (bill) {
            g.bill = bill
            g.earned += bill
            g.events.push('bill')
        }
    }
    // they hear of the new age, but not in the middle of buying something
    const news = heard(g)
    for (const n of g.npcs) if (tieOf(g, n).age < news && !(n.shop === g.side && (n.spot >= 0 || DEALS.includes(n.doing)))) {
        tieOf(g, n).age = news
        n.convinced = 0
    }
    for (const w of [...g.workers]) toils(g, w)
    if (VIEW.on && g.tick % 5 === 0) for (const p of eyes(g)) lookAround(g, p)
    if (g.tick % TICKS === 0 && isBuilt(g)) tells(g)
    // who does not come back lives as before
    for (const w of g.workers.filter(o => o.away && o.quits)) isFree(g, w)
    g.workers = g.workers.filter(w => !(w.away && w.quits))
    // nothing left in them, and nothing left to eat
    if (fedOf(u) <= 0 && !owns(u, 'food')) {
        g.over = true
        g.events.push('over')
        // it is closed now, and all who worked there are free
        for (const w of g.workers) w.quits = true
    }
}
/** One tick (1/20 s). Your orders, and those of each other company */
export function step(g: Game, ...orders: Order[][]): Game {
    const all = sides(g)
    for (const c of all) c.events = []
    g.sales = []
    // it goes on without another company, but not without you
    if (g.over) return g
    g.tick++
    for (const n of g.npcs) if (n.doing !== 'works') age(g, n, npcState(g, n))
    all.forEach((c, i) => {
        if (!c.over) leads(c, orders[i] ?? [])
    })
    for (const n of g.npcs) {
        const c = DEALS.includes(n.doing) ? all[n.shop] : g
        if (n.path.length && n.doing !== 'strolls') walk(n, n.doing === 'comes' ? SPEED.comes : SPEED.walk)
        else DOES[n.doing](c, n)
    }
    for (const c of all) {
        if (!c.over) goesOn(c)
        else if (c.workers.length) {
            for (const w of c.workers) isFree(c, w)
            c.workers = []
        }
    }
    if (clock(g) % DAY === 0) g.log.push(all.map(c => [c.earned, online(c)]))
    // the first with enough people online has won
    if (g.tick % TICKS === 0 && !all.some(c => c.won)) for (const c of all) if (c.age > 1 && online(c) >= ONLINE.wins) {
        c.won = true
        c.events.push('won')
        break
    }
    return g
}
