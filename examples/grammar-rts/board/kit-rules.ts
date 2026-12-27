import {type Apart, materialWords, type RuleText} from './parts.js'

// ChatGPT's building kit is made by its own code, part of it from grammar rules inside that code. This reads them out
// of it, to say with each piece which rules there are and what is drawn without any.

interface Explain {
    explainRules: (text: string, rules: {rule: string, branch: number}[]) => RuleText[]
    ruleTexts: (text: string) => Map<string, string>
}
let source: Promise<{house: string, others: string[], x: Explain}> | undefined

const read = (url: string) => source ??= (async() => {
    const [code, x] = await Promise.all([fetch(url).then(async r => r.text()), import(/* @vite-ignore */ new URL('../../../generators/dist/lib/grammar/explain.js', import.meta.url).href) as Promise<Explain>])
    // (a grammar file is a string in the bundle, in single quotes)
    const quoted = /var cottage_default = '((?:[^'\\]|\\.)*)'/.exec(code)?.[1] ?? ''
    return {house: quoted.replace(/\\(.)/g, (_, c) => c === 'n' ? '\n' : c), others: [...code.matchAll(/parseGrammarText\(`([^`]*)`\)/g)].map(m => m[1]), x}
})().catch(e => { source = undefined; throw e })

/** Its rules on a kit building and on each of its materials */
export async function kitRules(a: Apart, url: string, family: string) {
    const {house, others, x} = await read(url), code = 'Drawn by the kit\'s code, not by grammar rules.'
    // every variant: which one it took is not known from outside
    const say = (text: string, keep: (rule: string, text: string) => boolean) => x.explainRules(text, [...x.ruleTexts(text)].filter(([r, t]) => keep(r, t)).map(([rule]) => ({rule, branch: -1})))
    for (const p of a.info.parts) p.note = code
    if (family === 'house') {
        a.info.rules = say(house, () => true)
        a.info.note = 'From ChatGPT\'s building kit: these rules lay out its walls, windows and roof; the kit\'s code adds the rest.'
        for (const p of a.info.parts) {
            // (the kit leaves out what the rules make of the plinth, and draws its own)
            const rules = say(house, (_, t) => !/I\("(Plinth|Step)"\)/.test(t) && [...t.matchAll(/Mat\("(\w+)"\)/g)].some(m => materialWords(m[1]) === p.name))
            if (rules.length) Object.assign(p, {rules, note: `The rules that make its ${p.name.toLowerCase()}. The kit's code adds more of it where no rule does.`})
        }
        return
    }
    const root = {mill: 'Drum', tower: 'Drum'}[family] ?? family[0].toUpperCase() + family.slice(1), text = others.find(t => x.ruleTexts(t).has(root))
    a.info.note = text ? 'From ChatGPT\'s building kit: these rules only space it out; the kit\'s code draws what stands there.' : code
    if (!text) return
    // the root's rules and those it calls
    const texts = x.ruleTexts(text), used = new Set<string>(), take = (r: string) => { if (used.has(r) || !texts.has(r)) return; used.add(r); for (const m of texts.get(r)!.matchAll(/\b[A-Z]\w+/g)) take(m[0]) }
    take(root)
    a.info.rules = say(text, r => used.has(r))
}
