import {LINES} from './lines.js'
import type {Soul, Village} from './village.js'

// Talk by a language model: it is told who it is, what is really so, and what happened, and says one or two sentences. It does not decide what is done.

const clock = (h: number) => h < 5.5 || h > 21.5 ? 'night' : h < 11 ? 'morning' : h < 17.5 ? 'afternoon' : 'evening'
export function messagesFor(s: Soul, said: string, v: Village, hour: number): {role: string, content: string}[] {
    const {task} = s.body, l = LINES[s.mind.trait.tone], near = v.spots().filter(o => o.sort === 'person' && o.id !== s.id).map(o => o.name).join(', ')
    return [{role: 'system', content: `You are ${s.name}, ${s.wagon ? '' : 'a villager, '}${s.mind.trait.is}. You live in a small camp on a meadow with ${near}. You feel ${s.mind.mood}. It is ${clock(hour)}.
Right now you are ${task ? v.wordsFor(task) : 'doing nothing special'}.${s.mind.memory.length ? ` What happened lately: ${s.mind.memory.slice(-5).join('; ')}.` : ''}
Answer the player as ${s.name} would, in one short sentence, always as "I". No lists, no quotation marks.`},
    // (how they talk is better shown than told: a small model goes on in the same tone)
    ...([['Hello!', l.hello[0]], ['How are you?', l.well[0]], ['What do you think about, all day long?', l.chats[0]], ['Tell me more.', l.chats[1]], ['Good job, by the way.', l.thanks[0]]] as const).flatMap(([q, r]) => [{role: 'user', content: q}, {role: 'assistant', content: r}]),
    {role: 'user', content: said}]
}
/** one or two sentences, without what models like to put round them */
export function tidy(reply: string, name: string): string {
    const t = reply.replace(/<think>[^]*?<\/think>/g, '').replace(/^\s*["“]|["”]\s*$/g, '').replace(new RegExp(`^\\s*${name}\\s*:\\s*`, 'i'), '').replace(/\s+/g, ' ').trim(), all = /^(?:[^.!?]+[.!?]+\s*){1,2}/.exec(t)
    return (all?.[0] ?? t).trim().slice(0, 160)
}
