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
/** An hour of the day takes ten seconds. The game starts at seven in the morning */
export const HOUR = 10 * TICKS, DAY = 24 * HOUR, START = 7

type Table<K extends string, T> = Record<K, T>

// ── resources ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What somebody is doing, as far as their body is concerned */
export type State = 'awake' | 'carrying' | 'resting' | 'asleep'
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
    /** So many packs are not for visitors, but for those who live here */
    forNpcs?: number
    /** Who owns one works so many times as fast */
    speeds?: number
    /** Is part of somebody: nobody can sell it or put it down */
    personal?: boolean
    /** A skill that opens the first time that you have so much. The others come by doing */
    opens?: Amounts
    /** A skill that nobody has to learn */
    inborn?: boolean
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
}
/**
 * Types of resources: groups, `in` other groups, or at the top. A thing or a type can be in several: `in: ['food', 'goods']`.
 * The first is the main one, where the page of the tables shows it. What is said of a type is true for all in it, unless
 * something nearer says otherwise, and of two that are as near the first one counts. A flow or a rule may ask for a type
 * (any food) as well as for a thing (apples)
 */
export type TypeId = 'money' | 'food' | 'goods' | 'computers' | 'programs' | 'crafts' | 'computerParts' | 'materials' | 'notices' | 'person' | 'skills'
export type Groups = TypeId | TypeId[]
export const TYPES: Table<TypeId, Traits & {name: string, in?: Groups}> = {
    money: {name: 'Money', color: '#ffcf1a'},
    food: {name: 'Food', color: '#c4372a', unit: 'meals', pack: 3, keeps: 3, forNpcs: 4},
    // everything one can make, use to make something else, or sell when it has a price
    goods: {name: 'Goods', color: '#6a4fa3'},
    computers: {name: 'Computers', in: 'goods', color: '#0b6b6e', price: 40, speeds: 2.5},
    // on a disk. It makes the work faster that it is for, on top of what the computer does
    programs: {name: 'Programs', in: 'goods', color: '#b0418c', price: 20, speeds: 1.5},
    crafts: {name: 'Crafts', in: 'goods', price: 12},
    computerParts: {name: 'Computer parts', in: 'goods', color: '#8a5a33'},
    materials: {name: 'Building materials', in: 'goods', color: '#d3a062'},
    notices: {name: 'Notices', color: '#e08a2c'},
    // what every person has a level of: it is part of them
    person: {name: 'Person', color: '#4f9a4a', personal: true},
    // one learns by doing: so many times somebody has done it
    skills: {name: 'Skills', in: 'person', color: '#33586b'},
}
/** The things themselves: these are what people own, hold and put down */
export type ResourceId = 'cash' | 'apples' | 'computer' | 'program' | 'book' | 'puzzles' | 'map' | 'tv' | 'wood' | 'fed' | 'energy' | 'canBuild' | 'canStand' | 'canStock' | 'canCode' | 'canFetch' | 'canTend' | 'canAnswer' | 'canBuy' | 'canEat' | 'canSleep' | 'canHire' | 'post'
export const RESOURCES: Table<ResourceId, Traits & {name: string, in: Groups, /** one of it, in a sentence */ one: string}> = {
    // the item, and the level of money that somebody has
    cash: {name: 'Cash', in: ['money', 'person'], one: 'cash', level: 'Money level'},
    apples: {name: 'Apples', in: 'food', one: 'apples', price: 5},
    computer: {name: 'Computer', in: 'computers', one: 'a computer'},
    program: {name: 'Program', in: 'programs', one: 'a program'},
    book: {name: 'Book', in: 'crafts', one: 'a book'},
    puzzles: {name: 'Chess puzzles', in: 'crafts', one: 'chess puzzles', price: 8},
    map: {name: 'Star map', in: 'crafts', one: 'a star map', price: 14},
    post: {name: 'Job post', in: 'notices', one: 'a job post'},
    tv: {name: 'Old TV', in: 'computerParts', one: 'an old TV'},
    wood: {name: 'Wood', in: 'materials', one: 'wood'},
    // two meals a day keep it up. Who is hungry works slowly
    fed: {name: 'Food level', in: 'person', one: 'food level', level: 'Food level', most: 100, color: '#c9772b', perHour: -4, speedAt: [[0, 0.5], [40, 1]], low: 40},
    // work takes it too. Two days without sleep use up all of it, and who is tired walks slowly
    energy: {name: 'Energy', in: 'person', one: 'energy', level: 'Energy', most: 100, perHour: {awake: -2, carrying: -6, resting: 4, asleep: 11}, restsTo: 30, walkAt: [[0, 0.4], [30, 1]], low: 30},
    canBuild: {name: 'Build a computer', in: 'skills', one: 'building computers'},
    canStand: {name: 'Build a stand', in: 'skills', one: 'building stands'},
    canStock: {name: 'Put on the stand', in: 'skills', one: 'filling stands'},
    canCode: {name: 'Write a program', in: 'skills', one: 'writing programs'},
    canFetch: {name: 'Get an old TV', in: 'skills', one: 'getting old TVs'},
    canTend: {name: 'Open the stand', in: 'skills', one: 'keeping a stand'},
    canAnswer: {name: 'Answer questions', in: 'skills', one: 'answering questions'},
    canBuy: {name: 'Buy food', in: 'skills', one: 'buying food', inborn: true},
    canHire: {name: 'Hire a worker', in: 'skills', one: 'hiring workers', opens: {cash: 40}},
    canEat: {name: 'Eat', in: 'skills', one: 'eating', inborn: true},
    canSleep: {name: 'Sleep', in: 'skills', one: 'sleeping', inborn: true},
}
/** A thing, or any of a type */
export type What = ResourceId | TypeId
/** So many of each thing: what somebody owns, what work gives */
export type Amounts = Partial<Record<ResourceId, number>>
/** So many of each thing or type: what a flow needs */
export type Needs = Partial<Record<What, number>>

// ── places ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export type PlaceId = 'heap' | 'garage' | 'grass' | 'stand' | 'woodpile' | 'desk' | 'disks' | 'rack' | 'posts'
/** Somewhere that things lie, one in each of its spots */
export interface Place {name: string, room: number, start?: Amounts}
export const PLACES: Table<PlaceId, Place> = {
    heap: {name: 'Scrap heap', room: 6, start: {tv: 6}},
    garage: {name: 'Garage', room: 3, start: {tv: 3}},
    grass: {name: 'Grass before the garage', room: 3},
    stand: {name: 'Stand', room: 3},
    // the computer that you keep for yourself, and the disks beside it
    desk: {name: 'Your desk', room: 1},
    disks: {name: 'Beside your computer', room: 3},
    // between the computers
    rack: {name: 'Stand, for disks', room: 3},
    posts: {name: 'Beside the path', room: 4},
    woodpile: {name: 'Beside the garage', room: 1, start: {wood: 1}},
}

// ── flows ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Work: takes some things, one or many, and makes others out of them. What it takes of a body goes bit by bit; the rest when it begins. It goes step by step. How long it takes depends on who does it */
export interface Make {kind: 'make', does: string, takes: Needs, /** has to be there, and is not used up */ using?: Needs, gives: Amounts, steps: {name: string, ticks: number}[], /** takes everybody the same time */ even?: boolean, /** nobody makes more than so many packs ahead */ most?: number, /** the skill one gets by doing it */ teaches?: ResourceId, /** when you want it, it is your task: you go on with it until you want another. The others are done once */ lasts?: boolean, /** each time you want it is one more */ stacks?: boolean}
/** Carries one thing from one place to another */
export interface Move {kind: 'move', does: string, what: What, from: PlaceId, to: PlaceId, teaches?: ResourceId, lasts?: boolean}
/** Something else that somebody does, for as long as they like or until it is done. What it changes happens on the way */
export interface Act {kind: 'act', does: string, takes: Needs, gives: Amounts, /** how long, in words */ time: string, teaches?: ResourceId, lasts?: boolean}
export type Flow = Make | Move | Act
const step = (name: string, seconds: number) => ({name, ticks: Math.round(seconds * TICKS)})
/** What people do at their table: how long one takes, and how much energy */
const craft = (does: string, gives: Amounts, seconds: number, energy: number, most = 4): Make => ({kind: 'make', does, takes: {energy}, gives, steps: [step(does, seconds)], most})
export const FLOWS = {
    build: {kind: 'make', does: 'Builds a computer', takes: {computerParts: 1, energy: 10}, gives: {computer: 1}, steps: [step('apart', 2.8), step('board', 1.9), step('power', 1.9), step('screen', 1.9), step('case', 1.9), step('on', 1.3)], teaches: 'canBuild', lasts: true} as Make,
    stand: {kind: 'make', does: 'Builds a stand', takes: {materials: 1, energy: 10}, gives: {}, steps: ['legs', 'top', 'posts', 'board', 'letters'].map(o => step(o, 1.7)), teaches: 'canStand'} as Make,
    code: {kind: 'make', does: 'Writes a program', using: {computers: 1}, takes: {energy: 10}, gives: {program: 1}, steps: [step('think', 3), step('type', 5), step('try', 3), step('copy', 1.5)], teaches: 'canCode', lasts: true} as Make,
    write: craft('Writes a book', {book: 1}, 55, 10),
    puzzle: craft('Makes chess puzzles', {puzzles: 1}, 38, 7),
    draw: craft('Draws a star map', {map: 1}, 62, 11),
    grow: craft('Picks apples', {apples: 3}, 24, 4, 12),
    eat: {kind: 'make', does: 'Eats', takes: {food: 1}, gives: {fed: 50}, steps: [step('eat', 2.5)], even: true} as Make,
    fetch: {kind: 'move', does: 'Gets an old TV', what: 'computerParts', from: 'heap', to: 'garage', teaches: 'canFetch', lasts: true} as Move,
    stock: {kind: 'move', does: 'Puts a computer on the stand', what: 'computers', from: 'grass', to: 'stand', teaches: 'canStock', lasts: true} as Move,
    // the same job, with what lies beside your computer
    show: {kind: 'move', does: 'Puts a program on the stand', what: 'programs', from: 'disks', to: 'rack', teaches: 'canStock', lasts: true} as Move,
    tend: {kind: 'act', does: 'Stands at the open stand', takes: {computers: 1}, gives: {cash: TYPES.computers.price}, time: 'For each good talk', teaches: 'canTend', lasts: true} as Act,
    buy: {kind: 'act', does: 'Buys food', takes: {cash: RESOURCES.apples.price}, gives: {apples: TYPES.food.pack}, time: 'A bag', teaches: 'canBuy'} as Act,
    sleep: {kind: 'act', does: 'Sleeps', takes: {}, gives: {energy: 11}, time: 'Every hour'} as Act,
    // one post, one worker. Whoever looks for work and sees it takes it
    post: {kind: 'make', does: 'Puts up a job post', takes: {energy: 2}, gives: {post: 1}, steps: [step('write', 2), step('put up', 1.5)], teaches: 'canHire', stacks: true} as Make,
    seek: {kind: 'act', does: 'Looks for work, and takes a job post', takes: {post: 1}, gives: {}, time: 'By day'} as Act,
    come: {kind: 'act', does: 'Comes to the garage', takes: {}, gives: {}, time: 'Once a day'} as Act,
    lunch: {kind: 'act', does: 'Eats what they brought', takes: {food: 1}, gives: {fed: 50}, time: 'Once a day'} as Act,
    shop: {kind: 'act', does: 'Gets paid, and buys food and something nice', takes: {}, gives: {cash: 10}, time: 'Once a day'} as Act,
    leave: {kind: 'act', does: 'Goes home to the town, eats and sleeps', takes: {food: 1}, gives: {fed: 50}, time: 'Once a day'} as Act,
}
export type FlowId = keyof typeof FLOWS
export type MakeId = {[K in FlowId]: (typeof FLOWS)[K] extends Make ? K : never}[FlowId]
/** What a computer is made of, in the order it goes in. All of it was in the television */
export const PIECES = ['board', 'power', 'screen', 'case'] as const

/** How long other things take (ticks) */
export const TIME = {lift: 12, pay: 22, look: 40, answer: 80, decide: 50, rest: 24, visit: 28 * TICKS, patience: 160, /** so long they wait for what you say, and then they go */ waits: 4 * HOUR}

// ── routines ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What you can be told to do */
export type Job = 'build' | 'tend' | 'stand' | 'stock' | 'fetch' | 'code' | 'buy' | 'eat' | 'sleep' | 'post' | 'seek' | 'come' | 'lunch' | 'shop' | 'leave'
/** When it is so late, when there is only so much of something in you, or when somebody asks you something */
export type Trigger = {at: number} | {low: What, to: number} | {asked: true}
/** Something that you do by yourself when something happens, whatever you are doing: once, and then you go on. A job that lasts becomes your task. You can pause and remove it */
export interface Routine {when: Trigger, /** a job, or you say any of the answers */ does: Job | 'answer', /** it is added once you have this skill: the first time you do it yourself */ after?: ResourceId}
export type RoutineId = 'night' | 'morning' | 'hungry' | 'shopping' | 'tired' | 'answer'
export const ROUTINES: Table<RoutineId, Routine> = {
    night: {when: {at: 22}, does: 'sleep'},
    morning: {when: {at: START}, does: 'tend', after: 'canTend'},
    hungry: {when: {low: 'fed', to: 0}, does: 'eat'},
    shopping: {when: {low: 'food', to: 0}, does: 'buy'},
    tired: {when: {low: 'energy', to: 0}, does: 'sleep'},
    answer: {when: {asked: true}, does: 'answer', after: 'canAnswer'},
}

/** The day of a worker: what they do by themselves, each day. In between they do the task that you gave them */
export const WORKDAY: {when: {at: number}, does: Job}[] = [{when: {at: 8}, does: 'come'}, {when: {at: 12}, does: 'lunch'}, {when: {at: 17}, does: 'shop'}, {when: {at: 17}, does: 'leave'}]
/** So many work for you at most, and so many look for work at a time, between these hours */
export const WORKERS = {most: 6, seek: 2, from: 8, to: 15}

// ── people ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export type KindId = 'main' | 'npc1' | 'npc2' | 'visitor'
/** A kind of person: who decides for them, and what they own at the start */
export const PEOPLE: Table<KindId, {name: string, control: 'you' | 'plan', owns: Amounts}> = {
    main: {name: 'Main character', control: 'you', owns: {apples: 4, fed: 50, energy: 90}},
    npc1: {name: 'NPC1', control: 'plan', owns: {cash: 60, apples: 3, fed: 50, energy: 90}},
    npc2: {name: 'NPC2', control: 'plan', owns: {cash: 10, apples: 3, fed: 70, energy: 90}},
    visitor: {name: 'Visitor', control: 'plan', owns: {cash: 30, fed: 100, energy: 100}},
}
/** To sit in a garden, to see a neighbour, to look at your stand once more, or without a goal */
export type ErrandId = 'garden' | 'visit' | 'stand' | 'roam'
/** The plan of a day, in hours: everybody has the same one, with other hours in it. After midnight it goes on: 26 is two at night */
export interface Life {wakes: number, /** from when until when they are out */ out: [number, number][], dinner: number, /** after dinner: works on, or not */ evening: 'works' | 'rests', sleeps: number, /** why they go out when there is nothing to buy, one after the other */ goes: ErrandId[]}
/** What everybody wants to buy from you, one after the other: once they have what it runs on. And what they want to know about it before */
export interface Wish {what: What, runsOn?: What, asks: Question[]}
/** A question about what you sell. The first answer convinces, the others do not; in the game they are in another order */
export interface Question {asks: string, answers: string[]}
export const WISHES: Wish[] = [
    {what: 'computers', asks: [{asks: 'What is it good for?', answers: ['You get your work done much faster.', 'I am not sure.', 'It looks nice on a table.']}]},
    {what: 'programs', runsOn: 'computers', asks: [{asks: 'I have a computer already. What does this do?', answers: ['It does a part of your work for you.', 'It makes the letters green.', 'It is another computer, but flat.']}]},
]
export interface NpcData {
    kind: KindId
    name: string
    /** The corner of the house (m) */
    house: [x: number, y: number]
    /** Sits at the table, or stands behind it */
    seat: 'sits' | 'stands'
    /** What is different from the kind */
    owns?: Amounts
    /** What they work on */
    craft: MakeId
    life: Life
    /** Their own questions about something, in place of the ones in WISHES */
    asks?: Partial<Record<What, Question[]>>
}
export const NPCS: NpcData[] = [
    {kind: 'npc1', name: 'Rosa', house: [9.5, 22], seat: 'sits', owns: {book: 1}, craft: 'write', asks: {computers: [{asks: 'If I type a wrong letter, do I have to type the whole page again?', answers: ['No. You just change the letter.', 'Yes, but it looks much nicer.', 'You never make mistakes with it.']}]}, life: {wakes: 7, out: [[11, 15]], dinner: 18, evening: 'works', sleeps: 22.5, goes: ['garden', 'visit', 'garden', 'roam']}},
    {kind: 'npc1', name: 'Omar', house: [34, 25.5], seat: 'stands', owns: {cash: 25, apples: 27}, craft: 'grow', asks: {computers: [{asks: 'Can it remember who still has to pay me for apples?', answers: ['Yes. It keeps the list for you.', 'It can pick the apples for you.', 'No, but it is good at chess.']}]}, life: {wakes: 5.5, out: [[13, 15.5]], dinner: 17.5, evening: 'rests', sleeps: 21, goes: ['visit', 'garden']}},
    {kind: 'npc1', name: 'Kenji', house: [18, 32.5], seat: 'sits', owns: {cash: 50, puzzles: 1}, craft: 'puzzle', asks: {computers: [{asks: 'Can it play chess with me?', answers: ['Yes, and it never gets tired.', 'No, it is only for typing.', 'It is a chess board with a light.']}, {asks: 'It costs a lot. What do I get for that?', answers: ['You make your puzzles more than twice as fast.', 'I need the cash.', 'It is the only one I have.']}]}, life: {wakes: 8, out: [[9.5, 12], [15.5, 18]], dinner: 19, evening: 'rests', sleeps: 23, goes: ['garden', 'visit', 'visit']}},
    {kind: 'npc1', name: 'Ada', house: [30, 8.5], seat: 'sits', owns: {cash: 70, map: 1}, craft: 'draw', asks: {computers: [{asks: 'Can I trust its sums?', answers: ['Yes. Try one that you know the answer of.', 'I think so. Mostly.', 'Nobody can check them anyway.']}, {asks: 'I work at night. Can I read it in the dark?', answers: ['Yes, the screen shines by itself.', 'No, you need a lamp.', 'It is better to work by day.']}]}, life: {wakes: 10, out: [[14, 17.5]], dinner: 19.5, evening: 'works', sleeps: 26, goes: ['garden', 'roam', 'visit', 'garden']}},
]
/** Visitors from the town: so many at a time, between these hours */
export const VISITORS = {most: 2, from: 8, to: 18, buys: 2}

// ── programs: all of it hangs on this ────────────────────────────────────────────────────────────────────────────────

/** Whether there are programs in the game. With `false` nothing of them is left anywhere */
export const PROGRAMS = true as boolean
/** Takes out every row that is there only for programs */
export function withoutPrograms() {
    const out = (table: object, ...rows: string[]) => rows.forEach(k => delete (table as Record<string, unknown>)[k])
    out(TYPES, 'programs')
    out(RESOURCES, 'program', 'canCode')
    out(FLOWS, 'code', 'show')
    out(PLACES, 'desk', 'disks', 'rack')
    WISHES.splice(0, WISHES.length, ...WISHES.filter(w => w.what !== 'programs'))
}
if (!PROGRAMS) withoutPrograms()
