import {type ModelId, MODELS} from './model-list.js'
import type {Ask, Reply} from './models-worker.js'

// The page's side of the models (models-worker.ts): asked here, answered by a promise. The talking one has a worker of its own: a long answer keeps
// nobody else from being understood.

export type State = 'none' | 'loading' | 'ready' | 'failed'
/** One that runs them. (A page without an address of its own, as threepipe cloud and app frames show it, may start no script of another place, nor import one in
 * it: it gets the whole of it, written out. As field/rockface.ts of the game does) */
async function worker(): Promise<Worker> {
    const at = (n: string) => new URL('./' + n, import.meta.url).href
    try { return new Worker(at('models-worker.js'), {type: 'module'}) } catch {
        const all = await Promise.all(['model-list.js', 'models-worker.js'].map(async n => (await fetch(at(n))).text()))
        return new Worker(URL.createObjectURL(new Blob([all.join('\n').replace(/^import .*$/gm, '').replace(/^export (?=const|function|class)/gm, '').replace(/^export \{.*$/gm, '')], {type: 'text/javascript'})))
    }
}
type Body<T> = T extends unknown ? Omit<T, 'n'> : never
class Line {
    private _worker?: Promise<Worker>
    private _n = 0
    private _waits = new Map<number, {yes(v: any): void, no(e: Error): void}>()
    constructor(private _part: (m: ModelId, part: number) => void) {}
    async ask<T>(q: Body<Ask>): Promise<T> {
        this._worker ??= worker().then(w => {
            w.onmessage = (e: MessageEvent<Reply>) => {
                const r = e.data
                if ('model' in r) { this._part(r.model, r.part); return }
                const o = this._waits.get(r.n)
                this._waits.delete(r.n)
                if ('error' in r) o?.no(new Error(r.error)); else o?.yes(r.done)
            }
            w.onerror = e => { for (const o of this._waits.values()) o.no(new Error(e.message || 'The worker did not start')); this._waits.clear() }
            return w
        })
        const w = await this._worker
        const n = ++this._n
        return new Promise((yes, no) => { this._waits.set(n, {yes, no}); w.postMessage({...q, n}) })
    }
}
export class Models {
    readonly state: Record<ModelId, State> = {sense: 'none', ears: 'none', voice: 'none'}
    readonly part: Record<ModelId, number> = {sense: 0, ears: 0, voice: 0}
    readonly why: Partial<Record<ModelId, string>> = {}
    changed: () => void = () => { /* the page's */ }
    private _small = new Line((m, p) => this._parts(m, p))
    private _large = new Line((m, p) => this._parts(m, p))
    private _parts(m: ModelId, p: number) { this.part[m] = p; this.changed() }
    static mb(m: ModelId) { return MODELS[m].mb }

    /** loaded; whether it could be */
    async load(m: ModelId): Promise<boolean> {
        if (this.state[m] === 'ready') return true
        this.state[m] = 'loading'
        this.changed()
        try { await (m === 'voice' ? this._large : this._small).ask({do: 'load', model: m}); this.state[m] = 'ready' } catch (e) { this.state[m] = 'failed'; this.why[m] = (e as Error).message; console.warn('models:', m, e) }
        this.changed()
        return this.state[m] === 'ready'
    }
    embed = async(texts: string[]) => this._small.ask<number[][]>({do: 'embed', texts})
    hear = async(sound: Float32Array) => this._small.ask<string>({do: 'hear', sound})
    talk = async(messages: {role: string, content: string}[]) => this._large.ask<string>({do: 'talk', messages})
}
