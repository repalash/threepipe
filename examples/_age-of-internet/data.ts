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
export interface Team {/** they work so many times as fast */ works?: number, /** they walk so many times as fast */ walks?: number, /** their stand is seen from so many times as far */ sees?: number, /** how good their cable is: with two cables in a house, people take the better one */ line?: number, /** everybody hears of them, once */ tells?: boolean}
/** What can be said of a resource, or of a whole type of them */
export interface Traits {
    color?: string
    /** What it is counted in, when that is not the name */
    unit?: string
    /** Cash for a `pack` of it. Without a price nobody sells it */
    price?: number
    /** How many one gets for the price (1) */
    pack?: number
    /** Who sells it keeps so many for themselves */
    keeps?: number
    /** Who owns one works so many times as fast */
    speeds?: number
    /** After so many days at somebody's home it is broken: it goes to a scrap heap, and they want a new one */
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
}
/**
 * Types of resources: groups, `in` other groups, or at the top. A thing or a type can be in several: `in: ['food', 'goods']`.
 * The first is the main one, where the page of the tables shows it. What is said of a type is true for all in it, unless
 * something nearer says otherwise, and of two that are as near the first one counts. A flow or a rule may ask for a type
 * (any food) as well as for a thing (apples)
 */
export type TypeId = 'money' | 'food' | 'goods' | 'computers' | 'desktops' | 'crafts' | 'treats' | 'computerParts' | 'improvements' | 'person'
export type Groups = TypeId | TypeId[]
export const TYPES: Table<TypeId, Traits & {name: string, in?: Groups}> = {
    money: {name: 'Money', color: '#ffcf1a'},
    food: {name: 'Food', color: '#c4372a', unit: 'meals', pack: 3, keeps: 3},
    // everything one can make, use to make something else, or sell when it has a price
    goods: {name: 'Goods', color: '#6a4fa3'},
    computers: {name: 'Computers', in: 'goods', color: '#0b6b6e', price: 40, speeds: 2.5},
    // a better one, from the next age on
    desktops: {name: 'Desktops', in: 'computers', color: '#5a6fc0', price: 80, speeds: 4},
    crafts: {name: 'Crafts', in: 'goods', price: 12},
    // bought and enjoyed on the spot
    treats: {name: 'Treats', in: 'goods', color: '#d8567a', price: 5},
    computerParts: {name: 'Computer parts', in: 'goods', color: '#8a5a33'},
    // bought once by who runs a company, and good for all who work there
    improvements: {name: 'Improvements', color: '#8a5aa8', personal: true},
    // what every person has a level of: it is part of them
    person: {name: 'Person', color: '#4f9a4a', personal: true},
}
/** The things themselves: these are what people own, hold and put down */
export type ResourceId = 'cash' | 'apples' | 'computer' | 'desktop' | 'book' | 'ticket' | 'cake' | 'puzzles' | 'map' | 'piggy' | 'burger' | 'toycar' | 'socks' | 'fish' | 'paper' | 'plane' | 'clock' | 'tv' | 'cable' | 'shoes' | 'tools' | 'sign' | 'bikes' | 'posters' | 'fastCable' | 'fed' | 'energy'
export const RESOURCES: Table<ResourceId, Traits & {name: string, in: Groups, /** one of it, in a sentence */ one: string}> = {
    // the item, and the level of money that somebody has
    cash: {name: 'Cash', in: ['money', 'person'], one: 'cash', level: 'Money level'},
    apples: {name: 'Apples', in: 'food', one: 'apples', price: 5},
    computer: {name: 'Computer', in: 'computers', one: 'a computer', days: 4},
    desktop: {name: 'Desktop', in: 'desktops', one: 'a desktop computer'},
    ticket: {name: 'Film ticket', in: 'treats', one: 'a film ticket', price: 6},
    cake: {name: 'Cake', in: 'treats', one: 'a piece of cake', price: 4},
    book: {name: 'Book', in: 'crafts', one: 'a book'},
    puzzles: {name: 'Chess puzzles', in: 'crafts', one: 'chess puzzles', price: 8},
    map: {name: 'Star map', in: 'crafts', one: 'a star map', price: 14},
    // what the companies in the city sell
    piggy: {name: 'Piggy bank', in: 'crafts', one: 'a piggy bank', color: '#e79bb0'},
    burger: {name: 'Burger', in: 'treats', one: 'a burger', color: '#c98a3a', price: 6},
    toycar: {name: 'Toy car', in: 'crafts', one: 'a toy car', color: '#c4372a'},
    socks: {name: 'Socks', in: 'crafts', one: 'a pair of socks', color: '#5a9e8f', price: 8},
    fish: {name: 'Fish', in: 'crafts', one: 'a fish', color: '#7fa6b8', price: 9},
    paper: {name: 'Newspaper', in: 'treats', one: 'a newspaper', color: '#efeadb', price: 4},
    plane: {name: 'Paper plane', in: 'crafts', one: 'a paper plane', color: '#9ec3e6', price: 7},
    clock: {name: 'Alarm clock', in: 'crafts', one: 'an alarm clock', color: '#e0a02e', price: 14},
    tv: {name: 'Old TV', in: 'computerParts', one: 'an old TV'},
    cable: {name: 'Cable', in: 'goods', one: 'a roll of cable', color: '#33434d'},
    shoes: {name: 'Good shoes', in: 'improvements', one: 'good shoes', price: 60, team: {walks: 1.25}, says: 'All of you walk faster.'},
    tools: {name: 'Better tools', in: 'improvements', one: 'better tools', price: 80, team: {works: 1.3}, says: 'All of you work faster.'},
    sign: {name: 'Bigger sign', in: 'improvements', one: 'a bigger sign', price: 50, team: {sees: 1.8}, says: 'People see your stand from much further away.'},
    bikes: {name: 'Bicycles', in: 'improvements', one: 'bicycles', price: 140, from: 1, team: {walks: 1.4}, says: 'All of you get everywhere much faster.'},
    posters: {name: 'Posters', in: 'improvements', one: 'posters', price: 120, from: 1, team: {tells: true}, says: 'Everybody hears of your stand, wherever they live.'},
    fastCable: {name: 'Faster cable', in: 'improvements', one: 'faster cable', price: 250, from: 2, team: {line: 1}, says: 'Where two cables come into a house, people choose yours.'},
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

export type PlaceId = 'heap' | 'parts' | 'done' | 'cables'
/** Somewhere that things lie, one in each of its spots */
export interface Place {name: string, room: number, start?: Amounts}
export const PLACES: Table<PlaceId, Place> = {
    heap: {name: 'Scrap heaps', room: 200, start: {tv: 200}},
    // both on the floor of the office: what comes in at the back, and what is ready to go out at the front
    parts: {name: 'Office, at the back', room: 16, start: {tv: 8}},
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
    // one old television is one computer
    build: {does: 'Builds a computer', takes: {computerParts: 1}, gives: {computer: 1}, steps: [step('apart', 3), step('board', 2.2), step('power', 2.2), step('screen', 2.2), step('case', 2.2), step('on', 1.6)]} as Flow,
    // from its age on they make these, and no more of the old ones
    desktop: {does: 'Builds a desktop', takes: {computerParts: 2}, gives: {desktop: 1}, steps: [step('open', 3.5), step('put in', 3.5), step('mouse', 3.5), step('try', 2.5)], age: 1, instead: 'build'} as Flow,
    // out of the copper in it
    wire: {does: 'Makes cable', takes: {computerParts: 1}, gives: {cable: 1}, steps: [step('open', 3), step('pull', 3), step('roll', 3)], age: 2} as Flow,
    // so many pieces of the way with one roll: from pole to pole along the paths, from your office to where people live
    connect: {does: 'Puts up poles and cable', takes: {}, gives: {}, steps: [step('pole', 1.5), step('cable', 1.5)], age: 2} as Flow,
    raise: {does: 'Puts up a stand', takes: {}, gives: {}, steps: ['legs', 'top', 'posts', 'board', 'letters'].map(o => step(o, 1.2))} as Flow,
    write: craft('Writes a book', {book: 1}, 55, 5),
    puzzle: craft('Makes chess puzzles', {puzzles: 1}, 38, 4),
    draw: craft('Draws a star map', {map: 1}, 62, 6),
    film: craft('Shows films', {ticket: 2}, 14, 1, 8),
    bake: craft('Bakes cake', {cake: 2}, 14, 2, 8),
    grow: craft('Picks apples', {apples: 3}, 24, 2, 12),
    save: craft('Paints a piggy bank', {piggy: 1}, 40, 4),
    fry: craft('Fries burgers', {burger: 2}, 14, 2, 8),
    toy: craft('Builds a toy car', {toycar: 1}, 44, 4),
    knit: craft('Knits socks', {socks: 1}, 32, 3),
    catch: craft('Smokes a fish', {fish: 1}, 34, 3),
    print: craft('Prints newspapers', {paper: 2}, 12, 1, 8),
    fold: craft('Folds a paper plane', {plane: 1}, 26, 2),
    wind: craft('Winds up a clock', {clock: 1}, 60, 5),
    eat: {does: 'Eats', takes: {food: 1}, gives: {fed: 50}, steps: [step('eat', 2.5)], even: true} as Flow,
}
export type FlowId = keyof typeof FLOWS
/** What a computer is made of, in the order it goes in. All of it was in the television */
export const PIECES = ['board', 'power', 'screen', 'case'] as const

/** How long other things take (ticks) */
export const TIME = {lift: 12, pay: 22, look: 40, answer: 80, decide: 50, rest: 24}

// ── a company ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What somebody in a company does at a time. `come` and `home` are the way to work and back */
export type Job = 'fetch' | 'build' | 'desktop' | 'wire' | 'connect' | 'raise' | 'stock' | 'tend' | 'come' | 'home'
/** What somebody is there. They do the first of these jobs that can be done, day after day, until they get another role */
export interface Role {name: string, does: Job[], says: string, /** from which age on */ age?: number}
export type RoleId = 'collector' | 'builder' | 'seller' | 'layer'
export const ROLES: Table<RoleId, Role> = {
    collector: {name: 'Collector', does: ['fetch'], says: 'Brings old TVs from a scrap heap to the office.'},
    builder: {name: 'Builder', does: ['desktop', 'build'], says: 'Makes computers from old TVs.'},
    seller: {name: 'Seller', does: ['raise', 'stock', 'tend'], says: 'Brings computers to a stand, and sells them there.'},
    layer: {name: 'Cable layer', does: ['connect', 'wire'], says: 'Makes cable from old TVs, and connects homes with it.', age: 2},
}
/** So many tables are in an office: the first one is yours. And so many work there from the start */
export const WORKERS = {tables: 8, start: ['collector', 'builder', 'builder', 'seller'] as RoleId[]}
/** What a company can buy, beside improvements and the next age. The cash goes to the people around */
export type GoodId = 'worker' | 'stand' | 'office'
export const GOODS: Table<GoodId, {name: string, price: number, says: string}> = {
    worker: {name: 'Worker', price: 50, says: 'Somebody without work starts here. You say what they shall be.'},
    stand: {name: 'Stand', price: 100, says: 'You choose the place. Each stand needs a seller.'},
    office: {name: 'Office', price: 300, says: 'You choose the place. It has tables for more workers, and room for more old TVs and computers.'},
}
/** So many computers fit on a stand, and in the arms of who brings them there */
export const SHELVES = 4

// ── people ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export type KindId = 'main' | 'npc1' | 'npc2'
/** A kind of person: who decides for them, and what they own at the start */
export const PEOPLE: Table<KindId, {name: string, control: 'you' | 'plan', owns: Amounts}> = {
    main: {name: 'Main character', control: 'you', owns: {cash: 200, fed: 100, energy: 100}},
    npc1: {name: 'NPC1', control: 'plan', owns: {cash: 60, apples: 3, fed: 50, energy: 90}},
    npc2: {name: 'NPC2', control: 'plan', owns: {cash: 60, apples: 3, fed: 50, energy: 90}},
}
/** To sit in a garden, to see a neighbour, to look at your stand once more, or without a goal */
export type ErrandId = 'garden' | 'treat' | 'visit' | 'stand' | 'roam' | 'seek'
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
    // who buys and sells for a company in the city. What they make is in FIRMS
    firm: {kind: 'npc1', many: 0, seat: 'stands', out: [[9.5, 11.5], [13, 15], [16, 17.5]], owns: {cash: 420}},
    none: {kind: 'npc2', many: 8, seat: 'sits', out: [[9, 12.5], [13, 17.5]], goes: ['seek', 'seek', 'garden', 'seek', 'treat']},
}
/** The companies in the city: one on each plot with its number. They want several computers, and each of them has something big on its roof */
export interface Firm {name: string, craft: FlowId, floors: number, /** so many computers they want */ wants: number, colors: [wall: string, roof: string], says: string}
export const FIRMS: Firm[] = [
    {name: 'Banana Bank', craft: 'save', floors: 5, wants: 6, colors: ['#f1e3a6', '#d9a62b'], says: 'Your money ripens with us. But we count it by hand.'},
    {name: 'Burger Bling', craft: 'fry', floors: 2, wants: 4, colors: ['#e9b7a0', '#b5452c'], says: 'Gold on every burger! Only the bills are a mess.'},
    {name: 'Moose Motors', craft: 'toy', floors: 3, wants: 5, colors: ['#c9d2d8', '#4f5f6b'], says: 'Big cars for big noses. We draw every one on paper.'},
    {name: 'The Sock Exchange', craft: 'knit', floors: 7, wants: 6, colors: ['#cfe0d6', '#3f7f6d'], says: 'We trade left ones for right ones. Who has which? Nobody knows.'},
    {name: 'Fish & Ships', craft: 'catch', floors: 3, wants: 4, colors: ['#bcd6e2', '#2f6f93'], says: 'We ship fish, and fish for ships. We keep losing the list.'},
    {name: 'The Daily Gossip', craft: 'print', floors: 4, wants: 5, colors: ['#ece6d6', '#5d5446'], says: 'All the news that is none of your business. Typed twice, with mistakes.'},
    {name: 'Cloud Nine Airlines', craft: 'fold', floors: 6, wants: 6, colors: ['#dbe7f4', '#5a6fc0'], says: 'We never land late. We do not know when we take off either.'},
    {name: 'Rock Around the Clock', craft: 'wind', floors: 4, wants: 4, colors: ['#e3cfe0', '#7d5299'], says: 'We open at one, two, three o’clock. Somebody should write that down.'},
]
/** The hours that people keep. Everybody has one of these, a little earlier or later */
export const LIVES: Life[] = [
    {wakes: 7, out: [[9.5, 13], [14.5, 17.5]], dinner: 18, evening: 'works', sleeps: 22.5, goes: ['treat', 'garden', 'treat', 'visit']},
    {wakes: 5.5, out: [[9, 12], [13.5, 17]], dinner: 17.5, evening: 'rests', sleeps: 21.5, goes: ['garden', 'treat', 'visit', 'treat', 'roam']},
    {wakes: 8, out: [[10, 13.5], [15, 18]], dinner: 18.5, evening: 'rests', sleeps: 23, goes: ['treat', 'visit', 'garden']},
    {wakes: 9, out: [[11, 14.5], [15.5, 18.5]], dinner: 19, evening: 'works', sleeps: 24, goes: ['garden', 'treat', 'roam', 'treat', 'visit']},
]
/** How good the other company is. It has the same rules as you, and gets nothing for free: it looks after things more or less often, and hires more or fewer people */
export type LevelId = 'alone' | 'easy' | 'normal' | 'hard'
export interface Level {name: string, says: string, /** so many seconds between two looks at what there is to do */ every: number, /** so many work there at most */ workers: number, /** so many stands at most */ stands: number, /** and so many offices */ offices: number, /** so much cash is left over when they buy something */ spare: number, /** from this day on they think of the next age */ from: number}
export const LEVELS: Table<LevelId, Level> = {
    alone: {name: 'Nobody', says: 'You have the field for yourself. Take all the time you want.', every: 0, workers: 0, stands: 0, offices: 1, spare: 0, from: 0},
    easy: {name: 'Easy', says: 'They take their time. Good for your first game.', every: 90, workers: 4, stands: 1, offices: 1, spare: 150, from: 4},
    normal: {name: 'Normal', says: 'They work about as well as you do. It will be close.', every: 45, workers: 9, stands: 3, offices: 2, spare: 60, from: 2},
    hard: {name: 'Hard', says: 'They waste no time, and hire everybody they can get.', every: 20, workers: 13, stands: 4, offices: 2, spare: 0, from: 0},
}
/** What the other company is called, one of these */
export const COMPANIES = ['Pear', 'Zerocks', 'Yahey', 'Macrosoft']
export const NAMES = ('Rosa Omar Kenji Ada Bela Carlo Dina Emil Fatma Goran Hana Ivan Jana Karim Lena Milo Nadia Oskar Paula Quinn Rahel Sami Tara Udo Vera Wanda Xaver Yara Zeno Alma Bruno Clara Dario Elif Felix Greta Hugo Ines Jonas Kira ' +
    'Luca Mona Nils Olga Petra Ravi Sofia Timo Ulla Viktor Agnes Boris Cleo Dora Edgar Frida Gino Holly Igor Judy Kasper Lola Manu Nora Otto Pippa Quentin Rita Silas Thea Ugo Vito Wilma Xenia Yusuf Zola Anton Beryl Cyril Daisy Ezra Flora Gus Hilda Ike Jolanda Kurt Leni Moritz Nell').split(' ')

// ── the field ────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The whole field from above, a letter for each plot. Your suburb is on the left bank, the one of the other company on the right, and between the two
 * rivers lies the city. Yours is the lot at the top left: L is open ground, Y your garage, O your office beside it, and W the house of those who work
 * for you from the start. The same letters in small are the lot of the other company.
 *
 * H a house, B a block of flats, D a high one. A number is a company, a place in FIRMS. P a garden with a pond, F one with flowers, M a cinema, C a
 * café. T is a scrap heap. R is a river, and Q a river with a bridge. The letters of LANDMARKS are something to look at. A dot is trees, and _ is open:
 * there is room for an office. Change it as you like: paths and everything else follow
 */
export const PLAN = [
    '_...P_RKB1.URH..._',
    'LWL__.R2_FE3RA_P_.',
    'LYO.H.R__DK.R._.H_',
    'LTL._.Q.C_M_Q._.T_',
    '..F.CAR4K5_AR.C.E.',
    '._.B..R_Z_6_RK_._B',
    'H..__TR7_SK8R_...V',
    '.VEH..RE_P__R.lwl.',
    '_..._.Q_DC_.Q_lyo.',
    '.M._.GRK._N_RHltl_',
    '..__H.R_A.K_R..F.M',
    '..X...R_T__XR._H.G',
]
/** Something to look at, and to find one's way by. Nobody lives there */
export type LandmarkId = 'wheel' | 'stadium' | 'mast' | 'statue' | 'tank' | 'dome' | 'shops' | 'fuel' | 'school' | 'works'
export const LANDMARKS: Table<LandmarkId, {letter: string, name: string, /** how big it is (m) */ w: number, h: number}> = {
    wheel: {letter: 'U', name: 'the Big Wheel', w: 12, h: 5},
    stadium: {letter: 'S', name: 'the stadium of the Flying Floppies', w: 16, h: 12},
    mast: {letter: 'N', name: 'Radio Tower, 100 metres of noise', w: 6, h: 6},
    statue: {letter: 'Z', name: 'the Statue of the Unknown Nerd', w: 5, h: 5},
    tank: {letter: 'V', name: 'the water tower', w: 5, h: 5},
    dome: {letter: 'G', name: 'the observatory', w: 10, h: 9},
    shops: {letter: 'K', name: 'a row of shops that are about to open', w: 14, h: 6},
    fuel: {letter: 'E', name: 'the petrol station Fill Harmonic', w: 11, h: 8},
    school: {letter: 'A', name: 'the School of Hard Clocks', w: 14, h: 7},
    works: {letter: 'X', name: 'a factory. Nobody knows what it makes', w: 14, h: 9},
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
    // the letters are the numbers of FIRMS. One of them does the shopping
    firm: {name: 'Company', letter: '12345678', floors: 1, family: 1, w: 11, h: 8},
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
        const firm = trade === 'firm' ? Number(home.house.what) - 1 : undefined, {craft: makes, wants, name} = FIRMS[firm ?? 0]
        if (firm !== undefined) return {...TRADES.firm, ...home, name, trade, firm, craft: makes, wants, life: {...life, out: TRADES.firm.out!}}
        return {...TRADES[trade], ...home, name: NAMES[i % NAMES.length], trade, life, place: places[i], owns: {cash: 90 + i * 23 % 80, ...TRADES[trade].owns}}
    })
}
export const NPCS: NpcData[] = peopleOf(PLAN)

// ── ages ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** An age: what one can make in it, and what people want, says so itself with `age`. The first is where you begin */
export interface Age {name: string, /** to get there. The cash goes to the people around you */ costs: Amounts, /** what is new, in a sentence */ news: string, /** so much faster is all work in your office */ speeds?: number, /** about when that was */ year: number}
export const AGES: Age[] = [
    {name: 'Garage Age', costs: {}, news: '', year: 1975},
    {name: 'Desktop Age', costs: {cash: 500}, news: 'Your builders make desktops now, each from two old TVs. Everybody will want one, also those who have an old computer. And all work in your office goes twice as fast.', speeds: 2, year: 1984},
    {name: 'Network Age', costs: {cash: 1400}, news: 'Now you can have cable layers, who connect homes. Select one and tap a home, and they go there first. Who has a desktop there is online, and pays you every morning. And work goes faster again.', speeds: 3, year: 1995},
]
/** Somebody is online with a desktop in a home that is connected. For that they pay so much cash each day at this hour. With so many online you have won */
export const ONLINE = {pays: 4, at: 8, wins: 30, /** pieces of the way with one roll of cable */ roll: 3}
