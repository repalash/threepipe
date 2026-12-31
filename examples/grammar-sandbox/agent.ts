import {ToolLoopAgent, tool} from 'ai'
import Fuse from 'fuse.js'
import {z as zod} from 'zod'
import {data} from './data.js'
import {qwen, toActions, toText} from './model.js'

// text in → text out. The switch on the page picks one; nothing else is different
const generate = {
    table: async(text: string, piece: (t: string) => void) => { const out = data.responses[text] ?? ''; piece(out); return out },
    model: qwen,
}
export const use = {now: 'table' as keyof typeof generate}

// that, as the library wants it
const model = (show: (event: any) => void) => ({
    specificationVersion: 'v4', provider: 'sandbox', modelId: 'sandbox', supportedUrls: {},
    doGenerate: async({prompt, tools}: any) => {
        const text = await toText(prompt, tools)
        show({in: text})
        const out = await generate[use.now](text, piece => show({out: piece}))
        const content = toActions(out)
        return {content, finishReason: {unified: content[0].type === 'text' ? 'stop' : 'tool-calls', raw: ''}, usage: {inputTokens: {}, outputTokens: {}}, warnings: []}
    },
})

// everything said so far
export const messages: any[] = []

// the actions: just functions
const actions = (character: any) => ({
    move: tool({
        description: data.actions.move,
        inputSchema: zod.object({x: zod.number(), z: zod.number()}),
        execute: async({x, z}: any) => character.walkTo(x, z),
    }),
    lookup: tool({
        description: data.actions.lookup,
        inputSchema: zod.object({query: zod.string()}),
        execute: async({query}: any) => fuzzySearch(query),
    }),
})

// the rows of the table whose name is like the query, as they are
function fuzzySearch(query: string) {
    const names = Object.keys(data.table)
    const found = new Fuse(names).search(query).map((f: any) => f.item)
    return Object.fromEntries(found.map((name: string) => [name, data.table[name]]))
}

// you clicked a character and typed something
export async function onSend(character: any, text: string, show: (event: any) => void) {
    messages.push({role: 'user', content: text})
    show({user: text})

    const agent = new ToolLoopAgent({
        model: model(show),
        instructions: data.instructions,
        tools: actions(character),
        onToolExecutionStart: (e: any) => show({action: e.toolCall}),
        onToolExecutionEnd: (e: any) => show({result: e.toolOutput, of: e.toolCall}),
    })

    // This is the loop. The library does:
    //   while (true) {
    //     output = model(messages, actions)
    //     messages.push(output)
    //     if (output has no actions) break
    //     results = run all its actions at the same time
    //     messages.push(results)
    //   }
    const {responseMessages} = await agent.generate({messages})

    messages.push(...responseMessages)
    show({end: 'no more actions'})
}
