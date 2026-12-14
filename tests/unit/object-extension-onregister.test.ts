/**
 * `IObjectExtension.onRegister` runs when the extension is added to an object, "when either the object is registered or
 * the extension is added" (IObject.ts). An extension registered after objects are in the scene gets it for them too,
 * once. No WebGL: the method runs on the fields it uses.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: any

// a cold import of the package entry can take longer than the default 10 s hook timeout
const timeout = 60_000

beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

function manager(...objects: any[]) {
    const m: any = {_objectExtensions: [], _objects: new Map(objects.map((o, i) => [String(i), o]))}
    m.registerObjectExtension = tp.Object3DManager.prototype.registerObjectExtension.bind(m)
    m.unregisterObjectExtension = tp.Object3DManager.prototype.unregisterObjectExtension.bind(m)
    return m
}
const obj = (name: string) => ({name, objectExtensions: [] as any[]})

describe('Object3DManager.registerObjectExtension and onRegister', {timeout}, () => {
    test('objects already registered get onRegister once', () => {
        const a = obj('a'), b = obj('b')
        const seen: string[] = []
        const m = manager(a, b)
        const ext = {onRegister: (o: any) => seen.push(o.name)}
        m.registerObjectExtension(ext)
        expect(seen).toEqual(['a', 'b'])
        expect(a.objectExtensions).toEqual([ext])
        // registering it again changes nothing
        m.registerObjectExtension(ext)
        expect(seen).toEqual(['a', 'b'])
    })
    test('only the compatible ones', () => {
        const a = obj('a'), b = obj('b')
        const seen: string[] = []
        manager(a, b).registerObjectExtension({isCompatible: (o: any) => o.name === 'b', onRegister: (o: any) => seen.push(o.name)})
        expect(seen).toEqual(['b'])
        expect(a.objectExtensions).toEqual([])
    })
    test('not again after unregister and register: the extension stays on the object', () => {
        const a = obj('a')
        const seen: string[] = []
        const m = manager(a)
        const ext = {onRegister: (o: any) => seen.push(o.name)}
        m.registerObjectExtension(ext)
        m.unregisterObjectExtension(ext)
        m.registerObjectExtension(ext)
        expect(seen).toEqual(['a'])
    })
})
