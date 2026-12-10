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

function setup(state?: Record<string, unknown>) {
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
    const comp = ecp.addComponent(o as any, state ? {type: Arrays.ComponentType, state} : Arrays).component as InstanceType<typeof Arrays>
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

    test('an array of a loaded state is kept as a frozen copy (a component added with its saved state)', () => {
        // the state object is kept as the component's state; the loaded array in it is replaced by a frozen copy
        const size = [7, 8, 9]
        const {comp} = setup({size, flags: [false, true]})
        expect(comp.size).toEqual([7, 8, 9])
        expect(Object.isFrozen(comp.size)).toBe(true)
        expect(() => { comp.size[0] = 0 }).toThrow(TypeError)
        expect(Object.isFrozen(size)).toBe(false)
        size[0] = 1
        expect(comp.size).toEqual([7, 8, 9])
        expect(Object.isFrozen(comp.flags)).toBe(true)
    })

    test('an array of a state set on a live component is kept as a frozen copy, with no change call when unchanged', () => {
        const {comp} = setup()
        const changes: unknown[] = []
        comp.onStateChange('size', v => changes.push(v))
        const size = [4, 5, 6]
        comp.setState({size})
        expect(comp.size).toEqual([4, 5, 6])
        expect(Object.isFrozen(comp.size)).toBe(true)
        expect(() => { comp.size[0] = 0 }).toThrow(TypeError)
        size[0] = 1
        expect(comp.size).toEqual([4, 5, 6])
        // a second state with another array: frozen too, and the change handler runs
        comp.setState({size: [1, 1, 1]})
        expect(Object.isFrozen(comp.size)).toBe(true)
        expect(changes).toEqual([[1, 1, 1]])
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
