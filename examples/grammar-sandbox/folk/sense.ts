import {CALLED} from './places.js'
import type {Act, Heard} from './words.js'
import {HERE_, taskOf} from './words.js'
import {percent, type Trace} from './trace.js'
import type {BuildingType} from '../../grammar-rts/sim/defs.js'
import type {Soul, Village} from './village.js'

// What is meant when the words alone do not say it ("I am freezing, do something"): a small model turns a sentence into a row of numbers that lie near
// each other for sentences that mean nearly the same (all-MiniLM-L6-v2, 23 MB), and the examples below that lie nearest say which act it is.
// To teach them something new, add examples. Measured (README.md): far better at this than language models ten times its size.

export type Embed = (texts: string[]) => Promise<number[][]>
export const EXAMPLES: Record<Act, string[]> = {
    go: ['go to the bridge', 'walk to the bench', 'head to the pond', 'run over there', 'visit the signpost', 'get to the farm', 'have a look at the well', 'bring me a bucket of water', 'I am thirsty', 'check on the laundry', 'could you see to the garden', 'find out what is over there'],
    come: ['come here', 'come over here', 'over here please', 'get over here', 'I want to see you'],
    follow: ['follow me', 'come with me', 'stick with me', 'stay close to me', 'walk with me', 'do not leave my side', 'be my companion'],
    stop: ['stop', 'halt', 'stay where you are', 'wait here', 'do not move', 'enough of that', 'leave it', 'hold still', 'that will do'],
    rest: ['rest', 'go to sleep', 'sit down a while', 'take a break', 'lie down', 'you look tired', 'you deserve a break', 'put your feet up', 'warm yourself at the fire', 'you must be cold', 'it is getting late, off to bed'],
    chop: ['cut some wood', 'chop a tree', 'we need timber', 'fell the oak', 'gather logs', 'the fire needs wood', 'the fire is going out', 'I am freezing, keep the fire going', 'those trees are in the way', 'get your axe', 'we need something to burn'],
    mine: ['mine the rock', 'break some stone', 'get stones', 'dig for ore', 'we need stone', 'get your pickaxe', 'find some gold', 'we need something hard to build walls with'],
    pick: ['pick berries', 'gather food', 'I am hungry', 'find something to eat', 'collect some fruit', 'what is for dinner, go and find something', 'my stomach is growling', 'I could use a snack', 'fill the pantry'],
    hunt: ['hunt a deer', 'get us some meat', 'shoot that deer', 'bring back venison'],
    farm: ['work in the field', 'harvest the wheat', 'plough the field', 'tend the crops'],
    build: ['build a farm', 'construct a wall', 'put up a stable', 'make a hut', 'we need a place to sleep', 'raise a tower', 'we need a roof over our heads', 'we need somewhere to keep the grain', 'I want a place to keep watch', 'where will everyone live, make something'],
    talk: ['talk to Oskar', 'speak with Bram', 'say hello to Mira', 'ask Oskar what he wants', 'tell Mira a joke', 'have a chat with Bram', 'go and make friends', 'keep her company', 'cheer him up', 'somebody looks lonely, go to them'],
    wave: ['wave at me', 'say hi with your hand', 'wave to everyone'],
    dance: ['dance', 'show me your moves', 'let us have a party', 'celebrate', 'jump for joy', 'entertain me'],
    haul: ['carry the load to the stall', 'deliver the goods', 'take the wood to the pile', 'unload the wagon', 'bring in what you have'],
    say: ['hello', 'how do you feel?', 'who are you?', 'what do you think of the weather?', 'thank you', 'well done', 'tell me about yourself', 'good morning', 'are you happy?', 'what is your favourite food?', 'I like you', 'you are funny', 'do you believe in ghosts?', 'nice day today', 'the moon is made of cheese', 'I had a strange dream'],
}
/** what each building is good for */
const FOR: Partial<Record<BuildingType, string>> = {
    house: 'a house, a home to live in, a roof over our heads, a place to sleep', farm: 'a farm, a field to grow wheat and food', granary: 'a granary, a barn to store grain and food', tower: 'a watchtower to keep watch, to see far, to be safe', market: 'a market to buy, sell and trade',
    smithy: 'a forge for a blacksmith, to make tools and iron', stable: 'a stable for horses', lumber: 'a sawmill to cut wood into planks', quarry: 'a quarry to cut stone', wall: 'a wall to protect us', barracks: 'barracks to train soldiers',
}
const dot = (a: number[], b: number[]) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s }

export class Sense {
    private _acts: {act: Act, text: string, v: number[]}[] = []
    private _known = new Map<string, number[]>()
    constructor(private _embed: Embed) {}
    async load() {
        const all = (Object.entries(EXAMPLES) as [Act, string[]][]).flatMap(([act, l]) => l.map(text => ({act, text}))), v = await this._embed(all.map(a => a.text))
        this._acts = all.map((a, k) => ({act: a.act, text: a.text, v: v[k]}))
        await this._of([...Object.values(CALLED).map(c => c[1]), ...Object.values(FOR)])
        return this
    }
    private async _of(texts: string[]) {
        const more = [...new Set(texts)].filter(t => !this._known.has(t))
        if (more.length) (await this._embed(more)).forEach((v, k) => this._known.set(more[k], v))
        return texts.map(t => this._known.get(t)!)
    }
    /** the act that is meant, and how near its nearest example is */
    async act(text: string): Promise<{act: Act, near: number, v: number[], /** the examples nearest to it */ top: {act: Act, text: string, s: number}[]}> {
        const [v] = await this._embed([text]), top = this._acts.map(a => ({act: a.act, text: a.text, s: dot(a.v, v)})).sort((a, b) => b.s - a.s), by = new Map<Act, number>()
        for (const o of top.slice(0, 4)) by.set(o.act, (by.get(o.act) ?? 0) + Math.max(0, o.s) ** 3)
        const [act] = [...by].sort((a, b) => b[1] - a[1])[0]
        return {act, near: top.find(o => o.act === act)!.s, v, top: top.slice(0, 4)}
    }
    private async _best<T>(v: number[], all: [T, string][], least: number): Promise<T | undefined> {
        const o = (await this._of(all.map(a => a[1]))).map((w, k) => ({k, s: dot(v, w)})).sort((a, b) => b.s - a.s)[0]
        return o && o.s > least ? all[o.k][0] : undefined
    }
    understand = async(text: string, v: Village, self: Soul, first: Heard, trace?: Trace): Promise<Heard> => {
        const then = performance.now(), {act: likely, near, v: meant, top} = await this.act(text), named = v.spots().some(s => s.sort === 'person' && s.id !== self.id && s.words.some(w => text.toLowerCase().includes(w)))
        // (somebody else is named, and it is not clear what for: one goes and talks to them)
        const act: Act = named && near < 0.6 && !['talk', 'follow'].includes(likely) ? 'talk' : likely
        trace?.add({title: 'The small model compares the meaning', says: `The sentence nearest in meaning of ${this._acts.length} examples. ${near < 0.34 && !named ? 'None is near enough: it is taken as talk.' : `So it means: ${act}.`} (${percent(near)} alike, ${Math.round(performance.now() - then)} ms)`, rows: top.map(o => ({name: `"${o.text}"`, fit: Math.max(0, o.s), more: o.act})), taken: top.findIndex(o => o.act === act), code: 'folk/sense.ts: act()'})
        if (near < 0.34 && !named) return first
        if (act === 'say') return {tasks: [{act: 'say', words: text}], sure: near}
        const spots = v.spots(), [task] = taskOf(act, text.toLowerCase(), {spots, ...self.body.at, self: self.id, here: v.here(), trace})
        if (act === 'build' && !task.type) task.type = await this._best(meant, Object.entries(FOR) as [BuildingType, string][], 0.2)
        if ((act === 'go' || act === 'rest') && !task.to) {
            const kind = await this._best(meant, spots.filter(s => CALLED[s.kind]).map(s => [s.kind, CALLED[s.kind][1]] as [string, string]), act === 'go' ? 0.2 : 0.35)
            task.to = spots.find(s => s.kind === kind)
            if (act === 'go' && !task.to && HERE_.test(text)) task.to = v.here()
        }
        if (act === 'go' && !task.to || act === 'build' && !task.type) return first
        return {tasks: [{...task, told: true}], sure: near}
    }
}
