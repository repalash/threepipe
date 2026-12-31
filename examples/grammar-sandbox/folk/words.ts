import type {BuildingType} from '../../grammar-rts/sim/defs.js'
import {data, onData} from './data.js'
import {near, type Spot, tokens} from './places.js'
import type {Trace} from './trace.js'

// What somebody is told, by its words: which job of the list (data.json: jobs). No model: it is there from the first moment and takes no time.
// What no word fits goes to the small model (sense.ts).

/** a job to be done, as it was told; what with is found when it comes to that (body.ts) */
export interface Task {
    /** its name in the list */
    job: string
    /** the words it was told in */
    text: string
    /** where the player pointed, or looked, then */
    here: Spot
    /** what the small model made of it: a kind of thing, a building */
    means?: string
    type?: BuildingType
    /** what happens is written down there */
    trace?: Trace
}
export interface Heard {tasks: Task[], /** whether it is known what was meant: jobs, or only talk */ clear: boolean}
export interface About {here: Spot, trace?: Trace}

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

const clean = (t: string) => t.toLowerCase().replace(/[’`]/g, '\'').replace(/[^a-z0-9' ,;.!?-]/g, ' ').replace(/\s+/g, ' ').trim()

/** what building is meant (null: none that is known) */
export function building(text: string, least = 0.7): BuildingType | null {
    const t = tokens(text)
    let best: BuildingType | null = null, most = least
    for (const [type, words] of Object.entries(data.buildings) as [BuildingType, {words: string[]}][]) for (const w of t) for (const o of words.words) { const s = near(w, o) + o.length * 0.001; if (s > most) { most = s; best = type } }
    return best
}

export const saysHere = (text: string) => fits(data.here).test(text)

export const closest = (all: Spot[], to: {x: number, z: number}): Spot | undefined => all.reduce<Spot | undefined>((b, s) => !b || Math.hypot(s.x - to.x, s.z - to.z) < Math.hypot(b.x - to.x, b.z - to.z) ? s : b, undefined)

function clause(text: string, a: About): Task | 'talk' | 'unclear' {
    const t = short(text), title = `What to do: "${text}"`, code = 'folk/words.ts: clause()'
    const talk = fits(data.onlyTalk, 'start').exec(t)
    if (/\?\s*$/.test(text) && !/^(?:can|could|will|would) you\b/.test(text) || talk) { a.trace?.add({title, says: talk ? `It begins with "${talk[0]}": only talk, no job.` : 'It is a question: only talk, no job.', code, data: 'onlyTalk'}); return 'talk' }
    for (const {name, words} of data.jobs) {
        const hit = fits(words).exec(t)
        if (!hit) continue
        // (one job for each part: with another one's word in it too, the sentence was not cut in two)
        const more = data.jobs.filter(j => j.name !== name && fits(j.words).test(t)).map(j => j.name)
        a.trace?.add({title, says: `"${hit[0]}" is a word of the job ${name}.${more.length ? ` Words of ${more.join(', ')} are in it too, but only the first job that fits is taken. For two jobs, the list "Words between two jobs" has to have the word between them.` : ''}`, code, data: more.length ? 'split' : 'jobs'})
        return {...a, job: name, text: t}
    }
    a.trace?.add({title, says: data.jobs.length ? `No word of the ${data.jobs.length} jobs is in it.` : 'There are no jobs yet: the list is empty.', code, data: 'jobs'})
    return 'unclear'
}

/** What was said, as jobs to do one after the other */
export function parse(said: string, a: About): Heard {
    const text = clean(said), parts: string[] = []
    if (!text) return {tasks: [], clear: false}
    // ("chop a tree and sit down": two jobs, if the second is one by itself)
    const words = [...data.split].sort((x, y) => y.length - x.length).join('|') || '(?!)'
    for (const p of text.split(new RegExp(`\\s*[;.!]\\s+|,?\\s+(?:${words})\\s+|,\\s+`)).filter(Boolean)) {
        const job = data.jobs.some(o => fits(o.words).test(short(p)))
        if (parts.length && !job) parts[parts.length - 1] += ' ' + p; else parts.push(p)
    }
    if (/\?\s*$/.test(text)) parts[parts.length - 1] += '?'
    if (parts.length > 1) a.trace?.add({title: `${parts.length} jobs in it`, says: parts.map((p, k) => `${k + 1}. ${p}`).join('   '), code: 'folk/words.ts: parse()', data: 'split'})
    const all = parts.map(p => clause(p, a))
    return {tasks: all.filter(o => typeof o === 'object'), clear: !all.includes('unclear')}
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
