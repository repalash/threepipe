import type {BuildingType} from '../../grammar-rts/sim/defs.js'
import {BUILDS, find, near, type Spot, tokens} from './places.js'
import {percent, type Trace} from './trace.js'

// What somebody is told, by its words: which act, and what with. No model: it is there from the first moment, takes no time, and always
// says how sure it is. What it is not sure of goes to the small model (sense.ts).

export type Act = 'go' | 'come' | 'follow' | 'stop' | 'rest' | 'chop' | 'mine' | 'pick' | 'hunt' | 'farm' | 'build' | 'talk' | 'wave' | 'dance' | 'haul' | 'say'
export interface Task {
    act: Act
    /** where, whom, what with (none: whatever is near, or nothing is needed) */
    to?: Spot
    type?: BuildingType
    /** what to tell somebody; or, of `say`, what was said */
    words?: string
    /** told by the player, not thought of by oneself */
    told?: boolean
}
/** surer than this of the words, the model is not asked */
export const SURE = 0.7
export interface Heard {tasks: Task[], /** 0 nothing understood, 1 all of it */ sure: number}
export interface About {spots: Spot[], x: number, z: number, /** who is spoken to */ self?: number, /** where the player points, or looks */ here: Spot, /** what happens is written down there */ trace?: Trace}

const PLEASE = /^(?:(?:hey|hi|ok|okay|well|now|so|please|just|quickly|go and|go on and|try to|and|then|also)[\s,]+|(?:can|could|will|would) you\s+|i (?:want|need|would like) you to\s+|you (?:should|must|have to|need to)\s+|why don'?t you\s+|let'?s\s+(?!have)|let us\s+(?!have)|go (?=(?:chop|cut|mine|dig|pick|gather|collect|build|talk|speak|say|tell|ask|sleep|sit|rest|hunt|find|get|fetch|bring|help|wave|dance|follow|warm)\b))+/
const ASKS = /^(?:how|what|who|why|when|where|which|do you|did you|are you|is it|is there|were you|have you|am i|does|tell me|don'?t you think|hello|hi|hey|good (?:morning|day|evening|night|job|work)|thank|thanks|well done|nice|sorry|i (?:like|love|hate|am (?!starving|hungry|cold|freezing)))\b/
/** acts by their words, the first that fits */
const VERBS: [act: Act, says: RegExp][] = [
    ['stop', /^(?:stop|halt|freeze|enough|wait\b(?! for)|hold (?:on|it)|stand still|do ?n[o']?t move|stay(?! (?:with|close|by|near))|never mind|forget it)/],
    ['follow', /\b(?:follow|come (?:along )?with|stay (?:with|close|near)|stick with|walk with|come along)\b/],
    ['come', /^(?:come|get over here|over here|to me)\b/],
    ['talk', /\b(?:talk|speak|chat|say (?:hi|hello|hey|sorry|something)|have a (?:word|chat)|tell|ask|greet|meet|cheer up)\b/],
    ['build', /\b(?:build|construct|erect|put up|set up|raise|make)\b/],
    ['chop', /\b(?:chop|fell|cut (?:down|some|the|a|that|this)|(?:get|fetch|bring|gather|collect|find|need|out of|more|some) (?:\w+ ){0,2}(?:wood|firewood|timber|logs?|lumber))\b/],
    ['mine', /\b(?:mine|quarry|dig|(?:break|smash|crush|split) (?:some|the|a|that|this)|(?:get|fetch|bring|gather|collect|find|need|out of|more|some) (?:\w+ ){0,3}(?:stones?|rocks?|ore|gold))\b/],
    ['hunt', /\b(?:hunt|shoot|(?:get|catch|find) (?:\w+ ){0,2}(?:deer|venison|meat))\b/],
    ['farm', /\b(?:farm|harvest|plough|plow|hoe|sow|reap|(?:work|tend) (?:\w+ ){0,2}fields?)\b/],
    ['pick', /\b(?:pick|forage|(?:get|fetch|bring|gather|collect|find|need|out of|more|some) (?:\w+ ){0,3}(?:berr(?:y|ies)|food|fruit|something to eat)|starving|hungry)\b/],
    ['haul', /\b(?:haul|unload|deliver|(?:take|carry|bring) (?:the|this|that|your|it) ?(?:wood|stones?|food|berries|load|ore)?\b.*\bto\b)/],
    ['wave', /\b(?:wave|greet everyone)\b/],
    ['dance', /\b(?:dance|celebrate|party|cheer|jump)\b/],
    ['rest', /\b(?:rest|sleep|nap|(?:to|in) bed|sit|relax|lie down|(?:have|take) a break|warm (?:yourself )?up|warm yourself|take it easy|go home)\b/],
    ['go', /\b(?:go|walk|run|head|move|visit|get to|travel|wander|check|look at|see|(?:get|fetch|bring) (?:\w+ ){0,3}water)\b/],
]
export const HERE_ = /\b(?:here|there|this way|that way|over there|to me|this place|that place|this spot)\b/
const SOURCES: Partial<Record<Act, string[]>> = {chop: ['tree'], mine: ['stone', 'ore'], pick: ['berry'], hunt: ['deer'], farm: ['farm']}
export const sourcesOf = (act: Act) => SOURCES[act] ?? []

const clean = (t: string) => t.toLowerCase().replace(/[’`]/g, '\'').replace(/[^a-z0-9' ,;.!?-]/g, ' ').replace(/\s+/g, ' ').trim()

/** what building is meant (null: none that is known) */
export function building(text: string, least = 0.7): BuildingType | null {
    const t = tokens(text)
    let best: BuildingType | null = null, most = least
    for (const [type, words] of Object.entries(BUILDS) as [BuildingType, string[]][]) for (const w of t) for (const o of words) { const s = near(w, o) + o.length * 0.001; if (s > most) { most = s; best = type } }
    return best
}

/** an act and the rest of the words made into a task; how sure of it */
export function taskOf(act: Act, text: string, a: About): [Task, number] {
    const others = a.spots.filter(s => s.id !== a.self), people = others.filter(s => s.sort === 'person'), here = HERE_.test(text)
    if (act === 'say' || act === 'stop' || act === 'wave' || act === 'dance') return [{act, ...act === 'say' ? {words: text} : {}}, 1]
    if (act === 'come') return [{act: 'go', to: a.here}, 1]
    if (act === 'follow') { const who = find(text, people, a, a, a.trace); return [{act, ...who && !/\b(?:me|us)\b/.test(text) ? {to: who.spot} : {}}, 1] }
    if (act === 'talk') {
        const who = find(text, people, a, a, a.trace)
        if (!who) return [{act}, 0.4]
        // (what comes after the name is what to tell)
        const more = text.slice(text.indexOf(who.word) + who.word.length).replace(/^[\s,]*(?:that|to|about)?\s*/, '').trim(), says = /\b(?:tell|ask|say)\b/.test(text) && more.length > 2
        return [{act, to: who.spot, ...says ? {words: more} : {}}, 1]
    }
    if (act === 'build') {
        const type = building(text.replace(/.*?\b(?:build|construct|erect|put up|set up|raise|make|need|want)\b/, '')), by = find(text, others.filter(s => (s.sort === 'thing' || s.sort === 'house') && s.kind !== type), a, a, a.trace)
        return [{act, ...type ? {type} : {}, to: here || !by ? a.here : by.spot}, type ? 1 : 0.45]
    }
    const kinds = sourcesOf(act)
    if (kinds.length) {
        const all = others.filter(s => kinds.includes(s.kind)), one = find(text, all, a, here ? a.here : a, a.trace)
        // (any of them, the nearest to who is asked, or to where one points)
        const to = one?.spot ?? closest(all, here ? a.here : a)
        if (!to) a.trace?.add({title: 'Which thing on the land is meant', says: `There is nothing on the land to ${act}. Put something there first.`, code: 'folk/words.ts: taskOf()'})
        else if (!one) a.trace?.add({title: 'Which thing on the land is meant', says: `None was named, so the nearest: the ${to.name}.`, code: 'folk/words.ts: closest()'})
        return [{act, ...to ? {to} : {}}, 1]
    }
    if (act === 'rest') { const by = find(text, others.filter(s => s.sort !== 'nature' && s.sort !== 'person'), a, a, a.trace); return [{act, ...by ? {to: by.spot} : /\bwarm/.test(text) ? {to: others.find(s => s.kind === 'campfire')} : {}}, 1] }
    // ("bring that oak to the ground" is no errand: it needs a place to bring it to)
    if (act === 'haul') { const where = find(text.replace(/.*\bto\b/, ''), others.filter(o => o.sort !== 'nature'), a, a, a.trace); return [{act, ...where ? {to: where.spot} : {}}, where || /\bunload\b/.test(text) ? 0.9 : 0.4] }
    const to = find(text, others, a, a, a.trace)
    if (to) return [{act, to: to.spot}, 1]
    return here ? [{act, to: a.here}, 1] : [{act}, 0.3]
}
export const closest = (all: Spot[], to: {x: number, z: number}): Spot | undefined => all.reduce<Spot | undefined>((b, s) => !b || Math.hypot(s.x - to.x, s.z - to.z) < Math.hypot(b.x - to.x, b.z - to.z) ? s : b, undefined)

function clause(text: string, a: About): [Task, number] {
    const t = text.replace(PLEASE, '').replace(/[\s,;.!]+$/, ''), title = `What to do: "${text}"`, code = 'folk/words.ts: clause()'
    if (/\?\s*$/.test(text) && !/^(?:can|could|will|would) you\b/.test(text) || ASKS.test(t)) { a.trace?.add({title, says: 'It is a question or a greeting: only talk, nothing to do.', code}); return [{act: 'say', words: text}, 0.9] }
    for (const [act, says] of VERBS) {
        const hit = says.exec(t)
        if (!hit) continue
        a.trace?.add({title, says: `A word rule fits: "${hit[0]}" means ${act}.`, code})
        return taskOf(act, t, a)
    }
    // (its name as it is written: "nothing to burn" is no barn)
    if (/\b(?:need|want|could use|have)\b/.test(t)) { const type = building(t, 0.96); if (type) { a.trace?.add({title, says: `Something is needed that can be built: a ${BUILDS[type]![0]}.`, code}); return [{act: 'build', type, to: a.here}, 0.9] } }
    // (only a thing is named: one goes there)
    const to = find(t, a.spots.filter(s => s.id !== a.self), a)
    if (to && tokens(t).length <= 2) { a.trace?.add({title, says: `Only a name: go to ${to.spot.name}.`, code}); return [{act: to.spot.sort === 'person' ? 'talk' : 'go', to: to.spot}, 0.75] }
    a.trace?.add({title, says: 'No word rule fits.', code})
    return [{act: 'say', words: text}, 0.2]
}

/** What was said, as things to do one after the other */
export function parse(said: string, a: About): Heard {
    const text = clean(said), parts: string[] = []
    if (!text) return {tasks: [], sure: 0}
    // ("chop a tree and sit down": two things, if the second is one by itself)
    for (const p of text.split(/\s*(?:[;.!]\s+|,?\s*\b(?:and then|then|after that|afterwards)\b\s*,?|,?\s+and\s+|,\s+)/).filter(Boolean)) {
        const verb = VERBS.some(([, s]) => s.test(p.replace(PLEASE, '')))
        if (parts.length && !verb) parts[parts.length - 1] += ' ' + p; else parts.push(p)
    }
    if (/\?\s*$/.test(text)) parts[parts.length - 1] += '?'
    if (parts.length > 1) a.trace?.add({title: `${parts.length} things to do`, says: parts.map((p, k) => `${k + 1}. ${p}`).join('   '), code: 'folk/words.ts: parse()'})
    const all = parts.map(p => clause(p, a)), sure = Math.min(...all.map(([, s]) => s))
    a.trace?.add({title: 'How sure', says: `${percent(sure)}. ${sure < SURE ? 'Too little: the small model is asked.' : 'Enough: the small model is not needed.'}`, code: 'folk/words.ts: parse()'})
    return {tasks: all.map(([t]) => ({...t, told: true})), sure}
}

/** who is spoken to by name, or all of them; and what is left to say */
export function called(said: string, names: {id: number, name: string}[]): {ids: number[] | null, text: string} {
    const all = /^\s*(?:hey\s+|ok(?:ay)?\s+)?(?:everyone|everybody|all of you|you all|folks|guys|people|team|both of you)\b[\s,:!.-]*/i.exec(said)
    if (all) return {ids: names.map(n => n.id), text: said.slice(all[0].length)}
    const first = /^\s*(?:hey\s+|hi\s+|hello\s+|ok(?:ay)?\s+)?([a-z]+)\b[\s,:!.-]*/i.exec(said)
    // ("Wren is sad" is said about Wren, not to Wren)
    if (first && !/^\s*[a-z]+(?:'s\b|\s+(?:is|was|has|had|looks?|seems?|feels?|needs?|wants?|likes?|hates?|loves?|and|says?|said|did|does|will|would|never|always)\b)/i.test(said)) {
        const who = names.map(n => ({n, s: near(first[1].toLowerCase(), n.name.toLowerCase())})).filter(o => o.s > 0.7).sort((a, b) => b.s - a.s)[0]
        if (who) return {ids: [who.n.id], text: said.slice(first[0].length) || 'hello'}
    }
    return {ids: null, text: said}
}
