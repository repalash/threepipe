import type {Unit, World} from '../../grammar-rts/sim/world.js'
import {TILE} from '../../grammar-rts/sim/defs.js'
import {data} from './data.js'
import {answer} from './lines.js'
import {find, type Spot} from './places.js'
import type {Row} from './trace.js'
import {building, closest, saysHere, type Task} from './words.js'
import type {Soul, Village} from './village.js'

// How a job is done: its steps (data.json: jobs) one after the other, each a move of those below. A move goes on a little at a time (a generator), by the
// orders of the game's own rules (sim/world.ts finds the way, chops, builds). To be told something else is to drop the job and begin another; to be
// lifted off the ground only holds it up: put down again, they go on to where they were going.

/** All that a step can be: the only things they do that are code. Shown with the jobs on the screen (talk/data-view.ts) */
export const MOVES: [how: string, says: string][] = [
    ['find tree', 'Looks for the nearest one: any kind that stands on the land (Live shows them), person, thing, building or nature. If the sentence names one of them, that one. find stone or ore: either.'],
    ['find named', 'Looks for what the sentence names, whatever it is. Also: find here (where you pointed), find you (where you look), find self (where they stand), find store (where goods are brought).'],
    ['walk', 'Goes to what was found.'],
    ['take', 'Chops, picks or digs what was found, until the hands are full.'],
    ['drop', 'Puts down what is in their hands.'],
    ['build', 'Builds the building that the sentence names, at what was found.'],
    ['play dance 6', 'Moves like this for 6 seconds: dance, wave, sit or sleep. Without a number: until told something else.'],
    ['wait 5', 'Stands there for 5 seconds.'],
    ['say Hello!', 'Says it.'],
    ['chat', 'Talks with the person that was found.'],
    ['answer', 'Answers what was said, with a line they have for it.'],
    ['again', 'Begins at the first step again, until told something else.'],
]
const CLIPS = ['wave', 'dance', 'sit', 'sleep']

type Script = Generator<void, boolean, void>
/** as near as this one is there (metres) */
const THERE = 0.9

export class Body {
    task: Task | null = null
    /** the step it is at, as it is written in the list */
    line = ''
    /** what was found last */
    to: Spot | null = null
    private _why = ''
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
        this._script = this._between = this.task = this.to = null
        this.line = ''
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
            this.to = null
            this._why = ''
            this._script = this._job(t)
        }
        const r = this._script.next()
        if (!r.done) return
        const t = this.task
        this._script = this.task = null
        this._still()
        this.line = ''
        this.to = null
        if (t) this._soul.memory.did(t, r.value ? null : this._why || 'A step did not work out.')
    }

    /** what goes on this very moment */
    get doing(): string {
        const u = this.unit, o = u?.order, t = o?.target === undefined ? undefined : this._w.entities.get(o.target), clip = this._v.play.acts.get(this._soul.id)?.clip
        if (!u) return ''
        if (this.held) return 'In your hand'
        const full = u.carryN > 0.5 ? `, ${Math.floor(u.carryN)} ${u.carry} in hand` : ''
        if (u.anim === 'gather') return `Working: ${Math.floor(u.carryN)} of ${data.limits.carry} ${u.carry ?? ''}`
        if (u.anim === 'build' && t?.kind === 'building') return `Building: ${Math.round(t.progress * 100)}%`
        if (o) return `Walking: ${this.way.reduce((s, p, k, l) => s + (k ? Math.hypot(p.x - l[k - 1].x, p.z - l[k - 1].z) : 0), 0).toFixed(1)} m to go${full}`
        if (this._between) return 'Listening to somebody'
        return clip === 'sit' ? 'Sitting, until told something else' : clip === 'sleep' ? 'Asleep, until told something else' : clip ? clip[0].toUpperCase() + clip.slice(1) : this.task ? 'Standing a moment' : 'Nothing to do'
    }
    /** the way that was found, from here on: its corners (none: they do not walk) */
    get way(): {x: number, z: number}[] {
        const u = this.unit, h = this._half, out = [this.at]
        if (!u?.order || !u.path || u.anim === 'gather' || u.anim === 'build') return []
        for (let k = u.pathI * 2; k < u.path.length; k += 2) out.push({x: u.path[k] - h, z: u.path[k + 1] - h})
        return out.length > 1 ? out : []
    }

    // ── a job, step by step
    private _no(why: string) { this._why = why; return false }
    private *_job(t: Task): Script {
        const steps = data.jobs.find(j => j.name === t.job)?.steps ?? []
        if (!steps.length) return this._no(`The job ${t.job} has no steps yet.`)
        for (let round = 0; ; round++) {
            let again = false
            for (const [k, line] of steps.entries()) {
                const [move, ...rest] = line.trim().split(/\s+/), of = rest.join(' '), title = `Step ${k + 1} of ${t.job}: ${line}`, code = `folk/body.ts: _${move}()`
                this.line = line
                // (the first time round is written down; what is found, with what it was chosen from)
                const note = (says: string, rows?: Row[], taken?: number) => { if (!round) t.trace?.add({title, says, rows, taken, code, data: 'jobs'}) }
                if (move === 'again') { note('From the first step again, until told something else.'); again = true; break }
                if (move === 'find') { if (!this._find(of, t, note)) return false; continue }
                note(MOVES.find(([how]) => how.split(' ')[0] === move)?.[1] ?? 'There is no such move.')
                if (!(yield* this._move(move, of, t))) return false
            }
            if (!again || this.queue.length) return true
            yield* this.wait(0.4)
        }
    }
    private _move(move: string, of: string, t: Task): Script {
        switch (move) {
        case 'walk': return this._walk()
        case 'take': return this._soul.wagon ? this._load() : this._take()
        case 'drop': return this._drop()
        case 'build': return this._build(t)
        case 'play': return this._play(of)
        case 'wait': return this.wait(Number(of) || 1)
        case 'say': this._soul.says(of); return this.wait(1)
        case 'chat': return this._chat(t)
        case 'answer': this._soul.says(answer(this._soul, t.text, this._v)); return this.wait(0.2)
        }
        return this._end(this._no(`There is no move called ${move}.`))
    }

    // ── the moves
    *wait(seconds: number): Script { const end = this._v.time + seconds; while (this._v.time < end) yield; return true }
    /** `what`: one or more, with "or" between */
    private _find(what: string, t: Task, note: (says: string, rows?: Row[], taken?: number) => void): boolean {
        const v = this._v, u = this.unit, id = this._soul.id, all = v.spots().filter(s => s.id !== id && !(s.kind === 'bench' && [...v.souls.values()].some(o => o !== this._soul && o.body.to?.id === s.id)))
        const wants = what.toLowerCase().split(/\s*,\s*|\s+or\s+/).filter(Boolean), of = (k: string) => all.filter(s => s.kind === k || s.name === k || (s.sort === 'house' ? 'building' : s.sort) === k)
        const from = saysHere(t.text) ? t.here : this.at, far = (s: Spot) => `${this._far(s).toFixed(0)} m away`
        let rows: Row[] | undefined, taken: number | undefined
        const name = (among: Spot[]) => find(t.text, among, this.at, from, (r, k) => { rows = r; taken = k })?.spot
        const has = (s: Spot, why: string) => { this.to = s; note(`${why} ${s.name}, ${far(s)}.`, rows, taken); if (s.sort !== 'place') v.found(this._soul, s); return true }
        const kinds = wants.flatMap(of), called = kinds.length ? name(kinds) : undefined
        if (called) return has(called, `Compared with "${t.text}", the name that fits best (of equals, the nearest):`)
        for (const k of wants) {
            const near = closest(of(k), from)
            if (near) return has(near, 'None was named, so the nearest:')
            if (k === 'here') return has(t.here, 'Where you pointed:')
            if (k === 'you') return has(v.here('look'), 'Where you look:')
            if (k === 'self') return has({...t.here, ...this.at, name: 'where they stand'}, 'Right here:')
            if (k === 'store' && u?.carry) { const s = v.wagonFor(this.at) ?? v.store(u.carry, this.at); if (s) return has(s, `Where ${u.carry} is brought:`) }
            if (k !== 'named') continue
            // (a house is built beside something else than itself; and "house" is no "horse")
            const type = data.jobs.find(j => j.name === t.job)?.steps.includes('build') ? building(t.text) : null, one = name(type ? all.filter(s => (s.sort === 'thing' || s.sort === 'house') && s.kind !== type) : all)
            if (one) return has(one, `Compared with "${t.text}", the name that fits best (of equals, the nearest):`)
            if (from === t.here) return has(t.here, 'Where you pointed:')
            const meant = t.means && closest(of(t.means), this.at)
            if (meant) return has(meant, 'No name fits, but in its meaning:')
        }
        const why = wants.includes('named') ? `Nothing on the land is called what "${t.text}" says.` : wants.includes('store') ? 'There is nothing in their hands to bring anywhere.' : `There is no ${what || 'such thing'} on the land. Put one there first.`
        note(why, rows, taken)
        return this._no(why)
    }
    private _walk(): Script {
        const {to} = this
        if (!to) return this._none('walk')
        return this.walk(to, to.sort === 'place' ? 0 : this._soul.wagon ? 1.2 : to.sort === 'person' ? 0.8 : 0.75)
    }
    private *_end(well: boolean): Script { yield; return well }
    private _none(move: string): Script { return this._end(this._no(`${move} needs a find before it.`)) }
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
    private *_play(of: string): Script {
        const [clip, many] = of.split(' '), {to} = this, u = this.unit
        if (!CLIPS.includes(clip)) return this._no(`There is no movement called ${clip || 'nothing'}: ${CLIPS.join(', ')}.`)
        if (this._soul.wagon) return yield* this.wait(1)
        // (on the bench, not beside it)
        if (clip === 'sit' && to?.kind === 'bench' && u) { yield* this.walk(to, -0.35); u.angle = this._v.turnOf(to) ?? u.angle }
        this.act(clip)
        if (Number(many)) yield* this.wait(Number(many)); else do yield* this.wait(8); while (!this.queue.length)
        this._still()
        return true
    }
    /** chops, picks, digs until the hands are full */
    private *_take(): Script {
        const id = this._soul.id, first = this.to
        if (!first) return yield* this._none('take')
        if (first.sort !== 'nature' && first.kind !== 'farm') return this._no(`There is nothing to take from ${first.name}.`)
        let from: Spot | undefined = this._v.spot(first)
        for (let tries = 0; from && tries < 3; tries++) {
            const {id: was} = from
            this._v.order({c: 'gather', p: 0, ids: [id], target: was})
            for (let u = this.unit; u?.order; u = this.unit) {
                yield
                if (this._wasLifted) tries = -1
                // (full: where to is the next step's affair)
                if (u.carryN >= data.limits.carry - 1e-6 || u.order?.kind === 'drop') break
            }
            const u = this.unit
            if (u && u.carryN > 0.5) { this._v.order({c: 'stop', p: 0, ids: [id]}); return true }
            yield
            from = this._v.spotOf(was) ?? closest(this._v.spots().filter(s => s.kind === first.kind && s.id !== was), this.at)
        }
        return this._no(`Nothing could be taken from the ${first.name}.`)
    }
    private *_drop(): Script {
        const u = this.unit, {to, _soul: me} = this
        if (me.wagon) { if (me.load.many) { yield* this.wait(1.2); this._v.bring(me) } return true }
        if (!u?.carry || u.carryN < 0.5) return this._no('There is nothing in their hands.')
        this._v.unload(me, u, to?.kind === 'wagon' ? to.id : null)
        return true
    }
    /** a wagon: whoever works here and has their hands full loads it */
    private *_load(): Script {
        const end = this._v.time + 45
        while (this._v.time < end && this._soul.load.many < data.limits.wagon) yield
        return this._soul.load.many > 0 || this._no('Nobody loaded anything.')
    }
    private *_build(t: Task): Script {
        const type = t.type ?? building(t.text)
        if (this._soul.wagon) return this._no('A horse builds nothing.')
        if (!type) return this._no('The sentence has no name of a building in it.')
        const site = this._v.site(type, this.to ?? this.at)
        if (typeof site === 'string') return this._no(site)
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
    private *_chat(t: Task): Script {
        const other = this.to && this._v.souls.get(this.to.id)
        if (!other) return this._no('chat needs a person that was found before it.')
        // ("tell Ash he is lazy": what comes after the name is what to tell)
        const word = find(t.text, [this.to!], this.at)?.word, more = word ? t.text.slice(t.text.indexOf(word) + word.length).replace(/^[\s,]*(?:that|to|about)?\s*/, '').trim() : ''
        return yield* this._v.chat(this._soul, other, /\b(?:tell|ask|say)\b/.test(t.text) && more.length > 2 ? more : undefined)
    }
}
