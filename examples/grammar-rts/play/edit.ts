import {type BuildingType, TILE, type UnitType} from '../sim/defs.js'
import type {Building, ResourceNode, Unit} from '../sim/world.js'
import {GARDENING} from '../sim/world.js'
import type {Placed, Things} from '../things/things.js'
import type {Given, Gives} from './made.js'
import {type Fit, type Kind, type Match, type Standing, UNIT_OF} from './match.js'

// The sandbox's hand: puts things into a game, takes them out, moves and changes them, by nobody's leave and at no cost; and back
// again, one step after the other. It keeps to the rules of the ground only: nothing stands in another thing, in water or on a
// cliff. All of it is the real game's state, so it goes on from there as if it had always been so.

/** what nature is to the page: which of the land's things stand (items/game.ts) */
export interface Nature {/** one more: its number */ put(g: Given): number, take(part: number): void, /** one taken stands again */ back(part: number): void, of(part: number): Given, /** one of the first buildings there (the town centre), and where it stands */ stands(x: number, z: number): {key: string, place: [x: number, z: number, turn?: number]} | null, /** its lot, if it stood there */ lot(key: string, place: [number, number, number]): Standing, /** it stands there now */ stand(key: string, place: [x: number, z: number, turn?: number]): void}
export type Thing = {sort: 'set', it: Placed} | {sort: 'building', it: Building} | {sort: 'person', it: Unit} | {sort: 'nature', it: ResourceNode, /** which of the land's; -1: one that stood by the town from the start (moved, it becomes one of the land's) */ part: number, as: Given}

/** something done: how it is taken back, and how it is done again (the very same things, with their numbers) */
export interface Step {back(): void, on(): void}
const all = (steps: Step[]): Step => ({back: () => { for (const s of [...steps].reverse()) s.back() }, on: () => { for (const s of steps) s.on() }})

/** so far apart are the middles of two towns at least (metres) */
export const TOWNS_APART = 64

export class Edit {
    private _back: Step[] = []
    private _on: Step[] = []
    constructor(private _play: Match, private _nature: Nature, /** wells, stalls, bridges, tables */ private _sets?: Things) {}

    private get _w() { return this._play.world }
    private get _half() { return this._w.map.w * TILE / 2 }
    /** steps that can be taken back */
    get steps() { return this._back.length }
    undo() { const s = this._back.pop(); if (s) { s.back(); this._on.push(s) } this._shown(); return !!s }
    redo() { const s = this._on.pop(); if (s) { s.on(); this._back.push(s) } this._shown(); return !!s }
    forget() { this._back = []; this._on = [] }
    /** all that is done from now on is one step, until `end`; and what it changed is only shown when asked for */
    private _bundle: Step[] | null = null
    begin() { this._bundle = [] }
    /** whether anything was done */
    end(): boolean { const b = this._bundle; this._bundle = null; if (b?.length) this._did(all(b)); return !!b?.length }
    refresh() { this._shown() }
    private _did(s: Step) { if (this._bundle) { this._bundle.push(s); return } this._on = []; this._back.push(s); if (this._back.length > 200) this._back.shift(); this._shown() }
    private _shown() { this._w.updatePop(); this._w.updateVision(); this._play.step(0) }

    /** what has a number */
    thing(id: number): Thing | null {
        const set = this._sets?.get(id)
        if (set) return {sort: 'set', it: set}
        const e = this._w.entities.get(id)
        if (!e) return null
        if (e.kind === 'building') return {sort: 'building', it: e}
        if (e.kind === 'unit') return {sort: 'person', it: e}
        const s = this._play.state.sources.find(o => o.id === id)
        return s ? {sort: 'nature', it: e, ...s.index < 0 ? {part: s.part, as: this._nature.of(s.part)} : {part: -1, as: {kind: s.kind, x: s.x, z: s.z, size: 1, turn: 0, shape: 0}}} : null
    }

    /** something the page changed by itself, bit by bit: how to take it back as one step, and to do it again */
    changed(back: () => void, on: () => void) { this._did({back, on}) }
    private _set<T>(was: T, now: T, set: (v: T) => void) { set(now); this._did({back: () => set(was), on: () => set(now)}) }

    // ── buildings
    /** where one would stand about a place; `but`: as if that one were not there */
    fit(type: BuildingType, x: number, z: number, rot = 0, owner = 0, but?: Building, strict = false, /** its squares, were it not turned (none: its kind's, or as large as that one is) */ own?: [number, number]): Fit {
        const w = this._w, h = this._half, size = own ?? (but && this._sized(but)), [a, b] = size ? rot % 2 ? [size[1], size[0]] : size : w.footprint(type, rot), clamp = (v: number, n: number) => Math.min(w.map.w - 1 - n, Math.max(1, Math.round((v + h) / TILE - n / 2))), tx = clamp(x, a), tz = clamp(z, b)
        const was = but ? this._tiles(but).map(k => [k, w.occupied[k]] as const) : []
        for (const [k, id] of was) if (id === but!.id) w.occupied[k] = 0
        const can = this._bare(this._square(tx, tz, a, b), () => w.canPlace(owner, type, tx, tz, rot, true, [a, b]), strict)
        for (const [k, id] of was) w.occupied[k] = id
        let no = can.ok ? null : can.reason ?? 'Not here'
        if (type === 'hall') no ??= this._crowds((tx + a / 2) * TILE, (tz + b / 2) * TILE, but)
        for (let j = tz; j < tz + b && !no; j++) for (let i = tx; i < tx + a && !no; i++) if (this._play.shut?.((i + 0.5) * TILE - h, (j + 0.5) * TILE - h)) no = 'It is too steep or wet here'
        return {x: (tx + a / 2) * TILE - h, z: (tz + b / 2) * TILE - h, wide: a * TILE, deep: b * TILE, no}
    }
    /** another town is too near to there */
    private _crowds(x: number, z: number, but?: Building): string | null { for (const o of this._w.buildings.values()) if (o.type === 'hall' && o !== but && Math.hypot(o.x - x, o.z - z) < TOWNS_APART) return 'Too near to another town'; return null }
    /** one that has a size of its own: its squares, were it not turned */
    private _sized(b: Building): [number, number] | undefined { return b.look?.Home ? b.rot % 2 ? [b.h, b.w] : [b.w, b.h] : undefined }
    private _square(tx: number, tz: number, a: number, b: number) { return Array.from({length: a * b}, (_, k) => (tz + Math.floor(k / a)) * this._w.map.w + tx + k % a) }
    /** as if no tree or stone stood on those squares (they give way) */
    private _bare<T>(tiles: number[], f: () => T, strict = false): T {
        const at = this._w.nodeAt, was = tiles.map(k => at[k])
        if (!strict) for (const k of tiles) at[k] = 0
        const r = f()
        tiles.forEach((k, n) => { at[k] = was[n] })
        return r
    }
    /** what grows or lies there goes; and how it all comes back */
    private _clear(f: Fit): Step {
        const h = this._half, gone: Step[] = []
        for (const id of new Set(this._square(Math.round((f.x + h - f.wide / 2) / TILE), Math.round((f.z + h - f.deep / 2) / TILE), Math.round(f.wide / TILE), Math.round(f.deep / TILE)).map(k => this._w.nodeAt[k]))) { const t = id ? this.thing(id) : null; if (t?.sort === 'nature') gone.push(this._takeNature(t)) }
        return all(gone)
    }
    private _tiles(b: Building) { return b.cells ?? Array.from({length: b.w * b.h}, (_, k) => (b.tz + Math.floor(k / b.w)) * this._w.map.w + b.tx + k % b.w) }
    private _put(type: BuildingType, f: Fit, rot: number, owner: number, like?: Building): Building {
        const b = this._w.placeBuilding(owner, type, Math.round((f.x + this._half - f.wide / 2) / TILE), Math.round((f.z + this._half - f.deep / 2) / TILE), rot, true, [Math.round(f.wide / TILE), Math.round(f.deep / TILE)], undefined, undefined, true)!
        // (the same one in another place: as old, as whole, as far along)
        if (like) { const {level, seed, look, name, food, ripen, done, progress, builtAt, stone} = like; Object.assign(b, {level, seed, look: look && {...look}, name, food, ripen, done, progress, builtAt, stone, hp: Math.min(b.maxHp, like.hp / like.maxHp * b.maxHp)}); this._opens(b) }
        return b
    }
    /** a town's square is no wall: known only once it has its numbers, so it closes its ground again with them (Match._squareOf) */
    private _opens(b: Building) { if (b.look?.square) { this._w.takeAway(b); this._w.insertBuilding(b) } }
    /** put back just as it was, its number too */
    private _again(b: Building) { this._w.insertBuilding(b) }
    private _came(b: Building): Step { return {back: () => this._w.takeAway(b), on: () => this._again(b)} }
    private _went(b: Building): Step { return {back: () => this._again(b), on: () => this._w.takeAway(b)} }
    build(type: BuildingType, x: number, z: number, rot = 0, owner = 0, seed?: number, /** its own numbers, and its squares */ own?: {look: Record<string, number>, size: [number, number], /** what it is called */ name?: string}): number | string {
        const f = this.fit(type, x, z, rot, owner, undefined, false, own?.size)
        if (f.no) return f.no
        const gone = this._clear(f), b = this._put(type, f, rot, owner)
        if (seed !== undefined) b.seed = seed
        if (own) { Object.assign(b, {look: {...own.look}}, own.name && {name: own.name}); this._opens(b) }
        this._did(all([gone, this._came(b)]))
        return b.id
    }

    /** one of the first: it has a lot of its own, and is put on the page by its place */
    first(b: Building) { return this._play.isFirst(b) ? this._nature.stands(b.x - this._half, b.z - this._half) : null }
    /** how the first would stand there: its lot by its squares */
    firstFit(b: Building, key: string, x: number, z: number, turn: number): Fit & {lot: Standing, size: [number, number], tile: [number, number]} {
        const w = this._w, h = this._half, lot = this._nature.lot(key, [Math.round(x), Math.round(z), turn]), {tile, size} = this._play.tilesOf(lot.lot), was = this._tiles(b)
        for (const k of was) w.occupied[k] = 0
        const can = this._bare(this._square(...tile, ...size), () => w.canPlace(b.owner, b.type, ...tile, 0, true, size))
        for (const k of was) w.occupied[k] = b.id
        return {x: (tile[0] + size[0] / 2) * TILE - h, z: (tile[1] + size[1] / 2) * TILE - h, wide: size[0] * TILE, deep: size[1] * TILE, no: can.ok ? b.type === 'hall' ? this._crowds((tile[0] + size[0] / 2) * TILE, (tile[1] + size[1] / 2) * TILE, b) : null : can.reason ?? 'Not here', lot, size, tile}
    }
    private _moveFirst(b: Building, {key, place}: {key: string, place: [x: number, z: number, turn?: number]}, x: number, z: number, rot?: number): number | string {
        const w = this._w, turn = rot === undefined ? place[2] ?? 0 : rot * -Math.PI / 2, f = this.firstFit(b, key, x, z, turn), was = this._nature.lot(key, [place[0], place[1], place[2] ?? 0])
        if (f.no) return f.no
        w.takeAway(b)
        const gone = this._clear(f), to: [number, number, number] = [Math.round(x), Math.round(z), turn]
        this._play.restand(was, f.lot)
        const n = w.placeBuilding(b.owner, b.type, ...f.tile, 0, true, f.size, undefined, undefined, true)!
        Object.assign(n, {builtAt: b.builtAt, name: b.name, seed: b.seed, level: b.level, hp: b.hp, queue: b.queue, garrison: b.garrison})
        this._nature.stand(key, to)
        this._did(all([this._went(b), gone, {back: () => this._play.restand(f.lot, was), on: () => this._play.restand(was, f.lot)}, this._came(n), {back: () => this._nature.stand(key, place), on: () => this._nature.stand(key, to)}]))
        return n.id
    }

    /** the same one with other numbers, perhaps of another size, about the same middle: its number now, or what is in the way */
    reshape(id: number, look: Record<string, number>, size: [number, number]): number | string {
        const b = this._w.buildings.get(id), h = this._half
        if (!b) return 'It is not there'
        // (as many squares more or less as leave its middle where it is: from five to eight it would hop to one side)
        const [w, d] = b.rot % 2 ? [b.h, b.w] : [b.w, b.h], even = (n: number, was: number) => n + Math.abs(n - was) % 2
        let f = this.fit(b.type, b.x - h, b.z - h, b.rot, b.owner, b, false, [even(size[0], w), even(size[1], d)])
        if (f.no) f = this.fit(b.type, b.x - h, b.z - h, b.rot, b.owner, b, false, size)
        if (f.no) return f.no
        this._w.takeAway(b)
        const gone = this._clear(f), n = this._put(b.type, f, b.rot, b.owner, {...b, look})
        this._did(all([this._went(b), gone, this._came(n)]))
        return n.id
    }

    // ── things that only stand there
    /** whether one can stand there (null), or what is in the way */
    free(item: string, x: number, z: number, wet = false): string | null {
        const w = this._w, h = this._half, i = Math.floor((x + h) / TILE), j = Math.floor((z + h) / TILE)
        void item
        if (i < 1 || j < 1 || i > w.map.w - 2 || j > w.map.w - 2) return 'That is the edge of the land'
        const on = w.occupied[j * w.map.w + i], b = on ? w.buildings.get(on) : undefined, first = b && this.first(b)
        // (in the garden of a house there is room, in the house there is none)
        if (first) { const {house: q} = this._nature.lot(first.key, [first.place[0], first.place[1], first.place[2] ?? 0]); if (x > q.x0 - 0.4 && x < q.x1 + 0.4 && z > q.z0 - 0.4 && z < q.z1 + 0.4) return 'Something stands there' } else if (b ? this._sets?.solid(x, z) ?? true : on) return 'Something stands there'
        return !wet && this._play.shut?.(x, z) ? 'It is too steep or wet here' : null
    }
    put(item: string, x: number, z: number, turn: number, seed: number): number {
        const sets = this._sets!, o = sets.put({item, x, z, turn, seed})
        this._did({back: () => { sets.take(o.id) }, on: () => { sets.put(o, o.id) }})
        return o.id
    }
    /** another of its looks, or one turned some way */
    reset(id: number, now: Partial<Placed>) {
        const sets = this._sets!, o = sets.get(id)
        if (!o) return
        const was = {...o}
        this._set<Partial<Placed>>(was, now, v => { const p = sets.get(id); if (p) { Object.assign(p, v); sets.draw() } })
    }

    // ── any of them
    move(id: number, x: number, z: number, rot?: number): number | string {
        const t = this.thing(id), w = this._w, h = this._half
        if (!t) return 'It is not there'
        if (t.sort === 'set') { this.reset(id, {x, z, ...rot === undefined ? {} : {turn: rot}}); return id }
        if (t.sort === 'building') {
            const first = this.first(t.it)
            if (first) return this._moveFirst(t.it, first, x, z, rot)
            const b = t.it, turn = rot ?? b.rot, f = this.fit(b.type, x, z, turn, b.owner, b)
            if (f.no) return f.no
            w.takeAway(b)
            const gone = this._clear(f), n = this._put(b.type, f, turn, b.owner, b)
            this._did(all([this._went(b), gone, this._came(n)]))
            return n.id
        }
        if (t.sort === 'person') {
            const u = t.it, was = {x: u.x, z: u.z, px: u.px, pz: u.pz, angle: u.angle, order: u.order, queue: u.queue, path: u.path, why: u.why}, to = {x: x + h, z: z + h}
            const now = {...to, px: to.x, pz: to.z, order: null, path: null, angle: rot ?? u.angle, why: this._garden(x, z) ? GARDENING : undefined}
            this._set<object>(was, now, v => { Object.assign(u, v, v === now ? {queue: []} : {}) })
            return id
        }
        const g = t.as, gone = this._takeNature(t), n = this._putNature({...g, x, z, ...rot === undefined ? {} : {turn: rot}}, t.it.amount)
        this._did(all([gone, this._grew(n)]))
        return n.it.id
    }
    remove(id: number): boolean {
        const t = this.thing(id), w = this._w
        if (!t) return false
        if (t.sort === 'nature') { this._did(this._takeNature(t)); return true }
        if (t.sort === 'set') { const sets = this._sets!, o = {...t.it}; sets.take(id); this._did({back: () => { sets.put(o, id) }, on: () => { sets.take(id) }}); return true }
        const e = t.it
        w.takeAway(e)
        this._did({back: () => { if (e.kind === 'building') this._again(e); else w.insertUnit(e) }, on: () => w.takeAway(e)})
        return true
    }
    /** another one like it beside it: its number, or what is in the way */
    copy(id: number): number | string {
        const t = this.thing(id), h = this._half
        if (!t) return 'It is not there'
        if (t.sort === 'set') { const o = t.it; return this.put(o.item, o.x + Math.cos(o.turn) * 2.6, o.z - Math.sin(o.turn) * 2.6, o.turn, o.seed + 1) }
        if (t.sort === 'person') return this.person(this._play.kindOf(t.it.type), t.it.x - h + 1.4, t.it.z - h + 0.6, t.it.owner)
        if (t.sort === 'nature') { const g = t.as, apart = {tree: 3, berry: 2.4, stone: 4, ore: 4, deer: 2}[g.kind], a = this._back.length * 2.4, n = this._putNature({...g, x: g.x + Math.cos(a) * apart, z: g.z + Math.sin(a) * apart, turn: g.turn + 1.3}, t.it.max); this._did(this._grew(n)); return n.it.id }
        const b = t.it
        // (the nearest place that is free, all round it)
        for (let far = Math.max(b.w, b.h, b.type === 'hall' ? TOWNS_APART / TILE : 0) * TILE; far < (b.type === 'hall' ? 160 : 60); far += TILE) for (let k = 0; k < 16; k++) {
            const x = b.x - h + Math.cos(k * Math.PI / 8) * far, z = b.z - h + Math.sin(k * Math.PI / 8) * far, f = this.fit(b.type, x, z, b.rot, b.owner, undefined, true, this._sized(b))
            if (f.no) continue
            const n = this._put(b.type, f, b.rot, b.owner, {...b, name: undefined, seed: (b.seed * 16807 + 11) % 1e6 | 0})
            this._did(this._came(n))
            return n.id
        }
        return 'There is no room for another one near it'
    }

    // ── people and nature
    /** whether somebody can stand there, or something grow (null), or what is in the way */
    room(x: number, z: number, /** nothing else grows so near (metres) */ apart = 0, /** for somebody: they may stand in the garden of a home */ who = false): string | null {
        const w = this._w, h = this._half, i = Math.floor((x + h) / TILE), j = Math.floor((z + h) / TILE)
        if (i < 1 || j < 1 || i > w.map.w - 2 || j > w.map.w - 2) return 'That is the edge of the land'
        if (w.occupied[j * w.map.w + i] && !(who && this._garden(x, z))) return 'Something stands there'
        if (this._play.shut?.(x, z)) return 'It is too steep or wet here'
        return apart && this._play.state.sources.some(s => s.left > 0 && Math.abs(s.x - x) < apart && Math.hypot(s.x - x, s.z - z) < apart) ? 'Something grows there' : null
    }
    /** the garden of a home is there, and nothing in it that one cannot stand on */
    private _garden(x: number, z: number): boolean { const w = this._w, b = w.buildings.get(w.occupied[Math.floor((z + this._half) / TILE) * w.map.w + Math.floor((x + this._half) / TILE)]); return !!b && (!!b.look?.Home || !!this.first(b)) && this.free('', x, z) === null }
    person(kind: Kind, x: number, z: number, owner = 0, turn = 0): number | string {
        const no = this.room(x, z, 0, true)
        if (no) return no
        const u = this._w.spawnUnit(owner, UNIT_OF[kind] as UnitType, x + this._half, z + this._half)
        u.angle = turn
        // (the rules set whoever comes beside a lot; a garden is one they may stand in)
        if (this._garden(x, z)) { u.why = GARDENING; u.x = u.px = x + this._half; u.z = u.pz = z + this._half }
        this._did({back: () => this._w.takeAway(u), on: () => this._w.insertUnit(u)})
        return u.id
    }
    private _putNature(g: Given, amount?: number): Extract<Thing, {sort: 'nature'}> {
        const part = this._nature.put(g), s = this._play.source(g, part, amount), it = this._w.nodes.get(s.id)!
        return {sort: 'nature', it, part, as: g}
    }
    /** away with it; and how it comes back, the very same one */
    private _takeNature({it, part}: Extract<Thing, {sort: 'nature'}>): Step { let back = this._away(it, part); return {back: () => back(), on: () => { back = this._away(it, part) }} }
    /** (one that was put there just now) */
    private _grew({it, part}: Extract<Thing, {sort: 'nature'}>): Step { let on = () => { /* it stands */ }; return {back: () => { on = this._away(it, part) }, on: () => on()} }
    private _away(it: ResourceNode, part: number): () => void {
        // (one of the first stays listed, with nothing left: so a game kept knows that it is gone)
        if (part < 0) { this._w.takeAway(it); return () => this._w.insertNode(it) }
        const l = this._play.state.sources, k = l.findIndex(s => s.id === it.id), [s] = l.splice(k, 1)
        this._w.takeAway(it)
        this._nature.take(part)
        return () => { this._w.insertNode(it); this._play.state.sources.splice(k, 0, s); this._nature.back(part) }
    }
    grow(kind: Gives, x: number, z: number, shape = 0, look?: string, size = +(0.9 + Math.random() * 0.35).toFixed(2), turn = +(Math.random() * 6.28).toFixed(2)): number {
        const n = this._putNature({kind, x, z, size, turn, shape, ...look ? {look} : {}})
        this._did(this._grew(n))
        return n.it.id
    }

    // ── what they are like
    /** a building's own numbers: Age, Level, Wealth, Culture, Wear … (null: as the game has it) */
    look(id: number, key: string, value: number | null) {
        const b = this._w.buildings.get(id)
        if (!b) return
        const was = b.look, now = {...was}
        if (value === null) delete now[key]; else now[key] = value
        this._set(was, Object.keys(now).length ? now : undefined, v => { b.look = v })
    }
    /** a town is called something else */
    name(id: number, name: string | undefined) { const b = this._w.buildings.get(id); if (b && b.name !== name) this._set(b.name, name, v => { b.name = v }) }
    /** another one of its kind: other windows, other wood */
    another(id: number) { const b = this._w.buildings.get(id); if (!b) return; this._set(b.seed, (b.seed * 48271 + 7) % 1e6 | 0, v => { b.seed = v }) }
    health(id: number, share: number) { const e = this._w.entities.get(id); if (!e || e.kind === 'node') return; this._set(e.hp, Math.max(1, share * (e.kind === 'building' ? e.maxHp : this._w.maxHp(e))), v => { e.hp = v }) }
    whose(id: number, owner: number) { const e = this._w.entities.get(id); if (!e || e.kind === 'node' || !this._w.players[owner]) return; this._set(e.owner, owner, v => { e.owner = v }) }
    stock(what: 'food' | 'wood' | 'stone' | 'ore', much: number) { const r = this._w.players[0].res; this._set(r[what], Math.max(0, much), v => { r[what] = v }) }
}
