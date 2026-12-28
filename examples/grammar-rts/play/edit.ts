import {type BuildingType, TILE, type UnitType} from '../sim/defs.js'
import type {Building, ResourceNode, Unit} from '../sim/world.js'
import type {Given, Gives} from './made.js'
import {type Fit, type Kind, type Match, type Standing, UNIT_OF} from './match.js'

// The sandbox's hand: puts things into a game, takes them out, moves and changes them, by nobody's leave and at no cost; and back
// again, one step after the other. It keeps to the rules of the ground only: nothing stands in another thing, in water or on a
// cliff. All of it is the real game's state, so it goes on from there as if it had always been so.

/** what nature is to the page: which of the land's things stand (items/game.ts) */
export interface Nature {/** one more: its number */ put(g: Given): number, take(part: number): void, /** one taken stands again */ back(part: number): void, of(part: number): Given, /** one of the first buildings there (the town centre), and where it stands */ stands(x: number, z: number): {key: string, place: [x: number, z: number, turn?: number]} | null, /** its lot, if it stood there */ lot(key: string, place: [number, number, number]): Standing, /** it stands there now */ stand(key: string, place: [x: number, z: number, turn?: number]): void}
export type Thing = {sort: 'building', it: Building} | {sort: 'person', it: Unit} | {sort: 'nature', it: ResourceNode, /** which of the land's; -1: one that stood by the town from the start (moved, it becomes one of the land's) */ part: number, as: Given}

export class Edit {
    private _back: (() => void)[] = []
    constructor(private _play: Match, private _nature: Nature) {}

    private get _w() { return this._play.world }
    private get _half() { return this._w.map.w * TILE / 2 }
    /** steps that can be taken back */
    get steps() { return this._back.length }
    undo() { const f = this._back.pop(); f?.(); this._shown(); return !!f }
    forget() { this._back = [] }
    /** all that is done from now on is one step, until `end`; and what it changed is only shown when asked for */
    private _bundle: (() => void)[] | null = null
    begin() { this._bundle = [] }
    /** whether anything was done */
    end(): boolean { const all = this._bundle; this._bundle = null; if (all?.length) this._did(() => { while (all.length) all.pop()!() }); return !!all?.length }
    refresh() { this._shown() }
    private _did(back: () => void) { if (this._bundle) { this._bundle.push(back); return } this._back.push(back); if (this._back.length > 200) this._back.shift(); this._shown() }
    private _shown() { this._w.updatePop(); this._w.updateVision(); this._play.step(0) }

    /** what has a number */
    thing(id: number): Thing | null {
        const e = this._w.entities.get(id)
        if (!e) return null
        if (e.kind === 'building') return {sort: 'building', it: e}
        if (e.kind === 'unit') return {sort: 'person', it: e}
        const s = this._play.state.sources.find(o => o.id === id)
        return s ? {sort: 'nature', it: e, ...s.index < 0 ? {part: s.part, as: this._nature.of(s.part)} : {part: -1, as: {kind: s.kind, x: s.x, z: s.z, size: 1, turn: 0, shape: 0}}} : null
    }

    /** something the page changed by itself, bit by bit: how to take it back as one step */
    changed(back: () => void) { this._did(back) }

    // ── buildings
    /** where one would stand about a place; `but`: as if that one were not there */
    fit(type: BuildingType, x: number, z: number, rot = 0, owner = 0, but?: Building, strict = false): Fit {
        const w = this._w, h = this._half, [a, b] = w.footprint(type, rot), clamp = (v: number, n: number) => Math.min(w.map.w - 1 - n, Math.max(1, Math.round((v + h) / TILE - n / 2))), tx = clamp(x, a), tz = clamp(z, b)
        const was = but ? this._tiles(but).map(k => [k, w.occupied[k]] as const) : []
        for (const [k, id] of was) if (id === but!.id) w.occupied[k] = 0
        const can = this._bare(this._square(tx, tz, a, b), () => w.canPlace(owner, type, tx, tz, rot, true), strict)
        for (const [k, id] of was) w.occupied[k] = id
        let no = can.ok ? null : can.reason ?? 'Not here'
        for (let j = tz; j < tz + b && !no; j++) for (let i = tx; i < tx + a && !no; i++) if (this._play.shut?.((i + 0.5) * TILE - h, (j + 0.5) * TILE - h)) no = 'It is too steep or wet here'
        return {x: (tx + a / 2) * TILE - h, z: (tz + b / 2) * TILE - h, wide: a * TILE, deep: b * TILE, no}
    }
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
    private _clear(f: Fit): () => void {
        const h = this._half, back: (() => void)[] = []
        for (const id of new Set(this._square(Math.round((f.x + h - f.wide / 2) / TILE), Math.round((f.z + h - f.deep / 2) / TILE), Math.round(f.wide / TILE), Math.round(f.deep / TILE)).map(k => this._w.nodeAt[k]))) { const t = id ? this.thing(id) : null; if (t?.sort === 'nature') back.push(this._takeNature(t)) }
        return () => { while (back.length) back.pop()!() }
    }
    private _tiles(b: Building) { return b.cells ?? Array.from({length: b.w * b.h}, (_, k) => (b.tz + Math.floor(k / b.w)) * this._w.map.w + b.tx + k % b.w) }
    private _put(type: BuildingType, f: Fit, rot: number, owner: number, like?: Building): Building {
        const b = this._w.placeBuilding(owner, type, Math.round((f.x + this._half - f.wide / 2) / TILE), Math.round((f.z + this._half - f.deep / 2) / TILE), rot, true, undefined, undefined, undefined, true)!
        // (the same one in another place: as old, as whole, as far along)
        if (like) { const {level, seed, look, food, ripen, done, progress, builtAt, stone} = like; Object.assign(b, {level, seed, look: look && {...look}, food, ripen, done, progress, builtAt, stone, hp: Math.min(b.maxHp, like.hp / like.maxHp * b.maxHp)}) }
        return b
    }
    /** put back just as it was, its number too */
    private _again(b: Building) { this._w.insertBuilding(b) }
    build(type: BuildingType, x: number, z: number, rot = 0, owner = 0, seed?: number): number | string {
        const f = this.fit(type, x, z, rot, owner)
        if (f.no) return f.no
        const back = this._clear(f), b = this._put(type, f, rot, owner)
        if (seed !== undefined) b.seed = seed
        this._did(() => { this._w.takeAway(b); back() })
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
        return {x: (tile[0] + size[0] / 2) * TILE - h, z: (tile[1] + size[1] / 2) * TILE - h, wide: size[0] * TILE, deep: size[1] * TILE, no: can.ok ? null : can.reason ?? 'Not here', lot, size, tile}
    }
    private _moveFirst(b: Building, {key, place}: {key: string, place: [x: number, z: number, turn?: number]}, x: number, z: number, rot?: number): number | string {
        const w = this._w, turn = rot === undefined ? place[2] ?? 0 : rot * -Math.PI / 2, f = this.firstFit(b, key, x, z, turn), was = this._nature.lot(key, [place[0], place[1], place[2] ?? 0])
        if (f.no) return f.no
        w.takeAway(b)
        const back = this._clear(f)
        this._play.restand(was, f.lot)
        const n = w.placeBuilding(b.owner, b.type, ...f.tile, 0, true, f.size, undefined, undefined, true)!
        Object.assign(n, {builtAt: b.builtAt, seed: b.seed, level: b.level, hp: b.hp, queue: b.queue, garrison: b.garrison})
        this._nature.stand(key, [Math.round(x), Math.round(z), turn])
        this._did(() => { w.takeAway(n); this._play.restand(f.lot, was); back(); this._again(b); this._nature.stand(key, place) })
        return n.id
    }

    // ── any of them
    move(id: number, x: number, z: number, rot?: number): number | string {
        const t = this.thing(id), w = this._w, h = this._half
        if (!t) return 'It is not there'
        if (t.sort === 'building') {
            const first = this.first(t.it)
            if (first) return this._moveFirst(t.it, first, x, z, rot)
            const b = t.it, turn = rot ?? b.rot, f = this.fit(b.type, x, z, turn, b.owner, b)
            if (f.no) return f.no
            w.takeAway(b)
            const back = this._clear(f), n = this._put(b.type, f, turn, b.owner, b)
            this._did(() => { w.takeAway(n); back(); this._again(b) })
            return n.id
        }
        if (t.sort === 'person') {
            const u = t.it, was = {x: u.x, z: u.z, px: u.px, pz: u.pz, angle: u.angle, order: u.order, queue: u.queue, path: u.path}, to = {x: x + h, z: z + h}
            Object.assign(u, {...to, px: to.x, pz: to.z, order: null, queue: [], path: null, ...rot === undefined ? {} : {angle: rot}})
            this._did(() => { Object.assign(u, was) })
            return id
        }
        const g = t.as, back = this._takeNature(t), n = this._putNature({...g, x, z, ...rot === undefined ? {} : {turn: rot}}, t.it.amount)
        this._did(() => { this._takeNature(n); back() })
        return n.it.id
    }
    remove(id: number): boolean {
        const t = this.thing(id), w = this._w
        if (!t) return false
        if (t.sort === 'nature') { this._did(this._takeNature(t)); return true }
        const e = t.it
        w.takeAway(e)
        this._did(() => { if (e.kind === 'building') this._again(e); else w.insertUnit(e) })
        return true
    }
    /** another one like it beside it: its number, or what is in the way */
    copy(id: number): number | string {
        const t = this.thing(id), h = this._half
        if (!t) return 'It is not there'
        if (t.sort === 'person') return this.person(this._play.kindOf(t.it.type), t.it.x - h + 1.4, t.it.z - h + 0.6, t.it.owner)
        if (t.sort === 'nature') { const g = t.as, apart = {tree: 3, berry: 2.4, stone: 4, ore: 4, deer: 2}[g.kind], a = this._back.length * 2.4, n = this._putNature({...g, x: g.x + Math.cos(a) * apart, z: g.z + Math.sin(a) * apart, turn: g.turn + 1.3}, t.it.max); this._did(() => this._takeNature(n)); return n.it.id }
        const b = t.it
        // (the nearest place that is free, all round it)
        for (let far = Math.max(b.w, b.h) * TILE; far < 60; far += TILE) for (let k = 0; k < 16; k++) {
            const x = b.x - h + Math.cos(k * Math.PI / 8) * far, z = b.z - h + Math.sin(k * Math.PI / 8) * far, f = this.fit(b.type, x, z, b.rot, b.owner, undefined, true)
            if (f.no) continue
            const n = this._put(b.type, f, b.rot, b.owner, {...b, seed: (b.seed * 16807 + 11) % 1e6 | 0})
            this._did(() => this._w.takeAway(n))
            return n.id
        }
        return 'There is no room for another one near it'
    }

    // ── people and nature
    /** whether somebody can stand there, or something grow (null), or what is in the way */
    room(x: number, z: number, /** nothing else grows so near (metres) */ apart = 0): string | null {
        const w = this._w, h = this._half, i = Math.floor((x + h) / TILE), j = Math.floor((z + h) / TILE)
        if (i < 1 || j < 1 || i > w.map.w - 2 || j > w.map.w - 2) return 'That is the edge of the land'
        if (w.occupied[j * w.map.w + i]) return 'Something stands there'
        if (this._play.shut?.(x, z)) return 'It is too steep or wet here'
        return apart && this._play.state.sources.some(s => s.left > 0 && Math.abs(s.x - x) < apart && Math.hypot(s.x - x, s.z - z) < apart) ? 'Something grows there' : null
    }
    person(kind: Kind, x: number, z: number, owner = 0, turn = 0): number | string {
        const no = this.room(x, z)
        if (no) return no
        const u = this._w.spawnUnit(owner, UNIT_OF[kind] as UnitType, x + this._half, z + this._half)
        u.angle = turn
        this._did(() => this._w.takeAway(u))
        return u.id
    }
    private _putNature(g: Given, amount?: number): Extract<Thing, {sort: 'nature'}> {
        const part = this._nature.put(g), s = this._play.source(g, part, amount), it = this._w.nodes.get(s.id)!
        return {sort: 'nature', it, part, as: g}
    }
    /** away with it; and how it comes back, the very same one */
    private _takeNature({it, part}: Extract<Thing, {sort: 'nature'}>): () => void {
        // (one of the first stays listed, with nothing left: so a game kept knows that it is gone)
        if (part < 0) { this._w.takeAway(it); return () => this._w.insertNode(it) }
        const l = this._play.state.sources, k = l.findIndex(s => s.id === it.id), [s] = l.splice(k, 1)
        this._w.takeAway(it)
        this._nature.take(part)
        return () => { this._w.insertNode(it); this._play.state.sources.splice(k, 0, s); this._nature.back(part) }
    }
    grow(kind: Gives, x: number, z: number, shape = 0, look?: string, size = +(0.9 + Math.random() * 0.35).toFixed(2), turn = +(Math.random() * 6.28).toFixed(2)): number {
        const n = this._putNature({kind, x, z, size, turn, shape, ...look ? {look} : {}})
        this._did(() => this._takeNature(n))
        return n.it.id
    }

    // ── what they are like
    /** a building's own numbers: Age, Level, Wealth, Culture, Wear … (null: as the game has it) */
    look(id: number, key: string, value: number | null) {
        const b = this._w.buildings.get(id)
        if (!b) return
        const was = b.look, now = {...was}
        if (value === null) delete now[key]; else now[key] = value
        b.look = Object.keys(now).length ? now : undefined
        this._did(() => { b.look = was })
    }
    /** another one of its kind: other windows, other wood */
    another(id: number) { const b = this._w.buildings.get(id); if (!b) return; const was = b.seed; b.seed = (was * 48271 + 7) % 1e6 | 0; this._did(() => { b.seed = was }) }
    health(id: number, share: number) { const e = this._w.entities.get(id); if (!e || e.kind === 'node') return; const was = e.hp; e.hp = Math.max(1, share * (e.kind === 'building' ? e.maxHp : this._w.maxHp(e))); this._did(() => { e.hp = was }) }
    whose(id: number, owner: number) { const e = this._w.entities.get(id); if (!e || e.kind === 'node' || !this._w.players[owner]) return; const was = e.owner; e.owner = owner; this._did(() => { e.owner = was }) }
    stock(what: 'food' | 'wood' | 'stone' | 'ore', much: number) { const r = this._w.players[0].res, was = r[what]; r[what] = Math.max(0, much); this._did(() => { r[what] = was }) }
}
