/**
 * What there is in the game, as tables. The rules in `engine.ts` run any row of them, so that most new things are a new row:
 *
 * - a resource: a row in RESOURCES, `in` one or more of the TYPES. With a `price` people can trade it
 * - a type of resources: a row in TYPES
 * - something about a person that goes up and down (energy; later: tiredness): a resource too, `in` the type `person`
 * - something that turns goods into others (one, or several together), uses them up, or carries them: a row in FLOWS
 * - a routine: a row in ROUTINES, with what starts it and the job
 * - a skill: a resource `in` the type `skills`, and `teaches` in the flow one learns it from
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
    /** A skill that opens the first time that one of these is so. The others come by doing */
    opens?: Opens[]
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
export type TypeId = 'money' | 'food' | 'goods' | 'computers' | 'desktops' | 'programs' | 'crafts' | 'treats' | 'computerParts' | 'materials' | 'notices' | 'improvements' | 'person' | 'skills'
export type Groups = TypeId | TypeId[]
export const TYPES: Table<TypeId, Traits & {name: string, in?: Groups}> = {
    money: {name: 'Money', color: '#ffcf1a'},
    food: {name: 'Food', color: '#c4372a', unit: 'meals', pack: 3, keeps: 3},
    // everything one can make, use to make something else, or sell when it has a price
    goods: {name: 'Goods', color: '#6a4fa3'},
    computers: {name: 'Computers', in: 'goods', color: '#0b6b6e', price: 40, speeds: 2.5},
    // a better one, from the next age on
    desktops: {name: 'Desktops', in: 'computers', color: '#5a6fc0', price: 80, speeds: 4},
    // on a disk. It makes the work faster that it is for, on top of what the computer does
    programs: {name: 'Programs', in: 'goods', color: '#b0418c'},
    crafts: {name: 'Crafts', in: 'goods', price: 12},
    // bought and enjoyed on the spot
    treats: {name: 'Treats', in: 'goods', color: '#d8567a', price: 5},
    computerParts: {name: 'Computer parts', in: 'goods', color: '#8a5a33'},
    materials: {name: 'Building materials', in: 'goods', color: '#d3a062'},
    notices: {name: 'Notices', color: '#e08a2c'},
    // bought once by who runs a company, and good for all who work there
    improvements: {name: 'Improvements', color: '#8a5aa8', personal: true},
    // what every person has a level of: it is part of them
    person: {name: 'Person', color: '#4f9a4a', personal: true},
    // one learns by doing: so many times somebody has done it
    skills: {name: 'Skills', in: 'person', color: '#33586b'},
}
/** The things themselves: these are what people own, hold and put down */
export type ResourceId = 'cash' | 'apples' | 'computer' | 'desktop' | 'program' | 'book' | 'ticket' | 'cake' | 'puzzles' | 'map' | 'tv' | 'cable' | 'wood' | 'shoes' | 'tools' | 'sign' | 'bikes' | 'posters' | 'fastCable' | 'fed' | 'energy' | 'canBuild' | 'canStand' | 'canStock' | 'canCode' | 'canDesktop' | 'canWire' | 'canConnect' | 'canAdvance' | 'canFetch' | 'canTend' | 'canAnswer' | 'canBuy' | 'canEat' | 'canSleep' | 'canHire' | 'post'
export const RESOURCES: Table<ResourceId, Traits & {name: string, in: Groups, /** one of it, in a sentence */ one: string}> = {
    // the item, and the level of money that somebody has
    cash: {name: 'Cash', in: ['money', 'person'], one: 'cash', level: 'Money level'},
    apples: {name: 'Apples', in: 'food', one: 'apples', price: 5},
    computer: {name: 'Computer', in: 'computers', one: 'a computer', days: 4},
    desktop: {name: 'Desktop', in: 'desktops', one: 'a desktop computer'},
    program: {name: 'Program', in: 'programs', one: 'a program'},
    ticket: {name: 'Film ticket', in: 'treats', one: 'a film ticket', price: 6},
    cake: {name: 'Cake', in: 'treats', one: 'a piece of cake', price: 4},
    book: {name: 'Book', in: 'crafts', one: 'a book'},
    puzzles: {name: 'Chess puzzles', in: 'crafts', one: 'chess puzzles', price: 8},
    map: {name: 'Star map', in: 'crafts', one: 'a star map', price: 14},
    post: {name: 'Job post', in: 'notices', one: 'a job post'},
    tv: {name: 'Old TV', in: 'computerParts', one: 'an old TV'},
    cable: {name: 'Cable', in: 'goods', one: 'a roll of cable', color: '#33434d'},
    wood: {name: 'Wood', in: 'materials', one: 'wood'},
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
    canBuild: {name: 'Build a computer', in: 'skills', one: 'building computers'},
    canStand: {name: 'Build a stand', in: 'skills', one: 'building stands'},
    canStock: {name: 'Put on the stand', in: 'skills', one: 'filling stands'},
    canCode: {name: 'Write a program', in: 'skills', one: 'writing programs'},
    canDesktop: {name: 'Build a desktop', in: 'skills', one: 'building desktops'},
    canWire: {name: 'Make cable', in: 'skills', one: 'making cable'},
    canConnect: {name: 'Connect homes', in: 'skills', one: 'connecting homes'},
    canAdvance: {name: 'Next age', in: 'skills', one: 'getting to the next age', opens: [{high: 'cash', to: 200}]},
    canFetch: {name: 'Get an old TV', in: 'skills', one: 'getting old TVs'},
    canTend: {name: 'Open the stand', in: 'skills', one: 'keeping a stand'},
    canAnswer: {name: 'Answer questions', in: 'skills', one: 'answering questions'},
    canBuy: {name: 'Buy food', in: 'skills', one: 'buying food', opens: [{found: 'food'}]},
    canHire: {name: 'Hire a worker', in: 'skills', one: 'hiring workers', opens: [{high: 'cash', to: 140}]},
    canEat: {name: 'Eat', in: 'skills', one: 'eating', opens: [{low: 'fed', to: 60}]},
    canSleep: {name: 'Sleep', in: 'skills', one: 'sleeping', opens: [{at: 21}, {low: 'energy', to: 30}]},
}
/** A thing, or any of a type */
export type What = ResourceId | TypeId
/** You need a skill for the first time: at an hour, when there is only so much of something left, when you have so much of it, or when you have found somebody who sells it */
export type Opens = {at: number} | {low: What, to: number} | {high: What, to: number} | {found: What}
/** So many of each thing: what somebody owns, what work gives */
export type Amounts = Partial<Record<ResourceId, number>>
/** So many of each thing or type: what a flow needs */
export type Needs = Partial<Record<What, number>>

// ── places ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export type PlaceId = 'heap' | 'parts' | 'done' | 'cables' | 'stand' | 'woodpile' | 'disks' | 'posts'
/** Somewhere that things lie, one in each of its spots */
export interface Place {name: string, room: number, start?: Amounts}
export const PLACES: Table<PlaceId, Place> = {
    heap: {name: 'Scrap heaps', room: 96, start: {tv: 96}},
    // both on the floor of the office: what comes in at the back, and what is ready to go out at the front
    parts: {name: 'Office, at the back', room: 16, start: {tv: 8}},
    done: {name: 'Office, at the front', room: 12, start: {computer: 4}},
    cables: {name: 'Office, at the left', room: 4},
    stand: {name: 'Stand', room: 4},
    disks: {name: 'Office, on the shelf', room: 12, start: {program: 6}},
    posts: {name: 'Beside the path', room: 4},
    woodpile: {name: 'Beside the garage', room: 1, start: {wood: 1}},
}

// ── flows ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Work: takes some things, one or many, and makes others out of them. What it takes of a body goes bit by bit; the rest when it begins. It goes step by step. How long it takes depends on who does it */
export interface Make {kind: 'make', does: string, takes: Needs, gives: Amounts, steps: {name: string, ticks: number}[], /** takes everybody the same time */ even?: boolean, /** nobody makes more than so many packs ahead */ most?: number, /** the skill one gets by doing it */ /** from which age on */ age?: number, /** it takes the place of this from then on */ instead?: Job, teaches?: ResourceId, /** when you want it, it is your task: you go on with it until you want another. The others are done once */ lasts?: boolean, /** each time you want it is one more */ stacks?: boolean}
/** Carries one thing from one place to another */
export interface Move {kind: 'move', does: string, what: What, from: PlaceId, to: PlaceId, teaches?: ResourceId, lasts?: boolean}
/** Something else that somebody does, for as long as they like or until it is done. What it changes happens on the way */
export interface Act {kind: 'act', does: string, takes: Needs, gives: Amounts, /** how long, in words */ time: string, teaches?: ResourceId, lasts?: boolean}
export type Flow = Make | Move | Act
const step = (name: string, seconds: number) => ({name, ticks: Math.round(seconds * TICKS)})
/** What people do at their table: how long one takes, and how much energy */
const craft = (does: string, gives: Amounts, seconds: number, energy: number, most = 4): Make => ({kind: 'make', does, takes: {energy}, gives, steps: [step(does, seconds)], most})
export const FLOWS = {
    // an old television and a program
    build: {kind: 'make', does: 'Builds a computer', takes: {computerParts: 1, program: 1, energy: 3}, gives: {computer: 1}, steps: [step('apart', 3), step('board', 2.2), step('power', 2.2), step('screen', 2.2), step('case', 2.2), step('on', 1.6)], teaches: 'canBuild', lasts: true} as Make,
    stand: {kind: 'make', does: 'Builds a stand', takes: {materials: 1, energy: 10}, gives: {}, steps: ['legs', 'top', 'posts', 'board', 'letters'].map(o => step(o, 1.7)), teaches: 'canStand'} as Make,
    code: {kind: 'make', does: 'Writes a program', takes: {energy: 2}, gives: {program: 1}, steps: [step('think', 2), step('type', 3.5), step('try', 2), step('copy', 1)], teaches: 'canCode', lasts: true} as Make,
    // from its age on they make these, and no more of the old ones
    desktop: {kind: 'make', does: 'Builds a desktop', takes: {computerParts: 1, program: 2, energy: 3}, gives: {desktop: 1}, steps: [step('open', 3.5), step('put in', 3.5), step('mouse', 3.5), step('try', 2.5)], teaches: 'canDesktop', lasts: true, age: 1, instead: 'build'} as Make,
    // out of the copper in it
    wire: {kind: 'make', does: 'Makes cable', takes: {computerParts: 1, energy: 2}, gives: {cable: 1}, steps: [step('open', 3), step('pull', 3), step('roll', 3)], teaches: 'canWire', lasts: true, age: 2} as Make,
    // so many pieces of the way with one roll: from pole to pole along the paths, from your office to where people live
    connect: {kind: 'make', does: 'Puts up poles and cable', takes: {energy: 1}, gives: {}, steps: [step('pole', 1.5), step('cable', 1.5)], teaches: 'canConnect', lasts: true, age: 2} as Make,
    // what it costs is in AGES
    advance: {kind: 'make', does: 'Works out something new', takes: {energy: 10}, gives: {}, steps: [step('think', 6), step('draw', 6), step('order', 6), step('set up', 6)], even: true, teaches: 'canAdvance'} as Make,
    // what it costs is the price of what you order
    improve: {kind: 'make', does: 'Orders something better', takes: {energy: 2}, gives: {}, steps: [step('choose', 2), step('order', 2)], even: true} as Make,
    write: craft('Writes a book', {book: 1}, 55, 5),
    puzzle: craft('Makes chess puzzles', {puzzles: 1}, 38, 4),
    draw: craft('Draws a star map', {map: 1}, 62, 6),
    film: craft('Shows films', {ticket: 2}, 14, 1, 8),
    bake: craft('Bakes cake', {cake: 2}, 14, 2, 8),
    grow: craft('Picks apples', {apples: 3}, 24, 2, 12),
    eat: {kind: 'make', does: 'Eats', takes: {food: 1}, gives: {fed: 50}, steps: [step('eat', 2.5)], even: true} as Make,
    fetch: {kind: 'move', does: 'Gets an old TV', what: 'computerParts', from: 'heap', to: 'parts', teaches: 'canFetch', lasts: true} as Move,
    stock: {kind: 'move', does: 'Puts a computer on the stand', what: 'computers', from: 'done', to: 'stand', teaches: 'canStock', lasts: true} as Move,
    tend: {kind: 'act', does: 'Stands at the open stand', takes: {computers: 1}, gives: {cash: TYPES.computers.price}, time: 'For each good talk', teaches: 'canTend', lasts: true} as Act,
    buy: {kind: 'act', does: 'Buys food', takes: {cash: RESOURCES.apples.price}, gives: {apples: TYPES.food.pack}, time: 'A bag', teaches: 'canBuy'} as Act,
    sleep: {kind: 'act', does: 'Sleeps', takes: {}, gives: {energy: 11}, time: 'Every hour'} as Act,
    // one post, one worker. Whoever looks for work and sees it takes it
    post: {kind: 'make', does: 'Puts up a job post', takes: {energy: 2}, gives: {post: 1}, steps: [step('write', 2), step('put up', 1.5)], teaches: 'canHire', stacks: true} as Make,
    come: {kind: 'act', does: 'Comes to the office', takes: {}, gives: {}, time: 'Once a day'} as Act,
    lunch: {kind: 'act', does: 'Eats what they brought', takes: {food: 1}, gives: {fed: 50}, time: 'Once a day'} as Act,
    shop: {kind: 'act', does: 'Gets paid, and buys food and something nice', takes: {}, gives: {cash: 10}, time: 'Once a day'} as Act,
    leave: {kind: 'act', does: 'Goes home, eats and sleeps', takes: {food: 1}, gives: {fed: 50}, time: 'Once a day'} as Act,
}
export type FlowId = keyof typeof FLOWS
export type MakeId = {[K in FlowId]: (typeof FLOWS)[K] extends Make ? K : never}[FlowId]
/** What a computer is made of, in the order it goes in. All of it was in the television */
export const PIECES = ['board', 'power', 'screen', 'case'] as const

/** How long other things take (ticks) */
export const TIME = {lift: 12, pay: 22, look: 40, answer: 80, decide: 50, rest: 24, visit: 28 * TICKS, patience: 160, /** so long they wait for what you say, and then they go */ waits: 4 * HOUR}

// ── routines ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What you can be told to do */
export type Job = 'build' | 'tend' | 'stand' | 'stock' | 'fetch' | 'code' | 'desktop' | 'wire' | 'connect' | 'advance' | 'improve' | 'buy' | 'eat' | 'sleep' | 'post' | 'come' | 'lunch' | 'shop' | 'leave'
/** What somebody is in the company. They do the first of these jobs that can be done, and go on until they get another role */
export interface Role {name: string, does: Job[], says: string, /** from which age on */ age?: number}
export type RoleId = 'collector' | 'programmer' | 'builder' | 'seller' | 'layer'
export const ROLES: Table<RoleId, Role> = {
    collector: {name: 'Collector', does: ['fetch'], says: 'Brings old TVs from the scrap heap to the office.'},
    programmer: {name: 'Programmer', does: ['code'], says: 'Writes programs. Every computer needs one.'},
    builder: {name: 'Builder', does: ['desktop', 'build'], says: 'Makes computers from old TVs and programs.'},
    seller: {name: 'Seller', does: ['stock', 'tend'], says: 'Brings computers to your stand and sells them.'},
    layer: {name: 'Cable layer', does: ['connect', 'wire'], says: 'Makes cable, and connects homes with it.', age: 2},
}
/** When it is so late, when there is only so much of something in you, or when somebody asks you something */
export type Trigger = {at: number, /** only if there is no more left than that, and then until the night: also after something else came in between */ low?: What, to?: number} | {low: What, to: number} | {asked: true}
/** Something that you do by yourself when something happens, whatever you are doing: once, and then you go on. A job that lasts becomes your task. You can pause and remove it */
export interface Routine {when: Trigger, /** a job, or you say the best of the answers */ does: Job | 'answer', /** it is added once you have this skill: the first time you do it yourself */ after?: ResourceId}
export type RoutineId = 'night' | 'morning' | 'dinner' | 'hungry' | 'shopping' | 'tired' | 'answer'
export const ROUTINES: Table<RoutineId, Routine> = {
    // all that your body needs is done in the evening, when the work is over
    dinner: {when: {at: 18}, does: 'eat'},
    shopping: {when: {at: 19, low: 'food', to: 6}, does: 'buy'},
    night: {when: {at: 21}, does: 'sleep'},
    morning: {when: {at: START}, does: 'tend', after: 'canTend'},
    hungry: {when: {low: 'fed', to: 0}, does: 'eat'},
    tired: {when: {low: 'energy', to: 0}, does: 'sleep'},
    answer: {when: {asked: true}, does: 'answer'},
}

/** The day of a worker: what they do by themselves, each day. In between they do the task that you gave them */
export const WORKDAY: {when: {at: number}, does: Job}[] = [{when: {at: UP}, does: 'come'}, {when: {at: 18}, does: 'lunch'}, {when: {at: 18}, does: 'shop'}, {when: {at: 18}, does: 'leave'}]
/** So many work for you at most, each at a table of their own, and so many from the start */
export const WORKERS = {most: 7, /** those who work there already, and as what */ start: ['collector', 'programmer', 'builder', 'seller'] as RoleId[]}

// ── people ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export type KindId = 'main' | 'npc1' | 'npc2'
/** A kind of person: who decides for them, and what they own at the start */
export const PEOPLE: Table<KindId, {name: string, control: 'you' | 'plan', owns: Amounts}> = {
    main: {name: 'Main character', control: 'you', owns: {cash: 200, apples: 6, fed: 80, energy: 100}},
    npc1: {name: 'NPC1', control: 'plan', owns: {cash: 60, apples: 3, fed: 50, energy: 90}},
    npc2: {name: 'NPC2', control: 'plan', owns: {cash: 60, apples: 3, fed: 50, energy: 90}},
}
/** To sit in a garden, to see a neighbour, to look at your stand once more, or without a goal */
export type ErrandId = 'garden' | 'treat' | 'visit' | 'stand' | 'roam' | 'seek'
/** The plan of a day, in hours: everybody has the same one, with other hours in it. After midnight it goes on: 26 is two at night */
export interface Life {wakes: number, /** from when until when they are out */ out: [number, number][], dinner: number, /** after dinner: works on, or not */ evening: 'works' | 'rests', sleeps: number, /** why they go out when there is nothing to buy, one after the other */ goes: ErrandId[]}
/** What everybody wants to buy from you, one after the other: once they have what it runs on. And what they want to know about it before */
export interface Wish {what: What, /** from which age on */ age?: number, /** it takes the place of this: what they have of it goes to a scrap heap */ instead?: What, asks: Question[]}
/** A question about what you sell. The first answer convinces, the others do not; in the game they are in another order */
export interface Question {asks: string, answers: string[]}
export const WISHES: Wish[] = [
    {what: 'desktops', age: 1, instead: 'computers', asks: [{asks: 'What is new about this one?', answers: ['All that you need is in it already. You switch it on, and it works.', 'It has a longer cable.', 'It is newer.']}]},
    {what: 'computers', asks: [{asks: 'What is it good for?', answers: ['You get your work done much faster.', 'I am not sure.', 'It looks nice on a table.']}]},
]
/** What somebody lives on */
export interface Trade {
    kind: KindId
    /** So many people do this. One more for each place that somebody runs */
    many: number
    /** What they work on. Without one they look for work */
    craft?: MakeId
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
    /** Their own questions about something, in place of the ones in WISHES */
    asks?: Partial<Record<What, Question[]>>
}
export type TradeId = 'grower' | 'writer' | 'puzzler' | 'mapper' | 'cinema' | 'cafe' | 'none'
export const TRADES: Table<TradeId, Trade> = {
    grower: {kind: 'npc1', many: 9, craft: 'grow', seat: 'stands', out: [[10, 13], [12, 15], [14, 17], [16, 19]], turns: true, owns: {cash: 80, apples: 15}, asks: {computers: [{asks: 'Can it remember who still has to pay me for apples?', answers: ['Yes. It keeps the list for you.', 'It can pick the apples for you.', 'No, but it is good at chess.']}]}},
    writer: {kind: 'npc1', many: 6, craft: 'write', seat: 'sits', owns: {book: 1}, asks: {computers: [{asks: 'If I type a wrong letter, do I have to type the whole page again?', answers: ['No. You just change the letter.', 'Yes, but it looks much nicer.', 'You never make mistakes with it.']}]}},
    puzzler: {kind: 'npc1', many: 6, craft: 'puzzle', seat: 'sits', owns: {puzzles: 1}, asks: {computers: [{asks: 'Can it play chess with me?', answers: ['Yes, and it never gets tired.', 'No, it is only for typing.', 'It is a chess board with a light.']}, {asks: 'It costs a lot. What do I get for that?', answers: ['You make your puzzles more than twice as fast.', 'I need the cash.', 'It is the only one I have.']}]}},
    mapper: {kind: 'npc1', many: 6, craft: 'draw', seat: 'sits', owns: {map: 1}, asks: {computers: [{asks: 'Can I trust its sums?', answers: ['Yes. Try one that you know the answer of.', 'I think so. Mostly.', 'Nobody can check them anyway.']}, {asks: 'I work at night. Can I read it in the dark?', answers: ['Yes, the screen shines by itself.', 'No, you need a lamp.', 'It is better to work by day.']}]}},
    cinema: {kind: 'npc1', many: 0, craft: 'film', runs: 'cinema', seat: 'stands', out: [[10, 13]], owns: {ticket: 6}, asks: {computers: [{asks: 'Can it write down who sits where?', answers: ['Yes, and it never sells a seat twice.', 'It can show films.', 'You can sit on it.']}]}},
    cafe: {kind: 'npc1', many: 0, craft: 'bake', runs: 'cafe', seat: 'stands', out: [[14, 17]], owns: {cake: 6}, asks: {computers: [{asks: 'Can it add up what a table has to pay?', answers: ['Yes, in no time.', 'It can bake cake.', 'Only with small tables.']}]}},
    none: {kind: 'npc2', many: 8, seat: 'sits', out: [[9, 12.5], [13, 17.5]], goes: ['seek', 'seek', 'garden', 'seek', 'treat'], asks: {computers: [{asks: 'I have no work. What would I do with it?', answers: ['You can learn something that people pay for.', 'You can look at it.', 'I do not know either.']}]}},
}
/** The hours that people keep. Everybody has one of these, a little earlier or later */
export const LIVES: Life[] = [
    {wakes: 7, out: [[9.5, 13], [14.5, 17.5]], dinner: 18, evening: 'works', sleeps: 22.5, goes: ['treat', 'garden', 'treat', 'visit']},
    {wakes: 5.5, out: [[9, 12], [13.5, 17]], dinner: 17.5, evening: 'rests', sleeps: 21.5, goes: ['garden', 'treat', 'visit', 'treat', 'roam']},
    {wakes: 8, out: [[10, 13.5], [15, 18]], dinner: 18.5, evening: 'rests', sleeps: 23, goes: ['treat', 'visit', 'garden']},
    {wakes: 9, out: [[11, 14.5], [15.5, 18.5]], dinner: 19, evening: 'works', sleeps: 24, goes: ['garden', 'treat', 'roam', 'treat', 'visit']},
]
/** How good the other company is. It has the same rules as you, and gets nothing for free: it looks after things more or less often, and hires more or fewer people */
export type LevelId = 'alone' | 'easy' | 'normal' | 'hard'
export interface Level {name: string, says: string, /** so many seconds between two looks at what there is to do */ every: number, /** so many work there at most */ workers: number, /** so much cash is left over before they go to the next age or hire somebody */ spare: number, /** from this day on they think of the next age */ from: number}
export const LEVELS: Table<LevelId, Level> = {
    alone: {name: 'Nobody', says: 'You have the field for yourself. Take all the time you want.', every: 0, workers: 0, spare: 0, from: 0},
    easy: {name: 'Easy', says: 'They take their time. Good for your first game.', every: 90, workers: 3, spare: 150, from: 4},
    normal: {name: 'Normal', says: 'They work about as well as you do. It will be close.', every: 45, workers: 5, spare: 60, from: 2},
    hard: {name: 'Hard', says: 'They waste no time, and hire everybody they can get.', every: 10, workers: 7, spare: 0, from: 0},
}
/** What the other company is called, one of these */
export const COMPANIES = ['Pear', 'Zerocks', 'Yahey', 'Macrosoft']
export const NAMES = ('Rosa Omar Kenji Ada Bela Carlo Dina Emil Fatma Goran Hana Ivan Jana Karim Lena Milo Nadia Oskar Paula Quinn Rahel Sami Tara Udo Vera Wanda Xaver Yara Zeno Alma Bruno Clara Dario Elif Felix Greta Hugo Ines Jonas Kira ' +
    'Luca Mona Nils Olga Petra Ravi Sofia Timo Ulla Viktor').split(' ')

// ── the field ────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The whole field from above, a letter for each plot. Yours is the lot at the left: L is open ground, Y your garage, O your office beside it, and
 * W the house of those who work for you from the start. The same letters in small are the lot of the other company. Between them: H a house, B a
 * block of flats, P a garden with a pond, F one with flowers, M a cinema, C a café. T is a scrap heap, and a dot is trees. Change it as you like:
 * paths and everything else follow
 */
export const PLAN = [
    '....P...H.',
    'LWL...C...',
    'LYO.H...B.',
    'LTL....M..',
    '..F.C.B.T.',
    '.T.....F.C',
    'H..M.lwl..',
    '.....lyo.H',
    '.F...ltl.B',
    '..P.H.....',
]
/** You see only what is near you and your people: so far (m). What you have seen stays on the field; without `on` all of it is there from the start */
export const VIEW = {on: true, far: 16}
export type BuildingId = 'house' | 'block' | 'quarters'
/** Where people live. A family lives on each floor, and shares its food */
export interface Building {name: string, letter: string, floors: number, /** so many in each family */ family: number, /** how big it is (m) */ w: number, h: number}
export const BUILDINGS: Table<BuildingId, Building> = {
    house: {name: 'House', letter: 'H', floors: 1, family: 3, w: 7, h: 5},
    block: {name: 'Block of flats', letter: 'B', floors: 4, family: 2, w: 9, h: 6},
    quarters: {name: 'House of your workers', letter: 'W', floors: 1, family: 3, w: 7, h: 5},
}
/** How big a plot is (m) */
export const PLOT = {w: 21, h: 18}
export interface PlotAt {what: string, col: number, row: number, /** whose lot it is on: 0 is yours */ side: number}
/** All plots with this letter, yours first */
export const plots = (what: string, plan = PLAN): PlotAt[] => [what, what.toLowerCase()].flatMap((letter, side) => side && letter === what ? [] : plan.flatMap((line, row) => [...line].flatMap((c, col) => c === letter ? [{what, col, row, side}] : [])))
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
    const of: (TradeId | undefined)[] = homes.map(h => h.building === 'quarters' ? 'none' : undefined), places: (PlotAt | undefined)[] = homes.map(() => undefined), garages = plots('Y', plan)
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
    homes.forEach((_, i) => {
        if (of[i]) return
        const k = (Object.keys(left) as TradeId[]).filter(t => t !== last).reduce((a, b) => left[b] / TRADES[b].many > left[a] / TRADES[a].many || !TRADES[a].many ? b : a)
        last = of[i] = left[k] > 0 ? k : 'none'
        left[k]--
    })
    return homes.map((home, i) => {
        const trade = of[i]!, late = (i * 7 % 5 - 2) / 4, l = LIVES[i * 3 % LIVES.length], life = {...l, wakes: l.wakes + late, dinner: l.dinner + late, sleeps: l.sleeps + late, goes: TRADES[trade].goes ?? l.goes, out: (TRADES[trade].turns ? [TRADES[trade].out![of.slice(0, i).filter(t => t === trade).length % TRADES[trade].out!.length]] : TRADES[trade].out ?? l.out).map(([a, b]) => [a + late, b + late] as [number, number])}
        return {...TRADES[trade], ...home, name: NAMES[i % NAMES.length], trade, life, place: places[i], owns: {cash: 90 + i * 23 % 80, ...TRADES[trade].owns}}
    })
}
export const NPCS: NpcData[] = peopleOf(PLAN)

// ── ages ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** An age: what one can make in it, and what people want, says so itself with `age`. The first is where you begin */
export interface Age {name: string, /** to get there. The cash goes to the people around you */ costs: Amounts, /** what is new, in a sentence */ news: string, /** so much faster is all work in your office */ speeds?: number}
export const AGES: Age[] = [
    {name: 'Garage Age', costs: {}, news: ''},
    {name: 'Desktop Age', costs: {cash: 400}, news: 'Your builders make desktops now, with two programs in each. Everybody will want one, also those who have an old computer. And all work in your office goes twice as fast.', speeds: 2},
    {name: 'Network Age', costs: {cash: 1000}, news: 'Now you can have cable layers, who connect homes. Who has a desktop there is online, and pays you every morning. And work goes faster again.', speeds: 3},
]
/** Somebody is online with a desktop in a home that is connected. For that they pay so much cash each day at this hour. With so many online you have won */
export const ONLINE = {pays: 4, at: 8, wins: 24, /** pieces of the way with one roll of cable */ roll: 3}
