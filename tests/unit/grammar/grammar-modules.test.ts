/**
 * The grammar modules (generators/src/model-grammar.ts, generators/grammars built by generators/build-grammars.mjs)
 * through RuntimeGeneratorPlugin (Node, threepipe imported here only). The .cga files derive exactly the models of
 * the Rust examples they come from (fixtures/derive-golden.json.gz); each module loads, builds, and builds again
 * with a changed attr, style, seed or lot; the generic module builds a text and a registry; the registry and the text
 * are checked, their errors naming the field.
 */
import {afterAll, beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher} from 'three'
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import type {IObject3D, Object3D, RuntimeGeneratorPlugin as RuntimeGeneratorPluginType} from 'threepipe'
import {
    attrParam, grammarParams,
} from '../../../generators/src/model-grammar.js'
import {
    grammarInterpreter, grammarRegistry, isGrammarAssetError, parseGrammarRegistry, parseGrammarText, type ShapeModel, type ShapeObjectData,
} from '../../../generators/src/lib/grammar/index.js'
import {canon} from './canon.js'
import {type DeriveCase, fixtures, withGlibc} from './golden-cases.js'
// @ts-expect-error a script without types
import {grammarModuleSource, grammarNames, readGrammar} from '../../../generators/build-grammars.mjs'

let tp: typeof import('threepipe')
let dir: string, trusted: string
const NAMES = ['detailed-villa', 'medieval-castle', 'parametric-hall', 'simple-building']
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
    }) as any
    const plugin = new tp.RuntimeGeneratorPlugin()
    plugin.trustedUrls.push(trusted)
    plugin.onAdded(viewer)
    return plugin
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
const terminalsOf = (o: Object3D) => shapeObjects(o).reduce((n, c) => n + (c.userData as ShapeObjectData).terminals.length, 0)
const sizeOf = (o: Object3D) => new tp.Box3().setFromObject(o).getSize(new tp.Vector3())

describe('the grammar files', () => {
    test('are the four examples', () => {
        expect(grammarNames()).toEqual(NAMES)
    })

    // the .cga text is the examples' rules: the villa's and castle's `add_rule` calls written `Name --> ops`, the
    // castle's `add_weighted_rules` as `50% … | 50% …` (weights 0.5 for 50: the same odds), the hall's statements
    const derive: DeriveCase[] = JSON.parse(readFileSync(join(fixtures, 'derive-cases.json'), 'utf8'))
    const golden: {name: string, results: {model: ShapeModel}[]}[] = JSON.parse(gunzipSync(readFileSync(join(fixtures, 'derive-golden.json.gz'))).toString('utf8'))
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
    test.each(NAMES)('%s: its parameters are its attrs, styles, lot and seed; it builds every terminal', async name => {
        const plugin = setup()
        const module = await plugin.module(url(name))
        const grammar = parseGrammarText(readGrammar(name).text)
        const info = module.generator
        expect(info.name).toBe('model-grammar-' + name)
        expect(info.label).toBe(grammar.label)
        expect(info.extras?.credit).toMatch(/MIT, TheJanusStream/)
        expect(Object.keys(info.params)).toEqual([...grammar.attrs.map(a => a.name), ...grammar.styles.length ? ['style'] : [], 'width', 'depth'])
        expect(info.params.width.default).toBe(grammar.lot![0])
        expect(info.params.depth.default).toBe(grammar.lot![1])
        expect(info.seed).toBe(grammar.seed ?? 0)
        const object = await load(plugin, url(name))
        // the same model as the grammar derived directly
        const interp = grammarInterpreter(grammar)
        interp.seed = info.seed
        const model = interp.derive({position: [0, 0, 0], rotation: [0, 0, 0, 1], size: [grammar.lot![0], 0, grammar.lot![1]]}, 'Lot')
        expect(terminalsOf(object)).toBe(model.terminals.length)
        expect(plugin.resultOf(object)?.extras).toMatchObject({grammar: 'model-grammar-' + name, terminals: model.terminals.length, root: 'Lot'})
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

    test('the hall: Floors and the styles change its height; round columns, the registry\'s colours', async() => {
        const plugin = setup()
        const module = await plugin.module(url('parametric-hall'))
        expect(module.generator.params.Floors).toMatchObject({type: 'number', default: 4, min: 1, max: 12, step: 1, label: 'Floors'})
        expect(module.generator.params.style).toMatchObject({type: 'string', default: '(none)', options: ['(none)', 'Modest', 'Grand']})
        const hall = await load(plugin, url('parametric-hall'))
        const base = {n: terminalsOf(hall), h: sizeOf(hall).y}
        await plugin.regenerate(hall, {params: {Floors: 6}})
        const six = {n: terminalsOf(hall), h: sizeOf(hall).y}
        expect(six.n).toBeGreaterThan(base.n)
        expect(six.h).toBeCloseTo(base.h + 2 * 3.4, 1)
        // a style with the attr at its default: the style's floors (Grand: 6); Modest: 2
        await plugin.regenerate(hall, {params: {Floors: 4, style: 'Grand'}})
        expect(terminalsOf(hall)).toBe(six.n)
        await plugin.regenerate(hall, {params: {style: 'Modest'}})
        expect(sizeOf(hall).y).toBeCloseTo(base.h - 2 * 3.4, 1)
        expect(plugin.resultOf(hall)?.extras).toMatchObject({style: 'Modest', attrs: {Floors: 4}})
        // a moved attr wins over the style
        await plugin.regenerate(hall, {params: {Floors: 3}})
        expect(sizeOf(hall).y).toBeCloseTo(base.h - 3.4, 1)
        // its columns are 20-segment prisms; materials are PhysicalMaterials of the registry's colours
        await plugin.regenerate(hall, {params: {Floors: 4, style: '(none)'}})
        const column = shapeObjects(hall).find(c => (c.userData as ShapeObjectData).meshIds.includes('Column')) as any
        expect(column.geometry.attributes.position.count).toBe(21 * 2 + 2 * 22)
        expect(column.material.isPhysicalMaterial ?? column.material.type === 'MeshPhysicalMaterial').toBe(true)
        expect('#' + column.material.color.getHexString(tp.SRGBColorSpace)).toBe('#e6e3d9')
        expect(column.material.roughness).toBe(0.35)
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

describe('the generic module (model-grammar)', () => {
    test('builds a text and a registry; by default symbios-shape\'s simple building', async() => {
        const plugin = setup()
        const module = await plugin.module(trusted + 'model-grammar.mjs')
        expect(Object.keys(module.generator.params)).toEqual(['grammar', 'registry', 'root', 'width', 'depth'])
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
        expect(err(() => parseGrammarRegistry('{"materials": {}, "colours": {}}'))).toBe('registry.colours: unknown key (one of materials, meshes, roundSegments, defaultMaterial)')
        expect(err(() => parseGrammarRegistry('{"materials": {"Brick": {"color": "#12345"}}}'))).toBe('registry.materials.Brick.color: "#12345" is not a \'#rrggbb\' colour')
        expect(err(() => parseGrammarRegistry('{"materials": {"Brick": {"color": "#123456", "shine": 1}}}'))).toBe('registry.materials.Brick.shine: unknown key (one of color, roughness, metalness, opacity)')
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
        expect(g).toMatchObject({lot: [12, 8], seed: 3, attrs: [{name: 'Height', value: 9}], styles: ['Tall'], params: {Height: {min: 2, max: 20, step: 0.5, label: 'Height (m)'}}})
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
            const out: any = await module.generate({params, seed: module.generator.seed, viewer: undefined as any, provided: {threepipe: tp}})
            expect(out.extras.terminals).toBeGreaterThan(0)
            expect(terminalsOf(out.object)).toBe(out.extras.terminals)
        }
    })
})
