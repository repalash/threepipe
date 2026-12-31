import type {ModelId, ModelLike} from '../folk/data.js'

// The small models themselves: loaded when first asked for, and kept by the browser. In a worker (models-worker.ts).
// All of it is transformers.js: https://huggingface.co/docs/transformers.js
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0'
export type Ask = {n: number, do: 'load', model: ModelId, /** from data.json: this may run where that is not */ like: ModelLike} | {n: number, do: 'embed', texts: string[]} | {n: number, do: 'hear', sound: Float32Array}
export type Reply = {n: number, done: unknown} | {n: number, error: string} | {model: ModelId, part: number}

let onPart: (m: ModelId, share: number) => void = () => { /* said with each thing asked */ }
const likes = new Map<ModelId, ModelLike>(), loaded = new Map<ModelId, Promise<any>>()
const model = (m: ModelId) => {
    let p = loaded.get(m)
    if (!p) loaded.set(m, p = patient(m).catch(e => { loaded.delete(m); throw e }))
    return p
}
/** a host that is busy or a line that broke: again in a while, three times in all */
async function patient(m: ModelId) {
    for (let k = 1; ; k++) try { return await load(m) } catch (e) {
        if (k > 2) throw e
        await new Promise(r => setTimeout(r, k * 4000))
    }
}
async function load(m: ModelId) {
    const like = likes.get(m)
    if (!like) throw new Error('This model was not loaded')
    const {pipeline, env} = await import(/* @vite-ignore */ LIB), {id, task, dtype, mb, host} = like, cut = host.indexOf('{model}'), files = new Map<string, [number, number]>()
    // (a page without an address of its own may keep nothing: it loads them anew each time)
    try { env.useBrowserCache = !!self.caches } catch { env.useBrowserCache = false }
    Object.assign(env, {remoteHost: host.slice(0, cut), remotePathTemplate: host.slice(cut)})
    const part = (e: {status: string, file?: string, loaded?: number, total?: number}) => {
        if (e.status !== 'progress' || !e.file || !e.total) return
        files.set(e.file, [e.loaded ?? 0, e.total])
        // (the small files come first: the whole is as large as we know it to be)
        const all = [...files.values()].reduce((s, f) => s + f[0], 0)
        onPart(m, Math.min(0.99, all / (mb * 1e6)))
    }
    return pipeline(task, id, {dtype, device: 'wasm', progress_callback: part})
}
/** what is asked, done; `part`: how much of a model is there */
export async function run(q: Ask, part: (m: ModelId, share: number) => void): Promise<unknown> {
    onPart = part
    switch (q.do) {
    case 'load': likes.set(q.model, q.like); await model(q.model); return true
    case 'embed': return (await (await model('sense'))(q.texts, {pooling: 'mean', normalize: true})).tolist()
    case 'hear': return (await (await model('ears'))(q.sound, {max_new_tokens: Math.max(8, Math.ceil(q.sound.length / 16000 * 6.5))})).text as string
    }
}
