import {describe, expect, test, vi} from 'vitest'
import {Data3DTexture, DataTexture, DataUtils, DirectionalLight, FloatType, HalfFloatType, LinearFilter, Matrix3, NearestFilter, Object3D, Plane, PointLight, RGBAFormat, Scene, UnsignedByteType, Vector2, Vector3} from 'three'
import {NRRDLoader} from 'three/examples/jsm/loaders/NRRDLoader.js'
import {TransferFunction} from '../../plugins/volume/src/TransferFunction'
import {VolumeData} from '../../plugins/volume/src/VolumeData'
import {VolumeMaterial} from '../../plugins/volume/src/VolumeMaterial'
import {VolumeObject} from '../../plugins/volume/src/VolumeObject'
import {VOLUME_GLTF_EXTENSION, volumeGLTFExtension} from '../../plugins/volume/src/gltf'
import {colorMaps, volumePresets, volViewPresets} from '../../plugins/volume/src/library'
import {DerivedField, DerivedFieldPass} from '../../plugins/volume/src/derived/DerivedField'
import {LightVolume} from '../../plugins/volume/src/derived/LightVolume'
import {opacityKernelGLSL, opacityParamsKey, opacityReadCost, opacityUniforms, setOpacityUniforms, VolumeOpacityParams} from '../../plugins/volume/src/derived/opacityParams'
import {findShadowLight} from '../../plugins/volume/src/lighting'
import {GradientField} from '../../plugins/volume/src/derived/GradientField'
import {MinMaxBlocks} from '../../plugins/volume/src/derived/MinMaxBlocks'
import {EmptySpaceMap} from '../../plugins/volume/src/derived/EmptySpaceMap'
import {VolumePlugin} from '../../plugins/volume/src/VolumePlugin'
import {AmbientOcclusionVolume} from '../../plugins/volume/src/derived/AmbientOcclusionVolume'
import {VolumeDepthMaterial} from '../../plugins/volume/src/VolumeDepthMaterial'
import {generateVolume} from '../../plugins/volume/src/procedural'
import {VolumeKernel} from '../../plugins/volume/src/derived/VolumeKernel'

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

describe('lighting', () => {
    test('the shadow light and its index follow the three.js light order', () => {
        const scene = new Scene()
        const dirA = new DirectionalLight()
        const point = new PointLight()
        const dirB = new DirectionalLight()
        scene.add(dirA, point, dirB)
        // no light casts shadows: the first directional light
        expect(findShadowLight(scene)).toEqual({light: dirA, type: 1, index: 0})
        // three.js lists the shadow casters first, so dirB is directional light 0
        dirB.castShadow = true
        expect(findShadowLight(scene)).toEqual({light: dirB, type: 1, index: 0})
        // the first shadow caster in scene order
        point.castShadow = true
        expect(findShadowLight(scene)).toEqual({light: point, type: 2, index: 0})
        point.visible = false
        expect(findShadowLight(scene)).toEqual({light: dirB, type: 1, index: 0})
    })

    test('the lighting fields leave out what the crop box cuts away', () => {
        const m = new VolumeMaterial()
        const field = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const base = (m as any)._derived._opacityParams(field)
        expect(base.classify.uCropMin.toArray()).toEqual([0, 0, 0])
        m.cropMin.set(0.5, 0, 0)
        const cropped = (m as any)._derived._opacityParams(field)
        expect(cropped.classify.uCropMin.toArray()).toEqual([0.5, 0, 0])
        // a new crop builds the shadows and the occlusion again
        expect(opacityParamsKey(cropped)).not.toBe(opacityParamsKey(base))
        const u: Record<string, {value: any}> = opacityUniforms()
        setOpacityUniforms(u, cropped)
        expect(u.uCropMin.value.toArray()).toEqual([0.5, 0, 0])
        // the kernels crop with the code of the march (classify.glsl)
        expect(opacityKernelGLSL).toMatch(/if\s*\(volCropped\(uvw\)\)\s*return 0\.0;/)
        expect(opacityKernelGLSL).toMatch(/lessThan\(uvw,\s*uCropMin\)/)
        m.dispose()
        field.dispose()
    })

    test('the light volume sweeps along the axis closest to the light, from the side of the light', () => {
        const renderer = {extensions: {has: () => true}} as any
        const make = (dir: Vector3) => {
            const lv = new LightVolume()
            lv.setParams({
                classify: {}, defines: {}, key: 'k', mode: 'transfer', iso: 0.5, density: 1, unitScale: [1, 1, 1],
                lightDirection: dir, sourceSize: [64, 32, 16], scale: 0.5,
            })
            ;(lv as any)._createPasses(renderer)
            return lv
        }
        // grid 32 x 16 x 8; in grid voxels the direction is (3.2, 16, 1.6): along y
        const up = make(new Vector3(0.1, 1, 0.2))
        expect(up.size).toEqual([32, 8, 16])
        expect(new Vector3(1, 2, 3).applyMatrix3(up.permutation).toArray()).toEqual([1, 3, 2])
        expect((up as any)._propagation.flip).toBe(true)
        // the shadow bias points toward the light
        expect((up as any)._offset.y).toBeGreaterThan(0)
        const down = make(new Vector3(0.1, -1, 0.2))
        expect((down as any)._propagation.flip).toBe(false)
        // along z when that is the largest in grid voxels: (1.6, 1.6, 8)
        const z = make(new Vector3(0.05, 0.1, 1))
        expect(z.size).toEqual([32, 16, 8])
        up.dispose()
        down.dispose()
        z.dispose()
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

    test('a saved volume keeps its saved rotation and orientation; the extension writes the orientation', () => {
        const loaded = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        // an LPS grid: the loader stands it up (a quarter turn about x)
        loaded.direction = new Matrix3().set(-1, 0, 0, 0, -1, 0, 0, 0, 1)
        const o = new VolumeObject(loaded)
        expect(o.rotation.x).toBeCloseTo(-Math.PI / 2)
        const saved = new VolumeObject()
        saved.rotation.set(0, 0.3, 0)
        saved.updateMatrix()
        saved.userData.__volumeSettings = {activeField: 'density', orientation: 'data', fields: {density: {filePath: 'https://example.com/d.nii'}}}
        o._copyFromEmbedded(saved as any)
        expect(o.orientation).toBe('data')
        expect(o.rotation.y).toBeCloseTo(0.3)
        expect(o.rotation.x).toBeCloseTo(0)
        loaded.filePath = 'https://example.com/d.nii'
        const writer = {extensionsUsed: {} as Record<string, boolean>}
        const nodeDef: any = {}
        volumeGLTFExtension.export(writer as any).writeNode(o, nodeDef)
        expect(nodeDef.extensions[VOLUME_GLTF_EXTENSION].orientation).toBe('data')
        o.dispose()
    })

    test('a saved volume loads its active field again with its field index (the frame of a 4D file)', async() => {
        const node = new Object3D()
        node.userData.gltfExtensions = {[VOLUME_GLTF_EXTENSION]: {activeField: 'bold', fields: {bold: {filePath: 'https://example.com/f.nii.gz', fieldIndex: 3}}}}
        const scene = new Scene()
        scene.add(node)
        await (volumeGLTFExtension.import({} as any) as any).afterRoot({scene, scenes: [scene]})
        expect(node.userData.rootPath).toBe('https://example.com/f.nii.gz')
        expect(node.userData.rootPathOptions).toEqual({fieldIndex: 3, fieldName: '', asVolume: true})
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

describe('field lifetime', () => {
    test('the caches of a field in the material are freed when the field is disposed', () => {
        const d = new VolumeData({data: new Uint8Array(16 ** 3), size: [16, 16, 16]})
        const m = new VolumeMaterial({field: d})
        const caches = (m as any)._derived as {_blocks(f: VolumeData): unknown, _emptySpace: Map<VolumeData, unknown>, _fieldDisposeListeners: Map<VolumeData, unknown>}
        caches._blocks(d)
        expect(caches._emptySpace.size).toBe(1)
        d.dispose()
        expect(caches._emptySpace.size).toBe(0)
        expect(caches._fieldDisposeListeners.size).toBe(0)
        m.dispose()
    })
})

describe('material settings', () => {
    test('clone copies the lighting and the new colour settings', () => {
        const m = new VolumeMaterial()
        m.shading = 'hybrid'
        m.anisotropy = 0.4
        m.multipleScattering = 0.5
        m.intensity = 3
        m.shadows = true
        m.ambientOcclusion = true
        m.aoRadius = 12
        m.sampling = 'cubic'
        m.roughness = 0.2
        const c = m.clone()
        expect([c.shading, c.anisotropy, c.multipleScattering, c.intensity, c.shadows, c.ambientOcclusion, c.aoRadius, c.sampling, c.roughness])
            .toEqual(['hybrid', 0.4, 0.5, 3, true, true, 12, 'cubic', 0.2])
        m.dispose()
        c.dispose()
    })
})

describe('multiple scattering', () => {
    test('the octaves are compiled in only when used with lighting', () => {
        const m = new VolumeMaterial()
        expect(m.defines.VOL_MULTIPLE_SCATTERING).toBeUndefined()
        m.multipleScattering = 0.5
        expect(m.defines.VOL_MULTIPLE_SCATTERING).toBeUndefined() // unlit
        m.shading = 'volume'
        expect(m.defines.VOL_MULTIPLE_SCATTERING).toBe(1)
        m.multipleScattering = 0
        expect(m.defines.VOL_MULTIPLE_SCATTERING).toBeUndefined()
        m.dispose()
    })
})

describe('transfer function files', () => {
    // MRIcroGL Resources/lut/actc.clut
    const actc = '[FLT]\nmin=0\nmax=0\n[INT]\nnumnodes=5\n[BYT]\nnodeintensity0=0\nnodeintensity1=64\nnodeintensity2=128\nnodeintensity3=156\nnodeintensity4=255\n[RGBA255]\nnodergba0=0|0|0|0\nnodergba1=0|0|136|32\nnodergba2=24|177|0|64\nnodergba3=248|254|0|78\nnodergba4=255|0|0|128\n'

    test('an MRIcroGL .clut table is read as relative points, without a range when min equals max', async() => {
        const {parseClut} = await import('../../plugins/volume/src/library/transferFormats')
        const r = parseClut(actc, 'actc')
        expect(r.range).toBeUndefined()
        expect(r.preset.colors.length).toBe(5)
        expect(r.preset.colors[1]).toEqual([64 / 255, 0, 0, 136 / 255])
        expect(r.preset.opacities[4]).toEqual([1, 128 / 255])
        const withRange = parseClut(actc.replace('min=0\nmax=0', 'min=-100\nmax=900'))
        expect(withRange.range).toEqual([-100, 900])
        expect(() => parseClut('[INT]\nnumnodes=1')).toThrow()
    })

    test('a transfer function written as .clut reads back the same at its points', async() => {
        const {parseClut} = await import('../../plugins/volume/src/library/transferFormats')
        const tf = new TransferFunction([[0, 0, 0, 0], [0.5, 1, 0.5, 0], [1, 1, 1, 1]], [[0, 0], [0.25, 0.2], [1, 0.8]])
        const back = parseClut(tf.toClut([10, 20]))
        expect(back.range).toEqual([10, 20])
        const tf2 = new TransferFunction(back.preset.colors, back.preset.opacities)
        for (const x of [0, 0.25, 0.5, 1]) {
            const a = tf.evaluate(x), b = tf2.evaluate(Math.round(x * 255) / 255)
            for (let i = 0; i < 4; i++) expect(Math.abs(a[i] - b[i])).toBeLessThan(1 / 255 + 1e-6)
        }
    })

    test('the material imports .clut, NiiVue and its own JSON', () => {
        const m = new VolumeMaterial()
        m.importTransferFunction(actc.replace('min=0\nmax=0', 'min=0\nmax=200'), 'actc')
        expect(m.transferFunction.name).toBe('actc')
        expect(m.range.toArray()).toEqual([0, 200])
        m.importTransferFunction(JSON.stringify({R: [0, 255], G: [0, 128], B: [0, 0], A: [0, 64], I: [0, 255], min: 5, max: 50}), 'nv')
        expect(m.transferFunction.evaluate(1)).toEqual([1, 128 / 255, 0, 64 / 255])
        expect(m.range.toArray()).toEqual([5, 50])
        m.importTransferFunction(JSON.stringify({name: 'mine', colorPoints: [[0, 1, 0, 0], [1, 0, 0, 1]], opacityPoints: [[0, 0], [1, 0.5]]}))
        expect(m.transferFunction.evaluate(0)).toEqual([1, 0, 0, 0])
        m.dispose()
    })
})

describe('histogram', () => {
    test('counts values in bins over the value range, and is rebuilt after setDirty', () => {
        const data = new Uint8Array([0, 0, 10, 255, 128, 128, 128, 255])
        const d = new VolumeData({data, size: [2, 2, 2], valueRange: [0, 255]})
        const h = d.histogram(4)
        expect(Array.from(h)).toEqual([3, 0, 3, 2])
        expect(d.histogram(4)).toBe(h) // cached
        data[0] = 255
        d.setDirty()
        expect(Array.from(d.histogram(4))).toEqual([2, 0, 3, 3])
        expect(Array.from(d.histogram(2, [100, 200]))).toEqual([3, 0])
    })
})

describe('editor review fixes', () => {
    test('an imported table keeps its points where they are (no stretching to 0..1)', () => {
        const m = new VolumeMaterial()
        const clut = '[INT]\nnumnodes=2\n[BYT]\nnodeintensity0=64\nnodeintensity1=255\n[RGBA255]\nnodergba0=255|0|0|10\nnodergba1=0|0|255|200\n'
        m.importTransferFunction(clut, 'shifted')
        expect(m.transferFunction.colorPoints[0][0]).toBeCloseTo(64 / 255)
        expect(m.transferFunction.evaluate(0.1)[0]).toBe(1) // below the first node: its colour, as MRIcroGL
        m.importTransferFunction(JSON.stringify({colorPoints: [[0.1, 1, 0, 0], [0.9, 0, 0, 1]], opacityPoints: [[0.2, 0], [0.8, 1]]}))
        expect(m.transferFunction.colorPoints[0][0]).toBe(0.1)
        expect(m.transferFunction.opacityPoints[1][0]).toBe(0.8)
        expect(m.preset).toBe('')
        m.dispose()
    })

    test('a NiiVue colour map without alpha gets NiiVue defaults: 0 then 64', async() => {
        const {parseNiiVueColormap} = await import('../../plugins/volume/src/library/transferFormats')
        const r = parseNiiVueColormap({R: [0, 128, 255], G: [0, 0, 0], B: [0, 0, 0]})
        expect(r.preset.opacities.map(o => Math.round(o[1] * 255))).toEqual([0, 64, 64])
        expect(r.preset.colors.map(c => c[0])).toEqual([0, 0.5, 1])
    })

    test('the histogram of any window comes from one count of the voxels', () => {
        const data = new Uint8Array(1000).map((_, i) => i % 256)
        const d = new VolumeData({data, size: [10, 10, 10], valueRange: [0, 255]})
        const all = d.histogram(4)
        expect(all.reduce((a, b) => a + b, 0)).toBe(1000)
        const half = d.histogram(2, [0, 127.5])
        expect(half[0] + half[1]).toBeCloseTo(Array.from(data).filter(v => v < 128).length, -1)
        expect(d.histogram(2, [0, 127.5])).toBe(half)
    })

    test('lastField is the field of a volume that uses the material, before the first render', () => {
        const data = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const v = new VolumeObject(data)
        expect(v.material.lastField).toBeUndefined()
        // as Object3DManager does when the volume is in the scene of a viewer
        v.material.appliedMeshes.add(v as any)
        expect(v.material.lastField).toBe(data)
        v.material.dispose()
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

describe('review fixes (#244)', () => {
    const field = (name: string, gpuFormat?: 'r32f') =>
        new VolumeData({data: new Float32Array(8).map((_, i) => i), size: [2, 2, 2], spacing: [1, 1, 1], name, units: 'm', gpuFormat})
    const params = (): VolumeOpacityParams => ({
        classify: {volumeMap: new Data3DTexture(), transferMap: new DataTexture(), uValueMap: new Vector2(1, 0), uCropMin: new Vector3(), uCropMax: new Vector3(1, 1, 1)},
        defines: {VOL_TF_WIDTH: '256.0'}, key: 'k', mode: 'transfer', iso: 0.5, density: 1, unitScale: [1, 1, 1],
    })

    test('a clone keeps the lighting and sampling settings', () => {
        const m = new VolumeMaterial()
        Object.assign(m, {sampling: 'cubic', shading: 'surface', gradientFactor: 3, anisotropy: 0.4, roughness: 0.2, specular: 0.7,
            shadows: true, ambientOcclusion: true, aoRadius: 12, lightingResolution: 0.25})
        const c = m.clone()
        for (const k of ['sampling', 'shading', 'gradientFactor', 'anisotropy', 'roughness', 'specular', 'shadows', 'ambientOcclusion', 'aoRadius', 'lightingResolution'])
            expect((c as any)[k]).toBe((m as any)[k])
    })

    test('cubic sampling needs interpolation, and fetches texels when float filtering is missing', () => {
        const m = new VolumeMaterial()
        m.sampling = 'cubic'
        expect(m.defines.VOL_CUBIC).toBe(1)
        const f = field('a', 'r32f')
        const saved = VolumeData.floatLinearFiltering
        try {
            VolumeData.floatLinearFiltering = true
            expect((m as any)._samplingDefines(f)).toEqual({VOL_CUBIC: 1})
            VolumeData.floatLinearFiltering = false
            expect((m as any)._samplingDefines(f)).toEqual({VOL_CUBIC: 1, VOL_FETCH_LINEAR: 1})
            // the cubic lookups are linear: none with interpolate off
            m.interpolate = false
            expect(m.defines.VOL_CUBIC).toBeUndefined()
            expect((m as any)._samplingDefines(f)).toEqual({})
        } finally {
            VolumeData.floatLinearFiltering = saved
        }
    })

    test('the lighting fields follow the sampling and the crop of the material', () => {
        const m = new VolumeMaterial()
        const f = field('a')
        const key = opacityParamsKey((m as any)._derived._opacityParams(f))
        m.sampling = 'cubic'
        m.cropMin.set(0.25, 0, 0)
        const o = (m as any)._derived._opacityParams(f) as VolumeOpacityParams
        expect(opacityParamsKey(o)).not.toBe(key)
        expect(o.defines.VOL_CUBIC).toBe(1)
        expect(o.defines.VOL_TF_WIDTH).toBe(m.defines.VOL_TF_WIDTH)
        expect(o.classify.uCropMin.toArray()).toEqual([0.25, 0, 0])
        // the kernels get the defines and the crop, under the names of classify.glsl
        const ao = new AmbientOcclusionVolume()
        ao.setParams({...o, sourceSize: [8, 8, 8], scale: 1, radius: 8})
        const [pass] = (ao as any)._createPasses()
        pass.before()
        expect(pass.kernel.material.defines.VOL_CUBIC).toBe(1)
        expect(pass.kernel.uniforms.uCropMin.value.toArray()).toEqual([0.25, 0, 0])
        expect(pass.kernel.uniforms.volumeMap.value).toBe(f.texture)
        expect(pass.kernel.uniforms.transferMap.value).toBe(m.transferFunction.texture)
        ao.dispose()
    })

    test('the occlusion radius is in data voxels when the texture is downsampled', () => {
        const ao = new AmbientOcclusionVolume()
        ao.setParams({...params(), sourceSize: [32, 64, 64], dataSize: [64, 64, 64], scale: 1, radius: 8})
        const [pass] = (ao as any)._createPasses()
        pass.before()
        expect(pass.kernel.uniforms.uRadius.value).toEqual([4, 8, 8])
        ao.dispose()
    })

    test('a light at the centre of the volume draws it without shadows', () => {
        const lv = new LightVolume()
        lv.setParams({...params(), lightDirection: new Vector3(), sourceSize: [8, 8, 8], scale: 1})
        expect(lv.update({extensions: {has: () => true}} as any)).toBe(0)
        expect(lv.ready).toBe(false)
        lv.dispose()

        const scene = new Scene()
        const light = new PointLight()
        light.castShadow = true
        const o = new VolumeObject(field('a'))
        scene.add(light, o)
        const m = o.material
        m.shading = 'surface'
        m.shadows = true
        m.emptySpaceSkipping = false
        m.updateDerived({extensions: {has: () => true}} as any, 0, {scene, object: o})
        expect((m as any)._derived._shadowLights.get(o)).toBe(null)
        expect((m as any)._derived._lightVolumes.size).toBe(0)
        light.position.set(5, 0, 0)
        m.updateDerived({extensions: {has: () => true}} as any, 0, {scene, object: o})
        expect((m as any)._derived._shadowLights.get(o)?.type).toBe(2)
        o.dispose()
    })

    test('an isosurface draws its surface into depth passes', () => {
        const o = new VolumeObject(field('a'))
        expect(o.customDepthMaterial).toBeUndefined()
        o.material.mode = 'iso'
        o.material.shading = 'surface'
        const d = o.customDepthMaterial as VolumeDepthMaterial
        expect(d.isVolumeDepthMaterial).toBe(true)
        expect(d.defines.VOL_DEPTH_OUTPUT).toBe(1)
        expect(d.defines.VOL_WRITE_DEPTH).toBe(1)
        expect(d.defines.DEPTH_PACKING).toBe(3201)
        expect(d.uniforms).toBe(o.material.uniforms)
        ;(d as any)._syncDefines(3200)
        expect(d.defines.DEPTH_PACKING).toBe(3200)
        expect(d.defines.VOL_LIGHTING).toBeUndefined()
        expect(o.clone().customDepthMaterial).toBeDefined()
        o.dispose()
    })
})

describe('review fixes (#245)', () => {
    test('float volumes are in 0..1 also when the GPU renders them as bytes', () => {
        const run = vi.spyOn(VolumeKernel.prototype, 'run').mockImplementation(() => undefined)
        try {
            for (const floatTargets of [true, false]) {
                const renderer = {
                    extensions: {has: (n: string) => n === 'EXT_color_buffer_float' ? floatTargets : true},
                    // every voxel at density 0.5
                    readRenderTargetPixels: (_t: any, _x: number, _y: number, w: number, h: number, px: Float32Array | Uint8Array) => px.fill(px instanceof Uint8Array ? 255 : 1, 0, w * h * 4).fill(px instanceof Uint8Array ? 127.5 : 0.5),
                } as any
                const v = generateVolume(renderer, {size: [2, 2, 2], glsl: 'float density(vec3 p) { return 0.5; }', precision: 'float'})
                expect(v.data).toBeInstanceOf(Float32Array)
                expect(v.valueRange).toEqual([0, 1])
                expect(v.data[0]).toBeCloseTo(0.5, 2)
            }
            // bytes when asked: 0..255
            const bytes = generateVolume({extensions: {has: () => true}, readRenderTargetPixels: (_t: any, _x: any, _y: any, _w: any, _h: any, px: Uint8Array) => px.fill(128)} as any,
                {size: [2, 2, 2], glsl: 'float density(vec3 p) { return 0.5; }'})
            expect(bytes.data).toBeInstanceOf(Uint8Array)
            expect(bytes.valueRange).toEqual([0, 255])
        } finally {
            run.mockRestore()
        }
    })
})

describe('review fixes (#248)', () => {
    test('a saved volume reloads the field index it was saved with, also 0', async() => {
        const {volumeGLTFExtension: ext} = await import('../../plugins/volume/src/gltf')
        const node = {userData: {rootPathOptions: {fieldIndex: 3}, gltfExtensions: {[VOLUME_GLTF_EXTENSION]: {activeField: 'a', fields: {a: {filePath: 'x.nii'}}}}}, traverse(f: any) { f(this) }}
        await (ext as any).import({} as any).afterRoot({scenes: [node]})
        expect(node.userData.rootPathOptions.fieldIndex).toBe(0)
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

describe('review fixes (#244, second pass)', () => {
    const field = (name: string) => new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], spacing: [1, 1, 1], name, units: 'm'})

    test('the shadow light is kept for each volume sharing the material', () => {
        const scene = new Scene()
        const light = new PointLight()
        light.castShadow = true
        const m = new VolumeMaterial()
        Object.assign(m, {shading: 'surface', shadows: true, emptySpaceSkipping: false})
        const a = new VolumeObject(field('a'), {material: m}), b = new VolumeObject(field('b'), {material: m})
        b.position.set(5, 0, 0)
        scene.add(light, a, b)
        // b has the light at its side, a at its centre (drawn without shadows); a is updated last
        expect(m.isDerivedPending(a)).toBe(true) // not updated yet
        m.updateDerived({extensions: {has: () => true}} as any, 0, {scene, object: b})
        m.updateDerived({extensions: {has: () => true}} as any, 0, {scene, object: a})
        expect((m as any)._derived._shadowLights.get(b)?.type).toBe(2)
        expect((m as any)._derived._shadowLights.get(a)).toBe(null)
        // a has nothing to build; b's light volume is not built yet
        expect(m.isDerivedPending(a)).toBe(false)
        expect(m.isDerivedPending(b)).toBe(true)
    })

    test('the clip planes reach the lighting fields, in texture coordinates', () => {
        const renderer = {localClippingEnabled: true, extensions: {has: () => true}} as any
        const m = new VolumeMaterial()
        const o = new VolumeObject(field('a'), {material: m})
        o.position.set(3, 0, 0)
        // keep x > 3 in the world: the right half of the box
        m.clippingPlanes = [new Plane(new Vector3(1, 0, 0), -3)]
        const clip = (m as any)._derived._textureClipPlanes(o, renderer)
        const plane = new Plane(new Vector3(clip.planes[0], clip.planes[1], clip.planes[2]), clip.planes[3])
        expect(plane.distanceToPoint(new Vector3(0.75, 0.5, 0.5))).toBeGreaterThan(0)
        expect(plane.distanceToPoint(new Vector3(0.25, 0.5, 0.5))).toBeLessThan(0)
        expect(plane.distanceToPoint(new Vector3(0.5, 0.2, 0.9))).toBeCloseTo(0, 6)
        const params = (m as any)._derived._opacityParams(o.data, o, renderer) as VolumeOpacityParams
        expect(opacityParamsKey(params)).not.toBe(opacityParamsKey({...params, clip: undefined}))
        // the kernels get the planes, and the occlusion volume is the object's own
        const ao = new AmbientOcclusionVolume()
        ao.setParams({...params, source: new Data3DTexture(), transferTexture: new DataTexture(), sourceSize: [8, 8, 8], scale: 1, radius: 8})
        const [pass] = (ao as any)._createPasses()
        pass.before()
        expect(pass.kernel.material.defines.VOL_CLIP_PLANES).toBe(1)
        expect(pass.kernel.uniforms.uClipPlanes.value.length).toBe(1)
        ao.dispose()
    })
})

describe('review fixes (#359, second pass)', () => {
    test('a saved field reloads with its field name (the HDU of a FITS file)', async() => {
        const opts: any[] = []
        const p = new VolumePlugin()
        ;(p as any)._viewer = {assetManager: {importer: {importSingle: async(_: string, o: any) => {
            opts.push(o)
            return new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        }}}}
        const o = new VolumeObject(new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'a'}))
        o.pendingFieldLinks = [{name: 'b', filePath: 'cube.fits', fieldName: 'SCI', fieldIndex: 1}]
        await (p as any)._loadFieldLinks(o)
        expect(opts[0]).toMatchObject({fieldName: 'SCI', fieldIndex: 1})
        expect(o.fields.b.fieldName).toBe('SCI')
    })
})

describe('review fixes (#243, third pass)', () => {
    test('a disposed field frees the skip map the material built for it', () => {
        const d = new VolumeData({data: new Uint8Array(16 ** 3), size: [16, 16, 16]})
        const m = new VolumeMaterial({field: d})
        const caches = (m as any)._derived as {_blocks(f: VolumeData): unknown, _emptySpace: Map<VolumeData, unknown>}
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
        const {minMax, emptySpace} = (m as any)._derived._blocks(d)
        ;(minMax as any)._built = true
        ;(m as any)._derived._setEmptySpaceParams(d, emptySpace)
        ;(emptySpace as any)._built = true
        ;(emptySpace as any)._minMaxVersion = minMax.version
        expect(m.isDerivedPending(o)).toBe(false)
        m.transferFunction.opacityPoints = [[0, 0], [0.5, 0], [1, 1]]
        m.transferFunction.setDirty()
        expect(m.isDerivedPending(o)).toBe(true)
    })
})

describe('review fixes (#244, third pass)', () => {
    test('the lighting kernels read the field with the filter of this material, set before they run', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const m = new VolumeMaterial()
        m.emptySpaceSkipping = false
        m.interpolate = false
        // another material drew the field with linear filtering last
        d.interpolate = true
        m.updateDerived({extensions: {has: () => true}} as any, 0, {object: new VolumeObject(d, {material: m})})
        expect(d.interpolate).toBe(false)
        expect(d.texture.magFilter).toBe(NearestFilter)
        // a filter change (another material drawing the field) does not invalidate the lighting fields
        const p = (m as any)._derived._opacityParams(d)
        const key = opacityParamsKey(p)
        d.interpolate = !d.interpolate
        void d.texture
        expect(opacityParamsKey((m as any)._derived._opacityParams(d))).toBe(key)
        // the reads of a lookup are counted in the budget
        expect(opacityReadCost({...p, defines: {VOL_CUBIC: 1}})).toBe(8)
        expect(opacityReadCost({...p, defines: {VOL_CUBIC: 1, VOL_FETCH_LINEAR: 1}})).toBe(64)
        m.dispose()
    })

    test('the depth material uploads the shared uniforms for each draw', () => {
        const o = new VolumeObject(new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]}))
        o.material.mode = 'iso'
        const dm = o.customDepthMaterial as VolumeDepthMaterial
        ;(o.material as any).onBeforeRender = () => undefined
        dm.uniformsNeedUpdate = false
        dm.onBeforeRender({} as any, new Scene(), {} as any, o.geometry as any, o, null as any)
        expect(dm.uniformsNeedUpdate).toBe(true)
        o.dispose()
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

describe('review fixes (#244, fourth pass)', () => {
    test('changing the interpolation builds the lighting fields again', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const m = new VolumeMaterial()
        const p1 = (m as any)._derived._opacityParams(d)
        expect(p1.key).toContain('linear')
        m.interpolate = false
        const p2 = (m as any)._derived._opacityParams(d)
        expect(p2.key).toContain('nearest')
        expect(opacityParamsKey(p2)).not.toBe(opacityParamsKey(p1))
        m.dispose()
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

describe('review fixes (#246, fifth pass)', () => {
    test('the material tells when the field it draws changes, or its data', () => {
        const mk = (name: string) => new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name, units: 'm'})
        const a = mk('a'), b = mk('b')
        const o = new VolumeObject([a, b])
        o.activeField = 'a'
        const m = o.material
        m.emptySpaceSkipping = false
        const seen: any[] = []
        ;(m as any).addEventListener('lastFieldChange', (e: any) => seen.push(e.field))
        const renderer = {extensions: {has: () => true}} as any
        m.updateDerived(renderer, 0, {object: o})
        expect(seen).toEqual([a])
        o.activeField = 'b'
        m.updateDerived(renderer, 0, {object: o})
        expect(seen).toEqual([a, b])
        b.setDirty()
        expect(seen).toEqual([a, b, b])
        a.setDirty() // not drawn now
        expect(seen).toEqual([a, b, b])
        o.dispose()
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

describe('review fixes (#244, sixth pass)', () => {
    test('the occlusion volume is per volume object, and pending is that of the object', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const a = new VolumeObject(d)
        const m = a.material as any
        const b = new VolumeObject(d, {material: a.material})
        Object.assign(m, {shading: 'hybrid', ambientOcclusion: true, shadows: false})
        const renderer = {extensions: {has: () => true}}
        m._derived._updateLighting(renderer, 0, d, {object: a})
        m._derived._updateLighting(renderer, 0, d, {object: b})
        expect(m._derived._aoVolumes.get(a)).toBeDefined()
        expect(m._derived._aoVolumes.get(b)).toBeDefined()
        expect(m._derived._aoVolumes.get(a)).not.toBe(m._derived._aoVolumes.get(b))
        expect(m._derived._lightingPendingFor(a)).toBe(true)
        a.dispose()
        b.dispose()
    })
})

describe('review fixes (#246, sixth pass)', () => {
    test('a disposed material stops listening to the field it drew, and listens again when drawn again', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const o = new VolumeObject(d)
        const m = o.material
        m.emptySpaceSkipping = false
        const renderer = {extensions: {has: () => true}} as any
        const seen: any[] = []
        ;(m as any).addEventListener('lastFieldChange', (e: any) => seen.push(e.field))
        m.updateDerived(renderer, 0, {object: o})
        expect(seen).toEqual([d])
        m.dispose()
        d.setDirty()
        expect(seen).toEqual([d])
        m.updateDerived(renderer, 0, {object: o})
        d.setDirty()
        expect(seen).toEqual([d, d, d])
        o.dispose()
    })
})

describe('review fixes (#244, seventh pass)', () => {
    test('the global clip planes of the renderer reach the lighting fields, each cutting on its own', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const m = new VolumeMaterial()
        const o = new VolumeObject(d, {material: m})
        const globalPlane = new Plane(new Vector3(0, 1, 0), 0)
        // global planes only (no local clipping)
        let clip = (m as any)._derived._textureClipPlanes(o, {clippingPlanes: [globalPlane], localClippingEnabled: false})
        expect(clip.planes.length).toBe(4)
        expect(clip.unionCount).toBe(1)
        // with the material's planes in intersection: the global one on its own, the material's together
        m.clippingPlanes = [new Plane(new Vector3(1, 0, 0), 0), new Plane(new Vector3(0, 0, 1), 0)]
        m.clipIntersection = true
        clip = (m as any)._derived._textureClipPlanes(o, {clippingPlanes: [globalPlane], localClippingEnabled: true})
        expect(clip.planes.length).toBe(12)
        expect(clip.unionCount).toBe(1)
        const ao = new AmbientOcclusionVolume()
        ao.setParams({...(m as any)._derived._opacityParams(d, o, {clippingPlanes: [globalPlane], localClippingEnabled: true}), source: new Data3DTexture(), transferTexture: new DataTexture(), sourceSize: [8, 8, 8], scale: 1, radius: 8})
        const [pass] = (ao as any)._createPasses()
        pass.before()
        expect(pass.kernel.material.defines.VOL_CLIP_PLANES).toBe(3)
        expect(pass.kernel.uniforms.uClipUnion.value).toBe(1)
        ao.dispose()
        // a material that does not clip: none
        m.clipping = false
        expect((m as any)._derived._textureClipPlanes(o, {clippingPlanes: [globalPlane]})).toBeUndefined()
    })
})

describe('review fixes (#244, seventh pass): extension hooks in the lighting kernels', () => {
    // hides the top half: in the march and, with lightingKernels, in the shadow and occlusion volumes
    const hideTop = (lightingKernels?: boolean) => ({
        uuid: 'hide-top', isCompatible: () => true, lightingKernels,
        extraDefines: {VOL_CUSTOM_CLASSIFY: 1},
        extraUniforms: {uCut: {value: 0.5}},
        parsFragmentSnippet: 'uniform float uCut;\nvec4 volClassify(float v, vec3 uvw) { vec4 c = volClassifyTransfer(v); return uvw.y > uCut ? vec4(c.rgb, 0.0) : c; }',
    }) as any

    test('an extension whose hooks are not for the kernels turns the lighting fields off', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const o = new VolumeObject(d)
        const m = o.material as any
        Object.assign(m, {shading: 'hybrid', ambientOcclusion: true, shadows: true})
        m.registerMaterialExtensions([hideTop()])
        expect(m._derived._kernelExtensions()).toBeNull()
        expect(m._derived._lightingPendingFor(o)).toBe(false)
        m._derived._shadowLights.set(o, {type: 0, index: 0})
        m._derived._updateLighting({extensions: {has: () => true}}, 100, d, {object: o, scene: {}})
        expect(m._derived._shadowLights.get(o)).toBeNull()
        expect(m._derived._aoVolumes.size).toBe(0)
        o.dispose()
    })

    test('the kernels get the extension as the material does, and are built again when its uniform changes', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const o = new VolumeObject(d)
        const m = o.material as any
        const ext = hideTop(true)
        m.registerMaterialExtensions([ext])
        expect(m._derived._kernelExtensions()).toEqual([ext])
        const params = m._derived._opacityParams(d, o) as VolumeOpacityParams
        expect(params.extensions).toEqual([ext])
        expect(params.defines.VOL_CUSTOM_CLASSIFY).toBe(1)
        const ao = new AmbientOcclusionVolume()
        ao.setParams({...params, sourceSize: [8, 8, 8], scale: 1, radius: 8})
        const [pass] = (ao as any)._createPasses()
        const kernel = pass.kernel
        expect(kernel.extensions).toEqual([ext])
        expect(kernel.material.defines.VOL_CUSTOM_CLASSIFY).toBe(1)
        // compiled by the core extender: its snippet before main, its uniform shared, in the program key
        const shader = {fragmentShader: kernel.material.fragmentShader, vertexShader: kernel.material.vertexShader, uniforms: {...kernel.material.uniforms}}
        kernel.material.onBeforeCompile(shader, {} as any)
        expect(shader.fragmentShader).toContain('uvw.y > uCut')
        expect(shader.fragmentShader.indexOf('uvw.y > uCut')).toBeLessThan(shader.fragmentShader.indexOf('void main()'))
        expect((shader.uniforms as any).uCut).toBe(ext.extraUniforms.uCut)
        expect(kernel.material.customProgramCacheKey()).toContain('hide-top')
        const key = opacityParamsKey(params)
        ext.extraUniforms.uCut.value = 0.25
        expect(opacityParamsKey(m._derived._opacityParams(d, o))).not.toBe(key)
        // the extension removed: the kernel goes back to its own program
        m.unregisterMaterialExtensions([ext])
        expect(m._derived._kernelExtensions()).toBeUndefined()
        ao.setParams({...m._derived._opacityParams(d, o), sourceSize: [8, 8, 8], scale: 1, radius: 8})
        ;(ao as any)._createPasses()
        expect(kernel.extensions).toEqual([])
        expect(kernel.material.defines.VOL_CUSTOM_CLASSIFY).toBeUndefined()
        ao.dispose()
        o.dispose()
    })
})

describe('review fixes (#246, seventh pass)', () => {
    test('a range set to the data range stays when another field is drawn', () => {
        const a = new VolumeData({data: new Uint8Array([0, 10, 0, 0, 0, 0, 0, 0]), size: [2, 2, 2], name: 'a'})
        const b = new VolumeData({data: new Uint8Array([0, 200, 0, 0, 0, 0, 0, 0]), size: [2, 2, 2], name: 'b'})
        const o = new VolumeObject([a, b])
        const m = o.material
        m.emptySpaceSkipping = false
        const renderer = {extensions: {has: () => true}} as any
        m.updateDerived(renderer, 0, {object: o})
        expect(m.rangeFollowsData).toBe(true)
        m.setRange(0, 10) // the data range of a, set by hand (an undo of Fit)
        expect(m.rangeFollowsData).toBe(false)
        o.activeField = 'b'
        m.updateDerived(renderer, 0, {object: o})
        expect([m.range.x, m.range.y]).toEqual([0, 10])
        expect(m.effectiveRange(b)).toEqual([0, 10])
        o.dispose()
    })

    test('disposing the material disposes its editors', () => {
        const m = new VolumeMaterial() as any
        let disposed = 0
        m._editor = {dispose: () => disposed++}
        m._uiEditor = {dispose: () => disposed++}
        m.dispose()
        expect(disposed).toBe(2)
        expect(m._editor).toBeUndefined()
        expect(m._uiEditor).toBeUndefined()
    })
})

describe('the derived fields of a material', () => {
    test('a volume that no longer uses the material frees its light and occlusion volumes', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const o = new VolumeObject(d)
        const m = o.material as any
        Object.assign(m, {shading: 'hybrid', ambientOcclusion: true})
        m._derived._updateLighting({extensions: {has: () => true}}, 0, d, {object: o})
        const ao = m._derived._aoVolumes.get(o)
        expect(ao).toBeDefined()
        let disposed = false
        ao.dispose = () => { disposed = true }
        m.dispatchEvent({type: 'removeFromMesh', object: o})
        expect(disposed).toBe(true)
        expect(m._derived._aoVolumes.has(o)).toBe(false)
        expect(m._derived._shadowLights.has(o)).toBe(false)
        o.dispose()
    })
})

describe('review of the voxel model refactor', () => {
    test('a kernel compiles again when a hook extension changes its code (setDirty), with the same defines', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        const o = new VolumeObject(d)
        const m = o.material as any
        const ext = {uuid: 'cut', isCompatible: () => true, lightingKernels: true, extraDefines: {VOL_CUSTOM_CLASSIFY: 1},
            parsFragmentSnippet: 'vec4 volClassify(float v, vec3 uvw) { return volClassifyTransfer(v); }'} as any
        m.registerMaterialExtensions([ext])
        const ao = new AmbientOcclusionVolume()
        const set = () => {
            ao.setParams({...m._derived._opacityParams(d, o), sourceSize: [8, 8, 8], scale: 1, radius: 8})
            return (ao as any)._createPasses()[0].kernel.material
        }
        const kernel = set()
        const v0 = kernel.version
        set()
        expect(kernel.version).toBe(v0) // nothing changed: no recompile
        ext.parsFragmentSnippet = 'vec4 volClassify(float v, vec3 uvw) { return vec4(0.0); }'
        ext.setDirty() // as an extension does after changing its code
        set()
        expect(kernel.version).toBeGreaterThan(v0)
        ao.dispose()
        o.dispose()
    })

    test('the light and occlusion volumes of a volume go when its field is disposed, it is disposed, or it leaves the scene', () => {
        const make = () => {
            const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
            const o = new VolumeObject(d)
            const m = o.material as any
            Object.assign(m, {shading: 'hybrid', ambientOcclusion: true})
            m._derived._updateLighting({extensions: {has: () => true}}, 0, d, {object: o})
            expect(m._derived._aoVolumes.has(o)).toBe(true)
            return {d, o, m}
        }
        const a = make()
        a.d.dispose()
        expect(a.m._derived._aoVolumes.has(a.o)).toBe(false)
        const b = make()
        const material = b.m
        b.o.dispose()
        expect(material._derived._aoVolumes.has(b.o)).toBe(false)
        const c = make()
        const plugin = new VolumePlugin() as any
        plugin.volumes.add(c.o)
        plugin._objectRemove({object: c.o})
        expect(c.m._derived._aoVolumes.has(c.o)).toBe(false)
    })
})

describe('review fixes (#248, eighth pass)', () => {
    test('the orientation is that of the field the material shows', () => {
        const mk = (name: string, direction: Matrix3) => {
            const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name, units: 'm'})
            d.direction = direction
            return d
        }
        // a: axis aligned; b: turned 90 degrees about the patient's z (its i axis along y)
        const a = mk('a', new Matrix3())
        const b = mk('b', new Matrix3().set(0, -1, 0, 1, 0, 0, 0, 0, 1))
        const o = new VolumeObject([a, b])
        const fromA = o.quaternion.clone()
        o.material.sourceField = 'b'
        o.applyOrientation()
        expect(o.quaternion.angleTo(fromA)).toBeCloseTo(Math.PI / 2, 5)
        // the same as a volume of b alone
        const alone = new VolumeObject(mk('b', b.direction!.clone()))
        expect(o.quaternion.angleTo(alone.quaternion)).toBeCloseTo(0, 5)
        o.dispose()
        alone.dispose()
    })
})
