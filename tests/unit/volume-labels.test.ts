import {describe, expect, test} from 'vitest'
import {Color, DataUtils, HalfFloatType, Matrix3, NearestFilter, UnsignedByteType, Vector3} from 'three'
import {LabelTable} from '../../plugins/volume/src/LabelTable'
import {parseLabelTable, toSlicerColorTable} from '../../plugins/volume/src/library/labelFormats'
import {slicerSegments, VolumeData} from '../../plugins/volume/src/VolumeData'
import {VolumeMaterial} from '../../plugins/volume/src/VolumeMaterial'
import {VolumeObject} from '../../plugins/volume/src/VolumeObject'
import {opacityKernelGLSL, opacityParamsKey} from '../../plugins/volume/src/derived/opacityParams'
import {volumeLoadResult} from '../../plugins/volume/src/loaders/common'

const srgb = (c: Color) => {
    const o = {r: 0, g: 0, b: 0}
    c.getRGB(o, 'srgb')
    return [o.r, o.g, o.b].map(x => Math.round(x * 255))
}

describe('label table', () => {
    test('defaults, set, hide, showOnly, and the lookup texture', () => {
        const t = new LabelTable()
        expect(t.get(0).visible).toBe(false) // background
        expect(t.get(5).visible).toBe(true)
        expect(srgb(t.get(5).color)).not.toEqual(srgb(t.get(6).color))
        t.set(17, {name: 'Hippocampus', color: '#ff8000', opacity: 0.5})
        const tex = t.texture(300)
        expect(tex.image.width).toBe(256)
        expect(tex.image.height).toBe(2) // ids 0..511
        const px = (id: number) => Array.from((tex.image.data as Uint8Array).slice(id * 4, id * 4 + 4))
        expect(px(17)).toEqual([255, 128, 0, 128]) // sRGB bytes, opacity in A
        expect(px(0)[3]).toBe(0)
        expect(px(300)[3]).toBe(255)
        const v = t.version
        t.hide(17)
        expect(t.version).toBeGreaterThan(v)
        expect(Array.from((t.texture(300).image.data as Uint8Array).slice(68, 72))[3]).toBe(0)
        t.showOnly([5])
        const d = t.texture(300).image.data as Uint8Array
        expect(d[5 * 4 + 3]).toBe(255)
        expect(d[6 * 4 + 3]).toBe(0) // not set, hidden by showOnly
        expect(t.get(6).visible).toBe(false)
        expect(d[17 * 4 + 3]).toBe(0)
        t.showAll()
        expect((t.texture(300).image.data as Uint8Array)[6 * 4 + 3]).toBe(255)
        const copy = new LabelTable().fromJSON(JSON.parse(JSON.stringify(t.toJSON())))
        expect(copy.get(17).name).toBe('Hippocampus')
        expect(srgb(copy.get(17).color)).toEqual([255, 128, 0])
        expect(tex.magFilter).toBe(NearestFilter)
        t.dispose()
    })

    test('files: NiiVue, ITK-SNAP, Slicer and FreeSurfer tables', () => {
        const niivue = parseLabelTable(JSON.stringify({R: [0, 255, 0], G: [0, 0, 255], B: [0, 0, 0], I: [0, 3, 7], labels: ['bg', 'red', 'green']}))
        expect(niivue.format).toBe('niivue')
        expect(niivue.labels.map(l => l[0])).toEqual([0, 3, 7])
        expect(niivue.labels[0][1].visible).toBe(false) // alpha 0 for id 0
        expect(niivue.labels[1][1]).toMatchObject({name: 'red', opacity: 1, visible: true})
        const snap = parseLabelTable('# ITK-SNAP Label Description File\n0 0 0 0 0 0 0 "Clear Label"\n4 193 166 143 1 1 1 "FI - 10329"\n9 10 20 30 0.5 0 1 "hidden one"\n')
        expect(snap.format).toBe('itksnap')
        expect(snap.labels[1]).toEqual([4, expect.objectContaining({name: 'FI - 10329', opacity: 1, visible: true})])
        expect(snap.labels[2][1]).toMatchObject({opacity: 0.5, visible: false})
        const slicer = parseLabelTable('# Color table file\n0 Background 0 0 0 0\n1 tissue 128 174 128 255\n2 left lung 241 214 145 128\n')
        expect(slicer.format).toBe('slicer')
        expect(slicer.labels[2][1]).toMatchObject({name: 'left lung', visible: true})
        expect(slicer.labels[2][1].opacity).toBeCloseTo(128 / 255)
        const fs = parseLabelTable('#$Id: FreeSurferColorLUT.txt\n#No. Label Name:                            R   G   B   A\n0   Unknown   0   0   0   0\n17  Left-Hippocampus   220 216  20 0\n')
        expect(fs.format).toBe('freesurfer')
        expect(fs.labels[1][1]).toMatchObject({name: 'Left-Hippocampus', opacity: 1}) // A is the transparency
        expect(fs.labels[0][1].visible).toBe(false)
        const t = new LabelTable().setAll(slicer.labels)
        const back = parseLabelTable(toSlicerColorTable(t.ids.map(id => [id, t.get(id)])), 'slicer')
        expect(back.labels[1][1].name).toBe('tissue')
        expect(srgb(new Color(back.labels[1][1].color as string))).toEqual([128, 174, 128])
    })

    test('3D Slicer segmentation header', () => {
        const header = {Segment0_ID: '=Segment_1', Segment0_Name: '=liver', Segment0_Color: '=0.5 0.25 1', Segment0_LabelValue: '=3', Segment0_Layer: '=0',
            Segment1_ID: '=Segment_2', Segment1_Name: '=other layer', Segment1_LabelValue: '=1', Segment1_Layer: '=1'}
        const s = slicerSegments(header)
        expect(s.length).toBe(1)
        expect(s[0][0]).toBe(3)
        expect(s[0][1].name).toBe('liver')
        expect(srgb(new Color(s[0][1].color as string))).toEqual([128, 64, 255])
    })
})

describe('label maps', () => {
    test('stored exactly, picked when downsampled, ids listed', () => {
        const ids = new Uint16Array([0, 3, 3, 2047, 0, 9, 9, 9])
        const d = new VolumeData({data: ids, size: [2, 2, 2]})
        d.labelMap = true
        expect(d.interpolate).toBe(false)
        expect(d.resolvedGpuFormat).toBe('r16f')
        const tex = d.texture
        expect(tex.type).toBe(HalfFloatType)
        expect(Array.from(tex.image.data as Uint16Array).map(h => DataUtils.fromHalfFloat(h))).toEqual(Array.from(ids))
        expect(d.textureRange).toEqual([0, 1])
        expect(tex.magFilter).toBe(NearestFilter)
        expect(d.labelIds).toEqual([0, 3, 9, 2047])
        const big = new VolumeData({data: new Int32Array([0, 5000, 1, 2, 3, 4, 5, 6]), size: [2, 2, 2]})
        big.labelMap = true
        expect(big.resolvedGpuFormat).toBe('r32f')
        expect((big.texture.image.data as Float32Array)[1]).toBe(5000)
        const u8 = new VolumeData({data: new Uint8Array([0, 200, 1, 2, 3, 4, 5, 6]), size: [2, 2, 2]})
        u8.labelMap = true
        expect(u8.texture.type).toBe(UnsignedByteType)
        expect(u8.textureRange).toEqual([0, 255])
        // downsampled: the middle voxel of each texel, never an average
        const n = 8
        const data = new Uint8Array(n * n * n)
        for (let i = 0; i < data.length; i++) data[i] = (i % 2) * 7 + 1 // 1 and 8 alternate
        const ds = new VolumeData({data, size: [n, n, n], maxGpuBytes: 64})
        ds.labelMap = true
        const vals = new Set(Array.from(ds.texture.image.data as Uint8Array))
        for (const v of vals) expect([1, 8]).toContain(v)
        for (const x of [d, big, u8, ds]) x.dispose()
    })

    test('loaders show a label map with its labels; the material reads labels in the march and the lighting', () => {
        const d = new VolumeData({data: new Uint8Array([0, 1, 2, 3, 0, 1, 2, 3]), size: [2, 2, 2], name: 'seg'})
        d.labelMap = true
        d.labelLooks = [[2, {name: 'two', color: '#00ff00'}]]
        const o = volumeLoadResult(d, '', {}) as VolumeObject
        const m = o.material
        expect(m.labelField).toBe('seg')
        expect(m.labels.get(2).name).toBe('two')
        expect(m.defines.VOL_LABELS).toBe(1)
        expect(m.fragmentShader).toContain('vec4 volLabel(vec3 uvw)')
        // the lighting kernels classify with the same code (classify.glsl): labels over the scan, or alone
        expect(opacityKernelGLSL).toContain('vec4 volLabel(vec3 uvw)')
        expect(opacityKernelGLSL).toMatch(/if\s*\(uLabelsOnly\s*>\s*0\.5\)\s*return volLabel\(uvw\);/)
        expect(m.resolveLabelField(o)).toBe(d)
        const json = m.toJSON(undefined, true)
        expect(json.labels.labels[0][0]).toBe(2)
        const m2 = new VolumeMaterial().fromJSON(json, undefined, true)!
        expect(m2.labels.get(2).name).toBe('two')
        expect(m2.labelField).toBe('seg')
        expect(m.clone().labels.get(2).name).toBe('two')
        // skipping is off with labels (the maps do not know them)
        expect((m as any)._derived._usesMinMax()).toBe(false)
        const key = opacityParamsKey((m as any)._derived._opacityParams(d, o))
        m.labelOpacity = 0.5
        ;(m as any)._derived._labelVolumes.set(d, {texture: {isTexture: true, uuid: 'x', version: 0}, version: 1})
        expect(opacityParamsKey((m as any)._derived._opacityParams(d, o))).not.toBe(key)
        ;(m as any)._derived._labelVolumes.delete(d)
        // smoothing builds the colour volume again
        const lcv = (m as any)._derived._labelVolume(d)
        const k1 = lcv._key
        m.labelSmoothing = false
        ;(m as any)._derived._labelVolume(d)
        expect(lcv._key).not.toBe(k1)
        expect(m.clone().labelSmoothing).toBe(false)
        o.dispose()
        m2.dispose()
    })

    test('a label map on another grid lines up by the patient space', () => {
        const scan = new VolumeData({data: new Uint8Array(4 * 4 * 4), size: [4, 4, 4], spacing: [1, 1, 1]})
        scan.direction = new Matrix3()
        scan.origin = [0, 0, 0]
        // half the resolution, starting one scan voxel along x
        const labels = new VolumeData({data: new Uint8Array(2 * 2 * 2), size: [2, 2, 2], spacing: [2, 2, 2]})
        labels.direction = new Matrix3()
        labels.origin = [1.5, 0.5, 0.5]
        const m = new VolumeMaterial()
        const t = m.labelTransform(scan, labels)
        // the centre of scan voxel (1, 0, 0) -> its patient position (1, 0, 0)
        const p = new Vector3((1 + 0.5) / 4, 0.5 / 4, 0.5 / 4).applyMatrix4(scan.patientMatrix!)
        expect(p.toArray().map(x => +x.toFixed(6))).toEqual([1, 0, 0])
        // the centre of label voxel 0 is at x 1.5 -> label uvw 0.25
        const q = new Vector3((1.5 + 0.5) / 4, 0.5 / 4, 0.5 / 4).applyMatrix4(t)
        expect(q.x).toBeCloseTo(0.25)
        expect(m.labelTransform(scan, new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})).equals(new (t.constructor as any)())).toBe(true)
        m.dispose()
    })
})

describe('review fixes (#250)', () => {
    test('label precision comes from the ids in the data, not the value range', () => {
        const d = new VolumeData({data: new Uint16Array([0, 2049, 1, 2, 3, 4, 5, 6]), size: [2, 2, 2], valueRange: [0, 2048]})
        d.labelMap = true
        expect(d.resolvedGpuFormat).toBe('r32f')
        expect((d.texture.image.data as Float32Array)[1]).toBe(2049)
        d.setData({data: new Uint16Array([0, 7, 1, 2, 3, 4, 5, 6]), size: [2, 2, 2], valueRange: [0, 4000]})
        expect(d.resolvedGpuFormat).toBe('r16f')
    })

    test('length units in metres', async() => {
        const {unitInMetres} = await import('../../plugins/volume/src/VolumeData')
        expect(['mm', 'Millimetres', 'µm', 'microns', 'Å', 'nm', 'inches', 'm'].map(unitInMetres)).toEqual([1e-3, 1e-3, 1e-6, 1e-6, 1e-10, 1e-9, 0.0254, 1])
        expect(['px', 'ms', 's', '', 'voxels'].map(unitInMetres)).toEqual([undefined, undefined, undefined, undefined, undefined])
    })

    test('label maps in other units line up (mm scan, m labels)', () => {
        const scan = new VolumeData({data: new Uint8Array(4 * 4 * 4), size: [4, 4, 4], spacing: [1, 1, 1], units: 'mm'})
        scan.direction = new Matrix3()
        scan.origin = [0, 0, 0]
        // the same grid as the scan, in metres
        const labels = new VolumeData({data: new Uint8Array(4 * 4 * 4), size: [4, 4, 4], spacing: [0.001, 0.001, 0.001], units: 'm'})
        labels.direction = new Matrix3()
        labels.origin = [0, 0, 0]
        const m = new VolumeMaterial()
        const q = new Vector3(0.375, 0.625, 0.875).applyMatrix4(m.labelTransform(scan, labels))
        expect(q.toArray().map(x => +x.toFixed(6))).toEqual([0.375, 0.625, 0.875])
        m.dispose()
    })

    test('the lookup table covers the largest id in the data, not the value range', () => {
        const m = new VolumeMaterial()
        const d = new VolumeData({data: new Uint16Array([0, 5000, 1, 2, 3, 4, 5, 6]), size: [2, 2, 2], valueRange: [0, 100]})
        d.labelMap = true
        const lcv = (m as any)._derived._labelVolume(d)
        const table = lcv._params.table
        expect(table.image.width * table.image.height).toBeGreaterThan(5000)
        m.dispose()
    })

    test('a label map reports the extent of its ids, so its block ranges are not clamped to 1', () => {
        const d = new VolumeData({data: new Uint16Array([0, 3, 12, 1, 0, 0, 0, 0]), size: [2, 2, 2]})
        d.labelMap = true
        expect(d.textureOutsideUnitRange).toBe(true)
        expect(d.textureExtent).toEqual([0, 12])
    })

    test('a restored context rebuilds the label colour volumes', () => {
        const m = new VolumeMaterial()
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        d.labelMap = true
        const lcv = (m as any)._derived._labelVolume(d)
        ;(lcv as any)._built = true
        m.invalidateDerived()
        expect(lcv.ready).toBe(false)
        m.dispose()
    })
})

describe('review fixes (#250, fifth pass)', () => {
    test('a shared material sets labels-only per volume, also while the label colours are built', () => {
        const seg = new VolumeData({data: new Uint8Array([0, 1, 1, 0, 0, 2, 0, 0]), size: [2, 2, 2], name: 'seg'})
        seg.labelMap = true
        const scan = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'scan'})
        const labelsOnly = new VolumeObject(seg)
        const m = labelsOnly.material
        m.labelField = 'seg'
        const plain = new VolumeObject(scan, {material: m})
        const renderer = {getRenderTarget: () => null, getDrawingBufferSize: (v: any) => v.set(1, 1), extensions: {has: () => true}} as any
        const draw = (o: VolumeObject) => m.onBeforeRender(renderer, null as any, {near: 0.1, far: 10} as any, o.geometry, o, null as any)
        const u = m.uniforms as any
        draw(labelsOnly)
        expect(u.uLabelsOnly.value).toBe(1)
        draw(plain)
        expect(u.uLabelsOnly.value).toBe(0)
        expect(u.uLabelReady.value).toBe(0)
        labelsOnly.dispose()
        plain.dispose()
    })
})

describe('review fixes (#250, sixth pass)', () => {
    test('volumes sharing a material and a scan, one with labels, get the labels in their lighting fields', () => {
        const scan = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'scan'})
        const seg = new VolumeData({data: new Uint8Array([0, 1, 1, 0, 0, 2, 0, 0]), size: [2, 2, 2], name: 'seg'})
        seg.labelMap = true
        const withLabels = new VolumeObject([scan, seg])
        withLabels.activeField = 'scan'
        const m = withLabels.material as any
        m.labelField = 'seg'
        const plain = new VolumeObject(scan, {material: withLabels.material})
        // until the label colours are built both read the scan alone; then each has its own labels in its opacity
        expect(m._derived._opacityParams(scan, withLabels).key).toBe(m._derived._opacityParams(scan, plain).key)
        m._derived._labelVolumes.set(seg, {texture: {isTexture: true, uuid: 'colours', version: 0}, version: 1, dispose() {}})
        const a = m._derived._opacityParams(scan, withLabels)
        const b = m._derived._opacityParams(scan, plain)
        expect(a.defines.VOL_LABELS).toBe(1)
        expect(a.classify.uLabelReady).toBe(1)
        expect(a.classify.uLabelMap.uuid).toBe('colours')
        expect(a.classify.uLabelsOnly).toBe(0)
        expect(b.classify.uLabelReady).toBe(0)
        expect(a.key).not.toBe(b.key)
        m._derived._labelVolumes.clear()
        withLabels.dispose()
        plain.dispose()
    })
})

describe('review of the voxel model refactor (#250)', () => {
    test('another mode does not build the lighting fields again, unless labels are read in it', () => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'scan'})
        const o = new VolumeObject(d)
        const m = o.material as any
        const key = () => m._derived._opacityParams(d, o).key
        const composite = key()
        m.mode = 'mip'
        expect(key()).toBe(composite)
        expect(m._derived._opacityParams(d, o).defines.VOLUME_MODE).toBeUndefined()
        // with labels the mode decides whether they are read
        m.labelField = 'seg'
        const mip = key()
        m.mode = 'composite'
        expect(key()).not.toBe(mip)
        expect(m._derived._opacityParams(d, o).defines.VOLUME_MODE).toBe(0)
        o.dispose()
    })
})

describe('review fixes (#250, ninth pass)', () => {
    test('the lighting fields get the budget the label colours left', () => {
        const scan = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'scan'})
        const seg = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], name: 'seg'})
        seg.labelMap = true
        const o = new VolumeObject([scan, seg])
        o.activeField = 'scan'
        const m = o.material as any
        m.labelField = 'seg'
        m.emptySpaceSkipping = false
        // the colour volume spends the whole budget
        m._derived._labelVolume = () => ({version: 0, ready: false, update: (_r: any, budget: number) => budget})
        const budgets: number[] = []
        m._derived._updateLighting = (_r: any, budget: number) => { budgets.push(budget); return 0 }
        const spent = m._derived.update({extensions: {has: () => true}}, 100, scan, {object: o})
        expect(budgets).toEqual([0])
        expect(spent).toBe(100)
        o.dispose()
    })
})
