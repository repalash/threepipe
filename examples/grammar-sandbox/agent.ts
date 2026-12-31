import {data} from './data.js'
import {qwen, search} from './model.js'

const actions: Record<string, (input: any, character: any) => any> = {
    move: ({x, z}, character) => character.walkTo(x, z),
    lookup: ({query}) => search(data.table, query),
}

// messages in, list of actions out
const answer = {
    table: (all: any[]) => data.responses[all[all.length - 1].content] ?? [],
    model: (all: any[]) => qwen(all),
}
export const use = {now: 'table' as 'table' | 'model'}

export const messages: any[] = []

export async function onSend(character: any, prompt: string, show: (what: string, value: any) => void) {
    messages.push({role: 'user', content: prompt})

    for (let round = 1; round <= 20; round++) {
        show('round', round)
        const list = await answer[use.now](messages)
        show('actions', list)
        if (list.length === 0) break

        const results = await Promise.all(list.map((a: any) => actions[a.action](a, character)))
        show('results', results)

        messages.push({role: 'assistant', list})
        for (const r of results) messages.push({role: 'tool', content: r})
    }
}
