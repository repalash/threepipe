import type {BuildingType} from '../../grammar-rts/sim/defs.js'
import {type Act, data, onData} from './data.js'
import {find, near, type Spot, tokens} from './places.js'
import {percent, type Trace} from './trace.js'

// What somebody is told, by its words: which act, and what with. No model: it is there from the first moment, takes no time, and always
// says how sure it is. What it is not sure of goes to the small model (sense.ts).

export type {Act} from './data.js'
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
export interface Heard {tasks: Task[], /** 0 nothing understood, 1 all of it */ sure: number}
export interface About {spots: Spot[], x: number, z: number, /** who is spoken to */ self?: number, /** where the player points, or looks */ here: Spot, /** what happens is written down there */ trace?: Trace}

// ── the lists of data.json, as patterns to look for
const patterns = new Map<string, RegExp>()
onData(() => { patterns.clear() })
/** one of the phrases, wherever it stands (`where`: only at the start). `*`: up to three words; `[get]`: any of the words for getting; a last s counts for nothing */
export function fits(phrases: string[], where: 'anywhere' | 'start' = 'anywhere'): RegExp {
    const key = where + phrases.join('|'), known = patterns.get(key)
    if (known) return known
    const plain = (t: string) => t.toLowerCase().replace(/[.+?^${}()|[\]\\]/g, '\\$&'), any = (l: string[]) => l.filter(Boolean).map(plain).sort((a, b) => b.length - a.length).join('|')
    const one = (p: string) => p.toLowerCase().trim().split(/\s+/).reduce((out, w, k, l) => out + (w === '*' ? '(?:[\\w\']+ ){0,3}' : (w === '[get]' ? `(?:${any(data.get) || '(?!)'})` : plain(w)) + (k < l.length - 1 ? ' ' : 's?')), '')
    const r = new RegExp(`${where === 'start' ? '^' : '(?<![\\w\'])'}(?:${phrases.filter(p => p.trim()).map(one).sort((a, b) => b.length - a.length).join('|') || '(?!)'})(?![\\w'])`)
    patterns.set(key, r)
    return r
}
/** without the polite words at its start */
function short(text: string): string {
    const p = fits(data.polite, 'start')
    for (let t = text; ;) { const m = p.exec(t), rest = m && t.slice(m[0].length).replace(/^[\s,]+/, ''); if (!rest) return t.replace(/[\s,;.!]+$/, ''); t = rest }
}
export const sourcesOf = (act: Act): string[] => data.worksOn[act] ?? []

const clean = (t: string) => t.toLowerCase().replace(/[’`]/g, '\'').replace(/[^a-z0-9' ,;.!?-]/g, ' ').replace(/\s+/g, ' ').trim()

/** what building is meant (null: none that is known) */
export function building(text: string, least = 0.7): BuildingType | null {
    const t = tokens(text)
    let best: BuildingType | null = null, most = least
    for (const [type, words] of Object.entries(data.buildings) as [BuildingType, {words: string[]}][]) for (const w of t) for (const o of words.words) { const s = near(w, o) + o.length * 0.001; if (s > most) { most = s; best = type } }
    return best
}

export const saysHere = (text: string) => fits(data.here).test(text)

/** an act and the rest of the words made into a task; how sure of it */
export function taskOf(act: Act, text: string, a: About): [Task, number] {
    const others = a.spots.filter(s => s.id !== a.self), people = others.filter(s => s.sort === 'person'), here = saysHere(text)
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
        const type = building(text), by = find(text, others.filter(s => (s.sort === 'thing' || s.sort === 'house') && s.kind !== type), a, a, a.trace)
        return [{act, ...type ? {type} : {}, to: here || !by ? a.here : by.spot}, type ? 1 : 0.45]
    }
    const kinds = sourcesOf(act)
    if (!kinds.length && act in data.worksOn) { a.trace?.add({title: 'Which thing on the land is meant', says: `The list does not say what one can ${act}.`, code: 'folk/words.ts: taskOf()', data: 'worksOn'}); return [{act}, 0.3] }
    if (kinds.length) {
        const all = others.filter(s => kinds.includes(s.kind)), one = find(text, all, a, here ? a.here : a, a.trace)
        // (any of them, the nearest to who is asked, or to where one points)
        const to = one?.spot ?? closest(all, here ? a.here : a)
        if (!to) a.trace?.add({title: 'Which thing on the land is meant', says: `There is nothing on the land to ${act}. Put something there first.`, code: 'folk/words.ts: taskOf()', data: 'worksOn'})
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
    const t = short(text), title = `What to do: "${text}"`, code = 'folk/words.ts: clause()'
    const talk = fits(data.onlyTalk, 'start').exec(t)
    if (/\?\s*$/.test(text) && !/^(?:can|could|will|would) you\b/.test(text) || talk) { a.trace?.add({title, says: talk ? `It begins with "${talk[0]}": only talk, nothing to do.` : 'It is a question: only talk, nothing to do.', code, data: 'onlyTalk'}); return [{act: 'say', words: text}, 0.9] }
    for (const [k, {job, words}] of data.rules.entries()) {
        const hit = fits(words).exec(t)
        if (!hit) continue
        a.trace?.add({title, says: `Word rule ${k + 1} fits: "${hit[0]}" means ${job}.`, code, data: 'rules'})
        return taskOf(job, t, a)
    }
    // (its name as it is written: "nothing to burn" is no barn)
    const need = fits(data.need).exec(t), type = need && building(t, 0.96)
    if (type) { a.trace?.add({title, says: `"${need[0]}", and the name of a building: ${data.buildings[type]!.words[0]}. It is built.`, code, data: 'need'}); return [{act: 'build', type, to: a.here}, 0.9] }
    // (only a thing is named: one goes there)
    const to = find(t, a.spots.filter(s => s.id !== a.self), a)
    if (to && tokens(t).length <= 2) { a.trace?.add({title, says: `Only a name: go to ${to.spot.name}.`, code, data: 'things'}); return [{act: to.spot.sort === 'person' ? 'talk' : 'go', to: to.spot}, 0.75] }
    a.trace?.add({title, says: data.rules.some(r => r.words.length) ? 'No word rule fits.' : 'There are no word rules yet: the list is empty.', code, data: 'rules'})
    return [{act: 'say', words: text}, 0.2]
}

/** What was said, as things to do one after the other */
export function parse(said: string, a: About): Heard {
    const text = clean(said), parts: string[] = []
    if (!text) return {tasks: [], sure: 0}
    // ("chop a tree and sit down": two things, if the second is one by itself)
    const words = [...data.split].sort((x, y) => y.length - x.length).join('|') || '(?!)'
    for (const p of text.split(new RegExp(`\\s*[;.!]\\s+|,?\\s+(?:${words})\\s+|,\\s+`)).filter(Boolean)) {
        const verb = data.rules.some(r => fits(r.words).test(short(p)))
        if (parts.length && !verb) parts[parts.length - 1] += ' ' + p; else parts.push(p)
    }
    if (/\?\s*$/.test(text)) parts[parts.length - 1] += '?'
    if (parts.length > 1) a.trace?.add({title: `${parts.length} things to do`, says: parts.map((p, k) => `${k + 1}. ${p}`).join('   '), code: 'folk/words.ts: parse()', data: 'split'})
    const all = parts.map(p => clause(p, a)), sure = Math.min(...all.map(([, s]) => s))
    a.trace?.add({title: 'How sure', says: `${percent(sure)}. ${sure < data.limits.sure ? `Under ${percent(data.limits.sure)}: the words alone are not enough.` : 'Enough: the small model is not needed.'}`, code: 'folk/words.ts: parse()', data: 'limits'})
    return {tasks: all.map(([t]) => ({...t, told: true})), sure}
}

/** who is spoken to by name, or all of them; and what is left to say */
export function called(said: string, names: {id: number, name: string}[]): {ids: number[] | null, text: string} {
    const all = fits(data.everyone, 'start').exec(said.toLowerCase().replace(/^\s*(?:hey|ok|okay)\s+/, m => ' '.repeat(m.length)).trimStart())
    if (all) return {ids: names.map(n => n.id), text: said.slice(said.toLowerCase().indexOf(all[0]) + all[0].length).replace(/^[\s,:!.-]+/, '')}
    const first = /^\s*(?:hey\s+|hi\s+|hello\s+|ok(?:ay)?\s+)?([a-z]+)\b[\s,:!.-]*/i.exec(said)
    // ("Wren is sad" is said about Wren, not to Wren)
    if (first && !/^\s*[a-z]+(?:'s\b|\s+(?:is|was|has|had|looks?|seems?|feels?|needs?|wants?|likes?|hates?|loves?|and|says?|said|did|does|will|would|never|always)\b)/i.test(said)) {
        const who = names.map(n => ({n, s: near(first[1].toLowerCase(), n.name.toLowerCase())})).filter(o => o.s > 0.7).sort((a, b) => b.s - a.s)[0]
        if (who) return {ids: [who.n.id], text: said.slice(first[0].length) || 'hello'}
    }
    return {ids: null, text: said}
}
