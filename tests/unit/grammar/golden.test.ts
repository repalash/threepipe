/**
 * The TypeScript port of symbios-shape's language (generators/src/lib/grammar) against the Rust engine itself: every
 * input of fixtures/grammar-golden.json (the string literals of upstream's sources and tests, edge cases of every
 * op, statement and expression, the DoS caps, and every prefix of 22 long rules) goes through parseOps, parseRule,
 * parseStatement and parseExprStr, and must give the same AST (serde's JSON) or the same error (variant and message),
 * the same Display, node count and value of the expression, and the same next random draw. The fixtures come from
 * tests/unit/grammar/golden (a Rust crate on symbios-shape 0.5.0; see its README).
 */
import {describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {
    evalExpr, type EvalCtx, exprNodeCount, exprToString, type GrammarRule, isShapeError, parseExprStr, parseOps,
    parseRule, parseStatement, Pcg64, stringifyJson,
} from '../../../generators/src/lib/grammar/index.js'
import {canon} from './canon.js'

interface ErrJson {kind: string, message: string}
type Result = {ok: unknown} | {err: ErrJson}
interface ExprResult {
    ok?: unknown
    err?: ErrJson
    display?: string
    node_count?: number
    eval?: {ok?: number, neg_zero?: boolean, err?: ErrJson, next: number}
}
interface Case {input: string, ops: Result, rule: Result, statement: Result, expr: ExprResult}
interface Golden {cases: Case[], prefixes: {input: string, statement: Result}[]}

const golden: Golden = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/grammar-golden.json'), 'utf8'))

function run(f: () => unknown): Result {
    try {
        return {ok: f()}
    } catch (e) {
        if (!isShapeError(e)) throw e
        return {err: {kind: e.kind, message: e.message}}
    }
}

/** Rust's GrammarRule as the golden program writes it (the struct has no serde derive) */
function ruleJson(r: GrammarRule): unknown {
    return {name: r.name, params: r.params, variants: r.variants}
}

function evalFixture(src: string): ExprResult['eval'] {
    const rng = Pcg64.seedFromU64(7)
    const ctx: EvalCtx = {
        scope_size: [10, 4, 8], split_i: 2, split_n: 5, depth: 3, params: [['w', 1.5]],
        globals: new Map([['FloorH', 3.2]]), rng,
    }
    const r = run(() => evalExpr(parseExprStr(src), ctx))
    const next = rng.randomF64()
    if ('err' in r) return {err: r.err, next}
    const v = r.ok as number
    return {ok: v, neg_zero: v === 0 && Object.is(v, -0), next}
}

function exprResult(src: string): ExprResult {
    const r = run(() => parseExprStr(src))
    if ('err' in r) return {err: r.err}
    const e = r.ok as Parameters<typeof exprToString>[0]
    return {ok: e, display: exprToString(e), node_count: exprNodeCount(e), eval: evalFixture(src)}
}

/** The inputs whose result differs from the golden one, with both results */
function mismatches<T>(items: T[], input: (t: T) => string, expected: (t: T) => unknown, actual: (s: string) => unknown) {
    const out: {input: string, expected: string, actual: string}[] = []
    for (const item of items) {
        const e = canon(expected(item)), a = canon(actual(input(item)))
        if (e !== a) out.push({input: input(item), expected: e, actual: a})
    }
    return out
}

describe('grammar golden (symbios-shape 0.5.0)', () => {
    const cases = golden.cases

    test('the fixture has its cases', () => {
        expect(cases.length).toBe(1400)
        expect(golden.prefixes.length).toBe(1278)
    })

    test('parseOps: the same ops or the same error', () => {
        // (`[ … ]` is threepipe's own syntax, place.test.ts: the one text that opens with a [ is still an error, in other words)
        const ours = cases.filter(c => /^\s*\[/.test(c.input))
        expect(ours.map(c => c.input.trim().slice(0, 6))).toEqual(['[{:>3}'])
        expect(() => parseOps(ours[0].input)).toThrow('Parse error')
        expect(mismatches(cases.filter(c => !ours.includes(c)), c => c.input, c => c.ops, s => run(() => parseOps(s))).slice(0, 10)).toEqual([])
    })

    test('parseRule: the same rule or the same error', () => {
        expect(mismatches(cases, c => c.input, c => c.rule, s => {
            const r = run(() => parseRule(s))
            return 'ok' in r ? {ok: ruleJson(r.ok as GrammarRule)} : r
        }).slice(0, 10)).toEqual([])
    })

    test('parseStatement: the same statement or the same error', () => {
        expect(mismatches(cases, c => c.input, c => c.statement, s => run(() => parseStatement(s))).slice(0, 10)).toEqual([])
    })

    test('parseStatement on every prefix of long rules: the same result', () => {
        expect(mismatches(golden.prefixes, c => c.input, c => c.statement, s => run(() => parseStatement(s))).slice(0, 10)).toEqual([])
    })

    test('parseExprStr: the same AST, Display, node count, value and next draw, or the same error', () => {
        expect(mismatches(cases, c => c.input, c => c.expr, exprResult).slice(0, 10)).toEqual([])
    })

    test('every AST is plain JSON data: no classes, no undefined fields, the same after stringifyJson and JSON.parse', () => {
        let n = 0
        for (const c of cases) {
            for (const f of [() => parseOps(c.input), () => parseStatement(c.input), () => parseExprStr(c.input)]) {
                const r = run(f)
                if (!('ok' in r)) continue
                n++
                expect(JSON.parse(stringifyJson(r.ok)), c.input).toStrictEqual(r.ok)
                const text = stringifyJson(r.ok)
                if (!text.includes('-0.0')) expect(text).toBe(JSON.stringify(r.ok))
            }
        }
        expect(n).toBe(569 + 171 + 436)
        // JSON.stringify would write `Taper(-0)`'s literal as 0
        expect(stringifyJson(parseOps('Taper(-0)'))).toBe('[{"Taper":{"Lit":-0.0}}]')
        expect(JSON.stringify(parseOps('Taper(-0)'))).toBe('[{"Taper":{"Lit":0}}]')
    })

    test('the comparison catches a changed AST, a changed message and a changed sign of zero', () => {
        const extrude = cases.find(c => c.input === 'Extrude(10)')!
        expect(canon(extrude.ops)).toBe(canon({ok: [{Extrude: {Lit: 10}}]}))
        expect(mismatches([extrude], c => c.input, () => ({ok: [{Extrude: {Lit: 11}}]}), s => run(() => parseOps(s)))).toHaveLength(1)
        const bad = cases.find(c => c.input === 'Extrude(0)')!
        expect(bad.ops).toEqual({err: {kind: 'ParseError', message: 'Parse error: Parsing Failure: Error { input: "", code: Verify }'}})
        expect(mismatches([bad], c => c.input, () => ({err: {kind: 'ParseError', message: 'x'}}), s => run(() => parseOps(s)))).toHaveLength(1)
        expect(canon({Lit: -0})).not.toBe(canon({Lit: 0}))
    })

    test('the corpus exercises successes and failures of every entry point', () => {
        const count = (pick: (c: Case) => Result | ExprResult) => {
            const ok = cases.filter(c => 'ok' in pick(c)).length
            return {ok, err: cases.length - ok}
        }
        for (const pick of [(c: Case) => c.ops, (c: Case) => c.rule, (c: Case) => c.statement, (c: Case) => c.expr]) {
            const n = count(pick)
            expect(n.ok).toBeGreaterThan(150)
            expect(n.err).toBeGreaterThan(150)
        }
    })
})
