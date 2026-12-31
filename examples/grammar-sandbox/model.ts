import {AutoModelForCausalLM, PreTrainedTokenizer, TextStreamer} from '@huggingface/transformers'
import Fuse from 'fuse.js'
import {data} from './data.js'

const ID = 'onnx-community/Qwen3-0.6B-ONNX'
let words: Promise<any> | undefined, loaded: Promise<any> | undefined
/** its words and its template, from a copy of ours (Hugging Face lets one address load only so much in a while) */
const COPY = `https://files.threepipe.org/p/grammar-sandbox-models/${ID}/`
export const tokenizer = async() => words ??= Promise.all(['tokenizer.json', 'tokenizer_config.json'].map(async f => (await fetch(COPY + f)).json())).then(([t, config]) => new PreTrainedTokenizer(t, config)).catch((e: unknown) => { words = undefined; throw e })

// the instructions, the actions and the messages → one text, as Qwen was trained to read it (its own template)
export async function toText(messages: any[]): Promise<string> {
    const tools = Object.entries(data.actions).map(([name, {description, parameters}]) => ({type: 'function', function: {name, description, parameters: {type: 'object', properties: Object.fromEntries(Object.entries(parameters).map(([k, type]) => [k, {type}])), required: Object.keys(parameters)}}}))
    return (await tokenizer()).apply_chat_template([{role: 'system', content: data.instructions}, ...messages], {tools, add_generation_prompt: true, enable_thinking: false, tokenize: false})
}
// the text that came out → the actions in it
export const toActions = (text: string): {name: string, arguments: any}[] => [...text.matchAll(/<tool_call>([\s\S]*?)<\/tool_call>/g)].map(m => JSON.parse(m[1]))
// the rows whose name is like this, as they are
export const search = (table: Record<string, unknown>, query: string) => JSON.stringify(Object.fromEntries(new Fuse(Object.keys(table)).search(query).map((f: any) => [f.item, table[f.item]])))

// Qwen3-0.6B, in this browser: about 570 MB, loaded when first asked for
export async function loadQwen(part: (share: number) => void, how?: {device: string, dtype: string}) {
    return loaded ??= (async() => {
        const card = how ? null : await (navigator as any).gpu?.requestAdapter()
        if (!how && !card) throw new Error('This browser has no WebGPU, which the model needs')
        return AutoModelForCausalLM.from_pretrained(ID, {...how ?? {device: 'webgpu', dtype: card.features.has('shader-f16') ? 'q4f16' : 'q4'}, progress_callback: (p: any) => { if (p.status === 'progress' && p.total > 1e7) part(p.loaded / p.total) }})
    })().catch(e => { loaded = undefined; throw e })
}
/** told each bit of the answer as it is written */
export const writes = {piece: (_t: string) => { /* the page's */ }}
/** text in, text out */
export async function qwen(text: string): Promise<string> {
    const [t, model] = await Promise.all([tokenizer(), loadQwen(() => { /* loaded by now */ })])
    let out = ''
    const streamer = new TextStreamer(t, {skip_prompt: true, skip_special_tokens: true, callback_function: (s: string) => { out += s; writes.piece(s) }})
    await model.generate({...t(text, {add_special_tokens: false}), max_new_tokens: 512, do_sample: false, streamer})
    return out
}
