import {type ModelId, MODELS} from './model-list.js'

// The small models, off the page's thread so that no picture waits for them. Each is loaded when it is first asked for, from Hugging Face, and kept
// by the browser. All of it is transformers.js: https://huggingface.co/docs/transformers.js
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0'
export type Ask = {n: number, do: 'load', model: ModelId} | {n: number, do: 'embed', texts: string[]} | {n: number, do: 'hear', sound: Float32Array} | {n: number, do: 'talk', messages: {role: string, content: string}[]}
export type Reply = {n: number, done: unknown} | {n: number, error: string} | {model: ModelId, part: number}

const loaded = new Map<ModelId, Promise<any>>()
const model = (m: ModelId) => {
    let p = loaded.get(m)
    if (!p) loaded.set(m, p = load(m).catch(e => { loaded.delete(m); throw e }))
    return p
}
async function load(m: ModelId) {
    const {pipeline, env} = await import(/* @vite-ignore */ LIB), {id, task, dtype} = MODELS[m], files = new Map<string, [number, number]>()
    // (a page without an address of its own may keep nothing: it loads them anew each time)
    try { env.useBrowserCache = !!self.caches } catch { env.useBrowserCache = false }
    let how: Record<string, unknown> = {dtype, device: 'wasm'}
    if (m === 'voice') {
        const card = await (navigator as any).gpu?.requestAdapter()
        if (!card) throw new Error('This browser has no WebGPU, which the talking model needs')
        how = {dtype: card.features.has('shader-f16') ? dtype : 'q4', device: 'webgpu'}
    }
    return pipeline(task, id, {...how, progress_callback: (e: {status: string, file?: string, loaded?: number, total?: number}) => {
        if (e.status !== 'progress' || !e.file || !e.total) return
        files.set(e.file, [e.loaded ?? 0, e.total])
        // (the small files come first: the whole is as large as we know it to be)
        const all = [...files.values()].reduce((s, f) => s + f[0], 0)
        postMessage({model: m, part: Math.min(0.99, all / (MODELS[m].mb * 1e6))} satisfies Reply)
    }})
}
async function answer(q: Ask): Promise<unknown> {
    switch (q.do) {
    case 'load': await model(q.model); return true
    case 'embed': return (await (await model('sense'))(q.texts, {pooling: 'mean', normalize: true})).tolist()
    case 'hear': return (await (await model('ears'))(q.sound, {max_new_tokens: Math.max(8, Math.ceil(q.sound.length / 16000 * 6.5))})).text as string
    case 'talk': return (await (await model('voice'))(q.messages, {max_new_tokens: 48, do_sample: true, temperature: 0.7, top_p: 0.9, repetition_penalty: 1.1}))[0].generated_text.at(-1).content as string
    }
}
// (one thing after the other: a model does one at a time)
let line: Promise<void> = Promise.resolve()
onmessage = (e: MessageEvent<Ask>) => {
    const q = e.data
    line = line.then(async() => { try { postMessage({n: q.n, done: await answer(q)} satisfies Reply) } catch (x) { postMessage({n: q.n, error: String((x as Error)?.message ?? x)} satisfies Reply) } })
}
