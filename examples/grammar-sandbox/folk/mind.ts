import type {Tone} from './lines.js'
import {LINES, pick} from './lines.js'
import type {Soul, Village} from './village.js'
import {type Act, closest, type Task} from './words.js'

// Somebody's mind. What they do next is decided by a small model in the page (decide.ts), every time they have nothing to do: it is told in plain words
// who they are, how they feel, what hour it is, what the camp lacks and what they were told, and how well each thing they could do now fits that.
// What is here is only what it is told: how they feel runs down by itself, as a body does. Nothing here weighs one thing against another.

export interface Trait {tone: Tone, /** who they are, in words: this is all the model knows of them. The player may write another */ is: string}
/** (no work is named in them: told that somebody loves chopping wood, the model has them chop until they drop. The player may write just that) */
export const TRAITS: Trait[] = [
    {tone: 'cheerful', is: 'cheerful and hard-working'}, {tone: 'dry', is: 'clever and curious'}, {tone: 'grumpy', is: 'grumpy and lazy, but strong'}, {tone: 'dreamy', is: 'gentle and dreamy, and fond of others'},
]
export const WAGON: Trait = {tone: 'horse', is: 'a patient horse that pulls a wagon and likes to help those who work'}

export interface Needs {energy: number, food: number, company: number, joy: number}
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const WORK = new Set<Act>(['chop', 'mine', 'pick', 'hunt', 'farm', 'build', 'haul'])

/** something they could do now: how the model hears of it, and what they do if it is chosen */
export interface Option {key: string, wish: string, task: Task, thought: string}
/** the last decision, as it was made */
export interface Decision {story: string, options: {wish: string, share: number}[], chosen: number, took: number, at: number}
/** `story` and the wishes in; how well each fits (any number: larger fits better) */
export type Judge = (story: string, wishes: string[]) => Promise<number[]>
/** how surely the best one is taken: near 0 always, larger more often another one that fits nearly as well */
const LOOSE = 0.4

export class Mind {
    readonly needs: Needs = {energy: 0.85, food: 0.7, company: 0.6, joy: 0.6}
    /** what happened, the newest last (for when they are asked) */
    readonly memory: string[] = []
    /** why they do what they do */
    thought = ''
    /** who they are; the player's to change */
    who: string
    /** what they were told and have in mind, and until when */
    news: {text: string, until: number} | null = null
    decision: Decision | null = null
    thinking = false
    private _next = 0
    /** the last things they chose */
    private _did: string[] = []
    constructor(private _soul: Soul, readonly trait: Trait, private _v: Village) { this.who = trait.is }

    remember(what: string) { if (this.memory.at(-1) === what) return; this.memory.push(what); if (this.memory.length > 8) this.memory.shift() }
    /** somebody told them something they will bear in mind */
    hears(from: string, text: string, seconds = 180) { this.news = {text: `${from} told ${this._soul.name}: ${text.replace(/[.!\s]+$/, '')}.`, until: this._v.time + seconds} }
    get mood(): 'happy' | 'fine' | 'tired' | 'hungry' | 'lonely' {
        const n = this.needs
        return n.energy < 0.3 ? 'tired' : n.food < 0.3 ? 'hungry' : n.company < 0.2 ? 'lonely' : n.joy > 0.7 ? 'happy' : 'fine'
    }

    /** `dt` seconds of the game: the body's part, and a decision whenever there is nothing to do */
    step(dt: number) {
        const n = this.needs, t = this._soul.body.task, works = !!t && WORK.has(t.act), clip = this._v.play.acts.get(this._soul.id)?.clip
        n.energy = clamp(n.energy + (clip === 'sleep' ? dt / 28 : clip === 'sit' ? dt / 45 : this._soul.wagon && (!t || t.act === 'rest') ? dt / 60 : works ? -dt / 200 : -dt / 600))
        n.food = clamp(n.food - dt / (works ? 280 : 480))
        n.company = clamp(n.company - dt / 260)
        n.joy = clamp(n.joy + (clip === 'dance' ? dt / 14 : -dt / 420))
        if (this.news && this._v.time > this.news.until) this.news = null
        if (this._soul.body.busy) { this._next = this._v.time + 0.8 + this._v.random() * 1.5; return }
        // (one after the other: the next one knows what the one before went to do)
        if (this._v.time < this._next || this._soul.body.held || !this._v.helps.judge || [...this._v.souls.values()].some(s => s.mind.thinking)) return
        void this.decide()
    }
    /** think again at once (what they were told by the player goes first) */
    again() { const t = this._soul.body.task; if (t?.told || this._soul.body.queue.some(q => q.told)) return; this._soul.body.stop(); this._next = 0 }

    // ── what the model is told
    private get _feels(): string {
        const n = this.needs, all: string[] = [], fire = this._v.spots().find(s => s.kind === 'campfire'), at = this._soul.body.at
        // (measured, README.md: it hears a need far better than a state: "exhausted" brought rest one time in three, "dead tired and needs rest" nine in ten)
        if (n.energy < 0.2) all.push('dead tired and needs rest'); else if (n.energy < 0.4) all.push('tired')
        const eats = this._v.spots().some(s => s.kind === 'berry')
        if (!eats) n.food = Math.max(n.food, 0.5)
        if (n.food < 0.2) all.push('hungry and needs food'); else if (n.food < 0.4) all.push('a little hungry')
        if (n.company < 0.3) all.push('lonely and needs a friend to talk to')
        if ((this._v.night || this._v.evening) && fire && !this._soul.wagon && Math.hypot(fire.x - at.x, fire.z - at.z) > 9) all.push('cold and wants a fire')
        if (!all.length) all.push(n.joy < 0.35 ? 'bored and needs something new to see' : 'strong and awake')
        if (n.joy > 0.8) all.push('very happy')
        return all.join(' and ')
    }
    private get _camp(): string {
        const v = this._v, r = v.world.players[0].res, all: string[] = [], works = [...v.souls.values()].filter(s => !s.wagon && ['chop', 'mine', 'pick'].includes(s.body.task?.act ?? ''))
        if (this._soul.wagon) {
            const {what, many} = this._soul.load
            all.push(many >= 20 ? `The wagon is full of ${what}.` : many ? `There is some ${what} on the wagon.` : 'The wagon is empty.')
            if (works.length) all.push(`${works.map(w => w.name).join(' and ')} ${works.length > 1 ? 'have' : 'has'} heavy things to carry.`)
            return all.join(' ')
        }
        // (only a camp lacks something)
        if (!v.spots().some(s => s.kind === 'campfire')) return ''
        if (r.wood < 25) all.push('The camp needs more wood.')
        if (r.stone < 15) all.push('The camp needs more stones.')
        if (r.food < 10) all.push('The camp needs more food.')
        if (v.lacksHouse) all.push('The camp needs another house.')
        if ([...v.souls.values()].filter(s => s !== this._soul && s.body.task?.act === 'dance').length > 1) all.push('The others are dancing.')
        return all.join(' ')
    }
    /** all of it, as the model reads it */
    story(): string {
        const {name} = this._soul, camp = this._camp, {news} = this
        return `${name} is ${this.who.replace(/[.\s]+$/, '')}. It is ${this._v.partOfDay}. ${name} feels ${this._feels}.${camp ? ' ' + camp : ''}${news ? ' ' + news.text : ''}`
    }

    // ── what they could do now: only what can be done, whether it is wise or not
    options(): Option[] {
        const v = this._v, me = this._soul, {at} = me.body, all = v.spots(), think = LINES[this.trait.tone].thinks, out: Option[] = [], add = (key: string, wish: string, task: Task | null | undefined | false, thought: string) => { if (task) out.push({key, wish, task, thought}) }
        const of = (kind: string) => closest(all.filter(s => s.kind === kind), at), fire = of('campfire'), things = all.filter(s => s.sort === 'thing' && s.kind !== 'campfire' && Math.hypot(s.x - at.x, s.z - at.z) > 3), to = things[Math.floor(v.random() * things.length)]
        if (me.wagon) {
            for (const o of v.souls.values()) { const act = o.body.task?.act; if (!o.wagon && act && ['chop', 'mine', 'pick'].includes(act)) add('help ' + o.id, `help ${o.name} carry the ${act === 'chop' ? 'wood' : act === 'mine' ? 'stones' : 'berries'}`, {act, to: v.spotOf(o.id)}, think.work) }
            add('haul', 'bring the load to the store', me.load.many > 0 && {act: 'haul'}, think.work)
            add('sleep', 'rest', {act: 'rest', ...fire ? {to: fire} : {}}, think.rest)
            const hay = of('hay')
            add('eat', 'eat some hay', hay && {act: 'go', to: hay}, think.food)
            add('walk', 'go for a walk', {act: 'go', to: v.somewhere(at)}, think.look)
        } else {
            const free = all.filter(s => { const o = s.sort === 'person' && s.id !== me.id && v.souls.get(s.id); return o && !o.body.held && o.body.task?.act !== 'talk' && v.play.acts.get(o.id)?.clip !== 'sleep' }), friend = closest(free, at), tree = of('tree'), rock = of('stone') ?? of('ore'), bush = of('berry')
            add('sleep', 'sleep', {act: 'rest', ...fire ? {to: fire} : {}, words: 'sleep'}, think.night)
            add('sit', 'sit down and rest', {act: 'rest'}, think.rest)
            add('eat', 'eat something', bush && {act: 'pick', to: bush}, think.food)
            add('chop', 'chop wood', tree && {act: 'chop', to: tree}, think.work)
            add('mine', 'break stones', rock && {act: 'mine', to: rock}, think.work)
            add('talk', `talk to ${friend?.name}`, friend && {act: 'talk', to: friend}, think.talk)
            add('warm', 'warm up at the fire', fire && {act: 'rest', to: fire}, think.fire)
            add('walk', to ? `explore and look at the ${to.name}` : 'explore and look around', {act: 'go', to: to ?? v.somewhere(at)}, think.look)
            add('dance', 'dance', {act: 'dance'}, think.joy)
            add('build', 'build a house', v.canBuild && (v.lacksHouse && !!fire || !!this.news) && {act: 'build', type: 'house', to: v.somewhere(at)}, think.work)
        }
        // (the same thing a third time is not offered)
        const [a, b] = this._did.slice(-2)
        return a && a === b && out.length > 1 ? out.filter(o => o.key !== a) : out
    }

    /** the model is asked, and what it says is done */
    async decide() {
        const {judge} = this._v.helps, options = this.options(), story = this.story(), then = performance.now()
        if (!judge || !options.length) return
        this.thinking = true
        try {
            const fits = await judge(story, options.map(o => o.wish)), most = Math.max(...fits), e = fits.map(f => Math.exp((f - most) / LOOSE)), sum = e.reduce((s, x) => s + x, 0), shares = e.map(x => x / sum)
            let r = this._v.random(), chosen = shares.length - 1
            for (let k = 0; k < shares.length; k++) { r -= shares[k]; if (r <= 0) { chosen = k; break } }
            this.decision = {story, options: options.map((o, k) => ({wish: o.wish, share: shares[k]})), chosen, took: performance.now() - then, at: this._v.time}
            // (told something meanwhile, or lifted: that goes first)
            if (this._soul.body.busy || this._soul.body.held) return
            const o = options[chosen]
            this._did = [...this._did.slice(-1), o.key]
            this.thought = o.thought
            this._soul.thinks(o.thought)
            this._soul.body.does([o.task])
        } catch (e) { console.warn('mind:', e); this._next = this._v.time + 5 } finally { this.thinking = false }
    }

    /** something was done, or could not be */
    did(t: Task, well: boolean) {
        const n = this.needs, what = this._v.wordsFor(t)
        this.remember(well ? `you finished: ${what}` : `you could not do it: ${what}`)
        if (well && t.act === 'pick') n.food = clamp(n.food + 0.6)
        if (well && this._soul.wagon && t.act === 'go' && t.to?.kind === 'hay') n.food = 1
        if (well && WORK.has(t.act)) n.joy = clamp(n.joy + 0.08)
        if (t.told && !this._soul.body.queue.length && t.act !== 'say' && t.act !== 'stop') this._soul.says(pick(well ? LINES[this.trait.tone].done : LINES[this.trait.tone].cannot, this._v.random))
        if (!well) this._next = this._v.time + 1
    }
}
