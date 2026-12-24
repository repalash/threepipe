/**
 * The interpreter of the symbios-shape port against the Rust engine: every grammar of fixtures/derive-cases.json
 * (upstream's README, example, bench and text tests, bevy_symbios_shape's three examples, and hand-written cases of
 * every op, roof type and parameter, occlusion test, limit and error) derives on each of its scopes and seeds, and
 * must give the same ShapeModel (serde's JSON, compared exactly, -0 included), the same error (variant and message),
 * or the same panic message. fixtures/derive-golden.json.gz is the Rust output (tests/unit/grammar/golden).
 */
import {describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {
    Interpreter, isShapeError, libm, parseOps, parseRule, parseStatement, type RuleDef, type Scope, type ShapeModel,
    type ShapeOp,
} from '../../../generators/src/lib/grammar/index.js'
import {canon} from './canon.js'

type Setup = {stmt: string} | {rule: string} | {ops: [string, string]} | {weighted: [string, [number, string][]]}
    | {def: [string, string[], [number, string][]]} | {ast: [string, ShapeOp[]]} | {weighted_ast: [string, [number, ShapeOp[]][]]}
interface DeriveCase {
    name: string
    setup: Setup[]
    root: string
    scopes: Scope[]
    /** `null`: the interpreter's seed is left as it is (the default 0 when first) */
    seeds: (number | null)[]
    attrs?: [string, number][]
    style?: string | null
    max_depth?: number
    max_terminals?: number
}
interface ErrJson {kind: string, message: string}
type Result = {model: ShapeModel} | {err: ErrJson} | {panic: string}
type Golden = ({name: string, setup_err: ErrJson} | {name: string, rules: Record<string, RuleDef>, results: Result[]})[]

const dir = join(import.meta.dirname, 'fixtures')
const cases: DeriveCase[] = JSON.parse(readFileSync(join(dir, 'derive-cases.json'), 'utf8'))
const golden: Golden = JSON.parse(gunzipSync(readFileSync(join(dir, 'derive-golden.json.gz'))).toString('utf8'))

function build(c: DeriveCase): Interpreter {
    const interp = new Interpreter()
    for (const step of c.setup) {
        if ('stmt' in step) interp.addStatement(parseStatement(step.stmt))
        else if ('rule' in step) interp.addGrammarRule(parseRule(step.rule))
        else if ('ops' in step) interp.addRule(step.ops[0], parseOps(step.ops[1]))
        else if ('weighted' in step) interp.addWeightedRules(step.weighted[0], step.weighted[1].map(([w, ops]) => [w, parseOps(ops)]))
        else if ('def' in step) interp.addRuleDef(step.def[0], step.def[1], step.def[2].map(([w, ops]) => [w, parseOps(ops)]))
        else if ('ast' in step) interp.addRule(step.ast[0], structuredClone(step.ast[1]))
        else interp.addWeightedRules(step.weighted_ast[0], structuredClone(step.weighted_ast[1]))
    }
    for (const [k, v] of c.attrs ?? []) interp.setAttr(k, v)
    if (c.style !== undefined && c.style !== null) interp.setStyle(c.style)
    if (c.max_depth !== undefined) interp.max_depth = c.max_depth
    if (c.max_terminals !== undefined) interp.max_terminals = c.max_terminals
    return interp
}

function run(f: () => ShapeModel): Result {
    try {
        return {model: f()}
    } catch (e) {
        if (isShapeError(e)) return {err: {kind: e.kind, message: e.message}}
        if (e instanceof Error) return {panic: e.message}
        throw e
    }
}

/**
 * The largest |a − b| over the numbers of two values of the same shape, and where; undefined when shapes differ.
 * A scope's `rotation` quaternion q is compared with the nearer of q and −q (the same rotation), and `flips` counts
 * the rotations that matched only as −q.
 */
function numericDiff(a: unknown, b: unknown, at = ''): {max: number, at: string, flips: number} | undefined {
    if (typeof a === 'number' && typeof b === 'number') return {max: Object.is(a, b) ? 0 : Math.abs(a - b) || 0, at, flips: 0}
    if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) return undefined
        let best = {max: 0, at: '', flips: 0}
        for (let i = 0; i < a.length; i++) {
            const d = numericDiff(a[i], b[i], `${at}[${i}]`)
            if (!d) return undefined
            best = d.max > best.max ? {...d, flips: best.flips + d.flips} : {...best, flips: best.flips + d.flips}
        }
        return best
    }
    if (a && b && typeof a === 'object' && typeof b === 'object') {
        const ka = Object.keys(a).sort(), kb = Object.keys(b).sort()
        if (ka.join() !== kb.join()) return undefined
        let best = {max: 0, at: '', flips: 0}
        for (const k of ka) {
            const va = (a as Record<string, unknown>)[k], vb = (b as Record<string, unknown>)[k]
            let d = numericDiff(va, vb, `${at}.${k}`)
            if (d && k === 'rotation' && Array.isArray(va) && va.length === 4) {
                const neg = numericDiff(va.map(v => -v), vb, `${at}.${k}`)
                if (neg && neg.max < d.max) d = {...neg, flips: 1}
            }
            if (!d) return undefined
            best = d.max > best.max ? {...d, flips: best.flips + d.flips} : {...best, flips: best.flips + d.flips}
        }
        return best
    }
    return a === b ? {max: 0, at, flips: 0} : undefined
}

interface Outcome {name: string, run: number, kind: 'same' | 'float' | 'different', detail?: string, max?: number, flips?: number}

function compareAll(): Outcome[] {
    const out: Outcome[] = []
    expect(golden.length).toBe(cases.length)
    for (let ci = 0; ci < cases.length; ci++) {
        const c = cases[ci], g = golden[ci]
        expect(g.name).toBe(c.name)
        let interp: Interpreter
        try {
            interp = build(c)
        } catch (e) {
            const err = isShapeError(e) ? {kind: e.kind, message: e.message} : {kind: 'panic', message: String(e)}
            const same = 'setup_err' in g && canon(g.setup_err) === canon(err)
            out.push({name: c.name, run: -1, kind: same ? 'same' : 'different', detail: `setup: ${canon(err)} vs ${canon(g)}`.slice(0, 400)})
            continue
        }
        if (!('results' in g)) {
            out.push({name: c.name, run: -1, kind: 'different', detail: 'setup succeeded, Rust failed: ' + canon(g.setup_err)})
            continue
        }
        // The registered rule table (serde's RuleDef), as Rust has it after the setup
        const rules = Object.fromEntries(interp.rules())
        if (canon(rules) !== canon(g.rules)) out.push({name: c.name, run: -2, kind: 'different', detail: 'rules: ' + canon(rules).slice(0, 300)})
        let i = 0
        for (const s of c.scopes) {
            for (const seed of c.seeds) {
                if (seed !== null) interp.seed = seed
                const actual = run(() => interp.derive(s, c.root))
                const expected = g.results[i]
                if (canon(actual) === canon(expected)) out.push({name: c.name, run: i, kind: 'same'})
                else {
                    const d = numericDiff(JSON.parse(canon(actual)), JSON.parse(canon(expected)))
                    if (d) out.push({name: c.name, run: i, kind: 'float', max: d.max, detail: d.at, flips: d.flips})
                    else out.push({name: c.name, run: i, kind: 'different', detail: `${canon(actual).slice(0, 300)}\nvs\n${canon(expected).slice(0, 300)}`})
                }
                i++
            }
        }
    }
    return out
}

/** glibc's results for the inputs the corpus passes to the transcendental functions (hex f64 bits) */
const glibc: Record<'sin' | 'cos' | 'tan' | 'atan' | 'pow', Record<string, string>> =
    JSON.parse(readFileSync(join(dir, 'libm-glibc.json'), 'utf8'))

function bits(x: number): string {
    const v = new DataView(new ArrayBuffer(8))
    v.setFloat64(0, x)
    return v.getBigUint64(0).toString(16).padStart(16, '0')
}

function fromBits(h: string): number {
    const v = new DataView(new ArrayBuffer(8))
    v.setBigUint64(0, BigInt('0x' + h))
    return v.getFloat64(0)
}

/** Runs `f` with the engine's `libm` giving glibc's results (a missing input fails the test) */
function withGlibc<T>(f: () => T): T {
    const saved = {...libm}
    const table = (name: 'sin' | 'cos' | 'tan' | 'atan') => (x: number) => {
        const h = glibc[name][bits(x)]
        if (h === undefined) throw new Error(`no glibc ${name}(${x}): run golden/record-libm.mjs`)
        return fromBits(h)
    }
    libm.sin = table('sin')
    libm.cos = table('cos')
    libm.tan = table('tan')
    libm.atan = table('atan')
    try {
        return f()
    } finally {
        Object.assign(libm, saved)
    }
}

const derivations = cases.reduce((n, c, i) => n + ('results' in golden[i] ? c.scopes.length * c.seeds.length : 1), 0)

describe('derive golden (symbios-shape 0.5.0 Interpreter::derive)', () => {
    test('the corpus: 729 cases, 2125 derivations, models and errors', () => {
        expect(cases.length).toBe(729)
        expect(cases.reduce((n, c) => n + c.scopes.length * c.seeds.length, 0)).toBe(2125)
        const results = golden.flatMap(g => 'results' in g ? g.results : [])
        const models = results.filter(r => 'model' in r) as {model: ShapeModel}[]
        expect(models.length).toBe(1909)
        expect(results.filter(r => 'err' in r).length).toBe(207)
        expect(results.filter(r => 'panic' in r).length).toBe(3)
        expect(golden.filter(g => 'setup_err' in g).length).toBe(6)
        expect(models.reduce((n, r) => n + r.model.terminals.length, 0)).toBeGreaterThan(20000)
    })

    test('with glibc sin, cos, tan and atan: every derivation gives exactly the Rust model, error or panic', () => {
        const outcomes = withGlibc(compareAll)
        expect(outcomes.length).toBe(derivations)
        expect(outcomes.filter(o => o.kind !== 'same').slice(0, 5)).toEqual([])
    })

    test('with the JavaScript Math: the same, but for 1-ulp libm differences in roof coordinates (at most 8.9e-16)', () => {
        // V8's sin/cos/tan/atan differ from glibc's in the last bit for a few percent of inputs: those, and only
        // those (the test above), move numbers derived from them by an ulp or two. Measured: 54 of 2125 derivations,
        // the largest difference 8.9e-16 (a roof panel's size). In two of them (Hip fascia at 5° and 27°) a side
        // wall's matrix has m22 exactly 0 with one libm and not the other, so `quatFromRotationAxes` takes its other
        // branch and gives −q for the same rotation: those count as flips, not as differences
        const outcomes = compareAll()
        expect(outcomes.length).toBe(derivations)
        expect(outcomes.filter(o => o.kind === 'different').slice(0, 5)).toEqual([])
        const floats = outcomes.filter(o => o.kind === 'float')
        const max = Math.max(...floats.map(o => o.max!))
        expect(floats.length).toBe(54)
        expect(max).toBe(8.881784197001252e-16)
        expect(floats.filter(o => o.flips! > 0).map(o => o.name)).toEqual(['edge roof fascia pitch 5', 'edge roof fascia pitch 27'])
    })
})
