/**
 * userData keys that start with `__` are runtime state: they are not saved by `toJSON`, and the cameras do not load
 * them in `fromJSON`. Keys that start with `_` are kept on clone and in JSON, and left out only in glTF.
 * See the note on `IObject3D.userData`.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {LoadingManager, Mesh, Object3D} from 'three'

// Deferred import — threepipe core has circular static-init dependencies that only resolve once the graph is fully loaded.
let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

/** All the keys in a JSON value, at every depth. */
function allKeys(value: any, keys: string[] = []): string[] {
    if (!value || typeof value !== 'object') return keys
    for (const [k, v] of Object.entries(value)) {
        if (!Array.isArray(value)) keys.push(k)
        allKeys(v, keys)
    }
    return keys
}
const runtimeKeys = (json: any) => allKeys(JSON.parse(JSON.stringify(json))).filter(k => k.startsWith('__'))

const userData = () => ({
    keep: 'value',
    nested: {a: 1, _b: 2, __c: 3},
    _private: 'kept on clone and in JSON',
    __runtime: 'not kept on clone',
})

describe.each([
    ['PerspectiveCamera2', () => new tp.PerspectiveCamera2()],
    ['OrthographicCamera2', () => new tp.OrthographicCamera2()],
] as const)('%s userData', (_, create) => {
    function mainCamera() {
        const camera = create()
        Object.assign(camera.userData, userData())
        camera.activateMain(undefined, true)
        expect(camera.isMainCamera).toBe(true)
        expect(camera.userData.__lastScale).toBeDefined()
        return camera
    }

    test('toJSON of a main camera has no __ key, and keeps the other keys (_ keys too)', () => {
        const camera = mainCamera()
        const json = camera.toJSON()
        expect(runtimeKeys(json)).toEqual([])
        for (const ud of [json.userData, json.object.userData]) {
            expect(ud.keep).toBe('value')
            expect(ud._private).toBe('kept on clone and in JSON')
            expect(ud.nested).toEqual({a: 1, _b: 2})
        }
    })

    test('toJSON does not change the camera', () => {
        const camera = mainCamera()
        const ud = camera.userData
        camera.toJSON()
        expect(camera.userData).toBe(ud)
        expect(camera.isMainCamera).toBe(true)
        expect(camera.userData.__lastScale).toBeDefined()
        expect(camera.userData._private).toBe('kept on clone and in JSON')
        expect(camera.userData.nested).toEqual({a: 1, _b: 2, __c: 3})
    })

    test('fromJSON does not make a camera the main camera, and loads the _ keys', () => {
        const data = mainCamera().toJSON()
        // files saved before the fix carry the private keys
        data.userData = {...data.userData, __isMainCamera: true, __lastScale: {x: 2, y: 2, z: 2, isVector3: true}, _private: 'old'}

        const camera = create()
        camera.fromJSON(data)
        expect(camera.isMainCamera).toBe(false)
        expect(camera.userData.__lastScale).toBeUndefined()
        expect(camera.userData._private).toBe('old')
        expect(camera.userData.keep).toBe('value')
    })

    test('fromJSON keeps the main camera the main camera', () => {
        const data = create().toJSON()
        data.userData = {...data.userData, __isMainCamera: false, keep: 'new'}

        const camera = mainCamera()
        const lastScale = camera.userData.__lastScale
        camera.fromJSON(data)
        expect(camera.isMainCamera).toBe(true)
        expect(camera.userData.__lastScale).toBe(lastScale)
        expect(camera.userData._private).toBe('kept on clone and in JSON')
        expect(camera.userData.keep).toBe('new')
    })
})

describe('Object3D toJSON userData', () => {
    test('a light does not save __ keys, and saves _ keys', () => {
        const light = new tp.DirectionalLight2()
        Object.assign(light.userData, userData())
        expect(light.userData.__autoBubbleToParentEvents).toBeDefined() // set by upgradeObject3D

        const json = light.toJSON()
        expect(runtimeKeys(json.object.userData)).toEqual([])
        expect(json.object.userData.keep).toBe('value')
        expect(json.object.userData._private).toBe('kept on clone and in JSON')
        expect(json.object.userData.nested).toEqual({a: 1, _b: 2})
        expect(light.userData.__runtime).toBe('not kept on clone')
    })

    test('a mesh and its children do not save __ keys', () => {
        const mesh = new Mesh()
        tp.iObjectCommons.upgradeObject3D.call(mesh as any)
        Object.assign(mesh.userData, userData())
        const child = new Object3D()
        Object.assign(child.userData, userData())
        mesh.add(child) // upgraded when added

        const json = mesh.toJSON()
        const saved = {keep: 'value', nested: {a: 1, _b: 2}, _private: 'kept on clone and in JSON'}
        expect(json.object.userData).toEqual(saved)
        expect(json.object.children[0].userData).toEqual(saved)
        expect(mesh.userData).toMatchObject(userData())
    })

    test('public keys named like Object.prototype methods are saved', () => {
        const named = {toString: 'label', valueOf: 2, nested: {hasOwnProperty: true}}
        const object = new tp.Object3D2()
        Object.assign(object.userData, named)
        expect(object.toJSON().object.userData).toEqual(named)

        const camera = new tp.PerspectiveCamera2()
        Object.assign(camera.userData, named)
        const json = camera.toJSON()
        expect(json.userData).toMatchObject(named)
        expect(json.object.userData).toMatchObject(named)
    })

    test('an object with only __ keys saves no userData', () => {
        const object = new tp.Object3D2()
        object.userData.__runtime = true
        expect(object.toJSON().object.userData).toBeUndefined()
    })

    test('clone still keeps _ keys and drops __ keys', () => {
        const object = new tp.Object3D2()
        Object.assign(object.userData, userData())
        const clone = object.clone()
        expect(clone.userData._private).toBe('kept on clone and in JSON')
        expect(clone.userData.__runtime).toBeUndefined()
        expect(clone.userData.nested).toEqual({a: 1, _b: 2})
    })
})

describe('GLTFLoader2 extras', () => {
    const viewer: any = { // only what the loader plugin uses
        assetManager: {importer: {
            addURLModifier: () => {}, removeURLModifier: () => {},
            registerFile: () => undefined, unregisterFile: () => {},
        }},
    }
    const extras = () => ({keep: 'value', nested: {__a: 1}, _private: 1, __isMainCamera: true})

    test('__ keys in the extras are not put into userData', async() => {
        const loader = new tp.GLTFLoader2(new LoadingManager())
        loader.register(loader.gltfViewerParser(viewer))
        const gltf = await loader.parseAsync(JSON.stringify({
            asset: {version: '2.0'},
            extras: extras(),
            scene: 0,
            scenes: [{nodes: [0, 1], extras: extras()}],
            nodes: [{name: 'camera', camera: 0, extras: extras()}, {name: 'light', extensions: {KHR_lights_punctual: {light: 0}}}],
            cameras: [{type: 'perspective', perspective: {yfov: 1, znear: 0.1}, extras: extras()}],
            materials: [{name: 'material', extras: extras()}],
            extensionsUsed: ['KHR_lights_punctual'],
            extensions: {KHR_lights_punctual: {lights: [{type: 'point', extras: extras()}]}},
        }), '')
        const material = await gltf.parser.getDependency('material', 0)

        const camera = gltf.scene.getObjectByName('camera') as any
        const light = gltf.scene.getObjectByName('light') as any // a node with only a light is the light
        for (const ud of [gltf.userData, gltf.scene.userData, camera.userData, light.userData, material.userData]) {
            expect(ud.__isMainCamera).toBeUndefined()
            expect(ud.keep).toBe('value')
            expect(ud._private).toBe(1)
            expect(ud.nested).toEqual({__a: 1}) // only the keys at the root of extras
        }
        expect(camera.isCamera).toBe(true)
        expect(camera.isMainCamera).toBe(false)
        expect(light.isLight).toBe(true)
    })
})

describe('GLTFLightExtrasExtension shadow camera', () => {
    test('_ and __ keys of the shadow camera userData are not written or read (glTF)', async() => {
        const light = new tp.DirectionalLight2()
        Object.assign(light.shadow.camera.userData, userData())
        const nodeDef: any = {}
        tp.GLTFLightExtrasExtension.Export({extensionsUsed: {}} as any).writeNode!(light, nodeDef)
        const camera = nodeDef.extensions[tp.GLTFLightExtrasExtension.WebGiLightExtrasExtension].shadow.camera
        expect(camera.userData).toEqual({keep: 'value', nested: {a: 1}})
        expect(light.shadow.camera.userData).toMatchObject(userData())

        const light2 = new tp.DirectionalLight2()
        light2.userData.gltfExtensions = {[tp.GLTFLightExtrasExtension.WebGiLightExtrasExtension]: {shadow: {camera: {...camera, userData: userData()}}}}
        await tp.GLTFLightExtrasExtension.Import({} as any).afterRoot!({scenes: [light2]} as any)
        expect(light2.shadow.camera.userData).toEqual({keep: 'value', nested: {a: 1}})
    })
})

test('GLTFLoader2 leaves the private keys of a geometry alone, which a glTF extension put there while loading', () => {
    const live = {texture: new tp.DataTexture(new Uint8Array(4), 1, 1), many: new Uint32Array(3)}
    const scene = new Object3D(), mesh = new Mesh()
    mesh.geometry.userData = {__live: live, _map: live.texture, saved: {type: 'Vector3', isVector3: true, x: 1, y: 2, z: 3}}
    scene.add(mesh)
    const loader = new tp.GLTFLoader2(new LoadingManager())
    const result = loader.transform({scene, scenes: [scene], animations: [], cameras: [], asset: {}} as any, {})
    expect(result).toBeDefined()
    expect(mesh.geometry.userData.__live).toBe(live)
    expect(mesh.geometry.userData._map).toBe(live.texture)
    expect(mesh.geometry.userData.saved.isVector3).toBe(true)
})
