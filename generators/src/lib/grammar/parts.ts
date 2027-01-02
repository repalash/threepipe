/**
 * The parts of a derived model: the rules that made it as a tree of things with names (a house: its well, steps, walls,
 * roof; the roof: its gables, cover, ridge), so that a thing can be taken apart and each part built on its own.
 *
 * A derivation keeps where each terminal came from (Interpreter.traces). Rules that only divide space (a row, a half, a
 * middle) are left out, their parts belonging to what they divide; the same thing made several times is one part with a
 * count, its largest standing for all of them.
 */
import type {ShapeModel, Terminal} from './model.js'
import type {Trace} from './work.js'

/** A rule and which of its variants was taken */
export interface RuleUse {rule: string, branch: number}

export interface GrammarPart {
    /** its place in the tree: `/` the whole, `/roof/gable` */
    path: string
    name: string
    /** how many alike there are in what it is part of */
    count: number
    /** the terminals of the one that stands for them (indices in the model) */
    terminals: number[]
    /** of each of the others alike */
    others: number[][]
    parts: GrammarPart[]
    /** the rules that make it, from its own down to those of its parts (theirs are with them) */
    rules: RuleUse[]
    /** a part that is one shape: its mesh id and material id */
    mesh?: string
    material?: string
}

/** Rules that divide space and are nothing themselves (their names cleaned: `ruleName`) */
const LAYOUT = new RegExp('^(' + [
    'Start', 'Lot', 'Lot (plan|body|flat|ground area)', '(.* )?(plan|site|area|zone|margin|inset|cell|col|cols|column of|row|rows|mid|middle|half|halves|near|far|side|sides|left|right|front|back|slot|gap|flat|face|faces|above|below|inner|outer|upper|lower|part|parts|x|z|y)',
    'Grounds?', 'Works', 'Tiers?', 'Storeys?', 'Storey walls', 'Bays?', 'Core', 'Inside', 'Building', 'House', 'Main', 'Body', 'Middle', 'Site ?[xz]?', 'Lay ?out', 'Rest', 'Level ?\\d*', 'Fill', 'Pick', 'Maybe .*',
    'Tier (low|high|mid|top)', 'Slot [a-z]\\d?', 'Plan .*', 'Place', '(front|back|side) layout', '(front|back|side|mid) (plot|band|strip|edge)', 'Edge', 'Centred', 'Plan', 'Jettied', 'Step \\d ?top', 'Hall pad', '(front|back|left|right|side) top', 'Lot ground area',
].join('|') + ')$', 'i')

/** Plainer words for names many grammars use (after `ruleName`'s cleaning) */
const WORDS: Record<string, string> = {
    'Enc': 'Palisade', 'Enc ashlar': 'Wall stones', 'Enc coping': 'Coping', 'Win': 'Window', 'Cover pick': 'Roof cover', 'Back goods a': 'Goods', 'Back goods b': 'Goods', 'Front enc': 'Front palisade', 'Infill': 'Wall panel', 'Cover': 'Roof cover', 'Slope': 'Roof cover', 'Cover slope': 'Roof cover', 'Thing': 'Goods', 'Slot in': 'Stall', 'Solid': 'Wall surface', 'Slab': 'Wall surface',
    'Panel': 'Wall panel', 'Overlay': 'Timber and openings', 'Dress': 'Timber and openings', 'Face w': 'Wall', 'Lot ground': 'Ground', 'Run': 'Wall run', 'Facing': 'Wall facing', 'Entry': 'Entrance', 'Rack strip': 'Weapon rack', 'Drill l': 'Drill yard',
    'Drill r': 'Practice yard', 'Gate way': 'Gateway', 'Opening': 'Open front', 'Ridge line': 'Ridge and chimney', 'Front feature': 'Yard piece', 'Win frame': 'Window frame', 'Glass': 'Window glass',
}

/** A rule's name as words, all of it: `CChimneyBody_2` → `Chimney body` */
export function plainName(rule: string): string {
    const s = rule.replace(/_\d+$/, '').replace(/^C(?=[A-Z])/, '').replace(/^Win(?=[A-Z])/, 'Window').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    return s[0].toUpperCase() + s.slice(1).toLowerCase()
}

/** A rule's name for people: `CChimneyBody_2` → `Chimney` */
export function ruleName(rule: string): string {
    let s = rule.replace(/_\d+$/, '').replace(/^C(?=[A-Z])/, '')
    for (let last = ''; last !== s;) { last = s; s = s.replace(/(?<=[a-z])(Of|As|Mat|Box|Mass|Base|Body|Run|Spot|Form|Deck|At|To|On|Is|If|Any|Set)$/, '') }
    s = s.replace(/^Win(?=[A-Z])/, 'Window').replace(/(?<=[a-z])(Pick|Layer)$/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    s = s[0].toUpperCase() + s.slice(1).toLowerCase()
    return WORDS[s] ?? s
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function volume(t: Terminal): number {
    const [a, b, c] = t.scope.size.map(v => Math.max(0.03, Math.abs(v)))
    return a * b * c
}

const once = (uses: RuleUse[]) => [...new Map(uses.map(u => [u.rule + ' ' + u.branch, u])).values()]

/** The tree of a model's parts, from where each terminal came (`traces`, in the terminals' order) */
export function modelParts(model: ShapeModel, traces: readonly Trace[], name = 'Building'): GrammarPart {
    interface Node {rule: string, use: RuleUse, kids: Map<Trace, Node>, own: number[]}
    const nodes = new Map<Trace, Node>()
    let top: Node | undefined
    const nodeOf = (t: Trace): Node => {
        let n = nodes.get(t)
        if (n) return n
        nodes.set(t, n = {rule: t.rule, use: {rule: t.rule, branch: t.branch ?? 0}, kids: new Map(), own: []})
        if (t.up) nodeOf(t.up).kids.set(t, n)
        else top = n
        return n
    }
    traces.forEach((t, i) => nodeOf(t).own.push(i))

    const leaf = (i: number, called: string, rule: RuleUse): GrammarPart => {
        const t = model.terminals[i]
        return {path: '', name: called, count: 1, terminals: [i], others: [], parts: [], rules: [rule], mesh: t.mesh_id, ...t.material ? {material: t.material.id} : {}}
    }
    const all = (p: GrammarPart): number[] => p.terminals
    /** a node as the parts it gives to what it is in: itself, or (dividing space only) its own */
    interface Made {parts: GrammarPart[], /** the rules that only divided space on the way to them */ via: RuleUse[]}
    const partsOf = (n: Node): Made => {
        const label = ruleName(n.rule), made = [...n.kids.values()].map(partsOf), inner = [...n.own.map(i => leaf(i, LAYOUT.test(label) ? ruleName(model.terminals[i].mesh_id) : label, n.use)), ...made.flatMap(m => m.parts)], via = once([n.use, ...made.flatMap(m => m.via)])
        if (LAYOUT.test(label) || !inner.length) return {parts: inner, via}
        if (inner.length === 1) return {parts: [{...inner[0], name: label, rules: once([...via, ...inner[0].rules])}], via: []}
        // (a rule that goes on in one of its own name: one thing)
        const same = (p: GrammarPart) => p.name === label && p.parts.length > 0, flat = inner.flatMap(p => same(p) ? p.parts : [p])
        return {parts: [{path: '', name: label, count: 1, terminals: flat.flatMap(all), others: [], parts: flat, rules: once([...via, ...inner.filter(same).flatMap(p => p.rules)])}], via: []}
    }

    /** the same things together, the largest for all; a name used for different things numbered */
    const sorted = (list: GrammarPart[], path: string): GrammarPart[] => {
        const groups = new Map<string, GrammarPart[]>()
        for (const p of list) {
            const key = p.name + '|' + [...new Set(p.terminals.map(i => model.terminals[i].mesh_id + '/' + model.terminals[i].material?.id))].sort().join()
            const g = groups.get(key)
            if (g) g.push(p)
            else groups.set(key, [p])
        }
        const size = (p: GrammarPart) => p.terminals.reduce((s, i) => s + volume(model.terminals[i]), 0), used = new Map<string, number>()
        return [...groups.values()].map(g => {
            g.sort((a, b) => size(b) - size(a))
            const [p, ...others] = g, k = (used.get(p.name) ?? 0) + 1
            used.set(p.name, k)
            const called = k > 1 ? `${p.name} ${k}` : p.name, at = (path === '/' ? '' : path) + '/' + slug(called)
            return {...p, name: called, path: at, count: g.length, others: others.map(o => o.terminals), parts: sorted(p.parts, at)}
        })
    }
    const {parts, via} = top ? partsOf(top) : {parts: [], via: []}
    // (a whole that is one named thing is that thing)
    const one = parts.length === 1 && parts[0].parts.length > 0, inner = one ? parts[0].parts : parts
    return {path: '/', name, count: 1, terminals: model.terminals.map((_, i) => i), others: [], parts: sorted(inner, '/'), rules: one ? once([...via, ...parts[0].rules]) : via}
}

/** The part at a path (undefined: none there) */
export function partAt(root: GrammarPart, path: string): GrammarPart | undefined {
    if (path === '/' || path === '') return root
    for (const p of root.parts) if (path === p.path || path.startsWith(p.path + '/')) return partAt(p, path)
    return root.path === path ? root : undefined
}
