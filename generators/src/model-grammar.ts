/**
 * Grammar (model): a building (or anything else) from a CGA shape grammar, the dialect of symbios-shape (lib/grammar):
 * rules that split a lot into masses, floors, bays and roofs. This module takes the grammar's text and its registry
 * (materials and mesh modes, JSON) as parameters, for grammars of one's own; `grammarModule` makes the module of one
 * grammar, whose parameters are its attrs, its styles, the lot and the seed (generators/grammars, built as
 * model-grammar-<name>.js).
 */
import type {GenerateContext, GeneratorInfo, GeneratorParam, Material, Object3D} from 'threepipe'
import {
    buildObject, grammarInterpreter, grammarRegistry, type GrammarText, parseGrammarRegistry, parseGrammarText, scopeNew,
} from './lib/grammar/index.js'
import type {Threepipe} from './lib/pixels.js'

/** symbios-shape's simple_building example (MIT, TheJanusStream): the generic module's default grammar */
const SIMPLE = `Lot    --> Extrude(12) Split(Y) { 3: Ground | ~1: Floor | ~1: Floor | 2: Roof }
Ground --> Split(X) { 1.5: Column | ~1: ShopFront | 1.5: Column }
Floor  --> Repeat(X, 2.5) { Window }
Roof   --> Taper(0.75) I("RoofMesh")
`

/** The parameter names the lot, the style and the generic module take: an attr may not have them */
const RESERVED = ['style', 'width', 'depth', 'root', 'grammar', 'registry']

/** The `style` choice: no style, or one of the grammar's */
const NO_STYLE = '(none)'

/** A step for a value: a tenth of its order of magnitude (3.4 → 0.1, 0.3 → 0.01, 25 → 1) */
function stepFor(v: number): number {
    const a = Math.abs(v)
    return a === 0 ? 0.01 : 10 ** (Math.floor(Math.log10(a)) - 1)
}

/**
 * The parameter of an attr: its declared value as the default, the range of its `// @param` line, else from a
 * quarter to four times the value (0 to 1 for 0; a whole number gets whole steps from 1, as a count is)
 */
export function attrParam(name: string, value: number, spec?: GrammarText['params'][string]): GeneratorParam {
    const p: GeneratorParam = {type: 'number', default: value, label: spec?.label ?? name, doc: `The grammar's attr ${name}`, group: 'shape'}
    if (spec) return {...p, min: spec.min, max: spec.max, ...spec.step !== undefined ? {step: spec.step} : {}}
    if (value === 0) return {...p, min: 0, max: 1, step: 0.01}
    if (Number.isInteger(value) && value > 0) return {...p, min: 1, max: value * 4, step: 1}
    const [lo, hi] = value > 0 ? [value / 4, value * 4] : [value * 4, value / 4]
    return {...p, min: lo, max: hi, step: stepFor(value)}
}

/** A lot side's parameter: from a quarter to four times its default */
function lotParam(label: string, value: number): GeneratorParam {
    return {type: 'number', default: value, min: value / 4, max: value * 4, step: value < 5 ? 0.1 : 0.5, label, doc: `The lot's ${label.toLowerCase()} (m)`, group: 'shape'}
}

/** What a grammar module adds to the plugin's `generator` export (name and the rest; params and seed are made) */
export interface GrammarModuleInfo {
    name: string
    label?: string
    version?: string
    doc?: string
    extras?: Record<string, any>
}

/** The parameters of a grammar: its attrs, its styles (`style`), the lot (`width`, `depth`) */
export function grammarParams(grammar: GrammarText): Record<string, GeneratorParam> {
    const params: Record<string, GeneratorParam> = {}
    for (const {name, value} of grammar.attrs) {
        if (RESERVED.includes(name)) throw new Error(`grammar: the attr ${name} has the name of a parameter of the module (${RESERVED.join(', ')})`)
        params[name] = attrParam(name, value, grammar.params[name])
    }
    if (grammar.styles.length) params.style = {type: 'string', default: NO_STYLE, options: [NO_STYLE, ...grammar.styles], label: 'Style', doc: 'A style of the grammar: its attr values', group: 'shape'}
    const [w, d] = grammar.lot ?? [16, 16]
    params.width = lotParam('Width', w)
    params.depth = lotParam('Depth', d)
    return params
}

/**
 * Builds a grammar into an object: an interpreter with the style and the attrs that differ from their declared
 * value (a host attr wins over a style, so an attr at its default leaves the style's), derived on a lot of width ×
 * depth (centred on the origin), meshed by buildObject with the registry's materials
 */
function build(tp: Threepipe, grammar: GrammarText, registryJson: string | object, params: Record<string, any>, seed: number, root: string, name: string) {
    const interp = grammarInterpreter(grammar)
    const style = params.style
    if (style !== undefined && style !== NO_STYLE) interp.setStyle(style)
    for (const {name: attr, value} of grammar.attrs) {
        if (params[attr] !== undefined && params[attr] !== value) interp.setAttr(attr, params[attr])
    }
    interp.seed = seed
    const width = params.width, depth = params.depth
    const model = interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [width, 0, depth]), root)
    const {registry, material} = grammarRegistry<Object3D, Material>(parseGrammarRegistry(registryJson), tp)
    const object = buildObject(tp, model, registry, {material})
    object.position.set(-width / 2, 0, -depth / 2)
    const attrs = Object.fromEntries(grammar.attrs.map(a => [a.name, params[a.name] ?? a.value]))
    return {object, extras: {grammar: name, attrs, style: style ?? NO_STYLE, root, terminals: model.terminals.length}}
}

/**
 * The generator module of one grammar: `export const {generator, generate} = grammarModule(text, registry, info)`.
 * The text and registry are parsed and checked here (a bad one fails the import); the parameters are the grammar's
 * attrs (ranges from its `// @param` lines), its styles, the lot (`// @lot`), the seed (`// @seed`).
 */
export function grammarModule(text: string, registryJson: string | object, info: GrammarModuleInfo): {
    generator: GeneratorInfo
    generate: (ctx: GenerateContext) => {object: Object3D, extras: Record<string, any>}
} {
    const grammar = parseGrammarText(text)
    parseGrammarRegistry(registryJson)
    const root = grammar.root ?? 'Lot'
    const generator: GeneratorInfo = {
        name: info.name,
        label: info.label ?? grammar.label ?? info.name,
        version: info.version ?? '1',
        seed: grammar.seed ?? 0,
        doc: info.doc ?? grammar.doc,
        params: grammarParams(grammar),
        extras: {tags: ['grammar', 'building'], ...grammar.credit ? {credit: grammar.credit} : {}, ...info.extras},
    }
    return {
        generator,
        generate: ({params, seed, provided}: GenerateContext) => build(provided.threepipe as Threepipe, grammar, registryJson, params, seed, root, info.name),
    }
}

export const generator: GeneratorInfo = {
    name: 'model-grammar',
    label: 'Grammar',
    version: '1',
    seed: 0,
    doc: 'A building from a CGA shape grammar (the text) and its registry (materials and meshes, JSON)',
    params: {
        grammar: {type: 'string', default: SIMPLE, label: 'Grammar', doc: 'The CGA text: rules, attrs, consts, styles', group: 'shape'},
        registry: {type: 'string', default: '{}', label: 'Registry', doc: 'JSON: {materials: {<id>: {color, roughness, metalness, opacity}}, meshes: {<id>: \'stretch\' | \'round\'}, roundSegments, defaultMaterial}', group: 'look'},
        root: {type: 'string', default: 'Lot', label: 'Root rule', doc: 'The rule the lot starts from', group: 'shape'},
        width: lotParam('Width', 16),
        depth: lotParam('Depth', 16),
    },
    extras: {tags: ['grammar', 'building'], credit: 'Default grammar: symbios-shape\'s simple_building example (MIT, TheJanusStream)'},
}

/** The last text parsed (a change of another parameter builds again without parsing) */
let parsed: {text: string, grammar: GrammarText} | undefined

export function generate({params, seed, provided}: GenerateContext) {
    const text: string = params.grammar
    const grammar = parsed?.text === text ? parsed.grammar : parseGrammarText(text)
    parsed = {text, grammar}
    // the grammar's own attrs take their declared values (the generic module has no parameters for them)
    return build(provided.threepipe as Threepipe, grammar, params.registry, params, seed, params.root, 'model-grammar')
}
