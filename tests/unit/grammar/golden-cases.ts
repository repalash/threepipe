/**
 * The cases of the golden tests (tests/unit/grammar/golden): an interpreter from a case's setup, and glibc's libm
 * results (libm-glibc.json.gz of golden/files.mjs, recorded by golden/record-libm.mjs) plugged into the port's `libm`.
 */
// @ts-expect-error a script without types
import {remote, remoteFiles} from './golden/files.mjs'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {Interpreter, libm, parseOps, parseRule, parseStatement, type Scope, type ShapeOp} from '../../../generators/src/lib/grammar/index.js'

export type Setup = {stmt: string} | {rule: string} | {ops: [string, string]} | {weighted: [string, [number, string][]]}
    | {def: [string, string[], [number, string][]]} | {ast: [string, ShapeOp[]]} | {weighted_ast: [string, [number, ShapeOp[]][]]}

export interface DeriveCase {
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

export interface ErrJson {kind: string, message: string}

export const fixtures = join(import.meta.dirname, 'fixtures')
export {remote, remoteFiles}

/** The interpreter of a case, as the golden crate's `build` makes it */
export function build(c: DeriveCase): Interpreter {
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

type LibmName = 'sin' | 'cos' | 'tan' | 'atan' | 'acos' | 'sinf' | 'cosf'

/** glibc's results for the inputs the corpus passes to the transcendental functions (hex f64 bits) */
const glibc: Record<LibmName | 'pow', Record<string, string>> = JSON.parse(gunzipSync(readFileSync(join(remote, 'libm-glibc.json.gz'))).toString('utf8'))

export function bits(x: number): string {
    const v = new DataView(new ArrayBuffer(8))
    v.setFloat64(0, x)
    return v.getBigUint64(0).toString(16).padStart(16, '0')
}

export function fromBits(h: string): number {
    const v = new DataView(new ArrayBuffer(8))
    v.setBigUint64(0, BigInt('0x' + h))
    return v.getFloat64(0)
}

/** Runs `f` with the engine's `libm` giving glibc's results (a missing input fails the test) */
export function withGlibc<T>(f: () => T): T {
    const saved = {...libm}
    for (const name of ['sin', 'cos', 'tan', 'atan', 'acos', 'sinf', 'cosf'] as const) {
        libm[name] = (x: number) => {
            const h = glibc[name]?.[bits(x)]
            if (h === undefined) throw new Error(`no glibc ${name}(${x}): run golden/record-libm.mjs`)
            return fromBits(h)
        }
    }
    try {
        return f()
    } finally {
        Object.assign(libm, saved)
    }
}

const dv32 = new DataView(new ArrayBuffer(4))

/** An f32 value's bits (`f32::to_bits`) */
export function f32Bits(x: number): number {
    dv32.setFloat32(0, x)
    return dv32.getUint32(0)
}

/** An f32 value from its bits */
export function f32FromBits(b: number): number {
    dv32.setUint32(0, b)
    return dv32.getFloat32(0)
}
