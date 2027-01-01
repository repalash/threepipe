import type {IObject3D} from 'threepipe'

// The grammar engine is the built generators package, loaded at run time (the examples are compiled file by file and
// must not compile it again). Only what this example uses of it is typed here; all of it: generators/src/lib/grammar.

/** The box a rule is given: its corner, its turn and its size (metres) */
export interface Scope {position: number[], rotation: number[], size: number[]}

/** A box in the tree of a derivation: the rule that got it, in the box it was cut from; which of the rule's variants it took */
export interface Trace {rule: string, scope: Scope, up: Trace | null, branch?: number}

/** A piece: its box, the name of its mesh, and its outline when that is no rectangle */
export interface Terminal {scope: Scope, mesh_id: string, face_profile: unknown, material: {id: string} | null}
export interface ShapeModel {terminals: Terminal[]}

export interface GrammarText {
    attrs: {name: string, value: number}[]
    params: Record<string, {min: number, max: number, step?: number, label?: string}>
    lot?: [number, number]
    seed?: number
    root?: string
}

export interface Interpreter {
    seed: number
    /** set to an array, a derivation keeps where each piece came from */
    traces: Trace[] | null
    setAttr(name: string, value: number): void
    derive(lot: Scope, root: string): ShapeModel
}

export interface Engine {
    parseGrammarText(text: string): GrammarText
    grammarInterpreter(grammar: GrammarText): Interpreter
    scopeNew(position: number[], rotation: number[], size: number[]): Scope
    /** rules in plain words */
    explainRules(text: string, rules: {rule: string, branch: number}[]): {says: string[], text: string}[]
    plainName(id: string): string
    grammarRegistry(data: object, threepipe: object, pieces: Map<string, object>): {registry: object}
    /** the pieces as three.js objects; each one's `userData.terminals` are the pieces it draws */
    buildObject(threepipe: object, model: ShapeModel, registry: object, options?: {instancing?: boolean}): IObject3D
}
