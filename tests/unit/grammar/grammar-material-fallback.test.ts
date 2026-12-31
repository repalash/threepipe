/**
 * A grammar's catalog material that does not load (offline, or a phone out of memory for its images: an iPhone showed
 * a hall never built) leaves the building standing in the material's plain colour, not unbuilt: a
 * house (generators/grammars/house) through RuntimeGeneratorPlugin in Node, with a viewer whose `import`
 * fails for every material file.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher} from 'three'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {IObject3D, Mesh} from 'threepipe'
// @ts-expect-error a script without types
import {grammarModuleSource, readGrammar} from '../../../generators/build-grammars.mjs'

let tp: typeof import('threepipe')
let trusted: string
const engine = pathToFileURL(join(import.meta.dirname, '../../../generators/src/model-grammar.ts')).href

beforeAll(async() => {
    tp = await import('threepipe')
    const {mkdtempSync, writeFileSync} = await import('node:fs')
    const {tmpdir} = await import('node:os')
    const dir = mkdtempSync(join(tmpdir(), 'grammar-fallback-'))
    trusted = pathToFileURL(dir).href + '/'
    const {text, registry} = readGrammar('house')
    writeFileSync(join(dir, 'model-grammar-house.mjs'), grammarModuleSource('house', text, registry, engine))
}, 60_000)

describe('a catalog material that does not load', () => {
    test('the building stands in the material\'s colour, and says so', async() => {
        const tried: string[] = []
        const viewer = Object.assign(new EventDispatcher<any>(), {
            object3dManager: new tp.Object3DManager(),
            assetManager: {importer: {addImporter: () => undefined, removeImporter: () => undefined}},
            forPlugin: () => undefined,
            getPlugin: () => undefined,
            renderManager: {resetShadows: vi.fn()},
            setDirty: vi.fn(),
            timeline: {time: 0},
            import: async(url: string) => {
                if (/\.glb$/.test(url)) return new tp.Group().add(new tp.Mesh(new tp.BoxGeometry(2, 3, 2), new tp.PhysicalMaterial()))
                tried.push(url)
                throw new Error('out of memory')
            },
        }) as any
        const plugin = new tp.RuntimeGeneratorPlugin()
        plugin.trustedUrls.push(trusted)
        plugin.onAdded(viewer)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const o = await (plugin as any)._load(trusted + 'model-grammar-house.mjs', {params: {width: 12, depth: 9}}) as IObject3D
        const said = warn.mock.calls.map(c => c.map(String).join(' '))
        warn.mockRestore()
        expect(tried.length).toBeGreaterThan(3)
        expect(said.some(c => c.includes('did not load, its colour stands in'))).toBe(true)
        // walls, a roof, a door: built, each in a plain colour (the registry's `color` of its material)
        const mats = new Map<string, any>()
        o.traverse(c => { const m = (c as Mesh).material as any; if ((c as Mesh).isMesh && m && !Array.isArray(m)) mats.set(m.name, m) })
        expect(mats.size).toBeGreaterThan(3)
        const plaster = [...mats.values()].find(m => /Plaster/.test(m.name))
        expect(plaster, [...mats.keys()].join(', ')).toBeTruthy()
        expect(plaster.map ?? null).toBe(null)
        const {registry} = readGrammar('house')
        const spec = (typeof registry === 'string' ? JSON.parse(registry) : registry).materials[plaster.name]
        expect('#' + plaster.color.getHexString(tp.SRGBColorSpace)).toBe(spec.color)
    })
})
