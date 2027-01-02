/** Runs the tables of `data.ts`: types, who has what, work, meals, trade. It knows no flow by its name, and of the resources only that one pays with money and has a body */
import {Amounts, FlowId, FLOWS, HOUR, Job, KindId, PEOPLE, Needs, PlaceId, PLACES, ResourceId, RESOURCES, RoleId, SIZES, StageId, START, State, DAY, ErrandId, Traits, TypeId, TYPES, What} from './data.js'
import type {LevelId, StuffId} from './data.js'
import type {Point} from './map.js'

/** Work that somebody has begun: which step, and how far in it (ticks at normal speed). It stays when they walk away */
export interface Work {flow: FlowId, step: number, done: number}
/** What lies in each spot of a place */
export type Spots = (ResourceId | undefined)[]
export interface Person extends Point {
    kind: KindId
    /** What they own, and what is part of them (energy) */
    has: Amounts
    /** What they hold in their hands */
    holds?: {what: ResourceId, n: number, /** where it lay */ from?: PlaceId}
    /** Points still to walk to, the next one first */
    path: Point[]
    /** Ticks into lifting something, putting it down, paying or eating */
    lift: number
    faceX: number
    faceY: number
}
/** Somebody in a company: you, and those who work for you. All of them are the same */
export interface Doer extends Person {
    /** Why they stand there, while their job is `stuck` */
    stuck?: Stuck
    /** Which table is theirs */
    table: number
    /** What they are, and which of its jobs they are at */
    role?: RoleId
    job?: Job
    /** The stand that they sell at, a place in `stands` */
    at?: number
    /** The office that a collector brings something to, and what */
    office?: number
    gets?: StuffId
    /** The place that they were told to work at first: a scrap heap in HEAPS, or a building in ROUTES */
    first?: number
    /** Stands there, and it is open */
    opened: boolean
    /** At work now */
    busy: boolean
    /** The piece of cable that they put up now, a place in WIRES, and for how many the roll was used */
    wire?: number
    used?: number
    /** At home for the night, out of sight */
    away: boolean
}
/** Somebody who lives here, and works for a company */
export interface Worker extends Doer {
    /** Who that is: their place in `npcs` */
    id: number
    name: string
}
export type Doing = 'home' | 'eats' | 'bed' | 'sleeps' | 'strolls' | 'comes' | 'looks' | 'thinks' | 'pays' | 'fetches' | 'brings' | 'shops' | 'buys' | 'back' | 'works'
export interface Goal extends Point {what: ErrandId, stay: number, looks: Point, /** a neighbour, by their place in the list */ who?: number, /** whose stand that is */ shop?: number}
/** What somebody knows of a company */
export interface Tie {
    /** Has been at the stand on this walk */
    seen: boolean
    /** Knows of it, and what one gets there */
    knows: boolean
}
export interface Npc extends Person {
    /** Their place in NPCS and HOMES */
    id: number
    name: string
    /**
     * `home`: works at the table, or rests. `eats` there. To `bed`, then `sleeps` in the house. `strolls`: free time. Who sees a stand `comes` over and `looks`; then `pays`, `fetches` the
     * computer and `brings` it home, or `thinks` about how to get the cash. `shops` at a neighbour's, then `buys`. `back`: on the way home. Who `works` for a company is in its `workers`
     */
    doing: Doing
    /** Ticks into what takes a while on the spot */
    wait: number
    /** The piece they work on, once they have all it takes */
    work?: Work
    /** Where they go in their free time, and what for */
    goal?: Goal
    /** How many times they have gone out for something */
    outings: number
    /** Whose stand this is about, or who they work for: a place in `sides`; which of the stands, and which spot on it, or -1 */
    shop: number
    at: number
    /** When they brought home the last thing that they bought from a company */
    since?: number
    spot: number
    /** What they know of each company */
    ties: Tie[]
    /** Whose goods this one wants: a place in `npcs` */
    to: number
    /** Bought something for fun today */
    shopped: boolean
    /** Has worked until there was nothing left, and rests now */
    tired: boolean
    /** With which company they search: a place in `sides` */
    uses?: number
}
/** A table: what is being made there, or lies there finished, and what lies there until all is there that the work takes. */
export interface Desk {work?: Work, ready?: ResourceId, lies: Amounts, /** the poles that they put up now */ poles?: Work}
export interface Stand extends Point {
    /** Somebody puts it up */
    work?: Work
    /** Finished */
    done: boolean
    /** What is for sale there */
    shelf: Spots
    /** How big it is, a place in SIZES */
    level: number
}
/** The corner of an office, and how big it is: a place in SIZES */
export interface OfficeAt extends Point {level: number}
/** The middle of a server hall, how big it is, and what is in it: that is the search machine */
export interface Hall extends Point {level: number, racks: Spots}
export const newHall = (x: number, y: number): Hall => ({x: Math.round(x), y: Math.round(y), level: 0, racks: Array.from({length: SIZES.hall[0].racks}, () => undefined)})
export const newStand = (x: number, y: number): Stand => ({x: Math.round(x), y: Math.round(y), done: false, level: 0, shelf: Array.from({length: SIZES.stand[0].shelves}, () => undefined)})
/** What a company has done since the morning: for the report in the evening */
export interface Today {deals: number, earned: number, /** pieces of scrap that were brought in */ got: number, /** so many of each thing were made */ made: Amounts, /** so many computers broke in the whole area */ broke?: number, /** servers of theirs that broke */ worn?: number}
export const newToday = (): Today => ({deals: 0, earned: 0, got: 0, made: {}})
/** What a company has: all of it is theirs alone */
export interface Hire {role?: RoleId, first?: number, left: number}
/** Why it does not go on for somebody: which thing is missing, and in which office */
export interface Stuck {why: 'parts' | 'full' | 'room' | 'heaps' | 'stand' | 'goods' | 'homes' | 'data' | 'hall', what?: StuffId, at: number}
export interface Company {
    /** Which one, a place in `sides`: 0 is yours */
    side: number
    /** What you own is what the company has: cash, and improvements */
    you: Doer
    /** Those who work for it */
    workers: Worker[]
    places: Record<PlaceId, Spots>
    /** The tables in all offices, `MOST.tables` for each of them, also those that it is too small for. Everybody has one, and moves to another office when there is more to do */
    tables: Desk[]
    /** Nobody runs it */
    over?: boolean
    /** What was sold last, for how much, and where */
    sold?: {what: ResourceId, cash: number, at: Point}
    /** All that came in by selling */
    earned: number
    /** So many things were sold */
    deals: number
    /** What was done since the morning */
    today: Today
    stands: Stand[]
    /** Who is hired and not there yet, one after the other: what they shall be, where, and how long it takes (ticks) */
    hires: Hire[]
    /** Each office: the first is beside the garage */
    offices: OfficeAt[]
    halls: Hall[]
    /** What those who are online with them have left. Servers take it */
    data: number
    /** What came in this morning from those who want to be found */
    ads?: number
    /** What they want to buy as soon as all that it takes is there: nobody uses that up */
    saving?: {what: string, at?: number, x?: number, y?: number}
    /** Which age it is, a place in AGES */
    age: number
    /** Which pieces of the cable are there */
    wires: boolean[]
    /** When the cable got to each building: a tick, or nothing */
    since: (number | undefined)[]
    /** They were at the top of the list first */
    won?: boolean
    /** What came in for being online this morning */
    bill?: number
    /** Which squares of the field they have seen */
    seen: boolean[]
    events: GameEvent[]
}
/** The field and all who live there, with your company on top. The other companies are in `others` */
export interface Game extends Company {
    tick: number
    npcs: Npc[]
    others: Company[]
    /** What came into the game since the start, less what went out of it: made and used up */
    net: Amounts
    /** What was sold in this tick: by whom, and for how much */
    sales: {by: number, cash: number}[]
    /** For the walks people take */
    seed: number
    /** How good the other companies are */
    level: LevelId
    /** Where it began */
    stage: StageId
    /** What each company is called */
    names: string[]
    /** At the end of each day, for each company: cash earned, and people online */
    log: [number, number][][]
}
/** What all companies share */
const SHARED = ['tick', 'npcs', 'others', 'net', 'sales', 'seed', 'level', 'stage', 'names', 'log'] as const
const SIDES = new WeakMap<Game, Game[]>()
/** The same game from the side of each company, yours first: what is theirs is in place of what is yours. All rules ask only their own side, so that they are the same for everybody */
export function sides(g: Game): Game[] {
    let all = SIDES.get(g)
    if (all) return all
    all = [g, ...g.others ?? []].map((o, i) => {
        if (!i) return g
        // the scrap heaps are for all
        o.places.heap = g.places.heap
        const look = (from: object, keys: readonly string[]) => Object.fromEntries(keys.map(k => [k, {enumerable: true, get: () => (from as any)[k], set: (v: unknown) => (from as any)[k] = v}]))
        return Object.defineProperties({}, {...look(o, ['side', 'you', 'workers', 'places', 'tables', 'over', 'sold', 'earned', 'deals', 'today', 'stands', 'hires', 'offices', 'age', 'wires', 'since', 'won', 'bill', 'seen', 'events', 'saving', 'halls', 'data', 'ads']), ...look(g, SHARED)}) as Game
    })
    for (const o of all) SIDES.set(o, all)
    return all
}
export type GameEvent = 'told' | 'better' | 'age' | 'online' | 'bill' | 'won' | 'made' | 'empty' | 'sees' | 'hired' | 'sold' | 'stand' | 'server' | 'saves' | 'drops' | 'grown' | 'hires'

// ── the time ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Ticks since midnight before the first day */
export const clock = (g: Game) => g.tick + START * HOUR
/** The hour of the day, 0 to 24 */
export const hourOf = (g: Game) => clock(g) % DAY / HOUR

// ── types ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const isThing = (what: What): what is ResourceId => what in RESOURCES
/** Remembers what was worked out: the tables do not change while the game runs */
function remembered<K, V>(look: (k: K) => V): (k: K) => V {
    const all = new Map<K, V>()
    return k => {
        let v = all.get(k)
        if (v === undefined) all.set(k, v = look(k))
        return v
    }
}
/** The types something is in, the main one first */
export const groups = (what: What): TypeId[] => [isThing(what) ? RESOURCES[what].in : TYPES[what].in ?? []].flat()
/** The thing itself, the types it is in, then the types those are in, and so on to the top: the nearest first, each once */
export const kinds = remembered((what: What): What[] => {
    const all = [what]
    for (const k of all) all.push(...groups(k).filter(o => !all.includes(o)))
    return all
})
/** Scrap is one of the computer parts, and one of the goods */
export const isA = (thing: ResourceId, what: What) => kinds(thing).includes(what)
/** All things of a type */
export const things = remembered((what: What) => (Object.keys(RESOURCES) as ResourceId[]).filter(o => isA(o, what)))
/** What is said of a thing, or else of the nearest type it is in */
export function trait<K extends keyof Traits>(what: What, key: K): Traits[K] {
    for (const k of kinds(what)) {
        const v = (isThing(k) ? RESOURCES[k] : TYPES[k as TypeId])[key]
        if (v !== undefined) return v
    }
    return undefined
}
/** The row of a table for a thing, or else for the nearest type it is in */
export const rowFor = <T>(table: Partial<Record<What, T>>, what: What): T | undefined => table[kinds(what).find(k => k in table)!]

// ── who has what ─────────────────────────────────────────────────────────────────────────────────────────────────────

const each = <K extends What>(a: Partial<Record<K, number>>) => Object.entries(a) as [K, number][]
/** How many of a thing, or of all things of a type */
export const amount = (a: Amounts, what: What) => isThing(what) ? a[what] ?? 0 : things(what).reduce((n, k) => n + (a[k] ?? 0), 0)
export const has = (p: Person, needs: Needs) => each(needs).every(([k, n]) => amount(p.has, k) >= n)
/** So many more of one thing. None is the same as not there */
function addOne(to: Amounts, k: ResourceId, n: number) {
    const now = (to[k] ?? 0) + n
    if (now) to[k] = now
    else delete to[k]
}
/** Adds to what is there; `times` -1 takes away */
export function add(to: Amounts, a: Amounts, times = 1) {
    for (const [k, n] of each(a)) addOne(to, k, n * times)
}
/** Takes what is needed out of what is there, and says which things that were */
export function spend(from: Amounts, needs: Needs): Amounts {
    const out: Amounts = {}
    for (const [what, n] of each(needs)) {
        let left = n
        for (const k of things(what)) {
            const some = Math.min(left, from[k] ?? 0)
            if (some > 0) add(out, {[k]: some})
            left -= some
        }
    }
    add(from, out, -1)
    return out
}
export const count = (spots: Spots, what?: What) => spots.filter(o => o && (!what || isA(o, what))).length
/** So many of each thing an office of this size has room for */
export const roomAt = (place: PlaceId, level: number): number => {
    const size: {room: number, done?: number} = SIZES.office[level]
    return place === 'done' && size.done || Math.round(PLACES[place].room * size.room)
}
const BIGGEST = SIZES.office.length - 1
/** Every office has places in `places` and `tables` for as many as in the biggest one, so that nothing moves when it grows */
export const MOST = {tables: SIZES.office[BIGGEST].tables, metal: roomAt('metal', BIGGEST), wires: roomAt('wires', BIGGEST), chips: roomAt('chips', BIGGEST), done: roomAt('done', BIGGEST), cables: roomAt('cables', BIGGEST)}
export type InOffice = Exclude<PlaceId, 'heap'>
/** The places in `places` that an office has now */
const spotsOf = remembered((key: string) => {
    const [place, k, level] = key.split(' ')
    return Array.from({length: roomAt(place as InOffice, +level)}, (_, i) => +k * MOST[place as InOffice] + i)
})
export const placesOf = (g: Pick<Game, 'offices'>, place: InOffice, k: number) => spotsOf(`${place} ${k} ${g.offices[k].level}`)
/** And its tables */
export const tablesOf = (g: Pick<Game, 'offices'>, k: number) => Array.from({length: SIZES.office[g.offices[k].level].tables}, (_, i) => k * MOST.tables + i)
/** In which office a table is */
export const officeOf = (table: number) => Math.floor(table / MOST.tables)
/** So many can work for them, with you */
export const seats = (g: Pick<Game, 'offices'>) => g.offices.reduce((n, o) => n + SIZES.office[o.level].tables, 0)
/** The free ones of all offices */
export const freeIn = (g: Pick<Game, 'offices' | 'places'>, place: InOffice) => g.offices.flatMap((_, k) => placesOf(g, place, k)).filter(i => !g.places[place][i])
/** The spot of the last one: from a heap one takes what lies on top */
export const find = (g: Game, place: PlaceId, what: What) => g.places[place].findLastIndex(o => o && isA(o, what))
/** What there is of it in the whole game: with people, in their hands, in every place, and on the tables */
export function total(g: Game, what: What): number {
    const all = sides(g), people: Person[] = [...g.npcs.filter(n => n.doing !== 'works'), ...all.flatMap(c => [c.you, ...c.workers])]
    return people.reduce((a, p) => a + amount(p.has, what) + (p.holds && isA(p.holds.what, what) ? p.holds.n : 0), 0) +
        count(g.places.heap, what) + all.reduce((sum, c) => sum + (Object.keys(c.places) as PlaceId[]).reduce((a, k) => a + (k === 'heap' ? 0 : count(c.places[k], what)), 0) + c.stands.reduce((a, o) => a + count(o.shelf, what), 0) + c.halls.reduce((a, o) => a + count(o.racks, what), 0) + c.tables.reduce((a, t) => a + (t.ready && isA(t.ready, what) ? 1 : 0) + amount(t.lies, what), 0), 0)
}
/** From the hands to somewhere */
export function lay(p: Person, to: Amounts) {
    if (p.holds) add(to, {[p.holds.what]: p.holds.n})
    p.holds = undefined
}
/** From the hands to what they own */
export const pocket = (p: Person) => lay(p, p.has)

// ── people ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export const newPerson = (kind: KindId, at: Point, owns: Amounts = {}): Person => ({x: at.x, y: at.y, kind, has: {...PEOPLE[kind].owns, ...owns}, path: [], lift: 0, faceX: 0, faceY: 1000})
/** Somebody gets or loses some of a thing, but never more than one can have, and never less than none */
export function gain(g: Game, p: Person, what: ResourceId, n: number) {
    const now = p.has[what] ?? 0, then = Math.max(0, Math.min(Math.max(now, trait(what, 'most') ?? Infinity), now + n))
    if (then === now) return
    if (then) p.has[what] = then
    else delete p.has[what]
    addOne(g.net, what, then - now)
}
/** The things that say something about `key`, with what they say */
const saying = remembered((key: keyof Traits) => (Object.keys(RESOURCES) as ResourceId[]).flatMap(k => trait(k, key) === undefined ? [] : [[k, trait(k, key)] as [ResourceId, any]]))
/** What a tick does to somebody's body, by what they are doing */
export function age(g: Game, p: Person, state: State) {
    for (const [k, perHour] of saying('perHour')) {
        const now = state === 'resting' && amount(p.has, k) >= (trait(k, 'restsTo') ?? Infinity) ? 'awake' : state
        gain(g, p, k, (typeof perHour === 'number' ? perHour : perHour[now]) / HOUR)
    }
}
export const isLow = (p: Person, what: What) => amount(p.has, what) <= (trait(what, 'low') ?? -1)
/** The value on a line through points, and flat outside of them */
function onLine(points: [number, number][], at: number): number {
    let [x0, y0] = points[0]
    for (const [x, y] of points) {
        if (at < x) return x === x0 ? y : y0 + (y - y0) * (at - x0) / (x - x0)
        x0 = x
        y0 = y
    }
    return y0
}
/** How fast somebody works: 1 is normal. How they are, and all they own that helps, multiplied */
export function workSpeed(p: Person): number {
    let v = 1
    for (const [k, line] of saying('speedAt')) v *= onLine(line, amount(p.has, k))
    for (const [k, times] of saying('speeds')) if (amount(p.has, k) > 0) v *= times
    return v
}

/** How fast somebody walks: 1 is normal */
export const walkSpeed = (p: Person) => saying('walkAt').reduce((v, [k, line]) => v * onLine(line, amount(p.has, k)), 1)

// ── flows ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Counts what comes into the game and goes out of it */
export function made(g: Game, a: Amounts, times = 1) {
    add(g.net, a, times)
}
const isPersonal = (what: What) => !!trait(what, 'personal')
/** What a flow takes: the things for it, or what it takes out of who does it */
const needs = (flow: FlowId, personal: boolean): Needs => Object.fromEntries(each(FLOWS[flow].takes).filter(([k]) => isPersonal(k) === personal))
/** What things a flow still needs, beside what is there */
export function missing(there: Amounts, flow: FlowId): Needs {
    return Object.fromEntries(each(needs(flow, false)).map(([k, n]) => [k, n - amount(there, k)]).filter(([, n]) => (n as number) > 0))
}
/** Work begins: the things it takes are used up from now on. Nothing, if one is still missing */
export function begin(g: Game, from: Amounts, flow: FlowId): Work | undefined {
    if (Object.keys(missing(from, flow)).length) return
    made(g, spend(from, needs(flow, false)), -1)
    return {flow, step: 0, done: 0}
}
const lengthOf = remembered((flow: FlowId) => FLOWS[flow].steps.reduce((a, o) => a + o.ticks, 0))
/** What of a body it takes */
const takesOut = remembered((flow: FlowId) => each(needs(flow, true)))
/** Has none left of something that the work takes out of them: then it stands still */
export const isSpent = (p: Person, flow: FlowId) => takesOut(flow).some(([k]) => amount(p.has, k) <= 0)
/** A tick of work, so many times as fast. `step`: one is done, `made`: all of them. What it gives is counted; where it goes is up to who calls */
export function work(g: Game, p: Person, w: Work, times = 1): 'step' | 'made' | undefined {
    if (isSpent(p, w.flow)) return
    const {steps, gives, even} = FLOWS[w.flow], speed = even ? 1 : workSpeed(p) * times
    for (const [k, n] of takesOut(w.flow)) for (const o of things(k)) gain(g, p, o, -n * speed / lengthOf(w.flow))
    w.done += speed
    if (w.done < steps[w.step].ticks) return
    w.done -= steps[w.step].ticks
    if (++w.step < steps.length) return 'step'
    w.step = 0
    made(g, gives)
    return 'made'
}
/** How far it is, 0 to 1 */
export function progress(w?: Work): number {
    if (!w) return 0
    const {steps} = FLOWS[w.flow], sum = (n: number) => steps.slice(0, n).reduce((a, o) => a + o.ticks, 0)
    return (sum(w.step) + w.done) / sum(steps.length)
}
/** A tick of something one does with what one owns, and gets oneself what it gives, like eating: true when it is done */
export function use(g: Game, p: Person, flow: FlowId): boolean {
    const {takes, gives, steps} = FLOWS[flow]
    if (++p.lift < steps[0].ticks) return false
    p.lift = 0
    made(g, spend(p.has, takes), -1)
    for (const [k, n] of each(gives)) gain(g, p, k, n)
    return true
}

// ── trade ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const priceOf = (what: What) => trait(what, 'price') ?? Infinity
export const packOf = (what: What) => trait(what, 'pack') ?? 1
/** Packs that somebody can sell of what they own */
export const packs = (p: Person, what: ResourceId) => isPersonal(what) ? 0 : Math.max(0, Math.floor((amount(p.has, what) - (trait(what, 'keeps') ?? 0)) / packOf(what)))
export function pay(from: Person, to: Person, cash: number) {
    add(to.has, spend(from.has, {money: cash}))
}
/** A pack for its price: into the hands of who buys */
export function trade(g: Game, seller: Npc, buyer: Person, what: ResourceId) {
    pay(buyer, seller, priceOf(what))
    add(seller.has, {[what]: -packOf(what)})
    pocket(buyer)
    buyer.holds = {what, n: packOf(what)}
    g.sales.push({by: seller.id, cash: priceOf(what)})
}
/** Room for more: what a new office brings */
export const morePlaces = (g: Pick<Game, 'places' | 'tables'>) => {
    for (const k of Object.keys(PLACES) as PlaceId[]) if (k !== 'heap') g.places[k].push(...Array.from({length: MOST[k]}, () => undefined))
    g.tables.push(...Array.from({length: MOST.tables}, () => ({lies: {}})))
}
export const newPlaces = (): Game['places'] => Object.fromEntries(Object.entries(PLACES).map(([k, {room: n, start = {}}]) => {
    const lie = each(start).flatMap(([what, m]) => Array.from({length: m}, () => what))
    return [k, Array.from({length: k === 'heap' ? n : MOST[k as InOffice]}, (_, i) => lie[i])]
})) as Game['places']
