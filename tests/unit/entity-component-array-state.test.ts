/**
 * Component state arrays are values: the default and an assigned array are frozen (the state keeps a copy of an
 * assigned one), so an edit in place throws instead of changing the default or the state unseen (no change handler,
 * nothing sent to an engine). The generated UI of an array assigns a new array.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher, Object3D, Scene} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

function setup() {
    class Arrays extends tp.Object3DComponent {
        static ComponentType = 'TestArrays'
        static StateProperties = [{key: 'size', type: tp.numberArray}, {key: 'flags', type: tp.booleanArray}]
        size = [1, 2, 3]
        flags = [true, false]
    }
    const scene = new Scene()
    const objects: Object3D[] = []
    const viewer = new EventDispatcher() as any
    viewer.scene = scene
    viewer.plugins = {}
    viewer.getPlugin = (t: any) => viewer.plugins[typeof t === 'string' ? t : t.PluginType]
    viewer.object3dManager = Object.assign(new EventDispatcher(), {getObjects: () => objects})
    viewer.setDirty = vi.fn()
    viewer.renderEnabled = true
    viewer.on = () => () => undefined
    const ecp = new tp.EntityComponentPlugin(false)
    ecp.onAdded(viewer)
    ecp.addComponentType(Arrays)
    const o = new Object3D()
    scene.add(o)
    objects.push(o)
    viewer.object3dManager.dispatchEvent({type: 'objectAdd', object: o})
    const comp = ecp.addComponent(o as any, Arrays).component as InstanceType<typeof Arrays>
    return {comp}
}

describe('component state arrays', () => {
    test('the default is frozen: an edit in place throws and changes nothing', () => {
        const {comp} = setup()
        expect(Object.isFrozen(comp.size)).toBe(true)
        expect(() => { comp.size[0] = 5 }).toThrow(TypeError)
        expect(comp.size).toEqual([1, 2, 3])
        expect(comp.stateRef.size).toBeUndefined()
    })

    test('an assigned array is kept as a frozen copy, with one change call', () => {
        const {comp} = setup()
        const changes: unknown[] = []
        comp.onStateChange('size', v => changes.push(v))
        const mine = [4, 5, 6]
        comp.size = mine
        expect(changes).toEqual([[4, 5, 6]])
        expect(Object.isFrozen(mine)).toBe(false)
        mine[0] = 9
        expect(comp.size).toEqual([4, 5, 6])
        expect(Object.isFrozen(comp.size)).toBe(true)
        expect(() => { comp.size[1] = 0 }).toThrow(TypeError)
        expect(comp.stateRef.size).toEqual([4, 5, 6])
    })

    test('the generated UI of an array assigns a new array (numbers and checkboxes)', () => {
        const {comp} = setup()
        const changes: unknown[] = []
        comp.onStateChange('size', v => changes.push(v))
        const children = (comp.uiConfig!.children as any[]).map(c => typeof c === 'function' ? c() : c)
        const size = children.find(c => c?.uuid === 'size')
        expect(size.type).toBe('folder')
        expect(size.children.map((c: any) => c.type)).toEqual(['number', 'number', 'number'])
        expect(size.children[1].getValue()).toBe(2)
        size.children[1].setValue(7)
        expect(comp.size).toEqual([1, 7, 3])
        expect(changes).toEqual([[1, 7, 3]])
        const flags = children.find(c => c?.uuid === 'flags')
        expect(flags.children.map((c: any) => c.type)).toEqual(['checkbox', 'checkbox'])
        flags.children[1].setValue(true)
        expect(comp.flags).toEqual([true, true])
    })
})
