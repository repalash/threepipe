import type {Act, Task} from './words.js'
import type {Soul, Village} from './village.js'
import {closest, sourcesOf} from './words.js'
import {LINES, pick, type Tone} from './lines.js'

// What somebody wants, and what they make of it. Four needs run down (rest, food, company, joy); whenever there is nothing to do, each thing
// they could do is weighed by the needs it would still, by who they are, by the hour, by what is there, and by a little chance. What
// they have done and been told they remember, for when they are asked.

export interface Trait {tone: Tone, /** what they like to work at */ job: Act, /** 0 to 1 each */ lazy: number, chatty: number, curious: number, /** in a sentence, for the language model */ is: string}
export const TRAITS: Trait[] = [
    {tone: 'cheerful', job: 'chop', lazy: 0.2, chatty: 0.75, curious: 0.5, is: 'cheerful and eager, loves chopping wood and a good song'},
    {tone: 'dry', job: 'pick', lazy: 0.4, chatty: 0.45, curious: 0.85, is: 'clever and dry-witted, always curious, knows every berry bush'},
    {tone: 'grumpy', job: 'mine', lazy: 0.6, chatty: 0.25, curious: 0.25, is: 'grumpy but good-hearted, complains about everything, proud of being strong'},
    {tone: 'dreamy', job: 'pick', lazy: 0.45, chatty: 0.6, curious: 0.7, is: 'gentle and dreamy, talks to trees, a little forgetful'},
]
export const WAGON: Trait = {tone: 'horse', job: 'haul', lazy: 0.35, chatty: 0.2, curious: 0.5, is: 'a talking horse that pulls a wagon, patient, fond of apples, proud of never dropping a load'}

export interface Needs {energy: number, food: number, company: number, joy: number}
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const WORK = new Set<Act>(['chop', 'mine', 'pick', 'hunt', 'farm', 'build', 'haul'])

interface Wish {score: number, task: Task, thought: string}
export class Mind {
    readonly needs: Needs = {energy: 0.85, food: 0.8, company: 0.6, joy: 0.6}
    /** what happened, the newest last */
    readonly memory: string[] = []
    /** why they do what they do */
    thought = ''
    private _next = 0
    private _last: Act | null = null
    constructor(private _soul: Soul, readonly trait: Trait, private _v: Village) {}

    remember(what: string) { if (this.memory.at(-1) === what) return; this.memory.push(what); if (this.memory.length > 8) this.memory.shift() }
    get mood(): 'happy' | 'fine' | 'tired' | 'hungry' | 'lonely' {
        const n = this.needs
        return n.energy < 0.3 ? 'tired' : n.food < 0.3 ? 'hungry' : n.company < 0.2 ? 'lonely' : n.joy > 0.7 ? 'happy' : 'fine'
    }

    /** `dt` seconds of the game */
    step(dt: number) {
        const n = this.needs, t = this._soul.body.task, works = !!t && WORK.has(t.act), clip = this._v.play.acts.get(this._soul.id)?.clip
        n.energy = clamp(n.energy + (clip === 'sleep' ? dt / 28 : clip === 'sit' ? dt / 45 : this._soul.wagon && !t ? dt / 90 : works ? -dt / 260 : -dt / 700))
        n.food = clamp(n.food - dt / (works ? 380 : 620))
        n.company = clamp(n.company - dt / 300)
        n.joy = clamp(n.joy + (clip === 'dance' ? dt / 14 : -dt / 420))
        if (this._soul.body.busy) { this._next = this._v.time + 1.2 + this._v.random() * 2.5; return }
        if (this._v.time < this._next || this._soul.body.held) return
        this._next = this._v.time + 4
        const w = this.decide()
        if (!w) return
        this._last = w.task.act
        this.thought = w.thought
        if (this._v.random() < 0.55) this._soul.thinks(w.thought)
        this._soul.body.does([w.task])
    }

    /** All they could do now, weighed; the best of them */
    decide(): Wish | null {
        const n = this.needs, {trait} = this, v = this._v, me = this._soul, at = me.body.at, all = v.spots(), wishes: Wish[] = [], line = LINES[trait.tone].thinks
        const wish = (score: number, task: Task | null | undefined, thought: string) => { if (task) wishes.push({score: score + v.random() * 0.22 - (task.act === this._last ? 0.1 : 0), task, thought}) }
        const night = v.night, evening = v.evening, fire = all.find(s => s.kind === 'campfire'), others = all.filter(s => s.sort === 'person' && s.id !== me.id)
        if (me.wagon) {
            // (who works gets a wagon beside them)
            const works = [...v.souls.values()].filter(o => !o.wagon && ['chop', 'mine', 'pick'].includes(o.body.task?.act ?? '')), who = works.map(o => v.spotOf(o.id)).filter(s => !!s), near = closest(who, at)
            if (me.load.many >= 10 && !works.length || me.load.many >= 30) wish(1.4, {act: 'haul'}, line.work)
            const job = near && v.souls.get(near.id)?.body.task
            wish(0.75, near && job && {act: job.act, to: near}, line.work)
            wish((1 - n.energy) ** 2 + (night ? 0.8 : 0), {act: 'rest', to: fire}, line.rest)
            wish(0.3, {act: 'go', to: v.random() < 0.6 ? closest(all.filter(s => s.kind === 'hay' || s.kind === 'berry'), at) : v.somewhere(at)}, line.look)
            return wishes.filter(w => w.task.act !== 'go' || w.task.to).sort((a, b) => b.score - a.score)[0] ?? null
        }
        wish((1 - n.energy) ** 2 * (1.3 + trait.lazy) + (night ? 1.1 : 0), {act: 'rest', ...night && fire ? {to: fire} : {}}, night ? line.night : line.rest)
        const berries = closest(all.filter(s => s.kind === 'berry'), at)
        wish((1 - n.food) ** 2 * 1.7, berries && {act: 'pick', to: berries}, line.food)
        const friend = others.filter(s => { const o = v.souls.get(s.id)!; return !o.body.held && o.body.task?.act !== 'rest' && o.body.task?.act !== 'talk' })
        wish((1 - n.company) * (0.45 + trait.chatty * 0.7) - (night ? 0.5 : 0), friend.length ? {act: 'talk', to: closest(friend, at)} : null, line.talk)
        const work = (act: Act) => { const to = closest(all.filter(s => sourcesOf(act).includes(s.kind) && s.sort === 'nature'), at); return to && {act, to} }
        const day = night ? -0.7 : 0
        wish(0.42 * (1.2 - trait.lazy) * (0.4 + n.energy) + day, work(trait.job), line.work)
        for (const o of ['chop', 'mine', 'pick'] as Act[]) if (o !== trait.job) wish(0.24 * (1.2 - trait.lazy) * (0.4 + n.energy) + day, work(o), line.work)
        const things = all.filter(s => s.sort === 'thing' && Math.hypot(s.x - at.x, s.z - at.z) > 3)
        wish(0.18 + trait.curious * 0.22 + day, things.length ? {act: 'go', to: things[Math.floor(v.random() * things.length)]} : {act: 'go', to: v.somewhere(at)}, line.look)
        if (fire) wish(evening ? 0.5 : 0.04, {act: 'rest', to: fire}, line.fire)
        wish((n.joy < 0.75 && evening ? 0.42 : 0.06) + (1 - n.joy) * 0.2 - (night ? 0.6 : 0), {act: 'dance'}, line.joy)
        return wishes.sort((a, b) => b.score - a.score)[0] ?? null
    }

    /** something was done, or could not be */
    did(t: Task, well: boolean) {
        const n = this.needs, what = this._v.wordsFor(t)
        this.remember(well ? `you finished: ${what}` : `you could not do it: ${what}`)
        if (well && t.act === 'pick') n.food = clamp(n.food + 0.5)
        if (well && WORK.has(t.act)) n.joy = clamp(n.joy + 0.08)
        if (t.told && !this._soul.body.queue.length && t.act !== 'say' && t.act !== 'stop') this._soul.says(pick(well ? LINES[this.trait.tone].done : LINES[this.trait.tone].cannot, this._v.random))
        if (!well) this._next = this._v.time + 1
    }
}
