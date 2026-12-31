import type {Judge} from './mind.js'

// The model that decides (deberta-v3-xsmall, 87 MB, made to say whether one sentence follows from another). For each thing somebody could do it is asked whether
// "The best thing for Rowan to do now is to …" follows from the story. It leans to some sentences whatever the story is; so what it says for somebody
// ordinary, on an ordinary day, is taken off each. How this one was chosen: README.md.

/** for each of the endings: how surely it follows from the text */
export type Follows = (text: string, endings: string[]) => Promise<number[]>
const best = (name: string, wish: string) => `The best thing for ${name} to do now is to ${wish}.`

export function judgeBy(follows: Follows): Judge {
    const usual = new Map<string, number>()
    return async(story, wishes) => {
        const [name] = story.split(' '), says = wishes.map(w => best(name, w)), more = says.filter(s => !usual.has(s))
        if (more.length) { const l = await follows(`${name} is an ordinary person. It is day. ${name} feels fine.`, more); more.forEach((s, k) => usual.set(s, l[k])) }
        return (await follows(story, says)).map((v, k) => v - usual.get(says[k])!)
    }
}
