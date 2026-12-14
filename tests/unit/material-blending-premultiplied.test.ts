/**
 * MultiplyBlending and SubtractiveBlending need premultipliedAlpha since three.js r178 (WebGLState logs an error and
 * keeps the last blend function without it). A threepipe material reads premultipliedAlpha on while its blending is
 * one of them, in any order of setting (code, the UI, copy, setValues, a loaded material), and the value set otherwise:
 * changing the blending back restores it, and it is the value saved and copied.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {
    AdditiveBlending,
    CustomBlending,
    MeshStandardMaterial,
    MultiplyBlending,
    NoBlending,
    NormalBlending,
    SubtractiveBlending,
} from 'three'

let tp: typeof import('threepipe')
// a cold import of the package entry can take longer than the default 10 s hook timeout
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

describe('premultipliedAlpha with Multiply and Subtractive blending', () => {
    test('setting the blending turns premultipliedAlpha on and recompiles; the value set comes back with another mode', () => {
        for (const blending of [MultiplyBlending, SubtractiveBlending]) {
            const m = new tp.PhysicalMaterial()
            expect(m.premultipliedAlpha).toBe(false)
            let version = m.version
            m.blending = blending
            expect(m.premultipliedAlpha).toBe(true)
            expect(m.version).toBeGreaterThan(version)
            m.premultipliedAlpha = false
            expect(m.premultipliedAlpha).toBe(true)
            // another mode (or undo of the change) reads the value set again, and recompiles
            version = m.version
            m.blending = NormalBlending
            expect(m.premultipliedAlpha).toBe(false)
            expect(m.version).toBeGreaterThan(version)
            m.blending = blending
            m.blending = CustomBlending
            expect(m.premultipliedAlpha).toBe(false)
            m.blending = blending
            m.blending = NoBlending
            expect(m.premultipliedAlpha).toBe(false)
            // a value set on is kept, before or while the blending forces it
            m.premultipliedAlpha = true
            m.blending = NormalBlending
            expect(m.premultipliedAlpha).toBe(true)
            m.blending = blending
            m.premultipliedAlpha = false
            m.premultipliedAlpha = true
            m.blending = NormalBlending
            expect(m.premultipliedAlpha).toBe(true)
            m.premultipliedAlpha = false
            expect(m.premultipliedAlpha).toBe(false)
        }
    })

    test('toJSON, the glTF extras and copy take the value set, not the forced one', async() => {
        const m = new tp.PhysicalMaterial({blending: MultiplyBlending})
        expect(m.premultipliedAlpha).toBe(true)
        expect(tp.iMaterialCommons.userPremultipliedAlpha(m)).toBe(false)
        expect(m.toJSON().premultipliedAlpha).toBe(undefined)
        expect(tp.ThreeSerialization.Serialize(m).premultipliedAlpha).toBe(undefined)
        const loaded = new tp.PhysicalMaterial().fromJSON(m.toJSON(), undefined, true)!
        expect(loaded.premultipliedAlpha).toBe(true)
        loaded.blending = NormalBlending
        expect(loaded.premultipliedAlpha).toBe(false)
        const extras = async(material: any) => {
            const matDef: any = {}
            await tp.GLTFMaterialExtrasExtension.Export({extensionsUsed: {}, options: {}} as any).writeMaterialAsync!(material, matDef)
            return matDef.extensions[tp.GLTFMaterialExtrasExtension.WebGiMaterialExtrasExtension]
        }
        expect((await extras(m)).premultipliedAlpha).toBe(undefined)
        const copied = new tp.PhysicalMaterial().copy(m)
        expect(copied.premultipliedAlpha).toBe(true)
        copied.blending = NormalBlending
        expect(copied.premultipliedAlpha).toBe(false)
        const cloned = m.clone()
        cloned.blending = NormalBlending
        expect(cloned.premultipliedAlpha).toBe(false)
        // set on by the user: saved, copied and kept
        m.premultipliedAlpha = true
        expect(tp.iMaterialCommons.userPremultipliedAlpha(m)).toBe(true)
        expect(m.toJSON().premultipliedAlpha).toBe(true)
        expect((await extras(m)).premultipliedAlpha).toBe(true)
        const loaded2 = new tp.PhysicalMaterial().fromJSON(m.toJSON(), undefined, true)!
        loaded2.blending = NormalBlending
        expect(loaded2.premultipliedAlpha).toBe(true)
        const copied2 = new tp.PhysicalMaterial().copy(m)
        copied2.blending = NormalBlending
        expect(copied2.premultipliedAlpha).toBe(true)
    })

    test('the other modes do not change it', () => {
        const m = new tp.UnlitMaterial()
        m.blending = AdditiveBlending
        expect(m.premultipliedAlpha).toBe(false)
    })

    test('constructor parameters, setValues, copy and a loaded material', () => {
        expect(new tp.PhysicalMaterial({blending: MultiplyBlending}).premultipliedAlpha).toBe(true)
        const a = new tp.PhysicalMaterial()
        a.setValues({blending: SubtractiveBlending, premultipliedAlpha: false})
        expect(a.premultipliedAlpha).toBe(true)
        // copy() sets blending before premultipliedAlpha; a three.js material that has Multiply without it
        const source = new MeshStandardMaterial({blending: MultiplyBlending})
        source.premultipliedAlpha = false
        const b = new tp.PhysicalMaterial().copy(source as any)
        expect(b.blending).toBe(MultiplyBlending)
        expect(b.premultipliedAlpha).toBe(true)
        // saved with Multiply and without premultipliedAlpha (as before three.js r178, and as the value set is saved)
        const json = new tp.PhysicalMaterial({blending: MultiplyBlending}).toJSON()
        expect(json.premultipliedAlpha).toBe(undefined)
        const c = new tp.PhysicalMaterial().fromJSON(json, undefined, true) // as the material manager loads it
        expect(c?.blending).toBe(MultiplyBlending)
        expect(c?.premultipliedAlpha).toBe(true)
    })
})
