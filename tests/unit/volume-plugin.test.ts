import {describe, expect, test} from 'vitest'
import {DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, NearestFilter, RGBAFormat, UnsignedByteType} from 'three'
import {NRRDLoader} from 'three/examples/jsm/loaders/NRRDLoader.js'
import {TransferFunction} from '../../plugins/volume/src/TransferFunction'
import {VolumeData} from '../../plugins/volume/src/VolumeData'
import {VolumeMaterial} from '../../plugins/volume/src/VolumeMaterial'
import {VolumeObject} from '../../plugins/volume/src/VolumeObject'
import {colorMaps, volumePresets, volViewPresets} from '../../plugins/volume/src/library'
import {DerivedField, DerivedFieldPass} from '../../plugins/volume/src/derived/DerivedField'
import {GradientField} from '../../plugins/volume/src/derived/GradientField'
import {MinMaxBlocks} from '../../plugins/volume/src/derived/MinMaxBlocks'
import {EmptySpaceMap} from '../../plugins/volume/src/derived/EmptySpaceMap'
import {VolumePlugin} from '../../plugins/volume/src/VolumePlugin'

describe('TransferFunction', () => {
    test('interpolates between points and clamps outside them', () => {
        const tf = new TransferFunction([[0.25, 0, 0, 0], [0.75, 1, 0.5, 0]], [[0, 0], [1, 1]])
        expect(tf.evaluate(0)).toEqual([0, 0, 0, 0])
        expect(tf.evaluate(0.5)).toEqual([0.5, 0.25, 0, 0.5])
        expect(tf.evaluate(1)).toEqual([1, 0.5, 0, 1])
    })

    test('bakes into an RGBA byte array', () => {
        const tf = new TransferFunction([[0, 0, 0, 0], [1, 1, 1, 1]], [[0, 0], [1, 1]])
        const data = new Uint8Array(3 * 4)
        tf.bake(data)
        expect(Array.from(data)).toEqual([0, 0, 0, 0, 128, 128, 128, 128, 255, 255, 255, 255])
    })

    test('sorts unsorted points', () => {
        const tf = new TransferFunction([[1, 1, 1, 1], [0, 0, 0, 0]], [[1, 1], [0, 0]])
        expect(tf.evaluate(0.5)).toEqual([0.5, 0.5, 0.5, 0.5])
    })

    test('an absolute preset is normalized to 0..1 and returns its range in data units', () => {
        const tf = new TransferFunction()
        const range = tf.setPreset(volumePresets['CT-Bone'])
        expect(range).toEqual([-3024, 3071])
        expect(tf.colorPoints[0][0]).toBe(0)
        expect(tf.colorPoints.at(-1)![0]).toBe(1)
        // -16.4458 HU in the preset is where opacity starts to rise
        expect(tf.opacityPoints[1][0]).toBeCloseTo((-16.4458 + 3024) / 6095, 6)
        expect(tf.name).toBe('CT-Bone')
    })

    test('a relative preset returns no range', () => {
        const tf = new TransferFunction()
        expect(tf.setPreset(volumePresets['colormap:viridis'])).toBeUndefined()
    })

    test('texture is re-baked when points change', () => {
        const tf = new TransferFunction([[0, 0, 0, 0], [1, 0, 0, 0]], [[0, 1], [1, 1]])
        const tex = tf.texture
        const data = tex.image.data as Uint8Array
        expect(data[0]).toBe(0)
        tf.colorPoints = [[0, 1, 1, 1], [1, 1, 1, 1]]
        tf.setDirty()
        expect(data[0]).toBe(255)
        expect(tf.texture).toBe(tex)
        tf.dispose()
    })
})

describe('library', () => {
    test('has the VolView presets and one preset per colour map', () => {
        expect(volViewPresets.length).toBe(30)
        for (const name of Object.keys(colorMaps)) expect(volumePresets['colormap:' + name]).toBeDefined()
    })

    test('every preset has sorted points with values in 0..1', () => {
        for (const p of Object.values(volumePresets)) {
            for (const list of [p.colors, p.opacities]) {
                expect(list.length).toBeGreaterThan(0)
                for (let i = 0; i < list.length; i++) {
                    if (i > 0) expect(list[i][0]).toBeGreaterThanOrEqual(list[i - 1][0])
                    for (const v of list[i].slice(1)) {
                        expect(v).toBeGreaterThanOrEqual(0)
                        expect(v).toBeLessThanOrEqual(1)
                    }
                }
            }
        }
    })
})

describe('VolumeData', () => {
    test('8-bit data is uploaded as it is, R8', () => {
        const d = new VolumeData({data: new Uint8Array([0, 64, 128, 255, 1, 2, 3, 4]), size: [2, 2, 2]})
        expect(d.resolvedGpuFormat).toBe('r8')
        expect(d.texture.type).toBe(UnsignedByteType)
        expect(d.texture.image.data).toBe(d.data)
        expect(d.textureRange).toEqual([0, 255])
        expect(d.valueRange).toEqual([0, 255])
        expect(d.gpuBytes).toBe(8)
    })

    test('16-bit data is normalized over its value range into half floats', () => {
        const d = new VolumeData({data: new Int16Array([-1000, 0, 1000, 3000]), size: [4, 1, 1], spacing: [0.5, 0.5, 2]})
        expect(d.resolvedGpuFormat).toBe('r16f')
        expect(d.texture.type).toBe(HalfFloatType)
        expect(d.textureRange).toEqual([-1000, 3000])
        const out = Array.from(d.texture.image.data as Uint16Array).map(h => DataUtils.fromHalfFloat(h))
        expect(out[0]).toBe(0)
        expect(out[1]).toBeCloseTo(0.25, 3)
        expect(out[2]).toBeCloseTo(0.5, 3)
        expect(out[3]).toBe(1)
        expect(d.physicalSize).toEqual([2, 0.5, 2])
        expect(d.fieldDataType).toBe('short')
    })

    test('r32f keeps float precision', () => {
        const d = new VolumeData({data: new Float32Array([0, 0.1234567, 1, 2]), size: [4, 1, 1], gpuFormat: 'r32f'})
        expect(d.texture.type).toBe(FloatType)
        expect((d.texture.image.data as Float32Array)[1]).toBeCloseTo(0.1234567 / 2, 7)
    })

    test('a given value range is kept and clamps the stored values', () => {
        const d = new VolumeData({data: new Float32Array([-5, 0, 5, 10]), size: [4, 1, 1], valueRange: [0, 5]})
        const out = Array.from(d.texture.image.data as Uint16Array).map(h => DataUtils.fromHalfFloat(h))
        expect(out).toEqual([0, 0, 1, 1])
    })

    test('setDirty rebuilds the texture on next use', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const t = d.texture
        d.setDirty()
        expect(d.texture).not.toBe(t)
    })

    test('rejects data that is smaller than its size', () => {
        expect(() => new VolumeData({data: new Uint8Array(7), size: [2, 2, 2]})).toThrow()
    })

    test('wraps the result of the three.js NRRDLoader', () => {
        // a 2 x 2 x 2 NRRD with raw 16-bit data and 0.5 mm voxels
        const header = [
            'NRRD0004',
            'type: short',
            'dimension: 3',
            'space: left-posterior-superior',
            'sizes: 2 2 2',
            'space directions: (0.5,0,0) (0,0.5,0) (0,0,0.5)',
            'kinds: domain domain domain',
            'endian: little',
            'encoding: raw',
            'space origin: (0,0,0)',
            'space units: "mm" "mm" "mm"',
            '',
            '',
        ].join('\n')
        const values = new Int16Array([-100, 0, 100, 200, 300, 400, 500, 1000])
        const bytes = new Uint8Array(header.length + values.byteLength)
        bytes.set(new TextEncoder().encode(header), 0)
        bytes.set(new Uint8Array(values.buffer), header.length)
        const volume = new NRRDLoader().parse(bytes.buffer as any)
        const d = VolumeData.fromVolume(volume)
        expect(d.size).toEqual([2, 2, 2])
        expect(d.spacing).toEqual([0.5, 0.5, 0.5])
        expect(d.units).toBe('mm')
        expect(d.valueRange).toEqual([-100, 1000])
        expect(Array.from(d.data as Int16Array)).toEqual(Array.from(values))
        expect(d.physicalSize).toEqual([1, 1, 1])
    })
})

describe('VolumeData texture budget', () => {
    test('a field over maxGpuBytes is downsampled, halving the finest axis first', () => {
        const d = new VolumeData({data: new Float32Array(64 ** 3), size: [64, 64, 64], maxGpuBytes: 64 ** 3 * 2 / 8})
        expect(d.textureSize).toEqual([32, 32, 32])
        expect(d.downsampled).toBe(true)
        expect(d.gpuBytes).toBe(32 ** 3 * 2)
        // thick slices along z: x and y are halved before z
        const a = new VolumeData({data: new Float32Array(64 ** 3), size: [64, 64, 64], spacing: [1, 1, 4], maxGpuBytes: 64 ** 3 * 2 / 4})
        expect(a.textureSize).toEqual([32, 32, 64])
    })

    test('a field over the texture size limit is downsampled along that axis', () => {
        const prev = VolumeData.maxTextureSize
        VolumeData.maxTextureSize = 32
        try {
            const d = new VolumeData({data: new Uint8Array(100 * 10 * 10), size: [100, 10, 10]})
            expect(d.textureSize).toEqual([25, 10, 10])
            expect(d.texture.image.width).toBe(25)
        } finally {
            VolumeData.maxTextureSize = prev
        }
    })

    test('each texel averages the voxels it covers in the box', () => {
        // 5 voxels into 3 texels: voxels 0 | 1 2 | 3 4
        const d = new VolumeData({data: new Uint8Array([10, 20, 40, 60, 100]), size: [5, 1, 1], maxGpuBytes: 3})
        expect(d.textureSize).toEqual([3, 1, 1])
        expect(Array.from(d.texture.image.data as Uint8Array)).toEqual([10, 30, 80])
        const f = new VolumeData({data: new Float32Array([0, 1, 2, 3]), size: [4, 1, 1], maxGpuBytes: 4, gpuFormat: 'r16f'})
        expect(f.textureSize).toEqual([2, 1, 1])
        const out = Array.from(f.texture.image.data as Uint16Array).map(h => DataUtils.fromHalfFloat(h))
        expect(out[0]).toBeCloseTo(0.5 / 3, 3)
        expect(out[1]).toBeCloseTo(2.5 / 3, 3)
    })
})

describe('DerivedField', () => {
    class TestField extends DerivedField {
        runs: [number, number][] = []
        target = {width: 4, height: 4, depth: 10} as any
        get size(): [number, number, number] {return [4, 4, 10]}
        get texture() {return undefined}
        get gpuBytes() {return 0}
        protected _createPasses(): DerivedFieldPass[] {
            const kernel = {run: (_r: any, _t: any, from: number, to: number) => this.runs.push([from, to])} as any
            return [{kernel, target: this.target, cost: 1}]
        }
    }

    test('is built a few layers per call within the budget', () => {
        const f = new TestField()
        // one layer is 16 reads
        expect(f.update(null as any, 40)).toBe(32)
        expect(f.ready).toBe(false)
        while (!f.ready) f.update(null as any, 40)
        expect(f.runs).toEqual([[0, 2], [2, 4], [4, 6], [6, 8], [8, 10]])
        expect(f.version).toBe(1)
        expect(f.update(null as any, 40)).toBe(0)
        f.invalidate()
        expect(f.ready).toBe(false)
        f.update(null as any)
        expect(f.ready).toBe(true)
        expect(f.runs.at(-1)).toEqual([0, 10])
        expect(f.version).toBe(2)
    })

    test('does at least one layer even when the budget is smaller', () => {
        const f = new TestField()
        f.update(null as any, 1)
        expect(f.runs).toEqual([[0, 1]])
    })
})

describe('VolumeMaterial', () => {
    test('an explicit absolute preset in the constructor sets its range, and a field set later keeps it', () => {
        const m = new VolumeMaterial({preset: 'CT-Bone'})
        expect(m.range.toArray()).toEqual([-3024, 3071])
        m.field = new VolumeData({data: new Int16Array([0, 100]), size: [2, 1, 1]})
        expect(m.range.toArray()).toEqual([-3024, 3071])
        expect(m.effectiveRange(m.field)).toEqual([-3024, 3071])
        // the default preset stretches over the field
        const field = new VolumeData({data: new Int16Array([0, 100]), size: [2, 1, 1]})
        const d = new VolumeMaterial({field})
        expect(d.effectiveRange(field)).toEqual([0, 100])
        // a range changed in place is used
        d.range.set(10, 20)
        expect(d.effectiveRange(field)).toEqual([10, 20])
    })

    test('clone keeps the volume settings and the field', () => {
        const field = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const m = new VolumeMaterial({field, mode: 'iso'})
        m.setPreset('colormap:viridis')
        m.range.set(10, 200)
        m.density = 3
        m.cropMax.set(0.5, 1, 1)
        m.transferFunction.opacityPoints = [[0, 0], [0.3, 0.7], [1, 1]]
        m.transferFunction.setDirty()
        const c = m.clone()
        expect(c).not.toBe(m)
        expect(c.mode).toBe('iso')
        expect(c.range.toArray()).toEqual([10, 200])
        expect(c.density).toBe(3)
        expect(c.cropMax.toArray()).toEqual([0.5, 1, 1])
        expect(c.preset).toBe('colormap:viridis')
        expect(c.transferFunction.opacityPoints).toEqual([[0, 0], [0.3, 0.7], [1, 1]])
        expect(c.transferFunction).not.toBe(m.transferFunction)
        expect(c.field).toBe(field)
    })

    test('copy keeps edited transfer function points instead of applying the preset again', () => {
        const a = new VolumeMaterial({preset: 'CT-Bone'})
        a.transferFunction.colorPoints = [[0, 1, 0, 0], [1, 0, 0, 1]]
        a.range.set(-500, 500)
        const b = new VolumeMaterial()
        b.copy(a)
        expect(b.preset).toBe('CT-Bone')
        expect(b.transferFunction.colorPoints).toEqual([[0, 1, 0, 0], [1, 0, 0, 1]])
        expect(b.range.toArray()).toEqual([-500, 500])
    })
})

describe('VolumeObject', () => {
    test('clone keeps the fields, the active field and the unit scale', () => {
        const a = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'density'})
        const b = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'temperature'})
        const o = new VolumeObject([a, b], {unitScale: 0.5})
        o.activeField = 'temperature'
        const c = o.clone()
        expect(c).not.toBe(o)
        expect(Object.keys(c.fields)).toEqual(['density', 'temperature'])
        expect(c.fields.density).toBe(a)
        expect(c.activeField).toBe('temperature')
        expect(c.data).toBe(b)
        expect(c.unitScale).toBe(0.5)
        expect(c.material).toBe(o.material)
    })

    test('a saved volume gives the loaded field its saved name and keeps the other links to load', () => {
        const loaded = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]}) // default name 'density'
        const o = new VolumeObject(loaded)
        const saved = new VolumeObject()
        saved.userData.__volumeSettings = {
            activeField: 'temperature',
            fields: {
                temperature: {filePath: 'https://example.com/t.nrrd', fieldIndex: 2},
                density: {filePath: 'https://example.com/d.nrrd'},
            },
        }
        o._copyFromEmbedded(saved as any)
        expect(o.activeField).toBe('temperature')
        expect(o.fields.temperature).toBe(loaded)
        expect(loaded.fieldIndex).toBe(2)
        expect(o.fields.density).toBeUndefined()
        expect(o.pendingFieldLinks).toEqual([{name: 'density', filePath: 'https://example.com/d.nrrd', fieldName: undefined, fieldIndex: undefined}])
    })
})

describe('fields on the object', () => {
    test('a shared material shows the field of each volume', () => {
        const a = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'density'})
        const b = new VolumeData({data: new Uint8Array(27), size: [3, 3, 3], name: 'density'})
        const t = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'temperature'})
        const va = new VolumeObject([a, t])
        const vb = new VolumeObject(b, {material: va.material})
        expect(va.material.resolveField(va)).toBe(a)
        expect(va.material.resolveField(vb)).toBe(b)
        // sourceField picks a field by name, falling back to the active one
        va.material.sourceField = 'temperature'
        expect(va.material.resolveField(va)).toBe(t)
        expect(va.material.resolveField(vb)).toBe(b)
    })

    test('the interpolation of a field is kept when its texture is built again', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        d.interpolate = false
        d.setDirty()
        expect(d.texture.magFilter).toBe(NearestFilter)
        d.interpolate = true
        expect(d.texture.magFilter).toBe(LinearFilter)
    })

    test('a float texture is filtered nearest where the GPU cannot filter floats', () => {
        const prev = VolumeData.floatLinearFiltering
        try {
            VolumeData.floatLinearFiltering = false
            const d = new VolumeData({data: new Float32Array(8), size: [2, 2, 2], gpuFormat: 'r32f'})
            expect(d.texture.magFilter).toBe(NearestFilter)
            const h = new VolumeData({data: new Float32Array(8), size: [2, 2, 2]}) // r16f filters everywhere
            expect(h.texture.magFilter).toBe(LinearFilter)
        } finally {
            VolumeData.floatLinearFiltering = prev
        }
    })
})

describe('review fixes (#238)', () => {
    const field = (name: string, size: [number, number, number], spacing: [number, number, number] = [1, 1, 1]) =>
        new VolumeData({data: new Uint8Array(size[0] * size[1] * size[2]), size, spacing, name, units: 'm'})

    test('the box is sized from the field the material shows', () => {
        const a = field('a', [2, 2, 2]), b = field('b', [4, 2, 2], [2, 1, 1])
        const o = new VolumeObject([a, b])
        const box = () => (o.geometry as any).parameters
        expect(box().width).toBe(2)
        const m = new VolumeMaterial()
        m.sourceField = 'b'
        o.material = m
        expect(o.shownField).toBe(b)
        expect(box().width).toBe(8)
        o.dispose()
    })

    test('the shader reads the depth buffer of DepthBufferPlugin too', () => {
        const m = new VolumeMaterial()
        expect(m.fragmentShader).toMatch(/defined\(HAS_DEPTH_BUFFER\)[\s\S]*perspectiveDepthToViewZ/)
        m.dispose()
    })

    test('standard settings and the range policy are saved', () => {
        const m = new VolumeMaterial()
        m.blending = 2 // AdditiveBlending
        m.visible = false
        const json = m.toJSON(undefined, true)
        expect(json.rangeSet).toBe(false)
        const r = new VolumeMaterial().fromJSON(json, undefined, true)!
        expect(r.blending).toBe(2)
        expect(r.visible).toBe(false)
        // the range follows the data after a reload, as before saving
        const f = field('a', [2, 2, 2])
        f.setData({data: new Uint8Array([0, 10, 20, 30, 40, 50, 60, 200]), size: [2, 2, 2]})
        expect(r.effectiveRange(f)).toEqual([0, 200])
        m.range.set(5, 6)
        expect(new VolumeMaterial().fromJSON(m.toJSON(undefined, true), undefined, true)!.effectiveRange(f)).toEqual([5, 6])
        // files from before rangeSet: the saved range
        const old = m.toJSON(undefined, true)
        delete old.rangeSet
        expect(new VolumeMaterial().fromJSON(old, undefined, true)!.effectiveRange(f)).toEqual([5, 6])
    })

    test('a node restored from the same file as another gets its own material', () => {
        const a = field('density', [2, 2, 2])
        const first = new VolumeObject(a)
        ;(first.material as any).appliedMeshes.add(first)
        const second = first.clone()
        expect(second.material).toBe(first.material)
        const saved = new VolumeObject()
        saved.userData.__volumeSettings = {activeField: 'density', fields: {density: {filePath: 'x.nrrd'}}, material: {density: 3}}
        second._copyFromEmbedded(saved as any)
        expect(second.material).not.toBe(first.material)
        expect(second.material.density).toBe(3)
        expect(first.material.density).toBe(1)
    })

    test('disposing a volume keeps a material shared with another volume working', () => {
        const a = field('a', [2, 2, 2])
        const m = new VolumeMaterial()
        const first = new VolumeObject(a, {material: m})
        const second = new VolumeObject(a, {material: m})
        let changes = 0
        m.addEventListener('materialUpdate', () => changes++)
        first.dispose()
        m.transferFunction.setDirty()
        expect(changes).toBeGreaterThan(0)
        // disposeOnIdle false keeps the material when its object is disposed
        let disposed = 0
        m.addEventListener('dispose', () => disposed++)
        m.userData.disposeOnIdle = false
        second.dispose()
        expect(disposed).toBe(0)
        m.dispose()
        expect(disposed).toBe(1)
    })
})

describe('review fixes (#243)', () => {
    const field = (name: string, values = [0, 10, 20, 30, 40, 50, 60, 200]) =>
        new VolumeData({data: new Uint8Array(values), size: [2, 2, 2], spacing: [1, 1, 1], name, units: 'm'})

    test('the range follows the field when the derived maps see it first', () => {
        const o = new VolumeObject(field('a'))
        const m = o.material
        m.emptySpaceSkipping = false
        m.updateDerived({extensions: {has: () => true}} as any, 0, {object: o})
        expect([m.range.x, m.range.y]).toEqual([0, 200])
        // onBeforeRender then sees the same field: the range stays synced and not set by the user
        expect(m.toJSON(undefined, true).rangeSet).toBe(false)
        o.dispose()
    })

    test('fromVolume keeps the memory budget', () => {
        const v = {data: new Uint8Array(8), xLength: 2, yLength: 2, zLength: 2, spacing: [1, 1, 1], matrix: undefined} as any
        expect(VolumeData.fromVolume(v, {maxGpuBytes: 1234}).maxGpuBytes).toBe(1234)
    })

    test('the transfer counts are made again for another texture of the same version', () => {
        const map = new EmptySpaceMap(MinMaxBlocks.of(field('a')))
        const tex = (alpha: number) => {
            const t = new DataTexture(new Uint8Array(4 * 4).fill(alpha), 4, 1, RGBAFormat)
            t.version = 3
            return t
        }
        const counts = () => Array.from((map as any)._tfCount.image.data)
        ;(map as any)._updateTfCount(tex(0))
        expect(counts()).toEqual([0, 0, 0, 0])
        ;(map as any)._updateTfCount(tex(255))
        expect(counts()).toEqual([1, 2, 3, 4])
        map.dispose()
    })

    test('disposing a volume frees the derived targets and they can be built again', () => {
        const a = field('a')
        const o = new VolumeObject(a)
        const g = GradientField.of(a)
        ;(g as any)._createPasses()
        expect(g.texture).toBeDefined()
        ;(g as any)._built = true
        o.dispose()
        expect(g.texture).toBeUndefined()
        expect(g.ready).toBe(false)
        // still cached and listening to the field
        expect(GradientField.of(a)).toBe(g)
        ;(g as any)._built = true
        a.setDirty()
        expect(g.ready).toBe(false)
        ;(g as any)._createPasses()
        expect(g.texture).toBeDefined()
        a.dispose()
    })

    test('a restored context rebuilds the maps of every field, and a disabled plugin stops asking for frames', () => {
        const a = field('a'), b = field('b')
        const o = new VolumeObject([a, b])
        const p = new VolumePlugin()
        p.volumes.add(o)
        const gb = GradientField.of(b)
        ;(gb as any)._built = true
        ;(p as any)._contextRestored()
        expect(gb.ready).toBe(false)

        let dirty = 0
        ;(p as any)._viewer = {renderManager: {setDirty: () => dirty++}}
        ;(p as any)._derivedPending = true
        p.enabled = false
        ;(p as any)._updateDerived()
        ;(p as any)._postRender()
        expect(dirty).toBe(0)
        o.dispose()
    })
})

describe('review fixes (#238, second pass)', () => {
    const field = (name: string, size: [number, number, number]) =>
        new VolumeData({data: new Uint8Array(size[0] * size[1] * size[2]), size, spacing: [1, 1, 1], name, units: 'm'})

    test('adding the field the material shows sizes the box, also when it is not the active one', () => {
        const o = new VolumeObject(field('a', [2, 2, 2]))
        o.material.sourceField = 'b'
        expect((o.geometry as any).parameters.width).toBe(2) // b is not there yet: a
        o.addField(field('b', [6, 2, 2]))
        expect(o.activeField).toBe('a')
        expect((o.geometry as any).parameters.width).toBe(6)
        o.dispose()
    })

    test('two volumes sharing a field name it each their own way, the data is not renamed', () => {
        const d = field('density', [2, 2, 2])
        const first = new VolumeObject(d)
        const second = first.clone()
        const saved = new VolumeObject()
        saved.userData.__volumeSettings = {activeField: 'temperature', fields: {temperature: {filePath: 'x.nrrd'}}}
        second._copyFromEmbedded(saved as any)
        expect(second.activeField).toBe('temperature')
        expect(second.data).toBe(d)
        expect(d.name).toBe('density')
        expect(first.activeField).toBe('density')
        // a clone of the first keeps its names
        const third = first.clone()
        expect(third.data).toBe(d)
        // and a clone of the second keeps the second's
        expect(second.clone().fields.temperature).toBe(d)
    })
})

describe('review fixes (#243, second pass)', () => {
    test('pending maps are checked for the field of each volume', () => {
        const a = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'a'})
        const b = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'b'})
        const m = new VolumeMaterial()
        m.emptySpaceSkipping = false
        m.gradientTexture = true
        const va = new VolumeObject(a, {material: m}), vb = new VolumeObject(b, {material: m})
        ;(GradientField.of(a) as any)._built = true
        ;(m as any)._lastField = a
        expect(m.derivedPending).toBe(false)
        expect(m.isDerivedPending(vb)).toBe(true)
        // the plugin: no budget left for b this frame, it is still pending
        const p = new VolumePlugin()
        p.volumes.add(va)
        p.volumes.add(vb)
        p.kernelBudget = 0
        ;(p as any)._viewer = {renderManager: {webglRenderer: {}}, scene: {}}
        ;(p as any)._updateDerived()
        expect((p as any)._derivedPending).toBe(true)
    })
})

describe('review fixes (#243, third pass)', () => {
    test('a disposed field frees the skip map the material built for it', () => {
        const d = new VolumeData({data: new Uint8Array(16 ** 3), size: [16, 16, 16]})
        const m = new VolumeMaterial({field: d})
        const caches = m as unknown as {_blocks(f: VolumeData): unknown, _emptySpace: Map<VolumeData, unknown>}
        caches._blocks(d)
        expect(caches._emptySpace.size).toBe(1)
        d.dispose()
        expect(caches._emptySpace.size).toBe(0)
        m.dispose()
    })

    test('a map built for other settings is pending, also for a volume that got no budget', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const m = new VolumeMaterial()
        const o = new VolumeObject(d, {material: m})
        const {minMax, emptySpace} = (m as any)._blocks(d)
        ;(minMax as any)._built = true
        ;(m as any)._setEmptySpaceParams(d, emptySpace)
        ;(emptySpace as any)._built = true
        ;(emptySpace as any)._minMaxVersion = minMax.version
        expect(m.isDerivedPending(o)).toBe(false)
        m.transferFunction.opacityPoints = [[0, 0], [0.5, 0], [1, 1]]
        m.transferFunction.setDirty()
        expect(m.isDerivedPending(o)).toBe(true)
    })
})

describe('review fixes (#243, fourth pass)', () => {
    test('block ranges of a 32-bit field past the half float range stay conservative', () => {
        const d = new VolumeData({data: new Float32Array([70000, 71000, 0, 0, 0, 0, 0, 0]), size: [2, 2, 2], valueRange: [0, 1], gpuFormat: 'r32f'})
        expect(d.textureOutsideUnitRange).toBe(true)
        const type = (exts: string[]) => {
            const mm = new MinMaxBlocks(d, 8)
            ;(mm as any)._createPasses({extensions: {has: (n: string) => exts.includes(n)}})
            const r = [(mm as any)._type, mm.openEnds]
            mm.dispose()
            return r
        }
        expect(type(['EXT_color_buffer_float'])).toEqual([FloatType, false])
        // half floats cannot hold 70000: 8 bits with open ends
        expect(type(['EXT_color_buffer_half_float'])).toEqual([UnsignedByteType, true])
        const h = new VolumeData({data: new Float32Array([2, 3, 0, 0, 0, 0, 0, 0]), size: [2, 2, 2], valueRange: [0, 1], gpuFormat: 'r32f'})
        for (const exts of [['EXT_color_buffer_half_float'], ['EXT_color_buffer_float']]) {
            // values that fit half floats: half floats, also where 32-bit floats render
            const mm = new MinMaxBlocks(h, 8)
            ;(mm as any)._createPasses({extensions: {has: (n: string) => exts.includes(n)}})
            expect((mm as any)._type).toBe(HalfFloatType)
            mm.dispose()
        }
    })
})

describe('review fixes (#238, fourth pass)', () => {
    const ext = (name: string, defines: Record<string, any> = {}) => ({
        uuid: name, isCompatible: () => true, extraDefines: defines, calls: 0,
        onObjectRender(this: any) { this.calls++ },
    }) as any
    const draw = (m: VolumeMaterial, rm: any) => {
        const o = new VolumeObject()
        o.material = m
        const renderer = {renderManager: rm, getRenderTarget: () => null, getDrawingBufferSize: (v: any) => v.set(1, 1),
            extensions: {has: () => false}} as any
        m.onBeforeRender(renderer, null as any, {near: 0.1, far: 10} as any, o.geometry, o, null as any)
    }

    test('the depth extension follows the viewer, its defines go with it, and its hooks run on the swap frame', () => {
        const m = new VolumeMaterial()
        const a = ext('a', {HAS_NORMAL_DEPTH_BUFFER: 1}), b = ext('b', {HAS_DEPTH_BUFFER: () => 1})
        draw(m, {gbufferUnpackExtension: a, gbufferTarget: {}})
        expect(m.materialExtensions).toContain(a)
        expect(a.calls).toBe(1)
        expect(m.depthTest).toBe(false)
        draw(m, {gbufferUnpackExtension: b, gbufferTarget: {}})
        expect(m.materialExtensions).not.toContain(a)
        expect(m.materialExtensions).toContain(b)
        expect(b.calls).toBe(1)
        expect(m.defines.HAS_NORMAL_DEPTH_BUFFER).toBeUndefined()
        expect(a.calls).toBe(1)
        m.dispose()
    })

    test('drawn by a plain renderer, the material drops its depth extension and depth tests again', () => {
        const m = new VolumeMaterial()
        const a = ext('a', {HAS_NORMAL_DEPTH_BUFFER: 1})
        draw(m, {gbufferUnpackExtension: a, gbufferTarget: {}})
        expect(m.depthTest).toBe(false)
        draw(m, undefined)
        expect(m.materialExtensions).not.toContain(a)
        expect(m.depthTest).toBe(true)
        m.dispose()
    })

    test('an extension the user registered stays when the viewer has another one', () => {
        const m = new VolumeMaterial()
        const a = ext('a', {HAS_NORMAL_DEPTH_BUFFER: 1})
        m.registerMaterialExtensions([a])
        draw(m, {gbufferUnpackExtension: a, gbufferTarget: {}})
        draw(m, {gbufferUnpackExtension: undefined})
        expect(m.materialExtensions).toContain(a)
        m.dispose()
    })
})

describe('review fixes (#238, fifth pass)', () => {
    test('a node restored from a cached volume keeps only the fields it saved, from its own files', () => {
        const mk = (name: string, filePath: string) => {
            const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name, units: 'm'})
            d.filePath = filePath
            return d
        }
        const density = mk('density', 'scan.nrrd'), temperature = mk('temperature', 'first_t.nrrd'), extra = mk('extra', 'x.nrrd')
        const first = new VolumeObject([density, temperature, extra])
        first.activeField = 'density'
        const second = first.clone()
        const saved = new VolumeObject()
        saved.userData.__volumeSettings = {activeField: 'density', fields: {
            density: {filePath: 'scan.nrrd'},
            temperature: {filePath: 'second_t.nrrd'},
        }}
        second._copyFromEmbedded(saved as any)
        expect(second.fields.density).toBe(density)
        expect(second.fields.temperature).toBeUndefined()
        expect(second.fields.extra).toBeUndefined()
        expect(second.pendingFieldLinks).toEqual([{name: 'temperature', filePath: 'second_t.nrrd', fieldName: undefined, fieldIndex: undefined}])
        // the first volume keeps its fields
        expect(Object.keys(first.fields).sort()).toEqual(['density', 'extra', 'temperature'])

        // a field saved from the same file is kept
        const third = first.clone()
        const saved3 = new VolumeObject()
        saved3.userData.__volumeSettings = {activeField: 'density', fields: {density: {filePath: 'scan.nrrd'}, temperature: {filePath: 'first_t.nrrd'}}}
        third._copyFromEmbedded(saved3 as any)
        expect(third.fields.temperature).toBe(temperature)
        expect(third.pendingFieldLinks).toEqual([])
    })
})

describe('review fixes (#243, fifth pass)', () => {
    test('the derived maps see the float filtering of the renderer before the first draw', () => {
        const before = VolumeData.floatLinearFiltering
        VolumeData.floatLinearFiltering = true
        const d = new VolumeData({data: new Float32Array(8), size: [2, 2, 2], valueRange: [0, 1], gpuFormat: 'r32f'})
        const o = new VolumeObject(d)
        o.material.emptySpaceSkipping = false // no kernels: only the filter
        o.material.updateDerived({extensions: {has: (n: string) => n !== 'OES_texture_float_linear'}} as any, 0, {object: o})
        expect(VolumeData.floatLinearFiltering).toBe(false)
        expect(d.texture.minFilter).toBe(NearestFilter)
        o.dispose()
        VolumeData.floatLinearFiltering = before
    })
})

describe('review fixes (#238, sixth pass)', () => {
    const mk = (name: string, filePath: string, fieldIndex = 0) => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name, units: 'mm'})
        d.filePath = filePath
        d.fieldIndex = fieldIndex
        return d
    }
    const restore = (from: VolumeObject, settings: any) => {
        const o = from.clone()
        const saved = new VolumeObject()
        saved.userData.__volumeSettings = settings
        o._copyFromEmbedded(saved as any)
        return o
    }

    test('a node restored from a cached volume showing another field takes the field of its saved link', () => {
        const scan = mk('scan', 'scan.nrrd'), temp = mk('temp', 'temp.nrrd')
        const first = new VolumeObject([scan, temp])
        first.activeField = 'temp' // the cached volume shows its second field
        const o = restore(first, {activeField: 'scan', fields: {scan: {filePath: 'scan.nrrd'}}})
        expect(o.activeField).toBe('scan')
        expect(o.data).toBe(scan)
        expect(Object.keys(o.fields)).toEqual(['scan'])
        expect(o.pendingFieldLinks).toEqual([])
    })

    test('a saved active field the cached volume does not have is loaded', () => {
        const s0 = mk('s0', 'study.zip', 0), s1 = mk('s1', 'study.zip', 1)
        const first = new VolumeObject([s0, s1])
        first.activeField = 's1'
        const o = restore(first, {activeField: 'series', fields: {series: {filePath: 'study.zip', fieldIndex: 2}}})
        expect(o.activeField).toBe('series')
        expect(o.data).toBeUndefined()
        expect(o.pendingFieldLinks).toEqual([{name: 'series', filePath: 'study.zip', fieldName: undefined, fieldIndex: 2}])
        // the cached volume's fields are its own
        expect(first.fields.s1).toBe(s1)
        expect(s1.fieldIndex).toBe(1)
    })

    test('a node with the automatic unit scale does not keep the scale of the cached volume', () => {
        const first = new VolumeObject(mk('scan', 'scan.nrrd'), {unitScale: 1})
        const o = restore(first, {activeField: 'scan', fields: {scan: {filePath: 'scan.nrrd'}}})
        expect(o.unitScale).toBe(0)
        expect((o.geometry as any).parameters.width).toBeCloseTo(0.002, 9) // 2 voxels of 1 mm
        expect((first.geometry as any).parameters.width).toBe(2)
    })
})
