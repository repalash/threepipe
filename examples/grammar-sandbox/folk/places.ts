import {isBridge, type Placed, THINGS} from '../../grammar-rts/things/things.js'
import type {Match} from '../../grammar-rts/play/match.js'
import {data} from './data.js'
import type {Row, Trace} from './trace.js'

// All that one can go to, talk to or work at, as it stands now, and what people call it. Words are matched with what they are, and with what
// is nearly spelt the same (a speech model hears "camp fire", a hurried hand writes "sunflwer").

export interface Spot {
    /** its number in the game; a place by itself has none (0) */
    id: number
    sort: 'thing' | 'house' | 'person' | 'nature' | 'place'
    /** a campfire, a tree, a hall … */
    kind: string
    name: string
    x: number
    z: number
    /** how far round it reaches (metres) */
    wide: number
    words: string[]
}
/** `look`: which kind of tree one is (items/game.ts: tree.oak-tree.1) */
export function spotsOf(play: Match, things: readonly Placed[], souls: Iterable<{id: number, name: string, wagon: boolean}>, look: (part: number) => string): Spot[] {
    const s = play.state, out: Spot[] = [], at = new Map(s.people.map(p => [p.id, p]))
    for (const o of souls) { const p = at.get(o.id); if (p) out.push({id: o.id, sort: 'person', kind: o.wagon ? 'wagon' : 'villager', name: o.name, x: p.x, z: p.z, wide: o.wagon ? 1.6 : 0.5, words: [o.name.toLowerCase(), ...o.wagon ? ['wagon', 'horse'] : []]}) }
    for (const o of things) { const t = THINGS[o.item]; if (t) out.push({id: o.id, sort: 'thing', kind: o.item, name: t.name.toLowerCase(), x: o.x, z: o.z, wide: isBridge(o.item) ? 1 : t.wide, words: data.things[o.item]?.words ?? [...tokens(t.name)]}) }
    for (const h of s.houses) out.push({id: h.id, sort: 'house', kind: h.type, name: h.type === 'house' ? 'house' : play.nameOf(h.type), x: h.x, z: h.z, wide: Math.max(h.wide, h.deep) / 2, words: data.buildings[h.type]?.words ?? [h.type]})
    for (const o of s.sources) {
        if (o.left <= 0) continue
        const words = data.nature[o.kind]?.words ?? [], name = words[0] ?? o.kind, kind = o.kind === 'tree' && o.index < 0 ? look(o.part).split('.')[1]?.replace(/-tree$/, '') : ''
        // (a made one has a number for its shape, a wild one the name of its kind)
        out.push({id: o.id, sort: 'nature', kind: o.kind, name: kind && /^[a-z]/.test(kind) ? kind + ' tree' : name, x: o.x, z: o.z, wide: o.wide / 2, words: kind && /^[a-z]/.test(kind) ? [kind, ...words] : words})
    }
    return out
}

export const tokens = (t: string) => t.toLowerCase().split(/[^a-z']+/).filter(w => w.length > 1 && !data.ignored.includes(w))
const stem = (w: string) => w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1')

/** how many letters have to be changed to make one of the other, two swapped counting as one (more than `most`: it does not matter how many) */
export function apart(a: string, b: string, most = 2): number {
    if (Math.abs(a.length - b.length) > most) return most + 1
    let old: number[] = [], was = Array.from({length: b.length + 1}, (_, k) => k)
    for (let i = 1; i <= a.length; i++) {
        const now = [i]
        for (let j = 1; j <= b.length; j++) {
            now[j] = Math.min(was[j] + 1, now[j - 1] + 1, was[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) now[j] = Math.min(now[j], old[j - 2] + 1)
        }
        old = was
        was = now
    }
    return was[b.length]
}
/** how much one word is the other: 1 the same, 0 not at all */
export function near(a: string, b: string): number {
    if (a === b) return 1
    const s = stem(a), t = stem(b)
    if (s === t) return 0.97
    // (of three letters only one that is missing counts, not another one: wel, but not cat for car)
    const n = Math.min(s.length, t.length), most = n >= 7 ? 2 : n >= 4 || n === 3 && s.length !== t.length ? 1 : 0
    if (!most) return 0
    const d = apart(s, t, most)
    // (a short word with another first letter is another word: rock, dock)
    return d <= most && (n > 5 || s[0] === t[0]) ? 0.9 - d * 0.08 : 0
}
/** The one that is meant: whose words fit best, and of those the nearest (null: none). `word`: by which word of the text */
export function find(text: string, all: Spot[], from: {x: number, z: number}, to: {x: number, z: number} = from, trace?: Trace): {spot: Spot, word: string} | null {
    const t = tokens(text), seen: (Row & {far: number, spot: Spot, sum: number})[] = []
    let best: {spot: Spot, word: string} | null = null, most = 0.75, far = Infinity
    for (const s of all) {
        let sum = 0, top = 0, word = ''
        const hits: string[] = []
        for (const w of t) { let n = 0; for (const o of s.words) n = Math.max(n, near(w, o)); if (n > top) { top = n; word = w } if (n) hits.push(w); sum += n }
        const d = Math.hypot(s.x - to.x, s.z - to.z)
        if (trace) seen.push({name: s.name, fit: 0, sum, more: `${hits.length ? `"${hits.join(' ')}", ` : ''}${d.toFixed(0)} m away`, far: d, spot: s})
        if (top < 0.75) continue
        if (sum > most + 0.01 || Math.abs(sum - most) <= 0.01 && d < far) { most = Math.max(sum, 0.75); far = d; best = {spot: s, word} }
    }
    if (trace && all.length) {
        const rows = seen.sort((a, b) => b.sum - a.sum || a.far - b.far).slice(0, 4), taken = rows.findIndex(r => r.spot === best?.spot), full = Math.max(1, rows[0].sum)
        trace.add({title: 'Which thing on the land is meant', says: best ? `Each thing's names are compared with "${t.join(' ')}". The best fit is taken; of equals, the nearest.` : `No name on the land fits "${t.join(' ')}".`, rows: rows.map(({name, sum, more}) => ({name, fit: sum / full, more})), taken, code: 'folk/places.ts: find()', data: 'things'})
    }
    return best
}
