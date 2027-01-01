// The simulation of a match: players, units, buildings, resources and projectiles on a tile grid, stepped at a fixed
// TICK_RATE. Plain TypeScript (no three.js, no DOM): the page, the AI and the tests drive it through `command` and
// `step`, and read its state and its `events`. Deterministic for its options (a seeded RNG, entities in id order).

import type {Tuning} from './ai.js'
import {
    type BuildingType, type Cost, DT, type FolkId, NODE_RES, type NodeType, NUMBERS, type Numbers, type Res, RESOURCES, type Target, type TechId, TEAM_COLOURS,
    TICK_RATE, TILE, type UnitType,
} from './defs.js'
import {flatten, type GameMap, generateMap, Ground, heightAt, type MapKind} from './map.js'
import {BLOCK_BUILDING, BLOCK_NODE, BLOCK_TERRAIN, PathGrid} from './path.js'
import {Rng} from './rng.js'

export type AiLevel = 'easy' | 'normal' | 'hard'
export type Victory = 'conquest' | 'lantern'

export interface PlayerOptions {name: string, folk: FolkId, ai?: AiLevel | null, colour?: number, team?: number}
export interface GameOptions {
    seed: number
    size: number
    kind?: MapKind
    players: PlayerOptions[]
    victory?: Victory
    /** seconds a lit Lantern Spire must stand (default 480) */
    lanternTime?: number
    /** everyone starts with this much more (a quick test) */
    bonusResources?: number
    revealMap?: boolean
    /** outlaw bands that raid the settlements from the wilds (default on) */
    outlaws?: boolean
    /** squares one walks on to a tile's side (default 1: the tiles themselves); 2 lets one through a gate in a fence */
    walk?: number
    /** a town without an end: nobody wins or is beaten */
    peace?: boolean
}

/** a box on the ground (metres) */
export interface Box {x0: number, z0: number, x1: number, z1: number}
/** How a page's own buildings stand on their ground */
export interface Shapes {
    /** what of a building's lot one cannot walk through (its house, its fence); without it: all of the lot */
    solid?(b: Building): Box[] | undefined
    /** its house: what one builds at, and delivers to; without it: all of the lot */
    house?(b: Building): Box
    /** where those it trains come out; without it: beside the lot */
    door?(b: Building): [x: number, z: number]
    /** ground nobody walks on that is no building: water, what stands about */
    shut?(x: number, z: number): boolean
}
/**
 * The rules as items (items/items.json), each switched on by itself, and what people do that nobody has told anything.
 * With it whatever one does says which step of which rule it is from (`World.whyOf`). The older game has none of this.
 */
export interface Life {
    /** a rule counts (it is out of scratch); else it does nothing */
    on(rule: string): boolean
    /** a number of a rule's settings */
    num(rule: string, key: string): number
    /** where villagers stroll, and the scout's round */
    yard: {x: number, z: number}
    round: [x: number, z: number][]
}

/** What a page plays by instead of the older game's. Not in a saved game: whoever loads one hands it in again */
export interface Own {
    numbers?: Numbers
    shapes?: Shapes
    /** its map (it is changed: a building levels its ground), instead of one made from the seed */
    map?: GameMap
    life?: Life
    /** how its computer players play, over their own ways (sim/ai.ts) */
    tuning?: Partial<Record<AiLevel, Partial<Tuning>>>
}

export interface Stats {
    gathered: Record<Res, number>, trained: number, lost: number, killed: number, built: number, razed: number, techs: number
    /** every 30 s: game time, population, military, villagers, the score */
    history: {t: number, pop: number, mil: number, vil: number, score: number}[]
}

export interface Player {
    id: number
    name: string
    folk: FolkId
    colour: number
    team: number
    ai: AiLevel | null
    res: Record<Res, number>
    age: number
    techs: Partial<Record<TechId, true>>
    pop: number
    popCap: number
    alive: boolean
    defeatedAt?: number
    /** game time the last Hearthhall fell (a new one must rise within 120 s) */
    hallLostAt?: number
    explored: Uint8Array
    visible: Uint8Array
    stats: Stats
    /** 0..1 in quarters: the stockpile and income (the grammars' Wealth) */
    wealth: number
    /** income of the last minute */
    income: number
    lastAttacked: number
    lastAttackAt?: [number, number]
    /** reseed fields by themselves when they run out */
    autoReseed: boolean
    /** the outlaws of the wilds: no town, not in the running, everyone's enemy */
    neutral?: boolean
}

export type OrderKind = 'move' | 'gather' | 'build' | 'attack' | 'drop' | 'garrison'
export interface Order {
    kind: OrderKind
    x?: number
    z?: number
    target?: number
    /** a move that fights what it meets */
    attackMove?: boolean
    /** the step of the rule it is from (`Life`), and how long one stays when it is done */
    why?: string
    stay?: number
    /** a group's pace (m/s): an attack-move keeps the group together at its slowest's speed */
    pace?: number
}

export type Anim = 'idle' | 'walk' | 'attack' | 'gather' | 'build' | 'carry' | 'die'
export interface Unit {
    id: number
    kind: 'unit'
    type: UnitType
    owner: number
    x: number
    z: number
    /** the position at the tick before (the page draws between them) */
    px: number
    pz: number
    angle: number
    hp: number
    order: Order | null
    queue: Order[]
    /** waypoints (metres, x z pairs) of the current walk */
    path: number[] | null
    pathI: number
    /** the order's goal changed or the walk got stuck: a new path is wanted */
    wantPath: boolean
    carry: Res | null
    carryN: number
    /** what the villager gathered last (to go on with it) */
    gatherType: NodeType | 'farm' | null
    cooldown: number
    anim: Anim
    /** game time the animation started */
    animAt: number
    /** progress checks against getting stuck */
    stuckT: number
    stuckX: number
    stuckZ: number
    stuckN: number
    idleSince: number
    /** time of the last hit taken (the health bar shows) */
    hitAt: number
    /** formation slot offset of a group move (m) */
    slot?: [number, number]
    /** the building it shelters in */
    inside?: number
    /** what it was doing before it went in (it goes back to it when it comes out) */
    resume?: Order
    // with `Life`, while nobody has told it anything: the step it is at, until when, the work it acts out, the point of its round
    why?: string
    until?: number
    turn?: number
    /** an outlaw's: where it goes home to, and when */
    leaves?: [x: number, z: number, at: number]
    /** on its way out of a place shut in by trees */
    squeezes?: boolean
}

export interface Job {kind: 'unit' | 'tech', id: string, t: number, total: number}
export interface Building {
    id: number
    /** its own numbers over the game's: Age, Level, Wealth … (the sandbox) */
    look?: Record<string, number>
    /** what it is called (a town, by its hall) */
    name?: string
    kind: 'building'
    type: BuildingType
    owner: number
    tx: number
    tz: number
    /** footprint in tiles after its turn */
    w: number
    h: number
    /** quarter turns (0..3) */
    rot: number
    x: number
    z: number
    /** the ground level it stands on */
    y: number
    hp: number
    maxHp: number
    done: boolean
    progress: number
    queue: Job[]
    rally: {x: number, z: number, target?: number} | null
    /** the grammar's parameters the game drives */
    level: number
    stone: number
    seed: number
    builtAt: number
    hitAt: number
    cooldown: number
    // a field
    food: number
    ripen: number
    // a wall: its neighbours (N E S W)
    links: [number, number, number, number]
    // the spire
    litAt?: number
    /** the units sheltering inside */
    garrison: number[]
    /** a drawn field: the tiles it covers (in its bounds), and its outline (world metres, counter-clockwise) */
    cells?: number[]
    outline?: [number, number][]
    /** what its foundation cost (refunded if it is taken down before any work on it) */
    paid?: Cost
}

export interface ResourceNode {
    id: number
    kind: 'node'
    type: NodeType
    x: number
    z: number
    tx: number
    tz: number
    amount: number
    max: number
    variant: number
    /** a deer that still runs (gatherers hunt it first); a tree that stands (felled at its first cut) */
    alive: boolean
    /** how wide it is (metres), where it stands anywhere; without it: its tile */
    wide?: number
    /** with `Life`: somebody could not get to it: until when nobody else tries by themselves */
    noWay?: number
    homeX: number
    homeZ: number
    px: number
    pz: number
    angle: number
}

export interface Projectile {
    id: number
    kind: 'arrow' | 'stone'
    owner: number
    from: number
    x: number
    z: number
    y: number
    sx: number
    sz: number
    sy: number
    tx: number
    tz: number
    ty: number
    target: number
    t: number
    flight: number
    damage: number
    dkind: 'melee' | 'pierce'
    bonus: Partial<Record<Target, number>>
    splash: number
}

export type Entity = Unit | Building | ResourceNode
export type GameEvent =
    | {e: 'hit', id: number, by: number, x: number, z: number, amount: number, building?: boolean}
    | {e: 'death', id: number, type: UnitType, owner: number, x: number, z: number, angle: number}
    | {e: 'destroyed', id: number, type: BuildingType, owner: number, x: number, z: number}
    | {e: 'placed', id: number, type: BuildingType, owner: number}
    | {e: 'built', id: number, type: BuildingType, owner: number}
    | {e: 'trained', id: number, type: UnitType, owner: number}
    | {e: 'researched', tech: TechId, owner: number, building: number}
    | {e: 'age', owner: number, age: number}
    | {e: 'attacked', owner: number, x: number, z: number}
    | {e: 'shoot', id: number, kind: 'arrow' | 'stone', owner: number}
    | {e: 'swing', id: number, owner: number, target: number}
    | {e: 'work', id: number, what: NodeType | 'farm' | 'build' | 'repair', x: number, z: number}
    | {e: 'fell', id: number}
    | {e: 'hunt', id: number}
    | {e: 'depleted', id: number, type: NodeType}
    /** with `Life`: no more of it near; nowhere to bring it; no way there */
    | {e: 'none', id: number, res: Res}
    | {e: 'full', id: number, res: Res}
    | {e: 'blocked', id: number}
    | {e: 'drop', id: number, res: Res, amount: number, owner: number}
    | {e: 'reseed', id: number, owner: number}
    | {e: 'fallow', id: number, owner: number}
    | {e: 'housing', owner: number}
    | {e: 'lit', id: number, owner: number}
    | {e: 'defeated', owner: number}
    | {e: 'resigned', owner: number}
    | {e: 'victory', owner: number, team: number, how: Victory | 'conquest'}
    | {e: 'trade', owner: number, res: Res, buy: boolean}
    | {e: 'level', id: number}
    | {e: 'outlaws', x: number, z: number, n: number}
    | {e: 'impact', x: number, z: number, kind: 'arrow' | 'stone'}

export type Command =
    | {c: 'move', p: number, ids: number[], x: number, z: number, queue?: boolean, attack?: boolean}
    | {c: 'smart', p: number, ids: number[], x: number, z: number, target?: number, queue?: boolean}
    | {c: 'gather', p: number, ids: number[], target: number, queue?: boolean}
    | {c: 'attack', p: number, ids: number[], target: number, queue?: boolean}
    | {c: 'build', p: number, ids: number[], type: BuildingType, tx: number, tz: number, rot?: number, queue?: boolean, /** which of its kind's looks */ seed?: number}
    | {c: 'wall', p: number, ids: number[], from: [number, number], to: [number, number], queue?: boolean, path?: [number, number][]}
    /** a drawn lot: a field on the tiles of a drawn island (its outline the field's), or a house on the largest rectangle in them */
    | {c: 'lot', p: number, ids: number[], type: 'farm' | 'house', cells: number[], outline?: [number, number][], queue?: boolean}
    | {c: 'help', p: number, ids: number[], target: number, queue?: boolean}
    | {c: 'train', p: number, building: number, unit: UnitType, n?: number}
    | {c: 'research', p: number, building: number, tech: TechId}
    | {c: 'cancel', p: number, building: number, index: number}
    | {c: 'rally', p: number, building: number, x: number, z: number, target?: number}
    | {c: 'stop', p: number, ids: number[]}
    | {c: 'delete', p: number, ids: number[]}
    | {c: 'trade', p: number, res: Res, buy: boolean}
    | {c: 'reseed', p: number, building: number}
    | {c: 'autoReseed', p: number, on: boolean}
    | {c: 'garrison', p: number, ids: number[], target: number}
    | {c: 'ungarrison', p: number, building: number}
    | {c: 'horn', p: number, on: boolean}
    /** a player yields the match (out at once; the computer does when it is hopelessly behind) */
    | {c: 'resign', p: number}

/** why somebody stands in a garden (the newer game: items/gardens.ts) */
export const GARDENING = 'garden-rule.6'
/** The result of a placement check: whether it fits, and why not */
export interface PlaceCheck {ok: boolean, reason?: string, tiles?: [number, number, number, number]}

/** A drawn item's check: whether it can go there, why not, what it costs; a house's rectangle (tx, tz, w, h) */
/** World.ageStatus: the way to the next age */
export interface AgeStatus {
    next: number
    tech: TechId
    cost: Cost
    /** the resources short of the cost */
    short: {res: Res, need: number, have: number}[]
    have: number
    need: number
    /** the counting types standing, and those not */
    types: BuildingType[]
    missing: BuildingType[]
    /** the hall that leads the way (the one researching it, else the least busy) */
    hall?: number
    queued: boolean
    /** how far, when queued (0..1) */
    progress: number
    ready: boolean
}

export interface DrawCheck {ok: boolean, reason?: string, cost: Cost, tiles: number, rect?: [number, number, number, number]}

/** The drawn lots' sizes, in tiles: a field's area and the side of its bounds (its grammar's 9–24 m), a house's rectangle */
export const DRAWN = {
    farm: {min: 16, max: 100, side: [5, 12] as [number, number]},
    house: {min: 16, max: 64, side: [4, 10] as [number, number]},
    wall: {max: 60},
    /** a player's territory: within this many tiles of its buildings (a hall's: further) */
    reach: 9, hallReach: 16,
}

/** The largest rectangle of tiles in a set (the maximal-rectangle scan over histograms, rows of the set's bounds) */
export function largestRect(cells: number[], mapW: number): [number, number, number, number] | undefined {
    if (!cells.length) return undefined
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const i of cells) { const x = i % mapW, z = (i - x) / mapW; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
    const W = x1 - x0 + 1, set = new Set(cells), hgt = new Array<number>(W).fill(0)
    let best: [number, number, number, number] | undefined, area = 0, room = 0
    for (let z = z0; z <= z1; z++) {
        for (let x = 0; x < W; x++) hgt[x] = set.has(z * mapW + x0 + x) ? hgt[x] + 1 : 0
        // the largest rectangle under the histogram (a stack of rising bars)
        const st: number[] = []
        for (let x = 0; x <= W; x++) {
            const hh = x < W ? hgt[x] : 0
            while (st.length && hgt[st[st.length - 1]] >= hh) {
                const top = st.pop()!, h0 = hgt[top], left = st.length ? st[st.length - 1] + 1 : 0, w = x - left
                // (a lot no longer than twice its width: a house's yard, not a lane)
                const ww = Math.min(w, h0 * 2), zz = Math.min(h0, w * 2)
                // (an equal one with more room round it: centred in the room)
                if (ww * zz > area || (ww * zz === area && w * h0 > room)) { area = ww * zz; room = w * h0; best = [x0 + left + Math.floor((w - ww) / 2), z - h0 + 1 + Math.floor((h0 - zz) / 2), ww, zz] }
            }
            st.push(x)
        }
    }
    return best
}

const SPATIAL = 8
const LANTERN_TIME = 480
const HALL_GRACE = 120

/** A number's quarter (0, 0.25, …, 1) */
const quarter = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 4) / 4

export class World {
    readonly options: GameOptions
    map: GameMap
    grid: PathGrid
    rng: Rng
    tick = 0
    time = 0
    nextId = 1
    players: Player[] = []
    entities = new Map<number, Entity>()
    units = new Map<number, Unit>()
    buildings = new Map<number, Building>()
    nodes = new Map<number, ResourceNode>()
    projectiles: Projectile[] = []
    /** the building on each tile (its id), 0 for none: walls, fields and gates too */
    occupied: Int32Array
    /** the resource node on each tile (its id), 0 for none */
    nodeAt: Int32Array
    /** flattened footprints, in order (a saved game makes the same ground again) */
    flattens: [number, number, number, number, number, number][] = []
    /** the market's prices in ore per 100 */
    prices: Record<'food' | 'wood' | 'stone', number> = {food: 100, wood: 100, stone: 100}
    events: GameEvent[] = []
    winner: number | null = null
    winnerTeam: number | null = null
    private _pending: Command[] = []
    private _spatial = new Map<number, Unit[]>()
    /** villagers gathering each target (counted once a tick) */
    private _gatherers = new Map<number, number>()
    /** villagers at work on each foundation or repair (counted once a tick) */
    private _building = new Map<number, number>()
    /** AI controllers, by player (set by the AI module: ai.ts) */
    ais: {player: number, think(world: World): void, state?: unknown}[] = []

    readonly numbers: Numbers
    readonly shapes: Shapes
    readonly life: Life | undefined
    readonly tuning: Own['tuning']
    /** what can be gathered stands anywhere, not a tile each */
    private _loose = false
    /** walking squares to a tile's side, and a square's own side (metres) */
    private _fine: number
    private _cell: number
    /** times as long as usual one looks for a way */
    private _far: number
    /** a land far larger than the others, with a sea and mountains */
    get large() { return this._far > 1 }
    /** squares looked at in this step */
    private _sought = 0

    constructor(options: GameOptions, skipSetup = false, own: Own = {}) {
        this.options = options
        this.numbers = own.numbers ?? NUMBERS
        this.shapes = own.shapes ?? {}
        this.life = own.life
        this.tuning = own.tuning
        this._fine = Math.max(1, Math.round(options.walk ?? 1))
        this._cell = TILE / this._fine
        // (a land far larger than the others: a way may be as much longer)
        this._far = options.size > 200 ? 3 : 1
        this.rng = new Rng(options.seed * 31 + 7)
        this.map = own.map ?? generateMap({size: options.size, players: options.players.length, seed: options.seed, kind: options.kind})
        this.grid = new PathGrid(this.map.w * this._fine, this.map.h * this._fine, this._cell)
        this.occupied = new Int32Array(this.map.w * this.map.h)
        this.nodeAt = new Int32Array(this.map.w * this.map.h)
        for (let i = 0; i < this.map.w * this.map.h; i++) {
            const g = this.map.ground[i]
            if (g === Ground.Water || g === Ground.Rock) this._block(i, BLOCK_TERRAIN)
        }
        if (this._far > 1) this._parts()
        if (this.shapes.shut) for (let z = 0, k = 0; z < this.grid.h; z++) for (let x = 0; x < this.grid.w; x++, k++) if (this.shapes.shut((x + 0.5) * this._cell, (z + 0.5) * this._cell)) this.grid.block[k] |= BLOCK_TERRAIN
        options.players.forEach((p, i) => this.players.push(this._newPlayer(i, p)))
        if (options.outlaws !== false && (options.players.length > 1 || own.life)) {
            const o = this._newPlayer(options.players.length, {name: 'Outlaws of the Fen', folk: 'fell', colour: 7, team: -1})
            o.neutral = true
            this.players.push(o)
        }
        if (!skipSetup) this._setup()
    }

    /** a land with a sea and mountains: which tiles hang together on foot (0: nobody walks there) */
    private _part: Int32Array | null = null
    private _parts() {
        const {w, h, ground} = this.map, part = this._part = new Int32Array(w * h), open = (i: number) => ground[i] !== Ground.Water && ground[i] !== Ground.Rock
        let n = 0
        for (let from = 0; from < part.length; from++) if (!part[from] && open(from)) {
            const l = [from]
            part[from] = ++n
            while (l.length) { const k = l.pop()!, x = k % w; for (const q of [x ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (q >= 0 && q < part.length && !part[q] && open(q)) { part[q] = n; l.push(q) } }
        }
    }
    /** the land was changed by hand (a pond was dug, a stream drawn): what each tile is now; those who walk go by it */
    relay(of: (tile: number, was: number) => number) {
        const {ground} = this.map, shut = (g: number) => g === Ground.Water || g === Ground.Rock
        let some = false
        for (let i = 0; i < ground.length; i++) {
            const g = of(i, ground[i]), was = ground[i]
            if (g === was) continue
            ground[i] = g
            if (shut(g) === shut(was)) continue
            some = true
            if (shut(g)) this._block(i, BLOCK_TERRAIN)
            else this._squares(i, k => { this.grid.block[k] &= ~BLOCK_TERRAIN; if (this.shapes.shut?.((k % this.grid.w + 0.5) * this._cell, (Math.floor(k / this.grid.w) + 0.5) * this._cell)) this.grid.block[k] |= BLOCK_TERRAIN })
        }
        if (some && this._part) this._parts()
    }
    /** where someone at a place gets to who is sent to another: there, or, over water or behind rock, the nearest place to it that can be walked to (metres) */
    reachable(fromX: number, fromZ: number, x: number, z: number): [number, number] {
        const part = this._part, {w, h} = this.map
        if (!part) return [x, z]
        const c = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v / TILE))), mine = part[c(fromZ, h) * w + c(fromX, w)], tx = c(x, w), tz = c(z, h)
        if (!mine || part[tz * w + tx] === mine) return [x, z]
        for (let r = 1, best: [number, number] | null = null, near = Infinity; r < w; r++) {
            for (let k = -r; k <= r; k++) for (const [a, b] of [[tx + k, tz - r], [tx + k, tz + r], [tx - r, tz + k], [tx + r, tz + k]]) {
                if (a < 0 || b < 0 || a >= w || b >= h || part[b * w + a] !== mine) continue
                const d = Math.hypot((a + 0.5) * TILE - x, (b + 0.5) * TILE - z)
                if (d < near) { near = d; best = [(a + 0.5) * TILE, (b + 0.5) * TILE] }
            }
            if (best) return best
        }
        return [x, z]
    }

    private _newPlayer(i: number, p: PlayerOptions): Player {
        const n = this.map.w * this.map.h
        const bonus = this.options.bonusResources ?? 0
        return {
            id: i, name: p.name, folk: p.folk, colour: p.colour ?? i, team: p.team ?? i, ai: p.ai ?? null,
            res: {food: this.numbers.START_RESOURCES.food + bonus, wood: this.numbers.START_RESOURCES.wood + bonus, stone: this.numbers.START_RESOURCES.stone + bonus, ore: this.numbers.START_RESOURCES.ore + bonus},
            age: 0, techs: {}, pop: 0, popCap: 0, alive: true, explored: new Uint8Array(n), visible: new Uint8Array(n),
            stats: {gathered: {food: 0, wood: 0, stone: 0, ore: 0}, trained: 0, lost: 0, killed: 0, built: 0, razed: 0, techs: 0, history: []},
            wealth: 0.25, income: 0, lastAttacked: -999, autoReseed: true,
        }
    }

    /** The starting town: a Hearthhall, three Folk and a Pathfinder for each player, and the map's resources */
    private _setup() {
        for (const n of this.map.nodes) this._addNode(n.type, n.x, n.z, n.tx, n.tz, n.amount, n.variant)
        this.players.forEach((p, i) => {
            if (p.neutral) return
            const st = this.map.starts[i]
            const hall = this.placeBuilding(p.id, 'hall', st.tx - 4, st.tz - 4, 0, true)!
            const spots: [number, number][] = [[-1.5, -6], [1.5, -6.5], [0, -7.5], [5, -7]]
            ;(['folk', 'folk', 'folk', 'pathfinder'] as UnitType[]).forEach((t, k) => {
                // in front of the hall (its −Z side), turned towards the map's centre
                const [ox, oz] = spots[k]
                this.spawnUnit(p.id, t, hall.x + ox, hall.z + oz - 4)
            })
            // what a player knows at the start: the land round its hall
            this._stamp(p.explored, hall.x, hall.z, 34)
        })
        this.updatePop()
        this.updateVision()
    }

    // ── Entities

    /** `wide`: it stands just there, so wide, however many share its tile */
    addNode(type: NodeType, x: number, z: number, amount: number, variant: number, wide?: number) { return this._addNode(type, x, z, Math.floor(x / TILE), Math.floor(z / TILE), amount, variant, wide) }
    private _addNode(type: NodeType, x: number, z: number, tx: number, tz: number, amount: number, variant: number, wide?: number): ResourceNode {
        const n: ResourceNode = {id: this.nextId++, kind: 'node', type, x, z, tx, tz, amount, max: this.numbers.NODE_AMOUNT[type], variant, alive: type === 'deer' || type === 'tree',
            homeX: x, homeZ: z, px: x, pz: z, angle: (variant / 64) * Math.PI * 2, ...wide === undefined ? {} : {wide}}
        this.insertNode(n)
        return n
    }

    // ── The ground one walks on: squares of the path grid, one or more to a tile

    /** the squares of a tile */
    private _squares(i: number, f: (k: number) => void) {
        const n = this._fine, x = i % this.map.w, z = (i - x) / this.map.w
        for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) f((z * n + b) * this.grid.w + x * n + a)
    }
    private _block(i: number, why: number) { this._squares(i, k => { this.grid.block[k] |= why }) }
    private _open(i: number, why: number) { this._squares(i, k => { this.grid.block[k] &= ~why; if (why === BLOCK_BUILDING) this.grid.gate[k] = -1 }) }
    /** A building closes its ground: what of it is solid, or all of its tiles */
    private _stand(b: Building, tiles: number[]) {
        const solid = this.shapes.solid?.(b), g = this.grid, c = this._cell
        if (!solid) {
            for (const i of tiles) this._squares(i, k => { g.block[k] |= BLOCK_BUILDING; if (b.type === 'gate') g.gate[k] = b.owner })
            return
        }
        // (never outside its own lot: taken down, it opens just that again)
        const x0 = b.tx * this._fine, z0 = b.tz * this._fine, x1 = (b.tx + b.w) * this._fine - 1, z1 = (b.tz + b.h) * this._fine - 1
        for (const o of solid) {
            for (let z = Math.max(z0, Math.floor(o.z0 / c)); z <= Math.min(z1, Math.ceil(o.z1 / c) - 1); z++) {
                for (let x = Math.max(x0, Math.floor(o.x0 / c)); x <= Math.min(x1, Math.ceil(o.x1 / c) - 1); x++) g.block[z * g.w + x] |= BLOCK_BUILDING
            }
        }
    }
    /** whether one of `owner` may stand at a place (metres) */
    private _free(x: number, z: number, owner = -1) { return this.grid.passable(Math.floor(x / this._cell), Math.floor(z / this._cell), owner) }
    /** the middle of the nearest square one may stand on, no further than so many tiles */
    private _nearestFree(x: number, z: number, owner: number, tiles: number): [number, number] | null {
        const t = this.grid.nearestPassable(Math.floor(x / this._cell), Math.floor(z / this._cell), owner, tiles * this._fine)
        return t && [(t[0] + 0.5) * this._cell, (t[1] + 0.5) * this._cell]
    }

    private _removeNode(n: ResourceNode) {
        this.entities.delete(n.id)
        this.nodes.delete(n.id)
        if (n.wide !== undefined) this._lay(n, true)
        else if (n.type !== 'deer') {
            const i = n.tz * this.map.w + n.tx
            if (this.nodeAt[i] === n.id) this.nodeAt[i] = 0
            this._open(i, BLOCK_NODE)
        }
        this.events.push({e: 'depleted', id: n.id, type: n.type})
    }

    spawnUnit(owner: number, type: UnitType, x: number, z: number): Unit {
        const def = this.numbers.UNITS[type]
        const u: Unit = {
            id: this.nextId++, kind: 'unit', type, owner, x, z, px: x, pz: z, angle: 0, hp: 0, order: null, queue: [], path: null, pathI: 0, wantPath: false,
            carry: null, carryN: 0, gatherType: null, cooldown: 0, anim: 'idle', animAt: this.time, stuckT: 0, stuckX: x, stuckZ: z, stuckN: 0,
            idleSince: this.time, hitAt: -99,
        }
        u.hp = this.maxHp(u)
        // out of anything solid
        const t = this._free(x, z, owner) ? null : this._nearestFree(x, z, owner, 20)
        if (t) {
            u.x = u.px = t[0]
            u.z = u.pz = t[1]
        }
        void def
        this.entities.set(u.id, u)
        this.units.set(u.id, u)
        return u
    }

    /** Out of the world, without a trace: nobody gains or loses by it (the sandbox) */
    takeAway(e: Unit | Building | ResourceNode) { if (e.kind === 'building') this._removeBuilding(e, false); else if (e.kind === 'node') this._removeNode(e); else { this.entities.delete(e.id); this.units.delete(e.id); this.updatePop() } }

    /** A building's footprint after a quarter turn (w, h in tiles) */
    footprint(type: BuildingType, rot = 0): [number, number] {
        const [w, h] = this.numbers.BUILDINGS[type].size
        return rot % 2 ? [h, w] : [w, h]
    }

    /** nobody has seen this tile, as the mist shows it (items/fog.ts): a hole of a few tiles in known land is known; the older game takes each tile as it is */
    private _unknown(p: Player, x: number, z: number): boolean {
        const m = this.map
        if (p.explored[z * m.w + x]) return false
        if (!this.life) return true
        let no = 0, all = 0
        for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const i = x + a, j = z + b; if (i < 0 || j < 0 || i >= m.w || j >= m.h) continue; all++; if (!p.explored[j * m.w + i]) no++ }
        return no / all > 0.4
    }
    /** Whether a building of `type` fits at (tx, tz) for `owner` */
    canPlace(owner: number, type: BuildingType, tx: number, tz: number, rot = 0, ignoreFog = false, size?: [number, number]): PlaceCheck {
        const [w, h] = size ?? this.footprint(type, rot)
        const m = this.map
        if (tx < 1 || tz < 1 || tx + w > m.w - 1 || tz + h > m.h - 1) return {ok: false, reason: 'Too close to the edge'}
        const p = this.players[owner]
        let lo = Infinity, hi = -Infinity
        for (let z = tz; z < tz + h; z++) for (let x = tx; x < tx + w; x++) {
            const i = z * m.w + x
            const g = m.ground[i]
            if (g === Ground.Water || g === Ground.Rock || g === Ground.Ford) return {ok: false, reason: g === Ground.Rock ? 'Too steep' : 'Water'}
            if (this.occupied[i] || this.nodeAt[i]) return {ok: false, reason: 'Something is in the way'}
            if (!ignoreFog && p && this._unknown(p, x, z)) return {ok: false, reason: 'Unexplored'}
        }
        const W = m.w + 1
        for (let z = tz; z <= tz + h; z++) for (let x = tx; x <= tx + w; x++) {
            const y = m.heights[z * W + x]
            lo = Math.min(lo, y); hi = Math.max(hi, y)
        }
        // (a farm shapes its own ground: the larger, the more)
        if (hi - lo > (w * h > 9 ? 3.2 + (type === 'house' ? Math.max(0, w + h - 16) * 0.24 : 0) : 2.2)) return {ok: false, reason: 'The ground is too uneven'}
        // deer stand anywhere; units are pushed out of a new foundation
        return {ok: true, tiles: [tx, tz, w, h]}
    }

    /** Places a building (a foundation, or done at once): flattens its ground, blocks its tiles; `anyway`: whatever the ground (what stands at the start) */
    placeBuilding(owner: number, type: BuildingType, tx: number, tz: number, rot = 0, done = false, size?: [number, number], cells?: number[], outline?: [number, number][], anyway = false): Building | null {
        if (!cells && !anyway) {
            const check = this.canPlace(owner, type, tx, tz, rot, true, size)
            if (!check.ok) return null
        }
        const def = this.numbers.BUILDINGS[type]
        const [w, h] = size ?? this.footprint(type, rot)
        const ring = type === 'wall' || type === 'gate' ? 0 : type === 'farm' ? 1 : 2
        const y = flatten(this.map, tx, tz, w, h, ring)
        this.flattens.push([tx, tz, w, h, y, ring])
        const b: Building = {
            id: this.nextId++, kind: 'building', type, owner, tx, tz, w, h, rot, x: (tx + w / 2) * TILE, z: (tz + h / 2) * TILE, y,
            hp: 0, maxHp: def.hp, done, progress: done ? 1 : 0, queue: [], rally: null, level: 0, stone: 0,
            seed: (this.rng.next() * 1e6) | 0, builtAt: this.time, hitAt: -99, cooldown: 0, food: 0, ripen: 0, links: [0, 0, 0, 0], garrison: [],
        }
        if (cells) { b.cells = cells.slice().sort((p, q) => p - q); b.outline = outline }
        b.maxHp = this.buildingMaxHp(b)
        b.hp = done ? b.maxHp : Math.max(1, b.maxHp * 0.1)
        // local stone: stone and ore outcrops within 14 tiles
        let stones = 0
        for (const n of this.nodes.values()) if ((n.type === 'stone' || n.type === 'ore') && Math.abs(n.tx - tx - w / 2) < 14 && Math.abs(n.tz - tz - h / 2) < 14) stones++
        b.stone = Math.min(1, stones / 8)
        if (type === 'farm') { b.food = this.farmFood(owner, b); b.ripen = done ? 1 : 0 }
        this.entities.set(b.id, b)
        this.buildings.set(b.id, b)
        const walk = type === 'farm'
        const tiles = b.cells ?? Array.from({length: w * h}, (_, k) => (tz + Math.floor(k / w)) * this.map.w + tx + k % w)
        for (const i of tiles) this.occupied[i] = b.id
        if (!walk) this._stand(b, tiles)
        if (type === 'wall' || type === 'gate') this._relink(b)
        if (done) { b.builtAt = this.time; this._onBuilt(b, true) }
        this.events.push({e: 'placed', id: b.id, type, owner})
        return b
    }

    private _removeBuilding(b: Building, destroyed: boolean) {
        // those inside run out, hurt
        if (b.garrison.length) {
            const ids = [...b.garrison]
            this.eject(b)
            if (destroyed) for (const id of ids) { const u = this.units.get(id); if (u) u.hp = Math.max(1, u.hp - this.maxHp(u) * 0.25) }
        }
        this.entities.delete(b.id)
        this.buildings.delete(b.id)
        for (let z = b.tz; z < b.tz + b.h; z++) for (let x = b.tx; x < b.tx + b.w; x++) {
            const i = z * this.map.w + x
            if (this.occupied[i] === b.id) this.occupied[i] = 0
            this._open(i, BLOCK_BUILDING)
        }
        if (b.type === 'wall' || b.type === 'gate') this._relinkAround(b)
        if (destroyed) this.events.push({e: 'destroyed', id: b.id, type: b.type, owner: b.owner, x: b.x, z: b.z})
        this.updatePop()
    }

    /** A wall's links: walls and gates of its owner on each side (N −Z, E +X, S +Z, W −X) */
    private _relink(b: Building) {
        const own = (x: number, z: number) => {
            if (x < 0 || z < 0 || x >= this.map.w || z >= this.map.h) return 0
            const o = this.buildings.get(this.occupied[z * this.map.w + x])
            return o && o !== b && o.owner === b.owner && (o.type === 'wall' || o.type === 'gate') ? 1 : 0
        }
        if (b.type === 'wall') {
            const links: [number, number, number, number] = [own(b.tx, b.tz - 1), own(b.tx + 1, b.tz), own(b.tx, b.tz + 1), own(b.tx - 1, b.tz)]
            if (links.join() !== b.links.join()) { b.links = links; this.events.push({e: 'level', id: b.id}) }
        }
        this._relinkAround(b)
    }
    private _relinkAround(b: Building) {
        for (let z = b.tz - 1; z <= b.tz + b.h; z++) for (let x = b.tx - 1; x <= b.tx + b.w; x++) {
            if (x < 0 || z < 0 || x >= this.map.w || z >= this.map.h) continue
            const o = this.buildings.get(this.occupied[z * this.map.w + x])
            if (!o || o === b || o.type !== 'wall') continue
            const own = (ax: number, az: number) => {
                if (ax < 0 || az < 0 || ax >= this.map.w || az >= this.map.h) return 0
                const q = this.buildings.get(this.occupied[az * this.map.w + ax])
                return q && q !== o && q.owner === o.owner && (q.type === 'wall' || q.type === 'gate') ? 1 : 0
            }
            const links: [number, number, number, number] = [own(o.tx, o.tz - 1), own(o.tx + 1, o.tz), own(o.tx, o.tz + 1), own(o.tx - 1, o.tz)]
            if (links.join() !== o.links.join()) { o.links = links; this.events.push({e: 'level', id: o.id}) }
        }
    }

    // ── Restoring a saved game (save.ts): entities put back as they were, with their ids

    insertNode(n: ResourceNode) {
        this.entities.set(n.id, n)
        this.nodes.set(n.id, n)
        if (n.wide !== undefined) this._lay(n)
        else if (n.type !== 'deer') {
            const i = n.tz * this.map.w + n.tx
            this.nodeAt[i] = n.id
            if (n.type !== 'fish') this._block(i, BLOCK_NODE)
        }
    }
    /** the squares under a node that stands anywhere, and the tiles it is on */
    private _lay(n: ResourceNode, off = false) {
        const [x0, z0, x1, z1] = this._rectOf(n)!, g = this.grid, f = this._fine
        this._loose = true
        for (let z = Math.max(0, z0); z <= Math.min(g.h - 1, z1); z++) for (let x = Math.max(0, x0); x <= Math.min(g.w - 1, x1); x++) {
            const k = z * g.w + x, i = Math.floor(z / f) * this.map.w + Math.floor(x / f)
            if (off) { g.block[k] &= ~BLOCK_NODE; if (this.nodeAt[i] === n.id) this.nodeAt[i] = 0 } else { g.block[k] |= BLOCK_NODE; this.nodeAt[i] = n.id }
        }
        // (what stands beside it closes its own ground again)
        if (off) for (const o of this.nodes.values()) if (o.wide !== undefined && Math.abs(o.x - n.x) < (o.wide + n.wide!) / 2 + TILE * 2 && Math.abs(o.z - n.z) < (o.wide + n.wide!) / 2 + TILE * 2) this._lay(o)
    }

    insertBuilding(b: Building) {
        this.entities.set(b.id, b)
        this.buildings.set(b.id, b)
        // (a drawn field: its own tiles)
        const tiles = b.cells ?? Array.from({length: b.w * b.h}, (_, k) => (b.tz + Math.floor(k / b.w)) * this.map.w + b.tx + k % b.w)
        for (const i of tiles) this.occupied[i] = b.id
        if (b.type !== 'farm') this._stand(b, tiles)
    }

    insertUnit(u: Unit) {
        this.entities.set(u.id, u)
        this.units.set(u.id, u)
    }

    // ── Numbers of players, units and buildings (techs and folk included)

    has(p: number, t: TechId) {
        return !!this.players[p]?.techs[t]
    }

    maxHp(u: Unit): number {
        const d = this.numbers.UNITS[u.type], f = this.numbers.FOLK[this.players[u.owner].folk]
        let hp = d.hp
        if (u.type === 'hewer') hp *= f.hewerHp
        if ((u.type === 'hewer' || u.type === 'pikeward') && this.has(u.owner, 'veterans')) hp *= 1.15
        if (d.cls === 'cavalry' && u.type !== 'pathfinder' && this.has(u.owner, 'bloodlines')) hp += 20
        return Math.round(hp)
    }

    buildingMaxHp(b: Building): number {
        let hp = this.numbers.BUILDINGS[b.type].hp
        const age = this.players[b.owner]?.age ?? 0
        if ((b.type === 'wall' || b.type === 'gate') && age >= 1) hp *= b.type === 'wall' ? 3.5 : 1.3
        if (b.type === 'tower') { hp *= 1 + age * 0.25; if (this.has(b.owner, 'hoardings')) hp *= 1.4 }
        if (b.type === 'hall') hp *= 1 + age * 0.08
        return Math.round(hp)
    }

    attackOf(u: Unit): number {
        const d = this.numbers.UNITS[u.type]
        let a = d.attack
        if ((d.cls === 'infantry' || (d.cls === 'cavalry' && u.type !== 'pathfinder')) && d.kind === 'melee') a += (this.has(u.owner, 'blades1') ? 1 : 0) + (this.has(u.owner, 'blades2') ? 1 : 0)
        if (d.cls === 'ranged') a += (this.has(u.owner, 'bodkin1') ? 1 : 0) + (this.has(u.owner, 'bodkin2') ? 1 : 0)
        if (d.cls === 'siege' && this.has(u.owner, 'counterweights')) a *= 1.25
        return a
    }

    armourOf(u: Unit): [number, number] {
        const d = this.numbers.UNITS[u.type]
        let [m, p] = d.armour
        if ((d.cls === 'infantry' || d.cls === 'ranged') && this.has(u.owner, 'mail1')) { m++; p++ }
        if ((d.cls === 'infantry' || d.cls === 'cavalry') && this.has(u.owner, 'plate2')) { m++; p += 2 }
        return [m, p]
    }

    rangeOf(u: Unit): number {
        const d = this.numbers.UNITS[u.type]
        let r = d.range
        if (d.cls === 'ranged') r += (this.has(u.owner, 'bodkin2') ? 1 : 0) + (this.has(u.owner, 'waxedstrings') ? 2 : 0)
        return r
    }

    rateOf(u: Unit): number {
        const d = this.numbers.UNITS[u.type]
        return d.cls === 'ranged' && this.has(u.owner, 'waxedstrings') ? d.rate / 1.1 : d.rate
    }

    sightOf(e: Unit | Building): number {
        const s = e.kind === 'unit' ? this.numbers.UNITS[e.type].sight : (e.done ? this.numbers.BUILDINGS[e.type].sight : 4)
        return s + (this.has(e.owner, 'lanternwatch') ? 4 : 0)
    }

    speedOf(u: Unit): number {
        let s = this.numbers.UNITS[u.type].speed
        if (u.order?.kind === 'move' && u.order.pace) s = Math.min(s, u.order.pace)
        return u.carryN > 0 && u.type === 'folk' ? s * 0.9 : s
    }

    carryCap(p: number) {
        return this.numbers.CARRY + (this.has(p, 'handcarts') ? 5 : 0)
    }

    gatherRate(p: number, what: NodeType | 'farm'): number {
        const f = this.numbers.FOLK[this.players[p].folk]
        let r = this.numbers.GATHER_RATE[what]
        const res: Res = what === 'farm' ? 'food' : NODE_RES[what]
        r *= f.gather[res] ?? 1
        if (what === 'deer' || what === 'fish') r *= f.hunt ?? 1
        if (what === 'farm') {
            r *= f.farmBonus
            if (this.has(p, 'heavyplough')) r *= 1.15
            if (this.has(p, 'croprotation')) r *= 1.15
        }
        if (what === 'tree') r *= (this.has(p, 'fellingaxes') ? 1.15 : 1) * (this.has(p, 'twomansaw') ? 1.15 : 1)
        if (what === 'stone') r *= (this.has(p, 'ironpicks') ? 1.15 : 1) * (this.has(p, 'oresluices') ? 1.1 : 1)
        if (what === 'ore') r *= (this.has(p, 'ironpicks') ? 1.15 : 1) * (this.has(p, 'oresluices') ? 1.2 : 1)
        if (this.has(p, 'handcarts')) r *= 1.1
        const ai = this.players[p].ai
        if (ai === 'easy') r *= 0.8
        if (ai === 'hard') r *= 1.15
        return r
    }

    /** A field's food: by its area against the standard field's (a drawn field holds more or less) */
    farmFood(p: number, b?: Building) {
        return Math.round((this.numbers.FARM_FOOD + (this.has(p, 'heavyplough') ? 75 : 0) + (this.has(p, 'croprotation') ? 125 : 0)) * this.fieldShare(b))
    }

    /** A field's area against the standard field's (1 for a standard one) */
    fieldShare(b?: Building) {
        if (!b?.cells) return 1
        const [w, h] = this.numbers.BUILDINGS.farm.size
        return b.cells.length / (w * h)
    }

    /** How many may farm a field: two on a standard one, more on a large drawn one */
    farmWorkers(b: Building) {
        return Math.max(1, Math.round(this.numbers.FARM_WORKERS * this.fieldShare(b)))
    }

    /** Whether a tile is within the player's territory: near its buildings (a hall's reach further) */
    inTerritory(p: number, i: number) {
        const x = i % this.map.w, z = (i - x) / this.map.w
        for (const b of this.buildings.values()) {
            if (b.owner !== p) continue
            const r = b.type === 'hall' ? DRAWN.hallReach : DRAWN.reach
            const dx = Math.max(b.tx - x, 0, x - (b.tx + b.w - 1)), dz = Math.max(b.tz - z, 0, z - (b.tz + b.h - 1))
            if (dx * dx + dz * dz <= r * r) return true
        }
        return false
    }

    /** A tile a drawn item may take: on the map, dry and not steep, free, explored, in the player's territory (why not, or '') */
    private _drawTile(p: number, i: number, ignoreFog = false): string {
        const m = this.map, x = i % m.w, z = (i - x) / m.w
        if (x < 1 || z < 1 || x >= m.w - 1 || z >= m.h - 1) return 'Too close to the edge'
        const g = m.ground[i]
        if (g === Ground.Water || g === Ground.Ford) return 'Water'
        if (g === Ground.Rock) return 'Too steep'
        if (this.occupied[i] || this.nodeAt[i]) return 'Over a building or a resource'
        if (!ignoreFog && this._unknown(this.players[p], x, z)) return 'Unexplored'
        if (!this.inTerritory(p, i)) return 'Outside your territory'
        return ''
    }

    /**
     * A drawn field or house lot: its tiles' rules (each free, dry, explored, in territory), its size (a field's area and
     * bounds, a house's largest rectangle), its cost (by area against the standard building's: wood a tile)
     */
    checkLot(p: number, type: 'farm' | 'house', cells: number[], ignoreFog = false): DrawCheck {
        const def = this.numbers.BUILDINGS[type], [sw, sh] = def.size
        const rule = DRAWN[type]
        let tiles = cells.length, rect: [number, number, number, number] | undefined
        if (type === 'house') {
            rect = largestRect(cells, this.map.w)
            tiles = rect ? rect[2] * rect[3] : 0
        }
        // (whole resources: rounded up)
        const cost = ceilCost(scaleCost(this.costOf(p, type), tiles / (sw * sh)))
        const fail = (reason: string): DrawCheck => ({ok: false, reason, cost, tiles, rect})
        if (!this.buildable(p, type)) return fail(`Needs the ${this.numbers.AGES[def.age].name}`)
        if (tiles < rule.min) return fail(`Too small: ${tiles} tiles, at least ${rule.min}`)
        if (tiles > rule.max) return fail(`Too large: ${tiles} tiles, at most ${rule.max}`)
        if (type === 'farm') {
            let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
            for (const i of cells) { const x = i % this.map.w, z = (i - x) / this.map.w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
            const w = x1 - x0 + 1, h = z1 - z0 + 1
            if (Math.min(w, h) < rule.side[0]) return fail('Too narrow')
            if (Math.max(w, h) > rule.side[1]) return fail('Too long')
        } else if (rect && (Math.min(rect[2], rect[3]) < rule.side[0] || Math.max(rect[2], rect[3]) > rule.side[1])) return fail(Math.min(rect[2], rect[3]) < rule.side[0] ? 'Too narrow' : 'Too long')
        const check = rect ? Array.from({length: rect[2] * rect[3]}, (_, k) => (rect![1] + Math.floor(k / rect![2])) * this.map.w + rect![0] + k % rect![2]) : cells
        for (const i of check) { const why = this._drawTile(p, i, ignoreFog); if (why) return fail(why) }
        if (!this.canAfford(p, cost)) return fail('Not enough resources')
        return {ok: true, cost, tiles, rect}
    }

    /** A drawn wall's tiles: those it may take (the rest skipped, their reasons), and their cost */
    checkWall(p: number, path: [number, number][], ignoreFog = false): DrawCheck & {take: [number, number][]} {
        const take: [number, number][] = [], seen = new Set<number>()
        let reason: string | undefined
        for (const [x, z] of path) {
            const i = z * this.map.w + x
            if (seen.has(i)) continue
            seen.add(i)
            const why = this._drawTile(p, i, ignoreFog) || (this.canPlace(p, 'wall', x, z, 0, ignoreFog).ok ? '' : 'The ground is too uneven')
            if (why) { reason ??= why; continue }
            if (take.length >= DRAWN.wall.max) { reason = `At most ${DRAWN.wall.max} wall tiles at once`; break }
            take.push([x, z])
        }
        const cost = scaleCost(this.costOf(p, 'wall'), take.length)
        if (!take.length) return {ok: false, reason: reason ?? 'Nothing to build', cost, tiles: 0, take}
        if (!this.canAfford(p, cost)) return {ok: false, reason: 'Not enough resources', cost, tiles: take.length, take}
        return {ok: true, reason, cost, tiles: take.length, take}
    }

    costOf(p: number, type: BuildingType): Cost {
        const c = {...this.numbers.BUILDINGS[type].cost}
        const age = this.players[p]?.age ?? 0
        if (type === 'house' && c.wood) c.wood = Math.round(c.wood * this.numbers.FOLK[this.players[p].folk].houseWood)
        if (type === 'wall' && age >= 1) return {stone: 6}
        return c
    }

    canAfford(p: number, c: Cost) {
        const r = this.players[p].res
        return RESOURCES.every(k => (r[k] ?? 0) >= (c[k] ?? 0))
    }

    private _pay(p: number, c: Cost, sign = 1) {
        const r = this.players[p].res
        for (const k of RESOURCES) r[k] -= (c[k] ?? 0) * sign
    }

    /** A target's class for bonuses */
    classOf(e: Unit | Building): Target {
        return e.kind === 'building' ? 'building' : this.numbers.UNITS[e.type].cls
    }

    enemies(a: number, b: number) {
        return a !== b && this.players[a].team !== this.players[b].team
    }

    // ── Commands

    /** Queues a command for the next tick (the page and the AI use the same) */
    command(c: Command) {
        this._pending.push(c)
    }

    /** Does it at once: for a page with no other players to keep in step with */
    obey(c: Command) { this._apply(c) }

    private _own(p: number, ids: number[]): Unit[] {
        const out: Unit[] = []
        for (const id of ids) {
            const u = this.units.get(id)
            // (those sheltering inside take no orders: the horn's all-clear or Send them out brings them out)
            if (u && u.owner === p && u.hp > 0 && u.inside === undefined) out.push(u)
        }
        return out
    }

    private _apply(c: Command) {
        const p = this.players[c.p]
        if (!p || !p.alive) return
        switch (c.c) {
        case 'move': this._orderMove(this._own(c.p, c.ids), c.x, c.z, !!c.queue, !!c.attack); break
        case 'smart': this._orderSmart(c.p, this._own(c.p, c.ids), c.x, c.z, c.target, !!c.queue); break
        case 'gather': for (const u of this._own(c.p, c.ids)) this._give(u, {kind: 'gather', target: c.target}, !!c.queue); break
        case 'attack': for (const u of this._own(c.p, c.ids)) this._give(u, {kind: 'attack', target: c.target}, !!c.queue); break
        case 'help': for (const u of this._own(c.p, c.ids)) if (u.type === 'folk') this._give(u, {kind: 'build', target: c.target}, !!c.queue); break
        case 'build': {
            const builders = this._own(c.p, c.ids).filter(u => u.type === 'folk')
            const cost = this.costOf(c.p, c.type)
            if (!this.buildable(c.p, c.type) || !this.canAfford(c.p, cost)) break
            if (!this.canPlace(c.p, c.type, c.tx, c.tz, c.rot ?? 0).ok) break
            const b = this.placeBuilding(c.p, c.type, c.tx, c.tz, c.rot ?? 0)
            if (!b) break
            // (the very one that hung from the hand)
            if (c.seed !== undefined) b.seed = c.seed
            this._pay(c.p, cost)
            b.paid = cost
            for (const u of builders) this._give(u, {kind: 'build', target: b.id}, !!c.queue)
            break
        }
        case 'lot': {
            const builders = this._own(c.p, c.ids).filter(u => u.type === 'folk')
            const check = this.checkLot(c.p, c.type, c.cells)
            if (!check.ok) break
            const b = c.type === 'house'
                ? this.placeBuilding(c.p, 'house', check.rect![0], check.rect![1], 0, false, [check.rect![2], check.rect![3]])
                : (() => {
                    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
                    for (const i of c.cells) { const x = i % this.map.w, z = (i - x) / this.map.w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
                    return this.placeBuilding(c.p, 'farm', x0, z0, 0, false, [x1 - x0 + 1, z1 - z0 + 1], c.cells, c.outline)
                })()
            if (!b) break
            this._pay(c.p, check.cost)
            b.paid = check.cost
            if (b.type === 'farm') b.food = this.farmFood(c.p, b)
            for (const u of builders) this._give(u, {kind: 'build', target: b.id}, !!c.queue)
            break
        }
        case 'wall': {
            const builders = this._own(c.p, c.ids).filter(u => u.type === 'folk')
            if (c.path) {
                // a drawn wall: its tiles in order, each a wall piece (the Folk build them one after another)
                const check = this.checkWall(c.p, c.path)
                if (!check.ok) break
                let first = true
                for (const [tx, tz] of check.take) {
                    const b = this.placeBuilding(c.p, 'wall', tx, tz)
                    if (!b) continue
                    const one = this.costOf(c.p, 'wall')
                    this._pay(c.p, one)
                    b.paid = one
                    for (const u of builders) this._give(u, {kind: 'build', target: b.id}, !first || !!c.queue)
                    first = false
                }
                break
            }
            const tiles = lineTiles(c.from[0], c.from[1], c.to[0], c.to[1]).slice(0, 40)
            let first = true
            for (const [tx, tz] of tiles) {
                const cost = this.costOf(c.p, 'wall')
                if (!this.canAfford(c.p, cost) || !this.canPlace(c.p, 'wall', tx, tz).ok) continue
                const b = this.placeBuilding(c.p, 'wall', tx, tz)
                if (!b) continue
                this._pay(c.p, cost)
                for (const u of builders) this._give(u, {kind: 'build', target: b.id}, !first || !!c.queue)
                first = false
            }
            break
        }
        case 'train': {
            const b = this.buildings.get(c.building)
            if (!b || b.owner !== c.p || !b.done) break
            for (let k = 0; k < (c.n ?? 1); k++) {
                if (!this.canTrain(c.p, b, c.unit)) break
                const d = this.numbers.UNITS[c.unit]
                this._pay(c.p, d.cost)
                b.queue.push({kind: 'unit', id: c.unit, t: 0, total: d.time * (b.type === 'barracks' && this.has(c.p, 'drill') ? 0.75 : 1)})
            }
            break
        }
        case 'research': {
            const b = this.buildings.get(c.building)
            if (!b || b.owner !== c.p || !b.done || !this.canResearch(c.p, b, c.tech)) break
            const t = this.numbers.TECHS[c.tech]
            this._pay(c.p, t.cost)
            b.queue.push({kind: 'tech', id: c.tech, t: 0, total: t.time})
            break
        }
        case 'cancel': {
            const b = this.buildings.get(c.building)
            if (!b || b.owner !== c.p) break
            if (c.index < 0) {
                // a foundation: cancelled; all paid back before work began (a placement taken back), three quarters
                // of what is left to build after
                if (!b.done) {
                    const paid = b.paid ?? this.costOf(c.p, b.type)
                    this._pay(c.p, b.progress <= 0 ? paid : scaleCost(paid, 0.75 * (1 - b.progress)), -1)
                    this._removeBuilding(b, false)
                }
                break
            }
            const job = b.queue[c.index]
            if (!job) break
            b.queue.splice(c.index, 1)
            this._pay(c.p, job.kind === 'unit' ? this.numbers.UNITS[job.id as UnitType].cost : this.numbers.TECHS[job.id as TechId].cost, -1)
            break
        }
        case 'rally': {
            const b = this.buildings.get(c.building)
            if (b && b.owner === c.p) b.rally = {x: c.x, z: c.z, target: c.target}
            break
        }
        case 'stop': for (const u of this._own(c.p, c.ids)) { this._stop(u); if (this.life) this._stay(u, 10) } break
        case 'delete': {
            for (const id of c.ids) {
                const e = this.entities.get(id)
                if (!e || e.kind === 'node' || e.owner !== c.p) continue
                if (e.kind === 'unit') this._kill(e, -1)
                else {
                    // a foundation nobody has worked on: what it cost back (an erased drawing, a misplaced lot)
                    if (!e.done && e.progress <= 0 && e.paid) for (const [r, n] of Object.entries(e.paid) as [Res, number][]) this.players[c.p].res[r] += n
                    this._removeBuilding(e, true)
                }
            }
            break
        }
        case 'trade': this._trade(c.p, c.res, c.buy); break
        case 'reseed': {
            const b = this.buildings.get(c.building)
            if (b && b.owner === c.p && b.type === 'farm' && b.done && b.food <= 0) this._reseed(b)
            break
        }
        case 'autoReseed': p.autoReseed = c.on; break
        case 'garrison': for (const u of this._own(c.p, c.ids)) this._give(u, {kind: 'garrison', target: c.target}, false); break
        case 'ungarrison': {
            const b = this.buildings.get(c.building)
            if (b && b.owner === c.p) this.eject(b)
            break
        }
        case 'horn': this._horn(c.p, c.on); break
        case 'resign': { const pl = this.players[c.p]; if (pl?.alive && !pl.neutral) { this.events.push({e: 'resigned', owner: c.p}); this._defeat(pl); this._checkDefeat() } break }
        }
    }

    /** Whether the player may build this type now (its age) */
    buildable(p: number, type: BuildingType) {
        const pl = this.players[p]
        if (this.numbers.BUILDINGS[type].age > pl.age) return false
        if (type === 'monument' && [...this.buildings.values()].some(b => b.owner === p && b.type === 'monument')) return false
        return true
    }

    canTrain(p: number, b: Building, t: UnitType): boolean {
        const d = this.numbers.UNITS[t]
        if (!this.numbers.BUILDINGS[b.type].trains?.includes(t)) return false
        if (d.age > this.players[p].age) return false
        if (b.queue.length >= (this.life?.num('training-rule', 'queue') ?? 5)) return false
        return this.canAfford(p, d.cost)
    }

    /** Whether a tech (or an age) can be started at this building now */
    canResearch(p: number, b: Building, id: TechId): boolean {
        const t = this.numbers.TECHS[id], pl = this.players[p]
        if (t.at !== b.type || !this.numbers.BUILDINGS[b.type].techs?.includes(id)) return false
        if (pl.techs[id]) return false
        if (b.queue.length >= 5) return false
        // queued anywhere already
        for (const o of this.buildings.values()) if (o.owner === p && o.queue.some(j => j.kind === 'tech' && j.id === id)) return false
        if (id.startsWith('age')) {
            const age = Number(id.slice(3))
            if (pl.age !== age - 1) return false
            if (this.ageProgress(p).have < this.numbers.AGES[age].needs) return false
        } else if (t.age > pl.age) return false
        if (t.needs && !pl.techs[t.needs]) return false
        return this.canAfford(p, t.cost)
    }

    /**
     * Where a player stands on the way to the next age: its cost and what of it is short, the buildings that count
     * (have / need, the types not standing yet), the hall that leads the way, whether it is under way (queued) and
     * whether it can start now (ready). null at the last age
     */
    ageStatus(p: number): AgeStatus | null {
        const pl = this.players[p]
        if (pl.age >= this.numbers.AGES.length - 1) return null
        const next = pl.age + 1, id = ('age' + next) as TechId, cost = this.numbers.AGES[next].cost
        const prog = this.ageProgress(p)
        const counting = (Object.keys(this.numbers.BUILDINGS) as BuildingType[]).filter(t => this.numbers.BUILDINGS[t].counts && this.numbers.BUILDINGS[t].age === pl.age)
        const short = RESOURCES.filter(r => (cost[r] ?? 0) > pl.res[r]).map(r => ({res: r, need: cost[r]!, have: Math.floor(pl.res[r])}))
        let hall: Building | undefined, queued: Building | undefined
        for (const b of this.buildings.values()) {
            if (b.owner !== p || b.type !== 'hall' || !b.done) continue
            if (b.queue.some(j => j.id === id)) queued = b
            if (!hall || b.queue.length < hall.queue.length) hall = b
        }
        const job = queued?.queue.find(j => j.id === id)
        return {
            next, tech: id, cost, short, have: prog.have, need: this.numbers.AGES[next].needs, types: prog.types, missing: counting.filter(t => !prog.types.includes(t)),
            hall: (queued ?? hall)?.id, queued: !!queued, progress: job ? job.t / job.total : 0,
            ready: !queued && !!hall && this.canResearch(p, hall, id),
        }
    }

    /** The buildings that count for advancing: the distinct types of the current age the player has standing */
    ageProgress(p: number): {have: number, need: number, types: BuildingType[]} {
        const pl = this.players[p]
        const types = new Set<BuildingType>()
        for (const b of this.buildings.values()) if (b.owner === p && b.done && this.numbers.BUILDINGS[b.type].counts && this.numbers.BUILDINGS[b.type].age === pl.age) types.add(b.type)
        return {have: types.size, need: this.numbers.AGES[Math.min(3, pl.age + 1)].needs, types: [...types]}
    }

    private _orderMove(units: Unit[], x: number, z: number, queue: boolean, attackMove: boolean) {
        if (!units.length) return
        // a formation: ranks across the direction of the move, the slowest and the shooters behind
        const cx = units.reduce((s, u) => s + u.x, 0) / units.length, cz = units.reduce((s, u) => s + u.z, 0) / units.length
        ;[x, z] = this.reachable(units[0].x, units[0].z, x, z)
        let dx = x - cx, dz = z - cz
        const len = Math.hypot(dx, dz) || 1
        dx /= len; dz /= len
        const rank = (u: Unit) => ({infantry: 0, cavalry: 1, villager: 2, ranged: 3, siege: 4})[this.numbers.UNITS[u.type].cls]
        const sorted = [...units].sort((a, b) => rank(a) - rank(b) || a.id - b.id)
        const cols = Math.max(1, Math.ceil(Math.sqrt(units.length * 1.6)))
        // an attack-move goes together: rams and riders arrive with the rest (a plain move: each at its own speed)
        const pace = attackMove && units.length > 1 ? Math.min(...units.map(u => this.numbers.UNITS[u.type].speed)) : undefined
        const space = this.life?.num('sending-rule', 'apart') ?? 1.7
        sorted.forEach((u, i) => {
            const row = Math.floor(i / cols), col = i % cols
            const across = (col - (Math.min(cols, sorted.length - row * cols) - 1) / 2) * space, back = -row * space
            const ox = units.length === 1 ? 0 : -dz * across + dx * back, oz = units.length === 1 ? 0 : dx * across + dz * back
            const [gx, gz] = this.reachable(u.x, u.z, x + ox, z + oz)
            this._give(u, {kind: 'move', x: gx, z: gz, attackMove, ...pace ? {pace} : {}, ...this.life ? {stay: this.life.num('sending-rule', 'stay')} : {}}, queue)
        })
    }

    /** The right-click: what each unit does with what is under the pointer */
    private _orderSmart(p: number, units: Unit[], x: number, z: number, target: number | undefined, queue: boolean) {
        const e = target !== undefined ? this.entities.get(target) : undefined
        if (!e) return this._orderMove(units, x, z, queue, false)
        const movers: Unit[] = []
        for (const u of units) {
            const vil = u.type === 'folk'
            if (e.kind === 'node') {
                if (vil) this._give(u, {kind: 'gather', target: e.id}, queue)
                else if (e.type === 'deer' && e.alive) this._give(u, {kind: 'attack', target: e.id}, queue)
                else movers.push(u)
            } else if (e.owner !== p && this.enemies(p, e.owner)) {
                if (this.numbers.UNITS[u.type].siegeOnly && e.kind !== 'building') movers.push(u)
                else this._give(u, {kind: 'attack', target: e.id}, queue)
            } else if (e.kind === 'building' && vil) {
                if (!e.done || e.hp < e.maxHp) this._give(u, {kind: 'build', target: e.id}, queue)
                else if (e.type === 'farm') this._give(u, {kind: 'gather', target: e.id}, queue)
                else if (u.carryN > 0 && this.numbers.BUILDINGS[e.type].drop?.includes(u.carry!)) this._give(u, {kind: 'drop', target: e.id}, queue)
                else movers.push(u)
            } else movers.push(u)
        }
        if (movers.length) this._orderMove(movers, x, z, queue, false)
    }

    private _give(u: Unit, o: Order, queue: boolean) {
        if (queue && u.order) { u.queue.push(o); return }
        u.queue.length = 0
        this._setOrder(u, o)
    }

    private _setOrder(u: Unit, o: Order | null) {
        u.order = o
        u.path = null
        u.wantPath = !!o
        u.stuckN = 0
        u.stuckT = 0
        u.slot = undefined
        if (this.life) { u.why = undefined; u.until = undefined }
        if (!o) { this._setAnim(u, 'idle'); u.idleSince = this.time }
        if (o?.kind === 'gather') {
            const t = this.entities.get(o.target!)
            if (t?.kind === 'node') u.gatherType = t.type
            else if (t?.kind === 'building' && t.type === 'farm') u.gatherType = 'farm'
        }
    }

    private _stop(u: Unit) {
        u.queue.length = 0
        this._setOrder(u, null)
    }

    private _next(u: Unit) {
        const o = u.queue.shift(), was = u.order
        this._setOrder(u, o ?? null)
        if (this.life && !o && was?.stay) this._stay(u, was.stay)
        // (who came to wait goes on waiting there)
        if (this.life && !o && was?.why === 'wandering-rule.3') { u.why = was.why; u.until = this.time + 6 }
    }

    /** it stays where it was told to go (sending-rule 2), then other rules may tell it something */
    private _stay(u: Unit, seconds: number) { u.why = 'sending-rule.2'; u.until = this.time + seconds }

    /** The step of the rule a unit follows now ('': none tells it anything) */
    whyOf(u: Unit): string {
        const o = u.order
        if (!o) return u.why ?? ''
        if (o.kind === 'drop' && !this.life?.on('delivery-rule')) return ''
        const t = o.target !== undefined ? this.entities.get(o.target) : undefined
        if (o.kind === 'garrison') return 'sheltering-rule.1'
        if (o.kind === 'attack' && t?.kind !== 'node') return 'fighting-rule.1'
        if (o.kind === 'build') return t?.kind === 'building' && t.done ? 'repairing-rule.1' : 'building-rule.2'
        if (t?.kind === 'node' && t.type === 'deer') return o.kind === 'attack' ? 'hunting-rule.1' : 'hunting-rule.2'
        if (t?.kind === 'building' && t.type === 'farm') return u.anim === 'gather' || this._onLot(u, t) ? 'farming-rule.2' : 'farming-rule.1'
        if (o.kind === 'gather' && u.anim === 'gather') return 'gathering-rule.2'
        return o.why ?? (o.kind === 'gather' ? 'gathering-rule.1' : o.kind === 'drop' ? 'delivery-rule.1' : o.kind === 'move' ? 'sending-rule.1' : '')
    }

    private _setAnim(u: Unit, a: Anim) {
        if (u.anim !== a) { u.anim = a; u.animAt = this.time }
    }

    // ── The tick

    /** Steps the world by one tick */
    step() {
        this.tick++
        this._sought = 0
        this.time = this.tick / TICK_RATE
        for (const c of this._pending.splice(0)) this._apply(c)
        if (this.winner !== null) return
        this._rebuildSpatial()
        // every other tick backwards: no player's units or towers always strike first (the older ids are the first
        // player's: going one way only gave the first player the first blow of every fight)
        const back = this.tick % 2 === 1
        const buildings = [...this.buildings.values()], units = [...this.units.values()]
        if (back) { buildings.reverse(); units.reverse() }
        for (const b of buildings) if (this.buildings.has(b.id)) this._stepBuilding(b)
        for (const u of units) { u.px = u.x; u.pz = u.z }
        for (const u of units) {
            if (u.hp <= 0 || !this.units.has(u.id)) continue
            if (u.inside !== undefined) { u.hp = Math.min(this.maxHp(u), u.hp + DT * 1.5); continue }
            this._stepUnit(u)
        }
        this._stepProjectiles()
        this._stepDeer()
        if (this.tick % 5 === 0) this.updateVision()
        if (this.tick % TICK_RATE === 0) { this.updatePop(); this._checkDefeat() }
        if (this.tick % (TICK_RATE * 30) === 0) this._updateEconomy()
        if (this.tick % (TICK_RATE * 2) === 0) this._driftPrices()
        if (this.life?.on('opponent-rule') ?? true) for (const ai of this.ais) {
            // each AI thinks once a second, on its own tick
            if ((this.tick + ai.player * 3) % TICK_RATE === 0 && this.players[ai.player].alive) ai.think(this)
        }
        this._outlawBands()
    }

    /** Runs `seconds` of game time (the tests, and the page's fast-forward) */
    run(seconds: number) {
        const n = Math.round(seconds * TICK_RATE)
        for (let i = 0; i < n && this.winner === null; i++) {
            this.step()
            // the events of a fast-forward are not shown: keep the last ones only
            if (this.events.length > 4000) this.events.splice(0, this.events.length - 2000)
        }
    }

    private _rebuildSpatial() {
        this._spatial.clear()
        this._gatherers.clear()
        this._building.clear()
        for (const u of this.units.values()) {
            if (u.hp <= 0 || u.inside !== undefined) continue
            if (u.order?.kind === 'gather' && u.order.target !== undefined) this._gatherers.set(u.order.target, (this._gatherers.get(u.order.target) ?? 0) + 1)
            if (u.order?.kind === 'build' && u.anim === 'build' && u.order.target !== undefined) this._building.set(u.order.target, (this._building.get(u.order.target) ?? 0) + 1)
            const k = cellKey(u.x, u.z)
            let list = this._spatial.get(k)
            if (!list) this._spatial.set(k, list = [])
            list.push(u)
        }
    }

    /** Units within r of (x, z) (visits their cells) */
    unitsNear(x: number, z: number, r: number, fn: (u: Unit, d2: number) => void) {
        const c0 = Math.floor((x - r) / SPATIAL), c1 = Math.floor((x + r) / SPATIAL)
        const r0 = Math.floor((z - r) / SPATIAL), r1 = Math.floor((z + r) / SPATIAL)
        const r2 = r * r
        for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) {
            const list = this._spatial.get(cz * 4096 + cx)
            if (!list) continue
            for (const u of list) {
                if (u.hp <= 0) continue
                const d2 = (u.x - x) ** 2 + (u.z - z) ** 2
                if (d2 <= r2) fn(u, d2)
            }
        }
    }

    // ── Buildings: construction, queues, fields, towers

    private _stepBuilding(b: Building) {
        const p = this.players[b.owner]
        if (!b.done) return
        if (b.queue.length) {
            const job = b.queue[0]
            if (job.kind === 'unit' && this.life && !this.life.on('training-rule')) { /* it waits for the rule */ } else if (job.kind === 'unit') {
                // a unit waits for room in the houses
                if (p.pop >= p.popCap) {
                    if (this.tick % (TICK_RATE * 6) === 0) this.events.push({e: 'housing', owner: b.owner})
                } else job.t += DT
            } else job.t += DT
            if (job.t >= job.total) {
                b.queue.shift()
                if (job.kind === 'unit') this._finishUnit(b, job.id as UnitType)
                else this._finishTech(b, job.id as TechId)
            }
        }
        if (b.type === 'farm') {
            if (b.ripen < 1) b.ripen = Math.min(1, b.ripen + DT / 25)
        }
        const atk = this.life && !this.life.on('fighting-rule') ? undefined : this.numbers.BUILDINGS[b.type].attack
        if (atk) {
            b.cooldown -= DT
            if (b.cooldown <= 0) {
                let range = atk.range + (b.type === 'tower' ? this.numbers.FOLK[p.folk].towerRange + (this.has(b.owner, 'bodkin2') ? 1 : 0) : 0)
                if (b.type === 'tower') range += p.age
                const target = this.nearestEnemyUnit(b.owner, b.x, b.z, range + Math.max(b.w, b.h) * TILE / 2)
                if (target) {
                    b.cooldown = atk.rate
                    // and an arrow more for every three sheltering inside (up to five)
                    const arrows = atk.arrows + (b.type === 'tower' && this.has(b.owner, 'hoardings') ? 1 : 0) + (b.type === 'hall' && this.has(b.owner, 'lanternwatch') ? 1 : 0) + Math.min(4, Math.floor(b.garrison.length / 4))
                    let dmg = atk.attack + (this.has(b.owner, 'bodkin1') ? 1 : 0) + (this.has(b.owner, 'bodkin2') ? 1 : 0)
                    if (b.type === 'tower' && this.has(b.owner, 'arrowslits')) dmg += 2
                    for (let k = 0; k < arrows; k++) this._launch(b.owner, b.id, b.x, b.z, b.y + (b.type === 'tower' ? 9 : 6), target, 'arrow', dmg, 'pierce', {}, 0, 22)
                    this.events.push({e: 'shoot', id: b.id, kind: 'arrow', owner: b.owner})
                }
            }
        }
        if (b.type === 'monument' && b.litAt !== undefined && this.time - b.litAt >= (this.options.lanternTime ?? LANTERN_TIME) && (this.options.victory ?? 'conquest') === 'lantern') {
            this._win(p.team, 'lantern')
        }
    }

    private _spawnPoint(b: Building, towardX: number, towardZ: number): [number, number] {
        const door = this.shapes.door?.(b)
        if (door) return door
        // the tile outside the footprint nearest the rally point (or its front, −Z)
        let best: [number, number] = [b.x, b.z + b.h * TILE / 2 + 1], bd = Infinity
        for (let z = b.tz - 1; z <= b.tz + b.h; z++) for (let x = b.tx - 1; x <= b.tx + b.w; x++) {
            if (x >= b.tx && x < b.tx + b.w && z >= b.tz && z < b.tz + b.h) continue
            const px = (x + 0.5) * TILE, pz = (z + 0.5) * TILE
            if (!this._free(px, pz, b.owner)) continue
            const d = (px - towardX) ** 2 + (pz - towardZ) ** 2
            if (d < bd) { bd = d; best = [px, pz] }
        }
        return best
    }

    private _finishUnit(b: Building, type: UnitType) {
        const p = this.players[b.owner]
        const rx = b.rally?.x ?? b.x, rz = b.rally?.z ?? b.z - b.h * TILE
        const [x, z] = this._spawnPoint(b, rx, rz)
        const u = this.spawnUnit(b.owner, type, x, z)
        u.angle = Math.atan2(rx - x, rz - z)
        p.stats.trained++
        this.events.push({e: 'trained', id: u.id, type, owner: b.owner})
        if (b.rally) {
            const t = b.rally.target !== undefined ? this.entities.get(b.rally.target) : undefined
            if (t && t.kind === 'node' && type === 'folk') this._give(u, {kind: 'gather', target: t.id}, false)
            else if (t && t.kind === 'building' && t.type === 'farm' && type === 'folk') this._give(u, {kind: 'gather', target: t.id}, false)
            else this._give(u, {kind: 'move', ...this.life ? {why: 'training-rule.3', stay: 6} : {}, x: b.rally.x + (this.rng.next() - 0.5) * 2, z: b.rally.z + (this.rng.next() - 0.5) * 2}, false)
        } else if (this.life) {
            // a few steps from the door, out of the way of the next
            const h = this.houseOf(b), dx = x - (h.x0 + h.x1) / 2, dz = z - (h.z0 + h.z1) / 2, d = Math.hypot(dx, dz) || 1, on = 2.5 + this.rng.next() * 2, side = (this.rng.next() - 0.5) * 4
            this._give(u, {kind: 'move', x: x + dx / d * on - dz / d * side, z: z + dz / d * on + dx / d * side, why: 'training-rule.3', stay: 6}, false)
        }
        this.updatePop()
    }

    private _finishTech(b: Building, id: TechId) {
        const p = this.players[b.owner]
        p.techs[id] = true
        p.stats.techs++
        if (id.startsWith('age')) {
            p.age = Number(id.slice(3))
            this.events.push({e: 'age', owner: p.id, age: p.age})
            for (const o of this.buildings.values()) if (o.owner === p.id) {
                const old = o.maxHp
                o.maxHp = this.buildingMaxHp(o)
                o.hp = Math.round(o.hp * o.maxHp / old)
            }
        } else this.events.push({e: 'researched', tech: id, owner: p.id, building: b.id})
        // health techs reach the units already in the field
        if (id === 'veterans' || id === 'bloodlines') for (const u of this.units.values()) if (u.owner === p.id) {
            const m = this.maxHp(u)
            u.hp = Math.min(m, u.hp + (id === 'bloodlines' ? 20 : m * 0.13))
        }
        if (id === 'hoardings') for (const o of this.buildings.values()) if (o.owner === p.id && o.type === 'tower') { const old = o.maxHp; o.maxHp = this.buildingMaxHp(o); o.hp *= o.maxHp / old }
        if (id === 'heavyplough' || id === 'croprotation') for (const o of this.buildings.values()) if (o.owner === p.id && o.type === 'farm') o.food += Math.round((id === 'heavyplough' ? 75 : 125) * this.fieldShare(o))
        this.updateLevels(p.id)
    }

    private _onBuilt(b: Building, silent = false) {
        b.done = true
        b.progress = 1
        // (whole, not a hair less that someone would mend)
        if (this.life && b.hp > b.maxHp * 0.99) b.hp = b.maxHp
        b.builtAt = this.time
        const p = this.players[b.owner]
        if (b.type === 'farm') { b.food = this.farmFood(b.owner, b); b.ripen = 0 }
        if (b.type === 'monument') { b.litAt = this.time; this.events.push({e: 'lit', id: b.id, owner: b.owner}) }
        if (b.type === 'hall') p.hallLostAt = undefined
        if (!silent) { p.stats.built++; this.events.push({e: 'built', id: b.id, type: b.type, owner: b.owner}) }
        this.updatePop()
        this.updateLevels(b.owner)
    }

    /** The grammars' Level of a player's buildings: their techs, a house's prosperity, a field's granary techs */
    updateLevels(p: number) {
        const techLevel = (type: BuildingType) => Math.min(2, (this.numbers.BUILDINGS[type].techs ?? []).filter(t => !t.startsWith('age') && this.has(p, t)).length)
        const services = [...this.buildings.values()].filter(b => b.owner === p && b.done && ['hall', 'granary', 'market', 'smithy'].includes(b.type))
        for (const b of this.buildings.values()) {
            if (b.owner !== p) continue
            let level = b.level
            if (b.type === 'house') {
                const near = services.filter(s => Math.hypot(s.x - b.x, s.z - b.z) < 26).length
                const w = this.players[p].wealth
                level = near >= 3 || (near >= 2 && w >= 0.5) ? 2 : near >= 1 ? 1 : 0
            } else if (b.type === 'farm') level = Math.min(2, (this.has(p, 'heavyplough') ? 1 : 0) + (this.has(p, 'croprotation') ? 1 : 0))
            else if (b.type === 'monument') level = b.done ? 2 : Math.min(2, Math.floor(b.progress * 3))
            else if (b.type !== 'wall' && b.type !== 'gate') level = techLevel(b.type)
            if (level !== b.level) { b.level = level; this.events.push({e: 'level', id: b.id}) }
        }
    }

    private _reseed(b: Building) {
        const cost = {wood: this.life?.num('farming-rule', 'seed') ?? 40}
        if (!this.canAfford(b.owner, cost)) return false
        this._pay(b.owner, cost)
        b.food = this.farmFood(b.owner, b)
        b.ripen = 0
        this.events.push({e: 'reseed', id: b.id, owner: b.owner})
        return true
    }

    // ── Units

    private _stepUnit(u: Unit) {
        const o = u.order
        u.cooldown -= DT
        if (!o) {
            this._idle(u)
            return
        }
        switch (o.kind) {
        case 'move': this._doMove(u, o); break
        case 'attack': this._doAttack(u, o); break
        case 'gather': this._doGather(u, o); break
        case 'build': this._doBuild(u, o); break
        case 'drop': this._doDrop(u, o); break
        case 'garrison': this._doGarrison(u, o); break
        }
    }

    /** An idle unit: soldiers answer enemies in sight; everyone stays clear of solid tiles */
    private _idle(u: Unit) {
        // (put into the garden of a home by hand: they stay and work there till they are sent elsewhere)
        if (this.life && u.why === GARDENING) return
        if (this.life?.on('path-rule') ?? true) this._unstick(u)
        // (those of a computer player are its own to tell; its scout only looks)
        if (this.life && u.type === 'pathfinder' && this.players[u.owner].ai) return
        if (this.life && !this.players[u.owner].ai) { if (u.type === 'folk') return this._wander(u); if (u.type === 'pathfinder') return this._patrol(u) }
        if (u.type === 'folk') return
        if ((this.tick + u.id) % 5 !== 0) return
        if (this.life && !this.life.on('fighting-rule')) return
        const d = this.numbers.UNITS[u.type]
        const t = d.siegeOnly ? this.nearestEnemyBuilding(u.owner, u.x, u.z, this.sightOf(u)) : this.nearestEnemy(u.owner, u.x, u.z, this.sightOf(u), false)
        if (t) this._setOrder(u, {kind: 'attack', target: t.id})
        else if (this.life && !d.siegeOnly) {
            // (they do not see it from here, but something of theirs near is being attacked: they go there)
            const p = this.players[u.owner], at = p.lastAttackAt
            if (at && this.time - p.lastAttacked < 3 && Math.hypot(at[0] - u.x, at[1] - u.z) < (this._atHome(u.owner, at[0], at[1]) ? this.life.num('fighting-rule', 'help') : 45)) this._setOrder(u, {kind: 'move', x: at[0], z: at[1], attackMove: true})
        }
    }

    /** a place in or beside a player's town (a fight far out does not call the guards away from it) */
    private _atHome(p: number, x: number, z: number): boolean {
        for (const b of this.buildings.values()) if (b.owner === p && Math.hypot(b.x - x, b.z - z) < 18 + Math.max(b.w, b.h)) return true
        return false
    }
    /** A villager nobody has told anything: looks round, finds work, or waits on the square (the Wandering rule) */
    private _wander(u: Unit) {
        const l = this.life!, r = () => this.rng.next(), at = u.why, until = u.until ?? 0
        if (at === 'sending-rule.2' && this.time < until) return
        if (!l.on('wandering-rule')) { u.why = undefined; return }
        if (at !== 'wandering-rule.1' && at !== 'wandering-rule.3') { u.why = 'wandering-rule.1'; u.until = this.time + l.num('wandering-rule', 'stands') * (0.5 + r()); return }
        if (this.time < until) return
        const o = this._task(u)
        if (o) return this._setOrder(u, o)
        const wide = l.num('wandering-rule', 'wide'), {x, z} = l.yard
        if (at === 'wandering-rule.1' && Math.hypot(u.x - x, u.z - z) > wide * 1.5) return this._setOrder(u, {kind: 'move', x: x + (r() - 0.5) * 2 * wide, z: z + (r() - 0.5) * wide, why: 'wandering-rule.3'})
        u.why = 'wandering-rule.3'
        u.until = this.time + 6 + r() * 4
    }
    /** What the town needs most of what is near: a site with too few builders, else what there is least of for how much is wanted */
    private _task(u: Unit): Order | null {
        const l = this.life!, p = this.players[u.owner], reach = l.num('wandering-rule', 'reach'), safe = (x: number, z: number) => !this.nearestEnemyUnit(u.owner, x, z, 16)
        if (l.on('building-rule')) {
            let site: Building | undefined, near = reach * 2
            for (const b of this.buildings.values()) if (b.owner === u.owner && !b.done) {
                let n = 0
                for (const o of this.units.values()) if (o !== u && o.order?.kind === 'build' && o.order.target === b.id) n++
                const d = Math.hypot(b.x - u.x, b.z - u.z) + n * 12
                if (n < 2 && d < near && safe(b.x, b.z)) { near = d; site = b }
            }
            if (site) return {kind: 'build', target: site.id}
        }
        const at: Record<Res, number> = {food: 0, wood: 0, stone: 0, ore: 0}
        for (const o of this.units.values()) if (o !== u && o.owner === u.owner && o.type === 'folk' && (o.order?.kind === 'gather' || o.order?.kind === 'drop') && o.gatherType) at[o.gatherType === 'farm' ? 'food' : NODE_RES[o.gatherType]]++
        // (what the next age costs is wanted more)
        const next = this.numbers.TECHS['age' + (p.age + 1) as TechId]?.cost ?? {}, WANT: Record<Res, number> = {food: 1, wood: 1, stone: 0.45, ore: 0.45}
        const short = (k: Res) => (p.res[k] + at[k] * 60) / (WANT[k] * (p.res[k] < (next[k] ?? 0) ? 1.6 : 1))
        for (const k of (Object.keys(WANT) as Res[]).sort((a, b) => short(a) - short(b))) {
            let best: {id: number, d: number} | null = null
            const maybe = (id: number, x: number, z: number, d: number) => { if (d < reach && d < (best?.d ?? Infinity) && safe(x, z)) best = {id, d} }
            if (k === 'food' && l.on('farming-rule')) for (const b of this.buildings.values()) {
                if (b.owner === u.owner && b.type === 'farm' && b.done && this.farmers(b, u) < this.farmWorkers(b) && (b.food > 0 || p.autoReseed && p.res.wood >= l.num('farming-rule', 'seed'))) maybe(b.id, b.x, b.z, Math.hypot(b.x - u.x, b.z - u.z))
            }
            if (l.on('gathering-rule')) for (const n of this.nodes.values()) {
                if (NODE_RES[n.type] !== k || n.type === 'deer' || (n.noWay ?? 0) > this.time || !p.explored[n.tz * this.map.w + n.tx]) continue
                const d = Math.hypot(n.x - u.x, n.z - u.z) + this.crowd(n, u) * 3
                if (d < reach) maybe(n.id, n.x, n.z, d)
            }
            if (best) return {kind: 'gather', target: (best as {id: number}).id}
        }
        return null
    }
    /** A scout nobody has told anything: from point to point of its round, a rest at some (the Patrol rule) */
    private _patrol(u: Unit) {
        const l = this.life!
        if (u.why === 'sending-rule.2' && this.time < (u.until ?? 0)) return
        if (!l.on('patrol-rule') || !l.round.length) { u.why = undefined; return }
        if (u.why === 'patrol-rule.2') { if (this.time < (u.until ?? 0)) return } else if (u.why === undefined && u.turn !== undefined && this.rng.next() < l.num('patrol-rule', 'rests')) {
            u.why = 'patrol-rule.2'
            u.until = this.time + 3 + this.rng.next() * 3
            return
        }
        u.turn = ((u.turn ?? -1) + 1) % l.round.length
        this._setOrder(u, {kind: 'move', x: l.round[u.turn][0], z: l.round[u.turn][1], why: 'patrol-rule.1'})
    }

    /** A unit standing on a blocked tile (a foundation placed on it) steps off */
    private _unstick(u: Unit) {
        if (this._free(u.x, u.z, u.owner)) return
        const t = this._nearestFree(u.x, u.z, u.owner, 10)
        if (!t) return
        const [gx, gz] = t
        const dx = gx - u.x, dz = gz - u.z, d = Math.hypot(dx, dz)
        const s = Math.min(d, this.speedOf(u) * DT * 1.5)
        u.x += dx / d * s
        u.z += dz / d * s
    }

    /**
     * Walks a unit towards a goal: a point, or a rectangle of walking squares (reach 1: next to it). Returns true when it has
     * arrived (or cannot get closer).
     */
    private _walk(u: Unit, gx: number, gz: number, rect?: [number, number, number, number], reach = 0): boolean {
        if (u.wantPath || !u.path) {
            // (on a very large land a long way takes long to find: not many of them in one step, the others a step later)
            if (this._far > 1 && this._sought > 40000) { u.wantPath = true; return false }
            u.wantPath = false
            if (this.life && !this.life.on('path-rule')) {
                // straight ahead, through whatever there is: to a place, or to the near side of a box
                const c = this._cell, pad = this.numbers.UNITS[u.type].radius + 0.2
                u.path = rect ? [Math.min(Math.max(u.x, rect[0] * c - pad), (rect[2] + 1) * c + pad), Math.min(Math.max(u.z, rect[1] * c - pad), (rect[3] + 1) * c + pad)] : [gx, gz]
                u.pathI = 0
                u.stuckT = 0
                return false
            }
            const c = this._cell, w = this.grid.w, sx = Math.floor(u.x / c), sz = Math.floor(u.z / c)
            const [x0, z0, x1, z1] = rect ?? [Math.floor(gx / c), Math.floor(gz / c), Math.floor(gx / c), Math.floor(gz / c)]
            const r = this.grid.find(sx, sz, x0, z0, x1, z1, u.owner, rect ? reach : 0, (u.type === 'folk' ? 6000 : 9000) * this._fine * this._fine * this._far)
            this._sought += this.grid.expanded
            // (in a thicket whose trees close every square about it: out of there first)
            if (!r && this.life && !this._free(u.x, u.z, u.owner)) { this._unstick(u); u.wantPath = true; return false }
            // (or in a small clearing with trees all round it: between two of them, to where there is a way)
            if (this.life && (!r || r.partial && this.grid.expanded < 90)) {
                const out = this._wayOut(u, x0, z0, x1, z1, rect ? reach : 0)
                if (out) { u.path = out; u.pathI = 0; u.stuckT = 0; u.stuckX = u.x; u.stuckZ = u.z; u.squeezes = true; return false }
            }
            if (!r) { u.path = []; u.pathI = 0; return true }
            let end: [number, number] | undefined = rect ? undefined : [gx, gz]
            if (rect && !r.partial) {
                // next to a rectangle: the point of its edge (out by the body) nearest the last tile's centre, in that tile
                const last = r.tiles[r.tiles.length - 1], lx = (last % w + 0.5) * c, lz = (Math.floor(last / w) + 0.5) * c
                const pad = this.numbers.UNITS[u.type].radius + 0.2
                const ax = Math.min(Math.max(lx, rect[0] * c - pad), (rect[2] + 1) * c + pad), az = Math.min(Math.max(lz, rect[1] * c - pad), (rect[3] + 1) * c + pad)
                end = [ax, az]
            }
            u.path = this.grid.smooth(r.tiles, u.x, u.z, u.owner, r.partial ? undefined : end)
            u.pathI = 0
            u.stuckT = 0
            u.stuckX = u.x; u.stuckZ = u.z
        }
        const path = u.path
        if (u.pathI * 2 >= path.length) { if (u.squeezes) { u.squeezes = false; u.wantPath = true; return false } return true }
        const tx = path[u.pathI * 2], tz = path[u.pathI * 2 + 1]
        const dx = tx - u.x, dz = tz - u.z, d = Math.hypot(dx, dz)
        const step = this.speedOf(u) * DT
        if (d <= step) {
            u.x = tx; u.z = tz
            u.pathI++
            if (u.pathI * 2 >= path.length && !u.squeezes) return true
        } else {
            u.x += dx / d * step
            u.z += dz / d * step
            u.angle = Math.atan2(dx, dz)
        }
        this._setAnim(u, u.carryN > 0 ? 'carry' : 'walk')
        this._separate(u)
        // stuck: less than a third of the way it should have gone in two seconds: a new path (three times, then give up)
        u.stuckT += DT
        if (u.stuckT > 2) {
            const moved = Math.hypot(u.x - u.stuckX, u.z - u.stuckZ)
            if (moved < this.speedOf(u) * 2 * 0.3) {
                u.stuckN++
                if (u.stuckN > 3) { u.path = []; return true }
                u.wantPath = true
            }
            u.stuckT = 0
            u.stuckX = u.x; u.stuckZ = u.z
        }
        return false
    }

    /** the nearest square from which one can get to a place, for someone shut in (metres; null: there is none near) */
    private _wayOut(u: Unit, x0: number, z0: number, x1: number, z1: number, reach: number): [number, number] | null {
        const c = this._cell, sx = Math.floor(u.x / c), sz = Math.floor(u.z / c)
        let tries = 0
        for (let r = 2; r <= 9 && tries < 14; r++) for (let k = 0; k < 16 && tries < 14; k++) {
            const a = k / 16 * Math.PI * 2, x = sx + Math.round(Math.cos(a) * r), z = sz + Math.round(Math.sin(a) * r)
            if (!this.grid.passable(x, z, u.owner)) continue
            tries++
            const f = this.grid.find(x, z, x0, z0, x1, z1, u.owner, reach, 24000)
            if (f && (!f.partial || this.grid.expanded > 2000)) return [(x + 0.5) * c, (z + 0.5) * c]
        }
        return null
    }
    /** Units push apart a little (not into solid tiles) */
    /** How many a building shelters */
    capacity(b: Building) {
        return !b.done ? 0 : b.type === 'hall' ? 15 : b.type === 'tower' ? 6 : b.type === 'house' ? 3 : 0
    }

    private _doGarrison(u: Unit, o: Order) {
        const b = this.buildings.get(o.target!)
        if (!b || b.owner !== u.owner || b.garrison.length >= this.capacity(b)) {
            // full or gone: the nearest other with room
            const other = this.shelterFor(u)
            if (other && other.id !== b?.id) return this._setOrder(u, {kind: 'garrison', target: other.id})
            const r = u.resume
            u.resume = undefined
            return this._setOrder(u, r ?? null)
        }
        if (this.gap(u, b) > 0.8) {
            this._walk(u, b.x, b.z, this._rectOf(b), 1)
            if (u.path && u.pathI * 2 >= u.path.length) { u.stuckN++; u.path = null; if (u.stuckN > 4) return this._next(u) }
            return
        }
        u.inside = b.id
        u.path = null
        u.order = null
        u.queue.length = 0
        b.garrison.push(u.id)
        this._setAnim(u, 'idle')
    }

    /** The nearest building of its owner with room for a unit */
    shelterFor(u: Unit): Building | undefined {
        let best: Building | undefined, bd = Infinity
        for (const b of this.buildings.values()) {
            if (b.owner !== u.owner || b.garrison.length >= this.capacity(b)) continue
            const d = Math.hypot(b.x - u.x, b.z - u.z) * (b.type === 'house' ? 1.5 : 1)
            if (d < bd) { bd = d; best = b }
        }
        return best
    }

    /** Sends everyone out of a building, back to what they were doing */
    eject(b: Building) {
        for (const id of b.garrison) {
            const u = this.units.get(id)
            if (!u) continue
            u.inside = undefined
            const [x, z] = this._spawnPoint(b, b.x, b.z - b.h * TILE)
            u.x = u.px = x + (this.rng.next() - 0.5) * 1.5
            u.z = u.pz = z + (this.rng.next() - 0.5) * 1.5
            const r = u.resume
            u.resume = undefined
            this._setOrder(u, r ?? null)
            // nothing to go back to: the work it did last (the nearest of its kind)
            if (!u.order && u.type === 'folk' && u.gatherType) {
                const n = this.findWork(u)
                if (n) this._setOrder(u, {kind: 'gather', target: n.id})
            }
        }
        b.garrison = []
    }

    /** The horn: every Folk near a shelter goes in (and comes back out when it sounds the all-clear) */
    private _horn(p: number, on: boolean) {
        if (!on) {
            for (const b of this.buildings.values()) if (b.owner === p && b.garrison.length) this.eject(b)
            return
        }
        for (const u of this.units.values()) {
            if (u.owner !== p || u.type !== 'folk' || u.inside !== undefined) continue
            const b = this.shelterFor(u)
            if (!b || Math.hypot(b.x - u.x, b.z - u.z) > 60) continue
            // (a trip to the store counts as the gathering it was part of: the queued gather after it)
            u.resume = u.order?.kind === 'garrison' ? u.resume : u.order?.kind === 'drop' && u.queue[0] ? u.queue[0] : u.order ?? undefined
            this._setOrder(u, {kind: 'garrison', target: b.id})
        }
    }

    private _separate(u: Unit) {
        const r = this.numbers.UNITS[u.type].radius
        let px = 0, pz = 0
        this.unitsNear(u.x, u.z, r + 1.2, (o, d2) => {
            if (o === u) return
            const min = r + this.numbers.UNITS[o.type].radius
            if (d2 >= min * min || d2 < 1e-6) return
            const d = Math.sqrt(d2), k = (min - d) / min * 0.25
            px += (u.x - o.x) / d * k
            pz += (u.z - o.z) / d * k
            // (on one line towards each other they would stand there for good: each a step to the right)
            const hx = Math.sin(u.angle), hz = Math.cos(u.angle)
            if (this.life && ((o.x - u.x) * hx + (o.z - u.z) * hz) / d > 0.6) { px -= hz * 0.08; pz += hx * 0.08 }
        })
        if (!px && !pz) return
        const nx = u.x + px, nz = u.z + pz
        if (this._free(nx, nz, u.owner)) { u.x = nx; u.z = nz }
    }

    private _doMove(u: Unit, o: Order) {
        if (o.attackMove && (this.tick + u.id) % 5 === 0) {
            const t = this.nearestEnemy(u.owner, u.x, u.z, this.sightOf(u), false)
            if (t) {
                // fight, then go on
                u.queue.unshift({...o})
                this._setOrder(u, {kind: 'attack', target: t.id})
                return
            }
        }
        if (this._walk(u, o.x!, o.z!)) this._next(u)
    }

    /** Distance from a unit's edge to an entity's edge (a building's footprint, a node's tile) */
    gap(u: Unit, e: Entity): number {
        const r = this.numbers.UNITS[u.type].radius
        if (e.kind === 'unit') return Math.hypot(e.x - u.x, e.z - u.z) - r - this.numbers.UNITS[e.type].radius
        if (e.kind === 'building') {
            return this._from(u, this._rectOf(e)!) - r
        }
        if (e.type === 'deer') return Math.hypot(e.x - u.x, e.z - u.z) - r - 0.6
        if (e.wide !== undefined) return this._from(u, this._rectOf(e)!) - r
        const x0 = e.tx * TILE, z0 = e.tz * TILE
        const dx = Math.max(x0 - u.x, 0, u.x - x0 - TILE), dz = Math.max(z0 - u.z, 0, u.z - z0 - TILE)
        return Math.hypot(dx, dz) - r
    }

    /** how far from the walking squares something closes (one stands beside those, not beside its walls) */
    private _from(u: Unit, [x0, z0, x1, z1]: [number, number, number, number]): number {
        const c = this._cell
        return Math.hypot(Math.max(x0 * c - u.x, 0, u.x - (x1 + 1) * c), Math.max(z0 * c - u.z, 0, u.z - (z1 + 1) * c))
    }
    private _rectOf(e: Entity): [number, number, number, number] | undefined {
        const n = this._fine, c = this._cell
        if (e.kind === 'building') { const h = this.houseOf(e); return [Math.floor(h.x0 / c), Math.floor(h.z0 / c), Math.ceil(h.x1 / c) - 1, Math.ceil(h.z1 / c) - 1] }
        if (e.kind === 'node' && e.wide !== undefined) return [Math.floor((e.x - e.wide / 2) / c), Math.floor((e.z - e.wide / 2) / c), Math.ceil((e.x + e.wide / 2) / c) - 1, Math.ceil((e.z + e.wide / 2) / c) - 1]
        if (e.kind === 'node' && e.type !== 'deer') return [e.tx * n, e.tz * n, e.tx * n + n - 1, e.tz * n + n - 1]
        return undefined
    }
    /** what one works at and is let in at: a building's house, or its whole lot */
    houseOf(b: Building): Box { return this.shapes.house?.(b) ?? {x0: b.tx * TILE, z0: b.tz * TILE, x1: (b.tx + b.w) * TILE, z1: (b.tz + b.h) * TILE} }

    private _doAttack(u: Unit, o: Order) {
        const t = this.entities.get(o.target!)
        const alive = t && (t.kind === 'node' ? t.type === 'deer' && t.alive : t.hp > 0)
        if (!t || !alive) {
            // the target is gone: soldiers look for the next one near
            if (u.type !== 'folk' && !u.queue.length) {
                const n = this.numbers.UNITS[u.type].siegeOnly ? this.nearestEnemyBuilding(u.owner, u.x, u.z, this.sightOf(u)) : this.nearestEnemy(u.owner, u.x, u.z, this.sightOf(u), true)
                if (n) { this._setOrder(u, {kind: 'attack', target: n.id}); return }
            }
            return this._next(u)
        }
        if (t.kind === 'node') {
            // a hunt: a throw from a few metres kills the deer; then it is gathered
            if (Math.hypot(t.x - u.x, t.z - u.z) < 7) {
                t.alive = false
                this.events.push({e: 'hunt', id: t.id})
                return this._setOrder(u, u.type === 'folk' ? {kind: 'gather', target: t.id} : null)
            }
            if ((this.tick + u.id) % 10 === 0) u.wantPath = true
            this._walk(u, t.x, t.z)
            return
        }
        const d = this.numbers.UNITS[u.type]
        if (d.siegeOnly && t.kind !== 'building') return this._next(u)
        const range = this.rangeOf(u)
        const g = this.gap(u, t)
        // archers step back from a blade between their shots
        if (d.projectile === 'arrow' && t.kind === 'unit' && this.numbers.UNITS[t.type].range < 2 && g < 2.2 && u.cooldown > 0.5) {
            const dx = u.x - t.x, dz = u.z - t.z, l = Math.hypot(dx, dz) || 1
            const nx = u.x + dx / l * this.speedOf(u) * DT, nz = u.z + dz / l * this.speedOf(u) * DT
            if (this._free(nx, nz, u.owner)) { u.x = nx; u.z = nz; this._setAnim(u, 'walk'); u.path = null; return }
        }
        if (g <= range + 0.15 && (!d.minRange || g >= d.minRange)) {
            u.path = null
            u.angle = Math.atan2((t.kind === 'building' ? t.x : t.x) - u.x, t.z - u.z)
            this._setAnim(u, 'attack')
            if (u.cooldown <= 0) {
                u.cooldown = this.rateOf(u)
                u.animAt = this.time
                if (d.projectile) {
                    this._launch(u.owner, u.id, u.x, u.z, heightAt(this.map, u.x, u.z) + 1.5, t, d.projectile, this.attackOf(u), d.kind, d.bonus, d.splash ?? 0, d.projectileSpeed ?? 20)
                    this.events.push({e: 'shoot', id: u.id, kind: d.projectile, owner: u.owner})
                } else {
                    this.events.push({e: 'swing', id: u.id, owner: u.owner, target: t.id})
                    this._hurt(t, this.damageOf(this.attackOf(u), d.kind, d.bonus, t), u.owner, u.id)
                }
            }
            return
        }
        if (d.minRange && g < d.minRange) {
            // too close for an engine: back off
            const dx = u.x - t.x, dz = u.z - t.z, l = Math.hypot(dx, dz) || 1
            this._walk(u, u.x + dx / l * 4, u.z + dz / l * 4)
            return
        }
        // a moving target: a new path now and then
        if (t.kind === 'unit' && (this.tick + u.id) % 12 === 0) u.wantPath = true
        const rect = this._rectOf(t)
        if (this._walk(u, t.x, t.z, rect, 1) && u.path && u.pathI * 2 >= u.path.length) {
            // arrived where the path ends but not in reach (blocked by other units): try again soon
            if (this.gap(u, t) > range + 1) u.wantPath = true
        }
    }

    damageOf(attack: number, kind: 'melee' | 'pierce', bonus: Partial<Record<Target, number>>, t: Unit | Building): number {
        const armour = t.kind === 'unit' ? this.armourOf(t)[kind === 'melee' ? 0 : 1] : this.numbers.BUILDINGS[t.type].armour[kind === 'melee' ? 0 : 1] + (this.players[t.owner].age >= 1 && (t.type === 'wall' || t.type === 'gate' || t.type === 'tower') ? 2 : 0)
        return Math.max(1, attack + (bonus[this.classOf(t)] ?? 0) - armour)
    }

    private _hurt(t: Unit | Building, amount: number, by: number, from: number) {
        t.hp -= amount
        t.hitAt = this.time
        this.events.push({e: 'hit', id: t.id, by: from, x: t.x, z: t.z, amount, building: t.kind === 'building'})
        const p = this.players[t.owner]
        if (this.time - p.lastAttacked > 12) this.events.push({e: 'attacked', owner: t.owner, x: t.x, z: t.z})
        p.lastAttacked = this.time
        p.lastAttackAt = [t.x, t.z]
        if (t.kind === 'unit') {
            // struck while idle or working: soldiers strike back, villagers run home
            if (t.hp > 0) {
                const attacker = this.entities.get(from)
                if (attacker && attacker.kind === 'unit' && t.type !== 'folk' && (!t.order || t.order.kind !== 'attack') && !this.numbers.UNITS[t.type].siegeOnly) this._setOrder(t, {kind: 'attack', target: attacker.id})
            }
            if (t.hp <= 0) this._kill(t, by)
        } else if (t.hp <= 0) {
            if (by >= 0) { this.players[by].stats.razed++ }
            this._removeBuilding(t, true)
        } else if (t.type === 'monument' && t.done && t.hp < t.maxHp * 0.25 && t.litAt !== undefined) {
            // a badly damaged spire goes dark: its time starts again when it is repaired
            t.litAt = undefined
        }
    }

    private _kill(u: Unit, by: number) {
        u.hp = 0
        this.units.delete(u.id)
        this.entities.delete(u.id)
        this.players[u.owner].stats.lost++
        if (by >= 0 && this.players[by]) this.players[by].stats.killed++
        this.events.push({e: 'death', id: u.id, type: u.type, owner: u.owner, x: u.x, z: u.z, angle: u.angle})
        this.updatePop()
    }

    private _launch(owner: number, from: number, x: number, z: number, y: number, t: Unit | Building, kind: 'arrow' | 'stone', damage: number,
        dkind: 'melee' | 'pierce', bonus: Partial<Record<Target, number>>, splash: number, speed: number) {
        // aim where the target will be (a walking unit: its velocity over the flight), near the middle of a building
        let ax = t.x, az = t.z
        const dist = Math.hypot(ax - x, az - z)
        const flight = Math.max(0.25, dist / speed)
        if (t.kind === 'unit') { ax += (t.x - t.px) * TICK_RATE * flight; az += (t.z - t.pz) * TICK_RATE * flight } else { ax += (this.rng.next() - 0.5) * t.w * TILE * 0.5; az += (this.rng.next() - 0.5) * t.h * TILE * 0.5 }
        const ty = heightAt(this.map, ax, az) + (t.kind === 'unit' ? 1 : 3)
        this.projectiles.push({id: this.nextId++, kind, owner, from, x, z, y, sx: x, sz: z, sy: y, tx: ax, tz: az, ty, target: t.id, t: 0, flight, damage, dkind, bonus, splash})
    }

    private _stepProjectiles() {
        const keep: Projectile[] = []
        for (const pr of this.projectiles) {
            pr.t += DT
            const k = Math.min(1, pr.t / pr.flight)
            pr.x = pr.sx + (pr.tx - pr.sx) * k
            pr.z = pr.sz + (pr.tz - pr.sz) * k
            pr.y = pr.sy + (pr.ty - pr.sy) * k + Math.sin(k * Math.PI) * pr.flight * (pr.kind === 'stone' ? 6 : 2.2)
            if (k < 1) { keep.push(pr); continue }
            this.events.push({e: 'impact', x: pr.tx, z: pr.tz, kind: pr.kind})
            if (pr.splash > 0) {
                // a stone: everything enemy within the splash, buildings whose footprint it falls on
                this.unitsNear(pr.tx, pr.tz, pr.splash + 0.7, u => {
                    if (this.enemies(pr.owner, u.owner)) this._hurt(u, this.damageOf(pr.damage, pr.dkind, pr.bonus, u), pr.owner, pr.from)
                })
                const b = this.buildings.get(this.occupied[Math.floor(pr.tz / TILE) * this.map.w + Math.floor(pr.tx / TILE)] ?? 0)
                const t = this.entities.get(pr.target)
                const hitB = b ?? (t?.kind === 'building' ? t : undefined)
                if (hitB && this.enemies(pr.owner, hitB.owner) && hitB.hp > 0) this._hurt(hitB, this.damageOf(pr.damage, pr.dkind, pr.bonus, hitB), pr.owner, pr.from)
            } else {
                const t = this.entities.get(pr.target)
                if (t && t.kind !== 'node' && t.hp > 0) {
                    // an arrow hits what it was shot at when that is still near where it lands (a unit that ran is missed)
                    const near = t.kind === 'building' || Math.hypot(t.x - pr.tx, t.z - pr.tz) < 1.6
                    if (near) this._hurt(t, this.damageOf(pr.damage, pr.dkind, pr.bonus, t), pr.owner, pr.from)
                }
            }
        }
        this.projectiles = keep
    }

    private _doGather(u: Unit, o: Order) {
        if (u.type !== 'folk') return this._next(u)
        const t = this.entities.get(o.target!)
        const valid = t && (t.kind === 'node' || (t.kind === 'building' && t.type === 'farm' && t.done && t.owner === u.owner))
        if (!valid) {
            // gone: the nearest of the same kind, else drop what is carried
            const n = this.findWork(u)
            if (n) return this._setOrder(u, {kind: 'gather', target: n.id, ...this.life ? {why: 'gathering-rule.4'} : {}})
            if (this.life && u.gatherType) this.events.push({e: 'none', id: u.id, res: u.gatherType === 'farm' ? 'food' : NODE_RES[u.gatherType]})
            if (u.carryN > 0) return this._setOrder(u, {kind: 'drop'})
            return this._next(u)
        }
        const res: Res = t.kind === 'node' ? NODE_RES[t.type] : 'food'
        // carrying something else, or full: to the drop site first
        if ((u.carryN > 0 && u.carry !== res) || u.carryN >= this.carryCap(u.owner)) {
            u.queue.unshift({kind: 'gather', target: t.id, ...this.life ? {why: 'delivery-rule.3'} : {}})
            return this._setOrder(u, {kind: 'drop'})
        }
        if (t.kind === 'node' && t.type === 'deer' && t.alive) {
            u.queue.unshift({kind: 'gather', target: t.id})
            return this._setOrder(u, {kind: 'attack', target: t.id})
        }
        if (t.kind === 'building') {
            // a field: two farmers at most (the first two to be sent stay: by id); inside it
            const inside0 = u.x > t.tx * TILE && u.x < (t.tx + t.w) * TILE && u.z > t.tz * TILE && u.z < (t.tz + t.h) * TILE
            const workers = this.farmers(t, u)
            if (workers >= this.farmWorkers(t) && !inside0) {
                let before = 0
                for (const f of this.units.values()) if (f !== u && f.id < u.id && f.order?.kind === 'gather' && f.order.target === t.id) before++
                if (before >= this.farmWorkers(t)) {
                    const other = this._findFarm(u)
                    if (other) return this._setOrder(u, {kind: 'gather', target: other.id})
                    return this._next(u)
                }
            }
            if (t.food <= 0) {
                if (!(this.players[u.owner].autoReseed && this._reseed(t))) {
                    this.events.push({e: 'fallow', id: t.id, owner: u.owner})
                    return this._next(u)
                }
            }
            // (with `Life`: among the grain, and from place to place in their half of it)
            if (this.life) {
                const k = u.slot && u.slot[0] < t.x ? 0 : u.slot ? 1 : workers
                if (!u.slot || this.tick >= (u.until ?? 0) && u.anim === 'gather') {
                    u.slot = [t.x + (k % 2 ? 1 : -1) * (1 + this.rng.next() * Math.max(0, t.w * TILE / 2 - 2.4)), t.z + (this.rng.next() - 0.5) * Math.max(0, t.h * TILE - 3)]
                    u.wantPath = true
                    u.until = this.tick + 140 + this.rng.int(80)
                }
                if (Math.hypot(u.x - u.slot[0], u.z - u.slot[1]) > 0.35 && !this._walk(u, u.slot[0], u.slot[1])) return
                u.path = null
                if (this._onLot(u, t)) this._work(u, t, 'farm', res, Math.min(t.food, this.gatherRate(u.owner, 'farm') * DT))
                else { u.slot = undefined; if (++u.stuckN > 4) return this._next(u) }
                return
            }
            const inside = u.x > t.tx * TILE + 0.6 && u.x < (t.tx + t.w) * TILE - 0.6 && u.z > t.tz * TILE + 0.6 && u.z < (t.tz + t.h) * TILE - 0.6
            if (!inside) {
                if (!u.slot) {
                    // a spot of its own in the field: one half each
                    const k = workers
                    u.slot = [t.x + (k % 2 ? 2.6 : -2.6), t.z + (this.rng.next() - 0.5) * 5]
                    u.wantPath = true
                }
                this._walk(u, u.slot[0], u.slot[1])
                if (u.path && u.pathI * 2 >= u.path.length && !inside) {
                    u.slot = undefined
                    u.path = null
                }
                return
            }
            this._work(u, t, 'farm', res, Math.min(t.food, this.gatherRate(u.owner, 'farm') * DT))
            // walking the rows a little
            return
        }
        const g = this.gap(u, t)
        if (g > (t.type === 'fish' ? 1.6 : t.type === 'deer' ? 0.6 : 0.8)) {
            if (t.type === 'deer' && (this.tick + u.id) % 10 === 0) u.wantPath = true
            this._walk(u, t.x, t.z, this._rectOf(t), 1)
            if (u.path && u.pathI * 2 >= u.path.length) {
                // cannot reach it (boxed in): something else of the kind
                u.stuckN += this.life ? 2 : 1
                u.path = null
                if (u.stuckN > 3) {
                    // (nobody else tries it for a while)
                    if (this.life) { this.events.push({e: 'blocked', id: u.id}); if (t.kind === 'node') t.noWay = this.time + 60 }
                    const n = this.findWork(u, t.id)
                    if (n) return this._setOrder(u, {kind: 'gather', target: n.id})
                    if (this.life && u.carryN > 0) return this._setOrder(u, {kind: 'drop'})
                    return this._next(u)
                }
            }
            return
        }
        u.path = null
        u.angle = Math.atan2(t.x - u.x, t.z - u.z)
        if (t.type === 'tree' && t.alive) { t.alive = false; this.events.push({e: 'fell', id: t.id}) }
        this._work(u, t, t.type, res, Math.min(t.amount, this.gatherRate(u.owner, t.type) * DT))
    }

    /** it stands on a building's lot */
    private _onLot(u: Unit, b: Building) { return u.x > b.tx * TILE && u.x < (b.tx + b.w) * TILE && u.z > b.tz * TILE && u.z < (b.tz + b.h) * TILE }

    private _work(u: Unit, t: ResourceNode | Building, what: NodeType | 'farm', res: Res, amount: number) {
        // (no more than fits in the hands; the older game takes a little too much)
        if (this.life) amount = Math.min(amount, this.carryCap(u.owner) - u.carryN)
        this._setAnim(u, 'gather')
        u.carry = res
        u.carryN += amount
        if (t.kind === 'node') {
            t.amount -= amount
            if (t.amount <= 0.001) this._removeNode(t)
        } else t.food -= amount
        if ((this.tick + u.id) % 15 === 0) this.events.push({e: 'work', id: u.id, what, x: t.x, z: t.z})
        if (u.carryN >= this.carryCap(u.owner) - 1e-6) {
            u.queue.unshift({kind: 'gather', target: t.id, ...this.life ? {why: 'delivery-rule.3'} : {}})
            this._setOrder(u, {kind: 'drop'})
        }
    }

    /** Farmers on a field other than u */
    farmers(f: Building, except?: Unit): number {
        const n = this._gatherers.get(f.id) ?? 0
        return except?.order?.kind === 'gather' && except.order.target === f.id ? n - 1 : n
    }

    private _findFarm(u: Unit): Building | undefined {
        let best: Building | undefined, bd = Infinity
        for (const b of this.buildings.values()) {
            if (b.owner !== u.owner || b.type !== 'farm' || !b.done) continue
            if (this.farmers(b, u) >= this.farmWorkers(b)) continue
            const d = Math.hypot(b.x - u.x, b.z - u.z)
            if (d < bd && d < 40) { bd = d; best = b }
        }
        return best
    }

    /** Work like the last: the nearest node of the type (or a free field), within reach */
    findWork(u: Unit, except?: number): ResourceNode | Building | undefined {
        const type = u.gatherType
        if (!type) return undefined
        if (type === 'farm') return this._findFarm(u)
        return this.nearestNode(u.owner, type, u.x, u.z, this.life?.num('gathering-rule', 'looks') ?? 24, except, n => this.crowd(n, u) * 3)
    }

    /** The nearest node of a type within r metres (a known one: explored), on the tile grid in rings */
    nearestNode(p: number, type: NodeType | Res, x: number, z: number, r: number, except?: number, penalty?: (n: ResourceNode) => number): ResourceNode | undefined {
        let best: ResourceNode | undefined, bd = Infinity
        const match = (n: ResourceNode) => n.type === type || NODE_RES[n.type] === type
        if (type === 'deer' || type === 'food' || this._loose) {
            for (const n of this.nodes.values()) {
                if (n.id === except || !match(n) || (n.noWay ?? 0) > this.time) continue
                const d = Math.hypot(n.x - x, n.z - z) + (penalty?.(n) ?? 0)
                if (d < r && d < bd && this.players[p].explored[n.tz * this.map.w + n.tx]) { bd = d; best = n }
            }
            return best
        }
        const R = Math.ceil(r / TILE), cx = Math.floor(x / TILE), cz = Math.floor(z / TILE)
        const m = this.map, pl = this.players[p]
        for (let ring = 0; ring <= R; ring++) {
            for (let dz = -ring; dz <= ring; dz++) for (let dx = -ring; dx <= ring; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue
                const tx = cx + dx, tz = cz + dz
                if (tx < 0 || tz < 0 || tx >= m.w || tz >= m.h) continue
                const id = this.nodeAt[tz * m.w + tx]
                if (!id || id === except) continue
                const n = this.nodes.get(id)!
                if (!match(n) || !pl.explored[tz * m.w + tx]) continue
                const d = Math.hypot(n.x - x, n.z - z) + (penalty?.(n) ?? 0)
                if (d < bd) { bd = d; best = n }
            }
            if (best && ring * TILE > bd) break
        }
        return best
    }

    /** How many of a player's villagers (other than u) gather a node */
    crowd(n: ResourceNode, u?: Unit): number {
        const k = this._gatherers.get(n.id) ?? 0
        return u?.order?.kind === 'gather' && u.order.target === n.id ? k - 1 : k
    }

    /** The nearest finished drop site of the player taking `res` */
    nearestDrop(p: number, res: Res, x: number, z: number): Building | undefined {
        let best: Building | undefined, bd = Infinity
        for (const b of this.buildings.values()) {
            if (b.owner !== p || !b.done || !this.numbers.BUILDINGS[b.type].drop?.includes(res)) continue
            const d = Math.hypot(b.x - x, b.z - z) - Math.max(b.w, b.h)
            if (d < bd) { bd = d; best = b }
        }
        return best
    }

    private _doDrop(u: Unit, o: Order) {
        if (!u.carry || u.carryN <= 0) return this._next(u)
        if (this.life && !this.life.on('delivery-rule')) { this._full(u); return }
        let b = o.target !== undefined ? this.buildings.get(o.target) : undefined
        if (!b || b.owner !== u.owner || !b.done) {
            b = this.nearestDrop(u.owner, u.carry, u.x, u.z)
            if (!b) { if (this.life) this._full(u); this._setAnim(u, 'idle'); return }
            o.target = b.id
            u.wantPath = true
        }
        if (this.gap(u, b) > 0.8) {
            this._walk(u, b.x, b.z, this._rectOf(b), 1)
            if (u.path && u.pathI * 2 >= u.path.length) { u.stuckN++; u.path = null; if (u.stuckN > 4) return this._next(u) }
            return
        }
        const p = this.players[u.owner]
        const n = u.carryN
        p.res[u.carry] += n
        p.stats.gathered[u.carry] += n
        p.income += n
        this.events.push({e: 'drop', id: u.id, res: u.carry, amount: n, owner: u.owner})
        u.carryN = 0
        u.carry = null
        this._next(u)
    }

    /** hands full and nowhere to go with it: said now and then */
    private _full(u: Unit) {
        this._setAnim(u, 'idle')
        u.path = null
        if (this.time < (u.until ?? 0)) return
        u.until = this.time + 9
        this.events.push({e: 'full', id: u.id, res: u.carry!})
    }

    private _doBuild(u: Unit, o: Order) {
        if (u.type !== 'folk') return this._next(u)
        const b = this.buildings.get(o.target!)
        if (!b || b.owner !== u.owner || (b.done && b.hp >= b.maxHp)) {
            // done: the next foundation near, else work by it (a drop site: its resource; a field: farm it)
            if (b && b.done && !u.queue.length) {
                if (b.type === 'farm' && (this.life?.on('farming-rule') ?? true)) return this._setOrder(u, {kind: 'gather', target: b.id})
                const near = this._nearbyFoundation(u)
                if (near) return this._setOrder(u, {kind: 'build', target: near.id})
                const drop = this.numbers.BUILDINGS[b.type].drop
                if (drop && drop.length < 4) {
                    for (const r of drop) {
                        const n = this.nearestNode(u.owner, r, b.x, b.z, 20)
                        if (n) return this._setOrder(u, {kind: 'gather', target: n.id})
                    }
                }
            }
            return this._next(u)
        }
        if (this.gap(u, b) > 0.8) {
            this._walk(u, b.x, b.z, this._rectOf(b), 1)
            if (u.path && u.pathI * 2 >= u.path.length) { u.stuckN++; u.path = null; if (u.stuckN > 4) return this._next(u) }
            return
        }
        u.path = null
        u.angle = Math.atan2(b.x - u.x, b.z - u.z)
        this._setAnim(u, 'build')
        if ((this.tick + u.id) % 12 === 0) this.events.push({e: 'work', id: u.id, what: b.done ? 'repair' : 'build', x: b.x, z: b.z})
        if (!b.done) {
            // builders together are faster, less than in proportion: n^0.75
            const n = this._builders(b)
            const rate = DT / this.numbers.BUILDINGS[b.type].build * Math.pow(n, 0.75) / n
            const before = b.progress
            b.progress = Math.min(1, b.progress + rate)
            b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.9 * (b.progress - before))
            if (b.type === 'monument' && Math.floor(b.progress * 3) !== Math.floor(before * 3)) this.updateLevels(b.owner)
            if (b.progress >= 1) this._onBuilt(b)
        } else {
            // repair: 4 hp a second, a quarter of the cost for the whole health
            const cost = scaleCost(this.costOf(u.owner, b.type), 0.25 * 4 * DT / b.maxHp)
            if (!this.canAfford(u.owner, cost)) return this._next(u)
            this._pay(u.owner, cost)
            b.hp = Math.min(b.maxHp, b.hp + 4 * DT * (b.type === 'wall' ? 3 : 1))
            if (b.type === 'monument' && b.hp >= b.maxHp * 0.6 && b.litAt === undefined) { b.litAt = this.time; this.events.push({e: 'lit', id: b.id, owner: b.owner}) }
        }
    }

    private _builders(b: Building): number {
        return Math.max(1, this._building.get(b.id) ?? 0)
    }

    private _nearbyFoundation(u: Unit): Building | undefined {
        let best: Building | undefined, bd = 30
        for (const b of this.buildings.values()) {
            if (b.owner !== u.owner || b.done) continue
            const d = Math.hypot(b.x - u.x, b.z - u.z)
            if (d < bd) { bd = d; best = b }
        }
        return best
    }

    /** The nearest enemy unit or building in r (units first: a soldier fights soldiers before walls) */
    nearestEnemy(p: number, x: number, z: number, r: number, buildingsToo: boolean): Unit | Building | undefined {
        const u = this.nearestEnemyUnit(p, x, z, r)
        if (u) return u
        return buildingsToo ? this.nearestEnemyBuilding(p, x, z, r) : this.nearestEnemyBuilding(p, x, z, r, true)
    }

    nearestEnemyUnit(p: number, x: number, z: number, r: number): Unit | undefined {
        let best: Unit | undefined, bd = Infinity
        const vis = this.players[p].visible
        this.unitsNear(x, z, r, (u, d2) => {
            if (!this.enemies(p, u.owner)) return
            if (!vis[Math.floor(u.z / TILE) * this.map.w + Math.floor(u.x / TILE)]) return
            // soldiers before villagers
            const w = d2 * (u.type === 'folk' ? 1.6 : 1)
            if (w < bd) { bd = w; best = u }
        })
        return best
    }

    /** The nearest enemy building in r; `armed`: only those that fight back or train (towers, halls, yards) */
    nearestEnemyBuilding(p: number, x: number, z: number, r: number, armed = false): Building | undefined {
        let best: Building | undefined, bd = Infinity
        const pl = this.players[p]
        for (const b of this.buildings.values()) {
            if (!this.enemies(p, b.owner)) continue
            if (armed && !this.numbers.BUILDINGS[b.type].attack) continue
            if (!pl.explored[b.tz * this.map.w + b.tx]) continue
            const dx = Math.max(b.tx * TILE - x, 0, x - (b.tx + b.w) * TILE), dz = Math.max(b.tz * TILE - z, 0, z - (b.tz + b.h) * TILE)
            const d = Math.hypot(dx, dz) + (b.type === 'wall' ? 6 : 0)
            if (d < r && d < bd) { bd = d; best = b }
        }
        return best
    }

    // ── Deer wander round their herd's spot

    private _stepDeer() {
        for (const n of this.nodes.values()) {
            if (n.type !== 'deer' || !n.alive) continue
            n.px = n.x; n.pz = n.z
            if (((this.tick + n.id) % 40) === 0 && this.rng.next() < 0.3) {
                n.angle = this.rng.next() * Math.PI * 2
            }
            if (((this.tick + n.id) % 40) < 12) {
                const nx = n.x + Math.sin(n.angle) * 0.6 * DT, nz = n.z + Math.cos(n.angle) * 0.6 * DT
                if (Math.hypot(nx - n.homeX, nz - n.homeZ) < 5 && this._free(nx, nz)) {
                    n.x = nx; n.z = nz
                    n.tx = Math.floor(nx / TILE); n.tz = Math.floor(nz / TILE)
                } else n.angle += Math.PI * 0.7
            }
        }
    }

    // ── Vision, population, economy, defeat

    private _stamp(arr: Uint8Array, x: number, z: number, r: number) {
        const m = this.map
        const cx = x / TILE, cz = z / TILE, R = r / TILE, R2 = R * R
        const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(m.w - 1, Math.ceil(cx + R))
        const z0 = Math.max(0, Math.floor(cz - R)), z1 = Math.min(m.h - 1, Math.ceil(cz + R))
        for (let tz = z0; tz <= z1; tz++) {
            const dz = tz + 0.5 - cz
            for (let tx = x0; tx <= x1; tx++) {
                const dx = tx + 0.5 - cx
                if (dx * dx + dz * dz <= R2) arr[tz * m.w + tx] = 1
            }
        }
    }

    updateVision() {
        for (const p of this.players) {
            if (this.options.revealMap || p.ai === 'hard') { p.visible.fill(1); p.explored.fill(1); continue }
            p.visible.fill(0)
        }
        for (const u of this.units.values()) {
            const p = this.players[u.owner]
            if (this.options.revealMap || p.ai === 'hard' || u.inside !== undefined) continue
            this._stamp(p.visible, u.x, u.z, this.sightOf(u))
        }
        for (const b of this.buildings.values()) {
            const p = this.players[b.owner]
            if (this.options.revealMap || p.ai === 'hard') continue
            this._stamp(p.visible, b.x, b.z, this.sightOf(b) + Math.max(b.w, b.h) * TILE / 2)
        }
        // allies share what they see
        for (const p of this.players) for (const q of this.players) {
            if (p === q || p.team !== q.team) continue
            for (let i = 0; i < p.visible.length; i++) if (q.visible[i]) p.visible[i] = 1
        }
        for (const p of this.players) {
            const v = p.visible, e = p.explored
            for (let i = 0; i < v.length; i++) if (v[i]) e[i] = 1
        }
    }

    updatePop() {
        for (const p of this.players) { p.pop = 0; p.popCap = 0 }
        for (const u of this.units.values()) this.players[u.owner].pop++
        for (const b of this.buildings.values()) if (b.done && this.numbers.BUILDINGS[b.type].pop) this.players[b.owner].popCap += this.numbers.BUILDINGS[b.type].pop!
        for (const p of this.players) p.popCap = Math.min(this.numbers.MAX_POP, p.popCap)
    }

    /** Every 30 s: the players' wealth (the grammars' Wealth), the houses' prosperity, the score history */
    private _updateEconomy() {
        for (const p of this.players) {
            const stock = RESOURCES.reduce((s, r) => s + p.res[r], 0)
            const perMin = p.income * 2
            p.income = 0
            const w = quarter(stock / (2500 + 1500 * p.age) * 0.5 + perMin / (350 + 250 * p.age) * 0.5 + p.age * 0.08)
            if (w !== p.wealth) {
                p.wealth = w
                for (const b of this.buildings.values()) if (b.owner === p.id) this.events.push({e: 'level', id: b.id})
            }
            this.updateLevels(p.id)
            let mil = 0, vil = 0
            for (const u of this.units.values()) if (u.owner === p.id) { if (u.type === 'folk') vil++; else mil++ }
            p.stats.history.push({t: this.time, pop: p.pop, mil, vil, score: this.score(p.id)})
        }
    }

    score(p: number): number {
        const pl = this.players[p], s = pl.stats
        const g = s.gathered
        return Math.round((g.food + g.wood + g.stone + g.ore * 1.5) / 10 + s.killed * 8 + s.razed * 25 + s.built * 10 + s.techs * 30 + pl.age * 200)
    }

    private _driftPrices() {
        for (const k of ['food', 'wood', 'stone'] as const) this.prices[k] += (100 - this.prices[k]) * 0.01
    }

    /** Market: buy or sell 100 of a resource for ore at the current price, the market's fee on top */
    tradeQuote(p: number, res: Res, buy: boolean): number {
        if (res === 'ore') return 0
        const fee = 0.3 + this.numbers.FOLK[this.players[p].folk].marketFee - (this.has(p, 'guildcharter') ? 0.12 : 0)
        const price = this.prices[res as 'food']
        return Math.round(buy ? price * (1 + fee) : price * (1 - fee))
    }

    private _trade(p: number, res: Res, buy: boolean) {
        if (res === 'ore') return
        if (![...this.buildings.values()].some(b => b.owner === p && b.type === 'market' && b.done)) return
        const pl = this.players[p], q = this.tradeQuote(p, res, buy)
        if (buy) {
            if (pl.res.ore < q) return
            pl.res.ore -= q
            pl.res[res] += 100
            this.prices[res as 'food'] = Math.min(400, this.prices[res as 'food'] + 5)
        } else {
            if (pl.res[res] < 100) return
            pl.res[res] -= 100
            pl.res.ore += q
            this.prices[res as 'food'] = Math.max(25, this.prices[res as 'food'] - 5)
        }
        this.events.push({e: 'trade', owner: p, res, buy})
    }

    /** The outlaws (if this match has them) */
    get outlaws(): Player | undefined {
        return this.players.find(p => p.neutral)
    }

    /** Every six minutes from the tenth a band of outlaws comes out of the wilds at the edge farthest from every town, for the nearest outlying work (bigger as the game goes on) */
    /** the wall or gate of a player on a tile */
    private _wallAt(p: number, i: number): Building | undefined { const b = this.buildings.get(this.occupied[i]); return b && b.owner === p && b.type === 'wall' ? b : undefined }
    /** `f` as if a player's own walls on these tiles were not there: a gate goes into a wall */
    without<T>(p: number, tiles: number[], f: () => T): T {
        const was = tiles.filter(i => this._wallAt(p, i)).map(i => [i, this.occupied[i]] as const)
        for (const [i] of was) this.occupied[i] = 0
        const r = f()
        for (const [i, id] of was) this.occupied[i] = id
        return r
    }
    /** the walls on these tiles, by their ids */
    wallsOn(p: number, tiles: number[]): number[] { return tiles.flatMap(i => this._wallAt(p, i)?.id ?? []) }

    private _outlawBands() {
        const o = this.outlaws
        if (!o) return
        const t = this.time
        // (when the first come, and how long until the next: `Life` may say)
        const first = (this.life?.num('raiding-rule', 'first') ?? 10) * 60, every = (this.life?.num('raiding-rule', 'every') ?? 6) * 60
        if (this.life && this.tick === Math.round((first - 120) * TICK_RATE)) this.events.push({e: 'outlaws', x: 0, z: 0, n: 0})
        if (t < first || this.tick % (TICK_RATE * 5) !== 0) return
        // their bands at work: those idle go for the nearest settlement building they can see or know
        for (const u of this.units.values()) {
            if (u.owner !== o.id) continue
            // (with `Life` they go home again after a while, and are gone at the edge they came from)
            if (u.leaves && t > u.leaves[2]) {
                if (Math.hypot(u.x - u.leaves[0], u.z - u.leaves[1]) < 9) { this.units.delete(u.id); this.entities.delete(u.id); continue }
                if (u.order?.kind !== 'move' || u.order.attackMove) this._give(u, {kind: 'move', x: u.leaves[0], z: u.leaves[1]}, false)
                continue
            }
            if (u.order) continue
            let best: Building | undefined, bd = Infinity
            for (const b of this.buildings.values()) {
                if (this.players[b.owner].neutral || b.type === 'wall') continue
                const d = Math.hypot(b.x - u.x, b.z - u.z) + (b.type === 'hall' || b.type === 'tower' ? 80 : 0)
                if (d < bd) { bd = d; best = b }
            }
            if (best) this._give(u, {kind: 'move', x: best.x, z: best.z, attackMove: true}, false)
        }
        if (Math.floor((t - first) / every) === Math.floor((t - first - 5) / every) && t > first + 5) return
        // the edge point farthest from every hall
        const halls = [...this.buildings.values()].filter(b => b.type === 'hall')
        if (!halls.length) return
        const W = this.map.w * TILE, H = this.map.h * TILE
        let spot: [number, number] | undefined, sd = -1
        for (let k = 0; k < 24; k++) {
            const a = k / 24 * Math.PI * 2
            const x = W / 2 + Math.cos(a) * W * 0.46, z = H / 2 + Math.sin(a) * H * 0.46
            const free = this._nearestFree(x, z, -1, 8), at = free && this.reachable(halls[0].x, halls[0].z, ...free)
            if (!at) continue
            const d = Math.min(...halls.map(h => Math.hypot(h.x - x, h.z - z)))
            if (d > sd) { sd = d; spot = at }
        }
        if (!spot) return
        const n = Math.min(8, 2 + Math.floor((t - first) / 480))
        const types: UnitType[] = t > first + 900 ? ['hewer', 'yewbow', 'outrider'] : t > first + 300 ? ['hewer', 'yewbow'] : ['hewer']
        for (let i = 0; i < n; i++) {
            const u = this.spawnUnit(o.id, types[i % types.length], spot[0] + (i % 3) * 1.5, spot[1] + Math.floor(i / 3) * 1.5)
            if (this.life) u.leaves = [spot[0], spot[1], t + this.life.num('raiding-rule', 'stay') * 60]
        }
        this.events.push({e: 'outlaws', x: spot[0], z: spot[1], n})
    }

    /** how long one may be without a town hall (seconds) */
    get hallGrace() { return this.life ? this.life.num('winning-rule', 'minutes') * 60 : HALL_GRACE }

    private _checkDefeat() {
        if (this.options.peace || this.life && !this.life.on('winning-rule')) return
        for (const p of this.players) {
            if (!p.alive || p.neutral) continue
            let halls = 0, any = 0
            for (const b of this.buildings.values()) if (b.owner === p.id) { any++; if (b.type === 'hall') halls++ }
            let units = 0
            for (const u of this.units.values()) if (u.owner === p.id) units++
            if (halls) p.hallLostAt = undefined
            else if (p.hallLostAt === undefined) p.hallLostAt = this.time
            const lost = (!halls && this.time - p.hallLostAt! > this.hallGrace) || (!any && !units)
            if (lost) this._defeat(p)
        }
        const teams = new Set(this.players.filter(p => p.alive && !p.neutral).map(p => p.team))
        if (teams.size === 1 && this.players.filter(p => !p.neutral).length > 1) this._win([...teams][0], 'conquest')
    }

    private _defeat(p: Player) {
        p.alive = false
        p.defeatedAt = this.time
        this.events.push({e: 'defeated', owner: p.id})
        // its people scatter, its buildings fall
        for (const u of [...this.units.values()]) if (u.owner === p.id) this._kill(u, -1)
        for (const b of [...this.buildings.values()]) if (b.owner === p.id) this._removeBuilding(b, true)
    }

    private _win(team: number, how: Victory) {
        if (this.winnerTeam !== null) return
        this.winnerTeam = team
        this.winner = this.players.find(p => p.team === team && p.alive)?.id ?? this.players.find(p => p.team === team)!.id
        this.events.push({e: 'victory', owner: this.winner, team, how})
    }

    // ── Queries the page uses

    /** The idle villagers of a player */
    idleFolk(p: number): Unit[] {
        const out: Unit[] = []
        for (const u of this.units.values()) if (u.owner === p && u.type === 'folk' && !u.order && u.inside === undefined && this.time - u.idleSince > 1) out.push(u)
        return out
    }

    /** The building on a tile (its id) or the node, for picking */
    entityAtTile(tx: number, tz: number): Entity | undefined {
        if (tx < 0 || tz < 0 || tx >= this.map.w || tz >= this.map.h) return undefined
        const i = tz * this.map.w + tx
        return this.buildings.get(this.occupied[i]) ?? this.nodes.get(this.nodeAt[i])
    }

    /** The grammar parameters of a building as the game drives them */
    grammarParams(b: Building): Record<string, number> {
        const p = this.players[b.owner]
        const age = p?.age ?? 0
        const damage = 1 - b.hp / b.maxHp
        const lived = Math.min(0.3, 0.1 + (this.time - b.builtAt) / 1200 * 0.2)
        const wear = b.done ? Math.round(Math.min(1, lived + damage * 0.85) * 6) / 6 : 0.1
        const params: Record<string, number> = {
            Age: age, Level: b.level, Wear: Number(wear.toFixed(2)), Wealth: p?.wealth ?? 0.25, Culture: this.numbers.FOLK[p?.folk ?? 'meadow'].culture,
            Stone: Math.round(b.stone * 4) / 4,
        }
        if (b.type === 'farm') params.Growth = b.done ? Math.round(Math.min(b.ripen, b.food / this.farmFood(b.owner, b)) * 5) / 5 : 0
        if (b.type === 'wall') { params.N = b.links[0]; params.E = b.links[1]; params.S = b.links[2]; params.W = b.links[3] }
        return b.look ? {...params, ...b.look} : params
    }
}

/** The quarter turn that faces a building's front (its lot's −Z side) toward a point: a house's door to the square */
export function faceRot(bx: number, bz: number, tx: number, tz: number): number {
    const dx = tx - bx, dz = tz - bz
    if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 1 : 3
    return dz < 0 ? 0 : 2
}

const cellKey = (x: number, z: number) => Math.floor(z / SPATIAL) * 4096 + Math.floor(x / SPATIAL)

export function ceilCost(c: Cost): Cost {
    const out: Cost = {}
    for (const r of RESOURCES) if (c[r]) out[r] = Math.ceil(c[r]! - 1e-9)
    return out
}

export function scaleCost(c: Cost, k: number): Cost {
    const out: Cost = {}
    for (const r of RESOURCES) if (c[r]) out[r] = c[r]! * k
    return out
}

/** The tiles of a straight line (Bresenham), for walls */
export function lineTiles(x0: number, z0: number, x1: number, z1: number): [number, number][] {
    // no diagonal steps: a wall is continuous along its sides (a corner tile where the line steps sideways)
    const out: [number, number][] = [[x0, z0]]
    const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0))
    let x = x0, z = z0
    for (let i = 1; i <= n; i++) {
        const nx = Math.round(x0 + (x1 - x0) * i / n), nz = Math.round(z0 + (z1 - z0) * i / n)
        if (nx !== x && nz !== z) out.push([nx, z])
        out.push([nx, nz])
        x = nx; z = nz
    }
    return out
}

export {TEAM_COLOURS}
