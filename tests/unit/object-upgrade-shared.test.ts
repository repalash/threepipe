/**
 * upgradeObject3D keeps an upgraded object light (T137 in the bug log): the method wrappers are shared by the objects
 * that wrap the same method, the helpers are shared functions called on the object, the material and geometry accessors
 * are shared per prototype accessor, and the uiConfig is built on first read (refreshUi does not build it).
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {BoxGeometry, Mesh, MeshBasicMaterial, Object3D, SphereGeometry} from 'three'

let tp: typeof import('threepipe')
const timeout = 60_000
beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

const upgrade = <T extends Object3D>(o: T) => {
    tp.iObjectCommons.upgradeObject3D.call(o as any)
    return o as T & any
}

describe('upgradeObject3D: shared methods and a lazy uiConfig', {timeout}, () => {
    test('objects share the method wrappers and helpers', () => {
        const a = upgrade(new Mesh(new BoxGeometry(), new MeshBasicMaterial()))
        const b = upgrade(new Mesh(new BoxGeometry(), new MeshBasicMaterial()))
        for (const k of ['dispatchEvent', 'dispose', 'clone', 'copy', 'toJSON', 'add', 'autoScale', 'autoCenter', 'pivotToPoint', 'traverseModels', 'setMaterial', 'setGeometry']) {
            expect(typeof a[k]).toBe('function')
            expect(a[k], k).toBe(b[k])
        }
        // an Object3D wraps the same prototype methods as a Mesh (Mesh does not override them)
        const o = upgrade(new Object3D())
        expect(o.dispatchEvent).toBe(a.dispatchEvent)
        expect(o.add).toBe(a.add)
        // the own descriptors of material and geometry are shared too
        const da = Object.getOwnPropertyDescriptor(a, 'material')!, db = Object.getOwnPropertyDescriptor(b, 'material')!
        expect(da.get).toBe(db.get)
        expect(Object.getOwnPropertyDescriptor(a, 'geometry')!.set).toBe(Object.getOwnPropertyDescriptor(b, 'geometry')!.set)
    })

    test('objects of a class with its own material and geometry accessors share them too, apart from other classes', () => {
        // as troika's Text: accessors on the prototype
        const make = () => class extends Object3D {
            isMesh = true
            m: any = new MeshBasicMaterial()
            g: any = new BoxGeometry()
            get material() { return this.m }
            set material(v) { this.m = v }
            get geometry() { return this.g }
            set geometry(v) { this.g = v }
        }
        const A = make(), B = make()
        const get = (o: any, k: string) => Object.getOwnPropertyDescriptor(o, k)!.get
        const a = upgrade(new A()), a2 = upgrade(new A()), b = upgrade(new B()), sub = upgrade(new class extends A {}())
        const mesh = upgrade(new Mesh(new BoxGeometry(), new MeshBasicMaterial()))
        for (const k of ['geometry', 'currentMaterial']) {
            expect(get(a, k), k).toBe(get(a2, k))
            expect(get(a, k), k).toBe(get(sub, k))
            expect(get(a, k), k).not.toBe(get(b, k))
            expect(get(a, k), k).not.toBe(get(mesh, k))
        }
        const m = new MeshBasicMaterial(), g = new SphereGeometry()
        a.material = m
        a.geometry = g
        expect([a.m, a.material, a.g, a.geometry]).toEqual([m, m, g, g])
        expect(a2.material).not.toBe(m)
        expect(a2.geometry).not.toBe(g)
    })

    test('the shared accessors keep each object its own material and geometry', () => {
        const ga = new BoxGeometry(), gb = new SphereGeometry()
        const ma = new MeshBasicMaterial(), mb = new MeshBasicMaterial()
        const a = upgrade(new Mesh(ga, ma))
        const b = upgrade(new Mesh(gb, mb))
        expect(a.material).toBe(ma)
        expect(b.material).toBe(mb)
        expect(a.geometry).toBe(ga)
        expect(b.geometry).toBe(gb)
        const events: string[] = []
        a.addEventListener('materialChanged', () => events.push('a'))
        b.addEventListener('materialChanged', () => events.push('b'))
        a.material = mb
        expect(a.material).toBe(mb)
        expect(b.material).toBe(mb)
        expect(events).toEqual(['a'])
        b.geometry = ga
        expect(b.geometry).toBe(ga)
        expect(a.geometry).toBe(ga)
        expect(a.materials).toEqual([mb])
    })

    test('the helpers work called on the object, and the wrappers on each object', () => {
        const parent = upgrade(new Object3D())
        const child = upgrade(new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial()))
        child.position.set(5, 0, 0)
        parent.add(child)
        parent.autoCenter(false)
        expect(parent.position.x).toBeCloseTo(-5)
        parent.autoScale(1, true, false)
        expect(parent.scale.x).toBeLessThan(1)
        // bubbling through the shared dispatchEvent goes to this object's parent
        const got: any[] = []
        parent.addEventListener('objectUpdate', (e: any) => got.push(e.object))
        child.setDirty({change: 'test'})
        expect(got).toContain(child)
        // a clone is upgraded with the same shared wrappers, and keeps its own userData
        child.userData.tag = 'x'
        const c = child.clone()
        expect(c.dispatchEvent).toBe(child.dispatchEvent)
        expect(c.userData.tag).toBe('x')
        expect(c.userData).not.toBe(child.userData)
    })

    test('uiConfig is built on first read; refreshUi and setDirty do not build it', () => {
        const a = upgrade(new Mesh(new BoxGeometry(), new MeshBasicMaterial()))
        const lazy = () => {
            const d = Object.getOwnPropertyDescriptor(a, 'uiConfig')
            return !!d && !!d.get
        }
        expect(lazy()).toBe(true)
        a.refreshUi()
        a.setDirty({change: 'x'})
        a.material = new MeshBasicMaterial() // refreshes the UI
        expect(lazy()).toBe(true)
        const ui = a.uiConfig
        expect(ui).toBeTruthy()
        expect(ui.type).toBe('folder')
        expect(Array.isArray(ui.children)).toBe(true)
        expect(lazy()).toBe(false)
        expect(a.uiConfig).toBe(ui) // built once
        // a uiConfig set before it was read
        const b = upgrade(new Object3D())
        const mine = {type: 'folder', label: 'mine'}
        b.uiConfig = mine
        expect(b.uiConfig).toBe(mine)
        // an object with its own uiConfig keeps it
        const c = new Object3D() as any
        c.uiConfig = mine
        upgrade(c)
        expect(c.uiConfig).toBe(mine)
    })
})
