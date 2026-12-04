import {afterEach, describe, expect, test, vi} from 'vitest'
import {MeshStandardMaterial, PointsMaterial, RawShaderMaterial} from 'three'
import {MaterialManager} from 'threepipe'

// MaterialManager.convertToIMaterial (what a loaded file's materials go through): a three.js material with a threepipe
// class becomes that class; one with no threepipe class (points, raw shaders) is upgraded in place, as before, but
// without the 'No material template found' error and the 'Failed to convert' warning.

describe('MaterialManager.convertToIMaterial', () => {
    afterEach(() => vi.restoreAllMocks())

    test('a material with a threepipe class becomes that class', () => {
        const manager = new MaterialManager()
        const source = new MeshStandardMaterial({color: 0xff0000})
        const mat = manager.convertToIMaterial(source)!
        expect(mat).not.toBe(source)
        expect(mat.assetType).toBe('material')
        expect((mat as any).color.getHex()).toBe(0xff0000)
    })

    test('raw shader materials are upgraded in place, points become PointsMaterial2, with no error or warning', () => {
        const manager = new MaterialManager()
        const error = vi.spyOn(console, 'error')
        const warn = vi.spyOn(console, 'warn')
        const raw = new RawShaderMaterial()
        const rawMat = manager.convertToIMaterial(raw)!
        expect(rawMat).toBe(raw)
        expect(rawMat.assetType).toBe('material')
        const points = manager.convertToIMaterial(new PointsMaterial({size: 3}))! as any
        expect(points.isPointsMaterial2).toBe(true)
        expect(points.size).toBe(3)
        expect(points.sizeMode).toBe('attenuated') // keeps three.js' sizeAttenuation
        expect(error).not.toHaveBeenCalled()
        expect(warn).not.toHaveBeenCalled()
    })

    test('an explicit template that does not exist still reports it', () => {
        const manager = new MaterialManager()
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const source = new PointsMaterial()
        expect(manager.convertToIMaterial(source, {materialTemplate: 'nope'})).toBe(source)
        expect(error).toHaveBeenCalledWith('No material template found for type', 'nope')
    })
})
