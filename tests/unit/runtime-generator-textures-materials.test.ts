/**
 * RuntimeGeneratorPlugin with texture and material generators (`generator.output`): the first build's texture or
 * material is the asset, later builds are copied into it (the same instance: what uses it follows), the recipe is in its
 * userData, the panel has the parameters; a loaded one comes back live when the scene uses it, and gives its result back
 * when it no longer does. The modules are files written for the test and imported by their file URLs, as in Node.
 */
import {afterAll, beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher} from 'three'
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {IMaterial, ITexture, RuntimeGeneratorPlugin as RuntimeGeneratorPluginType, UiObjectConfig} from 'threepipe'

let tp: typeof import('threepipe')
let dir: string, trusted: string
const url = (name: string) => trusted + name + '.mjs'

// a texture: a size x size grey level, made on the CPU (a DataTexture), its size and level from the parameters
const GREY = `
const tp = globalThis.__threepipeGenerators.threepipe
globalThis.__genGrey = {built: 0, disposed: 0}
export const generator = {name: 'grey', label: 'Grey', output: 'texture', version: '1', seed: 1,
    params: {size: {type: 'number', default: 4, min: 1, max: 64, step: 1, doc: 'Pixels'}, level: {type: 'number', default: 128, min: 0, max: 255, doc: 'Grey'}}}
export function generate({params}) {
    globalThis.__genGrey.built++
    const n = params.size
    const data = new Uint8Array(n * n * 4).fill(params.level)
    const texture = new tp.DataTexture(data, n, n)
    texture.needsUpdate = true
    return {texture, dispose() { globalThis.__genGrey.disposed++ }}
}
`
// a material with a map it makes, returned bare (no dispose: the plugin disposes the old map)
const TINTED = `
const tp = globalThis.__threepipeGenerators.threepipe
export const generator = {name: 'tinted', label: 'Tinted', output: 'material', version: '1', seed: 1,
    params: {color: {type: 'color', default: '#ff0000', doc: 'Colour'}, roughness: {type: 'number', default: 0.5, min: 0, max: 1, doc: 'Roughness'}}}
export function generate({params}) {
    const map = new tp.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    map.needsUpdate = true
    return new tp.PhysicalMaterial({color: params.color, roughness: params.roughness, map})
}
`
// a texture whose dispose frees its own image (an ImageBitmap's close): it records the image it saw
const OWNIMAGE = `
const tp = globalThis.__threepipeGenerators.threepipe
globalThis.__genOwn = {disposed: []}
export const generator = {name: 'ownimage', output: 'texture', params: {level: {type: 'number', default: 0, min: 0, max: 255}}}
export function generate({params}) {
    const texture = new tp.DataTexture(new Uint8Array(4).fill(params.level), 1, 1)
    return {texture, dispose() { globalThis.__genOwn.disposed.push(texture.image) }}
}
`
// a texture whose level changes in place (setParams), on its own first texture
const LEVEL = `
const tp = globalThis.__threepipeGenerators.threepipe
export const generator = {name: 'level', output: 'texture', params: {level: {type: 'number', default: 0, min: 0, max: 255}}}
export function generate({params}) {
    const data = new Uint8Array(4).fill(params.level)
    const texture = new tp.DataTexture(data, 1, 1)
    return {texture, setParams(p) { data.fill(p.level); return true }}
}
`
// a plain three.js material (no MaterialProperties): its values are copied, never its uuid
const STANDARD = `
const tp = globalThis.__threepipeGenerators.threepipe
export const generator = {name: 'standard', output: 'material', params: {roughness: {type: 'number', default: 0.5, min: 0, max: 1}}}
export function generate({params}) { return new tp.MeshStandardMaterial({roughness: params.roughness, alphaTest: params.roughness / 2}) }
`
// a ShaderMaterial whose defines come from a parameter
const DEFINES = `
const tp = globalThis.__threepipeGenerators.threepipe
export const generator = {name: 'defines', output: 'material', params: {count: {type: 'number', default: 2, min: 1, max: 9, step: 1}, extra: {type: 'boolean', default: true}}}
export function generate({params}) {
    const material = new tp.ShaderMaterial({defines: {COUNT: params.count, ...params.extra ? {EXTRA: 1} : {}}, vertexShader: 'void main() {}', fragmentShader: 'void main() {}'})
    // applied in place: its own defines only, on the build's own material (on the first build that is the asset itself,
    // where an extension's defines must stay)
    const setParams = p => {
        if (p.count === 1) return false
        material.defines.COUNT = p.count
        if (p.extra) material.defines.EXTRA = 1
        else delete material.defines.EXTRA
        return true
    }
    return {material, setParams}
}
`
// a threepipe ShaderMaterial2 (it has MaterialProperties: copied through its own setValues)
const SHADER2 = `
const tp = globalThis.__threepipeGenerators.threepipe
export const generator = {name: 'shader2', output: 'material', params: {level: {type: 'number', default: 0.5, min: 0, max: 1}}}
export function generate({params}) {
    return new tp.ShaderMaterial2({uniforms: {level: {value: params.level}}, vertexShader: 'void main() {}', fragmentShader: 'void main() {}'})
}
`
// says it makes a texture, returns an object
const WRONG = `
const tp = globalThis.__threepipeGenerators.threepipe
export const generator = {name: 'wrong', output: 'texture', params: {}}
export function generate() { return new tp.Object3D() }
`

beforeAll(async() => {
    tp = await import('threepipe')
    dir = mkdtempSync(join(tmpdir(), 'tp-generator-assets-'))
    trusted = pathToFileURL(dir).href + '/trusted/'
    mkdirSync(join(dir, 'trusted'))
    writeFileSync(join(dir, 'trusted', 'grey.mjs'), GREY)
    writeFileSync(join(dir, 'trusted', 'tinted.mjs'), TINTED)
    writeFileSync(join(dir, 'trusted', 'wrong.mjs'), WRONG)
    writeFileSync(join(dir, 'trusted', 'level.mjs'), LEVEL)
    writeFileSync(join(dir, 'trusted', 'ownimage.mjs'), OWNIMAGE)
    writeFileSync(join(dir, 'trusted', 'standard.mjs'), STANDARD)
    writeFileSync(join(dir, 'trusted', 'defines.mjs'), DEFINES)
    writeFileSync(join(dir, 'trusted', 'shader2.mjs'), SHADER2)
}, 60_000)

afterAll(() => rmSync(dir, {recursive: true, force: true}))

/** A viewer with the parts the plugin uses: the object manager (its material and texture events), a material manager, the importer */
function setup() {
    const object3dManager = new tp.Object3DManager()
    const extensions: any[] = []
    const viewer = Object.assign(new EventDispatcher<any>(), {
        object3dManager,
        materialManager: {registerMaterialExtension: (e: any) => extensions.push(e), unregisterMaterialExtension: (e: any) => extensions.splice(extensions.indexOf(e), 1)},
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
    return {viewer, plugin, object3dManager, extensions}
}
const load = <T>(plugin: RuntimeGeneratorPluginType, u: string, options?: Record<string, any>): Promise<T> => (plugin as any)._load(u, options)
const grey = () => (globalThis as any).__genGrey as {built: number, disposed: number}
const flat = (c: UiObjectConfig): UiObjectConfig[] => [c, ...((Array.isArray(c.children) ? c.children : []) as UiObjectConfig[]).flatMap(flat)]

describe('texture generators', () => {
    test('the first build is the texture, with its recipe; a change is built into the same texture', async() => {
        const {plugin} = setup()
        const texture = await load<ITexture>(plugin, url('grey'), {params: {size: 2}})
        expect(texture.isTexture).toBe(true)
        expect(texture.name).toBe('Grey')
        expect(texture.userData.generator).toMatchObject({url: url('grey'), name: 'grey', params: {size: 2, level: 128}, seed: 1})
        expect(texture.image.width).toBe(2)
        const source = texture.source
        const dispose = vi.fn()
        texture.addEventListener('dispose', dispose)
        await plugin.regenerate(texture, {params: {size: 8, level: 10}})
        // the same instance, a new image (its GPU copy freed first: three reuses it when only the source changes)
        expect(texture.source).not.toBe(source)
        expect(texture.image.width).toBe(8)
        expect(texture.image.data[0]).toBe(10)
        expect(dispose).toHaveBeenCalledTimes(1)
        expect(texture.userData.generator.params).toEqual({size: 8, level: 10})
        // the old build was given back
        expect(grey().disposed).toBeGreaterThanOrEqual(1)
    })

    test('a saved texture (a plain Texture, its image) built again by a DataTexture generator becomes a data texture', async() => {
        const {plugin} = setup()
        const texture = new tp.Texture() as ITexture
        texture.userData.generator = {url: url('grey'), name: 'grey', version: '1', params: {size: 2, level: 50}, seed: 1}
        expect((texture as any).isDataTexture).toBeFalsy()
        await plugin.regenerate(texture)
        // three uploads a typed array only for a data texture
        expect((texture as any).isDataTexture).toBe(true)
        expect(texture.image.data[0]).toBe(50)
    })

    test('the old build is given back before the new one is copied in: its dispose frees its own image, not the new one', async() => {
        const {plugin} = setup()
        const texture = await load<ITexture>(plugin, url('ownimage'), {params: {level: 10}})
        const first = texture.image
        await plugin.regenerate(texture, {params: {level: 20}})
        const disposed = (globalThis as any).__genOwn.disposed
        expect(disposed[disposed.length - 1]).toBe(first)
        expect(texture.image).not.toBe(first)
        expect(texture.image.data[0]).toBe(20)
    })

    test('a rebuild draws the shadows again (an alpha or displacement map changes them)', async() => {
        const {plugin, viewer} = setup()
        const texture = await load<ITexture>(plugin, url('grey'))
        viewer.renderManager.resetShadows.mockClear()
        await plugin.regenerate(texture, {params: {level: 3}})
        expect(viewer.renderManager.resetShadows).toHaveBeenCalled()
    })

    test('a change the module applies in place to its own texture is uploaded again', async() => {
        const {plugin} = setup()
        const texture = await load<ITexture>(plugin, url('level'))
        const version = texture.version
        await plugin.regenerate(texture, {params: {level: 200}})
        expect(texture.image.data[0]).toBe(200)
        expect(texture.version).toBeGreaterThan(version)
    })

    test('its panel has the parameters, and is its uiConfig', async() => {
        const {plugin} = setup()
        const texture = await load<ITexture>(plugin, url('grey'))
        const folder = plugin.generatorUi(texture)
        expect(texture.uiConfig).toBe(folder)
        const labels = flat(folder).map(c => typeof c.label === 'string' ? c.label : '')
        expect(labels).toEqual(expect.arrayContaining(['size', 'level', 'Seed', 'New seed']))
    })

    test('imported through the asset importer, a generated texture has no rootPath (it would be exported as its image URL)', async() => {
        const {plugin} = setup()
        const importer = new tp.AssetImporter()
        importer.addImporter((plugin as any)._importer)
        const [texture] = await importer.import<ITexture>(url('grey'), {fileExtension: 'tpgen'} as any) as ITexture[]
        expect(texture?.isTexture).toBe(true)
        expect(texture.userData.rootPath).toBeUndefined()
        expect(texture.userData.generator?.name).toBe('grey')
    })

    test('a module that returns something else than its output is refused', async() => {
        const {plugin} = setup()
        await expect(load(plugin, url('wrong'))).rejects.toThrow(/returned no texture/)
    })
})

describe('material generators', () => {
    test('the first build is the material; a change is copied into it, the recipe kept, the old map disposed', async() => {
        const {plugin, extensions} = setup()
        const material = await load<IMaterial>(plugin, url('tinted'))
        expect(material.isMaterial).toBe(true)
        expect(material.color.getHexString()).toBe('ff0000')
        const firstMap = material.map!
        const mapDisposed = vi.fn()
        firstMap.addEventListener('dispose', mapDisposed)
        await plugin.regenerate(material, {params: {color: '#00ff00', roughness: 0.2}})
        expect(material.color.getHexString()).toBe('00ff00')
        expect(material.roughness).toBeCloseTo(0.2)
        expect(material.map).not.toBe(firstMap)
        expect(mapDisposed).toHaveBeenCalledTimes(1)
        expect(material.userData.generator).toMatchObject({name: 'tinted', params: {color: '#00ff00', roughness: 0.2}})
        // its panel comes through a material extension (no change to its shader: an empty cache key)
        const ext = extensions.find(e => e.uuid === 'RuntimeGeneratorPlugin')
        expect(ext.computeCacheKey).toBe('')
        expect(ext.isCompatible(material)).toBe(true)
        expect(flat(ext.getUiConfig(material)).some(c => c.label === 'color')).toBe(true)
    })

    test('a plain three.js material keeps its uuid and name; its values (getter-backed too) are copied', async() => {
        const {plugin} = setup()
        const material = await load<IMaterial>(plugin, url('standard'))
        const {uuid, name} = material
        await plugin.regenerate(material, {params: {roughness: 0.8}})
        expect(material.uuid).toBe(uuid)
        expect(material.name).toBe(name)
        expect(material.roughness).toBeCloseTo(0.8)
        expect(material.alphaTest).toBeCloseTo(0.4)
        expect(material.userData.generator.params.roughness).toBeCloseTo(0.8)
    })

    test('a plain material\'s defines follow the parameters; defines others put on it stay', async() => {
        const {plugin} = setup()
        const material = await load<IMaterial>(plugin, url('defines'))
        expect((material as any).defines).toMatchObject({COUNT: 2, EXTRA: 1})
        ;(material as any).defines.FROM_AN_EXTENSION = 1
        await plugin.regenerate(material, {params: {count: 5, extra: false}})
        expect((material as any).defines.COUNT).toBe(5)
        expect((material as any).defines.EXTRA).toBeUndefined()
        expect((material as any).defines.FROM_AN_EXTENSION).toBe(1)
        // a new build (count 1 needs one), then a change applied in place on that build's material: EXTRA comes and goes
        await plugin.regenerate(material, {params: {count: 1, extra: false}})
        await plugin.regenerate(material, {params: {count: 3, extra: true}})
        expect((material as any).defines).toMatchObject({COUNT: 3, EXTRA: 1, FROM_AN_EXTENSION: 1})
        await plugin.regenerate(material, {params: {count: 4, extra: false}})
        expect((material as any).defines.EXTRA).toBeUndefined()
        expect((material as any).defines.COUNT).toBe(4)
        expect((material as any).defines.FROM_AN_EXTENSION).toBe(1)
    })

    test('a ShaderMaterial2 generator keeps its recipe through rebuilds', async() => {
        const {plugin} = setup()
        const material = await load<IMaterial>(plugin, url('shader2'))
        await plugin.regenerate(material, {params: {level: 0.2}})
        expect(material.userData.generator?.params.level).toBeCloseTo(0.2)
        await plugin.regenerate(material, {params: {level: 0.9}})
        expect((material as any).uniforms.level.value).toBeCloseTo(0.9)
        expect(material.userData.generator?.params.level).toBeCloseTo(0.9)
    })

    test('a material with a recipe is built live when the scene uses it, and released when it no longer does', async() => {
        const {plugin, object3dManager} = setup()
        // a material as a file brings it back: its values and its recipe, not live
        const material = new tp.PhysicalMaterial({color: '#0000ff'}) as IMaterial
        material.userData.generator = {url: url('tinted'), name: 'tinted', version: '1', params: {color: '#ffff00', roughness: 0.3}, seed: 1}
        const mesh = new tp.Mesh(new tp.BoxGeometry(), material)
        object3dManager.registerObject(mesh)
        await vi.waitFor(() => expect(plugin.resultOf(material)).toBeDefined())
        expect(material.color.getHexString()).toBe('ffff00')
        expect(material.roughness).toBeCloseTo(0.3)
        object3dManager.unregisterObject(mesh)
        expect(plugin.resultOf(material)).toBeUndefined()
        // the recipe stays: used again, it is built again
        object3dManager.registerObject(mesh)
        await vi.waitFor(() => expect(plugin.resultOf(material)).toBeDefined())
    })
})
