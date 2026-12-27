/**
 * matrixWorldStatic (three-modded): the scene does not update the world matrices of a static subtree, so setDirty() on
 * an object in it updates that object's own, and leaves the rest of the subtree as it is.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {Mesh, Object3D} from 'three'

let tp: typeof import('threepipe')
const timeout = 60_000
beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

describe('matrixWorldStatic', {timeout}, () => {
    test('the scene skips a static subtree; setDirty() on an object in it updates its world matrix', () => {
        const scene = new Object3D()
        const world = new Object3D()
        world.matrixWorldStatic = true
        const a = new Mesh(), b = new Mesh()
        tp.iObjectCommons.upgradeObject3D.call(a as any)
        tp.iObjectCommons.upgradeObject3D.call(world as any)
        world.add(a, b)
        scene.add(world)
        scene.updateMatrixWorld()
        a.position.x = 5
        b.position.x = 6
        scene.updateMatrixWorld()
        expect(a.matrixWorld.elements[12]).toBe(0) // the scene does not walk it
        ;(a as any).setDirty({change: 'transform'})
        expect(a.matrixWorld.elements[12]).toBe(5)
        expect(b.matrixWorld.elements[12]).toBe(0) // only the changed object
        // the static object itself
        world.position.y = 2
        ;(world as any).setDirty({change: 'transform'})
        expect(b.matrixWorld.elements[13]).toBe(2)
        expect(b.matrixWorld.elements[12]).toBe(6)
    })

    test('outside a static subtree setDirty() leaves the matrices to the scene', () => {
        const scene = new Object3D()
        const a = new Mesh()
        tp.iObjectCommons.upgradeObject3D.call(a as any)
        scene.add(a)
        scene.updateMatrixWorld()
        a.position.x = 5
        ;(a as any).setDirty({change: 'transform'})
        expect(a.matrixWorld.elements[12]).toBe(0)
        scene.updateMatrixWorld()
        expect(a.matrixWorld.elements[12]).toBe(5)
    })
})
