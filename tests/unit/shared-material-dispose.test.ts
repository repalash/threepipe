// Disposing a mesh frees its material and geometry only when no other mesh uses them. Freed too early, the shader of a shared
// material is compiled again for the meshes that are left, and the next frame waits for it.
import {beforeEach, describe, expect, test, vi} from 'vitest'
import {BoxGeometry, Group2, Mesh2, Object3DManager, PhysicalMaterial, type IObject3D} from 'threepipe'

let manager: Object3DManager, material: any, geometry: any, freedMaterial: ReturnType<typeof vi.fn>, freedGeometry: ReturnType<typeof vi.fn>
beforeEach(() => {
    manager = new Object3DManager()
    material = new PhysicalMaterial()
    geometry = new BoxGeometry()
    material.addEventListener('dispose', freedMaterial = vi.fn())
    geometry.addEventListener('dispose', freedGeometry = vi.fn())
})
const mesh = (register = true) => {
    const m = new Mesh2(geometry, material) as unknown as IObject3D
    if (register) manager.registerObject(m)
    return m
}
const freed = () => [freedMaterial.mock.calls.length > 0, freedGeometry.mock.calls.length > 0]

describe('the material and the geometry of a mesh that is disposed', () => {
    test('stay while another mesh uses them', () => {
        const a = mesh()
        mesh()
        a.dispose()
        expect(freed()).toEqual([false, false])
        manager.unregisterObject(a) // (as the scene does when it is removed)
        expect(freed()).toEqual([false, false])
    })

    test('are freed with the last mesh, removed one by one', () => {
        const a = mesh(), b = mesh()
        manager.unregisterObject(a)
        a.dispose()
        expect(freed()).toEqual([false, false])
        manager.unregisterObject(b)
        b.dispose()
        expect(freed()).toEqual([true, true])
    })

    test('are freed when all of their meshes are disposed in place (dispose(false), nothing removed)', () => {
        const root = new Group2() as unknown as IObject3D
        root.add(mesh() as any, mesh() as any, mesh() as any)
        root.dispose!(false)
        expect(root.children.length).toBe(3)
        expect(freed()).toEqual([true, true])
    })

    test('stay when a mesh that was disposed is used again', () => {
        const a = mesh(), b = mesh()
        manager.unregisterObject(a)
        a.dispose()
        manager.registerObject(a) // (as when it is added to the scene again)
        b.dispose()
        expect(freed()).toEqual([false, false])
    })

    test('are freed for a mesh that was never in a scene', () => {
        mesh(false).dispose()
        expect(freed()).toEqual([true, true])
    })

    test('each on its own: a mesh with its own geometry frees that, and leaves the shared material', () => {
        const own = new BoxGeometry(), freedOwn = vi.fn(), a = new Mesh2(own as any, material) as unknown as IObject3D
        own.addEventListener('dispose', freedOwn)
        manager.registerObject(a)
        mesh()
        a.dispose()
        expect(freedOwn).toHaveBeenCalled()
        expect(freed()).toEqual([false, false])
    })

    test('many meshes disposed in place take a time that grows with their number, not its square', () => {
        const count = (n: number) => {
            const shared = new PhysicalMaterial() as any, root = new Group2() as unknown as IObject3D, freedShared = vi.fn()
            shared.addEventListener('dispose', freedShared)
            for (let i = 0; i < n; i++) {
                const m = new Mesh2(new BoxGeometry() as any, shared) as unknown as IObject3D
                manager.registerObject(m)
                root.add(m as any)
            }
            // the meshes looked at
            let steps = 0
            const users = shared.appliedMeshes, iterate = users[Symbol.iterator].bind(users)
            users[Symbol.iterator] = function* () { for (const m of iterate()) { steps++; yield m } }
            root.dispose!(false)
            expect(freedShared).toHaveBeenCalled()
            return steps
        }
        expect(count(400)).toBeLessThan(1300)
    })
})
