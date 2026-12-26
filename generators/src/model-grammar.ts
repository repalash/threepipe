/**
 * Grammar (model): a building (or anything else) from a CGA shape grammar, the dialect of symbios-shape (lib/grammar):
 * rules that split a lot into masses, floors, bays and roofs. This module takes the grammar's text and its registry
 * (materials and mesh modes, JSON) as parameters, for grammars of one's own; `grammarModule` makes the module of one
 * grammar, whose parameters are its attrs, the lot and the seed, its styles its presets (generators/grammars, built
 * as model-grammar-<name>.js).
 */
import type {GenerateContext, GeneratorInfo, GeneratorParam, Material, Object3D} from 'threepipe'
import {
    buildObject, type GenPieceCache, genPiecePlacement, type GenPieceSpec, type GrammarCatalogMaterialData, grammarInterpreter,
    grammarRegistry, type GrammarRegistryData, type GrammarText, isCatalogMaterial, isGenPiece, parseGrammarRegistry, parseGrammarText,
    type GrammarWeatherData, type PieceSpec, piecePlacements, scopeFromFootprint, scopeNew, weatherExtension,
} from './lib/grammar/index.js'
import type {Threepipe} from './lib/pixels.js'

/** symbios-shape's simple_building example (MIT, TheJanusStream): the generic module's default grammar */
const SIMPLE = `Lot    --> Extrude(12) Split(Y) { 3: Ground | ~1: Floor | ~1: Floor | 2: Roof }
Ground --> Split(X) { 1.5: Column | ~1: ShopFront | 1.5: Column }
Floor  --> Repeat(X, 2.5) { Window }
Roof   --> Taper(0.75) I("RoofMesh")
`

/** The parameter names the lot and the generic module take: an attr may not have them */
const RESERVED = ['width', 'depth', 'footprint', 'root', 'grammar', 'registry']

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

/** A lot side's parameter: the range of its `// @param width|depth` line, else from a quarter to four times its default */
function lotParam(label: string, value: number, spec?: GrammarText['params'][string]): GeneratorParam {
    const p: GeneratorParam = {type: 'number', default: value, label: spec?.label ?? label, doc: `The lot's ${label.toLowerCase()} (m)`, group: 'shape'}
    if (spec) return {...p, min: spec.min, max: spec.max, step: spec.step ?? (value < 5 ? 0.1 : 0.5)}
    return {...p, min: value / 4, max: value * 4, step: value < 5 ? 0.1 : 0.5}
}

/**
 * The lot's polygon parameter: JSON `[[x, z], …]` in metres (either winding), empty for the rectangle of width × depth.
 * With one, the lot is the polygon (its bounds the width and depth) and the object is not centred: the points are
 * where it stands in the object's own frame.
 */
const footprintParam: GeneratorParam = {
    type: 'string', default: '', label: 'Footprint', group: 'shape',
    doc: 'The lot as a polygon: JSON [[x, z], …] in metres (either winding; at least 3 points, simple); empty for the width × depth rectangle',
}

/** The lot's polygon from the parameter (undefined for none), checked: a bad one throws */
export function parseFootprintParam(value: unknown): [number, number][] | undefined {
    if (value === undefined || value === null || value === '') return undefined
    const pts = typeof value === 'string' ? JSON.parse(value) : value
    if (!Array.isArray(pts) || pts.length === 0) return undefined
    if (!pts.every(p => Array.isArray(p) && p.length >= 2 && typeof p[0] === 'number' && typeof p[1] === 'number')) {
        throw new Error('grammar: the footprint is JSON [[x, z], …] of numbers')
    }
    return pts.map(p => [p[0], p[1]])
}

/** What a grammar module adds to the plugin's `generator` export (name and the rest; params and seed are made) */
export interface GrammarModuleInfo {
    name: string
    label?: string
    version?: string
    doc?: string
    extras?: Record<string, any>
}

/** The parameters of a grammar: its attrs and the lot (`width`, `depth`) */
export function grammarParams(grammar: GrammarText): Record<string, GeneratorParam> {
    const params: Record<string, GeneratorParam> = {}
    for (const {name, value} of grammar.attrs) {
        if (RESERVED.includes(name)) throw new Error(`grammar: the attr ${name} has the name of a parameter of the module (${RESERVED.join(', ')})`)
        params[name] = attrParam(name, value, grammar.params[name])
    }
    const [w, d] = grammar.lot ?? [16, 16]
    params.width = lotParam('Width', w, grammar.params.width)
    params.depth = lotParam('Depth', d, grammar.params.depth)
    params.footprint = footprintParam
    return params
}

/** A loaded kit piece: its model and bounding box in its own frame */
interface LoadedPiece {
    object: Object3D
    min: [number, number, number]
    max: [number, number, number]
}

/** The pieces loaded, per viewer (or importer) and URL: each file is loaded once and shared by every build */
const loaded = new WeakMap<object, Map<string, Promise<LoadedPiece>>>()

/** Something that imports a file without adding it to a scene: the viewer (`viewer.import`, cached by its importer) */
interface PieceImporter {
    import(url: string): Promise<unknown>
}

function loadPiece(tp: Threepipe, importer: PieceImporter, url: string): Promise<LoadedPiece> {
    let byUrl = loaded.get(importer)
    if (!byUrl) loaded.set(importer, byUrl = new Map())
    let piece = byUrl.get(url)
    if (!piece) {
        piece = importer.import(url).then(o => {
            const object = o as Object3D
            if (!object?.isObject3D) throw new Error(`grammar: the piece ${url} is not a model`)
            object.updateMatrixWorld(true)
            const box = new tp.Box3().setFromObject(object)
            return {object, min: box.min.toArray(), max: box.max.toArray()}
        })
        // a failed load is tried again next build
        piece.catch(() => byUrl!.delete(url))
        byUrl.set(url, piece)
    }
    return piece
}

/** The registry's kit pieces (the ones with a file), loaded through the viewer */
async function loadPieces(tp: Threepipe, viewer: PieceImporter | undefined, data: GrammarRegistryData): Promise<Map<string, LoadedPiece>> {
    const entries = Object.entries(data.pieces ?? {}).filter((e): e is [string, PieceSpec] => !isGenPiece(e[1]))
    if (!entries.length) return new Map()
    if (!viewer?.import) throw new Error('grammar: its pieces load through the viewer (ctx.viewer.import), and there is none')
    return new Map(await Promise.all(entries.map(async([id, spec]) => [id, await loadPiece(tp, viewer, spec.url)] as const)))
}

/**
 * The meshes of generated pieces, shared by every build (keyed by generator, parameters, rounded size and seed
 * bucket: pieces-gen.ts); emptied when it holds more than `GEN_CACHE_LIMIT` (a grammar's sizes change with its sliders)
 */
const genCache: GenPieceCache = new Map()
const GEN_CACHE_LIMIT = 4000

/** The catalog materials loaded, per viewer (or importer) and URL: each file once */
const loadedMaterials = new WeakMap<object, Map<string, Promise<Material>>>()

function loadMaterial(importer: PieceImporter, url: string): Promise<Material> {
    let byUrl = loadedMaterials.get(importer)
    if (!byUrl) loadedMaterials.set(importer, byUrl = new Map())
    let material = byUrl.get(url)
    if (!material) {
        material = importer.import(url).then(o => {
            // a material file, or a model: its first mesh's material
            let m = (o as Material)?.isMaterial ? o as Material : undefined
            if (!m && (o as Object3D)?.isObject3D) {
                (o as Object3D).traverse(c => {
                    const mat = (c as any).material
                    if (!m && mat) m = Array.isArray(mat) ? mat[0] : mat
                })
            }
            if (!m) throw new Error(`grammar: the material ${url} is not a material, nor a model with one`)
            return m
        })
        material.catch(() => byUrl!.delete(url))
        byUrl.set(url, material)
    }
    return material
}

/** The materials made from a catalog material (its scale, turn and tint), per loaded material: shared by the builds */
const scaledMaterials = new WeakMap<Material, Map<string, Material>>()

/**
 * A catalog material for the grammar's UVs (metres): a clone whose textures (clones too, sharing their images) repeat
 * every `scale` metres, turned by `rotate`, its colour multiplied by `tint`. The loaded material is left as it is.
 */
function scaledMaterial(tp: Threepipe, base: Material, m: GrammarCatalogMaterialData, id: string): Material {
    const key = JSON.stringify([m.scale ?? 1, m.rotate ?? 0, m.tint ?? '', m.weather ?? {}])
    let byKey = scaledMaterials.get(base)
    if (!byKey) scaledMaterials.set(base, byKey = new Map())
    let mat = byKey.get(key)
    if (mat) return mat
    mat = (base as any).clone() as Material
    const repeat = 1 / (m.scale ?? 1), turn = (m.rotate ?? 0) * Math.PI / 180
    for (const [k, v] of Object.entries(mat)) {
        if (!(v as any)?.isTexture) continue
        const t = (v as import('threepipe').Texture).clone()
        t.wrapS = t.wrapT = tp.RepeatWrapping
        t.repeat.set(repeat, repeat)
        t.rotation = turn
        ;(mat as any)[k] = t
    }
    if (m.tint) (mat as any).color?.multiply(new tp.Color().setStyle(m.tint, tp.SRGBColorSpace))
    mat.name = id
    weather(tp, mat, m.weather)
    // shared by every build of every grammar on this viewer: when a rebuild removes the old object, the viewer
    // disposes what it no longer sees in use, which took these and their textures off the GPU and re-uploaded them on
    // the next frame (about 1 s of texSubImage2D for a cottage's 2k maps). threepipe keeps what says disposeOnIdle false
    mat.userData.disposeOnIdle = false
    for (const v of Object.values(mat)) if ((v as any)?.isTexture) (v as import('threepipe').Texture).userData.disposeOnIdle = false
    byKey.set(key, mat)
    return mat
}

/** The plain (colour) materials of the registries, per threepipe namespace, by id and spec: shared by the builds */
const plainMaterials = new WeakMap<object, Map<string, Material | undefined>>()

/** The materials weathered (each gets its extension once) */
const weathered = new WeakSet<Material>()

/** A material's weathering (weather.ts) registered on it, once */
function weather(tp: Threepipe, material: Material | undefined, data: GrammarWeatherData | undefined): void {
    if (!material || !data || weathered.has(material)) return
    weathered.add(material)
    ;(material as any).registerMaterialExtensions?.([weatherExtension(tp, data)])
}

/** The registry's catalog materials, loaded through the viewer and scaled for it, by material id */
async function loadCatalogMaterials(tp: Threepipe, viewer: PieceImporter | undefined, data: GrammarRegistryData): Promise<Map<string, Material>> {
    const entries = Object.entries(data.materials ?? {}).filter((e): e is [string, GrammarCatalogMaterialData] => isCatalogMaterial(e[1]))
    if (!entries.length) return new Map()
    if (!viewer?.import) throw new Error('grammar: its catalog materials load through the viewer (ctx.viewer.import), and there is none')
    // a material that does not load (offline, a phone out of memory for its images): left out, the building stands in
    // its plain colour (grammarRegistry) instead of not at all
    const results = await Promise.all(entries.map(async([id, m]) => {
        try {
            return [id, scaledMaterial(tp, await loadMaterial(viewer, m.url), m, id)] as const
        } catch (e) {
            console.warn('grammar: the material', id, 'did not load, its colour stands in', m.url, e)
            return null
        }
    }))
    return new Map(results.filter(e => !!e))
}

/**
 * Builds a grammar into an object: an interpreter with every attr from its slider, derived on a lot of width × depth
 * (centred on the origin), or on the `footprint` polygon (where its points are, the width and depth its bounds), meshed by buildObject with the registry's materials and its kit pieces (each drawn as
 * InstancedMeshes over all its placements, fitted to their scopes by pieces.ts). The grammar's styles are not
 * selected here: a style is a preset (grammarModule), applied to the sliders.
 */
async function build(tp: Threepipe, viewer: PieceImporter | undefined, grammar: GrammarText, registryJson: string | object, params: Record<string, any>,
    seed: number, root: string, name: string, withAttrs: boolean) {
    const data = parseGrammarRegistry(registryJson)
    const [pieces, catalogMaterials] = await Promise.all([loadPieces(tp, viewer, data), loadCatalogMaterials(tp, viewer, data)])
    const interp = grammarInterpreter(grammar)
    if (withAttrs) for (const {name: attr} of grammar.attrs) interp.setAttr(attr, params[attr])
    interp.seed = seed
    const footprint = parseFootprintParam(params.footprint)
    const lot = footprint ? scopeFromFootprint(footprint) : scopeNew([0, 0, 0], [0, 0, 0, 1], [params.width, 0, params.depth])
    const width = lot.size[0], depth = lot.size[2]
    const model = interp.derive(lot, root)
    const {registry, material: plain} = grammarRegistry<Object3D, Material>(data, tp, new Map([...pieces].map(([id, p]) => [id, p.object])), catalogMaterials)
    // a plain material (a colour), weathered, shared by the builds as the catalog ones are: one per threepipe and
    // spec, kept on the GPU (a new one per build made the renderer set up its programs again: ~50 ms a rebuild)
    const material = (id: string) => {
        const spec = data.materials?.[id]
        const key = id + ' ' + JSON.stringify(spec ?? null)
        let byKey = plainMaterials.get(tp)
        if (!byKey) plainMaterials.set(tp, byKey = new Map())
        let m = byKey.get(key)
        if (m) return m
        m = plain(id)
        if (!m) return m
        if (spec && !isCatalogMaterial(spec)) weather(tp, m, spec.weather)
        m.userData.disposeOnIdle = false
        byKey.set(key, m)
        return m
    }
    if (genCache.size > GEN_CACHE_LIMIT) genCache.clear()
    const object = buildObject(tp, model, registry, {
        material,
        instanceAssets: true,
        assetPlacements: (id, _asset, scope, holderScale) => {
            const p = pieces.get(id)!
            return piecePlacements(data.pieces![id] as PieceSpec, p.min, p.max, scope.size, holderScale)
        },
        pieceMesh: t => {
            const spec = data.pieces?.[t.mesh_id]
            return spec && isGenPiece(spec) ? genPiecePlacement(spec as GenPieceSpec, t.mesh_id, t.scope, genCache, t.face_profile) : undefined
        },
    })
    // a rectangle is centred; a polygon stands where its points are
    if (!footprint) object.position.set(-width / 2, 0, -depth / 2)
    const attrs = Object.fromEntries(grammar.attrs.map(a => [a.name, withAttrs ? params[a.name] : a.value]))
    return {object, extras: {grammar: name, attrs, root, terminals: model.terminals.length, ...footprint ? {lot: {width, depth, points: footprint.length}} : {}, pieces: Object.fromEntries(Object.entries(data.pieces ?? {}).map(([id, p]) => [id, isGenPiece(p) ? `gen:${p.gen}` : (p as PieceSpec).key ?? (p as PieceSpec).url])),
        materials: Object.fromEntries(Object.entries(data.materials ?? {}).flatMap(([id, m]) => isCatalogMaterial(m) ? [[id, m.catalog]] : []))}}
}

/**
 * The generator module of one grammar: `export const {generator, generate} = grammarModule(text, registry, info)`.
 * The text and registry are parsed and checked here (a bad one fails the import); the parameters are the grammar's
 * attrs (ranges from its `// @param` lines), the lot (`// @lot`), the seed (`// @seed`); its presets its styles (each
 * the values of every attr: the declared defaults with the style's overrides, through its `extends`).
 */
export function grammarModule(text: string, registryJson: string | object, info: GrammarModuleInfo): {
    generator: GeneratorInfo
    generate: (ctx: GenerateContext) => Promise<{object: Object3D, extras: Record<string, any>}>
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
        ...grammar.styles.length ? {presets: grammar.stylePresets} : {},
        extras: {tags: ['grammar', 'building'], ...grammar.credit ? {credit: grammar.credit} : {}, ...info.extras},
    }
    return {
        generator,
        generate: ({params, seed, viewer, provided}: GenerateContext) =>
            build(provided.threepipe as Threepipe, viewer, grammar, registryJson, params, seed, root, info.name, true),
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
        registry: {type: 'string', default: '{}', label: 'Registry', doc: 'JSON: {materials: {<id>: {color, roughness, metalness, opacity} | {catalog, url, scale, rotate, tint, color}}, meshes: {<id>: \'stretch\' | \'round\'}, roundSegments, defaultMaterial, pieces: {<id>: {url, fit, rotate, size, offset, key} | {gen, depth, variants, …its params}}}', group: 'look'},
        root: {type: 'string', default: 'Lot', label: 'Root rule', doc: 'The rule the lot starts from', group: 'shape'},
        width: lotParam('Width', 16),
        depth: lotParam('Depth', 16),
        footprint: footprintParam,
    },
    extras: {tags: ['grammar', 'building'], credit: 'Default grammar: symbios-shape\'s simple_building example (MIT, TheJanusStream)'},
}

/** The last text parsed (a change of another parameter builds again without parsing) */
let parsed: {text: string, grammar: GrammarText} | undefined

export function generate({params, seed, viewer, provided}: GenerateContext) {
    const text: string = params.grammar
    const grammar = parsed?.text === text ? parsed.grammar : parseGrammarText(text)
    parsed = {text, grammar}
    // the grammar's own attrs take their declared values (the generic module has no parameters for them)
    return build(provided.threepipe as Threepipe, viewer, grammar, params.registry, params, seed, params.root, 'model-grammar', false)
}
