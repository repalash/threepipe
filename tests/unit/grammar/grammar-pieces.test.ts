/**
 * Kit pieces of grammars (pieces.ts, the registry's `pieces`, three.ts `assetPlacements` and `instanceAssets`, the
 * modules' loading): the registry is checked; the placement maths fits a piece's box to its scope; a piece is placed
 * as bevy_symbios_shape places a registered scene (fixtures/spawn-golden.json.gz, the case `registry scenes`); the
 * facade street with Kenney's windows and doors (fixtures/kenney-modular-buildings, CC0) builds in Node through
 * RuntimeGeneratorPlugin, its pieces loaded once and instanced. threepipe is imported here only.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher, LoadingManager} from 'three'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import type {IObject3D, Object3D, RuntimeGeneratorPlugin as RuntimeGeneratorPluginType} from 'threepipe'
import {
    buildObject, isGrammarAssetError, parseGrammarRegistry, parseGrammarText, piecePlacements, rotatedBounds, type ShapeObjectData,
    ShapeRegistry,
} from '../../../generators/src/lib/grammar/index.js'
import {build, type DeriveCase, f32Bits, fixtures} from './golden-cases.js'
// @ts-expect-error a script without types
import {grammarModuleSource, readGrammar} from '../../../generators/build-grammars.mjs'

let tp: typeof import('threepipe')
let dir: string, trusted: string
const engine = pathToFileURL(join(import.meta.dirname, '../../../generators/src/model-grammar.ts')).href
const kenney = join(fixtures, 'kenney-modular-buildings')

beforeAll(async() => {
    tp = await import('threepipe')
    const {mkdtempSync, writeFileSync} = await import('node:fs')
    const {tmpdir} = await import('node:os')
    dir = mkdtempSync(join(tmpdir(), 'grammar-pieces-'))
    trusted = pathToFileURL(dir).href + '/'
    for (const name of ['facade-street-kit', 'facade-street']) {
        const {text, registry} = readGrammar(name)
        writeFileSync(join(dir, `model-grammar-${name}.mjs`), grammarModuleSource(name, text, registry, engine))
    }
}, 60_000)

/**
 * A catalog URL of a Kenney piece as threepipe's GLTF loader parses it in Node: from the fixture copy, its texture
 * (the kit's shared colour atlas) blank, as Node decodes no images
 */
async function parseKit(url: string): Promise<Object3D> {
    const file = url.split('/').pop()!
    const loader = new tp.GLTFLoader2(new LoadingManager())
    for (const ext of tp.GLTFLoader2.ImportExtensions) loader.register(ext)
    loader.register(() => ({name: 'node-no-images', loadTexture: () => Promise.resolve(new tp.Texture())}) as any)
    const b = readFileSync(join(kenney, file))
    const gltf: any = await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), pathToFileURL(kenney).href + '/')
    return gltf.scene
}

/** A viewer with the parts the plugin uses, and `import` (the piece loader) counting its calls */
function setup() {
    const imported: string[] = []
    const viewer = Object.assign(new EventDispatcher<any>(), {
        object3dManager: new tp.Object3DManager(),
        assetManager: {importer: {addImporter: () => undefined, removeImporter: () => undefined}},
        forPlugin: () => undefined,
        getPlugin: () => undefined,
        renderManager: {resetShadows: vi.fn()},
        setDirty: vi.fn(),
        timeline: {time: 0},
        import: async(url: string) => {
            imported.push(url)
            return parseKit(url)
        },
    }) as any
    const plugin = new tp.RuntimeGeneratorPlugin()
    plugin.trustedUrls.push(trusted)
    plugin.onAdded(viewer)
    return {plugin, imported}
}

const load = (plugin: RuntimeGeneratorPluginType, u: string, options?: Record<string, any>): Promise<IObject3D> => (plugin as any)._load(u, options)

function shapeObjects(o: Object3D): Object3D[] {
    const out: Object3D[] = []
    o.traverse(c => {
        if (Array.isArray((c.userData as ShapeObjectData).terminals)) out.push(c)
    })
    return out
}

describe('the registry\'s pieces, checked', () => {
    const err = (json: unknown) => {
        try {
            parseGrammarRegistry(json)
        } catch (e) {
            expect(isGrammarAssetError(e)).toBe(true)
            return (e as Error).message
        }
        throw new Error('no error')
    }
    const url = 'https://files.threepipe.org/a/4733c25fe47919fc/window-white.glb'

    test('a piece is an https file of the catalog\'s files host, with a fit, a turn, a size, an offset, a key', () => {
        expect(parseGrammarRegistry({pieces: {W: {url, fit: 'fit', rotate: 90, size: [1, 1.2, 0.1], offset: [0, 0, 0.5], key: 'kenney/modular-buildings-window-white'}}}).pieces!.W.fit).toBe('fit')
        expect(err({pieces: {W: {url: 'http://files.threepipe.org/a/x/w.glb'}}})).toBe('registry.pieces.W.url: "http://files.threepipe.org/a/x/w.glb" is not an https URL on files.threepipe.org')
        expect(err({pieces: {W: {url: 'https://example.com/w.glb'}}})).toMatch(/^registry\.pieces\.W\.url: .* is not an https URL on files\.threepipe\.org$/)
        expect(err({pieces: {W: {url: 'window.glb'}}})).toMatch(/^registry\.pieces\.W\.url:/)
        expect(err({pieces: {W: {url, fit: 'cover'}}})).toBe('registry.pieces.W.fit: "cover" is not \'stretch\', \'fit\' or \'tile\'')
        expect(err({pieces: {W: {url, rotate: '90'}}})).toBe('registry.pieces.W.rotate: "90" is not a number (degrees)')
        expect(err({pieces: {W: {url, size: [1, 0, 1]}}})).toBe('registry.pieces.W.size: [1,0,1] is not [x, y, z] of numbers > 0')
        expect(err({pieces: {W: {url, offset: [0, 0]}}})).toBe('registry.pieces.W.offset: [0,0] is not [x, y, z]')
        expect(err({pieces: {W: {url, key: 'window'}}})).toBe('registry.pieces.W.key: "window" is not a catalog key <source>/<name>')
        expect(err({pieces: {W: {url, scale: 2}}})).toBe('registry.pieces.W.scale: unknown key (one of url, fit, rotate, size, offset, key)')
        expect(err({pieces: {W: 'window.glb'}})).toBe('registry.pieces.W: is not an object')
    })
})

describe('the placement maths (pieces.ts)', () => {
    const apply = (m: number[], p: number[]) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r])
    const boxOf = (m: number[], min: number[], max: number[]) => {
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
        for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) {
            const p = apply(m, [x, y, z])
            for (let k = 0; k < 3; k++) {
                lo[k] = Math.min(lo[k], p[k])
                hi[k] = Math.max(hi[k], p[k])
            }
        }
        return {lo, hi}
    }
    // Kenney's window: 0.3125 × 0.38 × 0.05, its pivot at the bottom centre of its back
    const min: [number, number, number] = [-0.15625, 0, 0], max: [number, number, number] = [0.15625, 0.38, 0.05]
    const close = (a: number[], b: number[]) => a.forEach((v, k) => expect(v).toBeCloseTo(b[k], 9))

    test('stretch: the piece\'s box onto the unit box (upstream\'s unit-scale scene)', () => {
        const [m] = piecePlacements({url: ''}, min, max, [1.1, 1.45, 0.1], [1.1, 1.45, 0.1])
        const {lo, hi} = boxOf(m, min, max)
        close(lo, [-0.5, -0.5, -0.5])
        close(hi, [0.5, 0.5, 0.5])
        // a unit box centred on the origin is the identity: the scene as it is
        expect(piecePlacements({url: ''}, [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5], [3, 2, 1], [3, 2, 1])[0].map(v => v + 0)).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
    })

    test('fit: uniform, centred, as large as fits (a face\'s depth of 0 does not limit it; the piece keeps its depth)', () => {
        // a face scope 2 × 1 × 0: the holder's scale on Z is 1e-3 (transform.ts nonzero)
        const [m] = piecePlacements({url: '', fit: 'fit'}, min, max, [2, 1, 0], [2, 1, 1e-3])
        const {lo, hi} = boxOf(m, min, max)
        // the height fills: 0.38 → 1 m; the width keeps the proportion 0.3125 / 0.38, in unit space of a 2 m scope
        const s = 1 / 0.38
        close([lo[1], hi[1]], [-0.5, 0.5])
        close([lo[0], hi[0]], [-0.3125 * s / 2 / 2, 0.3125 * s / 2 / 2])
        // its depth in world units, 0.05 · s, over the holder's 1e-3
        expect(hi[2] - lo[2]).toBeCloseTo(0.05 * s / 1e-3, 6)
    })

    test('tile: copies along X at the piece\'s proportions, each stretched into its share; a turn first', () => {
        const ms = piecePlacements({url: '', fit: 'tile'}, min, max, [4, 1, 0.1], [4, 1, 0.1])
        // a copy is 0.3125 / 0.38 m wide at 1 m high: 4 m take 5 copies (4.86 rounded)
        expect(ms.length).toBe(5)
        const boxes = ms.map(m => boxOf(m, min, max))
        boxes.forEach((b, i) => {
            close([b.lo[0], b.hi[0]], [-0.5 + i / 5, -0.5 + (i + 1) / 5])
            close([b.lo[1], b.hi[1]], [-0.5, 0.5])
        })
        // turned 90° about Y, its width is along Z
        expect(rotatedBounds(min, max, 90).max[2]).toBeCloseTo(0.15625, 9)
        const [r] = piecePlacements({url: '', rotate: 90}, min, max, [1, 1, 1], [1, 1, 1])
        close(boxOf(r, min, max).lo, [-0.5, -0.5, -0.5])
    })

    test('offset: a move in fractions of the scope', () => {
        const [m] = piecePlacements({url: '', offset: [0, 0, 0.25]}, min, max, [1, 1, 1], [1, 1, 1])
        const {lo, hi} = boxOf(m, min, max)
        close(lo, [-0.5, -0.5, -0.25])
        close(hi, [0.5, 0.5, 0.75])
    })
})

describe('a piece is placed as upstream places a scene', () => {
    // the spawn golden's case that registers scenes for Wall and Tile (Bevy's `WorldAssetRoot` with the terminal's
    // Transform): the holders and the instances carry exactly its Transforms
    const cases: (DeriveCase & {registry: {meshes: string[]}})[] = JSON.parse(readFileSync(join(fixtures, 'spawn-cases.json'), 'utf8'))
    const golden: {name: string, results: {terminals: {asset?: string, tr: number[]}[]}[]}[] = JSON.parse(gunzipSync(readFileSync(join(fixtures, 'spawn-golden.json.gz'))).toString('utf8'))
    const c = cases.find(x => x.name === 'registry scenes')!, g = golden.find(x => x.name === 'registry scenes')!
    const expected = g.results[0].terminals.filter(t => t.asset)

    function setupCase() {
        const interp = build(c)
        interp.seed = c.seeds[0] ?? 0
        const model = interp.derive(c.scopes[0], c.root)
        // a unit cube centred on the origin: the unit-scale scene upstream assumes
        const unit = new tp.Mesh(new tp.BoxGeometry(1, 1, 1))
        const registry = new ShapeRegistry<Object3D, any>()
        for (const id of c.registry.meshes) registry.registerMesh(id, unit)
        const placements = (_id: string, _a: Object3D, scope: any, hs: readonly number[]) => piecePlacements({url: ''}, [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5], scope.size, hs)
        return {model, registry, unit, placements}
    }

    test('cloned under holders (the default): each holder is Bevy\'s Transform, bit for bit; the unit scene fills it', () => {
        const {model, registry, placements} = setupCase()
        expect(expected.length).toBe(6)
        for (const options of [{}, {assetPlacements: placements}]) {
            const holders = buildObject(tp, model, registry, options).children.filter(o => (o.userData as ShapeObjectData).meshIds[0] && registry.getMesh((o.userData as ShapeObjectData).meshIds[0]))
            expect(holders.map(h => [...h.position.toArray(), h.quaternion.x, h.quaternion.y, h.quaternion.z, h.quaternion.w, ...h.scale.toArray()].map(f32Bits)))
                .toEqual(expected.map(t => t.tr))
            expect(holders.map(h => (h.userData as ShapeObjectData).meshIds[0])).toEqual(expected.map(t => t.asset))
        }
    })

    test('instanced: each instance\'s matrix is Bevy\'s Transform composed (in f32, as an InstancedMesh stores it)', () => {
        const {model, registry, placements} = setupCase()
        const root = buildObject(tp, model, registry, {assetPlacements: placements, instanceAssets: true})
        const insts = root.children.filter(o => (o.userData as ShapeObjectData).part === 0) as import('threepipe').InstancedMesh[]
        const got: [string, number[]][] = []
        const m = new tp.Matrix4()
        for (const inst of insts) {
            const data = inst.userData as ShapeObjectData
            for (let i = 0; i < data.terminals.length; i++) {
                inst.getMatrixAt(i, m)
                got.push([data.meshIds[i], m.toArray()])
            }
        }
        const want = expected.map(t => {
            const v = t.tr.map(b => {
                const d = new DataView(new ArrayBuffer(4))
                d.setUint32(0, b)
                return d.getFloat32(0)
            })
            return [t.asset!, new tp.Matrix4().compose(new tp.Vector3(v[0], v[1], v[2]), new tp.Quaternion(v[3], v[4], v[5], v[6]), new tp.Vector3(v[7], v[8], v[9])).toArray()] as [string, number[]]
        })
        // grouped per asset (Wall, then Tile), each in the terminals' order; an InstancedMesh keeps its matrices in f32
        const byAsset = (l: [string, number[]][]) => [...l].sort((a, b) => a[0].localeCompare(b[0]))
        expect(byAsset(got).map(([id, mat]) => [id, mat.map(x => x + 0)])).toEqual(byAsset(want).map(([id, mat]) => [id, mat.map(x => Math.fround(x) + 0)]))
    })
})

describe('the facade street with Kenney\'s windows and doors', () => {
    test('builds through RuntimeGeneratorPlugin: each piece loaded once, one InstancedMesh per piece and mesh, in its openings', async() => {
        const {plugin, imported} = setup()
        const module = await plugin.module(trusted + 'model-grammar-facade-street-kit.mjs')
        expect(module.generator.extras?.credit).toMatch(/Kenney's Modular Buildings \(CC0-1\.0/)
        const o = await load(plugin, trusted + 'model-grammar-facade-street-kit.mjs')
        const result = plugin.resultOf(o)!
        expect(result.extras!.pieces).toEqual({
            KitWindow: 'kenney/modular-buildings-window-white', KitDoor: 'kenney/modular-buildings-door-brown',
            KitGlassDoor: 'kenney/modular-buildings-door-white-glass',
        })
        // the same street as the procedural one: the pieces change the meshes, not the derivation
        const grammar = parseGrammarText(readGrammar('facade-street-kit').text)
        const interp = (await import('../../../generators/src/lib/grammar/index.js')).grammarInterpreter(grammar)
        for (const a of grammar.attrs) interp.setAttr(a.name, a.value)
        interp.seed = module.generator.seed
        const model = interp.derive({position: [0, 0, 0], rotation: [0, 0, 0, 1], size: [40, 0, 12]}, 'Lot')
        expect(result.extras!.terminals).toBe(model.terminals.length)
        const objs = shapeObjects(o)
        for (const id of ['KitWindow', 'KitDoor', 'KitGlassDoor']) {
            const inst = objs.filter(x => (x.userData as ShapeObjectData).meshIds[0] === id) as import('threepipe').InstancedMesh[]
            const n = model.terminals.filter(t => t.mesh_id === id).length
            expect(n, id).toBeGreaterThan(0)
            // Kenney's pieces have one mesh each: one InstancedMesh, an instance per terminal, the GLB's material
            expect(inst.length, id).toBe(1)
            expect(inst[0].isInstancedMesh).toBe(true)
            expect(inst[0].count).toBe(n)
            expect((inst[0].userData as ShapeObjectData).part).toBe(0)
            expect((inst[0].material as any).isMeshPhysicalMaterial ?? (inst[0].material as any).type === 'MeshPhysicalMaterial').toBe(true)
            // each instance (stretched) fills its terminal's scope: the instance's box is the scope's box
            inst[0].geometry.computeBoundingBox()
            const terminals = (inst[0].userData as ShapeObjectData).terminals
            const shape = o.getObjectByName('Shape')!
            shape.updateMatrixWorld(true)
            const m = new tp.Matrix4()
            for (let i = 0; i < Math.min(5, terminals.length); i++) {
                const ti = terminals[i]
                inst[0].getMatrixAt(i, m)
                const box = inst[0].geometry.boundingBox!.clone().applyMatrix4(m)
                const t = model.terminals[ti]
                const q = new tp.Quaternion(...t.scope.rotation), size = new tp.Vector3(...t.scope.size), corner = new tp.Vector3(...t.scope.position)
                const far = size.clone().applyQuaternion(q).add(corner)
                const scopeBox = new tp.Box3().setFromPoints([corner, far])
                expect(box.min.distanceTo(scopeBox.min), `${id} ${ti}`).toBeLessThan(1e-4)
                expect(box.max.distanceTo(scopeBox.max), `${id} ${ti}`).toBeLessThan(1e-4)
            }
        }
        expect(imported.length).toBe(3)
        // built again (another seed): the pieces are not loaded again
        await plugin.regenerate(o, {seed: 7})
        expect(imported.length).toBe(3)
        expect(shapeObjects(o).some(x => (x.userData as ShapeObjectData).meshIds[0] === 'KitWindow')).toBe(true)
    })

    test('without a viewer to load its pieces, a grammar with pieces fails; without pieces it needs none', async() => {
        const kit: any = await import(trusted + 'model-grammar-facade-street-kit.mjs')
        const plain: any = await import(trusted + 'model-grammar-facade-street.mjs')
        const params = (m: any) => Object.fromEntries(Object.entries(m.generator.params).map(([k, p]: any) => [k, p.default]))
        await expect(kit.generate({params: params(kit), seed: 1, viewer: undefined, provided: {threepipe: tp}})).rejects.toThrow('its pieces load through the viewer')
        const out = await plain.generate({params: params(plain), seed: 1, viewer: undefined, provided: {threepipe: tp}})
        expect(out.extras.terminals).toBeGreaterThan(0)
    })
})
