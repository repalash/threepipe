import {TILE} from '../sim/defs.js'
import {BLOCK_BUILDING, PathGrid} from '../sim/path.js'
import {random} from '../looklab/plants.js'

// The new game as it runs: a state (plain data: who is where and does what, what is in stock, what is left to gather) and the
// rules that change it. Each rule is an item (items/items.json: its steps in words, its numbers); one in scratch does
// nothing. Whatever a person does says which step of which rule it is from (`why`): that is what the items' page shows.
// Nothing here draws (items/game.ts, field/people.ts do) and nothing here is random but by its own seed.

export type What = 'wood' | 'food' | 'stone'
export const WHATS: What[] = ['food', 'wood', 'stone']
export type Doing = 'stand' | 'walk' | 'gather' | 'mime'
export interface Person {
    id: number
    kind: 'villager' | 'scout'
    x: number
    z: number
    angle: number
    doing: Doing
    /** the points still to walk to */
    path: [number, number][]
    /** seconds left of what is done now */
    wait: number
    /** metres walked (the steps follow it) */
    gone: number
    /** told by the player: a thing to gather, or a place gone to */
    job: {source: number, what: What} | 'stay' | null
    carrying: {what: What, amount: number} | null
    /** the work acted out or done: a key of WORKS */
    work: string | null
    /** the rule and its step this is from */
    why: string
    /** the scout's next point */
    turn: number
}
export interface Source {id: number, item: string, index: number, part: number, x: number, z: number, what: What, left: number, wide: number}
export interface Town {x: number, z: number, wide: number, deep: number, turn: number, queue: {kind: Person['kind'], left: number, of: number}[]}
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
    next: number
}
export type RuleId = 'wandering-rule' | 'patrol-rule' | 'path-rule' | 'picking-rule' | 'sending-rule' | 'gathering-rule' | 'delivery-rule' | 'training-rule' | 'housing-rule' | 'starting-stock-rule' | 'sight-rule'
/** a number of an item's settings, as the table has it now */
export type Num = (item: string, key: string) => number
export interface Where {
    /** where villagers stroll, and the scout's round */
    yard: {x: number, z: number}
    round: [number, number][]
}
const TOOL_OF: Record<What, string> = {wood: 'chop', food: 'pick', stone: 'mine'}
const MIMES = ['chop', 'mine', 'build', 'hoe', 'pick']

export class Play {
    state!: State
    private _r = random(77)
    /** the map in squares of a metre (the search is in cells of its own: `TILE` of them) */
    private _grid: PathGrid
    private _half: number

    constructor(private _num: Num, private _on: (rule: RuleId) => boolean, private _where: Where, size: number) {
        this._half = size / 2
        this._grid = new PathGrid(size, size)
        this.state = {time: 0, stock: {food: 0, wood: 0, stone: 0}, people: [], sources: [], town: null, picked: [], townPicked: false, said: '', saidAt: -99, next: 1}
    }

    // ── the start
    restart(with_: {villagers: number, scouts: number, sources: Omit<Source, 'id'>[], town: Omit<Town, 'queue'> | null}) {
        this._r = random(77)
        const n = this._num, stock = this._on('starting-stock-rule')
        this.state = {time: 0, stock: {food: stock ? n('starting-stock-rule', 'food') : 0, wood: stock ? n('starting-stock-rule', 'wood') : 0, stone: stock ? n('starting-stock-rule', 'stone') : 0}, people: [], sources: with_.sources.map((s, id) => ({...s, id})), town: with_.town && {...with_.town, queue: []}, picked: [], townPicked: false, said: '', saidAt: -99, next: 1}
        for (let k = 0; k < with_.villagers; k++) this._add('villager', this._spot())
        for (let k = 0; k < with_.scouts; k++) { this._add('scout', this._where.round[k * 2 % this._where.round.length]).turn = k * 2 }
    }
    private _add(kind: Person['kind'], [x, z]: [number, number]): Person {
        const p: Person = {id: this.state.next++, kind, x, z, angle: this._r() * 6.28, doing: 'stand', path: [], wait: 1 + this._r() * 3, gone: 0, job: null, carrying: null, work: null, why: '', turn: 0}
        this.state.people.push(p)
        return p
    }
    /** as many as there should be: more come to the yard, the last ones go */
    many(kind: Person['kind'], count: number) {
        const of = this.state.people.filter(p => p.kind === kind)
        for (const p of of.slice(count)) { this.state.people = this.state.people.filter(q => q !== p); this.state.picked = this.state.picked.filter(id => id !== p.id) }
        for (let k = of.length; k < count; k++) this._add(kind, kind === 'villager' ? this._spot() : this._where.round[k * 2 % this._where.round.length])
    }

    /** what one cannot walk through: boxes and rounds (metres); the squares under them are closed */
    close(boxes: {x: number, z: number, wide: number, deep: number}[], shut: (x: number, z: number) => boolean = () => false) {
        const g = this._grid, h = this._half
        g.block.fill(0)
        for (const b of boxes) {
            for (let j = Math.floor(b.z - b.deep / 2 + h); j <= Math.floor(b.z + b.deep / 2 + h - 0.001); j++) for (let i = Math.floor(b.x - b.wide / 2 + h); i <= Math.floor(b.x + b.wide / 2 + h - 0.001); i++) if (g.inside(i, j)) g.block[j * g.w + i] = BLOCK_BUILDING
        }
        for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (shut(i + 0.5 - h, j + 0.5 - h)) g.block[j * g.w + i] = BLOCK_BUILDING
    }

    // ── path-rule: the shortest way over open squares, made straight; without it, straight ahead
    /** the way from a person to a place; `reach`: near enough, in metres round a box */
    way(p: {x: number, z: number}, x: number, z: number, wide = 0, deep = 0, reach = 0): [number, number][] {
        if (!this._on('path-rule')) {
            if (!wide) return [[x, z]]
            // to the near side of the box
            const cx = Math.max(x - wide / 2, Math.min(x + wide / 2, p.x)), cz = Math.max(z - deep / 2, Math.min(z + deep / 2, p.z)), d = Math.hypot(p.x - cx, p.z - cz) || 1
            return [[cx + (p.x - cx) / d * reach, cz + (p.z - cz) / d * reach]]
        }
        const g = this._grid, h = this._half, cell = (v: number) => Math.max(0, Math.min(g.w - 1, Math.floor(v + h)))
        let [ex, ez] = [cell(x), cell(z)]
        if (!wide && !g.passable(ex, ez)) { const n = g.nearestPassable(ex, ez, -1, 20); if (n) [ex, ez] = n }
        const box = wide ? [cell(x - wide / 2), cell(z - deep / 2), cell(x + wide / 2 - 0.001), cell(z + deep / 2 - 0.001)] : [ex, ez, ex, ez]
        const found = g.find(cell(p.x), cell(p.z), box[0], box[1], box[2], box[3], -1, wide ? Math.max(1, Math.round(reach)) : 0, 40000)
        if (!found) return []
        const end: [number, number] | undefined = !wide && !found.partial && cell(x) === ex && cell(z) === ez ? [(x + h) * TILE, (z + h) * TILE] : undefined
        const flat = g.smooth(found.tiles, (p.x + h) * TILE, (p.z + h) * TILE, -1, end), out: [number, number][] = []
        for (let k = 0; k < flat.length; k += 2) out.push([flat[k] / TILE - h, flat[k + 1] / TILE - h])
        return out
    }
    private _spot(): [number, number] { const n = this._num, w = this._where.yard; return [w.x + (this._r() - 0.5) * 2 * n('wandering-rule', 'wide'), w.z + (this._r() - 0.5) * n('wandering-rule', 'wide')] }
    private _go(p: Person, way: [number, number][], why: string) { p.path = way; p.doing = way.length ? 'walk' : 'stand'; p.work = null; p.why = why }
    say(what: string) { this.state.said = what; this.state.saidAt = this.state.time }

    // ── what the player does
    /** picking-rule: these are the ones spoken to; none: nobody is */
    pick(ids: number[]) { if (!this._on('picking-rule')) return; this.state.picked = ids; this.state.townPicked = false }
    pickTown() { if (!this._on('picking-rule') || !this.state.town) return; this.state.picked = []; this.state.townPicked = true }
    get chosen() { return this.state.people.filter(p => this.state.picked.includes(p.id)) }

    /** sending-rule 1: to a place, each to a spot of their own beside the others */
    send(x: number, z: number) {
        const go = this.chosen, apart = this._num('sending-rule', 'apart')
        if (!go.length) return
        if (!this._on('sending-rule')) { this.say('They do not know how to go where they are told: the Sending rule is in scratch.'); return }
        go.forEach((p, k) => {
            const ring = Math.ceil((Math.sqrt(k + 1) - 1) / 2), a = k * 2.4, r = k ? ring * apart * 1.05 : 0
            p.job = 'stay'
            p.wait = this._num('sending-rule', 'stay')
            this._go(p, this.way(p, x + Math.cos(a) * r, z + Math.sin(a) * r), 'sending-rule.1')
        })
    }
    /** gathering-rule 1: to something that gives */
    gather(source: number) {
        const s = this.state.sources[source], go = this.chosen.filter(p => p.kind === 'villager')
        if (!s || s.left <= 0) return
        if (!go.length) { if (this.chosen.length) this.say('A scout does not gather. Pick a villager.'); return }
        if (!this._on('gathering-rule')) { this.say('They do not know how to gather: the Gathering rule is in scratch.'); return }
        for (const p of go) this._toSource(p, s, 'gathering-rule.1')
    }
    private _toSource(p: Person, s: Source, why: string) { p.job = {source: s.id, what: s.what}; this._go(p, this.way(p, s.x, s.z, s.wide, s.wide, 0.8), why); if (!p.path.length) p.wait = 0 }
    /** training-rule 1: paid at once, then it takes its time; what is in the way, in words, or null */
    cannot(kind: Person['kind']): string | null {
        const n = this._num, s = this.state
        if (!s.town) return 'There is no town centre'
        if (!this._on('training-rule')) return 'The Training rule is in scratch'
        if (s.town.queue.length >= n('training-rule', 'queue')) return 'Enough are waiting already'
        if (s.stock.food < n('training-rule', kind)) return `Not enough food: ${n('training-rule', kind)} needed`
        if (this._on('housing-rule') && s.people.length + s.town.queue.length >= n('housing-rule', 'room')) return `No room for more than ${n('housing-rule', 'room')} people`
        return null
    }
    train(kind: Person['kind']) {
        const no = this.cannot(kind), t = this.state.town
        if (no || !t) { this.say(no ?? ''); return }
        this.state.stock.food -= this._num('training-rule', kind)
        const of = this._num('training-rule', kind === 'villager' ? 'villagerTime' : 'scoutTime')
        t.queue.push({kind, left: of, of})
    }

    // ── what goes on by itself
    step(dt: number) {
        dt = Math.min(0.1, dt)
        const s = this.state, n = this._num
        s.time += dt
        // training-rule 2: the first in the row; done, it comes out at the door
        const first = s.town?.queue[0]
        if (s.town && first && this._on('training-rule')) {
            first.left -= dt
            if (first.left <= 0) {
                s.town.queue.shift()
                const [x, z] = this.door, p = this._add(first.kind, [x, z])
                p.job = 'stay'
                p.wait = 6
                this._go(p, this.way(p, x + (this._r() - 0.5) * 4, z - 2.5 - this._r() * 2), 'training-rule.3')
                this.say(`A new ${first.kind} has come out of the town centre.`)
            }
        }
        for (const p of s.people) {
            if (p.path.length) this._walk(p, dt, n(p.kind, 'speed'))
            else if (p.kind === 'scout') this._scout(p, dt)
            else this._villager(p, dt)
        }
    }
    /** just outside the town centre's door */
    get door(): [number, number] { const t = this.state.town!, d = t.deep / 2 + 0.9; return [t.x - Math.sin(t.turn) * d, t.z - Math.cos(t.turn) * d] }

    private _walk(p: Person, dt: number, speed: number) {
        let far = speed * dt
        while (far > 0 && p.path.length) {
            const [x, z] = p.path[0], dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz)
            if (d > 0.01) { const want = Math.atan2(dx, dz), by = Math.atan2(Math.sin(want - p.angle), Math.cos(want - p.angle)); p.angle += Math.max(-dt * 7, Math.min(dt * 7, by)) }
            const s = Math.min(d, far)
            if (d > 1e-6) { p.x += dx / d * s; p.z += dz / d * s }
            p.gone += s
            far -= s
            if (d - s < 0.02) p.path.shift()
            else break
        }
        if (!p.path.length) p.doing = 'stand'
    }

    private _scout(p: Person, dt: number) {
        p.wait -= dt
        if (p.job === 'stay') { p.why = 'sending-rule.2'; if (p.wait > 0) return; p.job = null }
        if (!this._on('patrol-rule')) { p.why = ''; return }
        if (p.wait > 0) { p.why = 'patrol-rule.2'; return }
        const r = this._where.round
        p.turn = (p.turn + 1) % r.length
        this._go(p, this.way(p, ...r[p.turn]), 'patrol-rule.1')
        p.wait = this._r() < this._num('patrol-rule', 'rests') ? 3 + this._r() * 3 : 0
    }

    private _villager(p: Person, dt: number) {
        const s = this.state, n = this._num
        if (p.job && p.job !== 'stay') {
            const src = s.sources[p.job.source], full = n('gathering-rule', 'carry')
            // home with hands full, or with what there was
            if (p.carrying && (p.carrying.amount >= full || p.carrying.what !== p.job.what || src.left <= 0)) {
                const t = s.town
                if (!t || !this._on('delivery-rule')) { p.doing = 'stand'; p.why = ''; p.work = null; if (p.wait < -5) return; p.wait = -9; this.say(t ? 'Their hands are full, and they do not know where to bring it: the Delivery rule is in scratch.' : 'Their hands are full, and there is no town centre to bring it to.'); return }
                const out = Math.max(Math.abs(p.x - t.x) - t.wide / 2, Math.abs(p.z - t.z) - t.deep / 2)
                if (out < 1.8) {
                    // delivery-rule 2: into the stock, then back for more
                    s.stock[p.carrying.what] += p.carrying.amount
                    p.carrying = null
                    if (src.left > 0) this._toSource(p, src, 'delivery-rule.3')
                    else this._another(p, src)
                } else this._go(p, this.way(p, t.x, t.z, t.wide, t.deep, 1), 'delivery-rule.1')
                return
            }
            if (src.left <= 0) { this._another(p, src); return }
            if (Math.max(Math.abs(p.x - src.x), Math.abs(p.z - src.z)) - src.wide / 2 > 2) { this._toSource(p, src, 'gathering-rule.1'); if (!p.path.length) { p.job = null; this.say('There is no way there.') } return }
            // gathering-rule 2: one by one
            if (p.doing !== 'gather') { p.doing = 'gather'; p.work = TOOL_OF[src.what]; p.why = 'gathering-rule.2'; p.wait = n('gathering-rule', src.what); p.angle = Math.atan2(src.x - p.x, src.z - p.z) }
            p.wait -= dt
            if (p.wait <= 0) {
                p.wait += n('gathering-rule', src.what)
                src.left--
                p.carrying = {what: src.what, amount: (p.carrying?.what === src.what ? p.carrying.amount : 0) + 1}
            }
            return
        }
        p.wait -= dt
        // sending-rule 2: stay where one was sent
        if (p.job === 'stay') { p.doing = 'stand'; p.work = null; p.why = 'sending-rule.2'; if (p.wait > 0) return; p.job = null }
        if (!this._on('wandering-rule')) { p.doing = 'stand'; p.work = null; p.why = ''; return }
        if (p.wait > 0) { if (p.doing === 'stand') p.why = 'wandering-rule.1'; return }
        // wandering-rule: stand; then a stroll, or a piece of work acted out
        if (p.doing === 'mime' || p.why !== 'wandering-rule.1') { p.doing = 'stand'; p.work = null; p.why = 'wandering-rule.1'; p.wait = n('wandering-rule', 'stands') * (0.5 + this._r()) } else if (this._r() < n('wandering-rule', 'strolls')) this._go(p, this.way(p, ...this._spot()), 'wandering-rule.2')
        else { p.doing = 'mime'; p.work = MIMES[Math.floor(this._r() * MIMES.length)]; p.why = 'wandering-rule.3'; p.wait = 4 + this._r() * 5 }
    }
    /** gathering-rule 4: the nearest other one that gives the same */
    private _another(p: Person, was: Source) {
        const far = this._num('gathering-rule', 'looks'), next = this.state.sources.filter(o => o.what === was.what && o.left > 0).map(o => ({o, d: Math.hypot(o.x - was.x, o.z - was.z)})).filter(q => q.d < far).sort((a, b) => a.d - b.d)[0]
        if (next) this._toSource(p, next.o, 'gathering-rule.4')
        else { p.job = null; p.doing = 'stand'; p.work = null; p.why = ''; p.wait = 2; this.say(`There is no more ${was.what} near.`) }
    }
}
