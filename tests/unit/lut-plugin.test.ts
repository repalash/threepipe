/**
 * Unit tests for LUTPlugin (Node) - shader defines and the gbuffer flags.
 */
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest'
import {Data3DTexture, Vector4} from 'three'

// Deferred import — threepipe core has circular static-init dependencies that only resolve once the graph is fully loaded.
let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

afterEach(() => {
    vi.restoreAllMocks()
})

const makeLut = (size = 2) => new tp.LUTCubeTextureWrapper({
    texture3D: new Data3DTexture(new Uint8Array(size * size * size * 4), size, size, size),
    size, title: 'test',
} as any)

describe('LUTPlugin', () => {
    it('sets the defines only for slots with a texture', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        const lut = new tp.LUTPlugin(true)
        expect(lut.extraDefines).toMatchObject({USE_LUT: 0, USE_LUT1: 0, USE_LUT2: 0})

        lut.lutMap1 = makeLut(4)
        expect(lut.extraDefines).toMatchObject({USE_LUT: 0, USE_LUT1: 1, USE_LUT2: 0})
        expect(lut.extraUniforms.lut3d1.value).toBe(lut.lutMap1.texture3D)
        expect(lut.extraUniforms.lutSize1.value).toBe(4)

        // not a lut wrapper, the shader must not sample a null texture
        lut.lutMap = {} as any
        expect(lut.extraDefines.USE_LUT).toBe(0)
        expect(lut.extraUniforms.lut3d.value).toBe(null)
        expect(warn).toHaveBeenCalled()

        lut.lutMap1 = undefined
        expect(lut.extraDefines.USE_LUT1).toBe(0)
        expect(lut.extraUniforms.lut3d1.value).toBe(null)
    })

    it('packs the material slot and enable in the gbuffer flags', () => {
        const lut = new tp.LUTPlugin(true)
        const flags = (userData: any) => {
            const data = new Vector4(0, 0, 0, 0)
            lut.updateGBufferFlags(data, {material: {userData}} as any)
            return {slot: data.y & 7, enabled: data.w & 1}
        }
        expect(flags({})).toEqual({slot: 0, enabled: 1})
        expect(flags({[tp.LUTPlugin.PluginType]: {index: 2}})).toEqual({slot: 2, enabled: 1})
        expect(flags({[tp.LUTPlugin.PluginType]: {index: 1, enable: false}})).toEqual({slot: 0, enabled: 0})

        const material: any = {userData: {}}
        lut.setMaterialLUT(material, {slot: 1})
        expect(flags(material.userData)).toEqual({slot: 1, enabled: 1})
        lut.setMaterialLUT(material, {enable: false})
        expect(material.userData[tp.LUTPlugin.PluginType]).toEqual({enable: false, index: 1})
    })

    it('enables and disables all materials, also the ones without settings, and keeps their slot', () => {
        const type = tp.LUTPlugin.PluginType
        const lut = new tp.LUTPlugin(true)
        const materials: any[] = [{userData: {}}, {userData: {[type]: {enable: true, index: 2}}}]
        ;(lut as any)._viewer = {assetManager: {materials: {getAllMaterials: () => materials}}}
        lut.setDirty = () => {}
        const enabled = () => materials.map(material => {
            const data = new Vector4(0, 0, 0, 0)
            lut.updateGBufferFlags(data, {material} as any)
            return data.w & 1
        })
        expect(enabled()).toEqual([1, 1])
        lut.disableOnAll()
        expect(enabled()).toEqual([0, 0])
        lut.enableOnAll()
        expect(enabled()).toEqual([1, 1])
        expect(materials.map(m => m.userData[type].index)).toEqual([0, 2])
    })

    it('reads the settings of the old WebGi editor', () => {
        const lut = new tp.LUTPlugin()
        // as saved by webgi 0.7 to 0.11
        lut.fromJSON({type: 'LUTPlugin1', enabled: true, extension: {enabled: false, lutBackground: false, intensity: 0.4}})
        expect([lut.enabled, lut.lutBackground, lut.intensity]).toEqual([false, false, 0.4])
        lut.fromJSON({type: 'LUTPlugin1', enabled: true, extension: {enabled: true, lutBackground: true, intensity: 1}})
        expect([lut.enabled, lut.lutBackground, lut.intensity]).toEqual([true, true, 1])
    })
})
