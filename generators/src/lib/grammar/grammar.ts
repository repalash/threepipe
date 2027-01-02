// Ported from symbios-shape 0.5.0 src/grammar.rs (MIT, TheJanusStream)
//
// The parser of CGA shape grammar text: a rule body is a sequence of operations,
//
//     Extrude(10)
//     Split(Y) { ~1: Floor | ~1: Floor | 2: Roof }
//     Comp(Faces) { Top: Roof | Side: Facade | Bottom: Foundation }
//     I("Window")
//     Mat("Brick")
//
// and stochastic rules use `weight%`: `Facade --> 70% BrickWall | 30% GlassCurtain`.
// The parser is a port of the Rust nom parser, combinator by combinator, so it accepts the same text, builds the
// same AST and fails with the same messages (nom's error positions and codes included).

import {parseError, ShapeError} from './error.js'
import {type Expr, evalExpr, exprAsLit, lit, MAX_EXPR_NODES, exprNodeCount, parseExpr} from './expr.js'
import {debugStr, displayF64Fixed0, firstChar, isAlphabetic, isAlphanumeric, trim, trimStart, utf8Length} from './fmt.js'
import {type DVec2, type Vec3, VEC3_NEG_X, VEC3_NEG_Y, VEC3_NEG_Z, VEC3_X, VEC3_Y, VEC3_Z, VEC3_ZERO} from './math.js'
import type {Material} from './model.js'
import {
    alt, ch, cut, delimited, done, double, error, failure, many0, map, multispace1, type NomErr, nomErrToString, opt,
    pair, type Parser, preceded, type Res, tag, takeUntil, takeWhile, takeWhile1, takeWhileMN, terminated, verify,
} from './nom.js'
import {
    type AttachCase, type Axis, type CarveCase, type CompEdgeCase, type CompFaceCase, type FitCandidate,
    type OffsetCase, parseAttachSelector, parseCarveSelector, parseEdgeSelector, parseFaceSelector,
    parseOffsetSelector, parseRoofFaceSelector, parseRoofType, type RoofCase, type RoofSpec, type RoofType,
    type RuleCall, ruleCallNew, ruleCallWithArgs, type RuleVariant, type ShapeOp, type SnapBinding, type SplitEntry,
    type SplitSize, type SplitSlot,
} from './ops.js'
import {Pcg64} from './rng.js'

// Safety limits (DoS protection)
const MAX_SPLIT_SLOTS = 256
const MAX_COMP_CASES = 32
const MAX_OPS = 1024
/** How deep `[ … ]` groups may be in one another */
const MAX_PLACE_DEPTH = 16
const MAX_IDENTIFIER_LEN = 64
/**
 * The most stochastic variants in one rule body (`A | B | C…`). Without it, a body could force unbounded allocations
 * in the top-level `|` split before any derivation-time guard runs.
 */
export const MAX_VARIANTS = 64
/** The most call arguments on a rule reference (`Foo(a, b, …)`). */
export const MAX_RULE_ARGS = 16

// ── Whitespace & comments ────────────────────────────────────────────────────

const comment: Parser<string> = alt(
    preceded(tag('/*'), terminated(takeUntil('*/'), tag('*/'))),
    // take_while (unlike is_not) accepts empty input, so `// EOF` with no newline parses
    preceded(tag('//'), takeWhile(c => c !== '\n' && c !== '\r')),
)
const spaces: Parser<unknown[]> = many0(alt<unknown>(map(multispace1, () => undefined), map(comment, () => undefined)))

/** White space (space, tab, CR, LF) and `/* … *\/` and `// …` comments, any number of them. */
export function spaceOrComment(input: string): Res<undefined> {
    const r = spaces(input)
    return r.ok ? done(r.rest, undefined) : r
}

/** `inner` with white space and comments around it. */
function ws<T>(inner: Parser<T>): Parser<T> {
    return delimited(spaceOrComment, inner, spaceOrComment)
}

// ── Primitives ───────────────────────────────────────────────────────────────

const finiteFloat: Parser<number> = verify(double, x => Number.isFinite(x))

function isIdentStart(c: string): boolean {
    return isAlphabetic(c) || c === '_'
}

function isIdentChar(c: string): boolean {
    return isAlphanumeric(c) || c === '_'
}

/** Whether `s` starts with an identifier character. */
function startsWithIdentChar(s: string): boolean {
    const c = firstChar(s)
    return c !== undefined && isIdentChar(c)
}

const identChars = takeWhile1(isIdentChar)

/** An identifier: a letter or `_`, then letters, digits and `_`, at most 64 UTF-8 bytes. */
export function identifier(input: string): Res<string> {
    const original = input
    const r = identChars(input)
    if (!r.ok) return r
    if (!isIdentStart(firstChar(r.value)!)) {
        // The error points at the start of the bad token, not after it
        return error(original, 'Alpha')
    }
    if (utf8Length(r.value) > MAX_IDENTIFIER_LEN) return failure(r.rest, 'TooLarge')
    return r
}

const wsIdentifier = ws(identifier)

/**
 * An identifier or a quoted string `"name"`. A quoted string has at most 64 characters: the scan stops there, so
 * the closing quote is missing for a longer one.
 */
const ruleName: Parser<string> = alt(
    delimited(ch('"'), takeWhileMN(0, MAX_IDENTIFIER_LEN, c => c !== '"'), ch('"')),
    wsIdentifier,
)

/**
 * `kw` only when no identifier character follows: `I(` matches and `Inner` falls through softly, so the rule
 * reference parser can take it instead of the op parser failing on it.
 */
function keyword(kw: string): Parser<string> {
    const t = tag(kw)
    return input => {
        const r = t(input)
        if (!r.ok) return r
        if (startsWithIdentChar(r.rest)) return error(input, 'Tag')
        return r
    }
}

/** An argument expression, with the `MAX_EXPR_NODES` cap: every numeric argument goes through here. */
function argExpr(input: string): Res<Expr> {
    const r = parseExpr(input)
    if (!r.ok) return r
    if (exprNodeCount(r.value) > MAX_EXPR_NODES) return failure(input, 'TooLarge')
    return r
}

const wsOpen = ws(ch('('))
const wsClose = ws(ch(')'))
const wsComma = ws(ch(','))
const wsColon = ws(ch(':'))
const wsPipe = ws(ch('|'))
const wsBraceOpen = ws(ch('{'))
const wsBraceClose = ws(ch('}'))
const wsEq = ws(ch('='))

/**
 * A rule reference with optional call arguments: `Bay`, `"My Rule"` or `Tier(depth + 1, 3)`. Quoted names take
 * arguments too; at most `MAX_RULE_ARGS` of them.
 */
function parseRuleCall(input: string): Res<RuleCall> {
    const n = ruleName(input)
    if (!n.ok) return n
    const name = n.value
    input = n.rest
    // An optional argument list; a bare reference is the common case
    const open = wsOpen(input)
    if (!open.ok) return done(input, ruleCallNew(name))
    let rem = open.rest
    const args: Expr[] = []
    const empty = wsClose(rem)
    if (empty.ok) return done(empty.rest, ruleCallWithArgs(name, args))
    for (;;) {
        const arg = argExpr(rem)
        if (!arg.ok) return arg
        args.push(arg.value)
        if (args.length > MAX_RULE_ARGS) return failure(arg.rest, 'TooLarge')
        const comma = wsComma(arg.rest)
        if (comma.ok) {
            rem = comma.rest
            continue
        }
        const close = cut(wsClose)(arg.rest)
        if (!close.ok) return close
        rem = close.rest
        break
    }
    return done(rem, ruleCallWithArgs(name, args))
}

const wsRuleCall = ws(parseRuleCall)

// ── Axis ─────────────────────────────────────────────────────────────────────

const parseAxis: Parser<Axis> = alt<Axis>(
    map(tag('X'), () => 'X'),
    map(tag('Y'), () => 'Y'),
    map(tag('Z'), () => 'Z'),
)
const wsAxis = ws(parseAxis)

// ── Vec3 / Quat expression tuples ────────────────────────────────────────────

/** Runs parsers one after another (Rust's chain of `?`), collecting their values. */
function seq(input: string, ...ps: Parser<unknown>[]): Res<unknown[]> {
    const values: unknown[] = []
    for (const p of ps) {
        const r = p(input)
        if (!r.ok) return r
        values.push(r.value)
        input = r.rest
    }
    return done(input, values)
}

/** `(x, y, z)`, each an argument expression. */
function parseExpr3(input: string): Res<[Expr, Expr, Expr]> {
    const r = seq(input, wsOpen, argExpr, wsComma, argExpr, wsComma, argExpr, wsClose)
    if (!r.ok) return r
    return done(r.rest, [r.value[1], r.value[3], r.value[5]] as [Expr, Expr, Expr])
}

/**
 * `(w, x, y, z)`: grammar order is (w, x, y, z); the interpreter converts to glam's (x, y, z, w) and normalizes.
 * When all four are literals, the degenerate-quaternion check runs here, for early feedback.
 */
function parseExpr4(input: string): Res<[Expr, Expr, Expr, Expr]> {
    const r = seq(input, wsOpen, argExpr, wsComma, argExpr, wsComma, argExpr, wsComma, argExpr, wsClose)
    if (!r.ok) return r
    const [w, x, y, z] = [r.value[1], r.value[3], r.value[5], r.value[7]] as Expr[]
    const wv = exprAsLit(w), xv = exprAsLit(x), yv = exprAsLit(y), zv = exprAsLit(z)
    if (wv !== undefined && xv !== undefined && yv !== undefined && zv !== undefined) {
        const lenSq = xv * xv + yv * yv + zv * zv + wv * wv
        if (!Number.isFinite(lenSq) || lenSq < 1e-12) return failure(r.rest, 'Verify')
    }
    return done(r.rest, [w, x, y, z])
}

// ── Split sizes ──────────────────────────────────────────────────────────────

/** `~2.5` is `Floating`, `'0.5` `Relative`, `2.5` or `scope.x - 4` `Absolute`; evaluated values are checked later. */
function parseSplitSize(input: string): Res<SplitSize> {
    if (input.startsWith('~')) {
        const e = argExpr(input.slice(1))
        return e.ok ? done(e.rest, {Floating: e.value}) : e
    }
    if (input.startsWith('\'')) {
        const e = argExpr(input.slice(1))
        return e.ok ? done(e.rest, {Relative: e.value}) : e
    }
    const e = argExpr(input)
    return e.ok ? done(e.rest, {Absolute: e.value}) : e
}

const wsSplitSize = ws(parseSplitSize)

/** `~1.0: Floor` or `2.0: Roof(depth + 1)`. */
function parseSplitSlot(input: string): Res<SplitSlot> {
    const r = seq(input, wsSplitSize, wsColon, wsRuleCall)
    if (!r.ok) return r
    return done(r.rest, {size: r.value[0] as SplitSize, rule: r.value[2] as RuleCall})
}

const wsSplitSlot = ws(parseSplitSlot)

// ── Selector cases ───────────────────────────────────────────────────────────

/** `Selector: Rule`, the selector read by `parseSelector` (an unknown one is a failure after it). */
function selectorCase<S>(parseSelector: (s: string) => S | undefined): Parser<{selector: S, rule: RuleCall}> {
    return input => {
        const sel = wsIdentifier(input)
        if (!sel.ok) return sel
        const selector = parseSelector(sel.value)
        if (selector === undefined) return failure(sel.rest, 'Tag')
        const r = seq(sel.rest, wsColon, wsRuleCall)
        if (!r.ok) return r
        return done(r.rest, {selector, rule: r.value[1] as RuleCall})
    }
}

const parseCompFaceCase: Parser<CompFaceCase> = selectorCase(parseFaceSelector)
const parseCompEdgeCase: Parser<CompEdgeCase> = selectorCase(parseEdgeSelector)
const parseOffsetCase: Parser<OffsetCase> = selectorCase(parseOffsetSelector)
const parseRoofCase: Parser<RoofCase> = selectorCase(parseRoofFaceSelector)
const parseAttachCase: Parser<AttachCase> = selectorCase(parseAttachSelector)
const parseCarveCase: Parser<CarveCase> = selectorCase(parseCarveSelector)

/**
 * `{ case | case | … }` after the op's arguments, capped at `MAX_COMP_CASES`, as `Comp`, `Offset`, `Roof` and
 * `Attach` parse it: the opening brace and the first case are cut, a `|` followed by something that is not a case
 * ends the list (a trailing `|`), and the closing brace is not cut.
 */
function parseCaseBlock<C>(input: string, parseCase: Parser<C>): Res<C[]> {
    const open = cut(wsBraceOpen)(input)
    if (!open.ok) return open
    const first = cut(ws(parseCase))(open.rest)
    if (!first.ok) return first
    let remaining = first.rest
    const cases = [first.value]
    for (;;) {
        if (cases.length >= MAX_COMP_CASES) return failure(remaining, 'TooLarge')
        const sep = wsPipe(remaining)
        if (!sep.ok) break
        const item = ws(parseCase)(sep.rest)
        if (item.ok) {
            cases.push(item.value)
            remaining = item.rest
        } else if (item.failure) return item
        else {
            remaining = sep.rest // a trailing `|`: consume the separator, stop
            break
        }
    }
    const close = wsBraceClose(remaining)
    if (!close.ok) return close
    return done(close.rest, cases)
}

// ── Individual operations ────────────────────────────────────────────────────

const parenArg = cut(delimited(wsOpen, argExpr, wsClose))

function parseExtrude(input: string): Res<ShapeOp> {
    const k = keyword('Extrude')(input)
    if (!k.ok) return k
    const h = parenArg(k.rest)
    if (!h.ok) return h
    // Early feedback for literal arguments; expression results are checked at derivation time
    const v = exprAsLit(h.value)
    if (v !== undefined && v <= 0) return failure(h.rest, 'Verify')
    return done(h.rest, {Extrude: h.value})
}

function parseTaper(input: string): Res<ShapeOp> {
    const k = keyword('Taper')(input)
    if (!k.ok) return k
    const a = parenArg(k.rest)
    if (!a.ok) return a
    const v = exprAsLit(a.value)
    if (v !== undefined && !(v >= 0 && v <= 1)) return failure(a.rest, 'Verify')
    return done(a.rest, {Taper: a.value})
}

function parseRotate(input: string): Res<ShapeOp> {
    const k = keyword('Rotate')(input)
    if (!k.ok) return k
    const q = cut(ws(parseExpr4))(k.rest)
    return q.ok ? done(q.rest, {Rotate: q.value}) : q
}

function parseTranslate(input: string): Res<ShapeOp> {
    const k = keyword('Translate')(input)
    if (!k.ok) return k
    const v = cut(ws(parseExpr3))(k.rest)
    return v.ok ? done(v.rest, {Translate: v.value}) : v
}

function parseScale(input: string): Res<ShapeOp> {
    const k = keyword('Scale')(input)
    if (!k.ok) return k
    const v = cut(ws(parseExpr3))(k.rest)
    if (!v.ok) return v
    for (const c of v.value) {
        const l = exprAsLit(c)
        if (l !== undefined && l <= 0) return failure(v.rest, 'Verify')
    }
    return done(v.rest, {Scale: v.value})
}

/**
 * The `snap="label"` or `snap="label", tol=0.5` named arguments of `Split(axis, …)`: the `SnapBinding`, with the
 * `tol` value on it (`null` for the default).
 */
function parseSplitSnap(input: string): Res<SnapBinding | null> {
    // A leading comma; without it, no snap
    const comma = wsComma(input)
    if (!comma.ok) return done(input, null)
    const eq = pair(ws(tag('snap')), wsEq)(comma.rest)
    if (!eq.ok) return done(input, null)
    const label = cut(ws(ruleName))(eq.rest)
    if (!label.ok) return label
    // An optional `, tol=N`
    let remaining = label.rest
    let tolerance: number | null = null
    const c = wsComma(remaining)
    const t = c.ok ? pair(ws(tag('tol')), wsEq)(c.rest) : undefined
    if (t?.ok) {
        const v = cut(ws(finiteFloat))(t.rest)
        if (!v.ok) return v
        if (v.value < 0) return failure(v.rest, 'Verify')
        tolerance = v.value
        remaining = v.rest
    }
    return done(remaining, {label: label.value, tolerance})
}

/** A rhythm group `{ slot | slot }*` in a `Split` body. */
function parseSplitGroup(input: string): Res<SplitSlot[]> {
    const open = wsBraceOpen(input)
    if (!open.ok) return open
    const first = cut(wsSplitSlot)(open.rest)
    if (!first.ok) return first
    let remaining = first.rest
    const slots = [first.value]
    for (;;) {
        if (slots.length >= MAX_SPLIT_SLOTS) return failure(remaining, 'TooLarge')
        const sep = wsPipe(remaining)
        if (!sep.ok) break
        const item = cut(wsSplitSlot)(sep.rest)
        if (!item.ok) return item
        slots.push(item.value)
        remaining = item.rest
    }
    const close = cut(wsBraceClose)(remaining)
    if (!close.ok) return close
    const star = cut(ws(ch('*')))(close.rest)
    if (!star.ok) return star
    return done(star.rest, slots)
}

/** One `Split` entry: a rhythm group or a single slot. */
function parseSplitEntry(input: string): Res<SplitEntry> {
    if (trimStart(input).startsWith('{')) {
        const g = parseSplitGroup(input)
        return g.ok ? done(g.rest, {Group: g.value}) : g
    }
    const s = parseSplitSlot(input)
    return s.ok ? done(s.rest, {Slot: s.value}) : s
}

function parseSplit(input: string): Res<ShapeOp> {
    const k = keyword('Split')(input)
    if (!k.ok) return k
    // After the keyword, any argument error is fatal
    const open = cut(wsOpen)(k.rest)
    if (!open.ok) return open
    const axis = cut(wsAxis)(open.rest)
    if (!axis.ok) return axis
    const snap = parseSplitSnap(axis.rest)
    if (!snap.ok) return snap
    const r = seq(snap.rest, cut(wsClose), cut(wsBraceOpen))
    if (!r.ok) return r
    // A bounded list: the cap applies before the allocation (DoS guard)
    const first = cut(ws(parseSplitEntry))(r.rest)
    if (!first.ok) return first
    let remaining = first.rest
    const entries = [first.value]
    for (;;) {
        if (entries.length >= MAX_SPLIT_SLOTS) return failure(remaining, 'TooLarge')
        const sep = wsPipe(remaining)
        if (!sep.ok) break
        const item = ws(parseSplitEntry)(sep.rest)
        if (item.ok) {
            entries.push(item.value)
            remaining = item.rest
        } else if (item.failure) return item
        else {
            remaining = sep.rest // a trailing `|`: consume the separator, stop
            break
        }
    }
    const close = wsBraceClose(remaining)
    if (!close.ok) return close
    // One rhythm group per split keeps the allocation predictable
    if (entries.filter(e => 'Group' in e).length > 1) return failure(close.rest, 'Verify')
    return done(close.rest, {Split: {axis: axis.value, entries, snap: snap.value}})
}

/** `SplitArea(X) { 30: Lot | ~1: Rest }`: a split by target areas. */
function parseSplitArea(input: string): Res<ShapeOp> {
    const k = keyword('SplitArea')(input)
    if (!k.ok) return k
    const open = cut(wsOpen)(k.rest)
    if (!open.ok) return open
    const axis = cut(wsAxis)(open.rest)
    if (!axis.ok) return axis
    if (axis.value === 'Y') return failure(axis.rest, 'Verify')
    const r = seq(axis.rest, cut(wsClose), cut(wsBraceOpen))
    if (!r.ok) return r
    const first = cut(wsSplitSlot)(r.rest)
    if (!first.ok) return first
    let remaining = first.rest
    const slots = [first.value]
    for (;;) {
        if (slots.length >= MAX_SPLIT_SLOTS) return failure(remaining, 'TooLarge')
        const sep = wsPipe(remaining)
        if (!sep.ok) break
        const item = cut(wsSplitSlot)(sep.rest)
        if (!item.ok) return item
        slots.push(item.value)
        remaining = item.rest
    }
    const close = wsBraceClose(remaining)
    if (!close.ok) return close
    return done(close.rest, {SplitArea: {axis: axis.value, slots}})
}

/** `Fit(X) { 2.2: DoorBay | 1.2: WinBay | 0: Wall }`: the first candidate whose minimum extent fits gets the scope. */
function parseFit(input: string): Res<ShapeOp> {
    const k = keyword('Fit')(input)
    if (!k.ok) return k
    const open = cut(wsOpen)(k.rest)
    if (!open.ok) return open
    const axis = cut(wsAxis)(open.rest)
    if (!axis.ok) return axis
    const r = seq(axis.rest, cut(wsClose), cut(wsBraceOpen))
    if (!r.ok) return r
    const candidates: FitCandidate[] = []
    let remaining = r.rest
    for (;;) {
        if (candidates.length >= MAX_SPLIT_SLOTS) return failure(remaining, 'TooLarge')
        const c = seq(remaining, cut(ws(argExpr)), cut(wsColon), cut(wsRuleCall))
        if (!c.ok) return c
        candidates.push({min_size: c.value[0] as Expr, rule: c.value[2] as RuleCall})
        const sep = wsPipe(c.rest)
        if (sep.ok) {
            remaining = sep.rest
            continue
        }
        remaining = c.rest
        break
    }
    const close = cut(wsBraceClose)(remaining)
    if (!close.ok) return close
    return done(close.rest, {Fit: {axis: axis.value, candidates}})
}

/** `(name)` after a keyword, all cut: the argument of `RegSnap`, `Label` and `Pick`. */
function parseNameArg(input: string): Res<string> {
    const r = seq(input, cut(wsOpen), cut(ws(ruleName)), cut(wsClose))
    return r.ok ? done(r.rest, r.value[1] as string) : r
}

/** `RegSnap("label")`: registers the six face planes of the current scope. */
function parseRegSnap(input: string): Res<ShapeOp> {
    const k = keyword('RegSnap')(input)
    if (!k.ok) return k
    const l = parseNameArg(k.rest)
    return l.ok ? done(l.rest, {RegSnap: l.value}) : l
}

/** The optional `("label")` filter between an occlusion keyword and its brace. */
function parseOcclusionLabel(input: string): Res<string | undefined> {
    const open = wsOpen(input)
    if (!open.ok) return done(input, undefined)
    const r = seq(open.rest, cut(ws(ruleName)), cut(wsClose))
    return r.ok ? done(r.rest, r.value[0] as string) : r
}

/** The body of the four occlusion conditionals: `("label") { Rule }`. */
function parseOcclusionBody(input: string): Res<{rule: RuleCall, label?: string}> {
    const label = parseOcclusionLabel(input)
    if (!label.ok) return label
    const r = seq(label.rest, cut(wsBraceOpen), cut(wsRuleCall), cut(wsBraceClose))
    if (!r.ok) return r
    const body: {rule: RuleCall, label?: string} = {rule: r.value[1] as RuleCall}
    if (label.value !== undefined) body.label = label.value
    return done(r.rest, body)
}

/** `IfClear { Rule }` / `IfClear("label") { Rule }`, and the same for `IfOccluded`, `IfInside`, `IfTouches`. */
function occlusionOp(kw: 'IfClear' | 'IfOccluded' | 'IfInside' | 'IfTouches'): Parser<ShapeOp> {
    const k = keyword(kw)
    return input => {
        const r = k(input)
        if (!r.ok) return r
        const b = parseOcclusionBody(r.rest)
        return b.ok ? done(b.rest, {[kw]: b.value} as ShapeOp) : b
    }
}

/** `Label("chimneys")`: stamps an occlusion label on this branch. */
function parseLabel(input: string): Res<ShapeOp> {
    const k = keyword('Label')(input)
    if (!k.ok) return k
    const l = parseNameArg(k.rest)
    return l.ok ? done(l.rest, {Label: l.value}) : l
}

/** `Pick("key") { 60% A | 40% B }`: a weighted choice made once per derivation. */
function parsePick(input: string): Res<ShapeOp> {
    const k = keyword('Pick')(input)
    if (!k.ok) return k
    const key = parseNameArg(k.rest)
    if (!key.ok) return key
    const open = cut(wsBraceOpen)(key.rest)
    if (!open.ok) return open
    const choices: [number, RuleCall][] = []
    let remaining = open.rest
    for (;;) {
        if (choices.length >= MAX_VARIANTS) return failure(remaining, 'TooLarge')
        const w = cut(ws(parseWeightPrefix))(remaining)
        if (!w.ok) return w
        if (!Number.isFinite(w.value) || w.value < 0) return failure(w.rest, 'Verify')
        const rule = cut(wsRuleCall)(w.rest)
        if (!rule.ok) return rule
        choices.push([w.value / 100, rule.value])
        const sep = wsPipe(rule.rest)
        if (sep.ok) {
            remaining = sep.rest
            continue
        }
        remaining = rule.rest
        break
    }
    const close = cut(wsBraceClose)(remaining)
    if (!close.ok) return close
    return done(close.rest, {Pick: {key: key.value, choices}})
}

/** `Scatter(Top, 12) { Bush }` / `Scatter(Volume, n * 2) { Mote }`. */
function parseScatter(input: string): Res<ShapeOp> {
    const k = keyword('Scatter')(input)
    if (!k.ok) return k
    const open = cut(wsOpen)(k.rest)
    if (!open.ok) return open
    const kind = cut(wsIdentifier)(open.rest)
    if (!kind.ok) return kind
    let volume: boolean
    if (kind.value === 'Top' || kind.value === 'top') volume = false
    else if (kind.value === 'Volume' || kind.value === 'volume') volume = true
    else return failure(kind.rest, 'Tag')
    const r = seq(kind.rest, cut(wsComma), cut(argExpr), cut(wsClose), cut(wsBraceOpen), cut(wsRuleCall), cut(wsBraceClose))
    if (!r.ok) return r
    return done(r.rest, {Scatter: {volume, count: r.value[1] as Expr, rule: r.value[4] as RuleCall}})
}

/** The most entries in a `Repeat(axis, [..])` tile-size list (bounds the parser's allocation). */
const MAX_REPEAT_TILE_SIZES = 256

/** A literal tile size must be positive; expression sizes are checked on their values at derivation time. */
function checkTileLit(e: Expr, at: string): NomErr | undefined {
    const v = exprAsLit(e)
    return v !== undefined && v <= 0 ? failure(at, 'Verify') : undefined
}

/** `Repeat`'s tile sizes: one expression (`Repeat(X, 2.5)`, uniform) or a list (`Repeat(X, [2, 1.5, 3])`, cycled). */
function parseRepeatTileSizes(input: string): Res<Expr[]> {
    // The bracketed list first
    const open = ws(ch('['))(input)
    if (open.ok) {
        const first = cut(argExpr)(open.rest)
        if (!first.ok) return first
        const bad = checkTileLit(first.value, first.rest)
        if (bad) return bad
        const sizes = [first.value]
        let remaining = first.rest
        for (;;) {
            if (sizes.length >= MAX_REPEAT_TILE_SIZES) return failure(remaining, 'TooLarge')
            const comma = wsComma(remaining)
            if (!comma.ok) break
            const v = cut(argExpr)(comma.rest)
            if (!v.ok) return v
            const badV = checkTileLit(v.value, v.rest)
            if (badV) return badV
            sizes.push(v.value)
            remaining = v.rest
        }
        const close = cut(ws(ch(']')))(remaining)
        if (!close.ok) return close
        return done(close.rest, sizes)
    }
    // Else a single expression
    const v = argExpr(input)
    if (!v.ok) return v
    const bad = checkTileLit(v.value, v.rest)
    if (bad) return bad
    return done(v.rest, [v.value])
}

function parseRepeat(input: string): Res<ShapeOp> {
    const k = keyword('Repeat')(input)
    if (!k.ok) return k
    // After the keyword, any argument error is fatal
    const r = seq(k.rest, cut(wsOpen), cut(wsAxis), cut(wsComma), cut(parseRepeatTileSizes), cut(wsClose),
        cut(wsBraceOpen), cut(wsRuleCall), cut(wsBraceClose))
    if (!r.ok) return r
    return done(r.rest, {Repeat: {axis: r.value[1] as Axis, tile_sizes: r.value[3] as Expr[], rule: r.value[6] as RuleCall}})
}

function parseComp(input: string): Res<ShapeOp> {
    const k = keyword('Comp')(input)
    if (!k.ok) return k
    // After the keyword, any argument error is fatal
    const open = cut(wsOpen)(k.rest)
    if (!open.ok) return open
    const kind = cut(wsIdentifier)(open.rest)
    if (!kind.ok) return kind
    let edges: boolean
    if (kind.value === 'Faces' || kind.value === 'faces') edges = false
    else if (kind.value === 'Edges' || kind.value === 'edges') edges = true
    else return failure(kind.rest, 'Tag')
    const close = cut(wsClose)(kind.rest)
    if (!close.ok) return close
    if (edges) {
        const cases = parseCaseBlock(close.rest, parseCompEdgeCase)
        return cases.ok ? done(cases.rest, {Comp: {Edges: cases.value}}) : cases
    }
    const cases = parseCaseBlock(close.rest, parseCompFaceCase)
    return cases.ok ? done(cases.rest, {Comp: {Faces: cases.value}}) : cases
}

const parenRuleName = cut(delimited(wsOpen, ws(ruleName), wsClose))

function parseInstance(input: string): Res<ShapeOp> {
    const t = tag('I')(input)
    if (!t.ok) return t
    // `I` must be the whole keyword: `Inner` is a rule reference
    if (startsWithIdentChar(t.rest)) return error(t.rest, 'Tag')
    const id = parenRuleName(t.rest)
    return id.ok ? done(id.rest, {I: id.value}) : id
}

/** The most vertices of a `Polygon(...)` op (DoS cap). */
const MAX_POLYGON_VERTICES = 256

/** A 2-D point `(x, y)` of `Polygon`; non-finite components are rejected. */
function parseVec2(input: string): Res<DVec2> {
    const r = seq(input, wsOpen, ws(finiteFloat), wsComma, ws(finiteFloat), wsClose)
    return r.ok ? done(r.rest, [r.value[1] as number, r.value[3] as number]) : r
}

/** `Polygon((0,0), (4,0), (4,2), (2,2), (2,4), (0,4))`: at least 3 points. */
function parsePolygon(input: string): Res<ShapeOp> {
    const k = keyword('Polygon')(input)
    if (!k.ok) return k
    const open = cut(wsOpen)(k.rest)
    if (!open.ok) return open
    const first = cut(ws(parseVec2))(open.rest)
    if (!first.ok) return first
    const verts = [first.value]
    let remaining = first.rest
    for (;;) {
        if (verts.length >= MAX_POLYGON_VERTICES) return failure(remaining, 'TooLarge')
        const comma = wsComma(remaining)
        if (!comma.ok) break
        const pt = cut(ws(parseVec2))(comma.rest)
        if (!pt.ok) return pt
        verts.push(pt.value)
        remaining = pt.rest
    }
    const close = cut(wsClose)(remaining)
    if (!close.ok) return close
    if (verts.length < 3) return failure(close.rest, 'Verify')
    return done(close.rest, {Polygon: verts})
}

const matDensity = opt(preceded(wsComma, ws(finiteFloat)))

/** `Mat("Brick")` / `Mat(Brick)` (an id) or `Mat("Brick", 1800)` (an id and a density in kg/m³). */
function parseMat(input: string): Res<ShapeOp> {
    const k = keyword('Mat')(input)
    if (!k.ok) return k
    const r = seq(k.rest, cut(wsOpen), cut(ws(ruleName)), matDensity, cut(wsClose))
    if (!r.ok) return r
    const density = r.value[2] as number | undefined
    if (density !== undefined && density <= 0) return failure(r.rest, 'Verify')
    const material: Material = {id: r.value[1] as string, density: density ?? null}
    return done(r.rest, {Mat: material})
}

const worldPrefix = opt(terminated(tag('World'), ch('.')))

/** A named world direction: `Up`, `Down`, `Right`, `Left`, `Forward`, `Back`, also with a `World.` prefix. */
function parseAlignTarget(input: string): Res<Vec3> {
    const p = worldPrefix(input)
    if (!p.ok) return p
    const name = identifier(p.rest)
    if (!name.ok) return name
    let v: Vec3
    switch (name.value) {
    case 'Up': v = [0, 1, 0]; break
    case 'Down': v = [0, -1, 0]; break
    case 'Right': v = [1, 0, 0]; break
    case 'Left': v = [-1, 0, 0]; break
    case 'Forward': v = [0, 0, -1]; break
    case 'Back': v = [0, 0, 1]; break
    default: return failure(name.rest, 'Tag')
    }
    return done(name.rest, v)
}

/** `Align(Y, Up)` or `Align(Z, World.Forward)`. */
function parseAlign(input: string): Res<ShapeOp> {
    const k = keyword('Align')(input)
    if (!k.ok) return k
    const r = seq(k.rest, cut(wsOpen), cut(wsAxis), cut(wsComma), cut(ws(parseAlignTarget)), cut(wsClose))
    if (!r.ok) return r
    return done(r.rest, {Align: {local_axis: r.value[1] as Axis, target: r.value[3] as Vec3}})
}

/** `Offset(-0.2) { Inside: Glass | Border: Frame }`. */
function parseOffset(input: string): Res<ShapeOp> {
    const k = keyword('Offset')(input)
    if (!k.ok) return k
    const d = parenArg(k.rest)
    if (!d.ok) return d
    const cases = parseCaseBlock(d.rest, parseOffsetCase)
    return cases.ok ? done(cases.rest, {Offset: {distance: d.value, cases: cases.value}}) : cases
}

/** The named parameters of `Roof`, as they are read. */
interface RoofNamed {
    overhang?: Expr
    offset?: Expr
    tier?: Expr
    fascia?: Expr
    secondary?: Expr
    height?: Expr
    ridge?: Axis
}

const keyEq = pair(wsIdentifier, wsEq)

/**
 * `Roof`'s `key=<expr>` parameters, in any order after the positional ones: `overhang=`, `offset=`, `tier=`,
 * `fascia=`, `secondary=`, `height=`, and the axis `ridge=X|Z`. Each is preceded by a comma; an unknown key ends the
 * list without consuming it.
 */
function parseRoofNamedParams(input: string): Res<RoofNamed> {
    let remaining = input
    const named: RoofNamed = {}
    for (;;) {
        const comma = wsComma(remaining)
        if (!comma.ok) break
        const ke = keyEq(comma.rest)
        if (!ke.ok) break
        const key = ke.value[0]
        if (key === 'ridge') {
            const axis = cut(wsAxis)(ke.rest)
            if (!axis.ok) return axis
            // A ridge runs horizontally across the footprint
            if (axis.value === 'Y') return failure(ke.rest, 'Verify')
            named.ridge = axis.value
            remaining = axis.rest
            continue
        }
        if (key !== 'overhang' && key !== 'offset' && key !== 'tier' && key !== 'fascia' && key !== 'secondary'
            && key !== 'height') break
        const e = cut(argExpr)(ke.rest)
        if (!e.ok) return e
        named[key] = e.value
        remaining = e.rest
    }
    return done(remaining, named)
}

/** Whether a roof type reads its second positional argument as the secondary pitch rather than the overhang. */
function roofTypeUsesSecondaryPitch(rt: RoofType): boolean {
    return rt === 'Gambrel' || rt === 'Mansard'
}

/** Whether `ident =` follows: the named parameters begin. */
function namedAhead(s: string): boolean {
    return keyEq(s).ok
}

/**
 * `Roof(Gable, 30) { Slope: Tiles | GableEnd: Bricks }`, `Roof(Hip, 30, 0.5) { Slope: Tiles }`,
 * `Roof(Gambrel, 45, 20) { LowerSlope: Shingles | UpperSlope: Tiles }`,
 * `Roof(Saltbox, 45, offset=0.3) { … }`, `Roof(DutchGable, 45, tier=0.7) { … }`,
 * `Roof(Mansard, 60, 20, tier=0.4) { LowerSlope: Plaster | UpperSlope: Tiles }`.
 */
function parseRoof(input: string): Res<ShapeOp> {
    const k = keyword('Roof')(input)
    if (!k.ok) return k
    const open = cut(wsOpen)(k.rest)
    if (!open.ok) return open
    const typeStr = cut(wsIdentifier)(open.rest)
    if (!typeStr.ok) return typeStr
    const roofType = parseRoofType(typeStr.value)
    if (roofType === undefined) return failure(typeStr.rest, 'Tag')

    // The positional pitch, left out when the named parameters come straight away (`Roof(Gable, height=4)`)
    let pitch: Expr | undefined
    let secondPositional: Expr | undefined
    let remaining = typeStr.rest
    const comma = wsComma(remaining)
    if (comma.ok && !namedAhead(comma.rest)) {
        const p = cut(argExpr)(comma.rest)
        if (!p.ok) return p
        const v = exprAsLit(p.value)
        if (v !== undefined && (v <= 0 || v >= 90)) return failure(p.rest, 'Verify')
        pitch = p.value
        remaining = p.rest
        // An optional second positional: the secondary pitch for Gambrel and Mansard, the overhang for the others
        const c2 = wsComma(remaining)
        if (c2.ok && !namedAhead(c2.rest)) {
            const v2 = cut(argExpr)(c2.rest)
            if (!v2.ok) return v2
            secondPositional = v2.value
            remaining = v2.rest
        }
    }

    const usesSecondary = roofTypeUsesSecondaryPitch(roofType)
    let secondaryPitch: Expr | undefined
    let overhang: Expr | undefined
    if (secondPositional !== undefined) {
        if (usesSecondary) secondaryPitch = secondPositional
        else {
            const l = exprAsLit(secondPositional)
            if (l !== undefined && l < 0) return failure(remaining, 'Verify')
            overhang = secondPositional
        }
    }

    // The named parameters, in any order; a named one overrides a positional one
    const named = parseRoofNamedParams(remaining)
    if (!named.ok) return named
    const n = named.value
    if (n.overhang !== undefined) {
        const l = exprAsLit(n.overhang)
        if (l !== undefined && l < 0) return failure(named.rest, 'Verify')
        overhang = n.overhang
    }
    if (n.secondary !== undefined) secondaryPitch = n.secondary

    const close = cut(wsClose)(named.rest)
    if (!close.ok) return close

    // The steepness comes from a positional pitch or from `height=`
    const finalPitch = pitch ?? (n.height !== undefined ? lit(45) : undefined)
    if (finalPitch === undefined) return failure(close.rest, 'Verify')

    const spec: RoofSpec = {
        roof_type: roofType,
        pitch: finalPitch,
        overhang: overhang ?? lit(0),
        ridge_offset: n.offset ?? lit(0.5),
        fascia_depth: n.fascia ?? lit(0),
    }
    if (n.height !== undefined) spec.height = n.height
    if (secondaryPitch !== undefined) spec.secondary_pitch = secondaryPitch
    if (n.tier !== undefined) spec.tier_height = n.tier
    if (n.ridge !== undefined) spec.ridge_axis = n.ridge

    const cases = parseCaseBlock(close.rest, parseRoofCase)
    return cases.ok ? done(cases.rest, {Roof: {spec, cases: cases.value}}) : cases
}

/** The named world directions of `Attach` (lowercase too). */
function parseWorldAxis(input: string): Res<Vec3> {
    const name = wsIdentifier(input)
    if (!name.ok) return name
    let v: Vec3
    switch (name.value) {
    case 'Up': case 'up': v = VEC3_Y; break
    case 'Down': case 'down': v = VEC3_NEG_Y; break
    case 'Right': case 'right': v = VEC3_X; break
    case 'Left': case 'left': v = VEC3_NEG_X; break
    case 'Forward': case 'forward': v = VEC3_NEG_Z; break
    case 'Back': case 'back': v = VEC3_Z; break
    default: return failure(name.rest, 'Tag')
    }
    return done(name.rest, [v[0], v[1], v[2]])
}

/** `Attach(Up) { Surface: DormerMass }`. */
function parseAttach(input: string): Res<ShapeOp> {
    const k = keyword('Attach')(input)
    if (!k.ok) return k
    const r = seq(k.rest, cut(wsOpen), cut(ws(parseWorldAxis)), cut(wsClose))
    if (!r.ok) return r
    const cases = parseCaseBlock(r.rest, parseAttachCase)
    return cases.ok ? done(cases.rest, {Attach: {world_axis: r.value[1] as Vec3, cases: cases.value}}) : cases
}

/** `Size(x, y, z)`: an absolute scope size (CGA `s()`). */
function parseSize(input: string): Res<ShapeOp> {
    const k = keyword('Size')(input)
    if (!k.ok) return k
    const v = cut(ws(parseExpr3))(k.rest)
    if (!v.ok) return v
    for (const c of v.value) {
        const l = exprAsLit(c)
        if (l !== undefined && l < 0) return failure(v.rest, 'Verify')
    }
    return done(v.rest, {Size: v.value})
}

/** `Center(X)` / `Center(XZ)` / `Center(XYZ)`: recentres the masked axes within the rule-entry bounds. */
function parseCenter(input: string): Res<ShapeOp> {
    const k = keyword('Center')(input)
    if (!k.ok) return k
    const open = cut(wsOpen)(k.rest)
    if (!open.ok) return open
    const mask = cut(wsIdentifier)(open.rest)
    if (!mask.ok) return mask
    let x = false, y = false, z = false
    for (const c of mask.value) {
        if (c === 'X' || c === 'x') x = true
        else if (c === 'Y' || c === 'y') y = true
        else if (c === 'Z' || c === 'z') z = true
        else return failure(mask.rest, 'Verify')
    }
    if (!(x || y || z)) return failure(mask.rest, 'Verify')
    const close = cut(wsClose)(mask.rest)
    if (!close.ok) return close
    return done(close.rest, {Center: {x, y, z}})
}

/** `Mirror(X)`: mirrors the pending face profile across its vertical centre line (only X: profiles are 2-D). */
function parseMirror(input: string): Res<ShapeOp> {
    const k = keyword('Mirror')(input)
    if (!k.ok) return k
    const open = cut(wsOpen)(k.rest)
    if (!open.ok) return open
    const axis = cut(wsAxis)(open.rest)
    if (!axis.ok) return axis
    if (axis.value !== 'X') return failure(axis.rest, 'Verify')
    const close = cut(wsClose)(axis.rest)
    if (!close.ok) return close
    return done(close.rest, 'Mirror')
}

/** The `{ Shape: … | Remainder: … }` block of `ShapeL` and `ShapeU`: every case cut, no trailing `|`. */
function parseCarveCases(input: string): Res<CarveCase[]> {
    const open = cut(wsBraceOpen)(input)
    if (!open.ok) return open
    const first = cut(ws(parseCarveCase))(open.rest)
    if (!first.ok) return first
    let remaining = first.rest
    const cases = [first.value]
    for (;;) {
        if (cases.length >= MAX_COMP_CASES) return failure(remaining, 'TooLarge')
        const sep = wsPipe(remaining)
        if (!sep.ok) break
        const item = cut(ws(parseCarveCase))(sep.rest)
        if (!item.ok) return item
        cases.push(item.value)
        remaining = item.rest
    }
    const close = cut(wsBraceClose)(remaining)
    if (!close.ok) return close
    return done(close.rest, cases)
}

/** `ShapeL(front, side) { Shape: Wing | Remainder: Court }`. */
function parseShapeL(input: string): Res<ShapeOp> {
    const k = keyword('ShapeL')(input)
    if (!k.ok) return k
    const r = seq(k.rest, cut(wsOpen), cut(argExpr), cut(wsComma), cut(argExpr), cut(wsClose))
    if (!r.ok) return r
    const cases = parseCarveCases(r.rest)
    if (!cases.ok) return cases
    return done(cases.rest, {ShapeL: {front: r.value[1] as Expr, side: r.value[3] as Expr, cases: cases.value}})
}

/** `ShapeU(front, left, right) { Shape: Range | Remainder: Court }`. */
function parseShapeU(input: string): Res<ShapeOp> {
    const k = keyword('ShapeU')(input)
    if (!k.ok) return k
    const r = seq(k.rest, cut(wsOpen), cut(argExpr), cut(wsComma), cut(argExpr), cut(wsComma), cut(argExpr), cut(wsClose))
    if (!r.ok) return r
    const cases = parseCarveCases(r.rest)
    if (!cases.ok) return cases
    return done(cases.rest, {
        ShapeU: {front: r.value[1] as Expr, left: r.value[3] as Expr, right: r.value[5] as Expr, cases: cases.value},
    })
}

function parseRuleRef(input: string): Res<ShapeOp> {
    const r = wsRuleCall(input)
    return r.ok ? done(r.rest, {Rule: r.value}) : r
}

// ── The op parser ────────────────────────────────────────────────────────────

/**
 * The op parsers in order: longer or more specific keywords before the generic rule reference. `SplitArea` comes
 * before `Split` (a prefix of it, which cuts on its arguments), and the `If*` family before `I` (which cuts after
 * `I`).
 */
const parseOp: Parser<ShapeOp> = alt(
    parseExtrude, parseTaper, parseRotate, parseTranslate, parseScale, parseSplitArea, parseSplit, parseFit,
    parseShapeL, parseShapeU, parseSize, parseCenter, parseMirror, parseRepeat, parseComp,
    occlusionOp('IfClear'), occlusionOp('IfOccluded'), occlusionOp('IfInside'), occlusionOp('IfTouches'), parseLabel,
    parseScatter, parsePick, parseInstance, parseMat, parseAlign, parseOffset, parseRoof, parseAttach, parsePolygon,
    parseRegSnap, parseRuleRef,
)

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Whether `op` ends a rule body, by branching (Split, Comp, Repeat, Offset, Roof…) or by making a terminal (I, a
 * rule reference): ops after it could never run.
 */
function isTerminatingOp(op: ShapeOp): boolean {
    if (typeof op === 'string') return false
    return 'I' in op || 'Rule' in op || 'Split' in op || 'SplitArea' in op || 'Fit' in op || 'ShapeL' in op
        || 'ShapeU' in op || 'Comp' in op || 'Repeat' in op || 'Offset' in op || 'Roof' in op || 'Attach' in op
        || 'Scatter' in op || 'Pick' in op
}

/** Throws the `ParseError` of a nom error. */
function fail(e: NomErr): never {
    throw parseError(nomErrToString(e))
}

/** Whether a `[ … ]` group that ends with `op` can make something (or leave a snap plane): else it is a mistake */
function endsPlace(op: ShapeOp | undefined): boolean {
    if (op === undefined || typeof op === 'string') return false
    return isTerminatingOp(op) || 'Place' in op || 'RegSnap' in op
        || 'IfClear' in op || 'IfOccluded' in op || 'IfInside' in op || 'IfTouches' in op
}

/**
 * Parses a sequence of CGA operations separated by white space or newlines, e.g.
 * `parseOps('Extrude(10) Split(Y) { ~1: Floor | 2: Roof }')` gives two ops. Throws a `ShapeError`.
 *
 * `[ … ]` is a group (threepipe's, as CityEngine's push and pop): its ops run on a copy of the box, and what comes after
 * it gets the box as it was. `[ Size(1, 2, 1) Leg ] [ Translate(0, 2, 0) Seat ]` makes both from the same box.
 */
export function parseOps(input: string): ShapeOp[] {
    return parseOpList(input, 0).ops
}

/** The ops up to the end of the input, or in a group (`depth` > 0) up to its `]` */
function parseOpList(input: string, depth: number): {ops: ShapeOp[], rest: string} {
    let remaining = input
    const ops: ShapeOp[] = []
    for (;;) {
        const s = spaceOrComment(remaining)
        if (!s.ok) fail(s)
        remaining = s.rest
        if (remaining.length === 0) {
            if (depth) throw parseError('a [ is not closed with ]')
            break
        }
        if (remaining[0] === ']') {
            if (!depth) throw parseError('a ] without its [')
            if (!endsPlace(ops[ops.length - 1])) throw parseError('a [ … ] makes nothing: end it with the name of a rule or I("…")')
            return {ops, rest: remaining.slice(1)}
        }
        if (ops.length >= MAX_OPS) throw new ShapeError('CapacityOverflow')
        if (remaining[0] === '[') {
            if (depth >= MAX_PLACE_DEPTH) throw new ShapeError('CapacityOverflow')
            const group = parseOpList(remaining.slice(1), depth + 1)
            ops.push({Place: group.ops})
            remaining = group.rest
            continue
        }
        const r = parseOp(remaining)
        if (!r.ok) fail(r)
        const terminates = isTerminatingOp(r.value)
        ops.push(r.value)
        remaining = r.rest
        if (terminates) {
            // Anything after a terminal or branching op could never run: reject the rule instead of dropping it
            const after = spaceOrComment(remaining)
            if (!after.ok) fail(after)
            if (depth && after.rest[0] === ']') continue
            if (after.rest.length !== 0) throw parseError('unreachable operations after terminal or branching op')
            if (!depth) break
        }
    }
    return {ops, rest: remaining}
}

// ── Stochastic rule helpers ──────────────────────────────────────────────────

/**
 * Splits `s` on `|` at brace depth 0, outside `"…"` strings and comments, so the `|` of `"Wall|Door"` or `/* { *\/`
 * does not count. At most `MAX_VARIANTS` parts: past that, `CapacityOverflow` before more is allocated.
 */
function splitTopLevelPipe(s: string): string[] {
    let depth = 0
    let inString = false
    let inBlockComment = false
    let inLineComment = false
    let start = 0
    const parts: string[] = []
    let i = 0
    while (i < s.length) {
        const c = firstChar(s.slice(i))!
        const pos = i
        i += c.length
        if (inLineComment) {
            if (c === '\n' || c === '\r') inLineComment = false
            continue
        }
        if (inBlockComment) {
            if (c === '*' && s[i] === '/') {
                i++ // the '/'
                inBlockComment = false
            }
            continue
        }
        if (inString) {
            if (c === '"') inString = false
            continue
        }
        // Outside strings and comments: comment openers
        if (c === '/') {
            if (s[i] === '/') {
                i++
                inLineComment = true
                continue
            }
            if (s[i] === '*') {
                i++
                inBlockComment = true
                continue
            }
        }
        if (c === '"') inString = true
        else if (c === '{') depth++
        else if (c === '}') depth--
        else if (c === '|' && depth === 0) {
            // After this push there are parts.length + 1 parts and the final push adds one: reject past MAX_VARIANTS
            if (parts.length + 2 > MAX_VARIANTS) throw new ShapeError('CapacityOverflow')
            parts.push(trim(s.slice(start, pos)))
            start = pos + c.length
        }
    }
    parts.push(trim(s.slice(start)))
    return parts
}

const wsDouble = ws(double)
const wsPercent = ws(ch('%'))

/** `70%`: the weight, in percent. */
function parseWeightPrefix(input: string): Res<number> {
    const w = wsDouble(input)
    if (!w.ok) return w
    const p = wsPercent(w.rest)
    return p.ok ? done(p.rest, w.value) : p
}

/** A `float%` at the start of `input`: the weight in [0, 1] and the rest. */
function tryParseWeight(input: string): [number, string] | undefined {
    const r = parseWeightPrefix(trimStart(input))
    if (r.ok && Number.isFinite(r.value) && r.value >= 0) return [r.value / 100, r.rest]
    return undefined
}

// ── Named grammar rules ──────────────────────────────────────────────────────

/**
 * A named production rule of a shape grammar. It may declare parameters, and its variants are weighted
 * (stochastic) or guarded (`when(cond): … | else: …`):
 *
 *     Lot --> Extrude(10) Split(Y) { ~1: Floor | 2: Roof }
 *     Facade --> 70% BrickWall | 30% GlassCurtain
 *     Bay --> when(scope.x < 1.2): Wall | else: Window
 *     Spire(n) --> when(n == 0): I("finial") | else: Extrude(scope.y * 0.7) Spire(n - 1)
 */
export interface GrammarRule {
    name: string
    /** The declared parameter names (`Spire(n)`); empty for a plain rule */
    params: string[]
    variants: RuleVariant[]
}

/** The ops of a deterministic (single-variant) rule; empty when it has no variants. */
export function grammarRuleOps(rule: GrammarRule): ShapeOp[] {
    return rule.variants[0]?.ops ?? []
}

/** A `when ( expr ) :` guard at the start of `part`: `undefined` when there is none, throws when it is malformed. */
function tryParseWhen(part: string): [Expr, string] | undefined {
    const trimmed = trimStart(part)
    if (!trimmed.startsWith('when')) return undefined
    const rest = trimmed.slice(4)
    // A keyword, not the start of an identifier (`whenever`)
    if (startsWithIdentChar(rest)) return undefined
    const r = seq(rest, wsOpen, argExpr, wsClose, wsColon)
    if (!r.ok) fail(r)
    return [r.value[1] as Expr, r.rest]
}

/** An `else :` at the start of `part`: the rest, or `undefined`. */
function tryParseElse(part: string): string | undefined {
    const trimmed = trimStart(part)
    if (!trimmed.startsWith('else')) return undefined
    const rest = trimmed.slice(4)
    if (startsWithIdentChar(rest)) return undefined
    const r = wsColon(rest)
    return r.ok ? r.rest : undefined
}

/** The optional `(p1, p2, …)` parameters of a rule head. */
function parseParamDecl(input: string): [string[], string] {
    const open = wsOpen(input)
    if (!open.ok) return [[], input]
    const params: string[] = []
    let remaining = open.rest
    const empty = wsClose(remaining)
    if (empty.ok) return [params, empty.rest]
    for (;;) {
        const p = wsIdentifier(remaining)
        if (!p.ok) fail(p)
        if (params.includes(p.value)) throw parseError(`duplicate rule parameter name: ${p.value}`)
        params.push(p.value)
        if (params.length > MAX_RULE_ARGS) throw new ShapeError('CapacityOverflow')
        const comma = wsComma(p.rest)
        if (comma.ok) {
            remaining = comma.rest
            continue
        }
        const close = wsClose(p.rest)
        if (!close.ok) fail(close)
        return [params, close.rest]
    }
}

/**
 * One top-level grammar statement: a rule, `attr Name = expr` (a knob the host can override), `const Name = expr`
 * (a fixed value), or `style Name [extends Base] { A = 1, B = 2 }` (a named set of attribute overrides). In the
 * serde form a Rust enum would have: `{"Rule": rule}`, `{"Attr": {name, value}}`, `{"Const": {name, value}}`,
 * `{"Style": {name, extends, overrides: [[name, value], …]}}`.
 */
export type Statement =
    | {Rule: GrammarRule}
    | {Attr: {name: string, value: number}}
    | {Const: {name: string, value: number}}
    | {Style: {name: string, extends: string | null, overrides: [string, number][]}}

/** Whether a declaration value is constant: no scope, split or depth variables, no names, no `rand`. */
function isConstExpr(e: Expr): boolean {
    if ('Lit' in e) return true
    if ('Var' in e) return false
    if ('Unary' in e) return isConstExpr(e.Unary[1])
    if ('Binary' in e) return isConstExpr(e.Binary[1]) && isConstExpr(e.Binary[2])
    return e.Call[0] !== 'Rand' && e.Call[1].every(isConstExpr)
}

/** Evaluates a declaration value, which must be a constant expression. */
function constEval(e: Expr, at: string): number {
    if (!isConstExpr(e)) {
        throw parseError(`declaration value must be a constant expression (no variables, no rand): ${debugStr(at)}`)
    }
    return evalExpr(e, {
        scope_size: VEC3_ZERO, split_i: 0, split_n: 1, depth: 0, params: [], globals: new Map(), rng: Pcg64.new(0n, 0n),
    })
}

/** The `Name = expr` list of a style block, up to its closing brace and the end of the input. */
function parseStyleOverrides(input: string): [string, number][] {
    const out: [string, number][] = []
    let remaining = input
    for (;;) {
        const name = wsIdentifier(remaining)
        if (!name.ok) fail(name)
        const eq = wsEq(name.rest)
        if (!eq.ok) fail(eq)
        const value = argExpr(eq.rest)
        if (!value.ok) fail(value)
        out.push([name.value, constEval(value.value, name.value)])
        if (out.length > MAX_SPLIT_SLOTS) throw new ShapeError('CapacityOverflow')
        const comma = wsComma(value.rest)
        if (comma.ok) {
            remaining = comma.rest
            continue
        }
        const close = wsBraceClose(value.rest)
        if (!close.ok) fail(close)
        const after = spaceOrComment(close.rest)
        if (!after.ok) fail(after)
        if (after.rest.length !== 0) throw parseError(`trailing input after style block: ${debugStr(after.rest)}`)
        return out
    }
}

/** Whether `s` starts with keyword `kw` (not followed by an identifier character). */
function startsWithKeyword(s: string, kw: string): boolean {
    return s.startsWith(kw) && !startsWithIdentChar(s.slice(kw.length))
}

/**
 * Parses one top-level statement: a rule, or an `attr`, `const` or `style` declaration. Throws a `ShapeError`.
 *
 *     attr Floors = 4
 *     const FloorH = 3.2
 *     style Poor { Floors = 2, Wear = 0.8 }
 *     style Rich extends Poor { Floors = 6 }
 *     Lot --> Extrude(Floors * FloorH) I("Mass")
 */
export function parseStatement(input: string): Statement {
    const lead = spaceOrComment(input)
    if (!lead.ok) fail(lead)
    const rest = lead.rest
    // Keyword lookahead: `attr` / `const` / `style` not followed by an identifier character
    for (const [kw, isAttr] of [['attr', true], ['const', false]] as const) {
        if (!startsWithKeyword(rest, kw)) continue
        const name = wsIdentifier(rest.slice(kw.length))
        if (!name.ok) fail(name)
        const eq = wsEq(name.rest)
        if (!eq.ok) fail(eq)
        const valueExpr = argExpr(eq.rest)
        if (!valueExpr.ok) fail(valueExpr)
        const after = spaceOrComment(valueExpr.rest)
        if (!after.ok) fail(after)
        if (after.rest.length !== 0) throw parseError(`trailing input after declaration: ${debugStr(after.rest)}`)
        const value = constEval(valueExpr.value, name.value)
        return isAttr ? {Attr: {name: name.value, value}} : {Const: {name: name.value, value}}
    }
    if (startsWithKeyword(rest, 'style')) {
        const name = wsIdentifier(rest.slice('style'.length))
        if (!name.ok) fail(name)
        let afterBase = name.rest
        let base: string | null = null
        const ext = ws(tag('extends'))(name.rest)
        if (ext.ok) {
            const b = wsIdentifier(ext.rest)
            if (!b.ok) fail(b)
            afterBase = b.rest
            base = b.value
        }
        const open = wsBraceOpen(afterBase)
        if (!open.ok) fail(open)
        const overrides = parseStyleOverrides(open.rest)
        return {Style: {name: name.value, extends: base, overrides}}
    }
    return {Rule: parseRule(input)}
}

/**
 * Parses a whole named grammar rule. Throws a `ShapeError`. The forms:
 * - deterministic: `Name --> op op ...`
 * - stochastic: `Name --> 70% ops | 30% ops`, optionally `| else: ops` for the remaining probability (weights read
 *   as percentages)
 * - guarded: `Name --> when(cond): ops | when(cond): ops | else: ops`
 * - with parameters: `Name(a, b) --> ...`
 *
 * Weighted and guarded variants cannot mix in one rule.
 */
export function parseRule(input: string): GrammarRule {
    const lead = spaceOrComment(input)
    if (!lead.ok) fail(lead)
    const name = wsIdentifier(lead.rest)
    if (!name.ok) fail(name)
    const [params, afterParams] = parseParamDecl(name.rest)
    const arrow = ws(tag('-->'))(afterParams)
    if (!arrow.ok) fail(arrow)

    // The body's top-level `|` separates the alternatives
    const parts = splitTopLevelPipe(arrow.rest)
    const variants: RuleVariant[] = []
    const multi = parts.length > 1
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i]
        const isLast = i + 1 === parts.length
        const when = tryParseWhen(part)
        if (when) {
            variants.push({selector: {When: when[0]}, ops: parseOps(when[1])})
            continue
        }
        const elseRest = tryParseElse(part)
        if (elseRest !== undefined) {
            if (!isLast) throw parseError('`else:` must be the last variant')
            variants.push({selector: 'Else', ops: parseOps(elseRest)})
            continue
        }
        const weight = tryParseWeight(part)
        if (weight) variants.push({selector: {Weight: weight[0]}, ops: parseOps(weight[1])})
        else if (multi) {
            throw parseError(`rule alternative needs a 'weight%', 'when(..):', or 'else:' prefix: ${debugStr(part)}`)
        } else variants.push({selector: {Weight: 1}, ops: parseOps(part)})
    }

    // Weighted rules may end with `else:` (the remaining probability, weights read as percentages); guarded rules
    // must not have weights
    const nWeight = variants.filter(v => typeof v.selector !== 'string' && 'Weight' in v.selector).length
    const nWhen = variants.filter(v => typeof v.selector !== 'string' && 'When' in v.selector).length
    const hasElse = variants.some(v => v.selector === 'Else')
    if (nWeight > 0 && nWhen > 0) throw parseError('rule mixes weighted and guarded variants')
    if (nWeight > 0 && hasElse) {
        // Rust's `f64` sum starts at -0.0
        let used = -0
        for (const v of variants) if (typeof v.selector !== 'string' && 'Weight' in v.selector) used += v.selector.Weight
        const remainder = 1 - used
        if (remainder <= 1e-9) {
            throw parseError(`\`else:\` has no probability mass left (weights already sum to ${displayF64Fixed0(used * 100)}%)`)
        }
        variants[variants.length - 1].selector = {Weight: remainder}
    }
    return {name: name.value, params, variants}
}
