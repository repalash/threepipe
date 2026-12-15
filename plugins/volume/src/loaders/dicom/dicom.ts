import dicomParser, {DataSet, Element} from 'dicom-parser'
import {inflateSync, TypedArray} from 'threepipe'
import {rasDirection, VolumeData} from '../../VolumeData'
import {decodeDicomRle} from './rle'

// DICOM images to volumes. The files are parsed with dicom-parser (MIT, cornerstonejs/dicomParser); the series is built
// here, after the DICOM standard (PS3.3 C.7.6.2 Image Plane, C.7.6.16 Multi-frame Functional Groups, C.11.1 Modality
// LUT; PS3.5 8 and Annex G for pixel data and RLE): slices sorted along the normal of their orientation, spacing from
// their positions, the patient space from the orientation (LPS, as DICOM, turned into RAS), values through the rescale.

/** Transfer syntaxes read without a codec. */
export const DICOM_NATIVE_SYNTAXES = [
    '1.2.840.10008.1.2', // implicit VR little endian
    '1.2.840.10008.1.2.1', // explicit VR little endian
    '1.2.840.10008.1.2.1.99', // deflated explicit VR little endian
    '1.2.840.10008.1.2.2', // explicit VR big endian (retired)
]
/** RLE Lossless, decoded here. */
export const DICOM_RLE_SYNTAX = '1.2.840.10008.1.2.5'

/**
 * The image of a frame, for a codec: the encoded bytes and what the decoded pixels must be.
 */
export interface DicomFrameInfo {
    rows: number
    columns: number
    bitsAllocated: number
    bitsStored: number
    signed: boolean
    samplesPerPixel: number
    transferSyntax: string
}

/**
 * Decodes the frames of a compressed transfer syntax to native pixel data: the bytes of `rows * columns` samples of
 * `bitsAllocated` bits, little endian (or a typed array of them).
 */
export type DicomDecoder = (encoded: Uint8Array, info: DicomFrameInfo) => Promise<Uint8Array | TypedArray> | Uint8Array | TypedArray

/**
 * One frame of a DICOM file: where it is, and how to get its values.
 */
export interface DicomFrame {
    path: string
    index: number
    instanceNumber: number
    /** ImagePositionPatient: the centre of the first pixel, LPS, mm. */
    position?: [number, number, number]
    /**
     * Which of the frames at one position this is: the echo (EchoNumbers) and the time point (TemporalPositionIdentifier,
     * or TemporalPositionIndex of an enhanced image), when the file gives them. Frames at the same position are split
     * into series by it.
     */
    stackKey?: string
    /** Values of the frame after the rescale (modality LUT), x fastest. */
    read: () => Promise<TypedArray>
    slope: number
    intercept: number
}

/**
 * What a DICOM file says about its image, and its frames.
 */
export interface DicomImage {
    path: string
    seriesUid: string
    seriesDescription: string
    modality: string
    transferSyntax: string
    rows: number
    columns: number
    bitsAllocated: number
    bitsStored: number
    signed: boolean
    samplesPerPixel: number
    photometric: string
    /** ImageOrientationPatient: the row and the column direction, LPS. */
    orientation?: [number, number, number, number, number, number]
    /** PixelSpacing: between rows (y), between columns (x), mm. */
    pixelSpacing?: [number, number]
    sliceThickness?: number
    spacingBetweenSlices?: number
    frames: DicomFrame[]
    dataSet: DataSet
}

const decoders = new Map<string, DicomDecoder>()

/**
 * Register a decoder for compressed transfer syntaxes (JPEG, JPEG-LS, JPEG 2000, HTJ2K, ...). {@link DICOMLoadPlugin}
 * registers ones that load the Cornerstone codecs when first used.
 */
export function registerDicomDecoder(transferSyntaxes: string[], decoder: DicomDecoder) {
    for (const t of transferSyntaxes) decoders.set(t, decoder)
}

export function getDicomDecoder(transferSyntax: string) {
    return decoders.get(transferSyntax)
}

/**
 * True for a DICOM Part 10 file ("DICM" after the 128 byte preamble).
 */
export function isDicom(bytes: Uint8Array) {
    return bytes.length >= 132 && bytes[128] === 0x44 && bytes[129] === 0x49 && bytes[130] === 0x43 && bytes[131] === 0x4d
}

const numbers = (ds: DataSet, tag: string, n: number) => {
    const v = Array.from({length: n}, (_, i) => ds.floatString(tag, i))
    return v.every(x => x !== undefined && Number.isFinite(x)) ? v as number[] : undefined
}
// the first item of a sequence
const item = (ds: DataSet | undefined, tag: string) => ds?.elements[tag]?.items?.[0]?.dataSet

/**
 * Read a DICOM file: its image attributes and frames (the pixel data is read by {@link DicomFrame.read}).
 * Multi-frame files give a frame per image, with its position from the per-frame functional groups (enhanced images)
 * or from the grid frame offsets.
 */
export function parseDicomImage(buffer: ArrayBuffer, path = ''): DicomImage | undefined {
    const bytes = new Uint8Array(buffer)
    const ds = dicomParser.parseDicom(bytes, {
        // deflated transfer syntax: raw deflate after the file meta header
        inflater: (byteArray, position) => {
            const inflated = inflateSync(byteArray.subarray(position))
            const full = new Uint8Array(position + inflated.length)
            full.set(byteArray.subarray(0, position))
            full.set(inflated, position)
            return full
        },
    })
    const pixel = ds.elements.x7fe00010
    if (!pixel) return undefined // not an image (a DICOMDIR, a report)
    const transferSyntax = (ds.string('x00020010') ?? '1.2.840.10008.1.2').replace(/\0/g, '').trim()
    const rows = ds.uint16('x00280010') ?? 0
    const columns = ds.uint16('x00280011') ?? 0
    const bitsAllocated = ds.uint16('x00280100') ?? 16
    const bitsStored = ds.uint16('x00280101') ?? bitsAllocated
    const signed = (ds.uint16('x00280103') ?? 0) === 1
    const samplesPerPixel = ds.uint16('x00280002') ?? 1
    const nFrames = Math.max(1, ds.intString('x00280008') ?? 1)
    if (!rows || !columns) return undefined

    // the functional groups of enhanced multi-frame images (shared, then per frame)
    const shared = item(ds, 'x52009229')
    const perFrame = ds.elements.x52009230?.items
    const fg = (i: number, seq: string) => item(perFrame?.[i]?.dataSet, seq) ?? item(shared, seq)
    const measures = fg(0, 'x00289110') // PixelMeasuresSequence
    const plane = fg(0, 'x00209116') // PlaneOrientationSequence
    const orientation = numbers(plane ?? ds, 'x00200037', 6) as DicomImage['orientation']
    const ps = numbers(measures ?? ds, 'x00280030', 2) ?? numbers(ds, 'x00181164', 2) // or ImagerPixelSpacing
    const sliceThickness = (measures ?? ds).floatString('x00180050') ?? ds.floatString('x00180050')
    const spacingBetweenSlices = (measures ?? ds).floatString('x00180088') ?? ds.floatString('x00180088')
    const position = numbers(ds, 'x00200032', 3) as DicomFrame['position']
    // classic multi-frame (NM, some CT and US): GridFrameOffsetVector along the normal from the first position
    const offsets = nFrames > 1 && !perFrame ? Array.from({length: nFrames}, (_, i) => ds.floatString('x3004000c', i)) : undefined
    const normal = orientation ? cross(orientation.slice(0, 3), orientation.slice(3, 6)) : undefined
    // the offsets are relative to the first plane (first value 0), or (RT Dose, PS3.3 C.8.8.3.2 option b) the patient
    // z of each plane: the first value is the position's z and the planes are transverse
    const transverse = orientation?.every((v, i) => Math.abs(v - [1, 0, 0, 0, 1, 0][i]) < 1e-6)
    const offsetBase = offsets?.[0] && position && transverse && Math.abs(offsets[0] - position[2]) < 1e-4 ? offsets[0] : 0

    const img: DicomImage = {
        path,
        seriesUid: (ds.string('x0020000e') ?? '').trim(),
        seriesDescription: (ds.string('x0008103e') ?? '').trim(),
        modality: (ds.string('x00080060') ?? '').trim(),
        transferSyntax,
        rows, columns, bitsAllocated, bitsStored, signed, samplesPerPixel,
        photometric: (ds.string('x00280004') ?? 'MONOCHROME2').trim().toUpperCase(),
        orientation,
        pixelSpacing: ps as [number, number] | undefined,
        sliceThickness,
        spacingBetweenSlices,
        frames: [],
        dataSet: ds,
    }
    const instanceNumber = ds.intString('x00200013') ?? 0
    // RT Dose: the dose is the stored value times DoseGridScaling (PS3.3 C.8.8.3)
    const doseScaling = ds.floatString('x3004000e')
    const doseScale = doseScaling !== undefined && Number.isFinite(doseScaling) && doseScaling > 0 ? doseScaling : 1
    const echo = ds.intString('x00180086')
    const temporal = ds.intString('x00200100')
    for (let i = 0; i < nFrames; i++) {
        const content = fg(i, 'x00209111') // FrameContentSequence
        const time = content?.uint32('x00209128') ?? temporal // TemporalPositionIndex (UL, binary)
        const stackKey = echo !== undefined || time !== undefined ? `${echo ?? ''}/${time ?? ''}` : undefined
        // rescale: per frame (enhanced), else the file's
        const vt = fg(i, 'x00289145') // PixelValueTransformationSequence
        const slope = (vt ?? ds).floatString('x00281053') ?? ds.floatString('x00281053') ?? 1
        const intercept = (vt ?? ds).floatString('x00281052') ?? ds.floatString('x00281052') ?? 0
        let pos = numbers(fg(i, 'x00209113') ?? ds, 'x00200032', 3) as DicomFrame['position'] // PlanePositionSequence
        if (offsets && position && normal && offsets[i] !== undefined) pos = [0, 1, 2].map(a => position[a] + normal[a] * (offsets[i]! - offsetBase)) as DicomFrame['position']
        img.frames.push({
            path, index: i, instanceNumber: instanceNumber * 100000 + i, stackKey,
            position: perFrame || offsets ? pos : position,
            slope: (Number.isFinite(slope) && slope !== 0 ? slope : 1) * doseScale,
            intercept: Number.isFinite(intercept) ? intercept : 0,
            read: () => readFrame(img, pixel, i),
        })
    }
    return img
}

/**
 * Frames sorted along the slice normal, with several at some positions (echoes, time points): one stack per echo and
 * time point when the frames give them (EchoNumbers, TemporalPositionIdentifier) and they tell the frames at each
 * position apart, else the first frame of each position, the second, and so on. No frame is left out: a stack that
 * misses a position has a gap (it is irregular).
 */
function splitRepeatedPositions(frames: DicomFrame[], dist: (f: DicomFrame) => number): DicomFrame[][] {
    const per = new Map<string, DicomFrame[]>()
    for (const f of frames) {
        const k = dist(f).toFixed(3)
        if (!per.has(k)) per.set(k, [])
        per.get(k)!.push(f)
    }
    const lists = [...per.values()]
    const most = Math.max(...lists.map(l => l.length))
    if (most <= 1) return [frames]
    const keyed = frames.every(f => f.stackKey !== undefined) &&
        lists.every(l => new Set(l.map(f => f.stackKey)).size === l.length)
    if (keyed) {
        const byKey = new Map<string, DicomFrame[]>()
        for (const f of frames) {
            if (!byKey.has(f.stackKey!)) byKey.set(f.stackKey!, [])
            byKey.get(f.stackKey!)!.push(f)
        }
        return [...byKey.values()]
    }
    return Array.from({length: most}, (_, s) => lists.filter(l => l.length > s).map(l => l[s]))
}

function cross(a: number[], b: number[]): [number, number, number] {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/**
 * The stored values of a frame (before the rescale), as a typed array of the stored type.
 */
async function readFrame(img: DicomImage, pixel: Element, index: number): Promise<TypedArray> {
    const {rows, columns, bitsAllocated, samplesPerPixel, transferSyntax, dataSet: ds} = img
    if (samplesPerPixel !== 1) throw new Error(`DICOM: colour images (${img.photometric}) are not supported as volumes`)
    const pixels = rows * columns
    let bytes: Uint8Array
    if (!pixel.encapsulatedPixelData) {
        if (bitsAllocated === 1) {
            // bit-packed frames (segmentations): one bit per pixel, frames follow each other bit by bit
            const out = new Uint8Array(pixels)
            const first = index * pixels
            for (let p = 0; p < pixels; p++) {
                const bit = first + p
                out[p] = (ds.byteArray[pixel.dataOffset + (bit >> 3)] >> (bit & 7)) & 1
            }
            return out
        }
        const frameBytes = pixels * bitsAllocated / 8
        const start = pixel.dataOffset + index * frameBytes
        if (start + frameBytes > ds.byteArray.length) throw new Error('DICOM: the file ends before the pixel data')
        bytes = ds.byteArray.slice(start, start + frameBytes)
        if (transferSyntax === '1.2.840.10008.1.2.2' && bitsAllocated > 8) swapBytes(bytes, bitsAllocated / 8)
    } else {
        const nFrames = img.frames.length
        const fragments = pixel.fragments ?? []
        const encoded = nFrames === 1 ?
            dicomParser.readEncapsulatedPixelDataFromFragments(ds, pixel, 0, fragments.length) :
            pixel.basicOffsetTable?.length ? dicomParser.readEncapsulatedImageFrame(ds, pixel, index) :
                fragments.length === nFrames ? dicomParser.readEncapsulatedPixelDataFromFragments(ds, pixel, index, 1) :
                    dicomParser.readEncapsulatedImageFrame(ds, pixel, index, dicomParser.createJPEGBasicOffsetTable(ds, pixel))
        if (transferSyntax === DICOM_RLE_SYNTAX) bytes = decodeDicomRle(encoded, rows, columns, bitsAllocated / 8)
        else {
            const decoder = decoders.get(transferSyntax)
            if (!decoder) throw new Error(`DICOM: no decoder for the transfer syntax ${transferSyntax} (DICOMLoadPlugin registers the JPEG, JPEG-LS and JPEG 2000 ones)`)
            const out = await decoder(encoded, {rows, columns, bitsAllocated, bitsStored: img.bitsStored, signed: img.signed, samplesPerPixel, transferSyntax})
            bytes = out instanceof Uint8Array ? out : new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
        }
    }
    const values = typed(bytes, bitsAllocated, img.signed, pixels)
    return maskBits(values, img.bitsStored, bitsAllocated, img.signed)
}

function swapBytes(b: Uint8Array, n: number) {
    for (let i = 0; i + n <= b.length; i += n) for (let a = i, z = i + n - 1; a < z; a++, z--) {
        const t = b[a]
        b[a] = b[z]
        b[z] = t
    }
}

function typed(bytes: Uint8Array, bits: number, signed: boolean, n: number): TypedArray {
    // aligned copy when needed
    const buf = bytes.byteOffset % (bits / 8) === 0 ? bytes : bytes.slice()
    const b = buf.buffer, o = buf.byteOffset
    if (bits === 8) return signed ? new Int8Array(b, o, n) : new Uint8Array(b, o, n)
    if (bits === 16) return signed ? new Int16Array(b, o, n) : new Uint16Array(b, o, n)
    if (bits === 32) return signed ? new Int32Array(b, o, n) : new Uint32Array(b, o, n)
    throw new Error(`DICOM: ${bits} bits allocated per pixel are not supported`)
}

// only BitsStored bits hold the value: the others can carry overlays; signed values are sign extended
function maskBits(v: TypedArray, stored: number, allocated: number, signed: boolean): TypedArray {
    if (stored >= allocated || stored <= 0) return v
    const shift = 32 - stored
    const mask = stored >= 32 ? -1 : (1 << stored) - 1
    for (let i = 0; i < v.length; i++) v[i] = signed ? (v[i] << shift) >> shift : v[i] & mask
    return v
}

/**
 * What a volume read from DICOM keeps of its series (`data.dicomSeries`).
 */
export interface DicomSeriesInfo {
    seriesUid: string
    description: string
    /** CT, MR, PT, US, ... */
    modality: string
}

/**
 * A series built from frames: the frames in order, and its grid in patient space.
 */
export interface DicomSeries {
    seriesUid: string
    description: string
    modality: string
    images: DicomImage[]
    frames: DicomFrame[]
    size: [number, number, number]
    spacing: [number, number, number]
    /** The i, j, k axes, LPS (unit vectors), when the files give an orientation. */
    axes?: [number, number, number][]
    /** The first pixel of the first slice, LPS. */
    origin?: [number, number, number]
    /** The slices are not evenly spaced (they are stacked at their mean spacing). */
    irregular: boolean
}

/**
 * Sort the frames of DICOM images into series: by series, then by size and orientation, each sorted along the slice
 * normal (by instance number without positions). Frames at the same position (several echoes or time points) are
 * split into several series.
 */
export function buildDicomSeries(images: DicomImage[]): DicomSeries[] {
    const groups = new Map<string, DicomImage[]>()
    for (const img of images) {
        const o = img.orientation?.map(x => x.toFixed(4)).join(',') ?? ''
        const key = [img.seriesUid, img.rows, img.columns, o].join('|')
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key)!.push(img)
    }
    const out: DicomSeries[] = []
    for (const group of groups.values()) {
        const img = group[0]
        const normal = img.orientation ? cross(img.orientation.slice(0, 3), img.orientation.slice(3, 6)) : undefined
        const frames = group.flatMap(g => g.frames)
        const dist = (f: DicomFrame) => f.position && normal ? f.position[0] * normal[0] + f.position[1] * normal[1] + f.position[2] * normal[2] : NaN
        const positioned = frames.every(f => Number.isFinite(dist(f)))
        frames.sort((a, b) => positioned ? dist(a) - dist(b) || a.instanceNumber - b.instanceNumber : a.instanceNumber - b.instanceNumber)
        const stacks = positioned ? splitRepeatedPositions(frames, dist) : [frames]
        for (const stack of stacks) {
            let axes: DicomSeries['axes']
            // the stacking direction: from the positions (a tilted gantry shears the stack), else the normal
            let k = normal
            if (img.orientation) {
                const o = img.orientation
                const first = stack[0].position, last = stack[stack.length - 1].position
                if (positioned && stack.length > 1 && first && last) {
                    const d = [last[0] - first[0], last[1] - first[1], last[2] - first[2]]
                    const l = Math.hypot(d[0], d[1], d[2])
                    if (l > 0) k = [d[0] / l, d[1] / l, d[2] / l]
                }
                axes = [[o[0], o[1], o[2]], [o[3], o[4], o[5]], k!]
            }
            // the slice spacing along that direction, so origin + k * spacing * slice gives the positions back
            const along = (f: DicomFrame) => f.position && k ? f.position[0] * k[0] + f.position[1] * k[1] + f.position[2] * k[2] : NaN
            const ds = stack.map(along)
            const steps = ds.slice(1).map((d, i) => d - ds[i])
            const sorted = [...steps].sort((a, b) => a - b)
            const median = sorted.length ? sorted[sorted.length >> 1] : 0
            const sliceSpacing = positioned && median > 0 ? median :
                img.spacingBetweenSlices && img.spacingBetweenSlices > 0 ? img.spacingBetweenSlices :
                    img.sliceThickness && img.sliceThickness > 0 ? img.sliceThickness : 1
            const irregular = positioned && steps.some(s => Math.abs(s - median) > Math.max(0.01 * median, 1e-3))
            const [rowSpacing, colSpacing] = img.pixelSpacing ?? [1, 1]
            out.push({
                seriesUid: img.seriesUid,
                description: img.seriesDescription,
                modality: img.modality,
                images: group,
                frames: stack,
                size: [img.columns, img.rows, stack.length],
                spacing: [colSpacing, rowSpacing, sliceSpacing],
                axes,
                origin: stack[0].position,
                irregular,
            })
        }
    }
    // the largest first; single images (localizers) after the stacks
    return out.sort((a, b) => b.frames.length - a.frames.length)
}

/**
 * Read the values of a series into a {@link VolumeData}, rescaled (modality LUT) to real units (Hounsfield units for
 * CT), MONOCHROME1 inverted (as ITK), with its patient space ({@link VolumeData.direction}, {@link VolumeData.origin}). Integer
 * values stay 16-bit integers when they fit, others become 32-bit floats.
 */
export async function readDicomSeries(series: DicomSeries): Promise<VolumeData & {dicomSeries: DicomSeriesInfo}> {
    const [nx, ny, nz] = series.size
    const n = nx * ny
    const raw = await Promise.all(series.frames.map(f => f.read()))
    const intScale = series.frames.every(f => Number.isInteger(f.slope) && Number.isInteger(f.intercept))
    // MONOCHROME1: low values are bright. As ITK (GDCM), the stored values are turned over their possible range
    // (2^bits - 1 - v unsigned, -1 - v signed) before the rescale, so higher is brighter as MONOCHROME2
    const img = series.images[0]
    if (img.photometric === 'MONOCHROME1') {
        const bits = Math.min(img.bitsStored, img.bitsAllocated)
        const sum = img.signed ? -1 : 2 ** bits - 1
        for (const v of raw) for (let i = 0; i < v.length; i++) v[i] = sum - v[i]
    }
    let min = Infinity, max = -Infinity
    for (let z = 0; z < nz; z++) {
        const {slope, intercept} = series.frames[z]
        const v = raw[z]
        for (let i = 0; i < n; i++) {
            const x = v[i] * slope + intercept
            if (x < min) min = x
            if (x > max) max = x
        }
    }
    const data: TypedArray = intScale && min >= -32768 && max <= 32767 ? new Int16Array(n * nz) : new Float32Array(n * nz)
    for (let z = 0; z < nz; z++) {
        const {slope, intercept} = series.frames[z]
        const v = raw[z]
        const o = z * n
        for (let i = 0; i < n; i++) data[o + i] = v[i] * slope + intercept
    }
    if (series.irregular) console.warn(`DICOM: the slices of ${series.description || series.seriesUid} are not evenly spaced; they are shown at their median spacing`)
    const res = new VolumeData({data, size: series.size, spacing: series.spacing, units: 'mm', valueRange: [min, max]}) as VolumeData & {dicomSeries: DicomSeriesInfo}
    res.dicomSeries = {seriesUid: series.seriesUid, description: series.description, modality: series.modality}
    if (series.axes) {
        // LPS to RAS: x and y change sign
        res.direction = rasDirection(series.axes.map(a => [-a[0], -a[1], a[2]]))
        if (series.origin) res.origin = [-series.origin[0], -series.origin[1], series.origin[2]]
    }
    if (series.modality === 'SEG' || series.images[0].bitsAllocated === 1) res.labelMap = true
    return res
}
