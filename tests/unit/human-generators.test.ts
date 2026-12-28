import {describe, expect, it, vi} from 'vitest'
import {DataUtils, SphereGeometry, Vector3} from 'three'
import {AssetManager} from '../../src'
import {createIrisMaps, eyeGLTFExtension, growHair, IRIS_COLORS} from '../../plugins/human/src'

describe('growHair', () => {
    const sphere = new SphereGeometry(1, 48, 32) as any

    it('grows strands evenly on the surface, with the length asked for', () => {
        const s = growHair(sphere, {count: 4000, length: 0.2, lengthVariation: 0, points: 5, gravity: 0})
        expect(s.counts.length).toBe(4000)
        expect(s.points.length).toBe(4000 * 5 * 3)
        let up = 0
        const a = new Vector3(), b = new Vector3()
        for (let i = 0; i < 4000; i++) {
            const root = a.fromArray(s.points, 15 * i)
            expect(root.length()).toBeGreaterThan(0.98)
            expect(root.length()).toBeLessThanOrEqual(1.0001)
            if (root.y > 0) up++
            let length = 0
            for (let j = 1; j < 5; j++) length += a.fromArray(s.points, 15 * i + 3 * j).distanceTo(b.fromArray(s.points, 15 * i + 3 * j - 3))
            expect(length).toBeCloseTo(0.2, 4)
        }
        expect(Math.abs(up / 4000 - 0.5)).toBeLessThan(0.02)
    })

    it('grows only where it is told to, never into the mesh, and the same for the same seed', () => {
        const options = {count: 3000, length: 0.3, points: 6, gravity: 2, where: (p: Vector3) => p.y > 0.5 ? 1 : 0}
        const s = growHair(sphere, options as any), n = s.counts.length
        expect(Math.abs(n / 3000 - 0.25)).toBeLessThan(0.03) // the share of the sphere above y = 0.5
        const v = new Vector3()
        for (let i = 0; i < n; i++) {
            expect(s.points[18 * i + 1]).toBeGreaterThan(0.5)
            for (let j = 0; j < 6; j++) expect(v.fromArray(s.points, 18 * i + 3 * j).length()).toBeGreaterThan(0.98)
        }
        expect(growHair(sphere, options as any).points).toEqual(s.points)
        expect(growHair(sphere, {...options, seed: 2} as any).points).not.toEqual(s.points)
    })

    it('makes the share of white strands', () => {
        const s = growHair(sphere, {count: 5000, grey: 0.3, pigment: [2, 0.5]}), p = s.pigment as Float32Array
        let white = 0
        for (let i = 0; i < 5000; i++) if (p[2 * i] < 0.05) white++
        expect(Math.abs(white / 5000 - 0.3)).toBeLessThan(0.03)
    })
})

describe('createIrisMaps', () => {
    const mean = (m: any) => {
        const d = m.irisMap.image.data as Uint8Array, s = [0, 0, 0]
        // the outer half, where the fibres have their own colour
        for (let i = d.length / 2; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k] * 8 / d.length
        return s
    }
    it('has the colour asked for, closes around the pupil, and has height in mm', () => {
        const blue = createIrisMaps({...IRIS_COLORS.blue, size: 512}), brown = createIrisMaps({...IRIS_COLORS.brown, size: 512})
        const [r, , b] = mean(blue), [r2, , b2] = mean(brown)
        expect(b).toBeGreaterThan(r)
        expect(r2).toBeGreaterThan(b2)
        const d = blue.irisMap.image.data as unknown as Uint8Array, W = 512, H = 128
        const step = (x1: number, x2: number) => {
            let s = 0
            for (let y = 0; y < H; y++) s += Math.abs(d[4 * (y * W + x1) + 1] - d[4 * (y * W + x2) + 1])
            return s / H
        }
        let inside = 0
        for (let x = 0; x < W - 1; x++) inside = Math.max(inside, step(x, x + 1))
        expect(step(W - 1, 0)).toBeLessThanOrEqual(inside * 1.2)
        const heights = Array.from(blue.irisHeightMap.image.data as unknown as Uint16Array, v => DataUtils.fromHalfFloat(v))
        expect(Math.min(...heights.slice(0, 60000))).toBeGreaterThan(-0.2)
        expect(Math.max(...heights.slice(0, 60000))).toBeLessThan(0.15)
    })
})

describe('saving', () => {
    it('gives the viewer to the import of a glTF extension', () => {
        const register = vi.fn(), load = vi.fn(), viewer = {}
        ;(AssetManager.prototype as any)._loaderCreate.call({viewer, gltfExtensions: [{name: 'x', import: load}]}, {loader: {isGLTFLoader2: true, register}})
        register.mock.calls[0][0]('parser')
        expect(load).toHaveBeenCalledWith('parser', viewer)
    })

    it('writes the settings of an eye, and reads them back', async() => {
        const def: any = {}, w: any = {extensionsUsed: {}}
        eyeGLTFExtension.export(w).writeMaterial({userData: {_eye: {pupil: 2.5, limbus: 0.2, irisColor: '#112233'}}}, def)
        expect(w.extensionsUsed.WEBGI_materials_eye).toBe(true)
        const params: any = {}
        await eyeGLTFExtension.import({json: {materials: [JSON.parse(JSON.stringify(def))]}} as any).extendMaterialParams(0, params)
        expect(params.userData._eye).toMatchObject({pupil: 2.5, limbus: 0.2, irisColor: '#112233', relief: 1})
    })
})
