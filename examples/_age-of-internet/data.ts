/**
 * What there is in the game, as tables. The rules in `engine.ts` run any row of them, so that most new things are a new row:
 *
 * - a resource: a row in RESOURCES, `in` one or more of the TYPES. With a `price` people can trade it
 * - a type of resources: a row in TYPES
 * - something that turns goods into others, one or several together: a row in FLOWS
 * - what somebody in a company can be: a row in ROLES, with the jobs that belong to it
 * - something to buy for a company: a row in GOODS, or a resource `in` the type `improvements`
 * - a place where things lie: a row in PLACES, and where that is in `map.ts`
 * - a person: a row in NPCS, of a kind in PEOPLE
 *
 * What people decide to do with it is in `sim.ts`.
 */
export const TICKS = 20
/** An hour of the day takes 24 seconds. The game starts at eight in the morning, when the work begins */
export const HOUR = 24 * TICKS, DAY = 24 * HOUR, START = 8
/** Who sleeps gets up at this hour, a little before the work begins */
export const UP = 7.5
/** A part of the day. You play in the first one; the others pass by so many times as fast */
export interface Phase {name: string, /** from this hour on */ from: number, times: number, says: string}
export const PHASES: Phase[] = [
    {name: 'Work', from: START, times: 1, says: 'people come to your stand'},
    {name: 'Evening', from: 18, times: 10, says: 'everybody goes home'},
    {name: 'Night', from: 21, times: 32, says: 'everybody sleeps'},
]
/** Which of them it is at this hour: a place in PHASES */
export const phaseAt = (hour: number) => Math.max(0, hour < START ? PHASES.length - 1 : PHASES.findLastIndex(p => hour >= p.from))

type Table<K extends string, T> = Record<K, T>

// ── resources ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What somebody is doing, as far as their body is concerned */
export type State = 'awake' | 'carrying' | 'resting' | 'asleep'
/** What something does for everybody in a company */
export interface Team {/** so many times as much they carry at a time */ carries?: number, /** they walk so many times as fast */ walks?: number, /** their stand is seen from so many times as far */ sees?: number, /** how good their cable is: with two cables in a house, people take the better one */ line?: number, /** everybody hears of them, once */ tells?: boolean}
/** What can be said of a resource, or of a whole type of them */
export interface Traits {
    color?: string
    /** Cash for a `pack` of it. Without a price nobody sells it */
    price?: number
    /** How many one gets for the price (1) */
    pack?: number
    /** Who sells it keeps so many for themselves */
    keeps?: number
    /** Who owns one works so many times as fast */
    speeds?: number
    /** So many days it lasts at somebody's home. Then it goes to a scrap heap, and they want a new one. With several of them one breaks after the other */
    days?: number
    /** Is part of somebody: nobody can sell it or put it down */
    personal?: boolean
    /** What one calls how much of it a person has */
    level?: string
    /** Nobody can have more of it */
    most?: number
    /** What an hour adds to it: always, or by what somebody is doing */
    perHour?: number | Record<State, number>
    /** Resting adds to it only up to here. Above that a rest is like any other hour */
    restsTo?: number
    /** How fast one works with so much of it: a line through these points. All that say something about speed are multiplied */
    speedAt?: [amount: number, speed: number][]
    /** The same for walking */
    walkAt?: [amount: number, speed: number][]
    /** So little of it is worth a warning */
    low?: number
    /** A company that has it has all of this from then on */
    team?: Team
    /** It can be had from this age on */
    from?: number
    /** What it is good for, in a sentence */
    says?: string
    /** What it takes beside cash */
    takes?: Stuff
}
/**
 * Types of resources: groups, `in` other groups, or at the top. A thing or a type can be in several: `in: ['food', 'goods']`.
 * The first is the main one, where the page of the tables shows it. What is said of a type is true for all in it, unless
 * something nearer says otherwise, and of two that are as near the first one counts. A flow or a rule may ask for a type
 * (any food) as well as for a thing (apples)
 */
export type TypeId = 'money' | 'food' | 'goods' | 'computers' | 'desktops' | 'crafts' | 'treats' | 'scrap' | 'improvements' | 'person'
export type Groups = TypeId | TypeId[]
export const TYPES: Table<TypeId, Traits & {name: string, in?: Groups}> = {
    money: {name: 'Money', color: '#ffcf1a'},
    food: {name: 'Food', color: '#c4372a', pack: 3, keeps: 3},
    // everything one can make, use to make something else, or sell when it has a price
    goods: {name: 'Goods', color: '#6a4fa3'},
    computers: {name: 'Computers', in: 'goods', color: '#0b6b6e', price: 40, speeds: 2.5},
    // a better one, from the next age on
    desktops: {name: 'Desktops', in: 'computers', color: '#5a6fc0', price: 80, speeds: 4},
    crafts: {name: 'Crafts', in: 'goods', price: 12},
    // bought and enjoyed on the spot
    treats: {name: 'Treats', in: 'goods', color: '#d8567a', price: 5},
    // what people throw away, and everything is built from
    scrap: {name: 'Scrap', in: 'goods', color: '#8a5a33'},
    // bought once by who runs a company, and good for all who work there
    improvements: {name: 'Improvements', color: '#8a5aa8', personal: true},
    // what every person has a level of: it is part of them
    person: {name: 'Person', color: '#4f9a4a', personal: true},
}
/** What can be gathered, in the order in which it is shown */
export const STUFF = ['metal', 'wires', 'chips'] as const
export type StuffId = typeof STUFF[number]
export type Stuff = Partial<Record<StuffId, number>>
/** The things themselves: these are what people own, hold and put down */
export type ResourceId = 'cash' | 'apples' | 'computer' | 'desktop' | 'book' | 'ticket' | 'cake' | 'puzzles' | 'map' | StuffId | 'cable' | 'server' | 'shoes' | 'cart' | 'sign' | 'bikes' | 'posters' | 'fastCable' | 'fed' | 'energy'
export const RESOURCES: Table<ResourceId, Traits & {name: string, in: Groups, /** one of it, in a sentence */ one: string}> = {
    // the item, and the level of money that somebody has
    cash: {name: 'Cash', in: ['money', 'person'], one: 'cash', level: 'Money level'},
    apples: {name: 'Apples', in: 'food', one: 'apples', price: 5},
    computer: {name: 'Computer', in: 'computers', one: 'a computer', days: 4},
    desktop: {name: 'Desktop', in: 'desktops', one: 'a desktop computer', days: 5},
    ticket: {name: 'Film ticket', in: 'treats', one: 'a film ticket', price: 6},
    cake: {name: 'Cake', in: 'treats', one: 'a piece of cake', price: 4},
    book: {name: 'Book', in: 'crafts', one: 'a book'},
    puzzles: {name: 'Chess puzzles', in: 'crafts', one: 'chess puzzles', price: 8},
    map: {name: 'Star map', in: 'crafts', one: 'a star map', price: 14},
    // from washing machines, fans and typewriters
    metal: {name: 'Metal', in: 'scrap', one: 'a piece of metal', color: '#8fa3ad'},
    // from radios, telephones and record players
    wires: {name: 'Wires', in: 'scrap', one: 'a coil of wire', color: '#d9793a'},
    // from old computers, televisions and games. What is broken gives them back
    chips: {name: 'Chips', in: 'scrap', one: 'a chip', color: '#1f7a4e'},
    cable: {name: 'Cable', in: 'goods', one: 'a roll of cable', color: '#33434d'},
    server: {name: 'Server', in: 'goods', one: 'a server', color: '#33434d'},
    shoes: {name: 'Good shoes', in: 'improvements', one: 'good shoes', price: 60, team: {walks: 1.25}, says: 'All of you walk faster.'},
    cart: {name: 'Handcart', in: 'improvements', one: 'a handcart', price: 80, takes: {metal: 3}, team: {carries: 2}, says: 'Collectors bring twice as much at a time.'},
    sign: {name: 'Bigger sign', in: 'improvements', one: 'a bigger sign', price: 50, takes: {metal: 2}, team: {sees: 2.2}, says: 'People see your stand from much further away.'},
    bikes: {name: 'Bicycles', in: 'improvements', one: 'bicycles', price: 140, takes: {metal: 6}, from: 1, team: {walks: 1.4}, says: 'All of you get everywhere much faster.'},
    posters: {name: 'Posters', in: 'improvements', one: 'posters', price: 120, from: 1, team: {tells: true}, says: 'Everybody hears of your stand, wherever they live.'},
    fastCable: {name: 'Faster cable', in: 'improvements', one: 'faster cable', price: 250, takes: {wires: 9}, from: 2, team: {line: 1}, says: 'Where two cables come into a house, people choose yours.'},
    // two meals a day keep it up. Who is hungry works slowly
    fed: {name: 'Food level', in: 'person', one: 'food level', level: 'Food level', most: 100, color: '#c9772b', perHour: -2.5, speedAt: [[0, 0.5], [40, 1]], low: 40},
    // work takes it too. Two days without sleep use up all of it, and who is tired walks slowly
    energy: {name: 'Energy', in: 'person', one: 'energy', level: 'Energy', most: 100, perHour: {awake: -2, carrying: -3, resting: 4, asleep: 11}, restsTo: 30, walkAt: [[0, 0.4], [30, 1]], low: 30},
}
/** A thing, or any of a type */
export type What = ResourceId | TypeId
/** So many of each thing: what somebody owns, what work gives */
export type Amounts = Partial<Record<ResourceId, number>>
/** So many of each thing or type: what a flow needs */
export type Needs = Partial<Record<What, number>>

// ── places ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export type PlaceId = 'heap' | StuffId | 'done' | 'cables'
/** Somewhere that things lie, one in each of its spots */
export interface Place {name: string, room: number, start?: Amounts}
export const PLACES: Table<PlaceId, Place> = {
    // each of them has mostly one kind: see PLAN
    heap: {name: 'Scrap heaps', room: 1200},
    // in the office: what comes in at the back, each kind beside the other, and what is ready to go out at the front
    metal: {name: 'Office, at the back on the left', room: 12, start: {metal: 9}},
    wires: {name: 'Office, at the back in the middle', room: 12, start: {wires: 6}},
    chips: {name: 'Office, at the back on the right', room: 12, start: {chips: 6}},
    done: {name: 'Office, at the front', room: 12, start: {computer: 4}},
    cables: {name: 'Office, at the left', room: 4},
}

// ── flows ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Work: takes some things, one or many, and makes others out of them. What it takes of a body goes bit by bit; the rest when it begins. It goes step by step */
export interface Flow {does: string, takes: Needs, gives: Amounts, steps: {name: string, ticks: number}[], /** takes everybody the same time */ even?: boolean, /** nobody makes more than so many packs ahead */ most?: number, /** from which age on */ age?: number, /** it takes the place of this from then on */ instead?: string}
const step = (name: string, seconds: number) => ({name, ticks: Math.round(seconds * TICKS)})
/** What people do at their table: how long one takes, and how much energy */
const craft = (does: string, gives: Amounts, seconds: number, energy: number, most = 4): Flow => ({does, takes: {energy}, gives, steps: [step(does, seconds)], most})
export const FLOWS = {
    // some of each
    build: {does: 'Builds a computer', takes: {metal: 1, wires: 1, chips: 1}, gives: {computer: 1}, steps: [step('sort', 1.5), step('board', 2.2), step('power', 2.2), step('screen', 2.2), step('case', 2.2), step('on', 1.6)]} as Flow,
    // from its age on they make these, and no more of the old ones
    desktop: {does: 'Builds a desktop', takes: {metal: 1, wires: 1, chips: 2}, gives: {desktop: 1}, steps: [step('open', 3.5), step('put in', 3.5), step('mouse', 3.5), step('try', 2.5)], age: 1, instead: 'build'} as Flow,
    // for the server hall. It takes DATA.server too
    server: {does: 'Builds a server', takes: {metal: 1, chips: 3}, gives: {server: 1}, steps: [step('frame', 3.5), step('boards', 3.5), step('disks', 3.5), step('try', 2.5)], age: 3} as Flow,
    // out of the copper in it
    wire: {does: 'Makes cable', takes: {wires: 2}, gives: {cable: 1}, steps: [step('open', 3), step('pull', 3), step('roll', 3)], age: 2} as Flow,
    // so many pieces of the way with one roll: from pole to pole along the paths, from your office to where people live
    connect: {does: 'Puts up poles and cable', takes: {}, gives: {}, steps: [step('pole', 1.5), step('cable', 1.5)], age: 2} as Flow,
    raise: {does: 'Puts up a stand', takes: {}, gives: {}, steps: ['legs', 'top', 'posts', 'board', 'letters'].map(o => step(o, 1.2))} as Flow,
    write: craft('Writes a book', {book: 1}, 55, 5),
    puzzle: craft('Makes chess puzzles', {puzzles: 1}, 38, 4),
    draw: craft('Draws a star map', {map: 1}, 62, 6),
    film: craft('Shows films', {ticket: 2}, 14, 1, 8),
    bake: craft('Bakes cake', {cake: 2}, 14, 2, 8),
    grow: craft('Picks apples', {apples: 3}, 24, 2, 12),
    eat: {does: 'Eats', takes: {food: 1}, gives: {fed: 50}, steps: [step('eat', 2.5)], even: true} as Flow,
}
export type FlowId = keyof typeof FLOWS
/** What a computer is made of, in the order it goes in. All of it is made from the scrap */
export const PIECES = ['board', 'power', 'screen', 'case'] as const

/** How long other things take (ticks). Who is hired comes after `hire`, always as fast */
export const TIME = {lift: 12, pay: 22, look: 40, answer: 80, decide: 50, rest: 24, hire: 5 * TICKS}

// ── a company ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What somebody in a company does at a time. `come` and `home` are the way to work and back, and `stuck` is when it does not go on: then they stand there and say why */
export type Job = 'fetch' | 'build' | 'desktop' | 'server' | 'wire' | 'connect' | 'raise' | 'stock' | 'tend' | 'come' | 'home' | 'stuck'
/** What somebody is there. They do the first of these jobs that can be done, day after day, until they get another role */
export interface Role {name: string, does: Job[], says: string, /** from which age on */ age?: number}
export type RoleId = 'collector' | 'builder' | 'seller' | 'layer'
export const ROLES: Table<RoleId, Role> = {
    collector: {name: 'Collector', does: ['fetch'], says: 'Brings metal, wires and chips from the scrap heaps to an office.'},
    builder: {name: 'Builder', does: ['server', 'desktop', 'build'], says: 'Makes computers from metal, wires and chips.'},
    seller: {name: 'Seller', does: ['raise', 'stock', 'tend'], says: 'Brings computers to a stand, and sells them there.'},
    layer: {name: 'Cable layer', does: ['connect', 'wire'], says: 'Makes cable from wires, and connects homes with it.', age: 2},
}
/** Where a game can begin. The later ones are companies that have grown up to there by the same rules: see `starts.ts` */
export type StageId = 'garage' | 'team' | 'desktop' | 'network' | 'search'
export const STAGES: Table<StageId, {name: string, says: string, age: number, /** who works there when it begins from nothing. How many there can be is up to the tables, and one of those is yours */ workers: RoleId[], /** how big the office is, a place in SIZES */ office: number, /** what whoever runs it has, if it is not what PEOPLE says */ cash?: number, /** every company begins with full stores of metal, wires and chips, so that one can build right away */ isFull?: boolean}> = {
    garage: {name: 'Garage', says: 'Only you, at home, with a garage. You do everything yourself, until you can pay somebody.', age: 0, workers: [], office: 0, cash: 100},
    team: {name: 'First team', says: 'You have an office and four people. What is missing is a stand.', age: 0, workers: ['collector', 'builder', 'builder', 'seller'], office: 1},
    desktop: {name: 'Desktop Age', says: 'Your company sells well, and people begin to want desktops.', age: 1, workers: [], office: 1},
    network: {name: 'Network Age', says: 'You have two offices and two stands. Now you can connect homes.', age: 2, workers: [], office: 1},
    search: {name: 'Search Age', says: 'People are online with you, and leave data. Your stores are full: now you can build a search machine.', age: 3, workers: [], office: 1, isFull: true},
}
/**
 * How big a stand or an office is: at first, and after each time that you make it bigger. Only what holds more changes, nothing that is there moves.
 * An office has `room` times what PLACES says, and a stand has so many `shelves`, and with a higher sign it is `seen` from so many times as far
 */
export const SIZES = {
    stand: [{name: 'Stand', price: 0, takes: {} as Stuff, shelves: 4, seen: 1}, {name: 'Big stand', price: 80, takes: {metal: 3} as Stuff, shelves: 8, seen: 1.5}, {name: 'Shop', price: 160, takes: {metal: 6} as Stuff, shelves: 12, seen: 2}],
    // whoever begins alone works in the garage: there is one table, and room for no more than one person makes. All that you buy is an office
    office: [{name: 'Garage', price: 0, takes: {} as Stuff, tables: 1, room: 0.5, done: 4}, {name: 'Office', price: 100, takes: {metal: 3} as Stuff, tables: 8, room: 1}, {name: 'Big office', price: 200, takes: {metal: 9} as Stuff, tables: 12, room: 1.5}, {name: 'Huge office', price: 300, takes: {metal: 12} as Stuff, tables: 16, room: 2}],
    hall: [{name: 'Server hall', price: 0, takes: {} as Stuff, racks: 6}, {name: 'Big server hall', price: 500, takes: {metal: 9} as Stuff, racks: 12}, {name: 'Data centre', price: 900, takes: {metal: 12} as Stuff, racks: 18}],
}
/** What a company can buy, beside improvements and the next age. The cash goes to the people around */
export type GoodId = 'worker' | 'stand' | 'office' | 'hall'
export const GOODS: Table<GoodId, {name: string, price: number, /** what it takes beside cash */ takes?: Stuff, /** from which age on */ age?: number, says: string}> = {
    worker: {name: 'Hire', price: 50, says: 'A neighbour without work starts here, or somebody new moves to the area for it. You say what they shall be.'},
    stand: {name: 'Stand', price: 100, takes: {metal: 3}, says: 'You choose the place. Each stand needs a seller.'},
    office: {name: 'Office', price: 300, takes: {metal: 9}, says: 'You choose the place. It has tables for more workers, and room for more metal, wires, chips and computers.'},
    // one is enough: it gets bigger
    hall: {name: 'Server hall', price: 600, takes: {metal: 9, chips: 6}, age: 3, says: 'You choose the place. The servers in it are your search machine: the more there are, the better it is, and the more people use it.'},
}
/** So much cash people get each morning from elsewhere, for each computer that they want. Without it the companies end up with all of the cash, and nobody can buy anything */
export const WAGE = 20
/** What is on a heap with some of everything, three pieces at a time: chips are rare there */
export const MIXED: StuffId[] = ['metal', 'wires', 'metal', 'wires', 'metal', 'chips']
/** So many pieces people throw on each scrap heap every night */
export const THROWN = 30
/** So many pieces of one kind a collector carries at a time */
export const LOAD = 3

// ── people ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export type KindId = 'main' | 'npc1' | 'npc2'
/** A kind of person: who decides for them, and what they own at the start */
export const PEOPLE: Table<KindId, {name: string, control: 'you' | 'plan', owns: Amounts}> = {
    main: {name: 'Main character', control: 'you', owns: {cash: 200, fed: 100, energy: 100}},
    npc1: {name: 'NPC1', control: 'plan', owns: {cash: 60, apples: 3, fed: 50, energy: 90}},
    npc2: {name: 'NPC2', control: 'plan', owns: {cash: 60, apples: 3, fed: 50, energy: 90}},
}
/** To sit in a garden, to see a neighbour, to look at something big, to look at your stand once more, or without a goal */
export type ErrandId = 'garden' | 'treat' | 'visit' | 'sight' | 'stand' | 'roam' | 'seek'
/** The plan of a day, in hours: everybody has the same one, with other hours in it. After midnight it goes on: 26 is two at night */
export interface Life {wakes: number, /** from when until when they are out */ out: [number, number][], dinner: number, /** after dinner: works on, or not */ evening: 'works' | 'rests', sleeps: number, /** why they go out when there is nothing to buy, one after the other */ goes: ErrandId[]}
/** What everybody wants to buy from a company: the first that they do not have yet */
export interface Wish {what: What, /** from which age on */ age?: number, /** it takes the place of this: what they have of it goes to a scrap heap */ instead?: What}
export const WISHES: Wish[] = [
    {what: 'desktops', age: 1, instead: 'computers'},
    {what: 'computers'},
]
/** What somebody lives on */
export interface Trade {
    kind: KindId
    /** So many people do this. One more for each place that somebody runs */
    many: number
    /** What they work on. Without one they look for work */
    craft?: FlowId
    /** A place that they run: their table stands there */
    runs?: 'cinema' | 'cafe'
    /** Sits at the table, or stands behind it */
    seat: 'sits' | 'stands'
    /** What is different from the kind */
    owns?: Amounts
    /** When they go out themselves: who sells to people who come by is there when the others are out */
    out?: [number, number][]
    /** They take turns: each goes out at only one of these times, so that there is always somebody who sells */
    turns?: boolean
    /** Why they go out, if not for what is in their day */
    goes?: ErrandId[]
}
export type TradeId = 'grower' | 'writer' | 'puzzler' | 'mapper' | 'cinema' | 'cafe' | 'firm' | 'none'
export const TRADES: Table<TradeId, Trade> = {
    grower: {kind: 'npc1', many: 12, craft: 'grow', seat: 'stands', out: [[10, 13], [12, 15], [14, 17], [16, 19]], turns: true, owns: {cash: 80, apples: 15}},
    writer: {kind: 'npc1', many: 11, craft: 'write', seat: 'sits', owns: {book: 1}},
    puzzler: {kind: 'npc1', many: 11, craft: 'puzzle', seat: 'sits', owns: {puzzles: 1}},
    mapper: {kind: 'npc1', many: 10, craft: 'draw', seat: 'sits', owns: {map: 1}},
    cinema: {kind: 'npc1', many: 0, craft: 'film', runs: 'cinema', seat: 'stands', out: [[10, 13]], owns: {ticket: 6}},
    cafe: {kind: 'npc1', many: 0, craft: 'bake', runs: 'cafe', seat: 'stands', out: [[14, 17]], owns: {cake: 6}},
    // who does the shopping for a company in the city
    firm: {kind: 'npc1', many: 0, seat: 'sits', out: [[8.5, 17.5]]},
    none: {kind: 'npc2', many: 8, seat: 'sits', out: [[9, 12.5], [13, 17.5]], goes: ['seek', 'seek', 'garden', 'seek', 'treat']},
}
/** The companies: one on each plot with its letter. They are customers like everybody else, but want several computers. Most have something big on the roof, and some are a building of their own */
export interface Firm {letter: string, name: string, /** so many computers they want at first */ wants: number, says: string, /** what they say when they have some */ then: string, floors: number, colors: [wall: string, roof: string], model?: 'school' | 'fuel' | 'works', /** how big it is (m) */ w?: number, h?: number}
export const FIRMS: Firm[] = [
    {letter: '1', name: 'Banana Bank', floors: 5, wants: 6, colors: ['#f1e3a6', '#d9a62b'], says: 'Your money ripens with us. But we count it by hand.', then: 'Your money ripens with us. Now a machine counts it, and it likes bananas too.'},
    {letter: '2', name: 'Burger Bling', floors: 2, wants: 4, colors: ['#e9b7a0', '#b5452c'], says: 'Gold on every burger! Only the bills are a mess.', then: 'Gold on every burger! And since we have a computer on every bill too.'},
    {letter: '3', name: 'Moose Motors', floors: 3, wants: 5, colors: ['#c9d2d8', '#4f5f6b'], says: 'Big cars for big noses. We draw every one on paper.', then: 'Big cars for big noses. The computer says smaller ones. We do not listen.'},
    {letter: '4', name: 'The Sock Exchange', floors: 7, wants: 6, colors: ['#cfe0d6', '#3f7f6d'], says: 'We trade left ones for right ones. Who has which? Nobody knows.', then: 'We found all the left ones! They were on one screen the whole time.'},
    {letter: '5', name: 'Fish & Ships', floors: 3, wants: 4, colors: ['#bcd6e2', '#2f6f93'], says: 'We ship fish, and fish for ships. We keep losing the list.', then: 'We found the list! It was under the fish.'},
    {letter: '6', name: 'The Daily Gossip', floors: 4, wants: 5, colors: ['#ece6d6', '#5d5446'], says: 'All the news that is none of your business. Typed twice, with mistakes.', then: 'All the news that is none of your business. Now before it happens.'},
    {letter: '7', name: 'Cloud Nine Airlines', floors: 6, wants: 6, colors: ['#dbe7f4', '#5a6fc0'], says: 'We never land late. We do not know when we take off either.', then: 'We never land late. And now we even know where.'},
    {letter: '8', name: 'Rock Around the Clock', floors: 4, wants: 4, colors: ['#e3cfe0', '#7d5299'], says: 'We open at one, two, three o’clock. Somebody should write that down.', then: 'We open at one, two, three o’clock. Now it is written down.'},
    {letter: 'A', name: 'School of Hard Clocks', floors: 2, wants: 6, colors: ['#b0583f', '#fffdf5'], model: 'school', w: 14, h: 7, says: 'Two hundred children, and one typewriter.', then: 'Two hundred children, and they explain the computer to us.'},
    {letter: 'E', name: 'Fill Harmonic', floors: 1, wants: 2, colors: ['#fffdf5', '#c4372a'], model: 'fuel', says: 'Petrol and violin music. We never know how much is left of either.', then: 'Petrol and violin music. The screen says which is which.'},
    {letter: 'X', name: 'Widget Works', floors: 2, wants: 5, colors: ['#c9bfa8', '#5a6fc0'], model: 'works', w: 14, h: 9, says: 'We make widgets. Please do not ask how many.', then: 'We make widgets. Now you may ask how many. But not why.'},
]
/**
 * The area grows with the years: the companies get a floor more every so many days, one after the other, until they have `most` of them, and for each they want
 * so many computers more. On the day before one sees that they build. Who is a building of its own stays as it is
 */
export const GROWS = {every: 3, wants: 1, most: 10}
/** The hours that people keep. Everybody has one of these, a little earlier or later */
export const LIVES: Life[] = [
    {wakes: 7, out: [[9.5, 13], [14.5, 17.5]], dinner: 18, evening: 'works', sleeps: 22.5, goes: ['treat', 'sight', 'garden', 'treat', 'visit']},
    {wakes: 5.5, out: [[9, 12], [13.5, 17]], dinner: 17.5, evening: 'rests', sleeps: 21.5, goes: ['garden', 'treat', 'sight', 'visit', 'treat']},
    {wakes: 8, out: [[10, 13.5], [15, 18]], dinner: 18.5, evening: 'rests', sleeps: 23, goes: ['treat', 'sight', 'visit', 'garden']},
    {wakes: 9, out: [[11, 14.5], [15.5, 18.5]], dinner: 19, evening: 'works', sleeps: 24, goes: ['garden', 'sight', 'treat', 'visit', 'treat']},
]
/** How good the other company is. It has the same rules as you, and gets nothing for free: it looks after things more or less often, and hires more or fewer people */
export type LevelId = 'alone' | 'easy' | 'normal' | 'hard'
export interface Level {name: string, says: string, /** so many seconds between two looks at what there is to do */ every: number, /** so many work there at most */ workers: number, /** so many stands at most */ stands: number, /** and so many offices */ offices: number, /** so much cash is left over when they buy something */ spare: number, /** from this day on they think of the next age */ from: number}
export const LEVELS: Table<LevelId, Level> = {
    alone: {name: 'Nobody', says: 'You have the field for yourself. Take all the time you want.', every: 0, workers: 0, stands: 0, offices: 1, spare: 0, from: 0},
    easy: {name: 'Easy', says: 'They take their time. Good for your first game.', every: 90, workers: 4, stands: 1, offices: 1, spare: 150, from: 4},
    normal: {name: 'Normal', says: 'They work about as well as you do. It will be close.', every: 45, workers: 11, stands: 3, offices: 2, spare: 60, from: 2},
    hard: {name: 'Hard', says: 'They waste no time, and hire everybody they can get.', every: 20, workers: 20, stands: 4, offices: 2, spare: 0, from: 0},
}
/** What the other company is called, one of these */
export const COMPANIES = ['Pear', 'Zerocks', 'Yahey', 'Macrosoft']
/** Who moves to the area for work, one after the other. After the last one the first name comes again */
export const NEWCOMERS = ('Ajay Birgit Chidi Dolores Enzo Freya Gustavo Hedwig Ibrahim Joanna Kofi Lucia Marek Noor Ophelia Pavel Queenie Ricardo Saskia Tomoko Ulrike Vidya Winona Ximena Yannick Zora ' +
    'Achim Bettina Cosimo Dagny Edwin Farida Georg Haruka Isidro Judith Konrad Lorna Mateo Nellie Olaf Priya Rufus Sunita Tobias Ursel Valentin Wilfred Yvette Zoltan').split(' ')
export const NAMES = ('Rosa Omar Kenji Ada Bela Carlo Dina Emil Fatma Goran Hana Ivan Jana Karim Lena Milo Nadia Oskar Paula Quinn Rahel Sami Tara Udo Vera Wanda Xaver Yara Zeno Alma Bruno Clara Dario Elif Felix Greta Hugo Ines Jonas Kira ' +
    'Luca Mona Nils Olga Petra Ravi Sofia Timo Ulla Viktor Agnes Boris Cleo Dora Edgar Frida Gino Holly Igor Judy Kasper Lola Manu Nora Otto Pippa Quentin Rita Silas Thea Ugo Vito Wilma Xenia Yusuf Zola Anton Beryl Cyril Daisy Ezra Flora Gus Hilda Ike Jolanda Kurt Leni Moritz Nell').split(' ')

// ── the field ────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The whole field from above, a letter for each plot. Each building is yours, a home, a customer, or somewhere that people go to in their free time:
 * where many of them walk past a stand sells more. Change it as you like, paths and everything else follow.
 *
 * - The left bank is your suburb, the right one that of the other company. Homes, a café and a cinema on the way to the bridges, shops beside them, and
 *   the observatory in the corner that is the furthest from the light of the city
 * - Between the two rivers lies the city. Two streets go through it from bridge to bridge. In the north are the companies, in the middle a square with the
 *   statue, the stadium and a park, and in the south the factory, the radio tower and what others throw away
 *
 * L is open ground of your own, Y your garage, O your office beside it, and W the house of those who work for you from the start: small letters are the lot
 * of the other company. H a house, B a block of flats, D a high one. The companies have the letters in FIRMS. P a garden with a pond, F one with flowers, M a
 * cinema, C a café, and what is in SIGHTS_THERE. T is a scrap heap with some of everything, I one with metal, V one with wires and J
 * one with chips: they are where the companies are. R is a river, and Q a river with a bridge. A dot is trees, and _ is open: there is room
 * for an office
 */
export const PLAN = [
    '__.P._RB1.3UR._..H',
    'LWL_._R2.F._R_._P_',
    'LYO.H.R._D.4R._.H_',
    'LTL._KQ5C_M6QK_.I_',
    '..F.C.R._Z._R.C.._',
    '._VB._R7_S_8R__._B',
    'H.__.IRJ_P_.R_.V..',
    '.__H._RD_C_AR_lwl.',
    '_..M._QE_._KQ_lyo.',
    '.H._._R_._._RHltl_',
    '._..__RX.N.JR..F.M',
    'G.._._R_._._R._H._',
]
/** Where people go for a walk, beside the gardens. One can see them from far away */
export type SightId = 'wheel' | 'stadium' | 'mast' | 'statue' | 'dome' | 'shops'
export const SIGHTS_THERE: Table<SightId, {letter: string, name: string, /** how big it is (m) */ w: number, h: number}> = {
    wheel: {letter: 'U', name: 'the Big Wheel', w: 12, h: 5},
    stadium: {letter: 'S', name: 'the stadium of the Flying Floppies', w: 16, h: 12},
    mast: {letter: 'N', name: 'the radio tower', w: 6, h: 6},
    statue: {letter: 'Z', name: 'the Statue of the Unknown Nerd', w: 5, h: 5},
    dome: {letter: 'G', name: 'the observatory', w: 10, h: 9},
    shops: {letter: 'K', name: 'a row of shops', w: 14, h: 6},
}
/** You see only what is near you and your people: so far (m). What you have seen stays on the field; without `on` all of it is there from the start */
export const VIEW = {on: true, far: 16}
export type BuildingId = 'house' | 'block' | 'tower' | 'firm' | 'quarters'
/** Where people live. A family lives on each floor, and shares its food */
export interface Building {name: string, letter: string, floors: number, /** so many in each family */ family: number, /** how big it is (m) */ w: number, h: number}
export const BUILDINGS: Table<BuildingId, Building> = {
    house: {name: 'House', letter: 'H', floors: 1, family: 3, w: 7, h: 5},
    block: {name: 'Block of flats', letter: 'B', floors: 4, family: 2, w: 9, h: 6},
    tower: {name: 'High-rise', letter: 'D', floors: 6, family: 1, w: 9, h: 7},
    // one of them does the shopping. How big it is is in FIRMS
    firm: {name: 'Company', letter: FIRMS.map(o => o.letter).join(''), floors: 1, family: 1, w: 11, h: 8},
    quarters: {name: 'House of your workers', letter: 'W', floors: 1, family: 3, w: 7, h: 5},
}
/** So many can work before one building */
const TABLES_THERE = 3
/** How big a plot is (m) */
export const PLOT = {w: 21, h: 18}
export interface PlotAt {what: string, col: number, row: number, /** whose lot it is on: 0 is yours */ side: number}
/** All plots with this letter, yours first */
export const plots = (letters: string, plan = PLAN): PlotAt[] => [...letters].flatMap(what => [what, what.toLowerCase()].flatMap((letter, side) => side && letter === what ? [] : plan.flatMap((line, row) => [...line].flatMap((c, col) => c === letter ? [{what, col, row, side}] : []))))
const apart = (a: PlotAt, b: PlotAt) => Math.hypot((a.col - b.col) * PLOT.w, (a.row - b.row) * PLOT.h)
export interface NpcData extends Trade {
    name: string
    trade: TradeId
    life: Life
    /** The plot that they live on, in what kind of building and on which floor, and the plot that they run */
    house: PlotAt
    building: BuildingId
    floor: number
    /** Everybody with the same number is one family */
    family: number
    place?: PlotAt
    /** The company that they buy for, a place in FIRMS, and so many computers they want (1) */
    firm?: number
    wants?: number
}
/** Who lives where: who runs a place lives near it, food grows near your garage, and the others are mixed. Who has no work lives in a block */
export function peopleOf(plan: string[]): NpcData[] {
    let families = 0
    const homes = (Object.keys(BUILDINGS) as BuildingId[]).flatMap(building => {
        const {letter, floors, family: n} = BUILDINGS[building], all = plots(letter, plan).map(house => Array.from({length: floors}, (_, floor) => {
            const family = families++
            return Array.from({length: n}, () => ({house, building, floor, family}))
        }).flat())
        // one from each building in turn, so that not all with the same trade live together
        return Array.from({length: floors * n}, (_, i) => all.map(o => o[i])).flat()
    })
    const of: (TradeId | undefined)[] = homes.map(h => h.building === 'quarters' ? 'none' : h.building === 'firm' ? 'firm' : undefined), places: (PlotAt | undefined)[] = homes.map(() => undefined), garages = plots('Y', plan)
    const nearest = (p: PlotAt, blocks = false) => homes.reduce((best, h, i) => of[i] || blocks && h.floor < 1 || best >= 0 && apart(homes[best].house, p) <= apart(h.house, p) ? best : i, -1)
    const take = (trade: TradeId, p: PlotAt, runs = false) => {
        // their table is at the place: they need none at home
        const i = runs && nearest(p, true) >= 0 ? nearest(p, true) : nearest(p)
        if (i < 0) return
        of[i] = trade
        if (runs) places[i] = p
    }
    for (const p of plots('M', plan)) take('cinema', p, true)
    for (const p of plots('C', plan)) take('cafe', p, true)
    const left = Object.fromEntries((Object.keys(TRADES) as TradeId[]).filter(k => k !== 'none').map(k => [k, TRADES[k].many])) as Record<TradeId, number>
    // food grows near each garage
    for (const p of garages) take('grower', p)
    left.grower -= garages.length
    // always the trade of which the most are still to come, so that they are spread all over
    let last: TradeId | undefined
    homes.forEach((h, i) => {
        if (of[i]) return
        // there is room for so many tables before a building
        if (homes.filter((o, k) => o.house === h.house && of[k] && of[k] !== 'none' && !places[k]).length >= TABLES_THERE) return void (of[i] = 'none')
        const k = (Object.keys(left) as TradeId[]).filter(t => t !== last).reduce((a, b) => left[b] / TRADES[b].many > left[a] / TRADES[a].many || !TRADES[a].many ? b : a)
        last = of[i] = left[k] > 0 ? k : 'none'
        left[k]--
    })
    return homes.map((home, i) => {
        const trade = of[i]!, late = (i * 7 % 5 - 2) / 4, l = LIVES[i * 3 % LIVES.length], life = {...l, wakes: l.wakes + late, dinner: l.dinner + late, sleeps: l.sleeps + late, goes: TRADES[trade].goes ?? l.goes, out: (TRADES[trade].turns ? [TRADES[trade].out![of.slice(0, i).filter(t => t === trade).length % TRADES[trade].out!.length]] : TRADES[trade].out ?? l.out).map(([a, b]) => [a + late, b + late] as [number, number])}
        const firm = trade === 'firm' ? FIRMS.findIndex(o => o.letter === home.house.what) : undefined, {wants, name} = FIRMS[firm ?? 0]
        if (firm !== undefined) return {...TRADES.firm, ...home, name, trade, firm, wants, life: {...life, out: TRADES.firm.out!}, owns: {cash: wants * TYPES.desktops.price!}}
        return {...TRADES[trade], ...home, name: NAMES[i % NAMES.length], trade, life, place: places[i], owns: {cash: 90 + i * 23 % 80, ...TRADES[trade].owns}}
    })
}
export const NPCS: NpcData[] = peopleOf(PLAN)

// ── ages ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** An age: what one can make in it, and what people want, says so itself with `age`. The first is where you begin */
export interface Age {name: string, /** to get there. The cash goes to the people around you */ costs: Amounts, /** what is new, in a sentence */ news: string, /** so much faster is all work in your office */ speeds?: number}
export const AGES: Age[] = [
    {name: 'Garage Age', costs: {}, news: ''},
    {name: 'Desktop Age', costs: {cash: 500, chips: 6}, news: 'Your builders make desktops now, each with two chips. Everybody will want one, also those who have an old computer. And all work in your office goes twice as fast.', speeds: 2},
    {name: 'Network Age', costs: {cash: 1400, chips: 12}, news: 'Now you can have cable layers, who connect homes. Select one and tap a home, and they go there first. Who has a desktop there is online, and pays you every morning. And work goes faster again.', speeds: 3},
    {name: 'Search Age', costs: {cash: 2200, chips: 18}, news: 'So many people are online that nobody finds anything any more. Whoever is online with you leaves data. Buy a server hall in the headquarters. Then tap it, and send a builder there who makes servers: then people search with you, also those of the other company, and everybody who wants to be found pays you.', speeds: 4},
]
/** The first day is in this year, and each one after it so many years later: that way the ages come about when they really were */
export const YEARS = {first: 1975, each: 4}
/**
 * The list of the biggest companies, like the score in Age of Empires: everybody in the area is measured in the same way. The size of a company like yours is
 * all the cash that it has earned, `online` for each desktop that is online with it, and `users` for each that searches with it. One in the city has so much for each of its `floors`, and for each
 * of its `desktops`. The smallest one on the list has the size `from`. Whoever gets into the `top`, with the size `needs`, first has won
 */
export const LIST = {long: 500, from: 1500, top: 50, needs: 31000, online: 100, users: 100, floors: 1000, desktops: 300}
/** Somebody is online with a desktop in a home that is connected. For that they pay so much cash each day at this hour. */
export const ONLINE = {pays: 8, at: 8, /** pieces of the way with one roll of cable */ roll: 3}
/** Each desktop that is online with a company leaves so much data at each of these hours, and a server takes so much of it. For each desktop that searches with it a company gets so much cash every morning, from those who want to be found */
export const DATA = {hours: [9, 11, 13, 15, 17], server: 30, ads: 12, /** one of so many servers breaks each night */ breaks: 6}
