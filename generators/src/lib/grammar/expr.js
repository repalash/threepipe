// Ported from symbios-shape 0.5.0 src/expr.rs (MIT, TheJanusStream)
//
// The arithmetic and logic expressions of grammar arguments. Every numeric argument (extrusion heights, split sizes,
// scale factors, roof parameters…) takes an expression, evaluated when a shape derives, against its `EvalCtx`: its
// scope extents, split position, depth, rule parameters and grammar attributes. One rule fits every scope it runs on.
//
//     Extrude(rand(8, 14))
//     Split(Y) { FloorH: Ground | ~1: Upper }          // FloorH = const/attr
//     Scale(scope.x * 0.5, 1, 1)
//     when(split.i == 0): CornerBay | else: MidBay
//
// - Floats only. Booleans are CGA-style floats: comparisons give 1 or 0, and anything non-zero is true.
// - Deterministic randomness: `rand(..)` draws from the shape's own random stream, so a seed derives the same model.
//   `&&` and `||` skip their right side (and its draws) when the left side decides.
// - Failures are errors, not NaNs: division by zero, non-finite results, unknown names and bad function domains
//   throw a `ShapeError`.
import { parseError, ShapeError } from './error.js';
import { displayF64, debugStr } from './fmt.js';
import { identifier, spaceOrComment } from './grammar.js';
import { libm } from './math.js';
import { ch, done, error, failure, nomErrToString, tag, verify, double } from './nom.js';
/** The most AST nodes one expression may have (DoS cap), checked after parsing (`exprNodeCount`). */
export const MAX_EXPR_NODES = 512;
/** The deepest nesting of parentheses and operators in one expression: a `((((…))))` bomb fails before it recurses. */
export const MAX_EXPR_DEPTH = 64;
/** `(name, func, min arity, max arity)`, shared by the parser and the evaluator */
const FUNC_TABLE = [
    ['rand', 'Rand', 0, 2],
    ['floor', 'Floor', 1, 1],
    ['ceil', 'Ceil', 1, 1],
    ['rint', 'Rint', 1, 1],
    ['abs', 'Abs', 1, 1],
    ['sqrt', 'Sqrt', 1, 1],
    ['pow', 'Pow', 2, 2],
    ['clamp', 'Clamp', 3, 3],
    ['min', 'Min', 2, 2],
    ['max', 'Max', 2, 2],
];
function funcByName(name) {
    return FUNC_TABLE.find(f => f[0] === name);
}
function funcName(func) {
    return FUNC_TABLE.find(f => f[1] === func)?.[0] ?? '?';
}
/** A literal. */
export function lit(v) {
    return { Lit: v };
}
/** The number of AST nodes, itself included: the `MAX_EXPR_NODES` cap and a cheap complexity measure. */
export function exprNodeCount(e) {
    if ('Lit' in e || 'Var' in e)
        return 1;
    if ('Unary' in e)
        return 1 + exprNodeCount(e.Unary[1]);
    if ('Binary' in e)
        return 1 + exprNodeCount(e.Binary[1]) + exprNodeCount(e.Binary[2]);
    let n = 1;
    for (const a of e.Call[1])
        n += exprNodeCount(a);
    return n;
}
/**
 * The value when the expression is a bare literal, else `undefined`. The parser's range checks apply to bare
 * literals only; anything else is checked when it is evaluated.
 */
export function exprAsLit(e) {
    return 'Lit' in e ? e.Lit : undefined;
}
/** Calls `f` on every literal leaf and stores what it returns there (in place): the genetics mutation hook. */
export function exprVisitLiteralsMut(e, f) {
    if ('Lit' in e)
        e.Lit = f(e.Lit);
    else if ('Var' in e)
        return;
    else if ('Unary' in e)
        exprVisitLiteralsMut(e.Unary[1], f);
    else if ('Binary' in e) {
        exprVisitLiteralsMut(e.Binary[1], f);
        exprVisitLiteralsMut(e.Binary[2], f);
    }
    else
        for (const a of e.Call[1])
            exprVisitLiteralsMut(a, f);
}
function varEquals(a, b) {
    if (typeof a === 'string' || typeof b === 'string')
        return a === b;
    return a.Named === b.Named;
}
/** Rust's `PartialEq` of two expressions (literals compare as f64: `0 == -0`, `NaN != NaN`). */
export function exprEquals(a, b) {
    if ('Lit' in a)
        return 'Lit' in b && a.Lit === b.Lit;
    if ('Var' in a)
        return 'Var' in b && varEquals(a.Var, b.Var);
    if ('Unary' in a)
        return 'Unary' in b && a.Unary[0] === b.Unary[0] && exprEquals(a.Unary[1], b.Unary[1]);
    if ('Binary' in a) {
        return 'Binary' in b && a.Binary[0] === b.Binary[0] && exprEquals(a.Binary[1], b.Binary[1])
            && exprEquals(a.Binary[2], b.Binary[2]);
    }
    if (!('Call' in b) || a.Call[0] !== b.Call[0] || a.Call[1].length !== b.Call[1].length)
        return false;
    return a.Call[1].every((x, i) => exprEquals(x, b.Call[1][i]));
}
/**
 * Structural equality that ignores literal values: two expressions have the same shape when only their `Lit`s
 * differ. Genetics uses it to decide whether two ops can cross over.
 */
export function exprShapeEq(a, b) {
    if ('Lit' in a)
        return 'Lit' in b;
    if ('Var' in a)
        return 'Var' in b && varEquals(a.Var, b.Var);
    if ('Unary' in a)
        return 'Unary' in b && a.Unary[0] === b.Unary[0] && exprShapeEq(a.Unary[1], b.Unary[1]);
    if ('Binary' in a) {
        return 'Binary' in b && a.Binary[0] === b.Binary[0] && exprShapeEq(a.Binary[1], b.Binary[1])
            && exprShapeEq(a.Binary[2], b.Binary[2]);
    }
    if (!('Call' in b) || a.Call[0] !== b.Call[0] || a.Call[1].length !== b.Call[1].length)
        return false;
    return a.Call[1].every((x, i) => exprShapeEq(x, b.Call[1][i]));
}
function boolToF(b) {
    return b ? 1 : 0;
}
/** Rust's `f64::round_ties_even`. */
function roundTiesEven(v) {
    const floor = Math.floor(v);
    const fraction = v - floor; // exact for every double
    const r = fraction < 0.5 ? floor : fraction > 0.5 ? floor + 1 : floor % 2 === 0 ? floor : floor + 1;
    return r === 0 && (v < 0 || Object.is(v, -0)) ? -0 : r;
}
/** Rust's `f64::clamp` (bounds already checked). */
function clampF64(v, lo, hi) {
    let x = v;
    if (x < lo)
        x = lo;
    if (x > hi)
        x = hi;
    return x;
}
/** Rust's `f64::min` for non-NaN values (−0 is below +0, as Rust's `minnum` gives on aarch64 and in the golden). */
function minF64(a, b) {
    return Math.min(a, b);
}
/** Rust's `f64::max` for non-NaN values. */
function maxF64(a, b) {
    return Math.max(a, b);
}
/** Evaluates an expression; a non-finite result anywhere is an error, so scope math stays finite. */
export function evalExpr(e, ctx) {
    const v = evalInner(e, ctx);
    if (!Number.isFinite(v)) {
        throw new ShapeError('ExprEval', `expression produced a non-finite value: ${exprToString(e)}`);
    }
    return v;
}
function evalInner(e, ctx) {
    if ('Lit' in e)
        return e.Lit;
    if ('Var' in e) {
        const v = e.Var;
        switch (v) {
            case 'ScopeX': return ctx.scope_size[0];
            case 'ScopeY': return ctx.scope_size[1];
            case 'ScopeZ': return ctx.scope_size[2];
            case 'SplitI': return ctx.split_i;
            case 'SplitN': return ctx.split_n;
            case 'Depth': return ctx.depth;
        }
        const name = v.Named;
        for (let i = ctx.params.length - 1; i >= 0; i--) {
            if (ctx.params[i][0] === name)
                return ctx.params[i][1];
        }
        const g = ctx.globals.get(name);
        if (g !== undefined)
            return g;
        throw new ShapeError('UnknownIdentifier', name);
    }
    if ('Unary' in e) {
        const [op, a] = e.Unary;
        const v = evalExpr(a, ctx);
        return op === 'Neg' ? -v : v === 0 ? 1 : 0;
    }
    if ('Binary' in e) {
        const [op, a, b] = e.Binary;
        // Short-circuit logicals first: the right side must not evaluate (nor draw) when the left side decides
        if (op === 'And') {
            const l = evalExpr(a, ctx);
            if (l === 0)
                return 0;
            return evalExpr(b, ctx) !== 0 ? 1 : 0;
        }
        if (op === 'Or') {
            const l = evalExpr(a, ctx);
            if (l !== 0)
                return 1;
            return evalExpr(b, ctx) !== 0 ? 1 : 0;
        }
        const l = evalExpr(a, ctx);
        const r = evalExpr(b, ctx);
        switch (op) {
            case 'Add': return l + r;
            case 'Sub': return l - r;
            case 'Mul': return l * r;
            case 'Div':
                if (r === 0)
                    throw new ShapeError('ExprEval', `division by zero: ${exprToString(e)}`);
                return l / r;
            case 'Rem':
                if (r === 0)
                    throw new ShapeError('ExprEval', `remainder by zero: ${exprToString(e)}`);
                return l % r;
            case 'Eq': return boolToF(l === r);
            case 'Ne': return boolToF(l !== r);
            case 'Lt': return boolToF(l < r);
            case 'Le': return boolToF(l <= r);
            case 'Gt': return boolToF(l > r);
            case 'Ge': return boolToF(l >= r);
        }
    }
    const [func, args] = e.Call;
    switch (func) {
        case 'Rand': {
            // Arity fixed at parse time: 0, 1 or 2 arguments
            let lo, hi;
            if (args.length === 0)
                [lo, hi] = [0, 1];
            else if (args.length === 1)
                [lo, hi] = [0, evalExpr(args[0], ctx)];
            else {
                lo = evalExpr(args[0], ctx);
                hi = evalExpr(args[1], ctx);
            }
            if (lo > hi) {
                throw new ShapeError('ExprEval', `rand range is inverted (${displayF64(lo)} > ${displayF64(hi)}): ${exprToString(e)}`);
            }
            return lo === hi ? lo : ctx.rng.randomF64() * (hi - lo) + lo;
        }
        case 'Floor': return Math.floor(evalExpr(args[0], ctx));
        case 'Ceil': return Math.ceil(evalExpr(args[0], ctx));
        case 'Rint': return roundTiesEven(evalExpr(args[0], ctx));
        case 'Abs': return Math.abs(evalExpr(args[0], ctx));
        case 'Sqrt': {
            const v = evalExpr(args[0], ctx);
            if (v < 0)
                throw new ShapeError('ExprEval', `sqrt of negative value ${displayF64(v)}: ${exprToString(e)}`);
            return Math.sqrt(v);
        }
        case 'Pow': {
            const base = evalExpr(args[0], ctx);
            return libm.pow(base, evalExpr(args[1], ctx));
        }
        case 'Clamp': {
            const v = evalExpr(args[0], ctx);
            const lo = evalExpr(args[1], ctx);
            const hi = evalExpr(args[2], ctx);
            if (lo > hi) {
                throw new ShapeError('ExprEval', `clamp bounds are inverted (${displayF64(lo)} > ${displayF64(hi)}): ${exprToString(e)}`);
            }
            return clampF64(v, lo, hi);
        }
        case 'Min': {
            const a = evalExpr(args[0], ctx);
            return minF64(a, evalExpr(args[1], ctx));
        }
        case 'Max': {
            const a = evalExpr(args[0], ctx);
            return maxF64(a, evalExpr(args[1], ctx));
        }
    }
}
// ── Display (diagnostics and round-trip tests) ───────────────────────────────
function varToString(v) {
    switch (v) {
        case 'ScopeX': return 'scope.x';
        case 'ScopeY': return 'scope.y';
        case 'ScopeZ': return 'scope.z';
        case 'SplitI': return 'split.i';
        case 'SplitN': return 'split.n';
        case 'Depth': return 'depth';
    }
    return v.Named;
}
const BIN_SYMBOLS = {
    Add: '+', Sub: '-', Mul: '*', Div: '/', Rem: '%', Eq: '==', Ne: '!=', Lt: '<', Le: '<=', Gt: '>', Ge: '>=',
    And: '&&', Or: '||',
};
/**
 * The expression as text (Rust's `Display`), with parentheses around every compound node: unambiguous, so
 * `parseExprStr(exprToString(e))` gives `e` back.
 */
export function exprToString(e) {
    if ('Lit' in e)
        return displayF64(e.Lit);
    if ('Var' in e)
        return varToString(e.Var);
    if ('Unary' in e)
        return `(${e.Unary[0] === 'Neg' ? '-' : '!'}${exprToString(e.Unary[1])})`;
    if ('Binary' in e)
        return `(${exprToString(e.Binary[1])} ${BIN_SYMBOLS[e.Binary[0]]} ${exprToString(e.Binary[2])})`;
    return `${funcName(e.Call[0])}(${e.Call[1].map(exprToString).join(', ')})`;
}
// ── Parser ───────────────────────────────────────────────────────────────────
//
// Precedence (loosest → tightest):
//   or  :=  and ( "||" and )*
//   and :=  cmp ( "&&" cmp )*
//   cmp :=  add ( ("==" | "!=" | "<=" | ">=" | "<" | ">") add )?   — single, non-associative
//   add :=  mul ( ("+" | "-") mul )*
//   mul :=  una ( ("*" | "/" | "%") una )*
//   una :=  "-" una | "!" una | atom
//   atom := number | call | var | "(" or ")"
//
// A comparison chain (`a < b < c`) is rejected: the second `<` is left unconsumed and surfaces as trailing input
// where the expression is used.
function ews(inner) {
    return input => {
        const a = spaceOrComment(input);
        if (!a.ok)
            return a;
        const r = inner(a.rest);
        if (!r.ok)
            return r;
        const b = spaceOrComment(r.rest);
        return b.ok ? done(b.rest, r.value) : b;
    };
}
/** A float literal that does NOT take a sign: unary minus is `parseUnary`'s, so `3 - 2` is a subtraction. */
function unsignedDouble(input) {
    if (input.startsWith('-') || input.startsWith('+'))
        return error(input, 'Digit');
    return verify(double, x => Number.isFinite(x))(input);
}
const ewsOpenParen = ews(ch('('));
const ewsCloseParen = ews(ch(')'));
const ewsComma = ews(ch(','));
const ewsMinus = ews(ch('-'));
const ewsNot = ews(ch('!'));
const ewsUnsignedDouble = ews(unsignedDouble);
const ewsIdentifier = ews(identifier);
const ewsAndAnd = ews(tag('&&'));
const ewsOrOr = ews(tag('||'));
const MUL_OPS = [[ews(ch('*')), 'Mul'], [ews(ch('/')), 'Div'], [ews(ch('%')), 'Rem']];
const ADD_OPS = [[ews(ch('+')), 'Add'], [ews(ch('-')), 'Sub']];
const CMP_OPS = [
    [ews(tag('==')), 'Eq'], [ews(tag('!=')), 'Ne'], [ews(tag('<=')), 'Le'], [ews(tag('>=')), 'Ge'],
    [ews(tag('<')), 'Lt'], [ews(tag('>')), 'Gt'],
];
function depthGuard(input, depth) {
    return depth > MAX_EXPR_DEPTH ? failure(input, 'TooLarge') : done(input, undefined);
}
function parseAtom(input, depth) {
    const g = depthGuard(input, depth);
    if (!g.ok)
        return g;
    // A parenthesised sub-expression
    const open = ewsOpenParen(input);
    if (open.ok) {
        const e = parseOr(open.rest, depth + 1);
        if (!e.ok)
            return e;
        const close = ewsCloseParen(e.rest);
        if (!close.ok)
            return close;
        return done(close.rest, e.value);
    }
    // A number (its sign is parseUnary's)
    const num = ewsUnsignedDouble(input);
    if (num.ok)
        return done(num.rest, { Lit: num.value });
    // `scope.x` / `split.i` / `depth` / a call / a named binding
    const id = ewsIdentifier(input);
    if (!id.ok)
        return id;
    const name = id.value;
    const rest = id.rest;
    if (name === 'scope' || name === 'split') {
        const dot = ch('.')(rest);
        if (!dot.ok)
            return dot;
        const field = identifier(dot.rest);
        if (!field.ok)
            return field;
        const v = name === 'scope'
            ? field.value === 'x' ? 'ScopeX' : field.value === 'y' ? 'ScopeY' : field.value === 'z' ? 'ScopeZ' : undefined
            : field.value === 'i' ? 'SplitI' : field.value === 'n' ? 'SplitN' : undefined;
        if (v === undefined)
            return failure(field.rest, 'Tag');
        return done(field.rest, { Var: v });
    }
    if (name === 'depth')
        return done(rest, { Var: 'Depth' });
    // A function call when a builtin name is followed by `(`
    const func = funcByName(name);
    const callOpen = func ? ewsOpenParen(rest) : undefined;
    if (func && callOpen?.ok) {
        const [, f, minAr, maxAr] = func;
        let rem = callOpen.rest;
        const args = [];
        const empty = ewsCloseParen(rem);
        if (empty.ok)
            rem = empty.rest;
        else {
            for (;;) {
                const arg = parseOr(rem, depth + 1);
                if (!arg.ok)
                    return arg;
                args.push(arg.value);
                if (args.length > maxAr)
                    return failure(arg.rest, 'TooLarge');
                const comma = ewsComma(arg.rest);
                if (comma.ok) {
                    rem = comma.rest;
                    continue;
                }
                const close = ewsCloseParen(arg.rest);
                if (!close.ok)
                    return close;
                rem = close.rest;
                break;
            }
        }
        if (args.length < minAr || args.length > maxAr)
            return failure(rem, 'Verify');
        return done(rem, { Call: [f, args] });
    }
    return done(rest, { Var: { Named: name } });
}
function parseUnary(input, depth) {
    const g = depthGuard(input, depth);
    if (!g.ok)
        return g;
    const minus = ewsMinus(input);
    if (minus.ok) {
        const e = parseUnary(minus.rest, depth + 1);
        if (!e.ok)
            return e;
        // Negated literals fold, so `-0.2` IS a literal: parse-time range checks and genetics see the signed value
        if ('Lit' in e.value)
            return done(e.rest, { Lit: -e.value.Lit });
        return done(e.rest, { Unary: ['Neg', e.value] });
    }
    const not = ewsNot(input);
    if (not.ok) {
        // At this position no operator can start, so a `!=` here is a parse error downstream
        const e = parseUnary(not.rest, depth + 1);
        if (!e.ok)
            return e;
        return done(e.rest, { Unary: ['Not', e.value] });
    }
    return parseAtom(input, depth);
}
function parseMul(input, depth) {
    const first = parseUnary(input, depth);
    if (!first.ok)
        return first;
    let rest = first.rest;
    let acc = first.value;
    for (;;) {
        let matched;
        for (const [p, op] of MUL_OPS) {
            const r = p(rest);
            if (!r.ok)
                continue;
            // `//` and `/*` are comments, not division: well-formed comments are already consumed, so a raw `/`
            // followed by `/` or `*` here is a malformed comment, and the expression stops
            if (op === 'Div' && (r.rest.startsWith('/') || r.rest.startsWith('*')))
                break;
            matched = [r.rest, op];
            break;
        }
        if (!matched)
            break;
        const rhs = parseUnary(matched[0], depth + 1);
        if (!rhs.ok)
            return rhs;
        acc = { Binary: [matched[1], acc, rhs.value] };
        rest = rhs.rest;
    }
    return done(rest, acc);
}
function parseAdd(input, depth) {
    const first = parseMul(input, depth);
    if (!first.ok)
        return first;
    let rest = first.rest;
    let acc = first.value;
    for (;;) {
        let matched;
        for (const [p, op] of ADD_OPS) {
            const r = p(rest);
            if (!r.ok)
                continue;
            // `-->` is the rule arrow, never a subtraction
            if (op === 'Sub' && (r.rest.startsWith('-') || r.rest.startsWith('>')))
                break;
            matched = [r.rest, op];
            break;
        }
        if (!matched)
            break;
        const rhs = parseMul(matched[0], depth + 1);
        if (!rhs.ok)
            return rhs;
        acc = { Binary: [matched[1], acc, rhs.value] };
        rest = rhs.rest;
    }
    return done(rest, acc);
}
function parseCmp(input, depth) {
    const lhs = parseAdd(input, depth);
    if (!lhs.ok)
        return lhs;
    // A single optional comparison: non-associative by design
    for (const [p, op] of CMP_OPS) {
        const r = p(lhs.rest);
        if (r.ok) {
            const rhs = parseAdd(r.rest, depth + 1);
            if (!rhs.ok)
                return rhs;
            return done(rhs.rest, { Binary: [op, lhs.value, rhs.value] });
        }
    }
    return lhs;
}
function parseAnd(input, depth) {
    const first = parseCmp(input, depth);
    if (!first.ok)
        return first;
    let rest = first.rest;
    let acc = first.value;
    for (let r = ewsAndAnd(rest); r.ok; r = ewsAndAnd(rest)) {
        const rhs = parseCmp(r.rest, depth + 1);
        if (!rhs.ok)
            return rhs;
        acc = { Binary: ['And', acc, rhs.value] };
        rest = rhs.rest;
    }
    return done(rest, acc);
}
function parseOr(input, depth) {
    const first = parseAnd(input, depth);
    if (!first.ok)
        return first;
    let rest = first.rest;
    let acc = first.value;
    for (let r = ewsOrOr(rest); r.ok; r = ewsOrOr(rest)) {
        const rhs = parseAnd(r.rest, depth + 1);
        if (!rhs.ok)
            return rhs;
        acc = { Binary: ['Or', acc, rhs.value] };
        rest = rhs.rest;
    }
    return done(rest, acc);
}
/** The nom-style entry point: one expression, leaving the input after it. Enforces `MAX_EXPR_NODES`. */
export function parseExpr(input) {
    const r = parseOr(input, 0);
    if (!r.ok)
        return r;
    if (exprNodeCount(r.value) > MAX_EXPR_NODES)
        return failure(input, 'TooLarge');
    return r;
}
/** Parses a whole string as one expression; throws a `ParseError` `ShapeError` otherwise. */
export function parseExprStr(input) {
    const r = parseExpr(input);
    if (!r.ok)
        throw parseError(nomErrToString(r));
    const s = spaceOrComment(r.rest);
    if (!s.ok)
        throw parseError(nomErrToString(s));
    if (s.rest.length !== 0)
        throw parseError(`trailing input after expression: ${debugStr(s.rest)}`);
    return r.value;
}
