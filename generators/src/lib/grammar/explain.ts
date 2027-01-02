/**
 * A grammar's rules in plain words, for people looking at what a rule made: `Split(X) { ~1: Wall | 1.5: Door }` is
 * "Split side to side: the rest is Wall, 1.5 m Door". A reading aid, from the text: what it has no words for it leaves
 * as written, and the rule's own text is always given beside it.
 */
import {plainName, type RuleUse} from './parts.js'

export interface RuleText {
    /** as the grammar has it */
    rule: string
    /** its name for people */
    name: string
    /** what it did, in a sentence (a variant it took each) */
    says: string[]
    /** how many variants it has */
    choices: number
    /** it only hands on to another rule */
    passes: boolean
    /** its lines in the grammar */
    text: string
}

/** Each rule's own lines in a grammar's text, by its name */
export function ruleTexts(text: string): Map<string, string> {
    const out = new Map<string, string>()
    let at = '', lines: string[] = []
    const end = () => { if (at) out.set(at, (out.has(at) ? out.get(at) + '\n' : '') + lines.join('\n')); at = '' }
    for (const line of text.split('\n')) {
        const m = /^([A-Za-z_]\w*)\s*(\([^)]*\))?\s*-->/.exec(line)
        if (m) { end(); at = m[1]; lines = [line.trimEnd()] } else if (at && /^\s+\S/.test(line)) { if (!/^\s*\/\//.test(line)) lines.push(line.trimEnd()) } else end()
    }
    end()
    return out
}

const OPEN = '({[', CLOSE = ')}]'
/** `text` cut at a character, outside of brackets */
function cut(text: string, by: string): string[] {
    const out: string[] = []
    let depth = 0, from = 0
    for (let i = 0; i < text.length; i++) {
        if (OPEN.includes(text[i])) depth++
        else if (CLOSE.includes(text[i])) depth--
        else if (!depth && text[i] === by) { out.push(text.slice(from, i)); from = i + 1 }
    }
    out.push(text.slice(from))
    return out.map(s => s.trim()).filter(Boolean)
}
/** The index after the bracket that closes the one at `i` */
function close(text: string, i: number): number {
    let depth = 0
    for (let k = i; k < text.length; k++) {
        if (OPEN.includes(text[k])) depth++
        else if (CLOSE.includes(text[k]) && !--depth) return k + 1
    }
    return text.length
}

interface Op {name: string, args: string, block?: string}
function opsOf(text: string): Op[] {
    const out: Op[] = []
    for (let i = 0; i < text.length;) {
        if (text[i] === '[') { const e = close(text, i); out.push({name: '[', args: '', block: text.slice(i + 1, e - 1).trim()}); i = e; continue }
        const m = /^[\s,]*([A-Za-z_]\w*)\s*/.exec(text.slice(i))
        if (!m) { i++; continue }
        i += m[0].length
        const op: Op = {name: m[1], args: ''}
        if (text[i] === '(') { const e = close(text, i); op.args = text.slice(i + 1, e - 1).trim(); i = e }
        const b = /^\s*\{/.exec(text.slice(i))
        if (b) { const s = i + b[0].length - 1, e = close(text, s); op.block = text.slice(s + 1, e - 1).trim(); i = e }
        out.push(op)
    }
    return out
}

const AXIS: Record<string, string> = {X: 'side to side', Y: 'bottom to top', Z: 'front to back', x: 'side to side', y: 'bottom to top', z: 'front to back'}

/** The piece generators' shapes in words */
const DRAWN: Record<string, string> = {
    bevel: 'a block with worn edges', planks: 'boards side by side', stones: 'laid stones', tiles: 'rows of tiles', thatch: 'bound thatch', frame: 'a frame of bars', post: 'a post', logs: 'stacked logs', tuft: 'grass blades', hewn: 'a cut stone', turned: 'a turned shape',
}
/** What a registry's pieces are drawn as, for explainRules */
export const drawnAs = (pieces: Record<string, unknown> | undefined) => (id: string): string | undefined => DRAWN[(pieces?.[id] as {gen?: string} | undefined)?.gen ?? '']

/** Rules in words, each by the variant it took (branch -1: not known, all of them with their conditions); `shape` names what a mesh id is drawn as ("laid stones") */
export function explainRules(text: string, rules: readonly RuleUse[], shape: (mesh: string) => string | undefined = () => undefined): RuleText[] {
    const texts = ruleTexts(text), numbers = new Map<string, string>()
    for (const m of text.matchAll(/^const\s+(\w+)\s*=\s*(-?[\d.]+)\s*$/gm)) numbers.set(m[1], m[2])
    const size = (s: string): string => {
        const t = s.trim(), v = numbers.get(t) ?? t
        if (t.startsWith('~')) return 'the rest'
        return !/^-?[\d.]+$/.test(v) ? '' : +v < 0.02 ? 'a thin' : +v < 1 ? `${Math.round(+v * 100)} cm` : `${+(+v).toFixed(2)} m`
    }
    const called = (s: string): string => {
        const ops = opsOf(s)
        if (!ops.length || ops[0].name === 'NIL') return 'a gap'
        return ops.some(o => o.name === 'I' || o.block !== undefined || KNOWN.has(o.name)) ? steps(ops).join(', ') : ops.map(o => plainName(o.name)).join(' and ')
    }
    /** What a group makes, without how it is put there */
    const grouped = (s: string): string => {
        const ops = opsOf(s).filter(o => !FITS.has(o.name))
        return ops.some(o => o.block !== undefined || KNOWN.has(o.name)) ? steps(ops).join(', ') : ops.map(o => plainName(o.name)).join(' and ')
    }
    /** `a: A | b: B` as pairs */
    const pairs = (block: string) => cut(block, '|').map(p => { const [k, ...v] = cut(p, ':'); return v.length ? [k, v.join(':')] : ['', k] })
    const sides = (block: string) => pairs(block).map(([k, v]) => `${plainName(k || 'All').toLowerCase()}: ${called(v)}`).join(', ')
    const KNOWN = new Set(['Split', 'Repeat', 'Comp', 'Roof', 'Scatter', 'Offset', 'Attach', 'Pick', 'Extrude', 'Mat', 'I', 'Size', 'Translate', 'Rotate', 'Taper', 'Label', 'Align', 'Center'])
    const FITS = new Set(['Size', 'Translate', 'Rotate', 'Align', 'Center'])
    const steps = (ops: Op[], self = ''): string[] => {
        const out: string[] = []
        let fitted = false, material = ''
        // (the groups: several parts from one box, each put where it goes)
        const placed = ops.filter(o => o.name === '[').map(o => grouped(o.block!))
        for (const {name, args, block = ''} of ops) {
            if (name === '[') {
                if (placed.length) out.push(`make from the same box: ${placed.splice(0).join(', ')}`)
            } else if (name === 'Split') {
                out.push(`split ${AXIS[args.split(',')[0].trim()] ?? 'it'}: ` + pairs(block).map(([k, v]) => { const c = called(v), s = size(k); return c === 'a gap' ? c : s === 'the rest' ? `the rest ${c}` : s ? `${s} ${c}` : c }).join(', '))
            } else if (name === 'Repeat') {
                const [axis, every] = cut(args, ','), s = size(every ?? '')
                out.push(`repeat ${called(block)} ${AXIS[axis] ?? ''}${s && s !== 'the rest' ? `, about every ${s}` : ', as many as fit'}`)
            } else if (name === 'Comp') out.push(`take its faces, ${sides(block)}`)
            else if (name === 'Roof') out.push(`put a ${plainName(cut(args, ',')[0]).toLowerCase()} roof on it, ${sides(block)}`)
            else if (name === 'Pick') {
                const picks = cut(block, '|').map(v => called(v.replace(/^[^:{(]*:/, ''))), kinds = [...new Set(picks)]
                out.push(kinds.length === 1 ? `pick one of ${picks.length} kinds of ${kinds[0]} by chance` : `pick one by chance: ${kinds.join(', or ')}`)
            } else if (name === 'Scatter') out.push(`scatter ${called(block.replace(/^\w+\s*:/, ''))} over it`)
            else if (name === 'Offset') out.push(`step in from its edges, ${sides(block)}`)
            else if (name === 'Attach') out.push(`put on it: ${called(block.replace(/^\w+\s*:/, ''))}`)
            else if (name === 'Extrude') out.push(size(args) ? `make it ${size(args)} thick` : 'make it solid')
            else if (name === 'Taper') out.push('narrow it to the top')
            else if (name === 'Mat') material = args.replace(/"/g, '')
            else if (name === 'I') {
                const id = args.replace(/"/g, ''), as = shape(id), it = plainName(id).toLowerCase(), stuff = plainName(material || ' ').toLowerCase()
                out.push(`draw ${it === self || it === stuff ? 'it' : it}${as ? ` as ${as}` : ''}${material ? ` in ${stuff}` : ''}`)
            } else if (FITS.has(name)) {
                if (!fitted) out.push('fit it in place')
                fitted = true
            } else if (name === 'Label' || name === 'NIL') continue
            else out.push(`make ${plainName(name)}`)
        }
        return out
    }
    const sentence = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : ''
    const by = new Map<string, number[]>()
    for (const {rule, branch} of rules) if (texts.has(rule)) by.set(rule, [...by.get(rule) ?? [], branch])
    return [...by].map(([rule, branches]) => {
        const lines = texts.get(rule)!, body = lines.split('\n').map(l => l.replace(/\s+\/\/.*$/, '')).join(' ').replace(/^[^>]*?-->/, '')
        const variants = cut(body, '|')
        let passes = true
        const all = branches.includes(-1), says = (all ? variants.map((_, b) => b) : branches).filter(b => variants[b]).map(b => {
            const v = variants[b], w = /^when\s*\(/.test(v), ops = opsOf(w ? v.slice(close(v, v.indexOf('('))).replace(/^\s*:/, '') : v.replace(/^(else\s*:|[\d.]+%)/, ''))
            if (ops.some(o => o.block !== undefined || o.name === 'I' || o.name === 'Extrude')) passes = false
            const what = steps(ops, plainName(rule).toLowerCase()).join(', then ') || 'nothing', c = /^([\d.]+)%/.exec(v)
            // (one it took: its condition is in the rule's own text)
            if (!all || variants.length < 2) return sentence(what)
            return sentence(w ? `if ${v.slice(v.indexOf('(') + 1, close(v, v.indexOf('(')) - 1).trim()}: ${what}` : c ? `${c[1]}% of the time: ${what}` : `otherwise: ${what}`)
        })
        return {rule, name: plainName(rule), says: [...new Set(says)], choices: variants.length, passes, text: lines}
    })
}
