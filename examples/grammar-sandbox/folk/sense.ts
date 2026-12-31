import {type Act, data} from './data.js'
import type {Heard} from './words.js'
import {saysHere, taskOf} from './words.js'
import {percent, type Trace} from './trace.js'
import type {BuildingType} from '../../grammar-rts/sim/defs.js'
import type {Soul, Village} from './village.js'

// What is meant when the words alone do not say it ("I am freezing, do something"): a small model turns a sentence into a row of numbers that lie near
// each other for sentences that mean nearly the same (all-MiniLM-L6-v2, 23 MB), and the examples that lie nearest say which act it is.
// To teach them something new, add examples (data.json). Measured (README.md): far better at this than language models ten times its size.

export type Embed = (texts: string[]) => Promise<number[][]>
const dot = (a: number[], b: number[]) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s }

export class Sense {
    private _acts: {act: Act, text: string, v: number[]}[] = []
    private _known = new Map<string, number[]>()
    constructor(private _embed: Embed) {}
    async load() {
        const all = (Object.entries(data.examples) as [Act, string[]][]).flatMap(([act, l]) => l.map(text => ({act, text}))), v = await this._of(all.map(a => a.text))
        this._acts = all.map((a, k) => ({act: a.act, text: a.text, v: v[k]}))
        await this._of([...Object.values(data.things), ...Object.values(data.buildings)].map(o => o.like).filter(Boolean))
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
        trace?.add({title: 'The small model compares the meaning', says: `The sentence nearest in meaning of ${this._acts.length} examples. ${near < data.limits.alike && !named ? 'None is near enough: it is taken as talk.' : `So it means: ${act}.`} (${percent(near)} alike, ${Math.round(performance.now() - then)} ms)`, rows: top.map(o => ({name: `"${o.text}"`, fit: Math.max(0, o.s), more: o.act})), taken: top.findIndex(o => o.act === act), code: 'folk/sense.ts: act()', data: 'examples'})
        if (near < data.limits.alike && !named) return first
        if (act === 'say') return {tasks: [{act: 'say', words: text}], sure: near}
        const spots = v.spots(), [task] = taskOf(act, text.toLowerCase(), {spots, ...self.body.at, self: self.id, here: v.here(), trace})
        if (act === 'build' && !task.type) task.type = await this._best(meant, (Object.entries(data.buildings) as [BuildingType, {like: string}][]).filter(([, b]) => b.like).map(([k, b]) => [k, b.like] as [BuildingType, string]), 0.2)
        if ((act === 'go' || act === 'rest') && !task.to) {
            const kind = await this._best(meant, spots.filter(s => data.things[s.kind]?.like).map(s => [s.kind, data.things[s.kind].like] as [string, string]), act === 'go' ? 0.2 : 0.35)
            task.to = spots.find(s => s.kind === kind)
            if (act === 'go' && !task.to && saysHere(text)) task.to = v.here()
        }
        if (act === 'go' && !task.to || act === 'build' && !task.type) return first
        return {tasks: [{...task, told: true}], sure: near}
    }
}
