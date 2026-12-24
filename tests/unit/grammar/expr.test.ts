/**
 * The tests of symbios-shape 0.5.0 src/expr.rs (its `#[cfg(test)] mod tests`), ported one to one: the same cases and
 * expected values, for the TypeScript port (generators/src/lib/grammar/expr.ts).
 */
import {describe, expect, test} from 'vitest'
import {
    type EvalCtx, evalExpr, type Expr, exprAsLit, exprEquals, exprShapeEq, exprToString, exprVisitLiteralsMut,
    isShapeError, parseExprStr, Pcg64, ShapeError,
} from '../../../generators/src/lib/grammar/index.js'

function ctxFixture(globals: Map<string, number>, params: [string, number][], rng: Pcg64): EvalCtx {
    return {scope_size: [10, 4, 8], split_i: 2, split_n: 5, depth: 3, params, globals, rng}
}

function evalStr(s: string): number {
    const globals = new Map([['FloorH', 3.2]])
    const params: [string, number][] = [['w', 1.5]]
    const rng = Pcg64.seedFromU64(7)
    return evalExpr(parseExprStr(s), ctxFixture(globals, params, rng))
}

/** The ShapeError `f` throws (a test failure when it throws nothing or something else) */
function errorOf(f: () => unknown): ShapeError {
    try {
        f()
    } catch (e) {
        if (isShapeError(e)) return e
        throw e
    }
    throw new Error('expected a ShapeError')
}

describe('expr.rs tests', () => {
    test('precedence_and_parens', () => {
        expect(evalStr('1 + 2 * 3')).toBe(7)
        expect(evalStr('(1 + 2) * 3')).toBe(9)
        expect(evalStr('10 - 4 - 3')).toBe(3) // left assoc
        expect(evalStr('7 % 4')).toBe(3)
        expect(evalStr('-2 * 3')).toBe(-6)
        expect(evalStr('--2')).toBe(2)
    })

    test('comparisons_and_logic', () => {
        expect(evalStr('3 < 4')).toBe(1)
        expect(evalStr('3 >= 4')).toBe(0)
        expect(evalStr('1 && 0')).toBe(0)
        expect(evalStr('1 || 0')).toBe(1)
        expect(evalStr('!0')).toBe(1)
        expect(evalStr('!3')).toBe(0)
        expect(evalStr('1 + 1 == 2 && 3 > 1')).toBe(1)
    })

    test('chained_comparison_is_rejected', () => {
        expect(errorOf(() => parseExprStr('1 < 2 < 3')).kind).toBe('ParseError')
    })

    test('builtin_vars', () => {
        expect(evalStr('scope.x')).toBe(10)
        expect(evalStr('scope.y + scope.z')).toBe(12)
        expect(evalStr('split.i')).toBe(2)
        expect(evalStr('split.n - 1')).toBe(4)
        expect(evalStr('depth')).toBe(3)
        expect(evalStr('split.i == split.n - 1 - 2')).toBe(1)
    })

    test('named_bindings_param_shadows_global', () => {
        expect(evalStr('FloorH')).toBe(3.2)
        expect(evalStr('w * 2')).toBe(3)
        const globals = new Map([['w', 100]])
        const params: [string, number][] = [['w', 1]]
        const rng = Pcg64.seedFromU64(1)
        expect(evalExpr(parseExprStr('w'), ctxFixture(globals, params, rng))).toBe(1)
    })

    test('unknown_identifier_errors', () => {
        const e = errorOf(() => evalStr('NoSuchThing'))
        expect(e.kind).toBe('UnknownIdentifier')
        expect(e.value).toBe('NoSuchThing')
    })

    test('functions', () => {
        expect(evalStr('floor(3.7)')).toBe(3)
        expect(evalStr('ceil(3.2)')).toBe(4)
        expect(evalStr('abs(-5)')).toBe(5)
        expect(evalStr('sqrt(16)')).toBe(4)
        expect(evalStr('pow(2, 10)')).toBe(1024)
        expect(evalStr('clamp(15, 0, 10)')).toBe(10)
        expect(evalStr('min(3, 4) + max(3, 4)')).toBe(7)
        // Banker's rounding: both 2.5 and 3.5 round to even neighbours
        expect(evalStr('rint(2.5)')).toBe(2)
        expect(evalStr('rint(3.5)')).toBe(4)
    })

    test('function_arity_is_enforced', () => {
        expect(() => parseExprStr('floor()')).toThrow(ShapeError)
        expect(() => parseExprStr('floor(1, 2)')).toThrow(ShapeError)
        expect(() => parseExprStr('pow(2)')).toThrow(ShapeError)
        expect(() => parseExprStr('rand(1, 2, 3)')).toThrow(ShapeError)
        expect(() => parseExprStr('clamp(1, 2)')).toThrow(ShapeError)
    })

    test('rand_is_seed_deterministic_and_in_range', () => {
        const expr = parseExprStr('rand(2, 6)')
        const globals = new Map<string, number>()
        const draw = (seed: number) => evalExpr(expr, ctxFixture(globals, [], Pcg64.seedFromU64(seed)))
        const a = draw(42)
        const b = draw(42)
        const c = draw(43)
        expect(a, 'same seed must reproduce the same value').toBe(b)
        expect(a, 'different seeds should diverge').not.toBe(c)
        expect(a >= 2 && a < 6).toBe(true)
        // A zero-width range is its bound, with no draw
        expect(evalStr('rand(3, 3)')).toBe(3)
    })

    test('short_circuit_skips_rhs_rand_draw', () => {
        // `0 && rand()`: the right side's draw must NOT happen: compare the stream position by a later draw
        const globals = new Map<string, number>()
        const run = (src: string) => {
            const rng = Pcg64.seedFromU64(9)
            evalExpr(parseExprStr(src), ctxFixture(globals, [], rng))
            return rng.randomF64()
        }
        const afterShort = run('0 && rand()')
        const afterNoRand = run('0 * 1')
        const afterDraw = run('1 && rand()')
        expect(afterShort, 'short-circuit must leave the stream untouched').toBe(afterNoRand)
        expect(afterDraw, 'taken RHS must advance the stream').not.toBe(afterNoRand)
    })

    test('error_paths', () => {
        expect(errorOf(() => evalStr('1 / 0')).kind).toBe('ExprEval')
        expect(errorOf(() => evalStr('1 % 0')).kind).toBe('ExprEval')
        expect(errorOf(() => evalStr('sqrt(-1)')).kind).toBe('ExprEval')
        expect(errorOf(() => evalStr('clamp(1, 5, 0)')).kind).toBe('ExprEval')
        expect(errorOf(() => evalStr('rand(6, 2)')).kind).toBe('ExprEval')
        // Overflow to infinity is caught, not propagated
        expect(errorOf(() => evalStr('pow(10, 400)')).kind).toBe('ExprEval')
    })

    test('comments_inside_expressions', () => {
        expect(evalStr('1 + /* two */ 2')).toBe(3)
        expect(evalStr('scope.x /* width */ * 0.5')).toBe(5)
    })

    test('division_is_not_mistaken_for_comments', () => {
        expect(evalStr('10 / 2')).toBe(5)
    })

    test('depth_cap_rejects_paren_bombs', () => {
        const bomb = '('.repeat(200) + '1' + ')'.repeat(200)
        expect(() => parseExprStr(bomb)).toThrow(ShapeError)
    })

    test('node_cap_rejects_huge_expressions', () => {
        const huge = Array.from({length: 400}, () => '1').join(' + ')
        expect(errorOf(() => parseExprStr(huge)).kind).toBe('ParseError')
    })

    test('display_round_trips', () => {
        for (const src of [
            '1 + 2 * 3',
            '(scope.x - 1.5) / split.n',
            'rand(2, 6) + FloorH',
            '!(a && b) || c > 3',
            'clamp(scope.y, 0, pow(2, depth))',
            '-w * -2',
        ]) {
            const e = parseExprStr(src)
            const rendered = exprToString(e)
            const reparsed = parseExprStr(rendered)
            expect(exprEquals(e, reparsed), `round-trip mismatch for ${src}`).toBe(true)
            expect(reparsed).toEqual(e)
        }
    })

    test('shape_eq_ignores_literal_values_only', () => {
        const a = parseExprStr('scope.x * 2 + 1')
        const b = parseExprStr('scope.x * 9 + 7')
        const c = parseExprStr('scope.y * 2 + 1')
        expect(exprShapeEq(a, b)).toBe(true)
        expect(exprShapeEq(a, c)).toBe(false)
    })

    test('visit_literals_mut_reaches_every_leaf', () => {
        // `-4` folds to the literal -4 (the signed value is visible)
        const e = parseExprStr('1 + rand(2, 3) * -4')
        const seen: number[] = []
        exprVisitLiteralsMut(e, v => {
            seen.push(v)
            return v + 10
        })
        seen.sort((x, y) => x - y)
        expect(seen).toEqual([-4, 1, 2, 3])
        const seen2: number[] = []
        exprVisitLiteralsMut(e, v => {
            seen2.push(v)
            return v
        })
        seen2.sort((x, y) => x - y)
        expect(seen2).toEqual([6, 11, 12, 13])
    })

    test('negative_literals_constant_fold', () => {
        expect(parseExprStr('-0.2')).toEqual({Lit: -0.2})
        expect(exprAsLit(parseExprStr('-0.2'))).toBe(-0.2)
        // Only literals fold; other operands keep the node
        const e = parseExprStr('-scope.x')
        expect('Unary' in e && e.Unary[0]).toBe('Neg')
    })

    test('serde_round_trip', () => {
        const e = parseExprStr('clamp(scope.x * w, 0, 10)')
        const json = JSON.stringify(e)
        const back: Expr = JSON.parse(json)
        expect(exprEquals(e, back)).toBe(true)
        expect(back).toEqual(e)
    })
})
