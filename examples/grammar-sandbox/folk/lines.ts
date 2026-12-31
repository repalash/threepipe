import {data} from './data.js'
import type {Soul, Village} from './village.js'
import {fits} from './words.js'

// What they say: ready lines (data.json: characters), about what is really so.

/** one of them; of none: nothing */
export const pick = (l: string[], random: () => number): string => l[Math.floor(random() * l.length)] ?? ''

/** an answer to talk, from what is so */
export function answer(s: Soul, said: string, v: Village): string {
    const l = s.memory.character, t = said.toLowerCase(), any = (x: string[]) => pick(x, v.random), {task} = s.body, about = data.answers.find(a => fits(a.words).test(t))?.about
    switch (about) {
    case 'thanks': return any(l.thanks)
    case 'name': return `I am ${s.name}. ${any(l.hello)}`.trim()
    case 'joke': return any(l.jokes)
    case 'doing': return task && task.act !== 'say' ? `I am ${v.wordsFor(task)}.` : s.memory.all.length ? `Nothing much. Before, ${s.memory.all.at(-1)!.replace(/^you/, 'I').replace(/\byour\b/g, 'my')}.` : 'Nothing much.'
    case 'why': return task ? 'You told me to.' : any(l.answers)
    case 'well': return any(l.well)
    case 'hello': return any(l.hello)
    case 'landed': return any(l.landed)
    default: return /\?/.test(t) ? any(l.answers) : any(l.chats)
    }
}
