/**
 * EntityComponentPlugin adds a Components folder to the ui config of an object, and takes only that away again.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher, Object3D, Scene} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

function setup() {
    class A extends tp.Object3DComponent {static ComponentType = 'TestUiA'}
    class B extends tp.Object3DComponent {static ComponentType = 'TestUiB'}
    const objects: any[] = []
    const viewer = Object.assign(new EventDispatcher<any>(), {
        scene: new Scene(), getPlugin: () => undefined, setDirty: vi.fn(), renderEnabled: true, on: () => () => undefined,
        object3dManager: Object.assign(new EventDispatcher<any>(), {getObjects: () => objects}),
        renderManager: {resetShadows: vi.fn()},
    }) as any
    const ecp = new tp.EntityComponentPlugin(false)
    ecp.onAdded(viewer)
    const own = [{type: 'input', label: 'Name'}, () => ({type: 'button', label: 'Made later'}), {type: 'folder', label: 'Tagged', tags: ['other']}]
    const object: any = Object.assign(new Object3D(), {uiConfig: {type: 'folder', children: [...own]}})
    objects.push(object)
    viewer.object3dManager.dispatchEvent({type: 'objectAdd', object})
    const folders = () => object.uiConfig.children.filter((c: any) => c.label === 'Components').length
    return {A, B, viewer, ecp, own, object, folders}
}

describe('EntityComponentPlugin ui config', () => {
    test('a removed object keeps its own ui config', () => {
        const {viewer, own, object, folders} = setup()
        expect(folders()).toBe(1)
        viewer.object3dManager.dispatchEvent({type: 'objectRemove', object})
        expect(object.uiConfig.children).toEqual(own)
        viewer.object3dManager.dispatchEvent({type: 'objectAdd', object})
        expect(object.uiConfig.children.length).toBe(own.length + 1)
        expect(folders()).toBe(1)
    })

    test('removing a component type removes its components, not the folder and getComponent of an object in the scene', () => {
        const {A, B, ecp, own, object, folders} = setup()
        ecp.addComponent(object, A)
        const b = ecp.addComponent(object, B).component
        ecp.removeComponentType(A)
        expect(object.uiConfig.children.length).toBe(own.length + 1)
        expect(folders()).toBe(1)
        expect(tp.EntityComponentPlugin.GetComponents(object)).toEqual([b])
        expect(object.getComponent(B)).toBe(b)
    })
})
