/**
 * `AssetManager.registerGltfExtension` / `unregisterGltfExtension`: the export hook of an extension is added to the glTF
 * exporters once, and removed with the extension. The hook is found by reference (its JS function name is not the
 * extension name). No WebGL: the methods run on the fields they use.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: any

// a cold import of the package entry can take longer than the default 10 s hook timeout
const timeout = 60_000

beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

/** The parts of an AssetManager the two methods use, with a second glb exporter like GLTFDracoExportPlugin's */
function manager() {
    const exporter2 = {extensions: [] as any[]}
    const m: any = {
        gltfExtensions: [],
        _gltfExporter: {extensions: [] as any[]},
        exporter: {getExporter: () => exporter2},
    }
    m.registerGltfExtension = tp.AssetManager.prototype.registerGltfExtension.bind(m)
    m.unregisterGltfExtension = tp.AssetManager.prototype.unregisterGltfExtension.bind(m)
    return {m, exporter2}
}
// export hooks are named functions, as in the plugins, so their .name is not the extension name
const ext = (name: string) => ({name, import: () => ({name}), export: function exportHook() { return {} }})

describe('glTF extension registration', {timeout}, () => {
    test('unregister removes the export hook from both exporters', () => {
        const {m, exporter2} = manager()
        const e = ext('EXT_test')
        m.registerGltfExtension(e)
        expect(m._gltfExporter.extensions).toEqual([e.export])
        expect(exporter2.extensions).toEqual([e.export])
        m.unregisterGltfExtension('EXT_test')
        expect(m.gltfExtensions).toEqual([])
        expect(m._gltfExporter.extensions).toEqual([])
        expect(exporter2.extensions).toEqual([])
    })
    test('registering the same name again replaces the hook instead of adding a second one', () => {
        const {m, exporter2} = manager()
        const a = ext('EXT_test'), b = ext('EXT_test')
        m.registerGltfExtension(a)
        m.registerGltfExtension(b)
        expect(m.gltfExtensions).toEqual([b])
        expect(m._gltfExporter.extensions).toEqual([b.export])
        expect(exporter2.extensions).toEqual([b.export])
    })
    test('other extensions and other hooks stay', () => {
        const {m} = manager()
        const other = () => ({})
        m._gltfExporter.extensions.push(other)
        const a = ext('EXT_a'), b = ext('EXT_b')
        m.registerGltfExtension(a)
        m.registerGltfExtension(b)
        m.unregisterGltfExtension('EXT_a')
        expect(m.gltfExtensions).toEqual([b])
        expect(m._gltfExporter.extensions).toEqual([other, b.export])
    })
    test('unregistering an unknown name changes nothing', () => {
        const {m} = manager()
        const a = ext('EXT_a')
        m.registerGltfExtension(a)
        m.unregisterGltfExtension('EXT_missing')
        expect(m._gltfExporter.extensions).toEqual([a.export])
    })
})
