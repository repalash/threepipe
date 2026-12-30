// Rust standard-library behaviour the port depends on: `f64` Display, `str` Debug, `char` classes and `str::trim`.
// Ported from Rust 1.100 core (MIT OR Apache-2.0, the Rust Project Developers): core/src/fmt (Debug for str,
// float Display), core/src/char/methods.rs (is_alphabetic, is_alphanumeric, is_whitespace, escape_debug_ext).
// The Unicode tables are the JavaScript engine's (`\p{…}`), not Rust's: Rust 1.100 has Unicode 18, Node 24 has 17,
// so a code point assigned in between is classed differently. ASCII and long-assigned characters agree.
const alphabetic = /^\p{Alphabetic}$/u;
const numeric = /^[\p{Nd}\p{Nl}\p{No}]$/u;
const whiteSpace = /^\p{White_Space}$/u;
// The classes Rust's `escape_debug_ext` escapes besides the special escapes: control, private use, white space,
// grapheme extenders (above U+02FF), default ignorables and format controls (above U+00AC), unassigned
const escaped = /^[\p{Cc}\p{Co}\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cn}]$/u;
const graphemeExtend = /^\p{Grapheme_Extend}$/u;
/** Rust's `char::is_alphabetic` for one code point. */
export function isAlphabetic(c) {
    const cp = c.codePointAt(0);
    if (cp >= 0x61 && cp <= 0x7a || cp >= 0x41 && cp <= 0x5a)
        return true;
    if (cp <= 0xa9)
        return false;
    return alphabetic.test(c);
}
/** Rust's `char::is_alphanumeric` for one code point. */
export function isAlphanumeric(c) {
    const cp = c.codePointAt(0);
    if (cp >= 0x61 && cp <= 0x7a || cp >= 0x41 && cp <= 0x5a || cp >= 0x30 && cp <= 0x39)
        return true;
    if (cp <= 0xa9)
        return false;
    return alphabetic.test(c) || numeric.test(c);
}
/** Rust's `char::is_whitespace` (the Unicode White_Space property) for one code point. */
export function isWhitespace(c) {
    const cp = c.codePointAt(0);
    if (cp === 0x20 || cp >= 0x09 && cp <= 0x0d)
        return true;
    if (cp <= 0x84)
        return false;
    return whiteSpace.test(c);
}
/** The first code point of `s` (a whole surrogate pair), or `undefined` when `s` is empty. */
export function firstChar(s) {
    if (s.length === 0)
        return undefined;
    const cp = s.codePointAt(0);
    return cp > 0xffff ? s.slice(0, 2) : s[0];
}
/** Rust's `str::trim_start`: drops leading Unicode white space (JavaScript's `trimStart` also drops U+FEFF). */
export function trimStart(s) {
    let i = 0;
    while (i < s.length) {
        const c = firstChar(s.slice(i));
        if (!isWhitespace(c))
            break;
        i += c.length;
    }
    return s.slice(i);
}
/** Rust's `str::trim_end`. */
export function trimEnd(s) {
    let end = s.length;
    while (end > 0) {
        const code = s.charCodeAt(end - 1);
        const size = code >= 0xdc00 && code <= 0xdfff && end > 1 && s.charCodeAt(end - 2) >= 0xd800 && s.charCodeAt(end - 2) <= 0xdbff ? 2 : 1;
        if (!isWhitespace(s.slice(end - size, end)))
            break;
        end -= size;
    }
    return s.slice(0, end);
}
/** Rust's `str::trim`. */
export function trim(s) {
    return trimEnd(trimStart(s));
}
/** The length of `s` in UTF-8 bytes (Rust's `str::len`). */
export function utf8Length(s) {
    let n = 0;
    for (const c of s) {
        const cp = c.codePointAt(0);
        n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    }
    return n;
}
/** Rust's `format!("{:?}", s)` for a `&str`: quoted, with Rust's escapes. */
export function debugStr(s) {
    let out = '"';
    for (const c of s) {
        const cp = c.codePointAt(0);
        if (c === '"')
            out += '\\"';
        else if (c === '\\')
            out += '\\\\';
        else if (c === '\n')
            out += '\\n';
        else if (c === '\t')
            out += '\\t';
        else if (c === '\r')
            out += '\\r';
        else if (cp === 0)
            out += '\\0';
        else if (cp >= 0x20 && cp <= 0x7e || cp === 0xff9e || cp === 0xff9f)
            out += c;
        else if (cp >= 0xd800 && cp <= 0xdfff // a lone surrogate (no Rust `char` is one)
            || escaped.test(c) || cp > 0x2ff && graphemeExtend.test(c))
            out += '\\u{' + cp.toString(16) + '}';
        else
            out += c;
    }
    return out + '"';
}
/** The shortest round-trip decimal digits of a finite, non-zero `|v|` and the exponent of its first digit. */
function shortestDigits(v) {
    const [mantissa, exponent] = Math.abs(v).toExponential().split('e');
    return { digits: mantissa.replace('.', ''), exponent: parseInt(exponent, 10) };
}
/**
 * Rust's `format!("{}", v)` for an `f64`: the shortest digits that round-trip, never in exponent form
 * (`1e21` prints as `1000000000000000000000`), `1.0` as `1`, `-0.0` as `-0`, and `NaN`, `inf`, `-inf`.
 */
export function displayF64(v) {
    if (Number.isNaN(v))
        return 'NaN';
    if (v === Infinity)
        return 'inf';
    if (v === -Infinity)
        return '-inf';
    const sign = v < 0 || Object.is(v, -0) ? '-' : '';
    if (v === 0)
        return sign + '0';
    const { digits, exponent } = shortestDigits(v);
    const point = exponent + 1; // digits before the decimal point
    if (point <= 0)
        return sign + '0.' + '0'.repeat(-point) + digits;
    if (point >= digits.length)
        return sign + digits + '0'.repeat(point - digits.length);
    return sign + digits.slice(0, point) + '.' + digits.slice(point);
}
/** Rust's `format!("{:.0}", v)` for a finite `f64`: rounded to an integer, ties to even, `-0` kept. */
export function displayF64Fixed0(v) {
    if (!Number.isFinite(v))
        return displayF64(v);
    const floor = Math.floor(v);
    const fraction = v - floor; // exact for every double
    const r = fraction < 0.5 ? floor : fraction > 0.5 ? floor + 1 : floor % 2 === 0 ? floor : floor + 1;
    const sign = v < 0 || Object.is(v, -0) ? '-' : '';
    return sign + BigInt(Math.abs(r)).toString();
}
