import {COPIES, type ModelId, MODELS} from './model-list.js'

// The small models themselves: loaded when first asked for, and kept by the browser. In a worker (models-worker.ts), or, where only the
// page has a graphics card to use, in the page (models.ts). All of it is transformers.js: https://huggingface.co/docs/transformers.js
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0'
/** there is no WebGPU here (it may be there in the page all the same) */
export const NO_GPU = 'no WebGPU here'
export type Ask = {n: number, do: 'load', model: ModelId} | {n: number, do: 'embed', texts: string[]} | {n: number, do: 'hear', sound: Float32Array} | {n: number, do: 'talk', messages: {role: string, content: string}[]}
export type Reply = {n: number, done: unknown} | {n: number, error: string} | {model: ModelId, part: number}

let onPart: (m: ModelId, share: number) => void = () => { /* said with each thing asked */ }
const loaded = new Map<ModelId, Promise<any>>()
const model = (m: ModelId) => {
    let p = loaded.get(m)
    if (!p) loaded.set(m, p = patient(m).catch(e => { loaded.delete(m); throw e }))
    return p
}
/** a host that is busy or a line that broke: again in a while, three times in all */
async function patient(m: ModelId) {
    for (let k = 1; ; k++) try { return await load(m) } catch (e) {
        if (k > 2 || (e as Error).message === NO_GPU) throw e
        await new Promise(r => setTimeout(r, k * 4000))
    }
}
async function load(m: ModelId) {
    const {pipeline, env} = await import(/* @vite-ignore */ LIB), {id, task, dtype, ours} = MODELS[m], files = new Map<string, [number, number]>()
    // (a page without an address of its own may keep nothing: it loads them anew each time)
    try { env.useBrowserCache = !!self.caches } catch { env.useBrowserCache = false }
    Object.assign(env, ours ? {remoteHost: COPIES, remotePathTemplate: '{model}/'} : {remoteHost: 'https://huggingface.co/', remotePathTemplate: '{model}/resolve/{revision}/'})
    let how: Record<string, unknown> = {dtype, device: 'wasm'}
    if (m === 'voice') {
        const card = await (navigator as any).gpu?.requestAdapter()
        if (!card) throw new Error(NO_GPU)
        how = {dtype: card.features.has('shader-f16') ? dtype : 'q4', device: 'webgpu'}
    }
    const part = (e: {status: string, file?: string, loaded?: number, total?: number}) => {
        if (e.status !== 'progress' || !e.file || !e.total) return
        files.set(e.file, [e.loaded ?? 0, e.total])
        // (the small files come first: the whole is as large as we know it to be)
        const all = [...files.values()].reduce((s, f) => s + f[0], 0)
        onPart(m, Math.min(0.99, all / (MODELS[m].mb * 1e6)))
    }
    return pipeline(task, id, {...how, progress_callback: part})
}
/** what is asked, done; `part`: how much of a model is there */
export async function run(q: Ask, part: (m: ModelId, share: number) => void): Promise<unknown> {
    onPart = part
    switch (q.do) {
    case 'load': await model(q.model); return true
    case 'embed': return (await (await model('sense'))(q.texts, {pooling: 'mean', normalize: true})).tolist()
    case 'hear': return (await (await model('ears'))(q.sound, {max_new_tokens: Math.max(8, Math.ceil(q.sound.length / 16000 * 6.5))})).text as string
    case 'talk': return (await (await model('voice'))(q.messages, {max_new_tokens: 48, do_sample: true, temperature: 0.7, top_p: 0.9, repetition_penalty: 1.1}))[0].generated_text.at(-1).content as string
    }
}
