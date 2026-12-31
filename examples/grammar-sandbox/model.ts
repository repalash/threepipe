import {AutoModelForCausalLM, AutoTokenizer, TextStreamer} from '@huggingface/transformers'

const ID = 'onnx-community/Qwen3-0.6B-ONNX'
let words: Promise<any> | undefined, loaded: Promise<any> | undefined
export const tokenizer = async() => words ??= AutoTokenizer.from_pretrained(ID).catch((e: unknown) => { words = undefined; throw e })

// messages and actions → one text, as Qwen was trained to read it (its own template)
export async function toText(prompt: any[], tools: any[] = []): Promise<string> {
    const textOf = (parts: any) => typeof parts === 'string' ? parts : parts.filter((p: any) => p.type === 'text').map((p: any) => p.text).join('')
    const messages = prompt.flatMap(({role, content}): any => {
        if (role === 'tool') return content.map((r: any) => ({role, content: typeof r.output.value === 'string' ? r.output.value : JSON.stringify(r.output.value)}))
        const calls = role === 'assistant' ? content.filter((p: any) => p.type === 'tool-call') : []
        return {role, content: textOf(content), ...calls.length ? {tool_calls: calls.map((c: any) => ({type: 'function', function: {name: c.toolName, arguments: c.input}}))} : {}}
    })
    const actions = tools.map(({name, description, inputSchema: {type, properties, required}}) => ({type: 'function', function: {name, description, parameters: {type, properties, required}}}))
    return (await tokenizer()).apply_chat_template(messages, {tools: actions, add_generation_prompt: true, enable_thinking: false, tokenize: false})
}

// the text that came out → all the actions in it
export function toActions(text: string) {
    let n = 0
    const actions = [...text.matchAll(/<tool_call>([\s\S]*?)<\/tool_call>/g)].map(m => { const {name, arguments: input} = JSON.parse(m[1]); return {type: 'tool-call', toolCallId: `${Date.now()}-${n++}`, toolName: name, input: JSON.stringify(input)} })
    return actions.length ? actions : [{type: 'text', text}]
}

// Qwen3-0.6B, in this browser: about 570 MB, loaded when first asked for
export async function loadQwen(part: (share: number) => void, how?: {device: string, dtype: string}) {
    return loaded ??= (async() => {
        const card = how ? null : await (navigator as any).gpu?.requestAdapter()
        if (!how && !card) throw new Error('This browser has no WebGPU, which the model needs')
        return AutoModelForCausalLM.from_pretrained(ID, {...how ?? {device: 'webgpu', dtype: card.features.has('shader-f16') ? 'q4f16' : 'q4'}, progress_callback: (p: any) => { if (p.status === 'progress' && p.total > 1e7) part(p.loaded / p.total) }})
    })().catch(e => { loaded = undefined; throw e })
}
/** text in, text out; `piece`: told each bit of it as it is written */
export async function qwen(text: string, piece: (t: string) => void): Promise<string> {
    const [t, model] = await Promise.all([tokenizer(), loadQwen(() => { /* loaded by now */ })])
    let out = ''
    const streamer = new TextStreamer(t, {skip_prompt: true, skip_special_tokens: true, callback_function: (s: string) => { out += s; piece(s) }})
    await model.generate({...t(text, {add_special_tokens: false}), max_new_tokens: 512, do_sample: false, streamer})
    return out
}
