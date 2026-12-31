/**
 * The grammar modules (generators/src/model-grammar.ts, generators/grammars built by generators/build-grammars.mjs)
 * through RuntimeGeneratorPlugin (Node, threepipe imported here only). The .cga files derive exactly the models of
 * the Rust examples they come from (fixtures/derive-golden.json.gz); each module loads, builds, and builds again
 * with a changed attr, preset (a style), seed or lot; the generic module builds a text and a registry; the registry and the text
 * are checked, their errors naming the field.
 */
import {afterAll, beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher, LoadingManager} from 'three'
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import type {IObject3D, Object3D, RuntimeGeneratorPlugin as RuntimeGeneratorPluginType} from 'threepipe'
import {
    attrParam, grammarModule, grammarParams, grammarStages,
} from '../../../generators/src/model-grammar.js'
import {
    grammarInterpreter, grammarRegistry, type GrammarText, isGrammarAssetError, obbOverlap, parseGrammarRegistry, parseGrammarText, scopeNew,
    type ShapeModel, type ShapeObjectData,
} from '../../../generators/src/lib/grammar/index.js'
import {canon} from './canon.js'
import {type DeriveCase, fixtures, withGlibc} from './golden-cases.js'
// @ts-expect-error a script without types
import {grammarModuleSource, grammarNames, readGrammar} from '../../../generators/build-grammars.mjs'

let tp: typeof import('threepipe')
let dir: string, trusted: string
// (draw-*: the drawn things of examples/grammar-draw: a carriage, a field, a house on a drawn outline, a road and a wall module)
const NAMES = ['cottage', 'detailed-villa', 'draw-cart', 'draw-field', 'draw-house', 'draw-road', 'draw-wall', 'facade-street', 'facade-street-kit', 'house',
    'medieval-castle', 'parametric-hall',
    // Gablecrown's buildings (examples/grammar-rts/GRAMMARS.md; their own tests in tests/unit/grammar-rts) and its siege engines
    // (rts-caster, rts-ram: drawn as units)
    'rts-barracks', 'rts-caster', 'rts-farm', 'rts-gate', 'rts-granary', 'rts-hall', 'rts-house', 'rts-lumber', 'rts-market', 'rts-monument', 'rts-quarry',
    'rts-ram', 'rts-range', 'rts-smithy', 'rts-stable', 'rts-tower', 'rts-wall', 'rts-workshop', 'ruins', 'simple-building']
const engine = pathToFileURL(join(import.meta.dirname, '../../../generators/src/model-grammar.ts')).href
const url = (name: string) => trusted + 'model-grammar-' + name + '.mjs'

beforeAll(async() => {
    tp = await import('threepipe')
    dir = mkdtempSync(join(tmpdir(), 'grammar-modules-'))
    trusted = pathToFileURL(dir).href + '/'
    // the modules as the build writes them, the engine imported from the sources (vitest compiles them)
    for (const name of grammarNames()) {
        const {text, registry} = readGrammar(name)
        writeFileSync(join(dir, `model-grammar-${name}.mjs`), grammarModuleSource(name, text, registry, engine))
    }
    writeFileSync(join(dir, 'model-grammar.mjs'), `export * from ${JSON.stringify(engine)}\n`)
}, 60_000)

afterAll(() => rmSync(dir, {recursive: true, force: true}))

/** A viewer with the parts the plugin uses (as tests/unit/runtime-generator-plugin.test.ts has it) */
function setup() {
    const object3dManager = new tp.Object3DManager()
    const viewer = Object.assign(new EventDispatcher<any>(), {
        object3dManager,
        assetManager: {importer: {addImporter: () => undefined, removeImporter: () => undefined}},
        forPlugin: () => undefined,
        getPlugin: () => undefined,
        renderManager: {resetShadows: vi.fn()},
        setDirty: vi.fn(),
        timeline: {time: 0},
        import: importFile,
    }) as any
    const plugin = new tp.RuntimeGeneratorPlugin()
    plugin.trustedUrls.push(trusted)
    plugin.onAdded(viewer)
    return plugin
}

/** The treegen models the cottage's yard uses: their LOD1 files' sizes (m), for stand-ins (Node loads no images) */
const TREEGEN: Record<string, [number, number, number]> = {
    'post-oak-young-lod1.glb': [2.251, 3.292, 2.219], 'field-maple-young.glb': [3.101, 4.344, 3.092], 'american-elderberry-lod1.glb': [2.921, 3.050, 3.035],
}

/** The files a grammar imports: a catalog material or a treegen model (stand-ins), or a Kenney kit piece */
function importFile(file: string): Promise<unknown> {
    if (file.endsWith('.pmat')) return Promise.resolve(catalogMaterial(file))
    const tree = TREEGEN[file.split('/').pop()!]
    if (tree) {
        const mesh = new tp.Mesh(new tp.BoxGeometry(...tree), new tp.PhysicalMaterial())
        mesh.position.y = tree[1] / 2
        return Promise.resolve(new tp.Group().add(mesh))
    }
    return parseKit(file)
}

/** A catalog material's stand-in: a PhysicalMaterial with a colour map and a normal map without images */
function catalogMaterial(file: string) {
    const m = new tp.PhysicalMaterial({map: new tp.Texture(), normalMap: new tp.Texture()})
    m.name = file.split('/').pop()!
    return m
}

/** A Kenney piece's catalog URL parsed from its fixture copy (fixtures/kenney-modular-buildings; Node decodes no images) */
async function parseKit(file: string): Promise<Object3D> {
    const kenney = join(fixtures, 'kenney-modular-buildings')
    const loader = new tp.GLTFLoader2(new LoadingManager())
    for (const ext of tp.GLTFLoader2.ImportExtensions) loader.register(ext)
    loader.register(() => ({name: 'node-no-images', loadTexture: () => Promise.resolve(new tp.Texture())}) as any)
    const b = readFileSync(join(kenney, file.split('/').pop()!))
    return ((await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), pathToFileURL(kenney).href + '/')) as any).scene
}

/** Builds a module into a new object, as `viewer.load(url, {fileExtension: 'tpgen', ...})` does */
const load = (plugin: RuntimeGeneratorPluginType, u: string, options?: Record<string, any>): Promise<IObject3D> => (plugin as any)._load(u, options)

/** The objects buildObject made (under the plugin's root: the generated Group, then its meshes and assets) */
function shapeObjects(o: Object3D): Object3D[] {
    const out: Object3D[] = []
    o.traverse(c => {
        if (Array.isArray((c.userData as ShapeObjectData).terminals)) out.push(c)
    })
    return out
}
const derive: DeriveCase[] = JSON.parse(readFileSync(join(fixtures, 'derive-cases.json'), 'utf8'))
const golden: {name: string, results: {model: ShapeModel}[]}[] = JSON.parse(gunzipSync(readFileSync(join(fixtures, 'derive-golden.json.gz'))).toString('utf8'))
/** The terminals built: each in one object (an instanced asset's terminals are in each of its meshes' objects: once) */
const terminalsOf = (o: Object3D) => shapeObjects(o).filter(c => !((c.userData as ShapeObjectData).part! > 0))
    .reduce((n, c) => n + new Set((c.userData as ShapeObjectData).terminals).size, 0)
const sizeOf = (o: Object3D) => new tp.Box3().setFromObject(o).getSize(new tp.Vector3())

describe('the grammar files', () => {
    test('are the four examples, our five, the five drawn things and Gablecrown\'s sixteen buildings and two engines', () => {
        expect(grammarNames()).toEqual(NAMES)
    })

    // the .cga text is the examples' rules: the villa's and castle's `add_rule` calls written `Name --> ops`, the
    // castle's `add_weighted_rules` as `50% … | 50% …` (weights 0.5 for 50: the same odds), the hall's statements
    test.each([
        ['detailed-villa', 'bevy detailed_villa'], ['medieval-castle', 'bevy medieval_castle'], ['parametric-hall', 'bevy parametric_hall default'],
        ['parametric-hall', 'bevy parametric_hall Modest'], ['parametric-hall', 'bevy parametric_hall Grand'], ['simple-building', 'example simple_building'],
    ])('%s derives the Rust models of "%s", exactly', (name, caseName) => {
        const grammar = parseGrammarText(readGrammar(name).text)
        const c = derive.find(d => d.name === caseName)!, g = golden.find(d => d.name === caseName)!
        let i = 0
        for (const scope of c.scopes) {
            for (const seed of c.seeds) {
                const interp = grammarInterpreter(grammar)
                if (c.style) interp.setStyle(c.style)
                interp.seed = seed ?? 0
                const model = withGlibc(() => interp.derive(scope, c.root))
                expect(canon({model}), `${caseName} run ${i}`).toBe(canon(g.results[i]))
                i++
            }
        }
    })
})

describe('the grammar modules', () => {
    test.each(NAMES)('%s: its parameters are its attrs, lot and seed, its presets its styles; it builds every terminal', async name => {
        const plugin = setup()
        const module = await plugin.module(url(name))
        const grammar = parseGrammarText(readGrammar(name).text)
        const info = module.generator
        expect(info.name).toBe('model-grammar-' + name)
        expect(info.label).toBe(grammar.label)
        const credits: Record<string, RegExp> = {
            'ruins': /^threepipe \(MIT\)$/, 'facade-street': /^threepipe \(MIT\)$/,
            'cottage': /^threepipe \(MIT\); rule changes and the details stage from the Meadow Cottage study \(Palash Bansal, MIT\); materials: Poly Haven and ShareTextures \(CC0\); the tree and shrub: treegen \(MIT, SamG-Coder\)$/,
            'house': /^threepipe \(MIT\); materials: Poly Haven and ShareTextures \(CC0\); the trees and shrubs: treegen \(MIT, SamG-Coder\)$/,
            'facade-street-kit': /^threepipe \(MIT\); its windows and doors: Kenney's Modular Buildings \(CC0-1\.0/,
            'draw-cart': /^threepipe \(MIT\); materials: ShareTextures \(CC0\)$/, 'draw-wall': /^threepipe \(MIT\); materials: Poly Haven and ShareTextures \(CC0\)$/,
            'draw-house': /^threepipe \(MIT\); materials: Poly Haven and ShareTextures \(CC0\)$/, 'draw-field': /^threepipe \(MIT\); materials: Poly Haven \(CC0\)$/, 'draw-road': /^threepipe \(MIT\); materials: Poly Haven \(CC0\)$/,
        }
        // Gablecrown's: threepipe's, with the catalog's CC0 materials (and treegen where a grammar has its trees; the
        // Homestead the Meadow Cottage study's rules and images)
        const rts = /^threepipe \(MIT\); (the cottage's rules .*; )?materials: .*\(CC0\)/
        expect(info.extras?.credit).toMatch(credits[name] ?? (name.startsWith('rts-') ? rts : /MIT, TheJanusStream/))
        expect(Object.keys(info.params)).toEqual([...grammar.attrs.map(a => a.name), 'width', 'depth', 'footprint', 'show', 'part'])
        expect(info.presets).toEqual(grammar.styles.length ? grammar.stylePresets : undefined)
        expect(info.params.width.default).toBe(grammar.lot![0])
        expect(info.params.depth.default).toBe(grammar.lot![1])
        expect(info.seed).toBe(grammar.seed ?? 0)
        const object = await load(plugin, url(name))
        // the same model as the grammar derived directly
        const interp = grammarInterpreter(grammar)
        interp.seed = info.seed
        const model = interp.derive({position: [0, 0, 0], rotation: [0, 0, 0, 1], size: [grammar.lot![0], 0, grammar.lot![1]]}, 'Lot')
        // (but those a post stage replaces: the details stage's paths, laid as pavers)
        const stages = grammarStages(parseGrammarRegistry(readGrammar(name).registry))
        const dropped = model.terminals.filter(t => stages.some(s => s.stage.drops?.(t, s.options))).length
        expect(terminalsOf(object)).toBe(model.terminals.length - dropped)
        expect(plugin.resultOf(object)?.extras).toMatchObject({grammar: 'model-grammar-' + name, terminals: model.terminals.length, root: 'Lot'})
        expect(plugin.resultOf(object)?.extras.dropped).toBe(dropped || undefined)
        // the lot centred on the origin; the building on it (roofs and walls stand out of it a little)
        const [w, d] = grammar.lot!
        expect(object.getObjectByName('Shape')!.position.toArray()).toEqual([-w / 2, 0, -d / 2])
        const box = new tp.Box3().setFromObject(object)
        expect(box.min.x).toBeGreaterThan(-w / 2 - 2)
        expect(box.max.x).toBeLessThan(w / 2 + 2)
        expect(box.min.z).toBeGreaterThan(-d / 2 - 2)
        expect(box.max.z).toBeLessThan(d / 2 + 2)
        expect(object.userData.generator).toMatchObject({name: 'model-grammar-' + name, seed: info.seed})
    })

    test('the hall: Floors changes its height; its styles are presets of the sliders; round columns, the registry\'s colours', async() => {
        const plugin = setup()
        const module = await plugin.module(url('parametric-hall'))
        expect(module.generator.params.Floors).toMatchObject({type: 'number', default: 4, min: 2, max: 12, step: 1, label: 'Floors'})
        expect(module.generator.params.width).toMatchObject({default: 18, min: 8, max: 72, step: 0.5})
        expect(module.generator.params.style).toBeUndefined()
        // Grand extends Modest: Modest's Floors 2, then its own 6
        expect(module.generator.presets).toEqual({Modest: {Floors: 2}, Grand: {Floors: 6}})
        const hall = await load(plugin, url('parametric-hall'))
        const base = {n: terminalsOf(hall), h: sizeOf(hall).y}
        await plugin.regenerate(hall, {params: {Floors: 6}})
        const six = {n: terminalsOf(hall), h: sizeOf(hall).y}
        expect(six.n).toBeGreaterThan(base.n)
        expect(six.h).toBeCloseTo(base.h + 2 * 3.4, 1)
        // a preset is the style applied to the sliders
        await plugin.regenerate(hall, {params: module.generator.presets!.Modest})
        expect(sizeOf(hall).y).toBeCloseTo(base.h - 2 * 3.4, 1)
        expect(plugin.resultOf(hall)?.extras).toMatchObject({attrs: {Floors: 2}})
        // Grand, then Floors 4: the slider is the attr (as the hall without a style)
        await plugin.regenerate(hall, {params: module.generator.presets!.Grand})
        expect(terminalsOf(hall)).toBe(six.n)
        await plugin.regenerate(hall, {params: {Floors: 4}})
        expect(terminalsOf(hall)).toBe(base.n)
        // its columns are 20-segment prisms; materials are PhysicalMaterials of the registry's colours
        const column = shapeObjects(hall).find(c => (c.userData as ShapeObjectData).meshIds.includes('Column')) as any
        expect(column.geometry.attributes.position.count).toBe(21 * 2 + 2 * 22)
        expect(column.material.isPhysicalMaterial ?? column.material.type === 'MeshPhysicalMaterial').toBe(true)
        expect('#' + column.material.color.getHexString(tp.SRGBColorSpace)).toBe('#e6e3d9')
        expect(column.material.roughness).toBe(0.35)
    })

    test.each(['Modest', 'Grand'])('the hall\'s preset %s gives the Rust models of setStyle(%s), exactly', style => {
        const grammar = parseGrammarText(readGrammar('parametric-hall').text)
        const c = derive.find(d => d.name === `bevy parametric_hall ${style}`)!, g = golden.find(d => d.name === c.name)!
        c.seeds.forEach((seed, i) => {
            const interp = grammarInterpreter(grammar)
            for (const [k, v] of Object.entries(grammar.stylePresets[style])) interp.setAttr(k, v)
            interp.seed = seed ?? 0
            expect(canon({model: withGlibc(() => interp.derive(c.scopes[0], c.root))})).toBe(canon(g.results[i]))
        })
    })

    test('the castle: a new seed rolls other towers and wings; the lot\'s width stretches it', async() => {
        const plugin = setup()
        const castle = await load(plugin, url('medieval-castle'))
        const a = {n: terminalsOf(castle), size: sizeOf(castle)}
        await plugin.regenerate(castle, {seed: 7})
        const b = {n: terminalsOf(castle), size: sizeOf(castle)}
        expect(b.n).not.toBe(a.n)
        await plugin.regenerate(castle, {seed: 42, params: {width: 100}})
        expect(sizeOf(castle).x).toBeCloseTo(a.size.x + 25, 0)
    })

    test('the villa: a wider lot, the same house; stretched panes', async() => {
        const plugin = setup()
        const villa = await load(plugin, url('detailed-villa'))
        const n = terminalsOf(villa)
        await plugin.regenerate(villa, {params: {width: 30}})
        // the lot's absolute splits keep the house and garage; the lot's box grows by what the splits leave
        expect(terminalsOf(villa)).toBe(n)
        const pane = shapeObjects(villa).find(c => (c.userData as ShapeObjectData).meshIds.includes('Pane')) as any
        const uv = Array.from(pane.geometry.attributes.uv.array as Float32Array)
        expect(Math.max(...uv)).toBeLessThanOrEqual(1)
        expect('#' + pane.material.color.getHexString(tp.SRGBColorSpace)).toBe('#1a334d')
    })
})

/** A grammar's model at attr values (the declared ones, then `attrs`) on its lot, as the module derives it */
function modelOf(grammar: GrammarText, attrs: Record<string, number>, seed: number): ShapeModel {
    const interp = grammarInterpreter(grammar)
    for (const a of grammar.attrs) interp.setAttr(a.name, attrs[a.name] ?? a.value)
    interp.seed = seed
    return interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [grammar.lot![0], 0, grammar.lot![1]]), 'Lot')
}
const count = (m: ShapeModel, id: string) => m.terminals.filter(t => t.mesh_id === id).length
const SEEDS = [0, 1, 2, 3, 4]

describe('every slider\'s range derives', () => {
    // each module at each parameter's min and max (the others at their defaults); the lot's four corners (min width
    // with max depth, …), alone and with each other parameter at its min and its max, and with all of them at their
    // mins and at their maxes; on three seeds: no error (a range that a grammar cannot fill is the range's mistake),
    // and each derivation in reasonable time (measured at the largest: under 50 ms)
    test.each(NAMES)('%s', name => {
        const {text, registry} = readGrammar(name)
        const {generator} = grammarModule(text, registry, {name})
        const grammar = parseGrammarText(text)
        const params = generator.params
        const defaults = Object.fromEntries(Object.entries(params).map(([k, p]) => [k, p.default as number]))
        const others = Object.keys(params).filter(k => k !== 'width' && k !== 'depth')
        const corners = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => ({
            width: a ? params.width.max! : params.width.min!, depth: b ? params.depth.max! : params.depth.min!,
        }))
        const runs: Record<string, number>[] = [
            ...Object.entries(params).flatMap(([k, p]) => [{...defaults, [k]: p.min!}, {...defaults, [k]: p.max!}]),
            ...corners.flatMap(c => [
                {...defaults, ...c},
                ...others.flatMap(k => [{...defaults, ...c, [k]: params[k].min!}, {...defaults, ...c, [k]: params[k].max!}]),
                {...defaults, ...Object.fromEntries(others.map(k => [k, params[k].min!])), ...c},
                {...defaults, ...Object.fromEntries(others.map(k => [k, params[k].max!])), ...c},
            ]),
        ]
        const failed: string[] = []
        let slowest = 0
        for (const ps of runs) {
            for (const seed of [generator.seed, generator.seed + 1, generator.seed + 2]) {
                const interp = grammarInterpreter(grammar)
                for (const a of grammar.attrs) interp.setAttr(a.name, ps[a.name])
                interp.seed = seed
                const t = performance.now()
                try {
                    interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [ps.width, 0, ps.depth]), grammar.root ?? 'Lot')
                } catch (e) {
                    failed.push(`${JSON.stringify(ps)} seed ${seed}: ${(e as Error).message}`)
                }
                slowest = Math.max(slowest, performance.now() - t)
            }
        }
        expect(failed).toEqual([])
        // (a generous bound, for a slow machine: a blow-up, not a measurement)
        expect(slowest).toBeLessThan(2000)
    }, 120_000)
})

describe('our grammars', () => {
    const ruins = parseGrammarText(readGrammar('ruins').text), street = parseGrammarText(readGrammar('facade-street').text)

    test.each(['ruins', 'facade-street'])('%s: the same seed gives the same model, another seed another; within the limits', name => {
        const g = parseGrammarText(readGrammar(name).text)
        const counts = SEEDS.map(seed => {
            const a = modelOf(g, {}, seed)
            expect(canon(modelOf(g, {}, seed))).toBe(canon(a))
            return a.terminals.length
        })
        expect(canon(modelOf(g, {}, 0))).not.toBe(canon(modelOf(g, {}, 1)))
        // a few hundred terminals on the default lot
        expect(Math.min(...counts)).toBeGreaterThan(300)
        expect(Math.max(...counts)).toBeLessThan(700)
    })

    test('ruins: more Decay, fewer wall stones and more rubble; more rooms, more floors; higher walls, more courses', () => {
        for (const seed of SEEDS) {
            const blocks = [0, 0.3, 0.6, 0.9].map(Decay => count(modelOf(ruins, {Decay}, seed), 'Block'))
            expect(blocks.every((b, i) => i === 0 || b < blocks[i - 1]), `seed ${seed}: ${blocks}`).toBe(true)
            const rubble = [0, 0.3, 0.6, 0.9].map(Decay => count(modelOf(ruins, {Decay}, seed), 'Rubble'))
            expect(rubble[0]).toBe(0)
            expect(rubble.every((r, i) => i === 0 || r > rubble[i - 1]), `seed ${seed}: ${rubble}`).toBe(true)
            expect(count(modelOf(ruins, {Rooms: 6}, seed), 'Floor')).toBeGreaterThan(count(modelOf(ruins, {Rooms: 1}, seed), 'Floor'))
            expect(count(modelOf(ruins, {WallH: 5}, seed), 'Block')).toBeGreaterThan(count(modelOf(ruins, {WallH: 2}, seed), 'Block'))
        }
        // ten columns on the 24 m front (on the platform's top face: their height is along its normal, scope Z);
        // broken ones are shorter
        const columns = modelOf(ruins, {Decay: 0.9}, 1).terminals.filter(t => t.mesh_id === 'Column')
        expect(columns.length).toBe(10)
        expect(Math.min(...columns.map(c => c.scope.size[2]))).toBeLessThan(4.5)
        expect(Math.max(...columns.map(c => c.scope.size[2]))).toBe(4.5)
        // a well or an apse, one for the compound
        for (const seed of SEEDS) {
            const m = modelOf(ruins, {}, seed)
            expect(count(m, 'Well') + count(m, 'Apse')).toBe(1)
        }
    })

    test('the facade street: Houses houses; Floors caps their height; no Variety, plain plaster; Pitched picks the roofs', () => {
        for (const seed of SEEDS) {
            for (const Houses of [2, 4, 6, 8, 12]) expect(count(modelOf(street, {Houses}, seed), 'Cornice')).toBe(Houses)
            const top = (m: ShapeModel) => Math.max(...m.terminals.filter(t => t.mesh_id === 'Cornice').map(t => t.scope.position[1]))
            const low = modelOf(street, {Floors: 2}, seed), high = modelOf(street, {Floors: 8}, seed)
            // the cornice of a house of n floors is at 3.6 + (n - 1) · 3
            expect(top(low)).toBeCloseTo(3.6 + 3, 6)
            expect(top(high)).toBeGreaterThan(top(low))
            expect(top(high)).toBeLessThanOrEqual(3.6 + 7 * 3 + 1e-9)
            const plain = modelOf(street, {Variety: 0}, seed)
            expect(plain.terminals.filter(t => t.mesh_id === 'Wall').every(t => t.material?.id === 'Plaster')).toBe(true)
            expect(count(modelOf(street, {Pitched: 0}, seed), 'Roof')).toBe(0)
            expect(count(modelOf(street, {Pitched: 1}, seed), 'Deck')).toBe(0)
        }
    })

    test('the facade street: a chimney stands only where it runs into no party wall; beside a taller neighbour there is none', () => {
        let skipped = 0
        for (const seed of SEEDS) {
            const m = modelOf(street, {}, seed)
            const party = m.terminals.filter(t => t.label === 'party')
            const chimneys = m.terminals.filter(t => t.mesh_id === 'Chimney')
            for (const c of chimneys) expect(party.some(p => obbOverlap(c.scope, p.scope))).toBe(false)
            skipped += count(m, 'Cornice') - chimneys.length
        }
        expect(skipped).toBeGreaterThan(0)
    })

    test('their presets are their styles', async() => {
        const plugin = setup()
        const r = await plugin.module(url('ruins')), s = await plugin.module(url('facade-street'))
        expect(r.generator.presets).toEqual({Fresh: {Decay: 0.1, Rooms: 3, WallH: 3.5}, Ancient: {Decay: 0.8, Rooms: 3, WallH: 3.5}})
        expect(s.generator.presets).toEqual({
            OldTown: {Houses: 6, Floors: 4, Variety: 0.85, Pitched: 0.95},
            Modern: {Houses: 5, Floors: 6, Variety: 0.2, Pitched: 0.1},
        })
        const o = await load(plugin, url('facade-street'))
        await plugin.regenerate(o, {params: s.generator.presets!.Modern})
        expect(plugin.resultOf(o)?.extras).toMatchObject({attrs: {Houses: 5, Floors: 6}})
        expect(shapeObjects(o).flatMap(c => (c.userData as ShapeObjectData).meshIds).filter(id => id === 'Cornice').length).toBe(5)
    })
})

describe('the generic module (model-grammar)', () => {
    test('builds a text and a registry; by default symbios-shape\'s simple building', async() => {
        const plugin = setup()
        const module = await plugin.module(trusted + 'model-grammar.mjs')
        expect(Object.keys(module.generator.params)).toEqual(['grammar', 'registry', 'root', 'width', 'depth', 'footprint', 'show', 'part'])
        const simple = await load(plugin, trusted + 'model-grammar.mjs')
        // 2 columns and a shop front, 6 windows on each of 2 floors, a roof
        expect(terminalsOf(simple)).toBe(16)
        // the villa's text and registry: the villa module's object
        const {text, registry} = readGrammar('detailed-villa')
        await plugin.regenerate(simple, {params: {grammar: text, registry: JSON.stringify(registry), width: 20, depth: 16}, seed: 99})
        const villa = await load(setup(), url('detailed-villa'))
        expect(terminalsOf(simple)).toBe(terminalsOf(villa))
        expect(sizeOf(simple).toArray()).toEqual(sizeOf(villa).toArray())
        // another root rule: an implicit terminal
        await plugin.regenerate(simple, {params: {root: 'Nothing'}})
        expect(terminalsOf(simple)).toBe(1)
    })

    test('a bad registry or text fails the build with the field', async() => {
        const plugin = setup()
        const o = await load(plugin, trusted + 'model-grammar.mjs')
        await expect(plugin.regenerate(o, {params: {registry: '{"materials": {"Brick": {"color": "brick"}}}'}})).rejects.toThrow('registry.materials.Brick.color')
        await expect(plugin.regenerate(o, {params: {registry: '{}', grammar: 'Lot --> Extrude(3) I("A")\nBad --> Split(Q) { 1: A }'}})).rejects.toThrow('grammar:2')
    })
})

describe('the asset: the registry and the text, checked', () => {
    const err = (f: () => unknown) => {
        try {
            f()
        } catch (e) {
            expect(isGrammarAssetError(e)).toBe(true)
            return (e as Error).message
        }
        throw new Error('no error')
    }

    test('registry errors name the field', () => {
        expect(err(() => parseGrammarRegistry('{"materials": {}, "colours": {}}'))).toBe('registry.colours: unknown key (one of materials, meshes, roundSegments, defaultMaterial, pieces, post, final)')
        expect(err(() => parseGrammarRegistry('{"materials": {"Brick": {"color": "#12345"}}}'))).toBe('registry.materials.Brick.color: "#12345" is not a \'#rrggbb\' colour')
        expect(err(() => parseGrammarRegistry('{"materials": {"Brick": {"color": "#123456", "shine": 1}}}'))).toBe('registry.materials.Brick.shine: unknown key (one of color, roughness, metalness, opacity, weather)')
        expect(err(() => parseGrammarRegistry('{"materials": {"Brick": {"color": "#123456", "roughness": 2}}}'))).toBe('registry.materials.Brick.roughness: 2 is not a number from 0 to 1')
        expect(err(() => parseGrammarRegistry('{"materials": {"Brick": "red"}}'))).toBe('registry.materials.Brick: is not an object')
        expect(err(() => parseGrammarRegistry('{"meshes": {"Pane": "stretched"}}'))).toBe('registry.meshes.Pane: "stretched" is not \'stretch\' or \'round\'')
        expect(err(() => parseGrammarRegistry('{"roundSegments": 2.5}'))).toBe('registry.roundSegments: 2.5 is not a whole number ≥ 0')
        expect(err(() => parseGrammarRegistry('{"defaultMaterial": {"roughness": 0.5}}'))).toBe('registry.defaultMaterial.color: undefined is not a \'#rrggbb\' colour')
        expect(err(() => parseGrammarRegistry('{materials: 1}'))).toMatch(/^registry: not JSON/)
        expect(err(() => parseGrammarRegistry('[]'))).toBe('registry: is not an object')
        expect(parseGrammarRegistry('')).toEqual({})
    })

    test('text errors name the line', () => {
        expect(err(() => parseGrammarText('Lot --> Extrude(3) A\n\n// a comment\nA --> Split(Q) { 1: B }'))).toMatch(/^grammar:4: /)
        expect(err(() => parseGrammarText('// @floors 3\nLot --> I("A")'))).toBe('grammar:1 @floors: unknown (one of @label, @doc, @credit, @lot, @seed, @root, @param)')
        expect(err(() => parseGrammarText('// @param Floors 1..4\nLot --> I("A")'))).toBe('grammar: @param Floors: there is no attr Floors')
        expect(err(() => parseGrammarText('// @param Floors 4..1\nattr Floors = 2'))).toBe('grammar:1 @param: min 4 > max 1')
        expect(err(() => parseGrammarText('// @lot 10 by 4\nLot --> I("A")'))).toBe('grammar:1 @lot: "10 by 4" is not "<width> x <depth>"')
        expect(err(() => parseGrammarText('// @seed -1'))).toBe('grammar:1 @seed: -1 is not a whole number ≥ 0')
        expect(err(() => parseGrammarText('const H = 3\nattr F = 2\nstyle Tall { H = 9 }'))).toBe('grammar:3: style Tall sets H, which is not an attr')
        expect(err(() => parseGrammarText('attr F = 2\nstyle Tall extends Big { F = 9 }'))).toBe('grammar:2: style Tall extends unknown style Big')
    })

    test('block comments, over lines too: before, between and inside statements; strings keep their slashes', () => {
        const plain = parseGrammarText('attr F = 2\nLot --> Split(X) { 1: A | ~1: B }\nB --> I("B//x")')
        const commented = parseGrammarText(`/* a header,
   over two lines */
attr F = 2 /* a trailing note */
/* between
   the rules */
Lot --> Split(X) { 1: A /* the first
  and the second */
    | ~1: B }
/* c */ B --> I("B//x") // a line comment`)
        expect(commented.statements).toEqual(plain.statements)
        // a comment before a continuation keeps it a continuation; one before a rule starts it
        expect(parseGrammarText('Lot --> 50% I("A")\n/* or */ | 50% I("B")').statements).toEqual(parseGrammarText('Lot --> 50% I("A") | 50% I("B")').statements)
        expect(parseGrammarText('A --> I("A")\n/* the next */ B --> I("B /* not a comment */")').statements.length).toBe(2)
        // a // @ line inside a block comment is not a directive
        expect(parseGrammarText('/*\n// @lot 99 x 99\n*/\nLot --> I("A")').lot).toBeUndefined()
        expect(err(() => parseGrammarText('Lot --> I("A")\n/* never closed\nB --> I("B")'))).toBe('grammar:2: a /* comment that is not closed')
        // a statement's error has its first line
        expect(err(() => parseGrammarText('/* one\ntwo */\nLot --> Split(Q) { 1: A }'))).toMatch(/^grammar:3: /)
    })

    test('the lot\'s ranges are @param width and depth; a default outside its range is an error', () => {
        const g = parseGrammarText('// @lot 20 x 16\n// @param width 20..40 step 0.5 "Width (m)"\nLot --> I("A")')
        expect(grammarParams(g).width).toMatchObject({default: 20, min: 20, max: 40, step: 0.5, label: 'Width (m)'})
        expect(grammarParams(g).depth).toMatchObject({default: 16, min: 4, max: 64})
        expect(err(() => parseGrammarText('// @lot 20 x 16\n// @param width 30..40'))).toBe('grammar: @param width: the default 20 is outside 30..40')
        expect(err(() => parseGrammarText('attr F = 1\n// @param F 2..4'))).toBe('grammar: @param F: the default 1 is outside 2..4')
    })

    test('a statement over several lines; the directives', () => {
        const g = parseGrammarText(`// @lot 12 x 8
// @seed 3
// @param Height 2..20 step 0.5 "Height (m)"
attr Height = 9
style Tall { Height = 15 }
Lot --> 60% Extrude(Height) A
    | 40% Extrude(Height / 2) A
A --> Split(Y) {
    1: B |
    ~1: C
}`)
        expect(g.statements.length).toBe(4)
        expect(g).toMatchObject({lot: [12, 8], seed: 3, attrs: [{name: 'Height', value: 9}], styles: ['Tall'], stylePresets: {Tall: {Height: 15}},
            params: {Height: {min: 2, max: 20, step: 0.5, label: 'Height (m)'}}})
        expect(grammarParams(g).Height).toMatchObject({default: 9, min: 2, max: 20, step: 0.5, label: 'Height (m)'})
    })

    test('an attr without a @param line: a quarter to four times its value', () => {
        expect(attrParam('Floors', 4)).toMatchObject({default: 4, min: 1, max: 16, step: 1})
        expect(attrParam('FloorH', 3.4)).toMatchObject({default: 3.4, min: 0.85, max: 13.6, step: 0.1})
        expect(attrParam('Inset', 0.3)).toMatchObject({min: 0.075, max: 1.2, step: 0.01})
        expect(attrParam('Lean', 0)).toMatchObject({min: 0, max: 1, step: 0.01})
        expect(attrParam('Drop', -2)).toMatchObject({min: -8, max: -0.5, step: 0.1})
        expect(() => grammarParams(parseGrammarText('attr width = 3'))).toThrow('the attr width has the name of a parameter')
    })

    test('the registry\'s materials are PhysicalMaterials made once per id; its meshes stretch or round', () => {
        const {registry, material} = grammarRegistry<any, any>(parseGrammarRegistry({
            materials: {Glass: {color: '#336699', roughness: 0.1, metalness: 0.8, opacity: 0.4}},
            meshes: {Pane: 'stretch', Column: 'round'}, roundSegments: 9, defaultMaterial: {color: '#ffffff', roughness: 0.5},
        }), tp)
        const glass = material('Glass')
        expect(material('Glass')).toBe(glass)
        expect(material('Brick')).toBeUndefined()
        expect(glass).toMatchObject({roughness: 0.1, metalness: 0.8, opacity: 0.4, transparent: true, name: 'Glass'})
        expect(glass.color.getHexString(tp.SRGBColorSpace)).toBe('336699')
        expect(registry.shouldStretchUvs('Pane', undefined)).toBe(true)
        expect(registry.roundSegmentsFor('Column', undefined)).toBe(9)
        expect(registry.defaultMaterial.roughness).toBe(0.5)
    })
})

describe('built modules', () => {
    const dist = join(import.meta.dirname, '../../../generators/dist')
    test.skipIf(!existsSync(join(dist, 'model-grammar-parametric-hall.js')))('generators/dist: each grammar module loads through RuntimeGeneratorPlugin and builds', async() => {
        const plugin = new tp.RuntimeGeneratorPlugin()
        plugin.trustedUrls.push(pathToFileURL(dist).href + '/')
        expect(JSON.parse(readFileSync(join(dist, 'grammars.json'), 'utf8'))).toEqual(NAMES.map(n => 'model-grammar-' + n))
        for (const name of NAMES) {
            const module = await plugin.module(pathToFileURL(join(dist, `model-grammar-${name}.js`)).href)
            const params = Object.fromEntries(Object.entries(module.generator.params).map(([k, p]) => [k, p.default]))
            const out: any = await module.generate({params, seed: module.generator.seed, viewer: {import: importFile} as any, provided: {threepipe: tp}})
            expect(out.extras.terminals).toBeGreaterThan(0)
            expect(terminalsOf(out.object)).toBe(out.extras.terminals - (out.extras.dropped ?? 0))
        }
    })
})
