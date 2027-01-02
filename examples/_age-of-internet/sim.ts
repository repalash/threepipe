/**
 * What people do. The whole game is one chain: somebody brings metal, wires and chips from the scrap heaps to an office, somebody makes them into a
 * computer, and somebody sells it at a stand. The cash buys more people, more stands and better things. A company is given three kinds of orders:
 * what somebody is, where somebody goes, and what to buy. Everybody else lives by a plan of their day, and buys a computer when they see one.
 *
 * No 3D in here. What there is, is in the tables of `data.ts`; `engine.ts` runs them; `map.ts` is where it all stands. The
 * same orders give the same game on every machine: time is ticks (20 a second), places are whole millimetres.
 */
import {AGES, COMPANIES, DATA, DAY, ErrandId, FIRMS, FlowId, FLOWS, GOODS, GROWS, GoodId, HOUR, Job, LevelId, Life, LIST, LOAD, NEWCOMERS, NPCS, ONLINE, phaseAt, PlaceId, ResourceId, RoleId, ROLES, SIZES, STAGES, StageId, START, State, Stuff, STUFF, StuffId, THROWN, TICKS, TIME, UP, VIEW, WAGE, What, Wish, WISHES, YEARS} from './data.js'
import {Hire, Stuck, add, age, amount, begin, clock, Company, count, Desk, Doer, Doing, freeIn, Game, Goal, InOffice, Hall, hourOf, isSpent, lay, made, missing, newHall, newPerson, newStand, newToday, morePlaces, MOST, newPlaces, Npc, OfficeAt, officeOf, packs, pay, Person, pocket, roomAt, isA, isLow, placesOf, priceOf, rowFor, seats, sides, Stand, tablesOf, Tie, trade, things, trait, use, walkSpeed,
    Work, work, Worker,
} from './engine.js'
import {officeAt, rowOf, atTable, BASES, baseOf, beside, blocked, canPlace, counter, doorOf, EACH, FIELD, findPath, firstSeen, inOffice, isConnected, kindAt, isFound, landOf, lookAround, within, Garden, GARDENS, beforeRack, garageOf, RACK_ROW, HEAPS, HEAPS_OF, HOMES, MM, netOf, NETS, Placed, Point, officesOf, ROUTE_OF, SHELF, SIGHT, SIGHTS, spotOf, STAND, FLOORED,
} from './map.js'

export * from './data.js'
export * from './engine.js'
export * from './map.js'

/** A saved game from before there were metal, wires and chips: its scrap is some of each now */
export function renewed(g: any): Game {
    // nor were there server halls
    for (const c of [g, ...g.others]) Object.assign(c, {halls: c.halls ?? [], data: c.data ?? 0, hires: c.hires ?? []})
    // an empty spot is `undefined`, and when a game is saved that becomes null: in the stores, on the stands, in the halls, and where no cable is
    const emptied = (all: any[]) => Array.from(all, k => k ?? undefined)
    for (const c of [g, ...g.others]) {
        for (const k in c.places) c.places[k] = emptied(c.places[k])
        for (const s of c.stands) s.shelf = emptied(s.shelf)
        for (const h of c.halls) h.racks = emptied(h.racks)
        c.since = emptied(c.since)
    }
    // before there were stages there was no small office either
    if (!g.stage) {
        g.stage = 'team'
        for (const c of [g, ...g.others]) for (const o of c.offices) o.level++
    }
    // the garage had four tables once, and now one. Who has hired somebody there has the office that they would need now
    for (const c of [g, ...g.others]) if (!c.offices[0].level && c.workers.length + c.hires.length) c.offices[0].level++
    if (!g.places.parts) return g
    for (const c of [g, ...g.others] as any[]) {
        const {parts} = c.places, size = parts.length / c.offices.length
        for (const k of STUFF) c.places[k] = c.offices.flatMap((_: any, o: number) => {
            const n = Math.min(roomAt(k, c.offices[o].level), parts.slice(o * size, (o + 1) * size).filter(Boolean).length)
            return Array.from({length: MOST[k]}, (_v, i) => i < n ? k : undefined)
        })
        delete c.places.parts
        for (const u of [c.you, ...c.workers]) {
            if (u.holds?.what === 'scrap') delete u.holds
            if (u.role === 'collector') delete u.first
        }
        for (const t of c.tables) if (t.lies.scrap) t.lies = {}
        // there are more paths since then, and so other pieces of cable: whoever was connected still is
        const {wires, routes} = NETS[c.side]
        c.wires = wires.map(() => false)
        c.since.forEach((then: number | null | undefined, i: number) => (then ?? undefined) !== undefined && routes[i].wires.forEach(k => c.wires[k] = true))
        for (const u of [c.you, ...c.workers]) delete u.wire
    }
    g.places.heap = Array.from({length: HEAPS.length * EACH}, (_, i) => kindAt(i))
    return g
}

/** Something a company can buy: a worker, a stand, the next age, or an improvement */
export type Good = GoodId | 'age' | ResourceId
/** `who` is a worker, or else you */
export type Order = {type: 'role', role?: RoleId, who?: number, /** where to work first: which scrap heap, building or stand */ at?: number} | {type: 'go', x: number, y: number, who?: number} | {type: 'drop'} | {type: 'buy', what: Good, /** what a worker shall be, and where to work first */ role?: RoleId, first?: number, /** which stand or office of yours shall be bigger, instead of another one */ at?: number, /** where a stand shall be */ x?: number, y?: number}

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
const WARES = NPCS.map(({craft}) => craft && Object.keys(FLOWS[craft].gives)[0] as ResourceId)
export const owns = (p: Person, what: What) => amount(p.has, what) > 0

/** You and those who work for you */
export const team = (g: Game): Doer[] => [g.you, ...g.workers]
/** The place of who sells there: beside the stand, where people see them */
const postAt = (s: Point): Point => ({x: Math.round(s.x + STAND.w / 2 + 750), y: s.y + 500})
/** Who stands at this stand and keeps it open. Only then one can buy something */
export const keeper = (g: Game, i: number) => team(g).find(u => u.job === 'tend' && u.opened && u.at === i)
export const isOpen = (g: Game, i: number) => !!keeper(g, i)
/** How many finished computers are in the office, and on the stands */
export const inStock = (g: Game) => count(g.places.done, 'computers')
export const onStands = (g: Game) => g.stands.reduce((n, s) => n + count(s.shelf, 'computers'), 0)
/** Who is at a stand of theirs, or on the way to it, and does this */
export const thoseWho = (g: Game, ...doing: Doing[]) => g.npcs.filter(n => n.shop === g.side && doing.includes(n.doing))
/** What somebody knows of this company */
export const tieOf = (g: {side: number}, n: Npc): Tie => n.ties[g.side]
/** Nobody wants this any more: there is something better in its place since this age */
export const isOutdated = (g: Game, k: ResourceId) => WISHES.some(w => w.instead && (w.age ?? 0) <= g.age && isA(k, w.instead) && !isA(k, w.what))
/** The day since the beginning: what grows with the years goes by it, so that nothing of it has to be saved */
export const dayOf = (g: Pick<Game, 'tick'>) => Math.floor((g.tick + START * HOUR) / DAY)
/** So many floors a company has on this day. Each has a day of its own */
export const floorsOf = (firm: number, day: number) => {
    const {floors, model} = FIRMS[firm]
    return model ? floors : Math.max(floors, Math.min(GROWS.most, floors + Math.floor((Math.max(0, day) + firm % GROWS.every) / GROWS.every)))
}
/** They build: on the next day there is a floor more */
export const isGrowing = (firm: number, day: number) => floorsOf(firm, day + 1) > floorsOf(firm, day)
/** The day on which it got its last floor. 0: it is as it was at the beginning */
export const builtOn = (firm: number, day: number) => {
    let d = day
    while (d > 0 && !isGrowing(firm, d - 1)) d--
    return d
}
/** Who got a floor more last night, of those that a company has found */
export const grownToday = (g: Game) => g.npcs.filter(n => {
    const {firm} = NPCS[n.id], day = dayOf(g)
    return firm !== undefined && day > 0 && isGrowing(firm, day - 1) && isFound(g, HOMES[n.id].house)
})
/** So many computers somebody wants: a company that has grown wants more */
export const wantsOf = (g: Pick<Game, 'tick'>, id: number) => {
    const {wants = 1, firm} = NPCS[id]
    return firm === undefined ? wants : wants + GROWS.wants * (floorsOf(firm, dayOf(g)) - FIRMS[firm].floors)
}
/** What somebody wants from this company next: the first thing there that they do not have yet */
export const wishOf = (g: Game, n: Npc): Wish | undefined => WISHES.find(w => (w.age ?? 0) <= g.age && amount(n.has, w.what) < wantsOf(g, n.id))
export const canPay = (g: Game, n: Npc) => !!wishOf(g, n) && amount(n.has, 'money') >= priceOf(wishOf(g, n)!.what)
/** Who a building is online with, or -1. With two cables it is the better one, and of two that are as good the first */
export function lineOf(g: Game, route: number): number {
    const all = route < 0 ? [] : sides(g).filter(c => c.since[route] !== undefined && !c.over)
    return all.sort((a, b) => lineGrade(b) - lineGrade(a) || a.since[route]! - b.since[route]!)[0]?.side ?? -1
}
/** A cable of theirs would be of use there: nobody else has one, or theirs is better */
const wantsLine = (g: Game, route: number) => sides(g).every(c => c === g || c.over || c.since[route] === undefined || lineGrade(g) > lineGrade(c))
/** Somebody is online with this company: with a desktop, in a home that is connected */
export const isOnline = (g: Game, n: Npc) => owns(n, 'desktops') && lineOf(g, ROUTE_OF[n.id]) === g.side
/** So many are online: in a company one at each desktop */
export const online = (g: Game) => g.npcs.reduce((n, o) => n + (isOnline(g, o) ? amount(o.has, 'desktops') : 0), 0)
/** How good the search machine of a company is: so many servers are in its hall */
export const serversOf = (g: Game) => g.halls.reduce((n, h) => n + count(h.racks), 0)
/** Somebody is online, whoever's cable it is */
const isOnNet = (g: Game, n: Npc) => owns(n, 'desktops') && lineOf(g, ROUTE_OF[n.id]) >= 0
/** So many search with this company, whoever's cable they have: in a company one at each desktop */
export const usersOf = (g: Game) => g.npcs.reduce((n, o) => n + (o.uses === g.side && isOnNet(g, o) ? amount(o.has, 'desktops') : 0), 0)
/** How big a company is, and one in the city */
export const sizeOf = (g: Game) => g.earned + LIST.online * online(g) + LIST.users * usersOf(g)
export const sizeOfFirm = (g: Pick<Game, 'tick'>, n: Npc) => floorsOf(NPCS[n.id].firm!, dayOf(g)) * LIST.floors + amount(n.has, 'desktops') * LIST.desktops
/** The place of this size on the list of the biggest companies. Nothing: too small for it */
export const rankOf = (size: number) => size < LIST.from ? undefined : Math.max(1, Math.ceil(LIST.long * (LIST.from / size) ** (Math.log(LIST.long / LIST.top) / Math.log(LIST.needs / LIST.from)) - 1e-9))
/** The year in which this day is */
export const yearOf = (g: Pick<Game, 'tick'>) => YEARS.first + YEARS.each * dayOf(g)
/** The next piece of cable that somebody can put up: towards the home that you know and that takes the fewest. Not one that somebody else is at */
function nextWire(g: Game, u: Doer): number {
    const free = (i: number) => !g.wires[i] && !team(g).some(o => o !== u && o.wire === i && o.job === 'connect')
    if (u.wire !== undefined && u.wire >= 0 && free(u.wire)) return u.wire
    // where they were sent comes first
    const rank = (i: number) => u.role === 'layer' && i === u.first ? 0 : 1
    const open = netOf(g).routes.map(({house, wires}, i) => ({i, known: isFound(g, house) && wantsLine(g, i), left: wires.filter(k => !g.wires[k])})).filter(o => o.known && o.left.length).sort((a, b) => rank(a.i) - rank(b.i) || a.left.length - b.left.length)
    for (const {left} of open) {
        const i = left.find(free)
        if (i !== undefined) return i
    }
    return -1
}
/** What the improvements of a company do for all of them together: 1 is nothing */
export const teamHas = (g: Game, key: 'carries' | 'walks' | 'sees') => BETTER.reduce((v, k) => owns(g.you, k) ? v * (trait(k, 'team')![key] ?? 1) : v, 1)
/** All improvements there are */
export const BETTER = things('improvements')
const lineGrade = (g: Game) => BETTER.reduce((v, k) => v + (owns(g.you, k) ? trait(k, 'team')!.line ?? 0 : 0), 0)
/** Cash for something from outside: it goes to the people around, a little to each */
function paysAll(g: Game, cash: number) {
    const all = g.npcs.filter(n => n.doing !== 'works')
    all.forEach((n, i) => pay(g.you, n, Math.floor(cash / all.length) + (i < cash % all.length ? 1 : 0)))
}
export const nextAge = (g: Game) => AGES[g.age + 1] as (typeof AGES)[number] | undefined

// ── what a company buys ──────────────────────────────────────────────────────────────────────────────────────────────

/** One chooses a place for it, and it can get bigger */
export const isPlaced = (what: Good): what is Placed => what in SIZES
/** What a stand, an office or a server hall of yours can become */
export const biggerThan = (g: Game, what: Good, at: number) => isPlaced(what) ? SIZES[what][(g[`${what}s`][at]?.level ?? Infinity) + 1] as (typeof SIZES)[Placed][number] | undefined : undefined
const isGood = (what: Good): what is GoodId => what in GOODS
export const costOf = (g: Game, what: Good, at?: number) => at !== undefined ? biggerThan(g, what, at)?.price ?? Infinity : what === 'age' ? nextAge(g)?.costs.cash ?? Infinity : isGood(what) ? GOODS[what].price : priceOf(what)
/** What it takes beside cash */
export function takesOf(g: Game, what: Good, at?: number): Stuff {
    if (at !== undefined) return biggerThan(g, what, at)?.takes ?? {}
    if (what === 'age') return Object.fromEntries(Object.entries(nextAge(g)?.costs ?? {}).filter(([k]) => STUFF.includes(k as StuffId)))
    return (isGood(what) ? GOODS[what].takes : trait(what, 'takes')) ?? {}
}
/** So much of it is in all offices */
export const stockOf = (g: Game, what: What) => STUFF.reduce((n, k) => n + count(g.places[k], what), 0)
/** What of it is not there yet */
export const lacksFor = (g: Game, what: Good, at?: number): Stuff => Object.fromEntries(Object.entries(takesOf(g, what, at)).map(([k, n]) => [k, n - stockOf(g, k as StuffId)] as const).filter(([, n]) => n > 0))
/** So many servers come next: one for each who makes them, as long as there is room. What they take is there for them before any desktop */
const nextServers = (g: Game) => Math.min(g.halls.reduce((n, h) => n + h.racks.filter(o => !o).length, 0), team(g).filter(u => hallOf(g, u)).length)
/** So much of this kind is set aside for what they want to buy, and for the next servers */
const isKept = (g: Game, k: What, forServer = true) => (g.saving ? takesOf(g, g.saving.what as Good, g.saving.at)[k as StuffId] ?? 0 : 0) + (forServer ? (FLOWS.server.takes[k] ?? 0) * nextServers(g) : 0)
/** What they can buy in this age */
/** There is a table for one more, beside those who are on their way */
const hasTable = (g: Game) => g.workers.length + g.hires.length < seats(g) - 1
export const goodsOf = (g: Game): Good[] => [...hasTable(g) ? ['worker' as const] : [], 'stand', 'office', ...g.age >= GOODS.hall.age! && !g.halls.length ? ['hall' as const] : [], ...BETTER.filter(k => (trait(k, 'from') ?? 0) <= g.age && !owns(g.you, k)), ...nextAge(g) ? ['age' as const] : []]
/** Somebody who has no work, the nearest first */
const jobless = (g: Game) => {
    const {mid} = baseOf(g)
    return g.npcs.filter(n => NPCS[n.id].kind === 'npc2' && n.doing !== 'works' && !DEALS.includes(n.doing) && (NPCS[n.id].building !== 'quarters' || NPCS[n.id].house.side === g.side)).sort((a, b) => far(a, mid) - far(b, mid))[0] as Npc | undefined
}
/** After that there would be no cash for the first stand, and without a stand none ever comes in */
const needsStand = (g: Game, what: Good, cost: number) => !g.stands.length && what !== 'stand' && amount(g.you.has, 'money') - cost < GOODS.stand.price
/** Why they cannot buy this now, or nothing */
export function whyNot(g: Game, what: Good, at?: number): string {
    const cash = amount(g.you.has, 'money'), cost = costOf(g, what, at)
    if (g.over) return 'The game is over.'
    if (at !== undefined && !biggerThan(g, what, at)) return 'It does not get any bigger.'
    if (at === undefined && !goodsOf(g).includes(what)) return what === 'worker' ? `Everybody needs a table, and ${seats(g) > 1 ? `all ${seats(g)} are taken. Make the headquarters bigger, or buy an office` : 'the one in the garage is yours. Make the headquarters bigger'}.` : 'You have that already.'
    if (cash < cost) return `That costs ${cost} cash, and you have ${cash}.`
    return needsStand(g, what, cost) ? `Buy a stand first, for ${GOODS.stand.price} cash. Without one you sell nothing, and no cash comes in.` : ''
}
/** The same in two or three words, for the button itself */
export function briefly(g: Game, what: Good, at?: number): string {
    const cash = amount(g.you.has, 'money'), cost = costOf(g, what, at)
    return !whyNot(g, what, at) ? '' : at === undefined && !goodsOf(g).includes(what) ? what === 'worker' ? 'no free table' : 'you have it' : cash < cost ? `${cost - cash} cash short` : needsStand(g, what, cost) ? 'first a stand' : 'as big as it gets'
}
/** Something new stands there: who is on the way walks around it */
function waysAround(g: Game) {
    for (const p of [...sides(g).flatMap(team), ...g.npcs]) if (p.path.length) p.path = findPath(g, p, p.path[p.path.length - 1])
}
/** A stand or an office has room for more from now on */
function grows(g: Game, what: Placed, at: number) {
    if (what === 'office') g.offices[at].level++
    else if (what === 'hall') {
        const h = g.halls[at]
        h.level++
        h.racks.push(...Array.from({length: SIZES.hall[h.level].racks - h.racks.length}, () => undefined))
    } else {
        const s = g.stands[at]
        s.level++
        s.shelf.push(...Array.from({length: SIZES.stand[s.level].shelves - s.shelf.length}, () => undefined))
    }
    waysAround(g)
    g.events.push('stand')
}
/** It is there at once, and the cash goes to the people around */
function buys(g: Game, o: Order & {type: 'buy'}) {
    const {what, at, x = 0, y = 0} = o
    if (whyNot(g, what, at) || at === undefined && isPlaced(what) && !canPlace(g, x, y, what)) return void g.events.push('empty')
    // something is missing: it is set aside until all is there
    if (Object.keys(lacksFor(g, what, at)).length) {
        g.saving = {what, at, x, y}
        return void g.events.push('saves')
    }
    if (g.saving?.what === what && g.saving.at === at) g.saving = undefined
    for (const [k, n] of Object.entries(takesOf(g, what, at)) as [StuffId, number][]) {
        for (let left = n, i = g.places[k].length - 1; left && i >= 0; i--) if (g.places[k][i]) {
            g.places[k][i] = undefined
            left--
        }
        made(g, {[k]: n}, -1)
    }
    paysAll(g, costOf(g, what, at))
    if (at !== undefined) grows(g, what as Placed, at)
    else if (what === 'worker') {
        g.hires.push({role: o.role, first: o.first, left: TIME.hire})
        g.events.push('hires')
    } else if (what === 'stand') g.stands.push(newStand(x, y))
    else if (what === 'hall') {
        g.halls.push(newHall(x, y))
        waysAround(g)
        g.events.push('stand')
    } else if (what === 'office') {
        g.offices.push({x: Math.round(x - FLOORED.w / 2), y: Math.round(y - FLOORED.h / 2), level: 1})
        morePlaces(g)
        waysAround(g)
        g.events.push('stand')
    } else if (what === 'age') {
        g.age++
        g.events.push('age')
    } else {
        add(g.you.has, {[what]: 1})
        made(g, {[what as ResourceId]: 1})
        if (trait(what as ResourceId, 'team')?.tells) for (const n of g.npcs) knows(g, n)
        g.events.push('better')
    }
}

// ── the start ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** There is room for a meal in them. Partly wasted if they are nearly full */
const MEAL = FLOWS.eat.gives.fed!, FULL = trait('fed', 'most')!
export const energyOf = (p: Person) => amount(p.has, 'energy'), fedOf = (p: Person) => amount(p.has, 'fed')
/** At mealtimes people eat unless they are nearly full */
const PECKISH = FULL - MEAL / 2
/** Somebody in a company, at their table */
const newDoer = (g: Pick<Game, 'offices'>, table: number): Omit<Doer, keyof Person> & Point => ({...atTable(g, table), table, opened: false, busy: false, away: false})

/** A company at its start */
function newCompany(side: number, stage: StageId): Company {
    const {office: level, cash} = STAGES[stage], {x, y} = level ? BASES[side].office : garageOf(BASES[side]), offices: OfficeAt[] = [{x, y, level}], places = newPlaces()
    // a garage has less room, and only some metal and wires are in it yet: enough for the first computers, and for a stand. What is missing is a chip
    if (!level) for (const k of [...STUFF, 'done'] as const) places[k].fill(undefined, k === 'metal' ? roomAt(k, level) : k === 'wires' ? LOAD : 0)
    const you = newPerson('main', atTable({offices}, 0))
    if (cash !== undefined) you.has.cash = cash
    return {
        side, offices, places, tables: BASES[side].tables.map(() => ({lies: {}})), events: [], workers: [], stands: [], halls: [], hires: [], data: 0, age: 0, wires: NETS[side].wires.map(() => false), since: NETS[side].routes.map(() => undefined), seen: firstSeen(side), earned: 0, deals: 0, today: newToday(),
        you: {...you, ...newDoer({offices}, 0)},
    }
}
/** One company for each garage on the plan */
export function createGame(seed = 1, level: LevelId = 'normal', name = 'Your company', stage: StageId = 'team'): Game {
    const g: Game = {
        ...newCompany(0, stage), others: BASES.slice(1).map((_, i) => newCompany(i + 1, stage)), seed, level, stage, names: [name, ...BASES.slice(1).map((_, i) => COMPANIES[(seed + i) % COMPANIES.length])], tick: 0, net: {}, sales: [], log: [],
        npcs: NPCS.map((o, id) => {
            // some sleep still, and some are up and have eaten
            const {life} = o, h = HOMES[id], up = isUp(life, START), p = newPerson(o.kind, up ? h.seat : doorOf(h), o.owns)
            if (up && life.wakes < START) p.has.fed = Math.min(FULL, fedOf(p) + MEAL)
            return {...p, id, name: o.name, faceX: h.looks.x, faceY: h.looks.y, doing: up ? 'home' : 'sleeps', wait: 0, outings: 0, at: -1, spot: -1, shop: 0, ties: BASES.map(() => ({seen: false, knows: false})), to: -1, shopped: false, tired: false}
        }),
    }
    g.places.heap = g.places.heap.map((_, i) => kindAt(i))
    // some work there already, and are there
    const {workers} = STAGES[stage]
    for (const c of sides(g)) {
        const {mid} = baseOf(c), who = g.npcs.filter(o => NPCS[o.id].kind === 'npc2' && o.doing !== 'works' && (NPCS[o.id].building !== 'quarters' || NPCS[o.id].house.side === c.side))
        who.sort((a, b) => far(HOMES[a.id].house, mid) - far(HOMES[b.id].house, mid)).slice(0, workers.length).forEach((n, i) => {
            const w = hire(c, n)
            Object.assign(w, atTable(c, w.table), {job: undefined, role: workers[i], faceX: 0, faceY: 1000})
        })
        c.events = []
    }
    g.net = {}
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

/** Who takes something from a heap stands beside the others there, and not where they are: each has a place of their own along it */
function atHeap(g: Game, u: Person, i: number): Point {
    const p = beside(g, 'heap', i), nth = Math.max(0, team(g).filter(o => o.role === 'collector').indexOf(u as Doer)) % 4
    return {x: p.x, y: p.y + [0, 800, -800, 1600][nth]}
}
/** Goes to a place and takes the last one of it there: true when it is in the hands */
function take(g: Game, u: Person, place: PlaceId, what: What, i = findAt(g, place, what, u)): boolean {
    if (i < 0 || !isAt(g, u, place === 'heap' ? atHeap(g, u, i) : beside(g, place, i))) return false
    const s = spotOf(g, place, i)
    face(u, s.x, s.y)
    if (!took(u)) return false
    u.holds = {what: g.places[place][i]!, n: (u.holds?.n ?? 0) + 1, from: place}
    g.places[place][i] = undefined
    return true
}
/** One of what is in the hands is somewhere now */
function less(u: Person) {
    if (!--u.holds!.n) u.holds = undefined
}
/** Goes to a place with room, and puts there what is in the hands, one after the other: true when all of it is there */
function put(g: Game, u: Person, place: InOffice, i = freeAt(g, u, place)): boolean {
    // no room: wait for it
    if (i < 0 || !isAt(g, u, beside(g, place, i))) return false
    const s = spotOf(g, place, i)
    face(u, s.x, s.y)
    if (!took(u)) return false
    g.places[place][i] = u.holds!.what
    less(u)
    return !u.holds
}

// ── what can be done in a company ────────────────────────────────────────────────────────────────────────────────────

/** The top one of the first of these heaps that has some: only where they have been */
function inHeaps(g: Game, what: What, all = HEAPS_OF[g.side]): number {
    for (const k of all) {
        if (!isFound(g, HEAPS[k])) continue
        for (let i = (k + 1) * EACH - 1; i >= k * EACH; i--) if (g.places.heap[i] && isA(g.places.heap[i]!, what)) return i
    }
    return -1
}
/** The offices of a company, the nearest first */
const byWay = (g: Game, p?: Point) => {
    const all = officesOf(g).map(({office: {x, y, w, h}}, i) => ({i, d: p ? far(p, {x: x + w / 2, y: y + h / 2}) : i}))
    return all.sort((a, b) => a.d - b.d).map(o => o.i)
}
/** The last one of it in one office, or -1 */
const lastIn = (g: Game, k: number, place: InOffice, what: What) => placesOf(g, place, k).findLast(i => {
    const o = g.places[place][i]
    return !!o && isA(o, what) && (o === what || !isOutdated(g, o))
}) ?? -1
/** The last one of it there, in the nearest office. On the scrap heaps only where they have been. What nobody wants any more only if one asks for just that */
function findAt(g: Game, place: PlaceId, what: What, p?: Point): number {
    if (place === 'heap') return inHeaps(g, what)
    for (const k of byWay(g, p)) {
        const i = lastIn(g, k, place, what)
        if (i >= 0) return i
    }
    return -1
}
/** A free spot in the nearest office that has one, or -1. `first` is looked at before the others */
function freeAt(g: Game, p: Point, place: InOffice, first?: number): number {
    for (const k of first === undefined ? byWay(g, p) : [first, ...byWay(g, p)]) {
        const i = placesOf(g, place, k).find(o => !g.places[place][o])
        if (i !== undefined) return i
    }
    return -1
}
/** There is a place for one more, also when the others have put down what they carry: nobody picks up what they cannot put down again */
const hasRoom = (g: Game, place: InOffice, what: What, u: Doer) => freeIn(g, place).length > (u.holds && isA(u.holds.what, what) ? u.holds.n : 0) + team(g).reduce((n, o) => n + (o !== u && o.holds && isA(o.holds.what, what) ? o.holds.n : 0), 0)
/** There is some of this where they have been */
export const knowsHeap = (g: Game, what: What = 'scrap') => inHeaps(g, what) >= 0
/** One piece more in an office is as good as this much further to walk (mm) */
const PLENTY = 10 * MM
/** More than any way is long (mm) */
const FIRST = 10000 * MM
/** What a collector gets, where, and for which office: rather what there is little of, and rather from near. With more offices each gets its share. A heap that they were told to use comes first */
function tripOf(g: Game, u: Doer, isEmpty = true): {office: number, heap: number, what: StuffId} | undefined {
    const known = HEAPS_OF[g.side].filter(k => isFound(g, HEAPS[k])), told = u.first !== undefined && inHeaps(g, 'scrap', [u.first]) >= 0 ? [u.first] : undefined
    // who stands at one already takes something from it
    const here = told ? undefined : known.find(k => far(u, beside(g, 'heap', k * EACH)) < 3 * MM && inHeaps(g, 'scrap', [k]) >= 0), heaps = told ?? (here === undefined ? known : [here]), others = team(g).filter(o => o !== u && o.job === 'fetch')
    let best: {office: number, heap: number, what: StuffId} | undefined, least = Infinity
    STUFF.forEach(what => {
        const has = heaps.filter(k => inHeaps(g, what, [k]) >= 0), underWay = others.reduce((n, o) => n + (o.gets === what ? Math.max(LOAD, o.holds?.n ?? 0) : 0), 0), missing_ = Math.max(0, isKept(g, what) - stockOf(g, what) - underWay)
        g.offices.forEach(({x, y}, office) => {
            const spots = placesOf(g, what, office), there = spots.filter(i => g.places[what][i]).length + others.reduce((n, o) => n + (o.office === office && o.gets === what ? Math.max(LOAD, o.holds?.n ?? 0) : 0), 0)
            if (there < spots.length) for (const heap of has) {
                // what somebody waits for comes first, however far it is, until enough of it is on the way
                const d = far({x, y}, HEAPS[heap]) + there * PLENTY - (missing_ ? FIRST : 0)
                if (d >= least) continue
                least = d
                best = {office, heap, what}
            }
        })
    })
    // all is full: they still bring something, and ask where to put it. By then there may be room again
    if (!best && isEmpty && STUFF.every(k => !freeIn(g, k).length)) {
        const heap = heaps.find(k => inHeaps(g, 'scrap', [k]) >= 0), what = heap === undefined ? undefined : STUFF.find(k => inHeaps(g, k, [heap]) >= 0)
        if (what) return {office: byWay(g, HEAPS[heap!])[0], heap: heap!, what}
    }
    return best
}
/** Puts what nobody has room for back on a heap, because something else is needed more: true when the hands are empty */
function givesBack(g: Game, u: Doer, heap: number): boolean {
    if (!isAt(g, u, atHeap(g, u, heap * EACH))) return false
    if (!took(u)) return false
    for (const k of [heap, ...HEAPS_OF[g.side]]) for (let i = k * EACH; u.holds && i < (k + 1) * EACH; i++) if (!g.places.heap[i]) {
        g.places.heap[i] = u.holds.what
        less(u)
    }
    return !u.holds
}
/** They have found somebody's home */
export const knowsPeople = (g: Game) => HOMES.some((h, i) => NPCS[i].building !== 'quarters' && isFound(g, h.house))
/** Somebody who looks out for them: they and the open stands see so far, and their lot is never out of sight */
export const eyes = (g: Game): Point[] => [...team(g).filter(u => !u.away), ...g.stands.filter(s => s.done)]
export const sees = (all: Point[], p: Point, side = 0) => !VIEW.on || within(p, BASES[side].lot, 5000) || all.some(o => (o.x - p.x) ** 2 + (o.y - p.y) ** 2 < (VIEW.far * MM) ** 2)

/** What one makes at a table in the office, and where the finished ones go */
const GOES = {build: ['done', 'computers'], desktop: ['done', 'computers'], server: [undefined, 'server'], wire: ['cables', 'cable']} as const
type Making = keyof typeof GOES
/** Where each type of thing belongs */
const BELONGS: Partial<Record<What, InOffice>> = {computers: 'done', cable: 'cables', metal: 'metal', wires: 'wires', chips: 'chips', scrap: 'metal'}
/** Something else takes the place of this work since this age */
const isReplaced = (g: Game, flow: FlowId) => Object.values(FLOWS).some(o => o.instead === flow && (o.age ?? 0) <= g.age)
/** The server hall that this builder works for, when they were told to */
const hallOf = (g: Game, u: Doer) => u.role === 'builder' && u.first !== undefined ? g.halls[u.first] as Hall | undefined : undefined
/** A hall with a free place, rather their own */
const hallFor = (g: Game, u: Doer) => [hallOf(g, u), ...g.halls].find(h => h?.racks.includes(undefined))
/** When there is more data, in words */
export const dataComes = (g: Game) => {
    const soon = DATA.hours.find(h => h > hourOf(g))
    return online(g) ? `More comes ${soon ? `at ${soon}:00` : `tomorrow at ${DATA.hours[0]}:00`}, from everybody who is online with you.` : 'It comes from everybody who is online with you, and nobody is yet: connect homes.'
}
/** What the next server takes, and how much of it is there */
export const nextServer = (g: Game) => [...STUFF.filter(k => FLOWS.server.takes[k]).map(k => ({what: k as StuffId | 'data', has: stockOf(g, k), of: FLOWS.server.takes[k]!})), {what: 'data' as const, has: g.data, of: DATA.server}]
/** So many more servers fit in, beside those that somebody makes or brings just now */
const racksFor = (g: Game, u?: Doer) => g.halls.reduce((n, h) => n + h.racks.filter(o => !o).length, 0) - team(g).filter(o => o !== u && (o.job === 'server' || o.holds?.what === 'server')).length
/** Nothing is on it, and nobody is in the middle of something */
const isClear = (t: Desk) => !t.work && !t.ready && !t.poles && !Object.keys(t.lies).length
const isMaking = (u: Doer) => u.job !== undefined && u.job in GOES
/** What it takes is in this office, and nobody else who works there is going to need it */
const hasFor = (g: Game, k: number, u: Doer, flow: Making) => Object.entries(missing(officeOf(u.table) === k ? g.tables[u.table].lies : {}, flow)).every(([id, n]) => {
    const what = id as What, inHands = (o: Doer) => o.holds && isA(o.holds.what, what) ? o.holds.n : 0
    const need = (o: Doer) => {
        const t = g.tables[o.table]
        return t.work || t.ready ? 0 : Math.max(0, (missing(t.lies, o.job as Making)[what] ?? 0) - inHands(o))
    }
    const others = team(g).filter(o => o !== u && isMaking(o)), all = (of: Doer[]) => of.reduce((sum, o) => sum + need(o), 0), place = rowFor(BELONGS, what)!
    // and what is set aside stays there
    const kept = isKept(g, what, flow !== 'server')
    return count(placesOf(g, place, k).map(i => g.places[place][i]), what) + inHands(u) >= n! + all(others.filter(o => officeOf(o.table) === k)) && (!kept || count(g.places[place], what) + inHands(u) >= n! + all(others) + kept)
})
/** What is made there can stay there: there is a spot for it, also when the others there are done with what they make */
const hasSpotFor = (g: Game, k: number, u: Doer, flow: Making) => {
    const [place, what] = GOES[flow]
    // a server goes to the hall
    if (!place) return racksFor(g, u) > 0
    return placesOf(g, place, k).filter(i => !g.places[place][i]).length > team(g).filter(o => o !== u && officeOf(o.table) === k && (isMaking(o) && GOES[o.job as Making][0] === place || !!o.holds && isA(o.holds.what, what) && goesTo(o) === k)).length
}
/** A table there that nobody uses now. Whose it was gets the other one */
const tableAt = (g: Game, k: number, u: Doer) => officeOf(u.table) === k ? u.table : tablesOf(g, k).find(i => isClear(g.tables[i]) && !team(g).some(o => o.table === i && (isMaking(o) || !!o.holds))) ?? -1
/** Goods are not carried from office to office: people go where they are. The office for this work: their own, or the nearest other one with all that it takes, a table, and a spot for what they make */
const worksAt = (g: Game, u: Doer, flow: Making) => {
    const own = officeOf(u.table)
    // something lies on their table already: there
    return (Object.keys(g.tables[u.table].lies).length ? [own] : [own, ...byWay(g, u).filter(k => k !== own)]).find(k => hasFor(g, k, u, flow) && hasSpotFor(g, k, u, flow) && tableAt(g, k, u) >= 0) ?? -1
}
/** Their table is in this office from now on */
function sitsIn(g: Game, u: Doer, k: number) {
    const table = tableAt(g, k, u), other = team(g).find(o => o !== u && o.table === table)
    const was = atTable(g, table)
    if (other) other.table = u.table
    u.table = table
    // who only stood there goes to the other one
    if (other && !other.job && !other.away && !other.path.length && other.x === was.x && other.y === was.y) begins(other, 'come')
}
/** It is there, or something that was begun can go on */
function canMake(g: Game, u: Doer, flow: Making): boolean {
    const {work: is, ready, poles} = g.tables[u.table]
    if (flow === 'server') {
        if (is?.flow === 'server' || ready === 'server' || u.holds?.what === 'server') return true
        // only who works for the hall, and first they finish what is on their table
        if (is || ready || !hallOf(g, u) || g.data < DATA.server) return false
    }
    // who works for the hall waits for what the next server takes. Only when it is the data that is missing there is time for something else
    const isMaker = flow !== 'server' && !is && !ready && !u.holds && !!hallOf(g, u) && racksFor(g, u) > 0 && g.data >= DATA.server
    if (isMaker) return false
    const begun = !!is || !!ready || !!poles || u.job === flow && !!u.holds && isA(u.holds.what, GOES[flow][1])
    if ((FLOWS[flow].age ?? 0) > g.age || isReplaced(g, flow) && !begun) return false
    return begun || worksAt(g, u, flow) >= 0
}
/** Which office that is: what somebody made stays in the office where they made it, and scrap goes where it was meant for */
const goesTo = (u: Doer) => u.role === 'builder' || u.role === 'layer' ? officeOf(u.table) : u.role === 'collector' ? u.office : undefined
/** The free rack for what this one brings: each who brings something has another one, rather in another column, so that nobody stands where somebody stands */
function rackOf(g: Game, h: Hall, u: Doer): number {
    const free = h.racks.flatMap((o, i) => o ? [] : [i]), taken: number[] = []
    for (const o of team(g)) {
        if (o.holds?.what !== 'server' || hallFor(g, o) !== h) continue
        const rest = free.filter(i => !taken.includes(i)), i = rest.find(k => !taken.some(t => t % RACK_ROW === k % RACK_ROW)) ?? rest[0] ?? -1
        if (o === u) return i
        taken.push(i)
    }
    return -1
}
/** Brings a server into the hall: true when it runs there */
function installs(g: Game, u: Doer): boolean {
    const h = hallFor(g, u), rack = h ? rackOf(g, h, u) : -1
    if (!h || rack < 0 || !isAt(g, u, beforeRack(h, rack))) return false
    face(u, u.x, h.y)
    if (!took(u)) return false
    h.racks[rack] = 'server'
    less(u)
    g.events.push('server')
    return !u.holds
}
/** Puts what is in the hands where it belongs: true when they are empty */
const unload = (g: Game, u: Doer) => {
    if (!u.holds) return true
    if (u.holds.what === 'server') return installs(g, u)
    const place = rowFor(BELONGS, u.holds.what)!
    return put(g, u, place, freeAt(g, u, place, goesTo(u)))
}
/** There is room for it. A roll of cable that was begun they keep */
const canUnload = (g: Game, u: Doer) => !!u.holds && !u.used && (u.holds.what === 'server' ? !!hallFor(g, u) : freeIn(g, rowFor(BELONGS, u.holds.what)!).length > 0)
/** A tick of work: true when all of it is done */
function works(g: Game, u: Doer, w: Work): boolean {
    u.busy = true
    return work(g, u, w, AGES[g.age].speeds ?? 1) === 'made'
}
/** Gets what it takes, makes it at their table, and puts it with the finished ones. What was begun there before is finished first */
const makes = (flow: Making) => (g: Game, u: Doer) => {
    // something new: where is all that it takes?
    if (isClear(g.tables[u.table]) && (!u.holds || isA(u.holds.what, 'scrap'))) {
        const k = worksAt(g, u, flow)
        if (k >= 0) sitsIn(g, u, k)
        else if (!u.holds) return void (u.job = undefined)
    }
    const t = g.tables[u.table], lacks = missing(t.lies, flow), needs = Object.keys(lacks) as What[], here = officeOf(u.table)
    if (u.holds) {
        // all of it in one go
        const what = !t.work && !t.ready ? needs.find(k => isA(u.holds!.what, k)) : undefined, more = what && u.holds.n < lacks[what]! ? lastIn(g, here, rowFor(BELONGS, what)!, what) : -1
        if (more >= 0) return void take(g, u, rowFor(BELONGS, what!)!, what!, more)
        // on the table, if the work needs it
        if (t.work || t.ready || !needs.some(k => isA(u.holds!.what, k))) {
            const own = isA(u.holds.what, GOES[flow][1])
            if (unload(g, u) && own) u.job = undefined
        } else if (isAt(g, u, atTable(g, u.table))) {
            face(u, u.x, u.y + 1)
            if (took(u)) lay(u, t.lies)
        }
    } else if (!t.work && !t.ready) {
        // somebody else was faster
        if (flow === 'server' && g.data < DATA.server) return void (u.job = undefined)
        t.work = begin(g, t.lies, flow)
        if (t.work && flow === 'server') g.data -= DATA.server
        if (t.work) return
        const next_ = needs.find(k => lastIn(g, here, rowFor(BELONGS, k)!, k) >= 0)
        if (next_) take(g, u, rowFor(BELONGS, next_)!, next_, lastIn(g, here, rowFor(BELONGS, next_)!, next_))
        else u.job = undefined
    } else if (isAt(g, u, atTable(g, u.table))) {
        face(u, u.x, u.y + 1)
        if (t.work) {
            const {gives} = FLOWS[t.work.flow]
            if (!works(g, u, t.work)) return
            t.ready = Object.keys(gives)[0] as ResourceId
            add(g.today.made, gives)
            t.work = undefined
            g.events.push('made')
        } else if (took(u)) {
            u.holds = {what: t.ready!, n: 1}
            t.ready = undefined
        }
    }
}

// ── stands ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const standOf = (g: Game, u: Doer): Stand | undefined => u.at === undefined ? undefined : g.stands[u.at]
/** Where one stands before a spot of it */
const beforeShelf = (s: Stand, i: number): Point => ({x: s.x + SHELF[i % SHELF.length], y: s.y + 1150})
/** Each stand has one seller, and the first without one gets the next */
function findsStand(g: Game, u: Doer) {
    if (u.role !== 'seller') return void (u.at = undefined)
    if (standOf(g, u)) return
    const i = g.stands.findIndex((_, k) => !team(g).some(o => o.at === k))
    u.at = i < 0 ? undefined : i
}
const forSale = (g: Game, s: Stand) => s.shelf.some(o => o && !isOutdated(g, o))

/** Each job: when it can be done, and a tick of it. At its end there is none, and the next one is chosen */
const JOBS: Record<Job, {can(g: Game, u: Doer): boolean, run(g: Game, u: Doer): void}> = {
    fetch: {
        can: (g, u) => u.holds ? canUnload(g, u) || isA(u.holds.what, 'scrap') && !!tripOf(g, u, false) : !!tripOf(g, u),
        run(g, u) {
            // each time from the start: what is needed now, and where?
            const trip = !u.holds ? tripOf(g, u) : canUnload(g, u) ? undefined : tripOf(g, u, false)
            if (trip && u.holds) return void givesBack(g, u, trip.heap)
            if (trip) {
                u.office = trip.office
                u.gets = trip.what
                return void take(g, u, 'heap', trip.what, inHeaps(g, trip.what, [trip.heap]))
            }
            if (!u.holds) return void (u.job = undefined)
            // as much of it as they can carry, while they stand there
            const {what, n, from} = u.holds, place = rowFor(BELONGS, what)!, at = from === 'heap' && n < LOAD * teamHas(g, 'carries') ? HEAPS_OF[g.side].find(k => far(u, beside(g, 'heap', k * EACH)) < 3 * MM) : undefined, more = at === undefined ? -1 : inHeaps(g, what, [at])
            if (more >= 0 && hasRoom(g, place, what, u)) return void take(g, u, 'heap', what, more)
            if (!canUnload(g, u)) return void (u.job = undefined)
            const isEmpty = unload(g, u)
            if (from === 'heap') g.today.got += n - (u.holds?.n ?? 0)
            if (isEmpty) u.job = undefined
        },
    },
    build: {can: (g, u) => canMake(g, u, 'build'), run: makes('build')},
    desktop: {can: (g, u) => canMake(g, u, 'desktop'), run: makes('desktop')},
    server: {can: (g, u) => canMake(g, u, 'server'), run: makes('server')},
    wire: {can: (g, u) => canMake(g, u, 'wire'), run: makes('wire')},
    // with a roll of cable to where the next piece belongs
    connect: {
        can: (g, u) => (FLOWS.connect.age ?? 0) <= g.age && nextWire(g, u) >= 0 && (u.holds?.what === 'cable' || count(g.places.cables, 'cable') > 0),
        run(g, u) {
            const t = g.tables[u.table]
            if (u.holds && u.holds.what !== 'cable') return void unload(g, u)
            u.wire = nextWire(g, u)
            if (u.wire < 0) {
                if (unload(g, u)) u.job = undefined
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
            g.since.forEach((then, i) => {
                if (then !== undefined || !isConnected(g, i)) return
                g.since[i] = g.tick
                g.events.push('online')
                // a cable to the house, and nothing to put it in: they come to see what there is
                for (const n of g.npcs) if (ROUTE_OF[n.id] === i) knows(g, n)
            })
        },
    },
    // the stand that they will sell at
    raise: {
        can: (g, u) => !!standOf(g, u) && !standOf(g, u)!.done,
        run(g, u) {
            const s = standOf(g, u)!
            if (u.holds && !isA(u.holds.what, 'computers')) return void unload(g, u)
            // nobody goes all that way with empty hands: what can be sold there comes along
            const more = s.work || u.holds && !inOffice(g, u) ? -1 : findAt(g, 'done', u.holds?.what ?? 'computers', u)
            if (more >= 0 && (u.holds?.n ?? 0) < s.shelf.length) return void take(g, u, 'done', u.holds?.what ?? 'computers', more)
            if (!isAt(g, u, {x: s.x, y: s.y + 1200})) return
            face(u, s.x, s.y)
            if (!s.work) {
                s.work = begin(g, {}, 'raise')
                waysAround(g)
            }
            if (!works(g, u, s.work!)) return
            s.work = undefined
            s.done = true
            u.job = undefined
            g.events.push('stand')
        },
    },
    // as many as fit there, all at once
    stock: {
        can(g, u) {
            const s = standOf(g, u)
            return !!s?.done && s.shelf.includes(undefined) && (!!u.holds && isA(u.holds.what, 'computers') || findAt(g, 'done', 'computers') >= 0)
        },
        run(g, u) {
            const s = standOf(g, u)!, free = s.shelf.indexOf(undefined)
            if (u.holds && (!isA(u.holds.what, 'computers') || isOutdated(g, u.holds.what))) return void unload(g, u)
            const more = findAt(g, 'done', u.holds?.what ?? 'computers', u)
            if (more >= 0 && (!u.holds || inOffice(g, u)) && (u.holds?.n ?? 0) < s.shelf.filter(o => !o).length) take(g, u, 'done', u.holds?.what ?? 'computers', more)
            else if (!u.holds || free < 0) {
                if (unload(g, u)) u.job = undefined
            } else if (isAt(g, u, beforeShelf(s, free))) {
                face(u, u.x, s.y)
                if (!took(u)) return
                s.shelf[free] = u.holds.what
                less(u)
                if (!u.holds) u.job = undefined
            }
        },
    },
    // until all is sold. The rest is up to who comes
    tend: {
        can: (g, u) => !!standOf(g, u)?.done && forSale(g, standOf(g, u)!),
        run(g, u) {
            const s = standOf(g, u)!
            if (u.holds) unload(g, u)
            else if (!forSale(g, s)) u.job = undefined
            else if (isAt(g, u, postAt(s))) {
                if (!u.opened) {
                    u.opened = true
                    // who lives there sees from the window that it is open
                    for (const n of g.npcs) if (far(HOMES[n.id].house, s) < NEAR_HOME && wishOf(g, n)) knows(g, n)
                }
                const who = thoseWho(g, 'pays', 'looks', 'thinks').find(n => n.at === u.at)
                if (who) face(u, who.x, who.y)
                else face(u, u.x - 500, u.y + 1000)
            }
        },
    },
    come: {
        can: () => true,
        run(g, u) {
            // nobody waits with something in their hands that others could use
            if (canUnload(g, u)) return void unload(g, u)
            if (!isAt(g, u, atTable(g, u.table))) return
            face(u, u.x, u.y + 1)
            u.job = undefined
        },
    },
    // for the night. What is in their hands they keep until the morning, and then go on with it
    stuck: {
        can: () => true,
        run(g, u) {
            // twice a second: is it still that, and is this the place?
            if (u.stuck && (g.tick + team(g).indexOf(u) * 3) % (TICKS / 2)) return
            const was = u.stuck
            u.stuck = whyStuck(g, u)
            const p = stuckAt(g, u, u.stuck)
            if (far(u, p) > (was ? 700 : 100)) u.path = findPath(g, u, p)
            else {
                const s = u.stuck.what ? spotOf(g, u.stuck.what, u.stuck.at * MOST[u.stuck.what]) : {x: u.x, y: u.y + 1}
                face(u, u.stuck.what ? u.x : s.x, s.y)
            }
        },
    },
    home: {
        can: () => true,
        run(g, u) {
            if (!isAt(g, u, u === g.you ? baseOf(g).bed : doorOf(HOMES[bedOf(g, u as Worker)]))) return
            u.job = undefined
            u.away = true
        },
    },
}
/** Why it does not go on for somebody with a role */
function whyStuck(g: Game, u: Doer): Stuck {
    const own = officeOf(u.table), hall = hallOf(g, u)
    if (u.holds?.what === 'server') return {why: 'hall', at: Math.max(0, u.first ?? 0)}
    if (u.role === 'collector') return STUFF.some(k => freeIn(g, k).length && !knowsHeap(g, k)) && !u.holds ? {why: 'heaps', at: 0} : {why: 'room', at: u.office ?? own}
    if (u.role === 'seller') {
        const s = standOf(g, u)
        return s ? {why: 'goods', at: byWay(g, s)[0]} : {why: 'stand', at: 0}
    }
    if (u.role === 'layer') return nextWire(g, u) < 0 ? {why: 'homes', at: 0} : {why: 'parts', what: 'wires', at: own}
    if (hall && racksFor(g, u) > 0) {
        const what = STUFF.find(k => (FLOWS.server.takes[k] ?? 0) > stockOf(g, k))
        return what ? {why: 'parts', what, at: own} : {why: 'data', at: u.first!}
    }
    const flow = g.age ? 'desktop' : 'build', what = STUFF.find(k => (FLOWS[flow].takes[k] ?? 0) + isKept(g, k) > stockOf(g, k))
    // what it takes is there, and no spot for what they would make
    if (g.offices.some((_, k) => hasFor(g, k, u, flow)) || !g.offices.some((_, k) => hasSpotFor(g, k, u, flow))) return {why: 'full', at: own}
    // or it lies in another office than the rest of it
    return {why: 'parts', what: what ?? STUFF.find(k => lastIn(g, own, k, k) < 0) ?? 'chips', at: own}
}
/** And where they stand then, each beside the others: where it is missing, where there is no room, or before the office */
function stuckAt(g: Game, u: Doer, {why, what, at}: Stuck): Point {
    // before the office all stand in one row, whatever it is that they wait for
    const placeOf = (o: Stuck) => `${o.what ?? (['full', 'goods'].includes(o.why) ? 'done' : ['data', 'hall'].includes(o.why) ? 'hall' : 'front')} ${o.at}`
    const nth = team(g).filter(o => o.job === 'stuck' && o.stuck && placeOf(o.stuck) === placeOf({why, what, at}) || o === u).indexOf(u), side = (nth + 1 >> 1) * (nth % 2 ? 1 : -1), row = rowOf(g.offices[Math.min(at, g.offices.length - 1)])
    if (what) {
        const p = beside(g, what, at * MOST[what] + nth % row[what])
        return {x: p.x, y: p.y + Math.floor(nth / row[what]) * 900}
    }
    if (why === 'full' || why === 'goods') {
        const p = beside(g, 'done', at * MOST.done + nth % row.done)
        return {x: p.x + Math.floor(nth / row.done) * 700, y: p.y}
    }
    if (why === 'data' || why === 'hall') return beforeRack(g.halls[Math.min(at, g.halls.length - 1)], nth)
    const {office: o} = officeAt(g.offices[Math.min(at, g.offices.length - 1)])
    return {x: o.x + (g.offices[at]?.level ? o.w / 2 : 1700) + side * 1500, y: o.y + o.h + 1500}
}
/** What is missing, when somebody has a role and nothing to do: one sentence */
export function waitsFor(g: Game, u: Doer): string {
    const lists = (all: string[]) => all.join(all.length > 2 ? ', ' : ' and '), WHERE: Record<StuffId, string> = {metal: 'washing machines', wires: 'radios and telephones', chips: 'old computers, in the city'}
    if (u.role === 'collector') {
        const none = STUFF.filter(k => !knowsHeap(g, k) && freeIn(g, k).length)
        return none.length ? `There ${none.includes('metal') && none.length === 1 ? 'is' : 'are'} no ${lists(none)} on the scrap heaps that you know. Look for ${lists(none.map(k => WHERE[k]))}.` : 'The offices are full of metal, wires and chips. More builders would use them up, and a bigger office has more room.'
    }
    if (hallOf(g, u) && racksFor(g, u) > 0) {
        const short = STUFF.filter(k => (FLOWS.server.takes[k] ?? 0) > stockOf(g, k))
        return g.data < DATA.server ? `The next server takes data. ${dataComes(g)}` : short.length ? `The next server takes ${lists(short.map(k => `${FLOWS.server.takes[k]} ${k}`))}. Collectors bring it.` : 'Others need what is there. A collector brings more.'
    }
    if (u.role === 'builder') {
        const flow = g.age ? 'desktop' : 'build', what = g.age ? 'desktop' : 'computer', short = STUFF.filter(k => (FLOWS[flow].takes[k] ?? 0) + isKept(g, k) > stockOf(g, k)), kept = short.filter(k => isKept(g, k))
        // what it takes is there, and no spot for what they would make
        if (g.offices.some((_, k) => hasFor(g, k, u, flow)) || !g.offices.some((_, k) => hasSpotFor(g, k, u, flow))) return `${g.offices.length > 1 ? 'The offices with metal, wires and chips are' : 'The office is'} full of computers. Another stand would sell more of them, or a bigger one.`
        return kept.length ? `The ${lists(kept)} in the offices are set aside for what you want to buy.` : !short.length ? 'Others need what is there. A collector brings more.' : `There ${short.length === 1 && short[0] === 'metal' ? 'is' : 'are'} not enough ${lists(short)} for another ${what}. A collector brings more.`
    }
    if (u.role === 'seller') return !g.stands.length ? 'A seller needs a stand. Buy one.' : !standOf(g, u) ? 'Each stand has a seller already. Buy another stand.' : 'There are no computers to sell. A builder makes some.'
    if (u.role === 'layer') return nextWire(g, u) < 0 ? 'All homes that you know are connected. Send somebody to find more.' : hasRoom(g, 'cables', 'cable', u) ? 'There are not enough wires for more cable. A collector brings some.' : ''
    return ''
}
/** Something new, from the beginning */
function begins(u: Doer, job?: Job) {
    u.job = job
    u.stuck = undefined
    u.opened = false
    u.lift = 0
    u.path = []
}
/** By day they do what belongs to their role: first what they are at, then the first of its jobs that can be done. In the evening they go home */
function choose(g: Game, u: Doer) {
    const hour = hourOf(g), isDay = hour >= UP && phaseAt(Math.max(hour, START)) === 0
    if (u.away) {
        if (!isDay) return
        u.away = false
        begins(u, 'come')
    }
    if (!isDay) {
        if (u.job !== 'home') begins(u, 'home')
        return
    }
    // on the way to something that they do: first they get there
    if (u.job && u.job !== 'come' && u.job !== 'stuck' && u.path.length) return
    findsStand(g, u)
    // on the way to where they were sent, or to the office
    if (u.path.length && !u.job || u.job === 'come' && !u.role) return
    const does = u.role ? ROLES[u.role].does : [], job = does.find(k => k === u.job && JOBS[k].can(g, u)) ?? does.find(k => k !== u.job && JOBS[k].can(g, u)) ?? (canUnload(g, u) ? 'come' : u.role ? 'stuck' : undefined)
    // with nothing to do yet they still come
    if (job !== u.job && (job || u.job !== 'come')) begins(u, job)
}
/** A tick of somebody in a company */
function toils(g: Game, u: Doer) {
    u.busy = false
    if (!u.away) {
        if (u.path.length) walk(u, SPEED.walk * teamHas(g, 'walks'))
        else if (u.job) JOBS[u.job].run(g, u)
    }
    choose(g, u)
}
function obey(g: Game, o: Order) {
    if (o.type === 'drop') return void (g.saving = undefined)
    if (o.type === 'buy') return buys(g, o)
    const u = o.who === undefined ? g.you : g.workers.find(w => w.id === o.who)
    if (!u) return
    if (o.type === 'role') {
        u.role = o.role && (ROLES[o.role].age ?? 0) <= g.age ? o.role : undefined
        u.first = o.at
        u.wire = undefined
        // who sold at that stand looks for another one
        if (u.role !== 'seller' || o.at === undefined || !g.stands[o.at] || u.at === o.at) return
        for (const p of team(g)) if (p.at === o.at) {
            p.at = undefined
            begins(p)
        }
        u.at = o.at
        begins(u)
    // then they go on with what they are
    } else if (!u.away) {
        begins(u)
        u.path = findPath(g, u, {x: Math.round(o.x), y: Math.round(o.y)})
    }
}
/** Somebody who moves to the area for the job: they own nothing yet, and come out of the house where they live from now on */
type Newcomer = Person & {id: number, name: string}
function newcomer(g: Game): Newcomer {
    const i = sides(g).reduce((n, c) => n + c.workers.filter(w => w.id >= NPCS.length).length, 0)
    return {...newPerson('npc2', doorOf(HOMES[Math.max(0, QUARTERS[g.side])])), has: {}, id: NPCS.length + i, name: NEWCOMERS[i % NEWCOMERS.length]}
}
/** Somebody without work starts there */
function hire(g: Game, n: Npc | Newcomer): Worker {
    pocket(n)
    const {x, y, faceX, faceY, has, holds, kind} = n, used = team(g).map(o => o.table), table = g.offices.flatMap((_, k) => tablesOf(g, k)).find(i => !used.includes(i))!
    // the same person, and all that is theirs. Nobody has to look after them any more
    const w: Worker = {...newDoer(g, table), x, y, faceX, faceY, has, holds, kind, path: [], lift: 0, id: n.id, name: n.name, job: 'come'}
    for (const k of ['fed', 'energy'] as const) {
        made(g, {[k]: FULL - amount(has, k)})
        has[k] = FULL
    }
    g.workers.push(w)
    if ('doing' in n) {
        Object.assign(n, {path: [], shop: g.side, goal: undefined})
        next(n, 'works')
    }
    g.events.push('hired')
    return w
}
/** Who was hired comes when their time is over: out of the house of the workers, or from where they are when that is near. At night nobody comes */
function arrives(g: Game) {
    const next_ = g.hires[0] as Hire | undefined
    if (!next_ || hourOf(g) < START || phaseAt(hourOf(g)) || --next_.left > 0) return
    g.hires.shift()
    const n = jobless(g) ?? newcomer(g), door = doorOf(HOMES[Math.max(0, QUARTERS[g.side])])
    if ('doing' in n && far(n, door) > 25 * MM) Object.assign(n, door)
    const w = hire(g, n)
    w.role = next_.role
    w.first = next_.first
}
/** Whoever works there lives in the house on its land, if there is one */
const QUARTERS = BASES.map((_, side) => NPCS.findIndex(n => n.building === 'quarters' && n.house.side === side))
/** Where somebody sleeps: in that house, or near the office that they work in when it is another one */
function bedOf(g: Game, w: Worker): number {
    if (!officeOf(w.table) && QUARTERS[g.side] >= 0) return QUARTERS[g.side]
    if (!officeOf(w.table) && w.id < NPCS.length) return w.id
    const at = atTable(g, w.table)
    return HOMES.reduce((best, h, i) => far(h.house, at) < far(HOMES[best].house, at) ? i : best, 0)
}
/** Who does not work for a company any more lives as before */
function isFree(g: Game, w: Worker) {
    // who came for the job moves on
    const n = g.npcs[w.id] as Npc | undefined
    if (!n) return
    Object.assign(n, {x: w.x, y: w.y, has: w.has, holds: w.holds, goal: undefined, at: -1, spot: -1})
    next(n, 'sleeps')
}

// ── buying from people ───────────────────────────────────────────────────────────────────────────────────────────────

/** Further than this one goes only for what cannot wait (mm) */
const FAR = 80 * MM
/** Later than this nobody expects a stand to be open */
const CLOSES = 17.5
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

// ── the neighbours ───────────────────────────────────────────────────────────────────────────────────────────────────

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
// ── what they do ───────────────────────────────────────────────────────────────────────────────────────────────────────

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
function forFun(g: Game, n: Npc): number {
    const w = sides(g).map(c => tieOf(c, n).knows ? wishOf(c, n) : undefined).find(Boolean)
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
const knows = (g: Game, n: Npc) => tieOf(g, n).knows = true
/** What somebody can go out for: where that is, or nothing if it cannot be done now */
const ERRANDS: Record<ErrandId, (g: Game, n: Npc) => Goal | undefined> = {
    // still thinking about something, and able to pay it now: to the nearest stand that has it
    stand(g, n) {
        const open = sides(g).flatMap(c => {
            const w = wishOf(c, n), t = tieOf(c, n)
            return !w || c.over || t.seen || !t.knows || !canPay(c, n) ? [] : c.stands.filter(s => s.done && count(s.shelf, w.what) && hourOf(g) + hoursTo(n, s) < CLOSES).map(s => ({s, c}))
        }).sort((a, b) => far(a.s, n) - far(b.s, n))[0]
        return open && {what: 'stand', x: open.s.x, y: open.s.y + 2600, stay: HOUR / 2, looks: {x: 0, y: -1000}, shop: open.c.side}
    },
    garden(g, n) {
        return seatIn(g, nearby(g, n, GARDENS.filter((o, i) => o.host === undefined && far(o, HOMES[n.id].house) < FAR && !leadsOver(g, n, i)), 3))
    },
    // where one pays: first to who runs it, and with what one has bought to a seat
    treat(g, n) {
        if (goShopping(g, n, 'treats', forFun(g, n), 3)) return {what: 'treat', x: n.x, y: n.y, stay: 0, looks: {x: 0, y: 1000}}
        return
    },
    // to look at something big for a while, side by side
    sight(g, n) {
        const o = nearby(g, n, SIGHTS.filter(p => far(p, HOMES[n.id].house) < 2 * FAR), 4)
        return o && {what: 'sight', x: Math.round(o.x + o.w * (0.1 + n.id % 7 * 0.13)), y: o.y + o.h + 1500, stay: 8 * TICKS, looks: {x: 0, y: -1000}}
    },
    visit(g, n) {
        const who = nearby(g, n, g.npcs.filter(o => o !== n && o.doing === 'home' && craftOf(o) && !g.npcs.some(q => q !== n && q.goal?.who === o.id)), 5)?.id
        if (who === undefined) return
        const c = counter(HOMES[who])
        return {what: 'visit', x: c.x - 1100, y: c.y - 200, stay: 9 * TICKS, looks: {x: 700, y: -700}, who}
    },
    // to look for work, anywhere but on the land of a company
    seek(g) {
        for (;;) {
            const p = {x: Math.round(FIELD.x + (0.05 + random(g) * 0.9) * FIELD.w), y: Math.round(FIELD.y + (0.05 + random(g) * 0.9) * FIELD.h)}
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
    const goal = ERRANDS.stand(g, n) ?? ERRANDS[l.goes[n.outings++ % l.goes.length]](g, n) ?? ERRANDS.garden(g, n)
    // they have gone to buy something first
    if (n.doing !== 'strolls') return
    if (goal && (goal.what === 'stand' || inTime(goal))) return goal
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
    n.at = n.spot = -1
    next(n, 'strolls')
}
/** Nobody is there any more: they go on */
function closed(g: Game, n: Npc): boolean {
    if (isOpen(g, n.at)) return false
    leaves(n)
    return true
}
/** A stand in sight that is open, and the place on it of something that they want and that nobody stands before */
function finds(g: Game, n: Npc): [number, number] | undefined {
    const w = wishOf(g, n), sight = SIGHT * teamHas(g, 'sees')
    if (!w || g.over || tieOf(g, n).seen) return
    for (const [i, s] of g.stands.entries()) {
        if (far(s, n) > sight * SIZES.stand[s.level].seen || !isOpen(g, i)) continue
        const spot = s.shelf.findIndex((o, k) => o && isA(o, w.what) && !g.npcs.some(p => p.shop === g.side && p.at === i && p.spot === k))
        if (spot >= 0) return [i, spot]
    }
    return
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
            if ((!n.shopped || forFun(g, n) > 50) && goShopping(g, n, 'crafts', forFun(g, n), 8)) {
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
        const {most, gives} = FLOWS[craft]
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
        const out = isOut(lifeOf(n), hourOf(g)), all = sides(g), found = all.map(c => finds(c, n)), side = found.findIndex(Boolean)
        if (side >= 0) {
            // what is that there?
            const [at, spot] = found[side]!
            Object.assign(n, {shop: side, at, spot, path: [], goal: undefined})
            next(n, 'comes')
        } else if (!out && (n.goal?.what === 'roam' || n.goal?.what === 'seek')) {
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
            if (n.goal.who !== undefined) for (const c of all) if (wishOf(c, n) && owns(g.npcs[n.goal.who], wishOf(c, n)!.what)) knows(c, n)
            n.goal = undefined
        }
    },
    comes(g, n) {
        if (closed(g, n) || !isAt(g, n, {x: g.stands[n.at].x + SHELF[n.spot % SHELF.length], y: g.stands[n.at].y + 1700 + Math.floor(n.spot / SHELF.length) * 800})) return
        face(n, n.x, n.y - 1)
        next(n, 'looks')
        g.events.push('sees')
    },
    looks(g, n) {
        if (closed(g, n) || !waited(n, TIME.look)) return
        Object.assign(tieOf(g, n), {knows: true, seen: true})
        next(n, canPay(g, n) ? 'pays' : 'thinks')
    },
    // says that it is too much now, and goes on
    thinks(_g, n) {
        if (waited(n, TIME.answer)) leaves(n)
    },
    pays(g, n) {
        const what = !closed(g, n) && g.stands[n.at].shelf[n.spot]
        if (!what) return
        const who = keeper(g, n.at)!, cash = priceOf(what)
        face(n, who.x, who.y)
        if (!waited(n, TIME.decide)) return
        pay(n, g.you, cash)
        g.earned += cash
        g.deals++
        g.today.earned += cash
        g.today.deals++
        g.sold = {what, cash, at: g.stands[n.at]}
        next(n, 'fetches')
        g.events.push('sold')
    },
    // it is theirs already
    fetches(g, n) {
        const s = g.stands[n.at]
        if (!isAt(g, n, beforeShelf(s, n.spot))) return
        face(n, n.x, n.y - 1)
        if (!took(n)) return
        n.holds = {what: s.shelf[n.spot]!, n: 1}
        s.shelf[n.spot] = undefined
        n.at = n.spot = -1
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
/** To the nearest scrap heap with it: the chips in it are as good as new */
function scraps(g: Game, n: Npc, k: ResourceId) {
    made(g, {[k]: 1}, -1)
    add(n.has, {[k]: -1})
    toHeap(g, HOMES[n.id].house, chipsIn(k))
}
/** So many chips, to the nearest heap with room */
function toHeap(g: Game, from: Point, chips: number) {
    const all = HEAPS.map((_, i) => i).sort((a, b) => far(from, HEAPS[a]) - far(from, HEAPS[b]))
    for (let c = 0; c < chips; c++) {
        const free = all.map(h => g.places.heap.indexOf(undefined, h * EACH)).find((i, a) => i >= 0 && i < (all[a] + 1) * EACH)
        if (free === undefined) return
        g.places.heap[free] = 'chips'
        made(g, {chips: 1})
    }
}
/** So many chips went into it */
const chipsIn = (k: ResourceId) => Object.values(FLOWS).find(f => k in f.gives)?.takes.chips ?? 0
function goesHome(g: Game, n: Npc) {
    const h = HOMES[n.id]
    if (!isAt(g, n, h.seat)) return
    face(n, n.x + h.looks.x, n.y + h.looks.y)
    usesUp(g, n)
    if (n.holds && !took(n)) return
    // broken, after some days
    if (n.since !== undefined && n.doing !== 'brings') for (const k of things('computers')) if (owns(n, k) && g.tick - n.since > (trait(k, 'days') ?? Infinity) * DAY / amount(n.has, k)) {
        scraps(g, n, k)
        n.since = g.tick
        for (const c of sides(g)) c.today.broke = (c.today.broke ?? 0) + 1
    }
    // what they wanted from you. The next wish begins from the beginning
    if (n.doing === 'brings') {
        // the old one goes to a scrap heap
        const old = n.holds && WISHES.find(w => w.instead && isA(n.holds!.what, w.what))?.instead, k = old && things(old).find(o => o !== n.holds!.what && owns(n, o))
        if (k) scraps(g, n, k)
        if (!n.holds || !owns(n, n.holds.what)) n.since = g.tick
        // everybody in the building hears of it, and comes to see it when they have the cash
        for (const o of [n.id, ...NEIGHBOURS[n.id]].map(i => g.npcs[i])) if (n.holds && wishOf(g, o) && isA(n.holds.what, wishOf(g, o)!.what)) knows(g, o)
    }
    pocket(n)
    next(n, 'home')
}

// ── who searches where ───────────────────────────────────────────────────────────────────────────────────────────────

/** Once a day everybody who is online looks around, a tenth of them each hour. Half of them stay where they are; the others choose, and a machine that is twice as good gets four times as many of them */
function searches(g: Game, hour: number) {
    const all = sides(g), good = all.map(c => c.over ? 0 : serversOf(c) ** 2), sum = good.reduce((a, o) => a + o, 0)
    for (const n of g.npcs) {
        if (n.uses !== undefined && (!good[n.uses] || n.doing === 'works' || !isOnNet(g, n))) n.uses = undefined
        if (!sum || n.id % 10 !== hour - START || n.doing === 'works' || !isOnNet(g, n) || n.uses !== undefined && random(g) < 0.5) continue
        let left = random(g) * sum
        n.uses = good.findIndex(o => (left -= o) < 0)
    }
}
/** Old servers break, as old computers do. Their chips are on a scrap heap again */
function wears(g: Game) {
    for (const h of g.halls) for (let n = Math.floor(count(h.racks) / DATA.breaks); n > 0; n--) {
        // those who stand there longest are the first
        h.racks.splice(h.racks.findIndex(Boolean), 1)
        h.racks.push(undefined)
        made(g, {server: 1}, -1)
        toHeap(g, h, chipsIn('server'))
        g.today.worn = (g.today.worn ?? 0) + 1
    }
}

// ── a tick ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What somebody is doing, as far as their body is concerned */
function npcState(g: Game, n: Npc): State {
    if (n.doing === 'sleeps') return 'asleep'
    if (n.holds) return 'carrying'
    const sits = n.doing === 'strolls' && n.goal?.what === 'garden' && !n.path.length
    return sits || n.doing === 'home' && (n.tired || isResting(lifeOf(n), hourOf(g))) ? 'resting' : 'awake'
}

/** What people do at a stand: that is a matter of the company it belongs to */
const DEALS: Doing[] = ['comes', 'looks', 'thinks', 'pays', 'fetches', 'brings']
/** Whoever works for a company tells the people they meet, and those at home where they walk past, of its stands */
function tells(g: Game) {
    const all = team(g).filter(u => !u.away)
    let homes = 0
    for (const n of g.npcs) {
        if (tieOf(g, n).knows || n.doing === 'works' || n.doing === 'sleeps' || !wishOf(g, n)) continue
        const home = n.doing === 'home' || n.doing === 'eats', p = home ? HOMES[n.id].house : n
        if (!all.some(u => far(p, u) < (home ? 2 * TALK : TALK))) continue
        knows(g, n)
        if (home) homes++
    }
    if (homes) g.events.push('told')
}
/** What nobody buys any more is taken apart: parts for the next ones */
function recycles(g: Game) {
    const back = (all: (ResourceId | undefined)[], isTaken = (_i: number) => false) => all.forEach((k, i) => {
        if (!k || !isOutdated(g, k) || isTaken(i)) return
        all[i] = undefined
        made(g, {[k]: 1}, -1)
        for (let c = 0; c < chipsIn(k); c++) {
            const at = freeIn(g, 'chips')[0], to = at === undefined ? g.places.heap : g.places.chips, free = at ?? to.indexOf(undefined)
            if (free < 0) return
            to[free] = 'chips'
            made(g, {chips: 1})
        }
    })
    back(g.places.done)
    g.stands.forEach((s, at) => back(s.shelf, i => g.npcs.some(n => n.shop === g.side && n.at === at && n.spot === i)))
}
/** A tick of a company: its orders, those who work there, and what comes in */
function runs(g: Game, orders: Order[]) {
    const hour = hourOf(g)
    for (const o of orders) obey(g, o)
    arrives(g)
    for (const u of team(g)) toils(g, u)
    if (g.age && g.tick % TICKS === 0) recycles(g)
    if (g.saving && g.tick % TICKS === 0) {
        const {what, at, x, y} = g.saving as {what: Good, at?: number, x?: number, y?: number}
        // the cash is gone, or something else stands there now
        if (whyNot(g, what, at) || at === undefined && isPlaced(what) && !canPlace(g, x!, y!, what)) {
            g.saving = undefined
            g.events.push('drops')
        } else if (!Object.keys(lacksFor(g, what, at)).length) buys(g, {type: 'buy', what, at, x, y})
    }
    if (hour === START) {
        g.today = newToday()
        wears(g)
    }
    // and leaves something behind
    if (g.age >= GOODS.hall.age! && DATA.hours.includes(hour)) g.data += online(g)
    // who is online pays for it every morning
    if (hour === ONLINE.at) {
        let bill = g.ads = DATA.ads * usersOf(g)
        // those who want to be found are everywhere
        add(g.you.has, {cash: bill})
        made(g, {cash: bill})
        for (const n of g.npcs) {
            const cash = n.doing !== 'works' && isOnline(g, n) ? Math.min(amount(n.has, 'money'), ONLINE.pays * amount(n.has, 'desktops')) : 0
            pay(n, g.you, cash)
            bill += cash
        }
        if (bill) {
            g.bill = bill
            g.earned += bill
            g.today.earned += bill
            g.events.push('bill')
        }
    }
    if (VIEW.on && g.tick % 5 === 0) for (const p of eyes(g)) lookAround(g, p)
    if (g.tick % TICKS === 0 && g.stands.some(s => s.done)) tells(g)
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
    for (const n of g.npcs) {
        const c = DEALS.includes(n.doing) ? all[n.shop] : g
        if (n.path.length && n.doing !== 'strolls') walk(n, n.doing === 'comes' ? SPEED.comes : SPEED.walk)
        else DOES[n.doing](c, n)
    }
    all.forEach((c, i) => {
        if (!c.over) runs(c, orders[i] ?? [])
        else if (c.workers.length) {
            for (const w of c.workers) isFree(c, w)
            c.workers = []
        }
    })
    if (Number.isInteger(hourOf(g)) && hourOf(g) >= START && hourOf(g) < START + 10) searches(g, hourOf(g))
    if (hourOf(g) === UP) for (const n of g.npcs) if (n.doing !== 'works') {
        const cash = WAGE * wantsOf(g, n.id)
        add(n.has, {cash})
        made(g, {cash})
    }
    // in the night people throw things away
    if (hourOf(g) === UP) for (let k = 0; k < HEAPS.length; k++) for (let i = k * EACH, n = 0; i < (k + 1) * EACH && n < THROWN; i++) if (!g.places.heap[i]) {
        g.places.heap[i] = kindAt(i)
        made(g, {[kindAt(i)]: 1})
        n++
    }
    if (clock(g) % DAY === 0) g.log.push(all.map(c => [c.earned, online(c)]))
    // who knows a company that has grown hears of it, when the work has begun
    if (hourOf(g) === START + 0.5) for (const c of all) if (grownToday(c).length) c.events.push('grown')
    // the first at the top of the list has won
    if (g.tick % TICKS === 0 && !all.some(c => c.won)) for (const c of all) if (sizeOf(c) >= LIST.needs) {
        c.won = true
        c.events.push('won')
        break
    }
    return g
}
