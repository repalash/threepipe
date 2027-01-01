import {type BuildingDef, type BuildingType, type Cost, type FolkId, NUMBERS, type Numbers, RESOURCES, type TechId, TICK_RATE, TILE, type UnitDef, type UnitType} from '../sim/defs.js'
import {createAi} from '../sim/ai.js'
import {type GameMap, Ground} from '../sim/map.js'
import {loadWorld, type SaveData, saveWorld, unrle} from '../sim/save.js'
import type {Given, Gives} from './made.js'
import {type AiLevel, type Box, type Building, GARDENING, type GameEvent, type Life, lineTiles, type Own, type Shapes, type Unit, World} from '../sim/world.js'

// The new game as it runs: a match of the one set of rules (sim/world.ts), by the numbers of the table and the rules that are
// out of scratch, on the land there is. The rules count in metres from a corner of the map, the page from its middle: here
// one becomes the other. `state` is what the page reads: who is where and does what, between two steps of the rules; it
// only shows them, and is made anew each time. Nothing here draws (items/game.ts, field/people.ts do).

export type What = 'wood' | 'food' | 'stone' | 'ore'
export const WHATS: What[] = ['food', 'wood', 'stone', 'ore']
export type Doing = 'stand' | 'walk' | 'gather' | 'build' | 'hunt' | 'fight'
/** who there is, by their items */
export type Kind = 'villager' | 'scout' | Soldier
export type Soldier = 'axe-fighter' | 'spear-fighter' | 'archer' | 'rider' | 'battering-ram' | 'stone-thrower'
export interface Person {
    id: number
    kind: Kind
    x: number
    z: number
    angle: number
    doing: Doing
    /** metres walked (the steps follow it) */
    gone: number
    /** told by the player: a thing to gather, or a place gone to */
    job: {source: number, what: What} | 'stay' | null
    /** the building it is at, or on its way to */
    at: number | null
    /** its health (1: whole), when it was last hit, how long it has been at what it does (seconds) */
    health: number, hitAt: number, since: number
    /** no friend; whose (0: one's own), in which colour (null: the player's own); the age of those it is from */
    foe: boolean, owner: number, colour: string | null, age: number
    /** has nothing to do but what it pleases */
    idle: boolean
    carrying: {what: What, amount: number} | null
    /** the work acted out or done: a key of WORKS */
    work: string | null
    /** the rule and its step this is from */
    why: string
}
/** something that gives: `item`'s `index`th one and which part of it; or one of the made land's (`index` -1, `part`: which of `Made.given`) */
export interface Source {
    id: number, item: string, index: number, part: number, x: number, z: number, what: What, kind: Gives, left: number, wide: number
    /** a deer: where it looks, whether it walks, whether it lives */
    angle?: number, moves?: boolean, alive?: boolean
}
/** something in the air, and which way it flies */
export interface Flying {kind: 'arrow' | 'stone', x: number, y: number, z: number, dx: number, dy: number, dz: number}
/** a building of the town: which item it is, its lot (its middle, metres), its quarter turn */
export interface House {
    id: number, item: string, type: BuildingType, x: number, z: number, wide: number, deep: number, rot: number
    /** whose, and in which colour (null: the player's own) */
    owner: number, colour: string | null
    /** built up so far (1: done), its health (1: whole) */
    progress: number, health: number, done: boolean
    /** the older grammars' numbers for it as it is now (view: items/buildings.ts); null: a thing with a place of its own (items/places.ts) */
    looks: Record<string, number> | null
    /** what a town is called, if the player gave it a name (its hall has it) */
    name?: string
    seed: number
    /** a field: its food, how many work on it */
    food: number, workers: number
    /** when it was last hit; how many are in it for shelter, and how many it takes */
    hitAt: number, inside: number, holds: number
    /** its health in numbers, and whole */
    hp: number, most: number
    /** where those it trains go first */
    rally: {x: number, z: number} | null
}
/** someone or something a building could send out: what is in the way of it (null: nothing) */
export interface Recruit {kind: Kind, cost: Cost, no: string | null}
/** something a building can teach: what is in the way of it (null: nothing), how far it is (null: not begun) */
export interface Lesson {id: TechId, item: string, cost: Cost, no: string | null, going: number | null}
/** where a building would go, on the squares of the map, and why it cannot (null: it can) */
export interface Fit {x: number, z: number, wide: number, deep: number, no: string | null}
export interface Town {x: number, z: number, wide: number, deep: number, turn: number, queue: {kind: Kind, left: number, of: number}[]}
/** what the game says: how much it matters (`quiet`: only heard), and where it is */
export interface Notice {text: string, kind: 'info' | 'alert' | 'good' | 'quiet', x?: number, z?: number}
/** what waits in a building: someone, or something to learn; how far it is */
export interface Job {kind: Kind | null, tech: TechId | null, done: number}
/** what someone can do, in numbers */
export interface Card {hp: number, most: number, attack: number, far: boolean, armour: [number, number], reach: number, sight: number, bonus: string[]}
/** another player: their name and people, whether they still stand */
export interface Rival {id: number, name: string, people: People, colour: string, alive: boolean, age: number, score: number}
/** a game that is over: won or lost, and how */
export interface Over {won: boolean, how: 'conquest' | 'lantern' | 'resigned', at: number}
export interface State {
    /** the others; what one has seen of their buildings, as it was then */
    rivals: Rival[]
    theirs: House[]
    over: Over | null
    /** one's own spire was lit there: the town celebrates for a while (seconds of the game) */
    feast: {x: number, z: number, at: number} | null
    /** without a town centre: how many seconds are left to build another (null: there is one, or no rule of it) */
    homeless: number | null
    /** a lantern spire that is lit: whose, and how many seconds until they have won */
    lit: {owner: number, left: number} | null
    /** those one is up against, as far as they are seen; who has just fallen; what is in the air */
    foes: Person[]
    fallen: Person[]
    flying: Flying[]
    /** where one was last attacked, and when */
    alarm: {x: number, z: number, at: number} | null
    /** the horn has been sounded: villagers are in shelter */
    horn: boolean
    /** in training at the building picked */
    queue: Town['queue']
    time: number
    stock: Record<What, number>
    people: Person[]
    sources: Source[]
    town: Town | null
    picked: number[]
    /** the town centre is picked */
    townPicked: boolean
    /** the building picked, the town centre too; and others of its kind picked with it */
    pickedHouse: number | null
    pickedHouses: number[]
    /** something looked at that is not one's own to tell: what gives, somebody else, a building of theirs (its id) */
    looked: {source?: number, foe?: number, house?: number} | null
    houses: House[]
    /** room for so many people (null: no rule of it) */
    room: number | null
    /** which age it is, and what it takes to get on (null: the last one, or no rule of it) */
    age: number
    next: {id: TechId, item: string, needs: number, have: number, missing: string[]} | null
    /** the market's prices, in ore for a hundred */
    prices: Record<'food' | 'wood' | 'stone', {buy: number, sell: number}>
    /** the last thing worth saying */
    said: string
    saidAt: number
}
export type RuleId = 'wandering-rule' | 'patrol-rule' | 'path-rule' | 'picking-rule' | 'sending-rule' | 'gathering-rule' | 'delivery-rule' | 'training-rule' | 'housing-rule' | 'starting-stock-rule' | 'sight-rule' | 'building-rule' | 'repairing-rule' | 'farming-rule' | 'hunting-rule' | 'trading-rule' | 'advancing-rule' | 'research-rule' | 'fighting-rule' | 'sheltering-rule' | 'raiding-rule' | 'opponent-rule' | 'winning-rule' | 'saving-rule'
/** a number of an item's settings, as the table has it now */
export type Num = (item: string, key: string) => number
type Num2 = (item: string, key: string) => string
/** A building that stands at the start: its lot, its house and what else of it is solid, its door (metres from the middle of the map) */
export interface Standing {/** whose: 0, or one of the others in their order (1, 2 …) */ owner?: number, type: 'hall' | 'house', turn: number, lot: Box, house: Box, solid: Box[], door: [x: number, z: number]}
export const PEOPLES = ['lowland', 'northern', 'southern'] as const
export type People = typeof PEOPLES[number]
const FOLK_OF: Record<People, FolkId> = {lowland: 'meadow', northern: 'fell', southern: 'sun'}
export interface Start {
    /** whose town it is; the others, none: a peaceful town */
    people?: People
    rivals?: {name: string, people: People, level: AiLevel, colour: string}[]
    /** all of the land is known from the start */
    known?: boolean
    /** where villagers stroll, and the scout's round */
    yard: {x: number, z: number}
    round: [number, number][]
    villagers: number
    scouts: number
    sources: Omit<Source, 'id'>[]
    buildings: Standing[]
    /** the land's height, and what of it nobody walks on */
    height?(x: number, z: number): number
    shut?(x: number, z: number): boolean
    /** metres a side, where the land has a size of its own; and what the rules see at a place of it: water, a ford, rock (`Ground`) */
    size?: number
    /** where towns can have begun: the others know as much */
    starts?: [number, number][]
    ground?(x: number, z: number): number
}

const TOOL_OF: Partial<Record<string, string>> = {tree: 'chop', berry: 'pick', stone: 'mine', ore: 'mine', deer: 'cut', farm: 'hoe'}
/** each kind of building the rules know, and its item */
export const ITEM_OF: Record<BuildingType, string> = {
    hall: 'town-centre', house: 'family-house', farm: 'farm-field', granary: 'granary', lumber: 'sawmill', quarry: 'quarry', barracks: 'training-yard', tower: 'watchtower', wall: 'town-wall', gate: 'town-gate',
    range: 'archery-range', smithy: 'forge', market: 'market', stable: 'stable', workshop: 'siege-workshop', monument: 'lantern-spire',
}
/** those one can build; a town centre only when there is none */
export const BUILT: BuildingType[] = ['house', 'farm', 'granary', 'lumber', 'quarry', 'market', 'smithy', 'barracks', 'range', 'stable', 'workshop', 'tower', 'wall', 'gate', 'monument']
/** each technology the rules know, and its item; the ages too */
export const TECH_OF: Record<TechId, string> = {
    age1: 'tile-age', age2: 'glass-age', age3: 'tower-age', handcarts: 'hand-cart-technology', lanternwatch: 'night-watch-technology', heavyplough: 'heavy-plough-technology', croprotation: 'crop-rotation-technology', fellingaxes: 'felling-axe-technology', twomansaw: 'two-man-saw-technology',
    ironpicks: 'iron-pick-technology', oresluices: 'ore-washing-technology', blades1: 'hard-blade-technology', blades2: 'folded-steel-technology', bodkin1: 'sharp-arrow-technology', bodkin2: 'barbed-arrow-technology', mail1: 'quilted-coat-technology', plate2: 'plate-armour-technology', drill: 'drill-technology', veterans: 'veteran-technology',
    hoardings: 'wooden-gallery-technology', arrowslits: 'arrow-slit-technology', bloodlines: 'horse-breeding-technology', counterweights: 'counterweight-technology', guildcharter: 'trade-charter-technology', waxedstrings: 'waxed-string-technology',
}
export const AGE_ITEMS = ['timber-age', 'tile-age', 'glass-age', 'tower-age']
export const UNIT_OF: Record<Kind, UnitType> = {'villager': 'folk', 'scout': 'pathfinder', 'axe-fighter': 'hewer', 'spear-fighter': 'pikeward', 'archer': 'yewbow', 'rider': 'outrider', 'battering-ram': 'gatebreaker', 'stone-thrower': 'stonecaster'}
const KIND_OF = (type: string): Kind => (Object.keys(UNIT_OF) as Kind[]).find(k => UNIT_OF[k] === type)!
export const isSoldier = (k: Kind): k is Soldier => k !== 'villager' && k !== 'scout'
/** the coats of those who come out of the wilds */
const WILD = '#e0402e'
/** a game written down (`Match.save`) */
export interface Saved {v: 1, start: Pick<Start, 'people' | 'rivals' | 'known'>, given: [id: number, item: string, index: number, part: number][], agedAt: number, horn: boolean, world: SaveData}
const EMPTY: Start = {yard: {x: 0, z: 0}, round: [], villagers: 0, scouts: 0, sources: [], buildings: []}
const DT = 1 / TICK_RATE
const AGES = ['timber', 'tile', 'glass', 'tower']

/** The older game's numbers with the table's in their place: read each time, so that a slider counts at once */
function numbersOf(n: Num, choice: Num2, on: (r: RuleId) => boolean, half: () => number, has: (item: string) => boolean): Numbers {
    const priced = (id: string) => Object.fromEntries(RESOURCES.map(r => [r, n(id, r)] as const).filter(([, v]) => v)) as Cost
    const building = (type: BuildingType): BuildingDef => {
        const id = ITEM_OF[type]
        return {
            ...NUMBERS.BUILDINGS[type], get cost() { return priced(id) }, get build() { return n(id, 'time') }, get hp() { return n(id, 'health') }, get sight() { return n(id, 'sight') },
            get pop() { return n(id, 'room') }, get age() { return on('advancing-rule') ? AGES.indexOf(choice(id, 'from-age')) : 0 }, ...type === 'tower' ? {attack: shots} : {},
        }
    }
    const unit = (of: UnitDef, id: Kind, name: string): UnitDef => ({...of, name, plural: name + 's', get cost() { return {food: n('training-rule', id)} }, get time() { return n('training-rule', id + 'Time') }, get speed() { return n(id, 'speed') }, get sight() { return n(id, 'sight') }})
    const fighter = (id: Soldier): UnitDef => {
        const of = NUMBERS.UNITS[UNIT_OF[id]], name = id.replace(/-/g, ' ')
        return {
            ...of, name, plural: name + 's', get cost() { return priced(id) }, get time() { return n(id, 'time') }, get hp() { return n(id, 'health') }, get attack() { return n(id, 'attack') }, get rate() { return n(id, 'every') }, get range() { return n(id, 'reach') },
            get armour(): [number, number] { return [n(id, 'armour'), n(id, 'shield')] }, get speed() { return n(id, 'speed') }, get sight() { return n(id, 'sight') }, get age() { return on('advancing-rule') ? AGES.indexOf(choice(id, 'from-age')) : 0 },
        }
    }
    const tower = NUMBERS.BUILDINGS.tower.attack!, shots = {...tower, get attack() { return n('watchtower', 'attack') }, get range() { return n('watchtower', 'reach') }, get rate() { return n('watchtower', 'every') }}
    const stock = (k: What) => on('starting-stock-rule') ? n('starting-stock-rule', k) : 0
    return {
        ...NUMBERS, MAX_POP: 9999,
        AGES: NUMBERS.AGES.map((a, k) => ({...a, get cost() { return priced(AGE_ITEMS[k]) }, get time() { return n(AGE_ITEMS[k], 'time') }, get needs() { return n(AGE_ITEMS[k], 'needs') }})),
        TECHS: Object.fromEntries(Object.values(NUMBERS.TECHS).map(t => [t.id, {...t, get cost() { return priced(TECH_OF[t.id]) }, get time() { return n(TECH_OF[t.id], 'time') }}])) as Numbers['TECHS'],
        // (what a people is good at counts once it is out of scratch)
        FOLK: Object.fromEntries(PEOPLES.map(p => {
            const of = NUMBERS.FOLK[FOLK_OF[p]], id = p + '-people', k = (key: string, none = 1) => has(id) ? n(id, key) : none
            return [of.id, {...of, name: id, short: id, get gather() { return {wood: k('wood'), stone: k('stone'), ore: k('stone')} }, get farmBonus() { return k('farming') }, get hunt() { return k('hunting') }, get houseWood() { return k('house') }, get hewerHp() { return k('axe') }, get towerRange() { return k('reach', 0) }, get marketFee() { return k('fee', 0) }}]
        })) as Numbers['FOLK'],
        get FARM_FOOD() { return n('farming-rule', 'food') },
        get CARRY() { return n('gathering-rule', 'carry') },
        START_RESOURCES: {get food() { return stock('food') }, get wood() { return stock('wood') }, get stone() { return stock('stone') }, get ore() { return stock('ore') }},
        GATHER_RATE: {...NUMBERS.GATHER_RATE, get tree() { return 1 / n('gathering-rule', 'wood') }, get berry() { return 1 / n('gathering-rule', 'food') }, get stone() { return 1 / n('gathering-rule', 'stone') }, get ore() { return 1 / n('ore-outcrop', 'seconds') }, get deer() { return 1 / n('deer', 'seconds') }, get farm() { return 1 / n('farming-rule', 'seconds') }},
        UNITS: {...NUMBERS.UNITS, folk: unit(NUMBERS.UNITS.folk, 'villager', 'Villager'), pathfinder: unit(NUMBERS.UNITS.pathfinder, 'scout', 'Scout'), hewer: fighter('axe-fighter'), pikeward: fighter('spear-fighter'), yewbow: fighter('archer'), outrider: fighter('rider'), gatebreaker: fighter('battering-ram'), stonecaster: fighter('stone-thrower')},
        BUILDINGS: {
            ...Object.fromEntries((Object.keys(ITEM_OF) as BuildingType[]).filter(t => t !== 'hall').map(t => [t, building(t)])) as Omit<Numbers['BUILDINGS'], 'hall'>,
            // (the rules count sight from a lot's edge, the table from the middle)
            hall: {...NUMBERS.BUILDINGS.hall, get cost() { return {wood: n('winning-rule', 'wood'), stone: n('winning-rule', 'stone')} }, get pop() { return on('housing-rule') ? n('housing-rule', 'room') : 9999 }, get sight() { return n('sight-rule', 'town') - half() }},
        },
    }
}

export class Match {
    state!: State
    world!: World
    private _half: number
    /** metres a side, of a land that does not say */
    private _usual: number
    private _people = new Map<number, Person>()
    private _begun = EMPTY
    /** when the last age began */
    private _agedAt = -999
    /** what goes now, the player has taken down */
    private _mine = false
    private _shut: Start['shut']
    /** seconds since the last step of the rules */
    private _left = 0
    /** what one has seen of the others' buildings, by their ids */
    private _theirs = new Map<number, House>()
    /** all that happens, for whoever listens (sounds): places in metres from the middle of the map */
    heard: (e: GameEvent, at: (v: number) => number) => void = () => { /* nobody */ }
    /** what stands where, by the first tile of its lot (so a saved game finds it again) */
    private _stands = new Map<string, Standing>()

    /** whether a rule counts */
    private _on: (rule: RuleId) => boolean = () => false
    private _has: (item: string) => boolean = () => false

    /** `built`: whether an item is out of scratch: one can build only those */
    constructor(private _num: Num, private _choice: Num2, on: (rule: RuleId) => boolean, private _size: number, has: (item: string) => boolean = () => true) {
        this._half = _size / 2
        this._usual = _size
        // (a page makes this before it knows what is out of scratch)
        this.restart(EMPTY)
        this._on = on
        this._has = has
    }

    // ── the start
    private _own(with_: Start): Own {
        this._size = with_.size ?? this._usual
        this._half = this._size / 2
        const h = this._half, tiles = Math.round(this._size / TILE), off = (b: Box): Box => ({x0: b.x0 + h, z0: b.z0 + h, x1: b.x1 + h, z1: b.z1 + h})
        const map: GameMap = {w: tiles, h: tiles, seed: 77, kind: 'vale', heights: new Float32Array((tiles + 1) ** 2), ground: new Uint8Array(tiles * tiles).fill(Ground.Meadow), waterLevel: -99, starts: (with_.starts ?? []).map(([x, z]) => ({tx: Math.floor((x + h) / TILE), tz: Math.floor((z + h) / TILE)})), nodes: []}
        if (with_.ground) for (let k = 0; k < map.ground.length; k++) map.ground[k] = with_.ground((k % tiles + 0.5) * TILE - h, (Math.floor(k / tiles) + 0.5) * TILE - h)
        if (with_.height) for (let z = 0, k = 0; z <= tiles; z++) for (let x = 0; x <= tiles; x++, k++) map.heights[k] = with_.height(x * TILE - h, z * TILE - h)
        this._stands.clear()
        this._theirs.clear()
        this._people.clear()
        this._begun = with_
        for (const b of with_.buildings) { const [tx, tz] = this._tile(b.lot); this._stands.set(tx + ',' + tz, b) }
        this._agedAt = -999
        this._shut = with_.shut
        const of = (b: Building) => b.builtAt > 0 ? undefined : this._stands.get(b.tx + ',' + b.tz), shapes: Shapes = {
            solid: b => { const s = of(b), open = s ? null : this._squareOf(b); return s ? [s.house, ...s.solid].map(off) : open ? [open.behind] : undefined }, house: b => { const s = of(b); return s ? off(s.house) : this._lotOf(b) },
            door: b => { const s = of(b); return s ? [s.door[0] + h, s.door[1] + h] : this._squareOf(b)?.gate ?? [b.x, b.tz * TILE - 1] }, shut: with_.shut && ((x, z) => with_.shut!(x - h, z - h)),
        }
        const life: Life = {on: r => this._on(r as RuleId), num: this._num, yard: {x: with_.yard.x + h, z: with_.yard.z + h}, round: with_.round.map(([x, z]) => [x + h, z + h])}
        // (opponent-rule 3: when each comes first, and with how many)
        const plan: BuildingType[][] = [['lumber', 'granary', 'barracks', 'quarry'], ['smithy', 'range', 'market'], ['stable', 'workshop'], []], comes = (l: AiLevel) => ({plan, firstWave: this._num('opponent-rule', l + 'First') * 60, waveSize: this._num('opponent-rule', l + 'Many'), arm: l === 'hard' ? 300 : 240, least: 3, horn: 2, turns: true, makesDo: true, ageBy: 660, ...l === 'easy' ? {most: 1.25, growth: 1} : {}})
        return {map, shapes, life, tuning: with_.rivals?.length ? {easy: comes('easy'), normal: comes('normal'), hard: comes('hard')} : undefined, numbers: numbersOf(this._num, this._choice, this._on, () => { const b = this._hall; return b ? Math.max(b.w, b.h) * TILE / 2 : 0 }, i => this._has(i))}
    }
    private _tile(lot: Box): [number, number] { return [Math.max(0, Math.floor((lot.x0 + this._half) / TILE)), Math.max(0, Math.floor((lot.z0 + this._half) / TILE))] }
    private _blank() {
        this.state = {rivals: [], theirs: [], over: null, feast: null, homeless: null, lit: null, foes: [], fallen: [], flying: [], alarm: null, horn: false, queue: [], time: 0, stock: {food: 0, wood: 0, stone: 0, ore: 0}, people: [], sources: [], houses: [], town: null, picked: [], townPicked: false, pickedHouse: null, pickedHouses: [], looked: null, room: null, age: 0, next: null, prices: {food: {buy: 0, sell: 0}, wood: {buy: 0, sell: 0}, stone: {buy: 0, sell: 0}}, said: '', saidAt: -99}
    }
    restart(with_: Start) {
        const own = this._own(with_), h = this._half, tiles = Math.round(this._size / TILE), rivals = with_.rivals ?? []
        const w = this.world = new World({seed: 77, size: tiles, walk: 2, peace: !rivals.length, victory: 'lantern', outlaws: this._on('raiding-rule'), players: [{name: 'You', folk: FOLK_OF[with_.people ?? 'lowland']}, ...rivals.map((r, k) => ({name: r.name, folk: FOLK_OF[r.people], ai: r.level, colour: k + 1}))]}, true, own)
        this._blank()
        // (the people first: they are number one, two, three)
        for (let k = 0; k < with_.villagers; k++) this._add('villager')
        for (let k = 0; k < with_.scouts; k++) this._add('scout', k)
        with_.sources.forEach((s, k) => this.state.sources.push({...s, id: w.addNode(s.kind, s.x + h, s.z + h, s.left, k % 64, s.kind === 'deer' ? undefined : s.wide).id}))
        for (const b of with_.buildings) {
            const [tx, tz] = this._tile(b.lot), owner = b.owner ?? 0
            w.placeBuilding(owner, b.type, tx, tz, 0, true, [Math.min(tiles, Math.ceil((b.lot.x1 + h) / TILE)) - tx, Math.min(tiles, Math.ceil((b.lot.z1 + h) / TILE)) - tz], undefined, undefined, true)
            // (the others begin with as many as oneself, before their door)
            if (owner && b.type === 'hall') for (let k = 0; k < with_.villagers + Math.min(1, with_.scouts); k++) w.spawnUnit(owner, k < with_.villagers ? 'folk' : 'pathfinder', b.door[0] + h + (k - 1.5) * 1.3, b.door[1] + h)
        }
        // (one's cottages: the others get the wood for as many)
        const homes = with_.buildings.filter(b => b.type === 'house' && !b.owner).length
        rivals.forEach((r, k) => { createAi(w, k + 1, r.level); w.players[k + 1].res.wood += homes * (w.costOf(k + 1, 'house').wood ?? 0) })
        // (sight-rule 2: they know the land they live in)
        const hall = with_.buildings.find(b => b.type === 'hall' && !b.owner)
        if (hall && this._on('sight-rule')) {
            const r = this._num('sight-rule', 'known'), M = w.map.w, x = (hall.house.x0 + hall.house.x1) / 2 + h, z = (hall.house.z0 + hall.house.z1) / 2 + h, seen = w.players[0].explored
            for (let j = 0; j < w.map.h; j++) for (let i = 0; i < M; i++) if (Math.hypot((i + 0.5) * TILE - x, (j + 0.5) * TILE - z) < r) seen[j * M + i] = 1
        }
        this._ready()
    }
    private _ready() {
        const w = this.world
        w.updatePop()
        w.options.revealMap = !this._on('sight-rule') || !!this._known
        w.updateVision()
        if (this._begun.known) w.players[0].explored.fill(1)
        w.events.length = 0
        this._left = 0
        this._show(0)
    }
    /** saving-rule 1: everything written down. What stands about is known by what it is (`Source`), the town by `Start` */
    save(): Saved {
        // (who sees what is worked out anew when it is read: here too, so that both go on alike)
        this.world.updateVision()
        // (all is seen in the sandbox: what is kept is what was known)
        const p = this.world.players[0], all = p.explored
        if (this._known) p.explored = this._known
        const world = saveWorld(this.world)
        p.explored = all
        return {v: 1, start: {people: this._begun.people, rivals: this._begun.rivals, known: this._begun.known}, given: this.state.sources.map(s => [s.id, s.item, s.index, s.part]), agedAt: this._agedAt, horn: this.state.horn, world}
    }
    /** saving-rule 2: as it was; `with_`: the town and the land it was played on */
    load(with_: Start, d: Saved) {
        const own = this._own({...with_, ...d.start}), key = (s: {item: string, index: number, part: number}) => [s.item, s.index, s.part].join(), was = new Map(d.given.map(([id, item, index, part]) => [key({item, index, part}), id])), here = new Set<number>()
        this._blank()
        // (what no longer stands on the page's land is left out; what the game had used up stays gone)
        with_.sources.forEach((s, k) => { const id = was.get(key(s)) ?? -1 - k; here.add(id); this.state.sources.push({...s, id}) })
        this.world = loadWorld({...d.world, nodes: d.world.nodes.filter(n => here.has(n.id))}, own)
        // (how far a town centre sees is known only with the town there)
        d.world.players.forEach((o, k) => unrle(o.explored, this.world.players[k].explored))
        this.state.horn = d.horn
        this._agedAt = d.agedAt
        this._ready()
    }
    /** a town's square is open to all: what of its lot lies behind it, and the place before its gate (null: it has none) */
    private _squareOf(b: Building): {behind: Box, gate: [x: number, z: number]} | null {
        const wide = b.look?.Home ? b.look.square ?? 0 : 0
        if (wide <= 1) return null
        // (its front is to -z; turned by quarters to +x, +z, -x)
        const l = this._lotOf(b), r = (b.rot % 4 + 4) % 4, behind = {...l}, gate: [number, number] = [b.x, b.z]
        if (r === 0) { behind.z0 += wide; gate[1] = behind.z0 - 1.5 } else if (r === 1) { behind.x1 -= wide; gate[0] = behind.x1 + 1.5 } else if (r === 2) { behind.z1 -= wide; gate[1] = behind.z1 + 1.5 } else { behind.x0 += wide; gate[0] = behind.x0 - 1.5 }
        return {behind, gate}
    }
    private _lotOf(b: Building): Box { return {x0: b.tx * TILE, z0: b.tz * TILE, x1: (b.tx + b.w) * TILE, z1: (b.tz + b.h) * TILE} }
    /** the player's town centre: the first town's, or, if that one is gone, another town's */
    private get _hall(): Building | undefined { let other: Building | undefined; if (this.world) for (const b of this.world.buildings.values()) if (b.type === 'hall' && b.owner === 0) { if (!b.look?.Home) return b; other ??= b } return other }
    private _add(kind: Kind, k = 0) {
        const r = this._begun.round, w = this.world, wide = this._num('wandering-rule', 'wide'), y = this._begun.yard, [x, z] = kind === 'scout' ? r[k * 2 % r.length] : [y.x + (w.rng.next() - 0.5) * 2 * wide, y.z + (w.rng.next() - 0.5) * wide]
        const u = w.spawnUnit(0, UNIT_OF[kind], x + this._half, z + this._half)
        u.angle = w.rng.next() * 6.28
        if (kind === 'scout') u.turn = k * 2 % r.length
    }
    seen(x: number, z: number): boolean { const n = this.world.map.w, c = (v: number) => Math.max(0, Math.min(n - 1, Math.floor((v + this._half) / TILE))); return !!this.world.players[0].explored[c(z) * n + c(x)] }
    /** something worth knowing; and something that cannot be done */
    tell(what: string, kind: Notice['kind'] = 'info', x?: number, z?: number) { this.state.said = what; this.state.saidAt = this.state.time; this.told({text: what, kind, x, z}) }
    told: (n: Notice) => void = () => { /* the page's */ }
    say(what: string) { this.tell(what); this.refused() }
    refused: () => void = () => { /* the page's */ }

    // ── what the player does
    /** picking-rule: these are the ones spoken to; none: nobody is */
    pick(ids: number[]) { if (!this._on('picking-rule')) return; Object.assign(this.state, {picked: ids, townPicked: false, pickedHouse: null, pickedHouses: [], looked: null}) }
    pickTown() { const h = this._hall; if (h) this.pickHouse(h.id) }
    /** `all`: these of its kind too */
    pickHouse(id: number, all: number[] = [id]) { const h = this.state.houses.find(o => o.id === id); if (!this._on('picking-rule') || !h) return; Object.assign(this.state, {picked: [], pickedHouse: id, pickedHouses: all, townPicked: h.type === 'hall', looked: null}) }
    /** only looked at: nobody to tell anything */
    look(at: State['looked']) { if (!this._on('picking-rule')) return; this.pick([]); this.state.looked = at }
    /** where one is being attacked right now, or null */
    get attacked(): {x: number, z: number} | null { const w = this.world, p = w.players[0], at = p.lastAttackAt; return at && w.time - p.lastAttacked < 6 && !this.state.over ? {x: at[0] - this._half, z: at[1] - this._half} : null }
    /** all with nothing to do */
    get idle() { return this.state.people.filter(p => p.idle && p.kind === 'villager') }
    get chosen() { return this.state.people.filter(p => this.state.picked.includes(p.id)) }
    /** sending-rule 1: to a place, each to a spot of their own beside the others; `attack`: soldiers fight what they meet on the way; `queue`: after what they do now */
    send(x: number, z: number, attack = false, queue = false) {
        const ids = this.chosen.map(p => p.id)
        if (!ids.length) return
        if (!this._on('sending-rule')) { this.say('They do not know how to go where they are told: the Sending rule is in scratch.'); return }
        const war = attack && this._on('fighting-rule') ? this.chosen.filter(p => isSoldier(p.kind)).map(p => p.id) : [], rest = ids.filter(id => !war.includes(id))
        if (war.length) this.world.obey({c: 'move', p: 0, ids: war, x: x + this._half, z: z + this._half, attack: true, queue})
        if (rest.length) this.world.obey({c: 'move', p: 0, ids: rest, x: x + this._half, z: z + this._half, queue})
        this._show(0)
    }
    /** fighting-rule 1: those of the picked who can go for it (someone, or a building) */
    attack(id: number, queue = false): boolean {
        const go = this.chosen.filter(p => isSoldier(p.kind)).map(p => p.id)
        if (!go.length) { if (this.chosen.length) this.say('They are no fighters.'); return false }
        if (!this._on('fighting-rule')) { this.say('They do not know how to fight: the Fighting rule is in scratch.'); return true }
        this.world.obey({c: 'attack', p: 0, ids: go, target: id, queue})
        this._show(0)
        return true
    }
    /** sheltering-rule 1 and 3: villagers near a shelter go in; at the second horn they come out again */
    sound() {
        if (!this._on('sheltering-rule')) { this.say('Nobody knows what the horn means: the Sheltering rule is in scratch.'); return }
        this.state.horn = !this.state.horn
        this.world.obey({c: 'horn', p: 0, on: this.state.horn})
        this._show(0)
    }
    /** gathering-rule 1: to something that gives */
    gather(source: number, queue = false) {
        const s = this.state.sources.find(o => o.id === source), go = this.chosen.filter(p => p.kind === 'villager')
        if (!s || s.left <= 0) return
        if (!go.length) { if (this.chosen.length) this.say('A scout does not gather. Pick a villager.'); return }
        const deer = s.kind === 'deer'
        if (deer && !this._on('hunting-rule')) { this.say('They do not know how to hunt: the Hunting rule is in scratch.'); return }
        if (!deer && !this._on('gathering-rule')) { this.say('They do not know how to gather: the Gathering rule is in scratch.'); return }
        this.world.obey({c: 'gather', p: 0, ids: go.map(p => p.id), target: source, queue})
        this._show(0)
    }
    /** those picked stop where they are */
    stop() { this.world.obey({c: 'stop', p: 0, ids: this.state.picked}); this._show(0) }
    /** sheltering-rule 1, for those picked: into the nearest hall, tower or house with room */
    shelter() {
        if (!this._on('sheltering-rule')) { this.say('They do not know where to: the Sheltering rule is in scratch.'); return }
        for (const id of this.state.picked) { const u = this.world.units.get(id), b = u && this.world.shelterFor(u); if (b) this.world.obey({c: 'garrison', p: 0, ids: [id], target: b.id}) }
        this._show(0)
    }
    /** those inside a building come out */
    letOut(id: number) { this.world.obey({c: 'ungarrison', p: 0, building: id}); this._show(0) }
    /** sent away for good */
    dismiss() { this.world.obey({c: 'delete', p: 0, ids: this.state.picked}); for (const e of this.world.events.splice(0)) { this._heard(e); this.heard(e, v => v - this._half) } this._show(0) }
    /** training-rule 3: where those a building trains go first; to something that gives: they gather it */
    rally(x: number, z: number, target?: number) { for (const b of this.state.pickedHouses) this.world.obey({c: 'rally', p: 0, building: b, x: x + this._half, z: z + this._half, target}); this._show(0) }
    /** what waits in a building, the first under way */
    jobs(id: number): Job[] { return this.world.buildings.get(id)?.queue.map(j => ({kind: j.kind === 'unit' ? KIND_OF(j.id) : null, tech: j.kind === 'unit' ? null : j.id as TechId, done: j.t / j.total})) ?? [] }
    /** one of them taken back: it is paid back */
    takeBack(id: number, index: number) { this.world.obey({c: 'cancel', p: 0, building: id, index}); this._show(0) }
    /** the way to the next age (null: the last one, or no rule of it) */
    get way() { const w = this._on('advancing-rule') ? this.world.ageStatus(0) : null; return w && this._has(TECH_OF[w.tech]) ? w : null }
    /** what someone can do, in numbers */
    card(id: number): Card | null {
        const w = this.world, u = w.units.get(id)
        if (!u) return null
        const d = w.numbers.UNITS[u.type], name = {villager: 'villagers', infantry: 'those on foot', ranged: 'archers', cavalry: 'riders', siege: 'engines', building: 'buildings'}
        return {hp: Math.ceil(u.hp), most: w.maxHp(u), attack: Math.round(w.attackOf(u)), far: d.kind === 'pierce', armour: w.armourOf(u), reach: w.rangeOf(u), sight: Math.round(w.sightOf(u)), bonus: Object.entries(d.bonus).map(([k, v]) => `+${v} against ${name[k as 'villager']}`)}
    }
    /** training-rule 1: paid at once, then it takes its time; what is in the way, in words, or null */
    cannot(kind: Kind): string | null {
        const n = this._num, s = this.state
        if (!s.town) return 'There is no town centre'
        if (!this._on('training-rule')) return 'The Training rule is in scratch'
        if (s.town.queue.length >= n('training-rule', 'queue')) return 'Enough are waiting already'
        if (s.stock.food < n('training-rule', kind)) return `Not enough food: ${n('training-rule', kind)} needed`
        if (s.room !== null && s.people.length + s.town.queue.length >= s.room) return `No room for more than ${s.room} people${this._on('building-rule') && this._has('family-house') ? ': build a house' : ''}`
        return null
    }
    train(kind: Kind, at = this._hall?.id) {
        const no = isSoldier(kind) ? this.recruits(at ?? -1).find(r => r.kind === kind)?.no ?? null : this.cannot(kind)
        if (no || at === undefined) { this.say(no ?? ''); return }
        this.world.obey({c: 'train', p: 0, building: at, unit: UNIT_OF[kind]})
        this._show(0)
    }
    /** who a building can train */
    recruits(id: number): Recruit[] {
        const w = this.world, b = w.buildings.get(id), s = this.state
        if (!b?.done) return []
        return (w.numbers.BUILDINGS[b.type].trains ?? []).map(KIND_OF).filter(k => this._has(k)).map(kind => {
            if (!isSoldier(kind)) return {kind, cost: w.numbers.UNITS[UNIT_OF[kind]].cost, no: this.cannot(kind)}
            const d = w.numbers.UNITS[UNIT_OF[kind]], short = RESOURCES.filter(r => (d.cost[r] ?? 0) > w.players[0].res[r] + 1e-6)
            return {kind, cost: d.cost, no: !this._on('training-rule') ? 'The Training rule is in scratch' : d.age > w.players[0].age ? `It comes with the ${AGES[d.age]} age` : short.length ? `Not enough ${short.join(' and ')}` : b.queue.length >= this._num('training-rule', 'queue') ? 'Enough are waiting already' : s.room !== null && s.people.length + b.queue.length >= s.room ? 'No room: build a house' : null}
        })
    }

    // ── building
    /** what one could build, were there all it takes */
    get kinds(): BuildingType[] { return [...this._has('town-centre') && this._on('winning-rule') && !this._hall ? ['hall' as const] : [], ...BUILT.filter(t => this._has(ITEM_OF[t]))] }
    costOf(type: BuildingType): Cost { return this.world.costOf(0, type) }
    /** A wall drawn from place to place: its steps on the map (two metres each), which of them can be, what it costs, and why it cannot */
    /** the squares a line goes over, one after another: their middles (metres) */
    along(points: [x: number, z: number][]): [x: number, z: number][] {
        const w = this.world, h = this._half, c = (v: number) => Math.min(w.map.w - 2, Math.max(1, Math.floor((v + h) / TILE))), path: [number, number][] = [], was = new Set<string>()
        for (const [k, [x, z]] of points.entries()) { const at: [number, number] = [c(x), c(z)], from = path.at(-1); if (!k) path.push(at); else if (from) path.push(...lineTiles(...from, ...at).slice(1)) }
        return path.filter(p => { const key = p.join(); if (was.has(key)) return false; was.add(key); return true }).map(([x, z]) => [(x + 0.5) * TILE - h, (z + 0.5) * TILE - h])
    }
    wall(points: [x: number, z: number][]): {steps: {x: number, z: number, ok: boolean}[], cost: Cost, no: string | null, path: [number, number][]} {
        const w = this.world, h = this._half, c = (v: number) => Math.min(w.map.w - 2, Math.max(1, Math.floor((v + h) / TILE)))
        let path: [number, number][] = []
        for (const [k, [x, z]] of points.entries()) { const at: [number, number] = [c(x), c(z)], from = path.at(-1); if (!k) path.push(at); else if (from) path.push(...lineTiles(...from, ...at).slice(1)) }
        // (as far as the stores reach: the rest of the line stays undone)
        const one = this.costOf('wall'), most = Math.floor(Math.min(...RESOURCES.filter(r => one[r]).map(r => w.players[0].res[r] / one[r]!)) + 1e-6), all = w.checkWall(0, path).take, whole = path, end = all.length > most && most > 0 ? path.findIndex(([x, z]) => x === all[most][0] && z === all[most][1]) : -1
        if (end > 0) path = path.slice(0, end)
        const no = this.cannotBuild('wall'), check = w.checkWall(0, path), take = new Set(check.take.map(([x, z]) => x + ',' + z))
        return {
            path, cost: check.cost, steps: whole.map(([x, z]) => ({x: (x + 0.5) * TILE - h, z: (z + 0.5) * TILE - h, ok: take.has(x + ',' + z)})),
            no: no ?? (check.ok ? null : check.reason === 'Outside your territory' ? 'Too far from the town' : check.reason === 'Not enough resources' ? `Not enough ${Object.keys(check.cost).join(' and ')}` : check.reason ?? 'Not here'),
        }
    }
    /** which way a gate looks at a place, by the wall it goes into: along x (0) or z (1); null: there is none */
    gateAlong(x: number, z: number): 0 | 1 | null {
        const w = this.world, h = this._half, tx = Math.floor((x + h) / TILE), tz = Math.floor((z + h) / TILE), on = (dx: number, dz: number) => w.wallsOn(0, [-2, -1, 0, 1, 2].map(k => (tz + dz * k) * w.map.w + tx + dx * k)).length, a = on(1, 0), b = on(0, 1)
        return a || b ? a >= b ? 0 : 1 : null
    }
    /** building-rule 1, for a wall: paid step by step, and built one after another */
    buildWall(points: [x: number, z: number][]): boolean {
        const {path, no} = this.wall(points)
        if (no) { this.say(no); return false }
        this.world.obey({c: 'wall', p: 0, ids: this._builders(points[0][0], points[0][1], 2), from: path[0], to: path[0], path})
        this._show(0)
        return true
    }
    /** those picked, or else the nearest few, who have nothing to do before the others */
    private _builders(x: number, z: number, many: number): number[] {
        const ids = this.chosen.filter(p => p.kind === 'villager').map(p => p.id), far = (p: Person) => Math.hypot(p.x - x, p.z - z) + (p.idle ? 0 : 1000)
        return ids.length ? ids : this.state.people.filter(p => p.kind === 'villager').sort((a, b) => far(a) - far(b)).slice(0, many).map(p => p.id)
    }
    /** what keeps one from building this now, wherever; or null */
    cannotBuild(type: BuildingType): string | null {
        if (!this._on('building-rule')) return 'The Building rule is in scratch'
        if (!this._has(ITEM_OF[type])) return 'It is in scratch'
        if (!this.world.buildable(0, type)) return `It comes with the ${this._choice(ITEM_OF[type], 'from-age')} age`
        if (!this.state.people.some(p => p.kind === 'villager')) return 'There is nobody to build it'
        const c = this.costOf(type), short = RESOURCES.filter(r => (c[r] ?? 0) > this.world.players[0].res[r] + 1e-6)
        return short.length ? `Not enough ${short.join(' and ')}` : null
    }
    /** Where a building would go about a place, turned by quarters, and whether it can */
    fit(type: BuildingType, x: number, z: number, rot = 0): Fit {
        const w = this.world, h = this._half, [a, b] = w.footprint(type, rot), clamp = (v: number, n: number) => Math.min(w.map.w - 1 - n, Math.max(1, Math.round((v + h) / TILE - n / 2))), tx = clamp(x, a), tz = clamp(z, b)
        const out = {x: (tx + a / 2) * TILE - h, z: (tz + b / 2) * TILE - h, wide: a * TILE, deep: b * TILE}, tiles = Array.from({length: a * b}, (_, k) => (tz + Math.floor(k / a)) * w.map.w + tx + k % a), can = type === 'gate' ? w.without(0, tiles, () => w.canPlace(0, type, tx, tz, rot)) : w.canPlace(0, type, tx, tz, rot)
        if (can.ok) for (let j = tz; j < tz + b; j++) for (let i = tx; i < tx + a; i++) if (this._shut?.((i + 0.5) * TILE - h, (j + 0.5) * TILE - h)) return {...out, no: 'It is too steep or wet here'}
        // (a wall may cross them, and its gate)
        if (can.ok && type !== 'gate') for (let j = tz; j < tz + b; j++) for (let i = tx; i < tx + a; i++) { const way = this.ways((i + 0.5) * TILE - h, (j + 0.5) * TILE - h); if (way) return {...out, no: `The ${way} is in the way`} }
        if (can.ok) return {...out, no: this.cannotBuild(type)}
        // (what it is that stands there, by name)
        let what = ''
        for (let j = tz; j < tz + b && !what; j++) for (let i = tx; i < tx + a && !what; i++) {
            const k = j * w.map.w + i, n = w.nodes.get(w.nodeAt[k]), o = w.buildings.get(w.occupied[k])
            if (o) what = `the ${this.nameOf(o.type)}`
            else if (n) what = {tree: 'a tree', berry: 'a berry bush', stone: 'a rock', ore: 'a rock with ore', deer: 'a deer', fish: 'fish'}[n.type]
        }
        return {...out, no: can.reason === 'Something is in the way' ? `${(what || 'something').replace(/^./, c => c.toUpperCase())} is in the way` : can.reason === 'Unexplored' ? 'Nobody has seen this place yet' : can.reason ?? 'Not here'}
    }
    /** (the sandbox) where nothing can stand; what a unit of the rules is called; one more thing to gather, just put there */
    get shut() { return this._shut }
    /** the page's: the lane or the stream that runs there, if one does */
    ways: (x: number, z: number) => string | null = () => null
    kindOf(type: string): Kind { return KIND_OF(type) }
    private _known: Uint8Array | null = null
    /** all is seen for a while; and then just what was known of it before */
    reveal(on: boolean) {
        const w = this.world, p = w.players[0]
        if (on === !!this._known) return
        const was = this._known
        this._known = on ? new Uint8Array(p.explored) : null
        w.options.revealMap = !this._on('sight-rule') || on
        if (was) { p.explored.set(was); for (const [id, o] of this._theirs) if (!was[Math.floor((o.z + this._half) / TILE) * w.map.w + Math.floor((o.x + this._half) / TILE)]) this._theirs.delete(id) }
        w.updateVision()
        this._show(0)
    }
    /** it stood there when the game began (the town centre): its lot is its own; the squares of such a lot; it stands elsewhere now */
    isFirst(b: Building) { const s = this._stands.get(b.tx + ',' + b.tz); return s?.type === b.type && (s.owner ?? 0) === b.owner && b.builtAt <= 0 }
    tilesOf(lot: Box): {tile: [number, number], size: [number, number]} { const tile = this._tile(lot), most = this.world.map.w, to = (v: number, from: number) => Math.min(most, Math.ceil((v + this._half) / TILE)) - from; return {tile, size: [to(lot.x1, tile[0]), to(lot.z1, tile[1])]} }
    restand(from: Standing, to: Standing) { this._stands.delete(this._tile(from.lot).join()); this._stands.set(this._tile(to.lot).join(), to) }
    source(g: Given, part: number, amount?: number): Source {
        const like = this.gives(g.kind), n = this.world.addNode(g.kind, g.x + this._half, g.z + this._half, amount ?? like.left, part % 64, g.kind === 'deer' ? undefined : like.wide), s = {...like, kind: g.kind, index: -1, part, x: g.x, z: g.z, id: n.id, left: amount ?? like.left}
        this.state.sources.push(s)
        return s
    }
    /** how much each kind of thing gives, by those there are (the page says it for all: items/game.ts) */
    gives: (kind: Gives) => Pick<Source, 'item' | 'what' | 'left' | 'wide'> = () => { throw new Error('the page says what nature gives') }
    nameOf(type: BuildingType) { return ITEM_OF[type].replace(/-/g, ' ') }
    /** building-rule 1 and 2: paid, marked out, and those picked go and build it (nobody picked: the nearest who has nothing to do, or the nearest) */
    build(type: BuildingType, x: number, z: number, rot = 0, queue = false, seed?: number): boolean {
        const f = this.fit(type, x, z, rot)
        if (f.no) { this.say(f.no); return false }
        const ids = this._builders(f.x, f.z, 1), tx = Math.round((f.x + this._half - f.wide / 2) / TILE), tz = Math.round((f.z + this._half - f.deep / 2) / TILE), a = Math.round(f.wide / TILE)
        // (a gate takes the place of the wall it goes into)
        if (type === 'gate') { this._mine = true; this.world.obey({c: 'delete', p: 0, ids: this.world.wallsOn(0, Array.from({length: a * Math.round(f.deep / TILE)}, (_, k) => (tz + Math.floor(k / a)) * this.world.map.w + tx + k % a))}) }
        this.world.obey({c: 'build', p: 0, ids, type, tx, tz, rot, queue, seed})
        this._show(0)
        return true
    }
    /** those picked help build it, mend it, or work in it; whether there was anything to do for them */
    help(id: number, queue = false): boolean {
        const b = this.world.buildings.get(id), ids = this.chosen.filter(p => p.kind === 'villager').map(p => p.id)
        if (!b || !ids.length) return false
        if (!b.done || b.hp < b.maxHp - 0.5) {
            const rule = b.done ? 'repairing-rule' : 'building-rule'
            if (!this._on(rule)) { this.say(`They do not know how: the ${b.done ? 'Repairing' : 'Building'} rule is in scratch.`); return true }
            this.world.obey({c: 'help', p: 0, ids, target: id, queue})
        } else if (b.type === 'farm') {
            if (!this._on('farming-rule')) { this.say('They do not know how to farm: the Farming rule is in scratch.'); return true }
            this.world.obey({c: 'gather', p: 0, ids, target: id, queue})
        } else if (this.chosen.some(p => p.carrying)) this.world.obey({c: 'smart', p: 0, ids, x: b.x, z: b.z, target: id})
        else return false
        this._show(0)
        return true
    }
    /** a building given up: not finished, what it cost comes back (building-rule 5) */
    giveUp(id: number) { const b = this.world.buildings.get(id); if (!b || b.type === 'hall') return; this._mine = true; this.world.obey(b.done ? {c: 'delete', p: 0, ids: [id]} : {c: 'cancel', p: 0, building: id, index: -1}); this.state.pickedHouse = null; this._show(0) }
    /** what a building can teach now, those already learned left out; the way to the next age first */
    lessons(id: number): Lesson[] {
        const w = this.world, b = w.buildings.get(id), p = w.players[0]
        if (!b?.done) return []
        return (w.numbers.BUILDINGS[b.type].techs ?? []).flatMap(t => {
            const d = w.numbers.TECHS[t], item = TECH_OF[t], age = t.startsWith('age')
            if (p.techs[t] || !this._has(item) || !this._on(age ? 'advancing-rule' : 'research-rule') || age && Number(t.slice(3)) !== p.age + 1) return []
            const at = [...w.buildings.values()].flatMap(o => o.queue).find(j => j.id === t), short = RESOURCES.filter(r => (d.cost[r] ?? 0) > p.res[r] + 1e-6), first = d.needs && !p.techs[d.needs] ? TECH_OF[d.needs].replace(/-/g, ' ') : null
            const no = at ? 'It is under way' : age && this.state.next && this.state.next.have < this.state.next.needs ? `Needs ${this.state.next.needs} of: ${this.state.next.missing.join(', ') || 'what is still in scratch'}` : !age && this._on('advancing-rule') && d.age > p.age ? `It comes with the ${AGES[d.age]} age` : first ? `After the ${first}`
                : short.length ? `Not enough ${short.join(' and ')}` : b.queue.length >= 5 ? 'Enough is waiting already' : null
            return [{id: t, item, cost: d.cost, no, going: at ? at.t / at.total : null}]
        }).sort((x, y) => Number(y.id.startsWith('age')) - Number(x.id.startsWith('age')))
    }
    /** research-rule 1, advancing-rule 2: paid at once, then it takes its time */
    learn(id: number, tech: TechId) { const l = this.lessons(id).find(o => o.id === tech); if (!l || l.no) { if (l?.no) this.say(l.no); return } this.world.obey({c: 'research', p: 0, building: id, tech}); this._show(0) }
    /** taken back: it is paid back */
    forget(tech: TechId) { for (const b of this.world.buildings.values()) { const k = b.queue.findIndex(j => j.id === tech); if (k >= 0) this.world.obey({c: 'cancel', p: 0, building: b.id, index: k}) } this._show(0) }

    /** trading-rule 1: a hundred of it for ore, or ore for a hundred of it */
    trade(what: 'food' | 'wood' | 'stone', buy: boolean) { if (!this._on('trading-rule')) { this.say('The Trading rule is in scratch.'); return } this.world.obey({c: 'trade', p: 0, res: what, buy}); this._show(0) }

    // ── what goes on by itself
    step(dt: number) {
        dt = Math.min(0.1, dt)
        // (a game that is over stands still, its clock too)
        if (!this.state.over) this._left += dt
        const w = this.world
        w.options.revealMap = !this._on('sight-rule') || !!this._known
        while (this._left >= DT - 1e-9) {
            this._left = Math.max(0, this._left - DT)
            w.step()
            for (const e of w.events.splice(0)) { this._heard(e); this.heard(e, v => v - this._half) }
            this.state.fallen = this.state.fallen.filter(f => w.time - f.hitAt < 5)
        }
        this._lacks()
        this._show(dt)
    }
    private _placeOf(id: number): [number, number] | [] { const b = this.world.buildings.get(id); return b ? [b.x - this._half, b.z - this._half] : [] }
    private _heard(e: GameEvent) {
        if (e.e === 'trained' && e.owner === 0) this.tell(`A new ${KIND_OF(e.type).replace(/-/g, ' ')} has come out${isSoldier(KIND_OF(e.type)) ? '' : ' of the town centre'}.`, 'quiet')
        else if (e.e === 'death') {
            const w = this.world, h = this._half, x = e.x - h, z = e.z - h, was = this._people.get(e.id) ?? {angle: e.angle, gone: 0}
            if (e.owner === 0 || w.players[0].visible[Math.floor(e.z / TILE) * w.map.w + Math.floor(e.x / TILE)]) this.state.fallen.push({id: e.id, kind: KIND_OF(e.type), job: null, at: null, idle: false, carrying: null, work: null, why: '', since: 0, health: 0, foe: e.owner !== 0, owner: e.owner, colour: this.colourOf(e.owner), age: w.players[e.owner].age, doing: 'stand', ...was, x, z, hitAt: w.time})
        } else if (e.e === 'attacked' && e.owner === 0) { this.state.alarm = {x: e.x - this._half, z: e.z - this._half, at: this.world.time}; this.tell('We are under attack!', 'alert', e.x - this._half, e.z - this._half) } else if (e.e === 'outlaws') this.tell(e.n ? 'Outlaws are coming!' : 'Outlaws seen in the wilds.', 'alert', e.n ? e.x - this._half : undefined, e.n ? e.z - this._half : undefined)
        else if (e.e === 'destroyed' && e.owner === 0 && this.world.players[0].alive) {
            if (!this._mine) this.tell(`The ${this.nameOf(e.type)} has fallen.`, 'alert', e.x - this._half, e.z - this._half)
            this._mine = false
        // (who finds work by himself is not reported: it was a message every few seconds)
        } else if (e.e === 'none' && this._mineIs(e.id) && !this._on('wandering-rule')) this.tell(`There is no more ${e.res} near.`)
        else if (e.e === 'built' && !e.owner) this.tell(`The ${this.nameOf(e.type)} is finished.`, 'good', ...this._placeOf(e.id))
        else if (e.e === 'victory' || e.e === 'defeated' && e.owner === 0) { if (!this.state.over) { const won = e.e === 'victory' && e.owner === 0; this.state.over = {won, how: this._yielded ? 'resigned' : e.e === 'victory' ? e.how : 'conquest', at: this.world.time}; this.tell(won ? 'You have won.' : 'Your town has fallen.') } } else if (e.e === 'defeated') this.tell(`${this.world.players[e.owner].name} has fallen.`)
        else if (e.e === 'resigned' && e.owner) this.tell(`${this.world.players[e.owner].name} gives up.`)
        else if (e.e === 'lit') {
            const [x, z] = this._placeOf(e.id), peace = !!this.world.options.peace
            if (!e.owner && x !== undefined && z !== undefined) this.state.feast = {x, z, at: this.world.time}
            this.tell(e.owner ? `${this.world.players[e.owner].name} has lit a spire!` : peace ? 'The lantern spire burns: the town celebrates!' : 'Your spire is lit.', e.owner ? 'alert' : 'good', ...this._placeOf(e.id))
        } else if (e.e === 'age' && e.owner) this.tell(`${this.world.players[e.owner].name} has reached the ${AGES[e.age]} age.`)
        else if (e.e === 'age') { this._agedAt = this.world.time; this.tell(`The ${AGES[e.age]} age has begun.`, 'good') } else if (e.e === 'researched' && !e.owner) this.tell(`Learned: ${TECH_OF[e.tech].replace(/-technology$/, '').replace(/-/g, ' ')}.`, 'good')
        else if (e.e === 'fallow' && !e.owner && this.world.time - this._fallow > 90 && (this._fallow = this.world.time)) this.tell('A field is empty: not enough wood to sow.')
        else if (e.e === 'blocked' && this._mineIs(e.id)) this.tell('There is no way there.')
        else if (e.e === 'full' && this._mineIs(e.id)) this.tell(this._hall ? 'Their hands are full, and they do not know where to bring it: the Delivery rule is in scratch.' : 'Hands full: no town centre.')
    }
    private _fallow = -999
    private _lack = 60
    /** stone or ore runs out and none is known: said, with what helps, every few minutes */
    private _lacks() {
        const s = this.state, w = this.world
        if (w.time < this._lack || s.over || !this._hall) return
        this._lack = w.time + 20
        for (const r of ['stone', 'ore'] as const) if (s.stock[r] < 60 && !s.sources.some(o => o.what === r && o.left > 0 && this.seen(o.x, o.z))) {
            this.tell(`No ${r} is known: explore${s.houses.some(h => h.type === 'market' && h.done) ? ', or trade at the market' : ', or build a market'}.`)
            this._lack = w.time + 240
            return
        }
    }
    private _mineIs(id: number) { return this.world.units.get(id)?.owner === 0 }
    private _yielded = false
    /** the colour of a player (null: one's own, by the table) */
    /** whether the player has seen this place ever */
    seenAt(x: number, z: number): boolean { const w = this.world, h = this._half; return !!w.players[0].explored[Math.floor((z + h) / TILE) * w.map.w + Math.floor((x + h) / TILE)] }
    /** what a building put there now would look like, all of it standing */
    looksOf(type: BuildingType, owner = 0): Record<string, number> { return this.world.grammarParams({type, owner, hp: 1, maxHp: 1, done: true, builtAt: this.world.time, level: 0, stone: 0, food: type === 'farm' ? 1e9 : 0, ripen: 0.6, links: [0, 0, 0, 0]} as unknown as Building) }
    /** somebody who is not in the game yet, as they would be */
    likeness(kind: Kind, owner: number, id: number): Person { return {id, kind, x: 0, z: 0, angle: 0, doing: 'stand', gone: 0, job: null, at: null, idle: false, health: 1, hitAt: -99, since: 0, foe: owner !== 0, owner, colour: this.colourOf(owner), age: this.world.players[owner]?.age ?? 0, carrying: null, work: null, why: ''} }
    colourOf(owner: number): string | null { return owner === 0 ? null : this._begun.rivals?.[owner - 1]?.colour ?? WILD }
    /** given up: the game is over */
    /** a won game goes on, in peace */
    playOn() {
        if (!this.state.over?.won) return
        const w = this.world
        w.winnerTeam = w.winner = null
        w.options.peace = true
        w.options.lanternTime = Infinity
        this.state.over = null
    }
    resign() { if (this.state.over || !this.state.rivals.length) return; this._yielded = true; this.world.obey({c: 'resign', p: 0}); for (const e of this.world.events.splice(0)) this._heard(e); this._yielded = false; this._show(0) }
    private _houseOf(u: Unit) { const t = u.order?.target; return t !== undefined && this.world.buildings.has(t) ? t : null }
    private _houses() {
        const w = this.world, h = this._half, s = this.state, q = (r: 'food' | 'wood' | 'stone') => ({buy: w.tradeQuote(0, r, true), sell: w.tradeQuote(0, r, false)})
        const hall = this._hall, since = w.time - this._agedAt
        const house = (b: Building): House => {
            const stand = this._stands.get(b.tx + ',' + b.tz), stands = stand?.type === b.type && (stand.owner ?? 0) === b.owner && b.builtAt <= 0, looks = stands ? null : w.grammarParams(b)
            // (advancing-rule 3: a new age goes through the town from the town hall outwards)
            if (looks && looks.Age > 0 && b.owner === 0 && hall && since < Math.hypot(b.x - hall.x, b.z - hall.z) * 0.14) looks.Age--
            return {
                owner: b.owner, colour: this.colourOf(b.owner), id: b.id, item: stands && b.type === 'house' ? 'cottage-plot' : ITEM_OF[b.type], type: b.type, x: b.x - h, z: b.z - h, wide: b.w * TILE, deep: b.h * TILE, rot: b.rot, progress: b.done ? 1 : b.progress, health: b.hp / b.maxHp, done: b.done,
                looks, name: b.name, seed: b.seed, food: Math.ceil(b.food), workers: b.type === 'farm' ? w.farmers(b) : 0, hitAt: b.hitAt, inside: b.garrison.length, holds: w.capacity(b), hp: Math.ceil(b.hp), most: b.maxHp, rally: b.rally ? {x: b.rally.x - h, z: b.rally.z - h} : null,
            }
        }
        s.houses = []
        // (of the others what one has seen, as it was when one last saw it)
        const sees = w.players[0].visible, seen = (x: number, z: number, wide: number, deep: number) => { for (let j = z; j < z + deep; j++) for (let i = x; i < x + wide; i++) if (sees[j * w.map.w + i]) return true; return false }
        for (const b of w.buildings.values()) if (b.owner === 0) s.houses.push(house(b)); else if (seen(b.tx, b.tz, b.w, b.h)) this._theirs.set(b.id, house(b))
        for (const [id, o] of this._theirs) if (!w.buildings.has(id) && (!w.players[o.owner].alive || seen(Math.round((o.x + h - o.wide / 2) / TILE), Math.round((o.z + h - o.deep / 2) / TILE), Math.round(o.wide / TILE), Math.round(o.deep / TILE)))) this._theirs.delete(id)
        s.theirs = [...this._theirs.values()]
        s.rivals = w.players.filter(p => p.id && !p.neutral).map(p => ({id: p.id, name: p.name, people: PEOPLES.find(q_ => FOLK_OF[q_] === p.folk)!, colour: this.colourOf(p.id)!, alive: p.alive, age: p.age, score: w.score(p.id)}))
        const mine = w.players[0], spire = w.options.peace ? undefined : [...w.buildings.values()].find(b => b.type === 'monument' && b.litAt !== undefined)
        s.homeless = !w.options.peace && this._on('winning-rule') && mine.hallLostAt !== undefined && mine.alive ? Math.max(0, w.hallGrace - (w.time - mine.hallLostAt)) : null
        // (winning-rule 4: a peaceful town has no end)
        w.options.lanternTime = w.options.peace ? Infinity : this._num('winning-rule', 'spire') * 60
        s.lit = spire ? {owner: spire.owner, left: Math.max(0, w.options.lanternTime! - (w.time - spire.litAt!))} : null
        if (s.pickedHouses.some(id => !w.buildings.has(id))) { s.pickedHouses = s.pickedHouses.filter(id => w.buildings.has(id)); s.pickedHouse = s.pickedHouses[0] ?? null; s.townPicked &&= s.pickedHouse !== null }
        const on = this._on('advancing-rule') ? w.ageStatus(0) : null
        s.age = w.players[0].age
        s.next = on && this._has(TECH_OF[on.tech]) ? {id: on.tech, item: TECH_OF[on.tech], needs: on.need, have: on.have, missing: on.missing.filter(t => BUILT.includes(t) && this._has(ITEM_OF[t])).map(t => this.nameOf(t))} : null
        s.room = this._on('housing-rule') ? w.players[0].popCap : null
        s.prices = {food: q('food'), wood: q('wood'), stone: q('stone')}
    }
    private _byId = new Map<number, Source>()
    /** what the page reads, as it is `_left` seconds after the last step of the rules */
    private _show(dt: number) {
        const w = this.world, h = this._half, s = this.state, a = this._left / DT, whole = (v: number) => Math.floor(v + 1e-6), res = w.players[0].res
        s.time = w.time + this._left
        s.stock = {food: whole(res.food), wood: whole(res.wood), stone: whole(res.stone), ore: whole(res.ore)}
        if (this._byId.size !== s.sources.length || s.sources.length && [s.sources[0], s.sources[s.sources.length - 1]].some(o => this._byId.get(o.id) !== o)) this._byId = new Map(s.sources.map(o => [o.id, o]))
        for (const o of s.sources) {
            const n = w.nodes.get(o.id)
            o.left = n ? Math.ceil(n.amount - 1e-6) : 0
            if (n?.type === 'deer') { o.moves = Math.hypot(n.x - n.px, n.z - n.pz) > 1e-4; o.x = n.px + (n.x - n.px) * a - h; o.z = n.pz + (n.z - n.pz) * a - h; o.angle = n.angle; o.alive = n.alive }
        }
        const people: Person[] = [], foes: Person[] = [], sees = w.players[0].visible
        for (const u of w.units.values()) {
            const foe = u.owner !== 0
            if (foe && !sees[Math.floor(u.z / TILE) * w.map.w + Math.floor(u.x / TILE)]) { this._people.delete(u.id); continue }
            const x = u.px + (u.x - u.px) * a - h, z = u.pz + (u.z - u.pz) * a - h
            let p = this._people.get(u.id)
            if (!p) this._people.set(u.id, p = {id: u.id, kind: KIND_OF(u.type), x, z, angle: u.angle, doing: 'stand', gone: 0, job: null, at: null, idle: true, health: 1, hitAt: -99, since: 0, foe, owner: u.owner, colour: this.colourOf(u.owner), age: 0, carrying: null, work: null, why: ''})
            p.gone += Math.hypot(x - p.x, z - p.z)
            p.x = x
            p.z = z
            // (they turn round, not at once)
            const by = Math.atan2(Math.sin(u.angle - p.angle), Math.cos(u.angle - p.angle))
            p.angle += Math.max(-dt * 7, Math.min(dt * 7, by))
            const o = u.order, to = o?.kind === 'gather' ? o : o?.kind === 'drop' && u.queue[0]?.kind === 'gather' ? u.queue[0] : null, source = to && this._byId.get(to.target!)
            p.doing = u.anim === 'walk' || u.anim === 'carry' ? 'walk' : u.anim === 'gather' ? 'gather' : u.anim === 'build' ? 'build' : u.anim === 'attack' ? u.type === 'folk' ? 'hunt' : 'fight' : 'stand'
            p.why = w.whyOf(u)
            p.job = source ? {source: source.id, what: source.what} : p.why.startsWith('sending-rule') ? 'stay' : null
            p.carrying = u.carry && whole(u.carryN) > 0 ? {what: u.carry, amount: whole(u.carryN)} : null
            // (looking round for work is not idle yet)
            p.idle = !o && u.why !== 'sending-rule.2' && u.why !== GARDENING && u.why !== 'wandering-rule.1' || !!o?.why?.startsWith('wandering')
            p.at = this._houseOf(u)
            p.health = u.hp / w.maxHp(u)
            p.hitAt = u.hitAt
            p.since = s.time - u.animAt
            p.age = w.players[u.owner].age
            if (u.inside !== undefined) { p.idle = false; p.why = 'sheltering-rule.2'; p.doing = 'stand' }
            p.work = p.doing === 'build' ? 'build' : p.doing === 'hunt' ? 'hunt' : p.doing === 'gather' && u.gatherType ? TOOL_OF[u.gatherType] ?? null : null
            if (foe) foes.push(p); else people.push(p)
        }
        if (people.length + foes.length < this._people.size) for (const id of [...this._people.keys()]) if (!w.units.has(id)) this._people.delete(id)
        s.people = people
        s.foes = foes
        s.flying = w.projectiles.map(q => { const k = this._left / Math.max(DT, q.flight), dx = (q.tx - q.sx) / q.flight, dz = (q.tz - q.sz) / q.flight, high = q.kind === 'stone' ? 6 : 2.2; return {kind: q.kind, x: q.x - h + dx * this._left, y: q.y, z: q.z - h + dz * this._left, dx, dz, dy: (q.ty - q.sy) / q.flight + Math.cos((q.t / q.flight + k) * Math.PI) * Math.PI * high} })
        if (s.picked.some(id => !w.units.has(id))) s.picked = s.picked.filter(id => w.units.has(id))
        this._houses()
        const waiting = (o: Building) => o.queue.filter(j => j.kind === 'unit').map(j => ({kind: KIND_OF(j.id), left: Math.max(0, j.total - j.t), of: j.total}))
        const b = this._hall, of = b && b.builtAt <= 0 && this._stands.get(b.tx + ',' + b.tz)
        s.town = b && !of ? {x: b.x - h, z: b.z - h, wide: b.w * TILE, deep: b.h * TILE, turn: 0, queue: waiting(b)} : b && of ? {
            x: (of.house.x0 + of.house.x1) / 2, z: (of.house.z0 + of.house.z1) / 2, wide: of.house.x1 - of.house.x0, deep: of.house.z1 - of.house.z0, turn: of.turn,
            queue: waiting(b),
        } : null
        const picked = s.pickedHouse === null ? undefined : w.buildings.get(s.pickedHouse)
        s.queue = picked ? waiting(picked) : []
    }
}
