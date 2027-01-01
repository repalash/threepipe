// The subset of nom 8.0.0 that symbios-shape's parser uses, on strings, with nom's error positions and codes.
// Ported from nom 8.0.0 (MIT, Copyright (c) 2014-2019 Geoffroy Couprie): bytes/mod.rs, character/complete.rs,
// combinator/mod.rs, branch/mod.rs, multi/mod.rs, number/complete.rs (recognize_float, double), error.rs, internal.rs.
// The input is the rest of the text as a string (a Rust `&str` slice); a character is a code point (a Rust `char`).

import {debugStr, firstChar} from './fmt.js'

/** nom's `ErrorKind`: the parser that failed (the ones this parser can produce). */
export type ErrorKind = 'Tag' | 'Char' | 'Alpha' | 'Digit' | 'TooLarge' | 'Verify' | 'Float' | 'TakeWhile1'
    | 'TakeWhileMN' | 'TakeUntil' | 'MultiSpace' | 'Many0'

/** A parse that worked: the input left over and the value. */
export interface Done<T> {
    ok: true
    rest: string
    value: T
}

/** nom's `Err::Error` (a recoverable miss: `alt` tries the next branch) or `Err::Failure` (fatal, from `cut`). */
export interface NomErr {
    ok: false
    failure: boolean
    /** The input where it failed (nom's `Error::input`) */
    input: string
    code: ErrorKind
}

/** nom's `IResult` */
export type Res<T> = Done<T> | NomErr

/** A parser: a function of the input. */
export type Parser<T> = (input: string) => Res<T>

/** A successful result. */
export function done<T>(rest: string, value: T): Done<T> {
    return {ok: true, rest, value}
}

/** nom's `Err::Error(Error::new(input, code))`. */
export function error(input: string, code: ErrorKind): NomErr {
    return {ok: false, failure: false, input, code}
}

/** nom's `Err::Failure(Error::new(input, code))`. */
export function failure(input: string, code: ErrorKind): NomErr {
    return {ok: false, failure: true, input, code}
}

/** nom's `Display` of an `Err`, e.g. `Parsing Error: Error { input: "x)", code: Char }`. */
export function nomErrToString(e: NomErr): string {
    return `Parsing ${e.failure ? 'Failure' : 'Error'}: Error { input: ${debugStr(e.input)}, code: ${e.code} }`
}

/** `char(c)`: one given character. */
export function ch(c: string): Parser<string> {
    return input => input.startsWith(c) ? done(input.slice(c.length), c) : error(input, 'Char')
}

/** `tag(t)`: a given string. */
export function tag(t: string): Parser<string> {
    return input => input.startsWith(t) ? done(input.slice(t.length), t) : error(input, 'Tag')
}

/** `tag_no_case(t)` for an ASCII `t`. */
export function tagNoCase(t: string): Parser<string> {
    return input => {
        if (input.length < t.length) return error(input, 'Tag')
        const head = input.slice(0, t.length)
        // Only ASCII letters lowercase to the ASCII letters of `t` (Rust's `char::to_lowercase`), so ASCII folding is exact
        for (let i = 0; i < t.length; i++) {
            const a = head.charCodeAt(i), b = t.charCodeAt(i)
            const la = a >= 0x41 && a <= 0x5a ? a + 32 : a, lb = b >= 0x41 && b <= 0x5a ? b + 32 : b
            if (la !== lb) return error(input, 'Tag')
        }
        return done(input.slice(t.length), head)
    }
}

/** The length in UTF-16 units of the leading characters of `input` that match `pred`, at most `max` characters. */
function spanWhile(input: string, pred: (c: string) => boolean, max = Infinity): {length: number, count: number} {
    let i = 0, count = 0
    while (i < input.length && count < max) {
        const c = firstChar(input.slice(i))!
        if (!pred(c)) break
        i += c.length
        count++
    }
    return {length: i, count}
}

/** `take_while(pred)`: zero or more matching characters. */
export function takeWhile(pred: (c: string) => boolean): Parser<string> {
    return input => {
        const {length} = spanWhile(input, pred)
        return done(input.slice(length), input.slice(0, length))
    }
}

/** `take_while1(pred)`: one or more matching characters. */
export function takeWhile1(pred: (c: string) => boolean): Parser<string> {
    return input => {
        const {length} = spanWhile(input, pred)
        return length === 0 ? error(input, 'TakeWhile1') : done(input.slice(length), input.slice(0, length))
    }
}

/** `take_while_m_n(m, n, pred)`: `m` to `n` matching characters (it stops after `n`). */
export function takeWhileMN(m: number, n: number, pred: (c: string) => boolean): Parser<string> {
    return input => {
        const {length, count} = spanWhile(input, pred, n)
        return count < m ? error(input, 'TakeWhileMN') : done(input.slice(length), input.slice(0, length))
    }
}

/** `take_until(t)`: everything before the first `t` (which is not consumed). */
export function takeUntil(t: string): Parser<string> {
    return input => {
        const at = input.indexOf(t)
        return at < 0 ? error(input, 'TakeUntil') : done(input.slice(at), input.slice(0, at))
    }
}

function isMultispace(c: string): boolean {
    return c === ' ' || c === '\t' || c === '\r' || c === '\n'
}

/** `multispace1`: one or more of space, tab, CR and LF. */
export function multispace1(input: string): Res<string> {
    const {length} = spanWhile(input, isMultispace)
    return length === 0 ? error(input, 'MultiSpace') : done(input.slice(length), input.slice(0, length))
}

function isDigit(c: string): boolean {
    return c >= '0' && c <= '9' && c.length === 1
}

/** `digit1`: one or more ASCII digits. */
export function digit1(input: string): Res<string> {
    const {length} = spanWhile(input, isDigit)
    return length === 0 ? error(input, 'Digit') : done(input.slice(length), input.slice(0, length))
}

/** `cut(p)`: turns a miss of `p` into a failure. */
export function cut<T>(p: Parser<T>): Parser<T> {
    return input => {
        const r = p(input)
        return r.ok || r.failure ? r : failure(r.input, r.code)
    }
}

/** `opt(p)`: `p`'s value, or `undefined` (at the same input) when `p` misses. */
export function opt<T>(p: Parser<T>): Parser<T | undefined> {
    return input => {
        const r = p(input)
        if (r.ok) return r
        return r.failure ? r : done(input, undefined)
    }
}

/** `map(p, f)`. */
export function map<T, U>(p: Parser<T>, f: (v: T) => U): Parser<U> {
    return input => {
        const r = p(input)
        return r.ok ? done(r.rest, f(r.value)) : r
    }
}

/** `preceded(a, b)`: `b`'s value after `a`. */
export function preceded<A, B>(a: Parser<A>, b: Parser<B>): Parser<B> {
    return input => {
        const ra = a(input)
        return ra.ok ? b(ra.rest) : ra
    }
}

/** `terminated(a, b)`: `a`'s value, followed by `b`. */
export function terminated<A, B>(a: Parser<A>, b: Parser<B>): Parser<A> {
    return input => {
        const ra = a(input)
        if (!ra.ok) return ra
        const rb = b(ra.rest)
        return rb.ok ? done(rb.rest, ra.value) : rb
    }
}

/** `delimited(a, b, c)`: `b`'s value between `a` and `c`. */
export function delimited<A, B, C>(a: Parser<A>, b: Parser<B>, c: Parser<C>): Parser<B> {
    return input => {
        const ra = a(input)
        if (!ra.ok) return ra
        const rb = b(ra.rest)
        if (!rb.ok) return rb
        const rc = c(rb.rest)
        return rc.ok ? done(rc.rest, rb.value) : rc
    }
}

/** A tuple of two parsers in sequence (nom's `(a, b)`). */
export function pair<A, B>(a: Parser<A>, b: Parser<B>): Parser<[A, B]> {
    return input => {
        const ra = a(input)
        if (!ra.ok) return ra
        const rb = b(ra.rest)
        return rb.ok ? done(rb.rest, [ra.value, rb.value]) : rb
    }
}

/** `alt((a, b, …))`: the first branch that does not miss; when all miss, the last branch's error. */
export function alt<T>(...ps: Parser<T>[]): Parser<T> {
    return input => {
        let last: NomErr | undefined
        for (const p of ps) {
            const r = p(input)
            if (r.ok || r.failure) return r
            last = r
        }
        return last!
    }
}

/** `many0(p)`: zero or more `p`; a `p` that consumes nothing is nom's `Many0` error. */
export function many0<T>(p: Parser<T>): Parser<T[]> {
    return input => {
        const acc: T[] = []
        let i = input
        for (;;) {
            const r = p(i)
            if (!r.ok) return r.failure ? r : done(i, acc)
            if (r.rest.length === i.length) return error(i, 'Many0')
            i = r.rest
            acc.push(r.value)
        }
    }
}

/** `verify(p, pred)`: `p`'s value when `pred` accepts it, else a `Verify` miss at `p`'s input. */
export function verify<T>(p: Parser<T>, pred: (v: T) => boolean): Parser<T> {
    return input => {
        const r = p(input)
        if (!r.ok) return r
        return pred(r.value) ? r : error(input, 'Verify')
    }
}

/**
 * `recognize_float`: an optional sign, digits with an optional fraction or a fraction alone, and an optional
 * exponent whose digits are cut (`1e` is a failure).
 */
export function recognizeFloat(input: string): Res<string> {
    let i = input
    if (i.startsWith('+') || i.startsWith('-')) i = i.slice(1)
    const int = digit1(i)
    if (int.ok) {
        i = int.rest
        if (i.startsWith('.')) {
            i = i.slice(1)
            const frac = digit1(i)
            if (frac.ok) i = frac.rest
        }
    } else {
        if (!i.startsWith('.')) return error(i, 'Char')
        const frac = digit1(i.slice(1))
        if (!frac.ok) return frac
        i = frac.rest
    }
    if (i.startsWith('e') || i.startsWith('E')) {
        let j = i.slice(1)
        if (j.startsWith('+') || j.startsWith('-')) j = j.slice(1)
        const exp = digit1(j)
        if (!exp.ok) return failure(exp.input, exp.code)
        i = exp.rest
    }
    return done(i, input.slice(0, input.length - i.length))
}

/** `recognize_float_or_exceptions`: a float, or `nan`, `infinity`, `inf` in any case. */
function recognizeFloatOrExceptions(input: string): Res<string> {
    const r = recognizeFloat(input)
    if (r.ok) return r
    if (r.failure) return failure(input, 'Float')
    for (const t of ['nan', 'infinity', 'inf']) {
        const e = tagNoCase(t)(input)
        if (e.ok) return e
    }
    return error(input, 'Float')
}

/** Rust's `str::parse::<f64>` of a string `recognize_float_or_exceptions` accepted (always valid). */
function parseF64(s: string): number {
    const lower = s.toLowerCase()
    if (lower === 'nan') return NaN
    if (lower === 'inf' || lower === 'infinity') return Infinity
    return Number(s) // the same correctly rounded value as Rust's parser, for this grammar of decimals
}

/** nom's `double`: a float in text (signs, exponents, `nan` and `inf` too). */
export function double(input: string): Res<number> {
    const r = recognizeFloatOrExceptions(input)
    return r.ok ? done(r.rest, parseF64(r.value)) : r
}
