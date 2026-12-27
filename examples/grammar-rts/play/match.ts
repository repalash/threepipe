import {NUMBERS, type Numbers, TICK_RATE, TILE, type UnitDef} from '../sim/defs.js'
import {type GameMap, Ground} from '../sim/map.js'
import type {Gives} from './made.js'
import {type Box, type Building, type GameEvent, type Life, type Shapes, World} from '../sim/world.js'

// The new game as it runs: a match of the one set of rules (sim/world.ts), by the numbers of the table and the rules that are
// out of scratch, on the land there is. The rules count in metres from a corner of the map, the page from its middle: here
// one becomes the other. `state` is what the page reads: who is where and does what, between two steps of the rules; it
// only shows them, and is made anew each time. Nothing here draws (items/game.ts, field/people.ts do).

export type What = 'wood' | 'food' | 'stone' | 'ore'
export const WHATS: What[] = ['food', 'wood', 'stone', 'ore']
export type Doing = 'stand' | 'walk' | 'gather' | 'mime'
export type Kind = 'villager' | 'scout'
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
export interface Town {x: number, z: number, wide: number, deep: number, turn: number, queue: {kind: Kind, left: number, of: number}[]}
export interface State {
    time: number
    stock: Record<What, number>
    people: Person[]
    sources: Source[]
    town: Town | null
    picked: number[]
    /** the town centre is picked */
    townPicked: boolean
    /** the last thing worth saying */
    said: string
    saidAt: number
}
export type RuleId = 'wandering-rule' | 'patrol-rule' | 'path-rule' | 'picking-rule' | 'sending-rule' | 'gathering-rule' | 'delivery-rule' | 'training-rule' | 'housing-rule' | 'starting-stock-rule' | 'sight-rule'
/** a number of an item's settings, as the table has it now */
export type Num = (item: string, key: string) => number
/** A building that stands at the start: its lot, its house and what else of it is solid, its door (metres from the middle of the map) */
export interface Standing {type: 'hall' | 'house', turn: number, lot: Box, house: Box, solid: Box[], door: [x: number, z: number]}
export interface Start {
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
}

const TOOL_OF: Partial<Record<string, string>> = {tree: 'chop', berry: 'pick', stone: 'mine', ore: 'mine', deer: 'cut', farm: 'hoe'}
const UNIT_OF = {villager: 'folk', scout: 'pathfinder'} as const
const KIND_OF = (type: string): Kind => type === 'folk' ? 'villager' : 'scout'
const EMPTY: Start = {yard: {x: 0, z: 0}, round: [], villagers: 0, scouts: 0, sources: [], buildings: []}
const DT = 1 / TICK_RATE

/** The older game's numbers with the table's in their place: read each time, so that a slider counts at once */
function numbersOf(n: Num, on: (r: RuleId) => boolean, half: () => number): Numbers {
    const unit = (of: UnitDef, id: Kind, name: string): UnitDef => ({...of, name, plural: name + 's', get cost() { return {food: n('training-rule', id)} }, get time() { return n('training-rule', id + 'Time') }, get speed() { return n(id, 'speed') }, get sight() { return n(id, 'sight') }})
    const stock = (k: What) => on('starting-stock-rule') ? n('starting-stock-rule', k) : 0
    return {
        ...NUMBERS, MAX_POP: 9999,
        get CARRY() { return n('gathering-rule', 'carry') },
        START_RESOURCES: {get food() { return stock('food') }, get wood() { return stock('wood') }, get stone() { return stock('stone') }, ore: 0},
        GATHER_RATE: {...NUMBERS.GATHER_RATE, get tree() { return 1 / n('gathering-rule', 'wood') }, get berry() { return 1 / n('gathering-rule', 'food') }, get stone() { return 1 / n('gathering-rule', 'stone') }, get ore() { return 1 / n('ore-outcrop', 'seconds') }, get deer() { return 1 / n('deer', 'seconds') }},
        UNITS: {...NUMBERS.UNITS, folk: unit(NUMBERS.UNITS.folk, 'villager', 'Villager'), pathfinder: unit(NUMBERS.UNITS.pathfinder, 'scout', 'Scout')},
        BUILDINGS: {
            ...NUMBERS.BUILDINGS,
            // (the rules count sight from a lot's edge, the table from the middle; the room is one number until houses make it)
            hall: {...NUMBERS.BUILDINGS.hall, get pop() { return on('housing-rule') ? n('housing-rule', 'room') : 9999 }, get sight() { return n('sight-rule', 'town') - half() }},
            house: {...NUMBERS.BUILDINGS.house, pop: 0, sight: 0},
        },
    }
}

export class Match {
    state!: State
    world!: World
    private _half: number
    private _people = new Map<number, Person>()
    private _begun = EMPTY
    /** seconds since the last step of the rules */
    private _left = 0
    /** what stands where, by the first tile of its lot (so a saved game finds it again) */
    private _stands = new Map<string, Standing>()

    /** whether a rule counts */
    private _on: (rule: RuleId) => boolean = () => false

    constructor(private _num: Num, on: (rule: RuleId) => boolean, private _size: number) {
        this._half = _size / 2
        // (a page makes this before it knows what is out of scratch)
        this.restart(EMPTY)
        this._on = on
    }

    // ── the start
    restart(with_: Start) {
        const h = this._half, tiles = Math.round(this._size / TILE), off = (b: Box): Box => ({x0: b.x0 + h, z0: b.z0 + h, x1: b.x1 + h, z1: b.z1 + h})
        const map: GameMap = {w: tiles, h: tiles, seed: 77, kind: 'vale', heights: new Float32Array((tiles + 1) ** 2), ground: new Uint8Array(tiles * tiles).fill(Ground.Meadow), waterLevel: -99, starts: [], nodes: []}
        if (with_.height) for (let z = 0, k = 0; z <= tiles; z++) for (let x = 0; x <= tiles; x++, k++) map.heights[k] = with_.height(x * TILE - h, z * TILE - h)
        this._stands.clear()
        this._people.clear()
        this._begun = with_
        const of = (b: Building) => this._stands.get(b.tx + ',' + b.tz), shapes: Shapes = {
            solid: b => { const s = of(b); return s ? [s.house, ...s.solid].map(off) : [this._lotOf(b)] }, house: b => { const s = of(b); return s ? off(s.house) : this._lotOf(b) },
            door: b => { const s = of(b); return s ? [s.door[0] + h, s.door[1] + h] : [b.x, b.tz * TILE - 1] }, shut: with_.shut && ((x, z) => with_.shut!(x - h, z - h)),
        }
        const life: Life = {on: r => this._on(r as RuleId), num: this._num, yard: {x: with_.yard.x + h, z: with_.yard.z + h}, round: with_.round.map(([x, z]) => [x + h, z + h])}
        const w = this.world = new World({seed: 77, size: tiles, walk: 2, peace: true, outlaws: false, players: [{name: 'You', folk: 'meadow'}]}, true, {map, shapes, life, numbers: numbersOf(this._num, this._on, () => { const b = this._hall; return b ? Math.max(b.w, b.h) * TILE / 2 : 0 })})
        this.state = {time: 0, stock: {food: 0, wood: 0, stone: 0, ore: 0}, people: [], sources: [], town: null, picked: [], townPicked: false, said: '', saidAt: -99}
        // (the people first: they are number one, two, three)
        for (let k = 0; k < with_.villagers; k++) this._add('villager')
        for (let k = 0; k < with_.scouts; k++) this._add('scout', k)
        with_.sources.forEach((s, k) => this.state.sources.push({...s, id: w.addNode(s.kind, s.x + h, s.z + h, s.left, k % 64, s.kind === 'deer' ? undefined : s.wide).id}))
        for (const b of with_.buildings) {
            const l = off(b.lot), tx = Math.max(0, Math.floor(l.x0 / TILE)), tz = Math.max(0, Math.floor(l.z0 / TILE))
            this._stands.set(tx + ',' + tz, b)
            w.placeBuilding(0, b.type, tx, tz, 0, true, [Math.min(tiles, Math.ceil(l.x1 / TILE)) - tx, Math.min(tiles, Math.ceil(l.z1 / TILE)) - tz], undefined, undefined, true)
        }
        w.updatePop()
        w.options.revealMap = !this._on('sight-rule')
        w.updateVision()
        w.events.length = 0
        this._left = 0
        this._show(0)
    }
    private _lotOf(b: Building): Box { return {x0: b.tx * TILE, z0: b.tz * TILE, x1: (b.tx + b.w) * TILE, z1: (b.tz + b.h) * TILE} }
    private get _hall(): Building | undefined { if (this.world) for (const b of this.world.buildings.values()) if (b.type === 'hall') return b; return undefined }
    private _add(kind: Kind, k = 0) {
        const r = this._begun.round, w = this.world, wide = this._num('wandering-rule', 'wide'), y = this._begun.yard, [x, z] = kind === 'scout' ? r[k * 2 % r.length] : [y.x + (w.rng.next() - 0.5) * 2 * wide, y.z + (w.rng.next() - 0.5) * wide]
        const u = w.spawnUnit(0, UNIT_OF[kind], x + this._half, z + this._half)
        u.angle = w.rng.next() * 6.28
        if (kind === 'scout') u.turn = k * 2 % r.length
    }
    seen(x: number, z: number): boolean { const n = this.world.map.w, c = (v: number) => Math.max(0, Math.min(n - 1, Math.floor((v + this._half) / TILE))); return !!this.world.players[0].explored[c(z) * n + c(x)] }
    say(what: string) { this.state.said = what; this.state.saidAt = this.state.time }

    // ── what the player does
    /** picking-rule: these are the ones spoken to; none: nobody is */
    pick(ids: number[]) { if (!this._on('picking-rule')) return; this.state.picked = ids; this.state.townPicked = false }
    pickTown() { if (!this._on('picking-rule') || !this.state.town) return; this.state.picked = []; this.state.townPicked = true }
    get chosen() { return this.state.people.filter(p => this.state.picked.includes(p.id)) }
    /** sending-rule 1: to a place, each to a spot of their own beside the others */
    send(x: number, z: number) {
        const ids = this.chosen.map(p => p.id)
        if (!ids.length) return
        if (!this._on('sending-rule')) { this.say('They do not know how to go where they are told: the Sending rule is in scratch.'); return }
        this.world.obey({c: 'move', p: 0, ids, x: x + this._half, z: z + this._half})
        this._show(0)
    }
    /** gathering-rule 1: to something that gives */
    gather(source: number) {
        const s = this.state.sources.find(o => o.id === source), go = this.chosen.filter(p => p.kind === 'villager')
        if (!s || s.left <= 0) return
        if (!go.length) { if (this.chosen.length) this.say('A scout does not gather. Pick a villager.'); return }
        if (!this._on('gathering-rule')) { this.say('They do not know how to gather: the Gathering rule is in scratch.'); return }
        this.world.obey({c: 'gather', p: 0, ids: go.map(p => p.id), target: source})
        this._show(0)
    }
    /** those picked stop where they are */
    stop() { this.world.obey({c: 'stop', p: 0, ids: this.state.picked}); this._show(0) }
    /** training-rule 1: paid at once, then it takes its time; what is in the way, in words, or null */
    cannot(kind: Kind): string | null {
        const n = this._num, s = this.state
        if (!s.town) return 'There is no town centre'
        if (!this._on('training-rule')) return 'The Training rule is in scratch'
        if (s.town.queue.length >= n('training-rule', 'queue')) return 'Enough are waiting already'
        if (s.stock.food < n('training-rule', kind)) return `Not enough food: ${n('training-rule', kind)} needed`
        if (this._on('housing-rule') && s.people.length + s.town.queue.length >= n('housing-rule', 'room')) return `No room for more than ${n('housing-rule', 'room')} people`
        return null
    }
    train(kind: Kind) {
        const no = this.cannot(kind), hall = this._hall
        if (no || !hall) { this.say(no ?? ''); return }
        this.world.obey({c: 'train', p: 0, building: hall.id, unit: UNIT_OF[kind]})
        this._show(0)
    }

    // ── what goes on by itself
    step(dt: number) {
        dt = Math.min(0.1, dt)
        this._left += dt
        const w = this.world
        w.options.revealMap = !this._on('sight-rule')
        while (this._left >= DT - 1e-9) {
            this._left = Math.max(0, this._left - DT)
            w.step()
            for (const e of w.events.splice(0)) this._heard(e)
        }
        this._show(dt)
    }
    private _heard(e: GameEvent) {
        if (e.e === 'trained') this.say(`A new ${KIND_OF(e.type)} has come out of the town centre.`)
        else if (e.e === 'none') this.say(`There is no more ${e.res} near.`)
        else if (e.e === 'blocked') this.say('There is no way there.')
        else if (e.e === 'full') this.say(this._hall ? 'Their hands are full, and they do not know where to bring it: the Delivery rule is in scratch.' : 'Their hands are full, and there is no town centre to bring it to.')
    }
    /** what the page reads, as it is `_left` seconds after the last step of the rules */
    private _show(dt: number) {
        const w = this.world, h = this._half, s = this.state, a = this._left / DT, whole = (v: number) => Math.floor(v + 1e-6), res = w.players[0].res
        s.time = w.time + this._left
        s.stock = {food: whole(res.food), wood: whole(res.wood), stone: whole(res.stone), ore: whole(res.ore)}
        for (const o of s.sources) {
            const n = w.nodes.get(o.id)
            o.left = n ? Math.ceil(n.amount - 1e-6) : 0
            if (n?.type === 'deer') { o.moves = Math.hypot(n.x - n.px, n.z - n.pz) > 1e-4; o.x = n.px + (n.x - n.px) * a - h; o.z = n.pz + (n.z - n.pz) * a - h; o.angle = n.angle; o.alive = n.alive }
        }
        const people: Person[] = []
        for (const u of w.units.values()) {
            const x = u.px + (u.x - u.px) * a - h, z = u.pz + (u.z - u.pz) * a - h
            let p = this._people.get(u.id)
            if (!p) this._people.set(u.id, p = {id: u.id, kind: KIND_OF(u.type), x, z, angle: u.angle, doing: 'stand', gone: 0, job: null, carrying: null, work: null, why: ''})
            p.gone += Math.hypot(x - p.x, z - p.z)
            p.x = x
            p.z = z
            // (they turn round, not at once)
            const by = Math.atan2(Math.sin(u.angle - p.angle), Math.cos(u.angle - p.angle))
            p.angle += Math.max(-dt * 7, Math.min(dt * 7, by))
            const o = u.order, to = o?.kind === 'gather' ? o : o?.kind === 'drop' && u.queue[0]?.kind === 'gather' ? u.queue[0] : null, source = to && s.sources.find(q => q.id === to.target)
            p.doing = u.anim === 'walk' || u.anim === 'carry' ? 'walk' : u.anim === 'gather' ? 'gather' : u.mime ? 'mime' : 'stand'
            p.why = w.whyOf(u)
            p.job = source ? {source: source.id, what: source.what} : p.why.startsWith('sending-rule') ? 'stay' : null
            p.carrying = u.carry && whole(u.carryN) > 0 ? {what: u.carry, amount: whole(u.carryN)} : null
            p.work = p.doing === 'gather' && u.gatherType ? TOOL_OF[u.gatherType] ?? null : u.mime ?? null
            people.push(p)
        }
        if (people.length < this._people.size) for (const id of [...this._people.keys()]) if (!w.units.has(id)) this._people.delete(id)
        s.people = people
        if (s.picked.some(id => !w.units.has(id))) s.picked = s.picked.filter(id => w.units.has(id))
        const b = this._hall, of = b && this._stands.get(b.tx + ',' + b.tz)
        s.town = b && of ? {
            x: (of.house.x0 + of.house.x1) / 2, z: (of.house.z0 + of.house.z1) / 2, wide: of.house.x1 - of.house.x0, deep: of.house.z1 - of.house.z0, turn: of.turn,
            queue: b.queue.filter(j => j.kind === 'unit').map(j => ({kind: KIND_OF(j.id), left: Math.max(0, j.total - j.t), of: j.total})),
        } : null
    }
}
