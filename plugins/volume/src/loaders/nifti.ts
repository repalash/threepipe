import {gunzipSync, TypedArray} from 'threepipe'
import {rasDirection, VolumeData} from '../VolumeData'
import {RawArrayType, readRawValues} from './rawData'

// NIfTI-1 and NIfTI-2 (.nii, .nii.gz): the header layouts and the voxel to RAS transform are ported from
// nifti-reader-js (MIT, rii-mango), following nifti1.h and nifti2.h of the NIfTI DFWG. The choice between the sform
// and the qform is the one of nibabel (`get_best_affine`): the sform when its code is set, else the qform.

/**
 * The parts of a NIfTI header the reader uses, in both versions.
 */
export interface NiftiHeader {
    version: 1 | 2
    littleEndian: boolean
    /** `dim[0..7]`: the number of dimensions, then the size along each. */
    dims: number[]
    datatype: number
    bitpix: number
    /** `pixdim[0..7]`: `pixdim[0]` is qfac (the sign of the k axis for the qform), then the voxel size. */
    pixdim: number[]
    voxOffset: number
    sclSlope: number
    sclInter: number
    calMin: number
    calMax: number
    xyztUnits: number
    intentCode: number
    qformCode: number
    sformCode: number
    quatern: [number, number, number]
    qoffset: [number, number, number]
    /** `srow_x`, `srow_y`, `srow_z`: the rows of the sform. */
    srow: number[][]
    descrip: string
}

/** `NIFTI_INTENT_LABEL`: the values are labels (a segmentation). */
export const NIFTI_INTENT_LABEL = 1002

function readString(view: DataView, offset: number, length: number) {
    let s = ''
    for (let i = 0; i < length; i++) {
        const c = view.getUint8(offset + i)
        if (c === 0) break
        s += String.fromCharCode(c)
    }
    return s
}

/**
 * True when the bytes start with the gzip magic number.
 */
export function isGzip(buffer: ArrayBuffer) {
    const b = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength))
    return b[0] === 0x1f && b[1] === 0x8b
}

/**
 * Read the header of a single-file NIfTI-1 or NIfTI-2 image (not compressed).
 */
export function parseNiftiHeader(buffer: ArrayBuffer): NiftiHeader {
    if (buffer.byteLength < 348) throw new Error('NIfTI: the file is too small for a header')
    const view = new DataView(buffer)
    const sizeLE = view.getInt32(0, true), sizeBE = view.getInt32(0, false)
    const size = sizeLE === 348 || sizeLE === 540 ? sizeLE : sizeBE === 348 || sizeBE === 540 ? sizeBE : 0
    if (!size) throw new Error('NIfTI: not a NIfTI file (sizeof_hdr is not 348 or 540)')
    const le = size === sizeLE
    if (size === 348) {
        const magic = readString(view, 344, 4)
        if (magic === 'ni1') throw new Error('NIfTI: .hdr/.img pairs are not supported, use a single .nii file')
        if (magic !== 'n+1') throw new Error('NIfTI: bad magic ' + JSON.stringify(magic))
        const f = (o: number) => view.getFloat32(o, le)
        const s = (o: number) => view.getInt16(o, le)
        return {
            version: 1,
            littleEndian: le,
            dims: Array.from({length: 8}, (_, i) => s(40 + i * 2)),
            datatype: s(70),
            bitpix: s(72),
            pixdim: Array.from({length: 8}, (_, i) => f(76 + i * 4)),
            voxOffset: f(108),
            sclSlope: f(112),
            sclInter: f(116),
            xyztUnits: view.getUint8(123),
            calMax: f(124),
            calMin: f(128),
            descrip: readString(view, 148, 80),
            qformCode: s(252),
            sformCode: s(254),
            quatern: [f(256), f(260), f(264)],
            qoffset: [f(268), f(272), f(276)],
            srow: [0, 1, 2].map(r => [0, 1, 2, 3].map(c => f(280 + (r * 4 + c) * 4))),
            intentCode: s(68),
        }
    }
    if (buffer.byteLength < 540) throw new Error('NIfTI: the file is too small for a NIfTI-2 header')
    const magic = readString(view, 4, 4)
    if (magic === 'ni2') throw new Error('NIfTI: .hdr/.img pairs are not supported, use a single .nii file')
    if (magic !== 'n+2') throw new Error('NIfTI: bad magic ' + JSON.stringify(magic))
    const d = (o: number) => view.getFloat64(o, le)
    const l = (o: number) => Number(view.getBigInt64(o, le))
    const i32 = (o: number) => view.getInt32(o, le)
    return {
        version: 2,
        littleEndian: le,
        datatype: view.getInt16(12, le),
        bitpix: view.getInt16(14, le),
        dims: Array.from({length: 8}, (_, i) => l(16 + i * 8)),
        pixdim: Array.from({length: 8}, (_, i) => d(104 + i * 8)),
        voxOffset: l(168),
        sclSlope: d(176),
        sclInter: d(184),
        calMax: d(192),
        calMin: d(200),
        descrip: readString(view, 240, 80),
        qformCode: i32(344),
        sformCode: i32(348),
        quatern: [d(352), d(360), d(368)],
        qoffset: [d(376), d(384), d(392)],
        srow: [0, 1, 2].map(r => [0, 1, 2, 3].map(c => d(400 + (r * 4 + c) * 8))),
        xyztUnits: i32(500),
        intentCode: i32(504),
    }
}

/**
 * The voxel to RAS (mm) transform as 3 rows of 4, or undefined when the file sets neither the sform nor the qform
 * (the axes then have no patient space).
 */
export function niftiAffine(h: NiftiHeader): number[][] | undefined {
    if (h.sformCode > 0) return h.srow.map(r => [...r])
    if (h.qformCode <= 0) return undefined
    // nifti1.h METHOD 2: R from the unit quaternion (b, c, d), a = sqrt(1 - b² - c² - d²)
    let [b, c, d] = h.quatern
    let a = 0
    const sum = b * b + c * c + d * d
    if (sum > 1 - 1e-7) {
        const n = 1 / Math.sqrt(sum)
        b *= n; c *= n; d *= n
    } else a = Math.sqrt(1 - sum)
    const R = [
        [a * a + b * b - c * c - d * d, 2 * b * c - 2 * a * d, 2 * b * d + 2 * a * c],
        [2 * b * c + 2 * a * d, a * a + c * c - b * b - d * d, 2 * c * d - 2 * a * b],
        [2 * b * d - 2 * a * c, 2 * c * d + 2 * a * b, a * a + d * d - c * c - b * b],
    ]
    const qfac = h.pixdim[0] < 0 ? -1 : 1
    const scale = [h.pixdim[1], h.pixdim[2], h.pixdim[3] * qfac]
    return R.map((row, r) => [row[0] * scale[0], row[1] * scale[1], row[2] * scale[2], h.qoffset[r]])
}

/**
 * The spatial unit of `xyzt_units`. Unknown (0) is taken as millimetres, the usual unit of scans.
 */
export function niftiUnits(xyztUnits: number) {
    switch (xyztUnits & 0x07) {
    case 1: return 'm'
    case 3: return 'um'
    default: return 'mm'
    }
}

const types: Record<number, RawArrayType> = {
    2: [Uint8Array, 1],
    4: [Int16Array, 2],
    8: [Int32Array, 4],
    16: [Float32Array, 4],
    64: [Float64Array, 8],
    256: [Int8Array, 1],
    512: [Uint16Array, 2],
    768: [Uint32Array, 4],
    1024: [BigInt64Array, 8],
    1280: [BigUint64Array, 8],
}
const unsupported: Record<number, string> = {1: 'binary', 32: 'complex64', 128: 'RGB24', 1536: 'float128', 1792: 'complex128', 2048: 'complex256', 2304: 'RGBA32'}

/**
 * `value * slope + inter`, as NIfTI defines the real values (no scaling when the slope is 0). Integer results that fit
 * a 16-bit integer stay integers (CT in Hounsfield units, often stored as unsigned values with an offset), others become
 * 32-bit floats.
 */
export function niftiScale(data: TypedArray, slope: number, inter: number): TypedArray {
    if (!isFinite(slope) || slope === 0 || !isFinite(inter) || slope === 1 && inter === 0) return data
    const intIn = !(data instanceof Float32Array || data instanceof Float64Array)
    let out: TypedArray
    if (intIn && Number.isInteger(slope) && Number.isInteger(inter)) {
        let min = Infinity, max = -Infinity
        for (const v of data) {
            if (v < min) min = v
            if (v > max) max = v
        }
        const a = min * slope + inter, b = max * slope + inter
        out = Math.min(a, b) >= -32768 && Math.max(a, b) <= 32767 ? new Int16Array(data.length) : new Float32Array(data.length)
    } else out = new Float32Array(data.length)
    for (let i = 0; i < data.length; i++) out[i] = data[i] * slope + inter
    return out
}

export interface ReadNiftiOptions {
    /**
     * The volume to read from a 4D (or more) file: the index over all the dimensions after the third. Default 0.
     */
    frame?: number
}

/**
 * Read a `.nii` or `.nii.gz` file as a {@link VolumeData}, with its patient space ({@link VolumeData.direction},
 * {@link VolumeData.origin}) when the file has one. The values are scaled by `scl_slope` and `scl_inter`.
 */
export function readNifti(buffer: ArrayBuffer, options: ReadNiftiOptions = {}): VolumeData & {niftiHeader: NiftiHeader} {
    if (isGzip(buffer)) {
        const u = gunzipSync(new Uint8Array(buffer))
        buffer = u.byteOffset === 0 && u.byteLength === u.buffer.byteLength ? u.buffer as ArrayBuffer : u.slice().buffer
    }
    const h = parseNiftiHeader(buffer)
    const nd = Math.max(1, Math.min(7, h.dims[0]))
    const size = [1, 2, 3].map(i => i <= nd ? Math.max(1, h.dims[i]) : 1) as [number, number, number]
    let frames = 1
    for (let i = 4; i <= nd; i++) frames *= Math.max(1, h.dims[i])
    const frame = Math.floor(options.frame ?? 0)
    if (frame < 0 || frame >= frames) throw new Error(`NIfTI: frame ${frame} is out of the ${frames} in the file`)
    const type = types[h.datatype]
    if (!type) throw new Error(`NIfTI: datatype ${unsupported[h.datatype] ?? h.datatype} is not supported`)
    const bytes = type[1]
    const count = size[0] * size[1] * size[2]
    const start = Math.max(h.voxOffset, h.version === 1 ? 352 : 544) + frame * count * bytes
    let data = readRawValues(buffer, start, count, type, h.littleEndian, 'NIfTI')
    data = niftiScale(data, h.sclSlope, h.sclInter)

    const affine = niftiAffine(h)
    const spacing = affine ?
        [0, 1, 2].map(c => Math.hypot(affine[0][c], affine[1][c], affine[2][c])) as [number, number, number] :
        [1, 2, 3].map(i => Math.abs(h.pixdim[i]) || 1) as [number, number, number]
    const res = new VolumeData({data, size, spacing, units: niftiUnits(h.xyztUnits)}) as VolumeData & {niftiHeader: NiftiHeader}
    res.niftiHeader = h
    res.fieldIndex = frame
    if (affine) {
        res.direction = rasDirection([0, 1, 2].map(c => [affine[0][c], affine[1][c], affine[2][c]]))
        res.origin = [affine[0][3], affine[1][3], affine[2][3]]
    }
    if (h.intentCode === NIFTI_INTENT_LABEL) res.interpolate = false
    return res
}
