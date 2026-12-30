// Ported from symbios-shape 0.5.0 src/interpreter.rs (MIT, TheJanusStream): the safety caps (lines 29–37), the work
// queue item (45–73), `eval_expr` (75–97) and `select_variant` (1700–1766). Shared by the interpreter's files.
import { ShapeError } from './error.js';
import { evalExpr } from './expr.js';
/** The deepest rule recursion of a derivation (`Interpreter.max_depth`'s default) */
export const MAX_DEPTH = 64;
/** The most work items waiting in the queue */
export const MAX_QUEUE = 100000;
/** The most terminals of a derivation (`Interpreter.max_terminals`'s default) */
export const MAX_TERMINALS = 100000;
/** The most children one `Split` may make once its rhythm groups are flattened */
export const MAX_SPLIT_CHILDREN = 4096;
/** The most points one `Scatter` may make */
export const MAX_SCATTER_POINTS = 1024;
/** A first-in first-out queue (Rust's `VecDeque` as the interpreter uses it): O(1) push and pop. */
export class WorkQueue {
    constructor() {
        this._items = [];
        this._head = 0;
    }
    /** The number of waiting items. */
    get length() {
        return this._items.length - this._head;
    }
    /** Where the next item goes, for `since` (until the next `popFront`) */
    get mark() { return this._items.length; }
    /** The items added since a mark */
    since(mark) { return this._items.slice(mark); }
    /** Adds an item at the back. */
    pushBack(item) {
        this._items.push(item);
    }
    /** Takes the front item, or `undefined` when empty. */
    popFront() {
        if (this._head >= this._items.length)
            return undefined;
        const item = this._items[this._head];
        this._items[this._head++] = undefined;
        if (this._head > 1024 && this._head * 2 > this._items.length) {
            this._items = this._items.slice(this._head);
            this._head = 0;
        }
        return item;
    }
}
/** Evaluates one argument expression against the current shape's context. */
export function evalIn(e, scope, splitI, splitN, depth, params, globals, rng) {
    const ctx = { scope_size: scope.size, split_i: splitI, split_n: splitN, depth, params, globals, rng };
    return evalExpr(e, ctx);
}
/**
 * Picks the ops of a variant. Weighted rules draw from the shape's stream; guarded rules evaluate their `when`
 * conditions from the top in the shape's context and take the first true one (or the trailing `else`). A guarded
 * rule with no true guard and no `else` picks nothing: the shape vanishes, as with an empty successor.
 */
export function selectVariant(variants, scope, splitI, splitN, depth, params, globals, rng) {
    if (variants.length === 0)
        return [];
    const guarded = variants.some(v => v.selector === 'Else' || 'When' in v.selector);
    if (guarded) {
        for (const v of variants) {
            const s = v.selector;
            if (s === 'Else')
                return v.ops;
            if ('When' in s) {
                const hit = evalIn(s.When, scope, splitI, splitN, depth, params, globals, rng);
                if (hit !== 0)
                    return v.ops;
            }
            else
                throw new ShapeError('ParseError', 'rule mixes weighted and guarded variants');
        }
        return [];
    }
    if (variants.length === 1)
        return variants[0].ops;
    // Rust's `f64` sum starts at -0.0
    let total = -0;
    for (const v of variants)
        total += typeof v.selector !== 'string' && 'Weight' in v.selector ? v.selector.Weight : 0;
    const r = rng.randomF64() * total;
    let acc = 0;
    for (const v of variants) {
        if (typeof v.selector !== 'string' && 'Weight' in v.selector) {
            acc += v.selector.Weight;
            if (r < acc)
                return v.ops;
        }
    }
    return variants[variants.length - 1].ops;
}
/**
 * Rust's `f64::clamp`, which panics (here: throws a plain `Error`, not a `ShapeError`) when `min > max` or either is
 * NaN.
 */
export function clampF64(v, min, max) {
    if (!(min <= max))
        throw new Error(`min > max, or either was NaN. min = ${debugF64(min)}, max = ${debugF64(max)}`);
    let x = v;
    if (x < min)
        x = min;
    if (x > max)
        x = max;
    return x;
}
/** Rust's `{:?}` of an f64 (`1.0`, `0.5`, `NaN`, `inf`), for panic messages. */
function debugF64(v) {
    if (Number.isNaN(v))
        return 'NaN';
    if (!Number.isFinite(v))
        return v > 0 ? 'inf' : '-inf';
    const s = String(v);
    return /[.e]/.test(s) ? s : s + '.0';
}
/** Rust's `f64::to_radians`: `v * (π / 180)`. */
export function toRadians(v) {
    return v * (Math.PI / 180);
}
/** Rust's `f64::max`: NaN is ignored (the other value is returned); −0 is below +0 (aarch64's `fmaxnm`). */
export function maxF64(a, b) {
    if (Number.isNaN(a))
        return b;
    if (Number.isNaN(b))
        return a;
    return Math.max(a, b);
}
/** Rust's `f64::min`: NaN is ignored; −0 is below +0. */
export function minF64(a, b) {
    if (Number.isNaN(a))
        return b;
    if (Number.isNaN(b))
        return a;
    return Math.min(a, b);
}
