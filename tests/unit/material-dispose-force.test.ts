/**
 * Regression for #213: dispose(force) must be forwarded so that
 * userData.disposeOnIdle = false is honored (e.g. ShadowMapBaker ground shadow
 * bakes would otherwise dispose + recompile every frame).
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'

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