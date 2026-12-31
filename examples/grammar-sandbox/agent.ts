import {ToolLoopAgent, tool} from 'ai'
import Fuse from 'fuse.js'
import {z as zod} from 'zod'
import {data} from './data.js'
import {realModel, tableModel} from './model.js'

// what answers: messages in, a list of actions out. The switch on the page picks one
const models = {
    // table 2, by the last message (not in the table: no actions)
    table: async() => tableModel(prompt => data.responses[prompt] ?? []),
    // a real one: Qwen3-0.6B, in this browser
    model: async() => realModel(),
}
export const use = {now: 'table' as keyof typeof models}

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
        model: await models[use.now](),
        instructions: data.instructions,
        tools: actions(character),
        providerOptions: {'transformers-js': {enableThinking: false}},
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
    const {responseMessages, text: answer} = await agent.generate({messages})

    messages.push(...responseMessages)
    show({end: answer || 'no more actions'})
}
