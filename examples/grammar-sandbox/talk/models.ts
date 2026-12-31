import {data, type ModelId} from '../folk/data.js'
import type {Ask, Reply} from './run-models.js'

// The page's side of the models (models-worker.ts): asked here, answered by a promise. Which they are: data.json.

export type State = 'none' | 'loading' | 'ready' | 'failed'
/** One that runs them. (A page without an address of its own, as threepipe cloud and app frames show it, may start no script of another place, nor import one in
 * it: it gets the whole of it, written out. As field/rockface.ts of the game does) */
async function worker(): Promise<Worker> {
    const at = (n: string) => new URL('./' + n, import.meta.url).href
    try { return new Worker(at('models-worker.js'), {type: 'module'}) } catch {
        const all = await Promise.all(['run-models.js', 'models-worker.js'].map(async n => (await fetch(at(n))).text()))
        return new Worker(URL.createObjectURL(new Blob([all.join('\n').replace(/^import .*$/gm, '').replace(/^export (?=const|async|function|class)/gm, '').replace(/^export \{.*$/gm, '')], {type: 'text/javascript'})))
    }
}
type Body<T> = T extends unknown ? Omit<T, 'n'> : never
export class Models {
    readonly state: Record<ModelId, State> = {sense: 'none', ears: 'none'}
    readonly part: Record<ModelId, number> = {sense: 0, ears: 0}
    changed: () => void = () => { /* the page's */ }
    private _worker?: Promise<Worker>
    private _n = 0
    private _waits = new Map<number, {yes(v: any): void, no(e: Error): void}>()
    private async _ask<T>(q: Body<Ask>): Promise<T> {
        this._worker ??= worker().then(w => {
            w.onmessage = (e: MessageEvent<Reply>) => {
                const r = e.data
                if ('model' in r) { this.part[r.model] = r.part; this.changed(); return }
                const o = this._waits.get(r.n)
                this._waits.delete(r.n)
                if ('error' in r) o?.no(new Error(r.error)); else o?.yes(r.done)
            }
            w.onerror = e => { for (const o of this._waits.values()) o.no(new Error(e.message || 'The worker did not start')); this._waits.clear() }
            return w
        })
        const w = await this._worker, n = ++this._n
        return new Promise((yes, no) => { this._waits.set(n, {yes, no}); w.postMessage({...q, n}) })
    }

    /** loaded; whether it could be */
    async load(m: ModelId): Promise<boolean> {
        if (this.state[m] === 'ready') return true
        this.state[m] = 'loading'
        this.changed()
        try { await this._ask({do: 'load', model: m, like: data.models[m]}); this.state[m] = 'ready' } catch (e) { this.state[m] = 'failed'; console.warn('models:', m, e) }
        this.changed()
        return this.state[m] === 'ready'
    }
    embed = async(texts: string[]) => this._ask<number[][]>({do: 'embed', texts})
    hear = async(sound: Float32Array) => this._ask<string>({do: 'hear', sound})
}
