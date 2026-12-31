import {data} from './data.js'
import {qwen, search, toActions, toText} from './model.js'

const actions: Record<string, (input: any, character: any) => any> = {
    move: ({x, z}, character) => character.walkTo(x, z),
    lookup: ({query}) => search(data.table, query),
}

const answer = {
    table: (text: string) => data.responses[text] ?? '',
    model: (text: string) => qwen(text),
}
export const use = {now: 'table' as 'table' | 'model'}

export const messages: any[] = []

export async function onSend(character: any, prompt: string, show: (what: string, value: any) => void) {
    messages.push({role: 'user', content: prompt})

    for (let round = 1; round <= 20; round++) {
        const textIn = await toText(messages)
        show('text in', textIn)

        const textOut = await answer[use.now](textIn)
        show('text out', textOut)
        messages.push({role: 'assistant', content: textOut})

        const list = toActions(textOut)
        if (list.length === 0) break

        const results = await Promise.all(list.map(a => actions[a.name](a.arguments, character)))
        show('results', results)
        for (const r of results) messages.push({role: 'tool', content: r})
    }
}
