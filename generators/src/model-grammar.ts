/**
 * Grammar (model): a thing made of parts (a building, a chair, a machine) from a CGA shape grammar, the dialect of symbios-shape (lib/grammar):
 * rules that split a lot into masses, floors, bays and roofs. This module takes the grammar's text and its registry
 * (materials and mesh modes, JSON) as parameters, for grammars of one's own; `grammarModule` makes the module of one
 * grammar, whose parameters are its attrs, the lot and the seed, its styles its presets (generators/grammars, built
 * as model-grammar-<name>.js).
 */
import type {GenerateContext, GeneratorInfo, GeneratorParam, Material, Object3D} from 'threepipe'
import {
    buildObject, type GenPieceCache, genPiecePlacement, type GenPieceSpec, type GrammarCatalogMaterialData, grammarInterpreter,
    grammarRegistry, type GrammarRegistryData, type GrammarText, isCatalogMaterial, isGenPiece, isImageUrl, parseGrammarRegistry, parseGrammarText,
    blockObject, drawnAs, explainRules, type GrammarPart, GRAMMAR_SHOWS, modelParts, partAt, type GrammarWeatherData, type PieceSpec, piecePlacements, resolveShow, scopeFromFootprint, scopeNew, type ShapeError, ShapeRegistry,
    sketchObject, sketchTerminals, weatherExtension,
} from './lib/grammar/index.js'
import type {Threepipe} from './lib/pixels.js'
import {GRAMMAR_STAGES, type GrammarStage, postEntry, roleMaterialId} from './stages/index.js'

/** symbios-shape's simple_building example (MIT, TheJanusStream): the generic module's default grammar */
const SIMPLE = `Lot    --> Extrude(12) Split(Y) { 3: Ground | ~1: Floor | ~1: Floor | 2: Roof }
Ground --> Split(X) { 1.5: Column | ~1: ShopFront | 1.5: Column }
Floor  --> Repeat(X, 2.5) { Window }
Roof   --> Taper(0.75) I("RoofMesh")
`

/** The parameter names the lot and the generic module take: an attr may not have them */
const RESERVED = ['width', 'depth', 'footprint', 'show', 'part', 'root', 'grammar', 'registry']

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

/** The parameter of a side it starts from: the range of its `// @param width|depth|height` line, else from a quarter to four times its default */
function lotParam(label: string, value: number, spec?: GrammarText['params'][string]): GeneratorParam {
    const p: GeneratorParam = {type: 'number', default: value, label: spec?.label ?? label, doc: `The ${label.toLowerCase()} it starts from (m)`, group: 'shape'}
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

/** How it is drawn (sketch.ts): as made, as a sketch or a block, or `auto`: as made where the registry says it is final */
const showParam: GeneratorParam = {
    type: 'string', default: 'full', options: [...GRAMMAR_SHOWS], label: 'Show', group: 'detail',
    doc: 'full: as made; sketch: its main shapes in paper and ink; block: one box; auto: as made if it is finished, else a sketch',
}

/** One part of it on its own (parts.ts): its path in the tree of its parts, which comes in the extras (`part`) */
const partParam: GeneratorParam = {
    type: 'string', default: '', label: 'Part', group: 'detail',
    doc: 'Only this part of it: `/` all of it, with the list of its parts in the extras; `/roof/gable` that part and its own parts',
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

/** The parameters of a grammar: its attrs and the size it starts from (`width`, `depth`, and `height` where it has one) */
export function grammarParams(grammar: GrammarText): Record<string, GeneratorParam> {
    const params: Record<string, GeneratorParam> = {}
    for (const {name, value} of grammar.attrs) {
        if (RESERVED.includes(name)) throw new Error(`grammar: the attr ${name} has the name of a parameter of the module (${RESERVED.join(', ')})`)
        if (name === 'height' && grammar.height !== undefined) throw new Error('grammar: the attr height has the name of the height it starts from (its @size has one)')
        params[name] = attrParam(name, value, grammar.params[name])
    }
    const [w, d] = grammar.lot ?? [16, 16]
    params.width = lotParam('Width', w, grammar.params.width)
    params.depth = lotParam('Depth', d, grammar.params.depth)
    if (grammar.height !== undefined) params.height = lotParam('Height', grammar.height, grammar.params.height)
    params.footprint = footprintParam
    params.show = showParam
    params.part = partParam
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

function loadMaterial(tp: Threepipe, importer: PieceImporter, url: string, spec: GrammarCatalogMaterialData): Promise<Material> {
    let byUrl = loadedMaterials.get(importer)
    if (!byUrl) loadedMaterials.set(importer, byUrl = new Map())
    // an image (a texture of the catalog): a material of it, its colour map (and, with `bump`, its bump map)
    const image = isImageUrl(url)
    const key = image ? url + ' ' + JSON.stringify([spec.bump ?? 0, spec.roughness ?? 0.9]) : url
    let material = byUrl.get(key)
    if (!material && image) {
        // (the image loaded once, its materials one per bump and roughness)
        let texture = byUrl.get(url) as unknown as Promise<import('threepipe').Texture> | undefined
        if (!texture) {
            texture = importer.import(url).then(o => {
                const t = o as unknown as import('threepipe').Texture
                if (!t?.isTexture) throw new Error(`grammar: the image ${url} did not load as a texture`)
                t.colorSpace = tp.SRGBColorSpace
                return t
            })
            texture.catch(() => byUrl!.delete(url))
            byUrl.set(url, texture as unknown as Promise<Material>)
        }
        material = texture.then(t => new tp.PhysicalMaterial({map: t, roughness: spec.roughness ?? 0.9, metalness: 0, ...spec.bump ? {bumpMap: t, bumpScale: spec.bump} : {}}) as unknown as Material)
    }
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
    }
    if (!byUrl.has(key)) {
        material.catch(() => byUrl!.delete(key))
        byUrl.set(key, material)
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

/** The registry's catalog materials that a model uses (`used`, ids), loaded through the viewer and scaled for it, by material id */
async function loadCatalogMaterials(tp: Threepipe, viewer: PieceImporter | undefined, data: GrammarRegistryData, used: ReadonlySet<string>): Promise<Map<string, Material>> {
    const entries = Object.entries(data.materials ?? {}).filter((e): e is [string, GrammarCatalogMaterialData] => used.has(e[0]) && isCatalogMaterial(e[1]))
    if (!entries.length) return new Map()
    if (!viewer?.import) throw new Error('grammar: its catalog materials load through the viewer (ctx.viewer.import), and there is none')
    // a material that does not load (offline, a phone out of memory for its images): left out, the thing stands in
    // its plain colour (grammarRegistry) instead of not at all
    const results = await Promise.all(entries.map(async([id, m]) => {
        try {
            return [id, scaledMaterial(tp, await loadMaterial(tp, viewer, m.url, m), m, id)] as const
        } catch (e) {
            console.warn('grammar: the material', id, 'did not load, its colour stands in', m.url, e)
            return null
        }
    }))
    return new Map(results.filter(e => !!e))
}

/** A registry's post stages with their options; an unknown stage or option is an error */
export function grammarStages(data: GrammarRegistryData): {stage: GrammarStage, options: Record<string, unknown>}[] {
    return (data.post ?? []).map((e, i) => {
        const {stage: name, options} = postEntry(e)
        const stage = GRAMMAR_STAGES[name]
        if (!stage) throw new Error(`registry.post.${i}: no stage ${JSON.stringify(name)} (one of ${Object.keys(GRAMMAR_STAGES).join(', ')})`)
        const unknown = Object.keys(options).filter(k => !(stage.options ?? []).includes(k))
        if (unknown.length) throw new Error(`registry.post.${i}: the ${name} stage takes no ${unknown.join(', ')} (it takes ${(stage.options ?? []).join(', ') || 'none'})`)
        return {stage, options}
    })
}

/** A part's rules in words and as the grammar has them (explain.ts), in place of their names */
function withRules<T extends {extras: Record<string, any>}>(made: T, text: string, data: GrammarRegistryData): T {
    if (made.extras.part) made.extras.part.rules = explainRules(text, made.extras.part.rules, drawnAs(data.pieces))
    return made
}

/** A part for the extras: itself and what it is made of, a level down (each with its own number of parts) */
function partInfo(p: GrammarPart, of: number) {
    const one = (x: GrammarPart) => ({path: x.path, name: x.name, count: x.count, inner: x.parts.length, ...x.mesh ? {mesh: x.mesh, material: x.material} : {}})
    return {...one(p), parts: p.parts.map(x => ({...one(x), terminals: x.terminals, others: x.others})), of}
}

/** A grammar as a sketch or a block: its model without its materials, pieces and post stages (nothing is loaded) */
function buildSketch(tp: Threepipe, grammar: GrammarText, params: Record<string, any>, seed: number, root: string, name: string, withAttrs: boolean,
    show: 'sketch' | 'block', attrs: Record<string, number>) {
    const {whole, part, model, footprint, width, depth} = derive(grammar, params, seed, root, withAttrs)
    // (a part of small things only, a rail or a flag, is drawn as it is: there is no main shape to leave it out for)
    const main = sketchTerminals(model), terminals = part && !main.length ? model.terminals : main
    const object = show === 'block' && !footprint ? blockObject(tp, model, width, depth, model === whole ? undefined : terminals)
        : sketchObject(tp, buildObject(tp, {...model, terminals: terminals.map(t => ({...t, material: null}))}, new ShapeRegistry()))
    if (!footprint) object.position.set(-width / 2, 0, -depth / 2)
    const extras: Record<string, any> = {grammar: name, show, attrs, root, terminals: model.terminals.length, drawn: terminals.length}
    if (part) extras.part = {...partInfo(part, whole.terminals.length), rules: part.rules}
    return {object, extras}
}

/** The model of these parameters on its lot, or the `part` of it that is asked for: the same in every view */
function derive(grammar: GrammarText, params: Record<string, any>, seed: number, root: string, withAttrs: boolean) {
    // (a module's `height` is the start's only where its size has one: else it is an attr of that name, if any)
    const height = withAttrs && grammar.height === undefined ? 0 : params.height ?? 0
    const interp = grammarInterpreter(grammar)
    if (withAttrs) for (const {name: attr} of grammar.attrs) interp.setAttr(attr, params[attr])
    interp.seed = seed
    const footprint = parseFootprintParam(params.footprint)
    const lot = footprint ? scopeFromFootprint(footprint, height) : scopeNew([0, 0, 0], [0, 0, 0, 1], [params.width, height, params.depth])
    if (params.part) interp.traces = []
    const whole = derived(interp, lot, root)
    // one part of it: its terminals only, and what it is made of
    const part = params.part ? partAt(modelParts(whole, interp.traces!), params.part) : undefined
    if (params.part && !part) throw new Error(`grammar: it has no part ${JSON.stringify(params.part)}`)
    const model = part && part.path !== '/' ? {...whole, terminals: part.terminals.map(i => whole.terminals[i])} : whole
    return {whole, part, model, footprint, width: lot.size[0], depth: lot.size[2]}
}

/** The model of a lot; an error says in which rule it was, and how large the box was that the rule got */
function derived(interp: ReturnType<typeof grammarInterpreter>, lot: Parameters<typeof interp.derive>[0], root: string) {
    try { return interp.derive(lot, root) } catch (e) {
        const at = (e as ShapeError).at
        if (at) (e as Error).message += ` (in the rule ${at.rule}, on a box of ${at.size.map(v => Number(v.toFixed(3))).join(' x ')})`
        throw e
    }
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
    const attrsOf = () => Object.fromEntries(grammar.attrs.map(a => [a.name, withAttrs ? params[a.name] : a.value]))
    const show = resolveShow(params.show, data.final, attrsOf())
    if (show !== 'full') return buildSketch(tp, grammar, params, seed, root, name, withAttrs, show, attrsOf())
    const {whole, part, model, footprint, width, depth} = derive(grammar, params, seed, root, withAttrs)
    const stages = grammarStages(data)
    // the terminals a post stage replaces are left out of the build (the stage still reads them)
    const dropped = stages.filter(s => s.stage.drops)
    const built = dropped.length ? {...model, terminals: model.terminals.filter(t => !dropped.some(s => s.stage.drops!(t, s.options)))} : model
    // only what this model draws: a palette names dozens of materials (each five 2k images), one thing uses a few
    const used = new Set(built.terminals.flatMap(t => t.material ? [t.material.id] : []))
    for (const {stage, options} of stages) for (const role of Object.keys(stage.materials)) used.add(roleMaterialId(options, role))
    const [pieces, catalogMaterials] = await Promise.all([loadPieces(tp, viewer, data), loadCatalogMaterials(tp, viewer, data, used)])
    const {registry, material: plain} = grammarRegistry<Object3D, Material>(data, tp, new Map([...pieces].map(([id, p]) => [id, p.object])), catalogMaterials)
    // a plain material (a colour), weathered, shared by the builds as the catalog ones are: one per threepipe and
    // spec, kept on the GPU (a new one per build made the renderer set up its programs again: ~50 ms a rebuild)
    const material = (id: string) => {
        // (one that loaded: also after a build where it did not, and its colour stood in)
        const ready = catalogMaterials.get(id)
        if (ready) return ready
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
    const object = buildObject(tp, built, registry, {
        material,
        instanceAssets: true,
        assetPlacements: (id, _asset, scope, holderScale) => {
            const p = pieces.get(id)!
            return piecePlacements(data.pieces![id] as PieceSpec, p.min, p.max, scope.size, holderScale)
        },
        pieceMesh: t => {
            const spec = data.pieces?.[t.mesh_id]
            // (the generators fill boxes: what stands on another outline is meshed on it, as a plain piece is)
            return spec && isGenPiece(spec) && !t.scope.footprint ? genPiecePlacement(spec as GenPieceSpec, t.mesh_id, t.scope, genCache, t.face_profile) : undefined
        },
    })
    // each object's terminals as the whole derivation's, not of the ones built: a part's, and those a stage left out, shift them
    if (built !== whole) {
        const kept = model.terminals.flatMap((t, i) => dropped.some(s => s.stage.drops!(t, s.options)) ? [] : [part ? part.terminals[i] : i])
        object.traverse(o => { if (o.userData.terminals) o.userData.terminals = o.userData.terminals.map((i: number) => kept[i]) })
    }
    // the post stages, in the lot's frame (before it is centred); a role's material is the registry's (by the stage's
    // `materials` option, else the role's name), else the stage's default colour (made once per spec, as the plain ones)
    for (const {stage, options} of stages) {
        const stageMaterial = (role: string): Material => {
            const id = roleMaterialId(options, role)
            const m = data.materials?.[id] ? material(id) : undefined
            if (m) return m
            const spec = stage.materials[role] ?? {color: '#808080'}
            const key = 'stage ' + stage.name + ' ' + role + ' ' + JSON.stringify(spec)
            let byKey = plainMaterials.get(tp)
            if (!byKey) plainMaterials.set(tp, byKey = new Map())
            let made = byKey.get(key)
            if (!made) {
                made = grammarRegistry<Object3D, Material>({materials: {[role]: spec}}, tp).material(role)!
                weather(tp, made, spec.weather)
                made.userData.disposeOnIdle = false
                byKey.set(key, made)
            }
            return made
        }
        stage.run({tp, root: object, terminals: model.terminals, material: stageMaterial, seed, params, options})
    }
    // a rectangle is centred; a polygon stands where its points are
    if (!footprint) object.position.set(-width / 2, 0, -depth / 2)
    const attrs = attrsOf()
    return {object, extras: {grammar: name, show, attrs, ...part ? {part: {...partInfo(part, whole.terminals.length), rules: part.rules}} : {}, root, terminals: model.terminals.length, ...built !== model ? {dropped: model.terminals.length - built.terminals.length} : {}, ...footprint ? {lot: {width, depth, points: footprint.length}} : {}, pieces: Object.fromEntries(Object.entries(data.pieces ?? {}).map(([id, p]) => [id, isGenPiece(p) ? `gen:${p.gen}` : (p as PieceSpec).key ?? (p as PieceSpec).url])),
        materials: Object.fromEntries(Object.entries(data.materials ?? {}).flatMap(([id, m]) => isCatalogMaterial(m) ? [[id, m.catalog]] : []))}}
}

/**
 * The generator module of one grammar: `export const {generator, generate} = grammarModule(text, registry, info)`.
 * The text and registry are parsed and checked here (a bad one fails the import); the parameters are the grammar's
 * attrs (ranges from its `// @param` lines), the size it starts from (`// @size`), the seed (`// @seed`); its presets its styles (each
 * the values of every attr: the declared defaults with the style's overrides, through its `extends`).
 */
export function grammarModule(text: string, registryJson: string | object, info: GrammarModuleInfo): {
    generator: GeneratorInfo
    generate: (ctx: GenerateContext) => Promise<{object: Object3D, extras: Record<string, any>}>
} {
    const grammar = parseGrammarText(text)
    const data = parseGrammarRegistry(registryJson)
    grammarStages(data)
    const root = grammar.root ?? 'Lot'
    const generator: GeneratorInfo = {
        name: info.name,
        label: info.label ?? grammar.label ?? info.name,
        version: info.version ?? '1',
        seed: grammar.seed ?? 0,
        doc: info.doc ?? grammar.doc,
        params: grammarParams(grammar),
        ...grammar.styles.length ? {presets: grammar.stylePresets} : {},
        extras: {tags: ['grammar', ...grammar.tags ?? []], ...grammar.credit ? {credit: grammar.credit} : {}, ...data.final ? {final: data.final} : {}, ...info.extras},
    }
    return {
        generator,
        generate: async({params, seed, viewer, provided}: GenerateContext) =>
            withRules(await build(provided.threepipe as Threepipe, viewer, grammar, registryJson, params, seed, root, info.name, true), text, data),
    }
}

/** A side of any thing, a cup or a castle: the plugin clamps to it, so not a range around the default */
const ANY_SIZE = {min: 0.05, max: 64, step: 0.05}

export const generator: GeneratorInfo = {
    name: 'model-grammar',
    label: 'Grammar',
    version: '1',
    seed: 0,
    doc: 'Anything made of parts, from a CGA shape grammar (the text) and its registry (materials and meshes, JSON)',
    params: {
        grammar: {type: 'string', default: SIMPLE, label: 'Grammar', doc: 'The CGA text: rules, attrs, consts, styles', group: 'shape'},
        registry: {type: 'string', default: '{}', label: 'Registry', doc: 'JSON: {materials: {<id>: {color, roughness, metalness, opacity} | {catalog, url, scale, rotate, tint, color}}, meshes: {<id>: \'stretch\' | \'round\'}, roundSegments, defaultMaterial, pieces: {<id>: {url, fit, rotate, size, offset, key} | {gen, depth, variants, …its params}}}', group: 'look'},
        root: {type: 'string', default: '', label: 'Root rule', doc: 'The rule it starts from; empty: Start, or Lot', group: 'shape'},
        width: lotParam('Width', 16, ANY_SIZE),
        depth: lotParam('Depth', 16, ANY_SIZE),
        height: {type: 'number', default: 0, min: 0, max: 64, step: 0.1, label: 'Height', doc: 'The height it starts from (m): 0 is flat ground', group: 'shape'},
        footprint: footprintParam,
        show: showParam,
        part: partParam,
    },
    extras: {tags: ['grammar'], credit: 'Default grammar: symbios-shape\'s simple_building example (MIT, TheJanusStream)'},
}

/** The last text parsed (a change of another parameter builds again without parsing) */
let parsed: {text: string, grammar: GrammarText} | undefined

export async function generate({params, seed, viewer, provided}: GenerateContext) {
    const text: string = params.grammar
    const grammar = parsed?.text === text ? parsed.grammar : parseGrammarText(text)
    parsed = {text, grammar}
    // the grammar's own attrs take their declared values (the generic module has no parameters for them)
    const made = await build(provided.threepipe as Threepipe, viewer, grammar, params.registry, params, seed, params.root || grammar.root || 'Lot', 'model-grammar', false)
    return params.part ? withRules(made, text, parseGrammarRegistry(params.registry)) : made
}
