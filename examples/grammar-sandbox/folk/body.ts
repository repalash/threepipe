import type {Unit, World} from '../../grammar-rts/sim/world.js'
import {TILE} from '../../grammar-rts/sim/defs.js'
import {closest, sourcesOf, type Task} from './words.js'
import type {Spot} from './places.js'
import type {Soul, Village} from './village.js'

// How a task is done: each is a small script that goes on a step at a time (a generator), by the orders of the game's own rules
// (sim/world.ts finds the way, chops, builds). To be told something else is to drop the script and begin another; to be lifted off the
// ground only holds it up: put down again, they go on to where they were going.

type Script = Generator<void, boolean, void>
/** as near as this one is there (metres) */
const THERE = 0.9
/** what one takes along at once, and what the wagon holds */
export const LOAD = 10, HOLDS = 40

export class Body {
    task: Task | null = null
    /** what comes after it */
    readonly queue: Task[] = []
    private _script: Script | null = null
    /** something that came between, until it is over: the task waits */
    private _between: Script | null = null
    /** in the hand of the player; and that they were, since a script last asked */
    held = false
    private _lifted = false
    private get _wasLifted() { const l = this._lifted; this._lifted = false; return l }

    constructor(private _soul: Soul, private _v: Village) {}

    get unit(): Unit | undefined { return this._v.world.units.get(this._soul.id) }
    get busy() { return !!this.task || !!this._between || this.queue.length > 0 }
    private get _w(): World { return this._v.world }
    private get _half() { return this._w.map.w * TILE / 2 }
    get at(): {x: number, z: number} { const u = this.unit, h = this._half; return u ? {x: u.x - h, z: u.z - h} : {x: 0, z: 0} }
    private _far(s: {x: number, z: number}) { const a = this.at; return Math.hypot(a.x - s.x, a.z - s.z) }

    /** `now`: in place of all there was to do */
    does(tasks: Task[], now = true) { if (now) { this.stop(); this.queue.length = 0 } this.queue.push(...tasks) }
    stop() {
        this._script = this._between = null
        this.task = null
        this._still()
        if (this.unit?.order) this._v.order({c: 'stop', p: 0, ids: [this._soul.id]})
    }
    /** something quick first */
    between(s: Script) { this._still(); if (this.unit?.order) this._v.order({c: 'stop', p: 0, ids: [this._soul.id]}); this._between = s }
    act(clip: string) { if (this._v.play.acts.get(this._soul.id)?.clip !== clip) this._v.play.acts.set(this._soul.id, {clip, since: this._v.time}) }
    private _still() { this._v.play.acts.delete(this._soul.id) }
    face(s: {x: number, z: number}) { const u = this.unit, a = this.at; if (u && this._far(s) > 0.05) u.angle = Math.atan2(s.x - a.x, s.z - a.z) }

    step() {
        if (this.held) this._lifted = true
        if (this.held || !this.unit) return
        if (this._between) { if (this._between.next().done) { this._between = null; this._still() } return }
        if (!this._script) {
            const t = this.queue.shift()
            if (!t) return
            this.task = t
            this._script = this._of(t)
        }
        const r = this._script.next()
        if (!r.done) return
        const t = this.task
        this._script = this.task = null
        this._still()
        if (t) this._soul.memory.did(t, r.value)
    }

    /** what goes on this very moment */
    get doing(): string {
        const u = this.unit, o = u?.order, t = o?.target === undefined ? undefined : this._w.entities.get(o.target), clip = this._v.play.acts.get(this._soul.id)?.clip
        if (!u) return ''
        if (this.held) return 'In your hand'
        const full = u.carryN > 0.5 ? `, ${Math.floor(u.carryN)} ${u.carry} in hand` : ''
        if (u.anim === 'gather') return `Working: ${Math.floor(u.carryN)} of ${LOAD} ${u.carry ?? ''}`
        if (u.anim === 'build' && t?.kind === 'building') return `Building: ${Math.round(t.progress * 100)}%`
        if (o) return `Walking: ${this.way.reduce((s, p, k, l) => s + (k ? Math.hypot(p.x - l[k - 1].x, p.z - l[k - 1].z) : 0), 0).toFixed(1)} m to go${full}`
        if (this._between) return 'Listening to somebody'
        return clip === 'sit' ? 'Sitting, until told something else' : clip === 'sleep' ? 'Asleep, until told something else' : clip ? clip[0].toUpperCase() + clip.slice(1) : this.task?.act === 'follow' ? 'Beside them, until told something else' : this.task ? 'Standing a moment' : 'Nothing to do'
    }
    /** the way that was found, from here on: its corners (none: they do not walk) */
    get way(): {x: number, z: number}[] {
        const u = this.unit, h = this._half, out = [this.at]
        if (!u?.order || !u.path || u.anim === 'gather' || u.anim === 'build') return []
        for (let k = u.pathI * 2; k < u.path.length; k += 2) out.push({x: u.path[k] - h, z: u.path[k + 1] - h})
        return out.length > 1 ? out : []
    }

    // ── the scripts
    private _of(t: Task): Script {
        switch (t.act) {
        case 'go': case 'come': return this._goes(t)
        case 'follow': return this._follow(t)
        case 'stop': return this.wait(20)
        case 'rest': return this._rest(t)
        case 'chop': case 'mine': case 'pick': case 'hunt': case 'farm': return this._soul.wagon ? this._attend(t) : this._gather(t)
        case 'build': return this._build(t)
        case 'talk': return this._talk(t)
        case 'haul': return this._soul.wagon ? this._unload(t.to) : this._deliver(t.to)
        case 'wave': return this.acts('wave', 2.6)
        case 'dance': return this._soul.wagon ? this.wait(1) : this.acts('dance', 9)
        case 'say': return this.wait(0.2)
        }
    }
    *wait(seconds: number): Script { const end = this._v.time + seconds; while (this._v.time < end) yield; return true }
    *acts(clip: string, seconds: number, to?: {x: number, z: number}): Script { if (to) this.face(to); this.act(clip); yield* this.wait(seconds); this._still(); return true }

    /** To beside something, wherever it goes meanwhile; whether it got there. `near`: how far from its edge one stops */
    *walk(to: Spot, near = 0.75): Script {
        const id = this._soul.id
        this._still()
        for (let tries = 0; tries < 4; tries++) {
            // (put down elsewhere: it begins anew)
            const now = this._v.spot(to) ?? to, goal = this._v.beside(now, this.at, near, id)
            if (this._far(goal) < THERE) { this.face(now); return true }
            this._v.order({c: 'move', p: 0, ids: [id], x: goal.x + this._half, z: goal.z + this._half})
            for (let k = 0; this.unit?.order; k++) {
                yield
                if (this._wasLifted) tries = -1
                // (somebody who walks: after them)
                const there = k % 5 ? null : this._v.spot(to)
                if (there && Math.hypot(there.x - now.x, there.z - now.z) > 1.2) { tries = Math.min(tries, 1); break }
            }
            yield
            if (this._far(goal) < THERE + 0.4) { this.face(now); return true }
        }
        const now = this._v.spot(to) ?? to
        return this._far(now) < now.wide + near + 1.6
    }
    private *_goes(t: Task): Script {
        const there = !!t.to && (yield* this.walk(t.to, t.to.sort === 'place' ? 0 : undefined))
        if (there) yield* this.wait(t.told ? 6 : 2.5)
        return there
    }
    /** after somebody, or after where the player looks, until they are told something else */
    private *_follow(t: Task): Script {
        for (;;) {
            const to = t.to ? this._v.spot(t.to) : this._v.here('look')
            if (!to) return false
            if (this._far(to) > 3.2) yield* this.walk(to, t.to ? 1.2 : 0.8); else { this.face(to); yield* this.wait(0.4) }
        }
    }
    private *_rest(t: Task): Script {
        const tired = t.words === 'sleep' || this._v.night, to = t.to ?? this._v.seat(this.at)
        if (to) yield* this.walk(to, to.kind === 'bench' ? -0.35 : 0.5)
        if (this._soul.wagon) { yield* this.wait(8); return true }
        const u = this.unit
        if (u && to?.kind === 'bench') u.angle = this._v.turnOf(to) ?? u.angle
        this.act(tired && to?.kind !== 'bench' ? 'sleep' : 'sit')
        // (until they are told something else; if that was told already, a little while)
        do yield* this.wait(8); while (!this.queue.length)
        return true
    }
    /** chops, picks, digs until the hands are full, and brings it in */
    private *_gather(t: Task): Script {
        const id = this._soul.id, kinds = sourcesOf(t.act), all = () => this._v.spots().filter(s => kinds.includes(s.kind) && (s.sort === 'nature' || s.sort === 'house'))
        let from: Spot | undefined = t.to && this._v.spot(t.to) || closest(all(), this.at)
        for (let tries = 0; from && tries < 3; tries++) {
            const {id: was} = from
            this._v.order({c: 'gather', p: 0, ids: [id], target: was})
            for (let u = this.unit; u?.order; u = this.unit) {
                yield
                if (this._wasLifted) tries = -1
                // (full: where to is our affair, the rules only know of stores)
                if (u.carryN >= LOAD - 1e-6 || u.order?.kind === 'drop') break
            }
            const u = this.unit
            if (u && u.carryN > 0.5) return yield* this._deliver()
            yield
            from = this._v.spotOf(was) ?? closest(all().filter(s => s.id !== was), this.at)
        }
        return false
    }
    private *_deliver(to?: Spot): Script {
        const u = this.unit
        if (!u || !u.carry || u.carryN < 0.5) return false
        this._v.order({c: 'stop', p: 0, ids: [this._soul.id]})
        const wagon = to ? undefined : this._v.wagonFor(this.at), store = to ?? wagon ?? this._v.store(u.carry, this.at)
        if (!store || !(yield* this.walk(store))) return false
        this._v.unload(this._soul, u, wagon && store === wagon ? wagon.id : null)
        return true
    }
    private *_build(t: Task): Script {
        const {type} = t
        if (!type || this._soul.wagon) return false
        const site = this._v.site(type, t.to ?? this.at)
        if (typeof site === 'string') { this._soul.says(site); return false }
        this._v.order({c: 'build', p: 0, ids: [this._soul.id], type, tx: site.tx, tz: site.tz, rot: 0})
        yield
        const b = [...this._w.buildings.values()].find(o => o.tx === site.tx && o.tz === site.tz)
        if (!b) return false
        for (let tries = 0; !b.done && tries < 4; tries++) {
            if (tries) this._v.order({c: 'help', p: 0, ids: [this._soul.id], target: b.id})
            while (this.unit?.order && !b.done) { yield; if (this._wasLifted) tries = 0 }
            yield
            if (!this._w.buildings.has(b.id)) return false
        }
        if (this.unit?.order) this._v.order({c: 'stop', p: 0, ids: [this._soul.id]})
        return b.done
    }
    private *_talk(t: Task): Script {
        const who = t.to ?? closest(this._v.spots().filter(s => s.sort === 'person' && s.id !== this._soul.id), this.at)
        const other = who && this._v.souls.get(who.id)
        if (!who || !other || !(yield* this.walk(who, 0.8))) return false
        return yield* this._v.chat(this._soul, other, t.words)
    }

    // ── the wagon's own
    /** beside somebody who works, or where work is to be done: whoever has his hands full loads it */
    private *_attend(t: Task): Script {
        const to = t.to && this._v.spot(t.to)
        if (!to || !(yield* this.walk(to, 2.2))) return false
        const end = this._v.time + 45
        while (this._v.time < end && this._soul.load.many < HOLDS) yield
        return this._soul.load.many > 0 ? yield* this._unload() : true
    }
    private *_unload(to?: Spot): Script {
        const {load} = this._soul
        if (!load.many || !load.what) { if (!to) return false; return yield* this.walk(to, 1) }
        const store = to ?? this._v.store(load.what, this.at)
        if (!store || !(yield* this.walk(store, 1.2))) return false
        yield* this.wait(1.2)
        this._v.bring(this._soul)
        return true
    }
}
