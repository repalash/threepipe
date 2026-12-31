import type {BuildingType} from '../../grammar-rts/sim/defs.js'
import {TILE} from '../../grammar-rts/sim/defs.js'
import type {Match} from '../../grammar-rts/play/match.js'
import type {Command, Unit, World} from '../../grammar-rts/sim/world.js'
import {isBridge, type Placed, THINGS} from '../../grammar-rts/things/things.js'
import {Body, HOLDS} from './body.js'
import {answer, LINES, pick} from './lines.js'
import {type Judge, Mind, type Trait, TRAITS, WAGON} from './mind.js'
import {BUILDS, type Spot, spotsOf} from './places.js'
import {called, closest, type Heard, parse, type Task} from './words.js'

// All who live here, and what they share: where everything is, where things are brought, who hears what is said. It runs on the match
// (play/match.ts) as it goes on, with the sandbox open: whoever is put on the land gets a name and a mind, whoever is taken off is gone (and
// is the same one again when that is taken back). Nothing here draws.

export const NAMES = ['Rowan', 'Wren', 'Ash', 'Fern', 'Robin', 'Sorrel', 'Reed', 'Hazel', 'Moss', 'Linden', 'Clay', 'Sage'], HORSES = ['Clover', 'Biscuit', 'Thistle', 'Pepper']
type Res = 'food' | 'wood' | 'stone' | 'ore'
/** where each thing can be brought, besides what the rules know (granary, sawmill, hall) */
const STORES: Record<Res, string[]> = {wood: ['woodpile', 'campfire'], food: ['stall', 'barrels', 'campfire'], stone: ['signpost', 'woodpile', 'campfire'], ore: ['stall', 'campfire']}
/** (bits of the ways' map: sim/path.ts has 1, 2 and 4) */
const THING = 8
/** wood the campfire takes each second */
const BURNS = 0.12

export class Soul {
    readonly body: Body
    readonly mind: Mind
    /** a wagon's */
    readonly load: {what: Res | null, many: number} = {what: null, many: 0}
    constructor(readonly id: number, readonly name: string, readonly wagon: boolean, trait: Trait, private _v: Village) { this.body = new Body(this, _v); this.mind = new Mind(this, trait, _v) }
    says(text: string) { this._v.said(this, text, 'say') }
    thinks(text: string) { this._v.said(this, text, 'think') }
}

/** the models: who decides what they do by themselves (decide.ts; until it is there they only do as they are told), who understands more than words
 * (sense.ts), who talks (talker.ts) */
export interface Helps {
    judge?: Judge
    understand?: (text: string, v: Village, self: Soul, first: Heard) => Promise<Heard>
    talk?: (who: Soul, said: string, v: Village) => Promise<string>
}
export interface Place {
    things(): readonly Placed[]
    look(part: number): string
    /** where the player points (`point`), or what is in the middle of the picture (`look`) */
    here(how: 'point' | 'look'): {x: number, z: number}
    hour(): number
    /** who hangs from the player's hand */
    carried(): number | null
}

export class Village {
    /** those who are there now */
    readonly souls = new Map<number, Soul>()
    private _ever = new Map<number, Soul>()
    private _then = -1
    private _spots: Spot[] = []
    private _spotted = -1
    private _named = [0, 0]
    readonly helps: Helps = {}
    /** somebody says or thinks something */
    said: (who: Soul, text: string, how: 'say' | 'think') => void = () => { /* the page's */ }
    /** what the player said was understood so */
    heard: (who: Soul, h: Heard, by: 'words' | 'model') => void = () => { /* the page's */ }

    constructor(readonly play: Match, private _place: Place, readonly random: () => number = Math.random) { play.minds = true }

    get world(): World { return this.play.world }
    get time() { return this.play.world.time }
    get night() { const h = this._place.hour(); return h > 21.5 || h < 5.5 }
    get partOfDay() { const h = this._place.hour(); return this.night ? 'night' : this.evening ? 'evening' : h < 11 ? 'morning' : h < 14 ? 'noon' : 'afternoon' }
    /** there is enough of everything for a house; and one is needed, and nobody at it */
    get canBuild() { return !this.play.cannotBuild('house') }
    get lacksHouse() { const {houses, people} = this.play.state; return this.canBuild && houses.length * 2 < people.length && ![...this.souls.values()].some(s => s.body.task?.act === 'build' || s.body.queue.some(t => t.act === 'build')) }
    get evening() { const h = this._place.hour(); return h > 17.5 && h <= 21.5 }
    private get _half() { return this.world.map.w * TILE / 2 }
    order(c: Command) { this.world.obey(c) }

    /** a moment on; as often as one likes, ten times a second is enough for them */
    step() {
        const held = this._place.carried(), now = this.time
        for (const s of this.souls.values()) {
            const is = s.id === held
            if (is && !s.body.held) { this.order({c: 'stop', p: 0, ids: [s.id]}); this.play.acts.delete(s.id); s.says(pick(LINES[s.mind.trait.tone].lifted, this.random)); s.mind.remember('the player lifted you high into the air') }
            if (!is && s.body.held && this.random() < 0.7) s.says(pick(LINES[s.mind.trait.tone].landed, this.random))
            s.body.held = is
        }
        if (now - this._then < 0.1 && now >= this._then) return
        const dt = Math.min(1, Math.max(0, now - this._then))
        this._then = now
        this._census()
        // (the fire burns wood)
        const {res} = this.world.players[0]
        res.wood = Math.max(0, res.wood - dt * BURNS)
        for (const s of this.souls.values()) { s.body.step(); s.mind.step(dt) }
    }
    private _census() {
        const w = this.world
        for (const u of w.units.values()) {
            if (u.owner !== 0 || u.type !== 'folk' && u.type !== 'pathfinder' || this.souls.has(u.id)) continue
            let s = this._ever.get(u.id)
            if (!s) {
                const wagon = u.type === 'pathfinder', k = this._named[+wagon]++, l = wagon ? HORSES : NAMES, name = l[k % l.length] + (k >= l.length ? ' ' + (Math.floor(k / l.length) + 1) : '')
                this._ever.set(u.id, s = new Soul(u.id, name, wagon, wagon ? WAGON : TRAITS[k % TRAITS.length], this))
            }
            if (s.wagon) this.play.loose.add(u.id)
            this.souls.set(u.id, s)
        }
        for (const [id, s] of this.souls) if (!w.units.has(id)) { s.body.stop(); this.souls.delete(id) }
    }

    // ── where things are
    spots(): Spot[] {
        if (this._spotted !== this.time || !this._spots.length) { this._spotted = this.time; this._spots = spotsOf(this.play, this._place.things(), this.souls.values(), p => this._place.look(p)) }
        return this._spots
    }
    /** where it is now (null: it is no more). A place stays where it is */
    spot(s: Spot): Spot | undefined { return s.id ? this.spotOf(s.id) : s }
    spotOf(id: number): Spot | undefined { return this.spots().find(o => o.id === id) }
    here(how: 'point' | 'look' = 'point'): Spot { return {...this._place.here(how), id: 0, sort: 'place', kind: 'place', name: how === 'look' ? 'you' : 'there', wide: 0, words: []} }
    turnOf(s: Spot): number | undefined { return this._place.things().find(o => o.id === s.id)?.turn }
    somewhere(from: {x: number, z: number}): Spot {
        const half = this._half - 8, a = this.random() * 6.283, d = 6 + this.random() * 14, c = (v: number) => Math.max(-half, Math.min(half, v))
        return {...this.here(), x: c(from.x + Math.cos(a) * d), z: c(from.z + Math.sin(a) * d), name: 'a walk'}
    }
    /** a free spot at its edge, on the side of who comes; each a little further round, so that they do not stand in each other */
    beside(s: Spot, from: {x: number, z: number}, near: number, id: number): {x: number, z: number} {
        const h = this._half, w = this.world, u = w.units.get(id)
        if (!s.wide && !near) return {x: s.x, z: s.z}
        const first = Math.atan2(from.x - s.x, from.z - s.z), others = [...w.units.values()].filter(o => o.id !== id)
        let far = s.wide + near
        for (let round = 0; round < 3; round++, far += 0.9) for (let k = 0; k < 17; k++) {
            const a = first + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.38, x = s.x + Math.sin(a) * far, z = s.z + Math.cos(a) * far
            if (near >= 0 && !w.grid.passable(Math.floor((x + h) / w.grid.cell), Math.floor((z + h) / w.grid.cell), u?.owner)) continue
            if (others.some(o => o.id !== s.id && !o.path?.length && Math.hypot(o.x - h - x, o.z - h - z) < 0.75)) continue
            return {x, z}
        }
        return {x: s.x + Math.sin(first) * far, z: s.z + Math.cos(first) * far}
    }
    seat(from: {x: number, z: number}): Spot | undefined {
        const all = this.spots(), taken = [...this.souls.values()].flatMap(s => s.body.task?.act === 'rest' && s.body.task.to ? [s.body.task.to.id] : [])
        return closest(all.filter(s => s.kind === 'bench' && !taken.includes(s.id)), from) ?? all.find(s => s.kind === 'campfire')
    }
    /** things stand in the way of those who walk: said to the ways' map whenever they change */
    solid() {
        const {grid} = this.world, h = this._half, {block} = grid
        for (let k = 0; k < block.length; k++) block[k] &= ~THING
        for (const o of this._place.things()) {
            if (isBridge(o.item) || THINGS[o.item]?.wet) continue
            const r = (THINGS[o.item]?.wide ?? 1) * 0.6, n = Math.ceil(r / grid.cell), cx = Math.floor((o.x + h) / grid.cell), cz = Math.floor((o.z + h) / grid.cell)
            for (let j = cz - n; j <= cz + n; j++) for (let i = cx - n; i <= cx + n; i++) if (grid.inside(i, j) && Math.hypot((i + 0.5) * grid.cell - h - o.x, (j + 0.5) * grid.cell - h - o.z) < r) block[j * grid.w + i] |= THING
        }
        // (who was on their way looks for another)
        for (const u of this.world.units.values()) if (u.order) u.wantPath = true
    }

    // ── what is brought where
    store(what: Res, from: {x: number, z: number}): Spot | undefined {
        const all = this.spots(), h = this._half, b = this.world.nearestDrop(0, what, from.x + h, from.z + h)
        if (b) return all.find(s => s.id === b.id)
        for (const k of STORES[what]) { const s = closest(all.filter(o => o.kind === k), from); if (s) return s }
        return closest(all.filter(s => s.sort === 'thing'), from) ?? {...this.here(), x: 0, z: 0}
    }
    /** a wagon that waits near by, with room */
    wagonFor(from: {x: number, z: number}): Spot | undefined {
        const all = [...this.souls.values()].filter(s => s.wagon && !s.body.held && s.load.many < HOLDS && s.body.task?.act !== 'haul').flatMap(s => { const o = this.spotOf(s.id); return o && Math.hypot(o.x - from.x, o.z - from.z) < 9 ? [o] : [] })
        return closest(all, from)
    }
    unload(who: Soul, u: Unit, wagon: number | null) {
        const what = u.carry as Res, many = Math.round(u.carryN), w = wagon === null ? null : this.souls.get(wagon)
        u.carry = null
        u.carryN = 0
        if (w && (!w.load.many || w.load.what === what)) { w.load.what = what; w.load.many = Math.min(HOLDS, w.load.many + many) } else this.world.players[0].res[what] += many
        who.mind.remember(w ? `you loaded ${many} ${what} on ${w.name}'s wagon` : `you brought in ${many} ${what}`)
    }
    bring(who: Soul) { const {load} = who; if (load.what) { this.world.players[0].res[load.what] += load.many; who.mind.remember(`you brought in ${load.many} ${load.what}`) } load.what = null; load.many = 0 }
    /** where a building goes near a place, in squares of the map; or why it cannot */
    site(type: BuildingType, to: {x: number, z: number}): {tx: number, tz: number} | string {
        const h = this._half
        let no = 'There is no room for it.'
        for (let far = 0; far < 30; far += 2) for (let k = 0; k < (far ? 12 : 1); k++) {
            const a = k * Math.PI / 6, x = to.x + Math.cos(a) * far, z = to.z + Math.sin(a) * far, f = this.play.fit(type, x, z)
            if (!f.no && !this._place.things().some(o => { const r = (THINGS[o.item]?.wide ?? 1) + 1.2; return Math.abs(o.x - f.x) < f.wide / 2 + r && Math.abs(o.z - f.z) < f.deep / 2 + r })) return {tx: Math.round((f.x + h - f.wide / 2) / TILE), tz: Math.round((f.z + h - f.deep / 2) / TILE)}
            if (f.no && /enough|age|scratch/i.test(f.no)) no = f.no + '.'
            if (no.startsWith('Not enough')) return no
        }
        return no
    }

    // ── talk
    /** two who have met: a few words to and fro; `news`: what one was told to tell */
    *chat(a: Soul, b: Soul, news?: string): Generator<void, boolean, void> {
        const wait = (s: number) => a.body.wait(s), seen = () => { const o = this.spotOf(b.id), m = this.spotOf(a.id); if (o) a.body.face(o); if (m) b.body.face(m) }
        const over = {is: false}, la = LINES[a.mind.trait.tone], lb = LINES[b.mind.trait.tone], end = this.time + 14
        // (the other one stops for it)
        b.body.between((function*(this: Village): Generator<void, boolean, void> { while (!over.is && this.time < end) yield; return true }).call(this))
        try {
            seen()
            a.says(news ? `${b.name}, ${news.replace(/^(?:he|she|they) (?:is|are)\b/, 'you are').replace(/^(?:he|she|they)\b/, 'you')}!` : pick(this.random() < 0.3 ? la.hello : la.chats, this.random))
            yield* wait(2.6)
            seen()
            b.says(pick(lb.answers, this.random))
            yield* wait(2.4)
            if (!news && this.random() < 0.6) { seen(); b.says(pick(lb.chats, this.random)); yield* wait(2.6); a.says(pick(la.answers, this.random)); yield* wait(2) }
        } finally { over.is = true }
        for (const [s, o] of [[a, b], [b, a]]) { s.mind.needs.company = Math.min(1, s.mind.needs.company + 0.6); s.mind.needs.joy = Math.min(1, s.mind.needs.joy + 0.12); s.mind.remember(`you had a chat with ${o.name}`) }
        if (news) { b.mind.remember(`${a.name} told you: ${news}`); b.mind.hears(a.name, news) }
        return true
    }
    /** The player says something, to one, or (none picked) to whom it is addressed: by name, everybody, else whoever is nearest to where one looks */
    async hear(said: string, picked: number | null): Promise<Soul[]> {
        const {ids, text} = called(said, [...this.souls.values()]), to = ids ?? (picked !== null && this.souls.has(picked) ? [picked] : [closest(this.spots().filter(s => s.sort === 'person'), this.here('look'))?.id ?? -1]), who = to.flatMap(id => this.souls.get(id) ?? [])
        await Promise.all(who.map(async s => this._hears(s, text)))
        return who
    }
    private async _hears(s: Soul, text: string) {
        const here = this.here(), first = parse(text, {spots: this.spots(), ...s.body.at, self: s.id, here})
        let h = first, by: 'words' | 'model' = 'words'
        if (first.sure < 0.7 && this.helps.understand) { try { h = await this.helps.understand(text, this, s, first); if (h !== first) by = 'model' } catch (e) { console.warn('sense:', e) } }
        s.mind.remember(`the player said to you: "${text}"`)
        s.mind.needs.company = Math.min(1, s.mind.needs.company + 0.15)
        this.heard(s, h, by)
        const does = h.tasks.filter(t => t.act !== 'say'), l = LINES[s.mind.trait.tone], lasts = /\b(?:from now on|always|every (?:day|night|time)|never|keep|your job|whenever|today)\b/i.test(text)
        // (what is no question they bear in mind when they decide; what is to last, for longer)
        if (!/\?/.test(text) && (lasts || !does.length)) s.mind.hears('The player', text, lasts ? 900 : 180)
        if (does.length) {
            s.body.does(does)
            s.mind.thought = 'You asked me to'
            if (does[0].act !== 'talk' || !does[0].words) s.says(pick(l.yes, this.random))
            return
        }
        // (only talk: they think again, with that in mind)
        if (!/\?/.test(text)) s.mind.again()
        if (this.helps.talk) { try { const reply = await this.helps.talk(s, text, this); if (reply) { s.says(reply); s.mind.remember(`you answered: "${reply}"`); return } } catch (e) { console.warn('talk:', e) } }
        s.says(h.sure < 0.35 && !/\?/.test(text) && text.split(' ').length > 1 ? pick(l.what, this.random) : answer(s, text, this))
    }
    /** a task in words */
    wordsFor(t: Task): string {
        const to = t.to?.name ?? '', the = t.to?.sort === 'person' ? to : to && `the ${to}`
        switch (t.act) {
        case 'go': case 'come': return t.to?.sort === 'place' ? 'going for a walk' : `going to ${the}`
        case 'follow': return `following ${t.to ? the : 'you'}`
        case 'stop': return 'waiting here'
        case 'rest': return `resting${the ? ' by ' + the : ''}`
        case 'chop': return `getting wood${to.endsWith('tree') ? ' from ' + the : ''}`
        case 'mine': return 'breaking stone'
        case 'pick': return 'picking berries'
        case 'hunt': return 'hunting deer'
        case 'farm': return 'working in the field'
        case 'build': return `building ${t.type ? 'a ' + (BUILDS[t.type]?.[0] ?? t.type) : 'something'}`
        case 'talk': return `going to talk to ${the || 'somebody'}`
        case 'wave': return 'waving'
        case 'dance': return 'dancing'
        case 'haul': return `carrying things${the ? ' to ' + the : ''}`
        case 'say': return 'talking'
        }
    }
}
