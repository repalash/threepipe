import {transformersJS} from '@browser-ai/transformers-js'
import {PreTrainedTokenizer, TextStreamer} from '@huggingface/transformers'

/** told, each time the model is asked: the whole text that goes in, and the text that comes out, piece by piece as it is made */
export const watch = {in: (_text: string) => { /* the page's */ }, out: (_piece: string) => { /* the page's */ }}

// (the text as the library itself makes it, not made again here)
const template = PreTrainedTokenizer.prototype.apply_chat_template, piece = TextStreamer.prototype.on_finalized_text
PreTrainedTokenizer.prototype.apply_chat_template = function(messages: any, options: any) { watch.in(template.call(this, messages, {...options, tokenize: false, return_dict: false})); return template.call(this, messages, options) }
TextStreamer.prototype.on_finalized_text = function(text: string, end: boolean) { if (text) watch.out(text); return piece.call(this, text, end) }

let loading: Promise<any> | undefined
/** Qwen3-0.6B (Apache-2.0), in this page, on its graphics card. About 570 MB: loaded when first asked for, then kept by the browser */
export async function realModel(part: (share: number) => void = () => { /* nobody asks */ }) {
    loading ??= (async() => {
        const card = await (navigator as any).gpu?.requestAdapter()
        if (!card) throw new Error('This browser has no WebGPU, which the model needs')
        return transformersJS('onnx-community/Qwen3-0.6B-ONNX', {device: 'webgpu', dtype: card.features.has('shader-f16') ? 'q4f16' : 'q4'}).createSessionWithProgress((p: any) => part(typeof p === 'number' ? p : p.progress ?? 0))
    })().catch(e => { loading = undefined; throw e })
    return loading
}

// A model as the library wants one, whose answers come from a function: the last thing said goes in, a list of actions comes out.
export function tableModel(respond: (prompt: string) => Record<string, unknown>[]) {
    const said = (p: any) => p.type === 'text' ? p.text : typeof p.output.value === 'string' ? p.output.value : JSON.stringify(p.output.value)
    let n = 0
    return {
        specificationVersion: 'v4', provider: 'table', modelId: 'table', supportedUrls: {},
        doGenerate: async({prompt}: any) => {
            const last = prompt[prompt.length - 1].content.map(said).join('\n'), actions = respond(last)
            watch.in(last)
            watch.out(JSON.stringify(actions))
            const content = actions.flatMap(a => Object.entries(a)).map(([toolName, input]) => ({type: 'tool-call', toolCallId: String(++n), toolName, input: JSON.stringify(input)}))
            return {content, finishReason: {unified: content.length ? 'tool-calls' : 'stop', raw: ''}, usage: {inputTokens: {total: 0}, outputTokens: {total: 0}}, warnings: []}
        },
    }
}
