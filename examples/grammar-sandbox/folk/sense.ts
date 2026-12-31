import {data} from './data.js'
import {building, type Heard} from './words.js'
import {percent, type Trace} from './trace.js'
import type {BuildingType} from '../../grammar-rts/sim/defs.js'
import type {Village} from './village.js'

// What is meant when the words alone do not say it ("I am freezing, do something"): a small model turns a sentence into a row of numbers that lie near
// each other for sentences that mean nearly the same (all-MiniLM-L6-v2, 23 MB), and the examples that lie nearest say which job it is.
// To teach them something new, add examples (data.json). Measured (README.md): far better at this than language models ten times its size.

export type Embed = (texts: string[]) => Promise<number[][]>
const dot = (a: number[], b: number[]) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s }

export class Sense {
    private _all: {job: string, text: string, v: number[]}[] = []
    private _known = new Map<string, number[]>()
    constructor(private _embed: Embed) {}
    async load() {
        const all = data.jobs.flatMap(j => j.examples.map(text => ({job: j.name, text}))), v = await this._of(all.map(a => a.text))
        this._all = all.map((a, k) => ({...a, v: v[k]}))
        await this._of([...Object.values(data.things), ...Object.values(data.buildings)].map(o => o.like).filter(Boolean))
        return this
    }
    private async _of(texts: string[]) {
        const more = [...new Set(texts)].filter(t => !this._known.has(t))
        if (more.length) (await this._embed(more)).forEach((v, k) => this._known.set(more[k], v))
        return texts.map(t => this._known.get(t)!)
    }
    /** the job that is meant, and how near its nearest example is */
    async job(text: string): Promise<{job: string, near: number, v: number[], /** the examples nearest to it */ top: {job: string, text: string, s: number}[]}> {
        const [v] = await this._embed([text]), top = this._all.map(a => ({job: a.job, text: a.text, s: dot(a.v, v)})).sort((a, b) => b.s - a.s), by = new Map<string, number>()
        for (const o of top.slice(0, 4)) by.set(o.job, (by.get(o.job) ?? 0) + Math.max(0, o.s) ** 3)
        const [job] = [...by].sort((a, b) => b[1] - a[1])[0]
        return {job, near: top.find(o => o.job === job)!.s, v, top: top.slice(0, 4)}
    }
    private async _best<T>(v: number[], all: [T, string][], least: number): Promise<T | undefined> {
        const o = (await this._of(all.map(a => a[1]))).map((w, k) => ({k, s: dot(v, w)})).sort((a, b) => b.s - a.s)[0]
        return o && o.s > least ? all[o.k][0] : undefined
    }
    understand = async(text: string, v: Village, first: Heard, trace?: Trace): Promise<Heard> => {
        const then = performance.now(), {job, near, v: meant, top} = await this.job(text), none = near < data.limits.alike
        trace?.add({title: 'The small model compares the meaning', says: `The sentence nearest in meaning, of ${this._all.length} ${this._all.length === 1 ? 'example' : 'examples'}. ${none ? `None is near enough (${percent(data.limits.alike)}): it is taken as talk.` : `So it means the job ${job}.`} (${percent(near)} alike, ${Math.round(performance.now() - then)} ms)`, rows: top.map(o => ({name: `"${o.text}"`, fit: Math.max(0, o.s), more: o.job})), taken: none ? -1 : top.findIndex(o => o.job === job), code: 'folk/sense.ts: job()', data: 'jobs'})
        if (none) return first
        // (what with, if no word of it says so: "I am thirsty" is the well)
        const steps = data.jobs.find(j => j.name === job)?.steps ?? [], low = text.toLowerCase()
        const means = steps.some(s => /^find\b.*\bnamed\b/.test(s)) ? await this._best(meant, v.spots().filter(s => data.things[s.kind]?.like).map(s => [s.kind, data.things[s.kind].like] as [string, string]), 0.2) : undefined
        const type = steps.includes('build') && !building(low) ? await this._best(meant, (Object.entries(data.buildings) as [BuildingType, {like: string}][]).filter(([, b]) => b.like).map(([k, b]) => [k, b.like] as [BuildingType, string]), 0.2) : undefined
        return {tasks: [{job, text: low, here: v.here(), trace, means, type}], clear: true}
    }
}
