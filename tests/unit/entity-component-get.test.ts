/**
 * EntityComponentPlugin: GetComponent and its variants match a class's instances and its subclasses' (by class, or by the
 * class's own ComponentType), never a component that is only an instance of one of the class's bases.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher, Object3D, Scene} from 'three'

let tp: typeof import('threepipe')
let classes: ReturnType<typeof makeClasses>

function makeClasses(t: typeof import('threepipe')) {
    class Base extends t.Object3DComponent {static ComponentType = 'TestBase'}
    class A extends Base {static ComponentType = 'TestA'}
    class B extends Base {static ComponentType = 'TestB'}
    // a base without a type of its own (an abstract one)
    abstract class Abstract extends t.Object3DComponent {}
    class C extends Abstract {static ComponentType = 'TestC'}
    class D extends Abstract {static ComponentType = 'TestD'}
    return {Base, A, B, Abstract, C, D}
}

beforeAll(async() => {
    tp = await import('threepipe')
    classes = makeClasses(tp)
})

function setup() {
    const scene = new Scene()
    const objects: Object3D[] = []
    const viewer = new EventDispatcher() as any
    viewer.scene = scene
    viewer.plugins = {}
    viewer.getPlugin = (t: any) => viewer.plugins[typeof t === 'string' ? t : t.PluginType]
    viewer.object3dManager = Object.assign(new EventDispatcher(), {getObjects: () => objects})
    viewer.renderManager = {resetShadows: vi.fn()}
    viewer.setDirty = vi.fn()
    viewer.renderEnabled = true
    viewer.on = () => () => undefined
    const ecp = new tp.EntityComponentPlugin(false)
    ecp.onAdded(viewer)
    const add = <T extends Object3D>(o: T, parent: Object3D = scene): T => {
        parent.add(o)
        objects.push(o)
        viewer.object3dManager.dispatchEvent({type: 'objectAdd', object: o})
        return o
    }
    return {ecp, add}
}

describe('EntityComponentPlugin.GetComponent matches a class and its subclasses only', () => {
    test('asking for a subclass does not return its sibling (they share a base type)', () => {
        const {ecp, add} = setup()
        const {A, B, Base} = classes
        const o = add(new Object3D())
        const b = ecp.addComponent(o as any, B).component
        expect(tp.EntityComponentPlugin.GetComponent(o as any, A)).toBeNull()
        expect(tp.EntityComponentPlugin.GetComponents(o as any, A)).toEqual([])
        const a = ecp.addComponent(o as any, A).component
        expect(tp.EntityComponentPlugin.GetComponent(o as any, A)).toBe(a)
        expect(tp.EntityComponentPlugin.GetComponent(o as any, B)).toBe(b)
        // the base finds both, by class and by its type name
        expect(tp.EntityComponentPlugin.GetComponents(o as any, Base)).toEqual([b, a])
        expect(tp.EntityComponentPlugin.GetComponents(o as any, 'TestBase')).toEqual([b, a])
        expect(tp.EntityComponentPlugin.GetComponents(o as any, 'TestA')).toEqual([a])
    })

    test('a base without a type of its own finds its subclasses, and they never find each other', () => {
        const {ecp, add} = setup()
        const {Abstract, C, D} = classes
        const o = add(new Object3D())
        const d = ecp.addComponent(o as any, D).component
        expect(tp.EntityComponentPlugin.GetComponent(o as any, C)).toBeNull()
        const c = ecp.addComponent(o as any, C).component
        expect(tp.EntityComponentPlugin.GetComponents(o as any, Abstract as any)).toEqual([d, c])
        expect(ecp.getComponentsOfType(Abstract as any)).toEqual([d, c])
        // Object3DComponent itself: every component, by class, by name and by type
        expect(tp.EntityComponentPlugin.GetComponents(o as any, tp.Object3DComponent)).toEqual([d, c])
        expect(tp.EntityComponentPlugin.GetComponents(o as any, 'Object3DComponent')).toEqual([d, c])
        expect(ecp.getComponentsOfType(tp.Object3DComponent)).toEqual([d, c])
    })

    test('GetComponentInParent passes over a sibling class on the way up', () => {
        const {ecp, add} = setup()
        const {A, B} = classes
        const parent = add(new Object3D())
        const child = add(new Object3D(), parent)
        ecp.addComponent(child as any, B)
        const a = ecp.addComponent(parent as any, A).component
        expect(tp.EntityComponentPlugin.GetComponentInParent(child as any, A)).toBe(a)
        expect(tp.EntityComponentPlugin.GetComponentsInParent(child as any, A)).toEqual([a])
    })

    test('GetComponentData returns the requested class\'s data, not a base\'s', () => {
        const {ecp, add} = setup()
        const {Base, A} = classes
        const o = add(new Object3D())
        ecp.addComponent(o as any, Base)
        const a = ecp.addComponent(o as any, A).component
        expect(tp.EntityComponentPlugin.GetComponentData(o as any, A)?.id).toBe(a.uuid)
    })

    test('getComponentsOfType(Base) finds the subclasses, and removal takes them out of every type', () => {
        const {ecp, add} = setup()
        const {Base, A, B} = classes
        const o = add(new Object3D())
        const a = ecp.addComponent(o as any, A).component
        const b = ecp.addComponent(o as any, B).component
        expect(ecp.getComponentsOfType(Base)).toEqual([a, b])
        expect(ecp.getComponentsOfType(A)).toEqual([a])
        expect(ecp.getComponentOfType('TestBase')).toBe(a)
        ecp.removeComponent(o as any, a.uuid)
        expect(ecp.getComponentsOfType(Base)).toEqual([b])
        expect(ecp.getComponentsOfType(A)).toEqual([])
    })
})

describe('EntityComponentPlugin.registerComponent with an id that holds another type', () => {
    test('a component saved before its type was added loads as that type once it is (and keeps its state)', () => {
        const {ecp, add} = setup()
        const o = new Object3D()
        o.userData[tp.EntityComponentPlugin.UserDataKey] = {c1: {type: 'TestLate', state: {speed: 3}}}
        const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        add(o)
        // unknown so far: a placeholder keeps its data
        expect(tp.EntityComponentPlugin.GetComponents(o as any, 'TestLate')).toEqual([])
        class Late extends tp.Object3DComponent {static ComponentType = 'TestLate'}
        ecp.addComponentType(Late)
        err.mockRestore()
        warn.mockRestore()
        const late = tp.EntityComponentPlugin.GetComponent(o as any, Late)
        expect(late).toBeInstanceOf(Late)
        expect(late!.uuid).toBe('c1')
        expect(late!.stateRef).toEqual({speed: 3})
        expect(tp.EntityComponentPlugin.GetComponents(o as any, tp.Object3DComponent).length).toBe(1)
    })

    test('registering another type under a component\'s id replaces it and returns the new one', () => {
        const {ecp, add} = setup()
        const {A, B} = classes
        ecp.addComponentType(A)
        ecp.addComponentType(B)
        const o = add(new Object3D())
        const a = ecp.registerComponent(o as any, {type: 'TestA', state: {}}, 'x')
        expect(a).toBeInstanceOf(A)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const b = ecp.registerComponent(o as any, {type: 'TestB', state: {}}, 'x')
        warn.mockRestore()
        expect(b).toBeInstanceOf(B)
        expect(tp.EntityComponentPlugin.GetComponent(o as any, B)).toBe(b)
        expect(tp.EntityComponentPlugin.GetComponent(o as any, A)).toBeNull()
    })
})
