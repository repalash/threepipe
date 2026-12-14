/**
 * RuntimeGeneratorPlugin: generator modules (ES modules exporting `generator` and `generate`) build live objects. Only modules
 * under `trustedUrls` run; parameters are resolved from their specs; changes build again (folded while a build runs);
 * the recipe in `userData.generator` builds a loaded object again; the panel has a control per parameter and undoable
 * buttons. The modules here are files written for the test and imported by their file URLs, as in Node.
 */
import {afterAll, beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher, Mesh, Object3D} from 'three'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {RuntimeGeneratorPlugin as RuntimeGeneratorPluginType, GeneratorRecipe, IObject3D, UiObjectConfig} from 'threepipe'

// Deferred import: threepipe core has circular static-init dependencies that only resolve once the graph is loaded.
let tp: typeof import('threepipe')
let dir: string, trusted: string
const url = (name: string) => trusted + name + '.mjs'

// a module as the generator build writes them: threepipe comes from the app through the plugin's global
const BOX = `
const tp = globalThis.__threepipeGenerators.threepipe
globalThis.__genTest = globalThis.__genTest || {built: 0, disposed: 0, slow: 0}
export const generator = {
    name: 'box', label: 'Box', kind: 'model', version: '1', seed: 7,
    params: {
        size: {type: 'number', default: 1, min: 0.5, max: 2, step: 0.1, doc: 'Edge length (m)'},
        color: {type: 'color', default: '#ff0000', doc: 'Colour', group: 'look'},
        style: {type: 'string', default: 'plain', options: ['plain', 'framed'], doc: 'Style'},
        lid: {type: 'boolean', default: false, doc: 'With a lid'},
        detail: {type: 'number', default: 1, min: 0.25, max: 2, doc: 'Detail', group: 'detail'},
    },
    presets: {big: {size: 2, style: 'framed'}},
    extras: {tags: ['crate']},
    somethingElse: 1,
}
export async function generate({params, seed, provided}) {
    if (provided.threepipe !== tp) throw new Error('not the app threepipe')
    globalThis.__genTest.provided = provided
    await new Promise(r => setTimeout(r, globalThis.__genTest.slow))
    globalThis.__genTest.built++
    const s = params.size
    const mesh = new tp.Mesh(new tp.BoxGeometry(s, s, s), new tp.PhysicalMaterial({color: params.color}))
    mesh.name = 'box ' + seed
    return {object: mesh, dispose() { globalThis.__genTest.disposed++ }, extras: {credits: 'test'}}
}
`
// a model that moves: the plugin calls update every frame
const SPIN = `
const tp = globalThis.__threepipeGenerators.threepipe
globalThis.__genSpin = {updates: []}
export const generator = {name: 'spin', label: 'Spin', kind: 'model', version: '1', seed: 1, params: {}}
export async function generate() {
    return {object: new tp.Object3D(), dispose() {}, update(delta, time) { globalThis.__genSpin.updates.push(delta) }}
}
`
// motion as a keyframed clip on the object (GLTFAnimationPlugin plays it)
const CLIPPED = `
const tp = globalThis.__threepipeGenerators.threepipe
export const generator = {name: 'clipped', label: 'Clipped', version: '1', seed: 1,
    params: {speed: {type: 'number', default: 1, min: 0.5, max: 2, doc: 'Speed'}}}
export async function generate({params}) {
    const o = new tp.Object3D()
    o.animations = [new tp.AnimationClip('turn', 1 / params.speed, [new tp.NumberKeyframeTrack('.rotation[y]', [0, 1 / params.speed], [0, 6.28])])]
    return {object: o, dispose() {}}
}
`
// a result with setParams: setParams resolves later, false (a new build is needed)
const STAGED = `
const tp = globalThis.__threepipeGenerators.threepipe
globalThis.__genStaged = {generated: 0}
const wait = ms => new Promise(r => setTimeout(r, ms))
export const generator = {name: 'staged', label: 'Staged', kind: 'scene', version: '1', seed: 1,
    params: {size: {type: 'number', default: 1, min: 0.1, max: 5, doc: 'Size'}}}
export async function generate({params}) {
    globalThis.__genStaged.generated++
    await wait(30)
    const o = new tp.Object3D()
    o.userData.size = params.size
    return {object: o, dispose() {}, async setParams() { await wait(30); return false }}
}
`
// a result that applies parameters in place (setParams true)
const INPLACE = `
const tp = globalThis.__threepipeGenerators.threepipe
globalThis.__genInPlace = {applied: 0}
export const generator = {name: 'inplace', label: 'In place', version: '1', seed: 1,
    params: {size: {type: 'number', default: 1, min: 0.1, max: 5, doc: 'Size'}}}
export async function generate({params}) {
    const o = new tp.Object3D()
    o.scale.setScalar(params.size)
    return {object: o, dispose() {}, setParams(p) { o.scale.setScalar(p.size); globalThis.__genInPlace.applied++; return true }}
}
`
// the least a module needs: a name, params, and generate returning the object itself (sync, no dispose)
const MINIMAL = `
const tp = globalThis.__threepipeGenerators.threepipe
export const generator = {name: 'plain', params: {
    size: {type: 'number', default: 1, min: 0.5, max: 2, label: 'Size (m)'},
    wood: {type: 'string', default: 'oak', options: {'Old oak': 'oak', 'Pine': 'pine'}},
}}
export function generate({params, seed}) {
    const m = new tp.Mesh(new tp.BoxGeometry(params.size, params.size, params.size), new tp.PhysicalMaterial())
    m.name = params.wood + ' ' + seed
    return m
}
`
const NOT_A_GENERATOR = 'export const something = 1\n'
const UNTRUSTED = 'globalThis.__genTestUntrustedRan = true\nexport const generator = {name: "x", params: {}}\nexport async function generate() {}\n'

const counts = () => (globalThis as any).__genTest as {built: number, disposed: number, slow: number}

beforeAll(async() => {
    tp = await import('threepipe')
    dir = mkdtempSync(join(tmpdir(), 'tp-generator-plugin-'))
    trusted = pathToFileURL(dir).href + '/trusted/'
    const fs = await import('node:fs')
    fs.mkdirSync(join(dir, 'trusted'))
    fs.mkdirSync(join(dir, 'other'))
    writeFileSync(join(dir, 'trusted', 'box.mjs'), BOX)
    writeFileSync(join(dir, 'trusted', 'nothing.mjs'), NOT_A_GENERATOR)
    writeFileSync(join(dir, 'trusted', 'spin.mjs'), SPIN)
    writeFileSync(join(dir, 'trusted', 'staged.mjs'), STAGED)
    writeFileSync(join(dir, 'trusted', 'clipped.mjs'), CLIPPED)
    writeFileSync(join(dir, 'trusted', 'inplace.mjs'), INPLACE)
    writeFileSync(join(dir, 'trusted', 'minimal.mjs'), MINIMAL)
    writeFileSync(join(dir, 'other', 'untrusted.mjs'), UNTRUSTED)
}, 60_000)

afterAll(() => rmSync(dir, {recursive: true, force: true}))

/** A viewer with the parts the plugin uses: the object manager, the importer, the timeline and the preFrame event */
function setup(plugins: Record<string, any> = {}) {
    const object3dManager = new tp.Object3DManager()
    const importers: any[] = []
    const viewer = Object.assign(new EventDispatcher<any>(), {
        object3dManager,
        assetManager: {importer: {addImporter: (i: any) => importers.push(i), removeImporter: (i: any) => importers.splice(importers.indexOf(i), 1)}},
        forPlugin: () => undefined,
        getPlugin: (p: any) => plugins[typeof p === 'string' ? p : p.PluginType],
        renderManager: {resetShadows: vi.fn()},
        setDirty: vi.fn(),
        timeline: {time: 0},
    }) as any
    const plugin = new tp.RuntimeGeneratorPlugin()
    plugin.trustedUrls.push(trusted)
    plugin.onAdded(viewer)
    return {viewer, plugin, object3dManager, importers}
}

/** Builds a module into a new object, as `viewer.load(url, {fileExtension: 'tpgen', ...})` does (the plugin's internal load) */
const load = (plugin: RuntimeGeneratorPluginType, u: string, options?: Record<string, any>): Promise<IObject3D> => (plugin as any)._load(u, options)

/** The Generator folder of an object's panel */
function panel(plugin: RuntimeGeneratorPluginType, o: IObject3D) {
    const ext = o.objectExtensions?.find(e => e.uuid === 'RuntimeGeneratorPlugin')
    expect(ext).toBeDefined()
    return (ext!.getUiConfig!(o) as UiObjectConfig[])[0]
}
const flat = (c: UiObjectConfig): UiObjectConfig[] => [c, ...((Array.isArray(c.children) ? c.children : []) as UiObjectConfig[]).flatMap(flat)]
const find = (c: UiObjectConfig, label: string) => flat(c).find(x => x.label === label)

describe('RuntimeGeneratorPlugin trusted URLs', () => {
    test('by default nothing on the files host; a trusted folder covers only what is under it', () => {
        const plugin = new tp.RuntimeGeneratorPlugin()
        expect(plugin.isTrusted('https://files.threepipe.org/p/generators/v1/model-barrel.js')).toBe(false)
        plugin.trustedUrls.push('https://files.threepipe.org/p/generators/')
        expect(plugin.isTrusted('https://files.threepipe.org/p/generators/v1/model-barrel.js')).toBe(true)
        expect(plugin.isTrusted('https://files.threepipe.org/s/someone/evil.js')).toBe(false)
        expect(plugin.isTrusted('https://files.threepipe.org/a/d985790a6625dea0/model-barrel.js')).toBe(false)
        // a path that leaves the folder, also encoded
        expect(plugin.isTrusted('https://files.threepipe.org/p/generators/../other/x.js')).toBe(false)
        expect(plugin.isTrusted('https://files.threepipe.org/p/generators/%2e%2e/other/x.js')).toBe(false)
        expect(plugin.isTrusted('https://files.threepipe.org/p/generators/v1%2F..%2F..%2Fs%2Fx.js')).toBe(false)
        // a look-alike host, another scheme
        expect(plugin.isTrusted('https://files.threepipe.org.example.com/p/generators/x.js')).toBe(false)
        expect(plugin.isTrusted('http://files.threepipe.org/p/generators/x.js')).toBe(false)
    })

    test('an origin trusts every module on it, a folder what is under it, a file URL only itself', () => {
        const plugin = new tp.RuntimeGeneratorPlugin()
        plugin.trustedUrls = ['https://example.com', 'https://cdn.example.org/gen/', 'https://one.example.net/gen/a.js']
        expect(plugin.isTrusted('https://example.com/anything/x.js')).toBe(true)
        expect(plugin.isTrusted('https://example.com:8443/x.js')).toBe(false)
        expect(plugin.isTrusted('https://cdn.example.org/gen/v2/x.js')).toBe(true)
        expect(plugin.isTrusted('https://cdn.example.org/generators/x.js')).toBe(false)
        expect(plugin.isTrusted('https://one.example.net/gen/a.js?v=2')).toBe(true)
        expect(plugin.isTrusted('https://one.example.net/gen/b.js')).toBe(false)
    })

    test('the page\'s own origin is trusted, not when the page is sandboxed (an opaque origin, on a file host)', () => {
        const g = globalThis as any
        const before = g.origin
        try {
            g.origin = 'https://app.example.com'
            expect(new tp.RuntimeGeneratorPlugin().isTrusted('https://app.example.com/generators/x.js')).toBe(true)
            g.origin = 'null'
            const sandboxed = new tp.RuntimeGeneratorPlugin()
            expect(sandboxed.trustedUrls).toEqual([])
            delete g.origin
            expect(new tp.RuntimeGeneratorPlugin().trustedUrls).toEqual([]) // Node: no page
        } finally {
            if (before === undefined) delete g.origin
            else g.origin = before
        }
    })

    test('never blob: or data: modules (a dropped file), whatever the list says', () => {
        const plugin = new tp.RuntimeGeneratorPlugin()
        plugin.trustedUrls = ['blob:', 'data:', 'blob:https://example.com/']
        expect(plugin.isTrusted('blob:https://example.com/3f2a')).toBe(false)
        expect(plugin.isTrusted('data:text/javascript,export%20const%20generator%3D1')).toBe(false)
    })

    test('a module that is not trusted is not imported', async() => {
        const {plugin} = setup()
        const other = pathToFileURL(dir).href + '/other/untrusted.mjs'
        await expect(load(plugin, other)).rejects.toThrow(/trusted/)
        expect((globalThis as any).__genTestUntrustedRan).toBeUndefined()
    })

    test('a module without the generator exports is refused', async() => {
        const {plugin} = setup()
        await expect(load(plugin, url('nothing'))).rejects.toThrow(/not a generator module/)
    })

    test('the plugin has no saved settings: a file can\'t widen trustedUrls', () => {
        expect(new tp.RuntimeGeneratorPlugin().toJSON).toBeUndefined()
    })
})

describe('RuntimeGeneratorPlugin building', () => {
    test('load builds the object with every parameter resolved, and keeps the recipe', async() => {
        const {plugin} = setup()
        const events: any[] = []
        plugin.addEventListener('generate', e => events.push(e))
        const root = await load(plugin, url('box'), {params: {size: 5, style: 'nope', color: 'red', unknown: 1}})
        const recipe = root.userData.generator as GeneratorRecipe
        expect(recipe).toEqual({url: url('box'), name: 'box', version: '1', seed: 7,
            params: {size: 2, color: '#ff0000', style: 'plain', lid: false, detail: 1}}) // clamped, defaults, unknown dropped
        expect(root.name).toBe('Box')
        expect(root.children).toHaveLength(1)
        const mesh = root.children[0] as Mesh
        expect(mesh.name).toBe('box 7')
        expect(mesh.userData.generatorOutput).toBe(true)
        expect(events.map(e => e.object)).toEqual([root])
        expect(plugin.resultOf(root)?.object).toBe(mesh)
        // what the module adds is passed through; unknown fields of its export are ignored
        expect(plugin.resultOf(root)?.extras).toEqual({credits: 'test'})
        expect((await plugin.module(url('box'))).generator.extras).toEqual({tags: ['crate']})
        expect(events[0].result.extras).toEqual({credits: 'test'})
        // a click on its mesh selects it (PickingPlugin)
        expect(root.userData.selectWhole).toBe(true)
        expect(tp.selectWholeTarget(mesh as any)).toBe(root)
    })

    test('generate gets the plugin\'s packages; the page global keeps every viewer\'s, the last one for a shared name', async() => {
        const g = globalThis as any
        const a = setup(), b = setup()
        a.plugin.provided.extraA = {a: 1}
        b.plugin.provided.extraB = {b: 1}
        b.plugin.provided.shared = 'b'
        a.plugin.provided.shared = 'a'
        await load(a.plugin, url('box'))
        expect(counts().provided).toBe(a.plugin.provided)
        await load(b.plugin, url('box'))
        expect(counts().provided).toBe(b.plugin.provided) // per call, not the page global
        expect(g.__threepipeGenerators.extraA).toEqual({a: 1}) // b's import kept a's packages
        expect(g.__threepipeGenerators.extraB).toEqual({b: 1})
        expect(g.__threepipeGenerators.shared).toBe('b')
    })

    test('a module needs only name, params and generate, which may return the object itself, without dispose', async() => {
        const {plugin} = setup()
        const info = (await plugin.module(url('minimal'))).generator
        expect(info).toMatchObject({name: 'plain', label: 'plain', version: '1', seed: 0})
        const root = await load(plugin, url('minimal'))
        expect(root.name).toBe('plain')
        expect(root.userData.generator).toMatchObject({version: '1', seed: 0, params: {size: 1, wood: 'oak'}})
        const first = root.children[0] as Mesh
        expect(first.name).toBe('oak 0')
        expect(plugin.resultOf(root)?.object).toBe(first)
        await plugin.regenerate(root, {params: {size: 1.5}}) // no dispose to call: the old object is just replaced
        expect(root.children).toHaveLength(1)
        expect((root.children[0] as Mesh).geometry.parameters.width).toBe(1.5)
    })

    test('options as labels to values: the value is kept, a label or an unknown value takes the default', async() => {
        const {plugin} = setup()
        const root = await load(plugin, url('minimal'), {params: {wood: 'pine'}})
        expect(root.userData.generator.params.wood).toBe('pine')
        await plugin.regenerate(root, {params: {wood: 'Pine'}}) // the label, not a value
        expect(root.userData.generator.params.wood).toBe('oak')
    })

    test('the plugin\'s API: load, resolveParams and resolveUrl are internal', () => {
        const plugin = new tp.RuntimeGeneratorPlugin() as any
        expect(tp.RuntimeGeneratorPlugin.PluginType).toBe('RuntimeGeneratorPlugin')
        for (const k of ['load', 'resolveParams', 'resolveUrl']) expect(plugin[k]).toBeUndefined()
        for (const k of ['create', 'regenerate', 'resultOf', 'module', 'isTrusted', 'refreshAddMenu']) expect(typeof plugin[k]).toBe('function')
    })

    test('the tpgen importer reads params and seed from the import options', async() => {
        const {importers} = setup()
        expect(importers[0].ext).toEqual(['tpgen'])
        const loader = importers[0].ctor({loadingManager: undefined})
        loader.importOptions = {fileExtension: 'tpgen', params: {size: 1.5}, seed: 3}
        const root = await loader.loadAsync(url('box'))
        expect(root.userData.generator.params.size).toBe(1.5)
        expect(root.userData.generator.seed).toBe(3)
    })

    test('regenerate builds again with the change, disposes the old result; the same values build nothing', async() => {
        const {plugin} = setup()
        const root = await load(plugin, url('box'))
        const first = root.children[0]
        const before = {...counts()}
        await plugin.regenerate(root, {params: {size: 1.2}})
        expect(counts().built).toBe(before.built + 1)
        expect(counts().disposed).toBe(before.disposed + 1)
        expect(root.children).toHaveLength(1)
        expect(root.children[0]).not.toBe(first)
        expect((root.userData.generator as GeneratorRecipe).params.size).toBe(1.2)
        await plugin.regenerate(root, {params: {size: 1.2}})
        expect(counts().built).toBe(before.built + 1)
        await plugin.regenerate(root, {seed: 9})
        expect(root.children[0].name).toBe('box 9')
    })

    test('changes while a build runs are folded into one more build with the latest values', async() => {
        const {plugin} = setup()
        const root = await load(plugin, url('box'))
        const before = counts().built
        counts().slow = 30
        try {
            await Promise.all([0.6, 0.7, 0.8, 0.9, 1.1].map(size => plugin.regenerate(root, {params: {size}})))
        } finally {
            counts().slow = 0
        }
        expect(counts().built - before).toBe(2) // the first change, then one with the last
        expect(root.children).toHaveLength(1)
        expect((root.children[0] as Mesh).geometry.parameters.width).toBe(1.1)
    })

    test('a build uses the values it started with: changes while setParams and generate wait end in the recipe\'s values', async() => {
        const {plugin} = setup()
        const root = await load(plugin, url('staged'))
        const size = () => root.children.find(c => c.userData.generatorOutput)?.userData.size
        const first = plugin.regenerate(root, {params: {size: 0.5}}) // setParams waits 30 ms, then a new build of 30 ms
        await new Promise(r => setTimeout(r, 10))
        const second = plugin.regenerate(root, {params: {size: 2}}) // while setParams waits
        await new Promise(r => setTimeout(r, 35))
        const third = plugin.regenerate(root, {params: {size: 0.5}}) // while generate runs
        await Promise.all([first, second, third])
        expect((root.userData.generator as GeneratorRecipe).params.size).toBe(0.5)
        expect(size()).toBe(0.5)
    })

    test('parameters applied in place refresh the scene (bounds, shadows) as a new build does', async() => {
        const {plugin} = setup()
        const root = await load(plugin, url('inplace'))
        const setDirty = vi.fn()
        ;(root as any).setDirty = setDirty
        await plugin.regenerate(root, {params: {size: 2}})
        expect((globalThis as any).__genInPlace.applied).toBe(1) // no new build
        expect(setDirty).toHaveBeenCalledWith(expect.objectContaining({refreshScene: true}))
    })

    test('an object released while setParams waits starts no new build', async() => {
        const {plugin, object3dManager} = setup()
        const root = await load(plugin, url('staged'))
        object3dManager.registerObject(root)
        const before = (globalThis as any).__genStaged.generated
        const building = plugin.regenerate(root, {params: {size: 3}})
        await new Promise(r => setTimeout(r, 10))
        object3dManager.unregisterObject(root)
        await building
        expect((globalThis as any).__genStaged.generated).toBe(before)
    })

    test('a loaded object with a recipe is built again: the saved output gives way, the app\'s own children stay', async() => {
        const {plugin, object3dManager} = setup()
        const loaded = new Object3D() as IObject3D
        loaded.userData.generator = {url: url('box'), name: 'box', version: '1', params: {size: 0.75}, seed: 4}
        const saved = new Object3D()
        saved.userData.generatorOutput = true
        const own = new Object3D() // added by the app under the generated object
        loaded.add(saved, own)
        object3dManager.registerObject(loaded)
        await vi.waitFor(() => expect(plugin.resultOf(loaded)).toBeDefined())
        expect(loaded.children.includes(own)).toBe(true)
        expect(loaded.children.includes(saved)).toBe(false)
        expect(loaded.children.find(c => c.userData.generatorOutput)?.name).toBe('box 4')
        // the parameters it did not save take their defaults
        expect((loaded.userData.generator as GeneratorRecipe).params).toMatchObject({size: 0.75, style: 'plain', detail: 1})
    })

    test('an object from the Add menu keeps what the app added under it before its first build', async() => {
        const {plugin} = setup()
        const root = plugin.create(url('box'))
        const note = new Object3D()
        root.add(note) // an annotation, added at once
        await vi.waitFor(() => expect(plugin.resultOf(root)).toBeDefined())
        expect(root.children.includes(note)).toBe(true)
        expect(root.children).toHaveLength(2)
    })

    test('a loaded object whose module is not trusted keeps its saved geometry', async() => {
        const {plugin, object3dManager} = setup()
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const loaded = new Object3D() as IObject3D
        loaded.userData.generator = {url: 'https://example.com/gen/x.js', name: 'x', version: '1', params: {}, seed: 1}
        const saved = new Object3D()
        loaded.add(saved)
        object3dManager.registerObject(loaded)
        await new Promise(r => setTimeout(r, 20))
        expect(plugin.resultOf(loaded)).toBeUndefined()
        expect(loaded.children.length === 1 && loaded.children[0] === saved).toBe(true)
        expect(warn).toHaveBeenCalled()
        warn.mockRestore()
    })

    test('an object taken out of the scene gives its result back; put back, it is built again', async() => {
        const {plugin, object3dManager} = setup()
        const root = await load(plugin, url('box'))
        object3dManager.registerObject(root)
        const disposed = counts().disposed
        object3dManager.unregisterObject(root)
        expect(counts().disposed).toBe(disposed + 1)
        expect(plugin.resultOf(root)).toBeUndefined()
        object3dManager.registerObject(root)
        await vi.waitFor(() => expect(plugin.resultOf(root)).toBeDefined())
        expect(root.children).toHaveLength(1)
    })

    test('a duplicate has its own recipe and is built from it; the original keeps its own', async() => {
        const {plugin, object3dManager} = setup()
        const root = await load(plugin, url('box'), {params: {size: 0.6}})
        object3dManager.registerObject(root)
        const copy = root.clone() as IObject3D
        object3dManager.registerObject(copy)
        await vi.waitFor(() => expect(plugin.resultOf(copy)).toBeDefined())
        await plugin.regenerate(copy, {params: {size: 1.4}})
        expect((root.userData.generator as GeneratorRecipe).params.size).toBe(0.6)
        expect((copy.userData.generator as GeneratorRecipe).params.size).toBe(1.4)
        expect(copy.children.filter(c => c.userData.generatorOutput)).toHaveLength(1)
        expect((root.children[0] as Mesh).geometry.parameters.width).toBe(0.6)
    })

    test('an object removed while its module is imported is not built', async() => {
        const {plugin, object3dManager} = setup()
        const before = counts().built
        const root = plugin.create(url('box')) // the editor's Add menu: added at once, built when the module is there
        object3dManager.registerObject(root)
        object3dManager.unregisterObject(root) // deleted before the import finished
        await new Promise(r => setTimeout(r, 50))
        expect(plugin.resultOf(root)).toBeUndefined()
        expect(counts().built).toBe(before)
        // put back (undo): built
        object3dManager.registerObject(root)
        await vi.waitFor(() => expect(plugin.resultOf(root)).toBeDefined())
    })

    test('the plugin removed while a module is imported: added again, it builds the object', async() => {
        const {plugin, viewer, object3dManager} = setup()
        const loaded = new Object3D() as IObject3D
        loaded.userData.generator = {url: url('box'), name: 'box', version: '1', params: {}, seed: 2}
        object3dManager.registerObject(loaded) // its module is being imported
        plugin.onRemove(viewer)
        await new Promise(r => setTimeout(r, 50))
        expect(plugin.resultOf(loaded)).toBeUndefined()
        plugin.onAdded(viewer)
        await vi.waitFor(() => expect(plugin.resultOf(loaded)).toBeDefined())
    })

    test('what moves follows the timeline time: start, seek back, a stopped timeline, a rebuilt result', async() => {
        const {plugin, viewer} = setup()
        const frame = () => viewer.dispatchEvent({type: 'preFrame'})
        const spun = await load(plugin, url('spin'))
        const updates = (globalThis as any).__genSpin.updates as number[]
        frame()
        expect(updates).toEqual([]) // time 0, at rest
        expect(viewer.setDirty).not.toHaveBeenCalled()
        viewer.timeline.time = 0.5
        frame()
        expect(updates).toEqual([0.5])
        expect(viewer.renderManager.resetShadows).toHaveBeenCalledTimes(1) // its shadow follows
        expect(viewer.setDirty).toHaveBeenCalledTimes(1)
        frame() // the time did not change (stopped, or a converge-mode recording waits): nothing moves or is redrawn
        expect(updates).toEqual([0.5])
        expect(viewer.setDirty).toHaveBeenCalledTimes(1)
        viewer.timeline.time = 0.2 // a seek back
        frame()
        expect(updates[1]).toBeCloseTo(-0.3)
        // a rebuilt result starts at rest and moves to the timeline time
        await plugin.regenerate(spun, {seed: 4})
        frame()
        expect(updates[2]).toBeCloseTo(0.2)
        plugin.enabled = false
        viewer.timeline.time = 1
        frame()
        expect(updates).toHaveLength(3)
    })

    test('clips on the generated object are played by GLTFAnimationPlugin; a rebuild replaces them', async() => {
        // a scene whose objects register with the object manager, as in a viewer
        const object3dManager = new tp.Object3DManager()
        const scene = new tp.RootScene(new tp.PerspectiveCamera2(), {processObject: (o: any) => object3dManager.registerObject(o)})
        object3dManager.setRoot(scene)
        const {plugin} = setup()
        const gltf = new tp.GLTFAnimationPlugin() as any
        gltf._viewer = {scene, renderManager: {resetShadows() {}}, setDirty() {}, getPlugin() {}}
        gltf.uiConfig.uiRefresh = () => undefined
        object3dManager.addEventListener('objectAdd', gltf._objectAdd)
        object3dManager.addEventListener('objectRemove', gltf._objectRemove)
        const root = await load(plugin, url('clipped'))
        scene.modelRoot.add(root)
        const first = root.children[0]
        expect(gltf.animations.map((a: any) => a.object)).toEqual([first])
        await plugin.regenerate(root, {params: {speed: 2}})
        const second = root.children[0]
        expect(second).not.toBe(first)
        expect(gltf.animations.map((a: any) => a.object)).toEqual([second]) // the old object's clips are gone
        expect(gltf.animations[0].clips[0].duration).toBeCloseTo(0.5)
    })

    test('load rejects when the plugin is removed during the import', async() => {
        const {plugin, viewer} = setup()
        const loading = load(plugin, url('box'))
        plugin.onRemove(viewer)
        await expect(loading).rejects.toThrow(/removed/)
    })

    test('an object disposed before it was added to a scene (viewer.import) releases its result', async() => {
        const {plugin} = setup()
        const root = await load(plugin, url('box'))
        const disposed = counts().disposed
        root.dispatchEvent({type: 'dispose'} as any) // what IObject3D.dispose() sends
        expect(counts().disposed).toBe(disposed + 1)
        expect(plugin.resultOf(root)).toBeUndefined()
    })

    test('removing the plugin releases every result', async() => {
        const {plugin, viewer} = setup()
        const a = await load(plugin, url('box')), b = await load(plugin, url('box'), {seed: 2})
        const disposed = counts().disposed
        plugin.onRemove(viewer)
        expect(counts().disposed).toBe(disposed + 2)
        expect(plugin.resultOf(a)).toBeUndefined()
        expect(plugin.resultOf(b)).toBeUndefined()
    })
})

describe('RuntimeGeneratorPlugin panel', () => {
    test('a control per parameter, in sections, bound to the recipe', async() => {
        const {plugin, object3dManager} = setup()
        const root = await load(plugin, url('box'))
        object3dManager.registerObject(root)
        const folder = panel(plugin, root)
        expect(find(folder, 'size')).toMatchObject({type: 'slider', bounds: [0.5, 2], stepSize: 0.1})
        expect(find(folder, 'style')).toMatchObject({type: 'dropdown'})
        expect(find(folder, 'lid')).toMatchObject({type: 'checkbox'})
        expect(find(folder, 'color')).toMatchObject({type: 'color'})
        expect(find(folder, 'Look')?.type).toBe('folder')
        expect(find(folder, 'Detail')?.type).toBe('folder')
        const size = find(folder, 'size')!
        expect(size.property![0]).toBe((root.userData.generator as GeneratorRecipe).params)
        // a change from the control builds again
        ;(root.userData.generator as GeneratorRecipe).params.size = 0.9
        await (size.onChange as any)()
        await vi.waitFor(() => expect((root.children[0] as Mesh).geometry.parameters.width).toBe(0.9))
    })

    test('a parameter\'s label names its control; labelled options show their labels', async() => {
        const {plugin, object3dManager} = setup()
        const root = await load(plugin, url('minimal'))
        object3dManager.registerObject(root)
        const folder = panel(plugin, root)
        expect(find(folder, 'Size (m)')).toMatchObject({type: 'slider'})
        expect(find(folder, 'size')).toBeUndefined()
        expect(find(folder, 'wood')).toMatchObject({type: 'dropdown', children: [{label: 'Old oak', value: 'oak'}, {label: 'Pine', value: 'pine'}]})
    })

    test('a preset is one undoable step', async() => {
        const {plugin, object3dManager} = setup()
        const root = await load(plugin, url('box'), {params: {size: 0.8}})
        object3dManager.registerObject(root)
        const recipe = root.userData.generator as GeneratorRecipe
        const step = (find(panel(plugin, root), 'big')!.value as any)()
        await vi.waitFor(() => expect(recipe.params).toMatchObject({size: 2, style: 'framed'}))
        await step.undo()
        await vi.waitFor(() => expect(recipe.params).toMatchObject({size: 0.8, style: 'plain'}))
        await vi.waitFor(() => expect((root.children[0] as Mesh).geometry.parameters.width).toBe(0.8))
        await step.redo()
        await vi.waitFor(() => expect(recipe.params.size).toBe(2))
    })

    test('an object from the Add menu gets its controls once its module has loaded', async() => {
        const {plugin, object3dManager} = setup()
        const root = plugin.create(url('box'))
        object3dManager.registerObject(root) // added at once, before the module loaded
        const folder = panel(plugin, root)
        await vi.waitFor(() => expect(plugin.resultOf(root)).toBeDefined())
        expect(find(folder, 'size')).toBeDefined()
        expect((root.userData.generator as GeneratorRecipe).seed).toBe(7) // the generator's default seed
    })
})
