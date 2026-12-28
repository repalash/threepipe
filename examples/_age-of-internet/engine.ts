/** Runs the tables of `data.ts`: types, who has what, work, meals, trade. It knows no flow by its name, and of the resources only that one pays with money and has a body */
import {Amounts, FlowId, FLOWS, HOUR, Job, KindId, Make, MakeId, PEOPLE, Needs, PlaceId, PLACES, ResourceId, RESOURCES, Routine, RoutineId, START, State, DAY, ErrandId, Traits, TypeId, TYPES, What} from './data.js'
import type {LevelId} from './data.js'
import type {Point} from './map.js'

/** Work that somebody has begun: which step, and how far in it (ticks at normal speed). It stays when they walk away */
export interface Work {flow: MakeId, step: number, done: number}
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
/** A job to do, and the routine that began it */
export interface Want {/** what to order */ what?: ResourceId, job: Job, routine?: RoutineId}
/** Somebody who works in the office: you, and those who work for you */
export interface Doer extends Person {
    /** Which table is theirs */
    table: number
    /** What they do now: the last of `todo`, else their `task`, as far as it can be done */
    job?: Job
    /** The job that they go on with, until you want another one */
    task?: Want
    /** What comes before that, each of them once. The last one is the first to do */
    todo: Want[]
    /** Has worked until there was no energy left. Before the next work they rest */
    worn: boolean
    asleep: boolean
    /** Has opened the stand, and is still there */
    opened: boolean
    /** At work now */
    busy: boolean
    /** The piece of cable that they put up now, a place in WIRES, and for how many the roll was used */
    wire?: number
    used?: number
    /** On the way to buy food: who from, a place in `npcs` */
    from?: number
}
export interface You extends Doer {
    /** What you do by yourself. One that is not here is removed */
    routines: Partial<Record<RoutineId, {on: boolean}>>
    /** All that you have had so far, also those that you have removed */
    known: RoutineId[]
    /** The skills that opened because you had enough for them */
    open: ResourceId[]
    /** The one that you follow now, and the one that could not be done at its time */
    routine?: RoutineId
    skipped?: RoutineId
}
/** Somebody without work who lives here, and works for you since they have taken a job post */
export interface Worker extends Doer {
    /** Who that is: their place in `npcs` */
    id: number
    name: string
    /** At home, out of sight */
    away: boolean
    /** Does not come back: you have let them go, or did not pay them */
    quits: boolean
    /** Has been paid today */
    paid: boolean
    /** Got nothing the last time, and still comes */
    waits?: boolean
    /** In the shops: who they buy from, and where they have been */
    to: number
    been: number[]
    wait: number
}
export type Doing = 'home' | 'eats' | 'bed' | 'sleeps' | 'strolls' | 'comes' | 'looks' | 'asks' | 'thinks' | 'pays' | 'fetches' | 'brings' | 'shops' | 'buys' | 'back' | 'reads' | 'works'
export interface Goal extends Point {what: ErrandId, stay: number, looks: Point, /** a neighbour, by their place in the list */ who?: number, /** the job post that they want to read */ post?: number, /** whose stand or post that is */ shop?: number}
/** What somebody knows of a company */
export interface Tie {
    /** Has been at the stand on this walk */
    seen: boolean
    /** What is new there: the age of it */
    age: number
    /** The day of the last poor answer: not again on the same day */
    poor?: number
    /** How often they have looked at what they want, on the stand or at a neighbour's */
    visits: number
}
export interface Npc extends Person {
    /** Their place in NPCS and HOMES */
    id: number
    name: string
    /**
     * `home`: works at the table, or rests. `eats` there. To `bed`, then `sleeps` in the house. `strolls`: free time. Who sees the stand `comes` over and `looks`; then goes
     * on, or `asks` you something, and `thinks` about the answer when it was a poor one. Else `pays`, `fetches` the computer and `brings` it home. `shops` at a neighbour's, then `buys`. `back`: on the way home.
     * Who has no work and sees a job post `reads` it, and then `works` for you: from then on they are in `workers`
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
    /** Whose stand or job post this is about, or who they work for: a place in `sides` */
    shop: number
    /** When they brought home the last thing that they bought from a company */
    since?: number
    /** The spot on the stand of what this is about, or -1 */
    spot: number
    /** What they know of each company */
    ties: Tie[]
    /** How many of their questions you have answered well */
    convinced: number
    /** What they asked last, and what you said */
    heard?: {asks: string, words: string}
    /** The answers to the present one, in the order they are shown in */
    answers?: number[]
    /** The job post that they go to */
    post?: number
    /** Whose goods this one wants: a place in `npcs` */
    to: number
    /** Bought something for fun today */
    shopped: boolean
    /** Has worked until there was nothing left, and rests now */
    tired: boolean
}
/** A table: what is being made there, or lies there finished, and what lies there until all is there that the work takes. */
export interface Desk {work?: Work, ready?: ResourceId, lies: Amounts, /** the poles that they put up now */ poles?: Work}
export interface Stand extends Point {
    /** The planks are there, and it is being built */
    work?: Work
    /** Finished */
    open: boolean
}
/** What a company has done since the morning: for the report in the evening */
export interface Today {deals: number, earned: number, wages: number, /** old televisions that were brought in */ got: number, /** so many of each thing were made */ made: Amounts}
export const newToday = (): Today => ({deals: 0, earned: 0, wages: 0, got: 0, made: {}})
/** What a company has: all of it is theirs alone */
export interface Company {
    /** Which one, a place in `sides`: 0 is yours */
    side: number
    you: You
    /** Those who work for it */
    workers: Worker[]
    /** The job post that is being written now */
    notice: {work?: Work}
    places: Record<PlaceId, Spots>
    /** The tables in the office: each belongs to one of those who work there */
    tables: Desk[]
    /** Nothing left to eat, and a food level of 0: nothing happens any more */
    over?: boolean
    /** What was sold last, and for how much */
    sold?: {what: ResourceId, cash: number}
    /** All that came in by selling */
    earned: number
    /** So many things were sold */
    deals: number
    /** What was done since the morning */
    today: Today
    stand?: Stand
    /** Which age it is, a place in AGES, and the plan for the next one, once it is paid */
    age: number
    plan?: Work
    /** What is being ordered now */
    order?: {what: ResourceId, work: Work}
    /** Which pieces of the cable are there */
    wires: boolean[]
    /** When the cable got to each building: a tick, or nothing */
    since: (number | undefined)[]
    /** Enough people are online: they have won */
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
    /** What each company is called */
    names: string[]
    /** At the end of each day, for each company: cash earned, and people online */
    log: [number, number][][]
}
/** What all companies share */
const SHARED = ['tick', 'npcs', 'others', 'net', 'sales', 'seed', 'level', 'names', 'log'] as const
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
        return Object.defineProperties({}, {...look(o, ['side', 'you', 'workers', 'notice', 'places', 'tables', 'over', 'sold', 'earned', 'deals', 'today', 'stand', 'age', 'plan', 'order', 'wires', 'since', 'won', 'bill', 'seen', 'events']), ...look(g, SHARED)}) as Game
    })
    for (const o of all) SIDES.set(o, all)
    return all
}
export type GameEvent = 'owes' | 'told' | 'better' | 'age' | 'online' | 'bill' | 'won' | 'took' | 'laid' | 'step' | 'made' | 'empty' | 'sees' | 'asks' | 'good' | 'poor' | 'routine' | 'skipped' | 'added' | 'opened' | 'hired' | 'quit' | 'paid' | 'left' | 'over' | 'sold' | 'home' | 'trade' | 'stand' | 'put' | 'ate' | 'bought' | 'away' | 'awake' | 'tired'

// ── the time ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Ticks since midnight before the first day */
/** When a routine begins, in words */
export function whenOf({when}: Routine): string {
    if ('at' in when) return `At ${when.at}:00${when.low ? `, with ${when.to} meals or fewer` : ''}`
    if ('low' in when) {
        const level = trait(when.low, 'level'), name = (level ?? rowFor({...TYPES, ...RESOURCES}, when.low)!.name).toLowerCase()
        return level ? `When ${name} is ${when.to}` : when.to ? `When you have ${when.to} ${name} left` : `When you have no ${name} left`
    }
    return 'When somebody asks you something'
}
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
/** An old television is one of the computer parts, and one of the parts */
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
export const room = (g: Game, place: PlaceId) => g.places[place].indexOf(undefined)
/** The spot of the last one: from a heap one takes what lies on top */
export const find = (g: Game, place: PlaceId, what: What) => g.places[place].findLastIndex(o => o && isA(o, what))
/** What there is of it in the whole game: with people, in their hands, in every place, and on the tables */
export function total(g: Game, what: What): number {
    const all = sides(g), people: Person[] = [...g.npcs.filter(n => n.doing !== 'works'), ...all.flatMap(c => [c.you, ...c.workers])]
    return people.reduce((a, p) => a + amount(p.has, what) + (p.holds && isA(p.holds.what, what) ? p.holds.n : 0), 0) +
        count(g.places.heap, what) + all.reduce((sum, c) => sum + (Object.keys(c.places) as PlaceId[]).reduce((a, k) => a + (k === 'heap' ? 0 : count(c.places[k], what)), 0) + c.tables.reduce((a, t) => a + (t.ready && isA(t.ready, what) ? 1 : 0) + amount(t.lies, what), 0), 0)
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
/** What somebody has a level of, without the skills */
export const levels = remembered((what: What) => things(what).filter(k => groups(k).includes(what as TypeId)))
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
const needs = (flow: FlowId, personal: boolean): Needs => Object.fromEntries(each((FLOWS[flow] as Make).takes).filter(([k]) => isPersonal(k) === personal))
/** What things a flow still needs, beside what is there */
export function missing(there: Amounts, flow: MakeId): Needs {
    return Object.fromEntries(each(needs(flow, false)).map(([k, n]) => [k, n - amount(there, k)]).filter(([, n]) => (n as number) > 0))
}
/** Work begins: the things it takes are used up from now on. Nothing, if one is still missing */
export function begin(g: Game, from: Amounts, flow: MakeId): Work | undefined {
    if (Object.keys(missing(from, flow)).length) return
    made(g, spend(from, needs(flow, false)), -1)
    return {flow, step: 0, done: 0}
}
const lengthOf = remembered((flow: MakeId) => (FLOWS[flow] as Make).steps.reduce((a, o) => a + o.ticks, 0))
/** What of a body it takes */
const takesOut = remembered((flow: MakeId) => each(needs(flow, true)))
/** Has none left of something that the work takes out of them: then it stands still */
export const isSpent = (p: Person, flow: MakeId) => takesOut(flow).some(([k]) => amount(p.has, k) <= 0)
/** A tick of work, so many times as fast. `step`: one is done, `made`: all of them. What it gives is counted; where it goes is up to who calls */
export function work(g: Game, p: Person, w: Work, times = 1): 'step' | 'made' | undefined {
    if (isSpent(p, w.flow)) return
    const {steps, gives, even, teaches} = FLOWS[w.flow] as Make, speed = even ? 1 : workSpeed(p) * times
    for (const [k, n] of takesOut(w.flow)) for (const o of things(k)) gain(g, p, o, -n * speed / lengthOf(w.flow))
    w.done += speed
    if (w.done < steps[w.step].ticks) return
    w.done -= steps[w.step].ticks
    if (++w.step < steps.length) return 'step'
    w.step = 0
    made(g, gives)
    if (teaches) gain(g, p, teaches, 1)
    return 'made'
}
/** How far it is, 0 to 1 */
export function progress(w?: Work): number {
    if (!w) return 0
    const {steps} = FLOWS[w.flow] as Make, sum = (n: number) => steps.slice(0, n).reduce((a, o) => a + o.ticks, 0)
    return (sum(w.step) + w.done) / sum(steps.length)
}
/** A tick of something one does with what one owns, and gets oneself what it gives, like eating: true when it is done */
export function use(g: Game, p: Person, flow: MakeId): boolean {
    const {takes, gives, steps} = FLOWS[flow] as Make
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
    g.events.push('trade')
}
export const newPlaces = (): Game['places'] => Object.fromEntries(Object.entries(PLACES).map(([k, {room: n, start = {}}]) => {
    const lie = each(start).flatMap(([what, m]) => Array.from({length: m}, () => what))
    return [k, Array.from({length: n}, (_, i) => lie[i])]
})) as Game['places']
