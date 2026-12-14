/**
 * `Box3B.expandByObject(object, precise, ignoreInvisible, ignoreObject)`: `ignoreObject` leaves out an object and its
 * subtree at any depth, not only the object the call starts from. `RootScene.getBounds` uses it to skip widgets.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: any

// a cold import of the package entry can take longer than the default 10 s hook timeout
const timeout = 60_000

beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

/** A unit box at the origin and, two levels down, a far-away box named 'skip' */
function scene() {
    const root = new tp.Object3D()
    root.add(new tp.Mesh(new tp.BoxGeometry(1, 1, 1)))
    const group = new tp.Object3D()
    const far = new tp.Mesh(new tp.BoxGeometry(1, 1, 1))
    far.name = 'skip'
    far.position.set(100, 0, 0)
    group.add(far)
    root.add(group)
    root.updateMatrixWorld(true)
    return root
}
const skip = (o: any) => o.name === 'skip'

describe('Box3B ignoreObject', {timeout}, () => {
    test('a nested object it matches is left out', () => {
        const box = new tp.Box3B().expandByObject(scene(), false, false, skip)
        expect(box.max.x).toBeCloseTo(0.5)
    })
    test('without ignoreObject the nested object counts', () => {
        const box = new tp.Box3B().expandByObject(scene(), false, false)
        expect(box.max.x).toBeCloseTo(100.5)
    })
    test('expandByObjects passes it on too', () => {
        const box = new tp.Box3B().expandByObjects([scene()], false, false, skip)
        expect(box.max.x).toBeCloseTo(0.5)
    })
    test('precise bounds as well', () => {
        const box = new tp.Box3B().expandByObject(scene(), true, false, skip)
        expect(box.max.x).toBeCloseTo(0.5)
    })
})
