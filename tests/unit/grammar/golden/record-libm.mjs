// Writes libm-inputs.json next to this file: every input the TypeScript port passes to sin, cos, tan, atan and pow
// while it derives the cases of ../fixtures/derive-cases.json. The golden crate's `libm` mode gives glibc's results
// for them (../fixtures/libm-glibc.json), which the derive test plugs in to compare models bit for bit.
// The run uses glibc's results already in ../fixtures/libm-glibc.json (glibc's values lead to other inputs), so run it
// and the `libm` mode in turn until the counts stop changing.
// Usage (after `npm run build:generators`): node record-libm.mjs
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

const here = import.meta.dirname
const g = await import(join(here, '../../../../generators/dist/lib/grammar/index.js'))
const bits = x => {
    const b = new DataView(new ArrayBuffer(8))
    b.setFloat64(0, x)
    return b.getBigUint64(0).toString(16).padStart(16, '0')
}
const fromBits = h => {
    const b = new DataView(new ArrayBuffer(8))
    b.setBigUint64(0, BigInt('0x' + h))
    return b.getFloat64(0)
}
let known = {}
try {
    known = JSON.parse(readFileSync(join(here, '../fixtures/libm-glibc.json'), 'utf8'))
} catch {
    // the first run
}
const seen = {sin: new Set(), cos: new Set(), tan: new Set(), atan: new Set(), pow: new Set()}
for (const name of ['sin', 'cos', 'tan', 'atan']) {
    const f = g.libm[name]
    g.libm[name] = x => {
        seen[name].add(bits(x))
        const h = known[name]?.[bits(x)]
        return h === undefined ? f(x) : fromBits(h)
    }
}
const pow = g.libm.pow
g.libm.pow = (a, b) => (seen.pow.add(bits(a) + ' ' + bits(b)), pow(a, b))
const cases = JSON.parse(readFileSync(join(here, '../fixtures/derive-cases.json'), 'utf8'))
for (const c of cases) {
    const interp = new g.Interpreter()
    try {
        for (const s of c.setup) {
            if (s.stmt) interp.addStatement(g.parseStatement(s.stmt))
            else if (s.rule) interp.addGrammarRule(g.parseRule(s.rule))
            else if (s.ops) interp.addRule(s.ops[0], g.parseOps(s.ops[1]))
            else if (s.weighted) interp.addWeightedRules(s.weighted[0], s.weighted[1].map(([w, o]) => [w, g.parseOps(o)]))
            else if (s.def) interp.addRuleDef(s.def[0], s.def[1], s.def[2].map(([w, o]) => [w, g.parseOps(o)]))
            else if (s.ast) interp.addRule(s.ast[0], structuredClone(s.ast[1]))
            else interp.addWeightedRules(s.weighted_ast[0], structuredClone(s.weighted_ast[1]))
        }
        for (const [k, v] of c.attrs ?? []) interp.setAttr(k, v)
        if (c.style) interp.setStyle(c.style)
    } catch {
        continue
    }
    if (c.max_depth !== undefined) interp.max_depth = c.max_depth
    if (c.max_terminals !== undefined) interp.max_terminals = c.max_terminals
    for (const s of c.scopes) {
        for (const seed of c.seeds) {
            if (seed !== null) interp.seed = seed
            try {
                interp.derive(s, c.root)
            } catch {
                // errors are compared by the test
            }
        }
    }
}
const out = Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, [...v].sort()]))
writeFileSync(join(here, 'libm-inputs.json'), JSON.stringify(out))
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.length}`).join(', '))
