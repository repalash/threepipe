/**
 * Regression for #213: dispose(force) must be forwarded so that
 * userData.disposeOnIdle = false is honored (e.g. ShadowMapBaker ground shadow
 * bakes would otherwise dispose + recompile every frame).
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {MeshStandardMaterial} from 'three'

let tp: typeof import('threepipe')
let FSShadowMaterial: typeof import('../../plugins/webgi-plugins/src/utils/FSShadowMaterial').FSShadowMaterial

beforeAll(async() => {
    tp = await import('threepipe')
    ;({FSShadowMaterial} = await import('../../plugins/webgi-plugins/src/utils/FSShadowMaterial'))
})

function makeCases() {
    return [
        ['PhysicalMaterial', () => new tp.PhysicalMaterial()],
        ['UnlitMaterial', () => new tp.UnlitMaterial()],
        ['LegacyPhongMaterial', () => new tp.LegacyPhongMaterial()],
        ['ShaderMaterial2', () => new tp.ShaderMaterial2({})],
        ['LineMaterial2', () => new tp.LineMaterial2()],
        ['UnlitLineMaterial', () => new tp.UnlitLineMaterial()],
        ['ObjectShaderMaterial', () => new tp.ObjectShaderMaterial()],
        ['FSShadowMaterial', () => new FSShadowMaterial()],
    ] as const
}

describe('material dispose(force) / disposeOnIdle (#213)', () => {
    test('dispose(false) is a no-op when userData.disposeOnIdle === false', () => {
        for (const [name, make] of makeCases()) {
            const mat: any = make()
            mat.userData.disposeOnIdle = false
            const onDispose = vi.fn()
            mat.addEventListener('dispose', onDispose)

            mat.dispose(false)

            expect(onDispose, `${name}: dispose(false) should not dispatch dispose`).not.toHaveBeenCalled()
        }
    })

    test('dispose() and dispose(true) still dispose when userData.disposeOnIdle === false', () => {
        for (const [name, make] of makeCases()) {
            const matDefault: any = make()
            matDefault.userData.disposeOnIdle = false
            const onDefault = vi.fn()
            matDefault.addEventListener('dispose', onDefault)
            matDefault.dispose()
            expect(onDefault, `${name}: dispose() should dispatch dispose`).toHaveBeenCalledTimes(1)

            const matForce: any = make()
            matForce.userData.disposeOnIdle = false
            const onForce = vi.fn()
            matForce.addEventListener('dispose', onForce)
            matForce.dispose(true)
            expect(onForce, `${name}: dispose(true) should dispatch dispose`).toHaveBeenCalledTimes(1)
        }
    })

    test('dispose(false) disposes when disposeOnIdle is not false (default)', () => {
        for (const [name, make] of makeCases()) {
            const mat: any = make()
            // default: disposeOnIdle is undefined / not false
            const onDispose = vi.fn()
            mat.addEventListener('dispose', onDispose)

            mat.dispose(false)

            expect(onDispose, `${name}: dispose(false) should dispatch dispose by default`).toHaveBeenCalledTimes(1)
        }
    })
})

describe('dispose is set by iMaterialCommons.upgradeMaterial', () => {
    /** a class that frees more, in its own dispose (as GaussianSplatMaterialRaw) */
    function subclass() {
        const calls: any[] = []
        class Freeing extends tp.PhysicalMaterial {
            dispose(force = true) {
                calls.push(force)
                super.dispose(force)
            }
        }
        return {mat: new Freeing(), calls}
    }

    test('no material class has a dispose of its own: all use the same check', () => {
        for (const [name, make] of makeCases()) {
            if (name === 'FSShadowMaterial') continue // not upgraded
            const mat: any = make()
            expect(Object.prototype.hasOwnProperty.call(mat.constructor.prototype, 'dispose'), name).toBe(false)
            expect(Object.prototype.hasOwnProperty.call(mat, 'dispose'), name).toBe(true)
        }
    })

    test('a subclass that overrides dispose: its cleanup runs once, with force, and not for a material that is kept', () => {
        const {mat, calls} = subclass()
        const onDispose = vi.fn()
        mat.addEventListener('dispose', onDispose)
        mat.userData.disposeOnIdle = false
        mat.dispose(false)
        expect(calls).toEqual([])
        mat.dispose()
        expect(calls).toEqual([true])
        expect(onDispose).toHaveBeenCalledTimes(1)
        mat.userData.disposeOnIdle = true
        mat.dispose(false)
        expect(calls).toEqual([true, false])
        expect(onDispose).toHaveBeenCalledTimes(2)
    })

    test('a three.js material that is upgraded is checked too, once also when upgraded again', () => {
        const mat: any = new MeshStandardMaterial()
        tp.iMaterialCommons.upgradeMaterial.call(mat)
        const dispose = mat.dispose
        tp.iMaterialCommons.upgradeMaterial.call(mat)
        expect(mat.dispose).toBe(dispose)
        const onDispose = vi.fn()
        mat.addEventListener('dispose', onDispose)
        mat.userData.disposeOnIdle = false
        mat.dispose(false)
        expect(onDispose).not.toHaveBeenCalled()
        mat.dispose()
        expect(onDispose).toHaveBeenCalledTimes(1)
    })

    test('a clone has its own check, and its own flag', () => {
        const {mat, calls} = subclass()
        mat.userData.disposeOnIdle = false
        const clone = mat.clone()
        clone.userData.disposeOnIdle = true
        clone.dispose(false)
        expect(calls).toEqual([false])
        mat.dispose(false)
        expect(calls).toEqual([false])
    })

    test('a material taken off a mesh and put back, as in a shadow bake, is kept with the flag', () => {
        for (const keep of [true, false]) {
            const manager = new tp.Object3DManager()
            const root = new tp.Scene() as any
            manager.setRoot(root)
            const ground: any = new tp.PhysicalMaterial(), bake: any = new FSShadowMaterial()
            const mesh = new tp.Mesh2(new tp.BoxGeometry() as any, ground)
            const onDispose = vi.fn()
            for (const m of [ground, bake]) {
                if (keep) m.userData.disposeOnIdle = false
                m.addEventListener('dispose', onDispose)
            }
            root.add(mesh)
            manager.registerObject(mesh as any)
            for (let i = 0; i < 3; i++) {
                (mesh as any).material = bake
                ;(mesh as any).material = ground
            }
            expect(onDispose, `disposeOnIdle ${!keep}`).toHaveBeenCalledTimes(keep ? 0 : 6)
        }
    })
})
