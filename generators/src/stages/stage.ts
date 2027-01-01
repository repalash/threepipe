/**
 * Post stages of a grammar module: code that runs on a derived model after buildObject, fed its terminals, for detail a
 * grammar's boxes and pieces do not give (fittings on the doors, rope on a ridge, cut reed ends, pavers, a meadow).
 * A registry names them in `post` (generators/grammars/<name>.json): `"post": ["details"]`, or with options
 * `"post": [{"stage": "details", "ids": {...}, "materials": {...}}]`. A stage draws with registry materials (by id: a
 * role's id from the options' `materials`, else the role's own name; a role the registry has no material for gets
 * the stage's default spec), may leave terminals out of the build (those it replaces), and adds its meshes to the
 * built group (in the lot's frame, before the module centres it).
 *
 * The meshes a stage adds share their geometries across builds (one per threepipe namespace and shape), so a host that
 * pools instances by geometry and material (Gablecrown's buildings view) draws all of a town's fittings in a few draws.
 */
import type {Material, Object3D} from 'threepipe'
import type {GrammarMaterialData, Terminal} from '../lib/grammar/index.js'
import type {Threepipe} from '../lib/pixels.js'

/** A registry's `post` entry: a stage's name, or its name and options */
export type GrammarPostEntry = string | {stage: string, [option: string]: unknown}

/** What a stage's run gets */
export interface GrammarStageContext {
    tp: Threepipe
    /** the built group (the lot's frame: x from 0 to width, z from 0 to depth) */
    root: Object3D
    /** all the model's terminals (those left out of the build included) */
    terminals: readonly Terminal[]
    /** the material of a role (the registry's, through the options' `materials`; else the stage's default) */
    material: (role: string) => Material
    seed: number
    params: Record<string, any>
    options: Record<string, unknown>
}

export interface GrammarStage {
    name: string
    /** the roles it draws with and the material each gets when the registry has none */
    materials: Record<string, GrammarMaterialData>
    /** the options it takes (besides `stage`), checked when a registry is read */
    options?: string[]
    /** a terminal it replaces: left out of buildObject */
    drops?: (t: Terminal, options: Record<string, unknown>) => boolean
    run: (ctx: GrammarStageContext) => void
}

/** A post entry as its stage name and options */
export function postEntry(e: GrammarPostEntry): {stage: string, options: Record<string, unknown>} {
    if (typeof e === 'string') return {stage: e, options: {}}
    const {stage, ...options} = e
    return {stage, options}
}

/** The material id of a role: the options' `materials[role]`, else the role */
export function roleMaterialId(options: Record<string, unknown>, role: string): string {
    const m = options.materials as Record<string, string> | undefined
    return m?.[role] ?? role
}

/**
 * The mesh ids a stage reads for a kind of terminal: the options' `ids[kind]` (one or a list), else the kind. An id
 * `<mesh>/<material>` is that mesh in that material only (a chimney's cap of one material, not every SmokeCap)
 */
export function roleMeshIds(options: Record<string, unknown>, kind: string): string[] {
    const ids = options.ids as Record<string, string | string[]> | undefined
    const v = ids?.[kind]
    return v === undefined ? [kind] : Array.isArray(v) ? v : [v]
}

/** Per threepipe namespace, a value made once (the stages' shared geometries) */
const shared = new WeakMap<object, Map<string, unknown>>()
export function sharedOf<T>(tp: Threepipe, key: string, make: () => T): T {
    let m = shared.get(tp)
    if (!m) shared.set(tp, m = new Map())
    let v = m.get(key) as T | undefined
    if (v === undefined) {
        v = make()
        m.set(key, v)
    }
    return v
}
