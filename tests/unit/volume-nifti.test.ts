import {describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {Matrix3, Vector3} from 'three'
import {niftiScale, parseNiftiHeader, readNifti} from '../../plugins/volume/src/loaders/nifti'
import {nrrdSpaceToRas, rasDirection, VolumeData} from '../../plugins/volume/src/VolumeData'
import {VolumeObject} from '../../plugins/volume/src/VolumeObject'

const dir = join(__dirname, 'fixtures/nifti')
const file = (name: string) => {
    const b = readFileSync(join(dir, name))
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
// what nibabel reads from each file, see fixtures/nifti/make.py
const expected = JSON.parse(readFileSync(join(dir, 'expect.json'), 'utf8')) as Record<string, {shape: number[], affine: number[][], min: number, max: number, v: number, idx: number}>

describe('NIfTI reader', () => {
    for (const [name, e] of Object.entries(expected)) {
        test(`${name}: size, values and the voxel to RAS transform as nibabel`, () => {
            const d = readNifti(file(name), {frame: name.includes('frame') ? 1 : 0})
            expect(d.size).toEqual(e.shape)
            expect(d.valueRange[0]).toBeCloseTo(e.min, 3)
            expect(d.valueRange[1]).toBeCloseTo(e.max, 3)
            expect((d.data as any)[e.idx]).toBeCloseTo(e.v, 3)
            // direction * spacing is the 3x3 part of the affine, origin its last column
            const m = d.direction!.elements
            for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) expect(m[c * 3 + r] * d.spacing[c]).toBeCloseTo(e.affine[r][c], 4)
            expect(d.origin![0]).toBeCloseTo(e.affine[0][3], 4)
            expect(d.origin![2]).toBeCloseTo(e.affine[2][3], 4)
        })
    }

    test('header details: endianness, version, scaling to integers, labels', () => {
        expect(parseNiftiHeader(file('q_lps_be.nii')).littleEndian).toBe(false)
        expect(parseNiftiHeader(file('n2_4d_frame.nii')).version).toBe(2)
        // int16 * 1 - 1024 fits an int16: no float copy
        expect(readNifti(file('q_lps_be.nii')).data).toBeInstanceOf(Int16Array)
        expect(niftiScale(new Uint16Array([0, 60000]), 1, -1024)).toBeInstanceOf(Float32Array)
        expect(Array.from(niftiScale(new Uint8Array([0, 10]), 0.5, 1))).toEqual([1, 6])
        expect(readNifti(file('labels.nii')).interpolate).toBe(false)
        expect(() => readNifti(file('n2_4d_frame.nii'), {frame: 3})).toThrow(/frame 3/)
        expect(() => readNifti(new ArrayBuffer(400))).toThrow(/not a NIfTI/)
    })
})

describe('Volume orientation', () => {
    const grid = (direction?: Matrix3) => {
        const d = new VolumeData({data: new Uint8Array(8), size: [2, 2, 2]})
        d.direction = direction
        return d
    }
    const axis = (o: VolumeObject, v: Vector3) => v.clone().multiply(o.scale).applyQuaternion(o.quaternion).round().toArray().map(x => x + 0) // no -0

    test('LPS scan with identity axes: the head up, the face to +z, the left to +x (a quarter turn about x)', () => {
        const s = nrrdSpaceToRas('left-posterior-superior')!
        const o = new VolumeObject(grid(rasDirection([[s[0], 0, 0], [0, s[1], 0], [0, 0, s[2]]])))
        expect(axis(o, new Vector3(1, 0, 0))).toEqual([1, 0, 0]) // i: patient left
        expect(axis(o, new Vector3(0, 1, 0))).toEqual([0, 0, -1]) // j: posterior, away from the face
        expect(axis(o, new Vector3(0, 0, 1))).toEqual([0, 1, 0]) // k: superior
        expect(o.rotation.x).toBeCloseTo(-Math.PI / 2)
    })

    test('a mirrored grid (LAS axes, as radiological NIfTI) gets a negative x scale; voxel axes undo it all', () => {
        const las = () => rasDirection([[-1, 0, 0], [0, 1, 0], [0, 0, 1]])
        const o = new VolumeObject(grid(las()))
        o.scale.setScalar(2)
        o.applyOrientation(false)
        expect(o.scale.x).toBe(-2)
        expect(axis(o, new Vector3(1, 0, 0))).toEqual([2, 0, 0]) // i: patient left, +x
        expect(axis(o, new Vector3(0, 1, 0))).toEqual([0, 0, 2]) // j: anterior, +z
        expect(axis(o, new Vector3(0, 0, 1))).toEqual([0, 2, 0]) // k: superior, +y
        o.setOrientation('data')
        expect(o.scale.toArray()).toEqual([2, 2, 2])
        expect(o.quaternion.toArray()).toEqual([0, 0, 0, 1])
    })

    test('no patient space: no rotation; the option, the UI and copies', () => {
        expect(new VolumeObject(grid()).quaternion.toArray()).toEqual([0, 0, 0, 1])
        const o = new VolumeObject(grid(rasDirection([[-1, 0, 0], [0, 1, 0], [0, 0, 1]])), {orientation: 'data'})
        expect(o.quaternion.toArray()).toEqual([0, 0, 0, 1])
        const ui = (o as any).uiConfig.children.find((c: any) => c.label === 'Orientation')
        expect(ui.property).toEqual([o, 'orientation'])
        o.orientation = 'anatomical'
        ui.onChange()
        expect(o.scale.x).toBeLessThan(0)
        expect(o.clone().orientation).toBe('anatomical')
    })
})
