// Ported from symbios-shape 0.5.0 src/error.rs (MIT, TheJanusStream)
//
// The error of the parser and the interpreter. Its variants cover three kinds of failure:
// - parse failures: `ParseError` carries a message from the parser, with the input where it failed;
// - numeric and structural validation: `InvalidNumericValue`, `EmptySplit`, `InvalidFloatingSize`, `SplitOverflow`,
//   `NoFloatingSlots`, `UnknownCompSelector`, `OffsetTooLarge`, `InvalidRoofAngle`, `InvalidAlignTarget`, for
//   grammars whose geometry is not well-defined;
// - safety caps: `CapacityOverflow` and `DepthLimitExceeded`, when a grammar goes past the bounded queue, terminal,
//   op-count, identifier or recursion limits.

import {displayF64} from './fmt.js'

/** The variants of `ShapeError` and the payload each carries (`undefined` for none). */
export interface ShapeErrorValues {
    ParseError: string
    InvalidNumericValue: undefined
    CapacityOverflow: undefined
    EmptySplit: undefined
    /** A float (f64) */
    InvalidFloatingSize: number
    /** A float (f64) */
    SplitOverflow: number
    NoFloatingSlots: undefined
    UnknownCompSelector: string
    /** An integer (usize) */
    DepthLimitExceeded: number
    Internal: string
    OffsetTooLarge: undefined
    /** A float (f64) */
    InvalidRoofAngle: number
    InvalidAlignTarget: undefined
    UnknownIdentifier: string
    ArityMismatch: string
    ExprEval: string
}

/** A variant name of `ShapeError` */
export type ShapeErrorKind = keyof ShapeErrorValues

/** The message of each variant, as error.rs's `#[error(...)]` attributes write it. */
function display(kind: ShapeErrorKind, value: string | number | undefined): string {
    switch (kind) {
    case 'ParseError': return `Parse error: ${value}`
    case 'InvalidNumericValue': return 'Non-finite numeric value detected (NaN/Inf)'
    case 'CapacityOverflow': return 'Scope capacity overflow'
    case 'EmptySplit': return 'Split sizes are empty'
    case 'InvalidFloatingSize': return `Split floating size must be positive: ${displayF64(value as number)}`
    case 'SplitOverflow': return `Split absolute sizes exceed scope dimension ${displayF64(value as number)}`
    case 'NoFloatingSlots': return 'No floating slots to absorb remainder in split'
    case 'UnknownCompSelector': return `Comp selector '${value}' not recognised`
    case 'DepthLimitExceeded': return `Derivation depth limit ${value} exceeded`
    case 'Internal': return `Internal error: ${value}`
    case 'OffsetTooLarge': return 'Offset inset distance exceeds scope dimension'
    case 'InvalidRoofAngle': return `Roof angle must be in (0°, 90°): got ${displayF64(value as number)}`
    case 'InvalidAlignTarget': return 'Align target vector must be non-zero'
    case 'UnknownIdentifier': return `Unknown identifier '${value}' (not a parameter, attribute, or constant)`
    case 'ArityMismatch': return `Rule call arity mismatch: ${value}`
    case 'ExprEval': return `Expression evaluation failed: ${value}`
    }
}

/**
 * The error of every fallible function of the parser and the interpreter (Rust's `ShapeError`): `kind` is the
 * variant, `value` its payload, and `message` the text Rust's `to_string()` gives.
 */
export class ShapeError<K extends ShapeErrorKind = ShapeErrorKind> extends Error {
    readonly kind: K
    readonly value: ShapeErrorValues[K]
    /** the rule that was being applied, and the size of its box (not in the Rust version, and so not in `message`) */
    at?: {rule: string, size: number[]}

    constructor(kind: K, ...value: ShapeErrorValues[K] extends undefined ? [] : [ShapeErrorValues[K]]) {
        const v = value[0] as ShapeErrorValues[K]
        super(display(kind, v))
        this.name = 'ShapeError'
        this.kind = kind
        this.value = v
    }

    /** Whether `other` is the same variant with the same payload (Rust's `PartialEq`: a NaN payload is never equal). */
    equals(other: ShapeError): boolean {
        return this.kind === other.kind && this.value === other.value
    }
}

/** `ShapeError::ParseError(message)` */
export function parseError(message: string): ShapeError<'ParseError'> {
    return new ShapeError('ParseError', message)
}

/** Whether `e` is a `ShapeError`, optionally of one variant. */
export function isShapeError<K extends ShapeErrorKind>(e: unknown, kind?: K): e is ShapeError<K> {
    return e instanceof ShapeError && (kind === undefined || e.kind === kind)
}
