import {describe, expect, test} from 'vitest'
import {Euler, type EulerOrder, GLTFMaterialExtrasExtension, Group, Matrix4, Mesh, PerspectiveCamera2, PhysicalMaterial, RootScene, ThreeSerialization, ThreeViewer} from 'threepipe'

// three.js r184 (#33077) applies environment rotations in another order. Files saved before keep their look.

const angles = [0.4, 1.1, -0.6] as const
const euler = (order = 'XYZ', [x, y, z]: readonly number[] = angles) => ({isEuler: true, x, y, z, order})

/** The matrix of the shaders in r183 and before (WebGLMaterials: the negated angles) */
const before = (x: number, y: number, z: number, order?: EulerOrder) => new Matrix4().makeRotationFromEuler(new Euler(-x, -y, -z, order))
/** and from r184 (the inverse of the rotation) */
const now = (e: Euler) => new Matrix4().makeRotationFromEuler(e).transpose()
const expectSame = (a: Matrix4, b: Matrix4) => a.elements.forEach((v, i) => expect(v).toBeCloseTo(b.elements[i], 10))

function loadScene(config: any) {
    const scene = new RootScene(new PerspectiveCamera2())
    const viewer = Object.assign(Object.create(ThreeViewer.prototype), {_scene: scene})
    const data = {type: 'ThreeViewer', assetType: 'config', scene: {environmentRotation: euler(), backgroundRotation: euler()}, ...config}
    const file = JSON.stringify(data)
    expect(viewer.fromJSON(data, {__isLoadedResources: true})).toBe(viewer)
    expect(JSON.stringify(data)).toBe(file) // the config of the caller does not change
    return scene
}

describe('environment rotations of files from before three.js r184', () => {
    test('a scene config with an older version loads with the orientation it had', () => {
        for (const config of [
            {version: '0.7.0', metadata: {generator: 'ThreePipe', version: 2}},
            {version: '0.8.0', metadata: {generator: 'ThreePipe', version: 3}},
            {type: 'ViewerApp', version: '0.22.3', metadata: {generator: 'WebGiViewerApp', version: 2}},
            {type: 'ViewerApp', version: '0.4.2'}, // from before there was a config version
        ]) {
            const scene = loadScene(config)
            expect(scene.environmentRotation.toArray()).toEqual([...angles, 'ZYX'])
            expectSame(now(scene.environmentRotation), before(...angles))
            expectSame(now(scene.backgroundRotation), before(...angles))
        }
        // the orientation is another one without it
        expect(now(new Euler(...angles)).elements[1]).not.toBeCloseTo(before(...angles).elements[1], 2)
    })

    test('a new config, one without a version, one axis and the order of webgi load as they are', () => {
        const order = (config: any) => loadScene(config).environmentRotation.order
        expect(order({version: '0.8.0', metadata: {generator: 'ThreePipe', version: 4}})).toBe('XYZ')
        expect(order({})).toBe('XYZ')
        const old = {version: '0.7.0', metadata: {generator: 'ThreePipe', version: 2}}
        expect(order({...old, scene: {environmentRotation: euler('XYZ', [0, 1.5, 0])}})).toBe('XYZ')
        expect(order({...old, scene: {environmentRotation: euler('ZYX')}})).toBe('ZYX')
        expect(order({...old, scene: {}})).toBe('XYZ')
    })

    test('the other orders of an old file keep their orientation too', () => {
        for (const order of ['YXZ', 'ZXY', 'XZY', 'YZX'] as const) {
            const scene = loadScene({version: '0.7.0', metadata: {version: 2}, scene: {environmentRotation: euler(order)}})
            expectSame(now(scene.environmentRotation), before(...angles, order))
        }
    })

    test('a scene that was loaded from an old file is saved with its orientation', () => {
        const scene = loadScene({version: '0.7.0', metadata: {version: 2}})
        const saved = JSON.parse(JSON.stringify(scene.toJSON()))
        const again = loadScene({version: ThreeViewer.VERSION, metadata: {version: 4}, scene: {environmentRotation: saved.environmentRotation}})
        expectSame(now(again.environmentRotation), before(...angles))
    })

    test('with the environment as the background, the sky of an old file stays where it was too', () => {
        const scene = {background: 'environment', environmentRotation: euler()}
        const load = (version: number) => {
            const s = loadScene({version: '0.7.0', metadata: {version}, scene})
            return [s.environmentRotation.order, s.backgroundFollowsEnvironment]
        }
        expect(load(2)).toEqual(['ZYX', false])
        expect(load(3)).toEqual(['ZYX', true]) // the background turned already, on three.js r168
        expect(load(4)).toEqual(['XYZ', true])
    })

    test('envMapRotation of a material JSON', () => {
        const load = (version: number, threeRevision?: number) => {
            const source = new PhysicalMaterial()
            source.envMapRotation.set(...angles)
            const json = JSON.parse(JSON.stringify(ThreeSerialization.Serialize(source)))
            expect(json.metadata).toMatchObject({version: 4.7, threeRevision: 187}) // of this version of three.js
            json.metadata = {...json.metadata, version, threeRevision}
            if (!threeRevision) delete json.metadata.threeRevision
            return new PhysicalMaterial().fromJSON(json, undefined, true).envMapRotation
        }
        expectSame(now(load(4.6001)), before(...angles)) // three-modded 0.168
        expectSame(now(load(4.7)), before(...angles)) // three.js r177 to r183 write 4.7 too
        expect(load(4.7, 187).toArray()).toEqual([...angles, 'XYZ'])
        const byCode = new PhysicalMaterial()
        byCode.setValues({envMapRotation: new Euler(...angles)} as any)
        expect(byCode.envMapRotation.toArray()).toEqual([...angles, 'XYZ'])
    })

    test('envMapRotation in the extras of a glTF material', async() => {
        const load = async(json: any) => {
            const material = new PhysicalMaterial()
            material.userData.gltfExtensions = {WEBGI_material_extras: {envMapRotation: [...angles, 'XYZ']}}
            const scene = new Group().add(new Mesh(undefined, material as any))
            await GLTFMaterialExtrasExtension.Import(async() => ({}))({json} as any).afterRoot!({scenes: [scene]} as any)
            expect(material.envMapRotation.toArray().slice(0, 3)).toEqual([...angles])
            return material.envMapRotation.order
        }
        const config = (version: number) => ({scenes: [{extensions: {WEBGI_viewer: {version: '0.7.0', metadata: {version}}}}]})
        expect(await load({asset: {generator: 'THREE.GLTFExporter r168'}})).toBe('ZYX')
        expect(await load({asset: {generator: 'THREE.GLTFExporter'}})).toBe('ZYX')
        expect(await load({asset: {generator: 'THREE.GLTFExporter r187'}})).toBe('XYZ')
        // written again by another tool: the viewer config says it
        expect(await load({asset: {generator: 'glTF-Transform v4.2.0'}, ...config(2)})).toBe('ZYX')
        expect(await load({asset: {generator: 'glTF-Transform v4.2.0'}, ...config(4)})).toBe('XYZ')
        expect(await load({asset: {generator: 'glTF-Transform v4.2.0'}})).toBe('XYZ')
    })
})
