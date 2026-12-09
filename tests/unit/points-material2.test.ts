/**
 * PointsMaterial2: defaults, defines, the conversion of three.js PointsMaterial, copies and serialization (Node).
 */
import {beforeAll, describe, expect, it} from 'vitest'
import {PointsMaterial} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

describe('PointsMaterial2', () => {
    it('defaults: world size, circles, 2-50 px', () => {
        const m = new tp.PointsMaterial2()
        expect(m.sizeMode).toBe('world')
        expect(m.shape).toBe('circle')
        expect(m.minPixelSize).toBe(2)
        expect(m.maxPixelSize).toBe(50)
        expect(m.defines!.POINTS_SIZE_MODE).toBe(1)
        expect(m.defines!.POINTS_SHAPE).toBe(1)
    })

    it('sets the defines and asks for a new program when the mode or the shape changes', () => {
        const m = new tp.PointsMaterial2()
        const v = m.version
        m.sizeMode = 'pixels'
        expect(m.defines!.POINTS_SIZE_MODE).toBe(0)
        m.shape = 'square'
        expect(m.defines!.POINTS_SHAPE).toBe(0)
        expect(m.version).toBeGreaterThan(v)
        m.sizeMode = 'attenuated'
        expect(m.defines!.POINTS_SIZE_MODE).toBe(2)
    })

    it('a three.js PointsMaterial keeps its size and square points', () => {
        const attenuated = new tp.PointsMaterial2().setValues(new PointsMaterial({size: 0.01, sizeAttenuation: true}))
        expect(attenuated.sizeMode).toBe('attenuated')
        expect(attenuated.shape).toBe('square')
        expect(attenuated.size).toBe(0.01)
        const pixels = new tp.PointsMaterial2().setValues(new PointsMaterial({size: 3, sizeAttenuation: false}))
        expect(pixels.sizeMode).toBe('pixels')
    })

    it('its own parameters with sizeAttenuation set the mode and keep the shape', () => {
        const m = new tp.PointsMaterial2({size: 4, sizeAttenuation: false})
        expect(m.sizeMode).toBe('pixels')
        expect(m.shape).toBe('circle')
    })

    it('a material saved by three.js (toJSON) keeps its size and square points', () => {
        const json = new PointsMaterial({size: 0.02}).toJSON()
        const m = new tp.PointsMaterial2().setValues(json)
        expect([m.sizeMode, m.shape, m.size]).toEqual(['attenuated', 'square', 0.02])
    })

    it('the material manager converts a three.js PointsMaterial into it', () => {
        const manager = new tp.MaterialManager()
        const m = manager.convertToIMaterial(new PointsMaterial({size: 2, sizeAttenuation: false, color: 0xff0000})) as any
        expect(m.isPointsMaterial2).toBe(true)
        expect(m.sizeMode).toBe('pixels')
        expect(m.size).toBe(2)
        expect(m.color.getHex()).toBe(0xff0000)
    })

    it('clone keeps the settings, without sharing the defines or the uniforms', () => {
        const m = new tp.PointsMaterial2({size: 0.5, sizeMode: 'pixels', shape: 'square', minPixelSize: 1, maxPixelSize: 9})
        const c = m.clone()
        expect([c.size, c.sizeMode, c.shape, c.minPixelSize, c.maxPixelSize]).toEqual([0.5, 'pixels', 'square', 1, 9])
        c.sizeMode = 'world'
        c.maxPixelSize = 20
        expect(m.sizeMode).toBe('pixels')
        expect(m.maxPixelSize).toBe(9)
    })

    it('serializes and deserializes its settings', () => {
        const m = new tp.PointsMaterial2({size: 0.25, sizeMode: 'attenuated', shape: 'square', minPixelSize: 3, maxPixelSize: 30})
        const json = tp.ThreeSerialization.Serialize(m)
        const back = new tp.PointsMaterial2()
        back.fromJSON(json, undefined, true)
        expect([back.size, back.sizeMode, back.shape, back.minPixelSize, back.maxPixelSize]).toEqual([0.25, 'attenuated', 'square', 3, 30])
    })
})

describe('PointsMaterial2.sizeAttenuation follows sizeMode', () => {
    it('false is pixels (GLTFLoader: glTF points are 1 px), true keeps world, and turns pixels into attenuated', () => {
        const m = new tp.PointsMaterial2()
        expect(m.sizeAttenuation).toBe(true)
        m.sizeAttenuation = false
        expect(m.sizeMode).toBe('pixels')
        m.sizeAttenuation = true
        expect(m.sizeMode).toBe('attenuated')
        const w = new tp.PointsMaterial2()
        w.sizeAttenuation = true
        expect(w.sizeMode).toBe('world')
    })
})

describe('the GBuffer material of Points', () => {
    it('Points get one, with their size mode and shape, and a new program when they change', async() => {
        const {BufferGeometry, Float32BufferAttribute} = await import('three')
        const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3))
        const material = new tp.PointsMaterial2({sizeMode: 'world', shape: 'circle'})
        const points = new tp.Points(geometry, material) as any
        tp.iObjectCommons.upgradeObject3D.call(points)
        const gbuffer = points.customGBufferMaterial
        expect(gbuffer?.isGBufferMaterial).toBe(true)
        expect(points.customGBufferMaterial).toBe(gbuffer) // made once
        const key = gbuffer.customProgramCacheKey()
        expect(key).toContain('"POINTS_SIZE_MODE":1')
        expect(key).toContain('"POINTS_SHAPE":1')
        expect(key).toContain('"POINTS_FACING_NORMAL":1') // no normal attribute: facing the camera
        expect(key).not.toContain('POINTS_NO_OBJECT_SCALE')
        material.sizeMode = 'pixels'
        expect(gbuffer.customProgramCacheKey()).not.toBe(key)
    })
})

describe('pointsDefinesOf', () => {
    it('a plain three.js PointsMaterial gets the size of three.js: attenuated or pixels, square, no object scale', async() => {
        const {pointsDefinesOf} = await import('../../src/utils/points-material')
        expect(pointsDefinesOf(new PointsMaterial())).toEqual({POINTS_SIZE_MODE: 2, POINTS_SHAPE: 0, POINTS_NO_OBJECT_SCALE: 1})
        expect(pointsDefinesOf(new PointsMaterial({sizeAttenuation: false}))).toEqual({POINTS_SIZE_MODE: 0, POINTS_SHAPE: 0, POINTS_NO_OBJECT_SCALE: 1})
        expect(pointsDefinesOf(new tp.PointsMaterial2({shape: 'square'}))).toEqual({POINTS_SIZE_MODE: 1, POINTS_SHAPE: 0})
    })
})
