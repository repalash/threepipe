import {decompressSync} from 'threepipe'
import {rasDirection, VolumeData} from '../VolumeData'
import {RawArrayType, readRawValues} from './rawData'

// MetaImage (.mha with the data in the same file, .mhd with the data in another), the format of ITK, Slicer and
// many research tools. The fields and their meaning follow MetaIO (metaImage.cxx, metaObject.cxx, Apache-2.0,
// Kitware) and ITK MetaImageIO: TransformMatrix lists the direction of each axis in turn, Offset (or Position, Origin)
// is the first voxel's position, both in ITK's LPS patient space.

/**
 * The header fields of a MetaImage file, by name (as written: `DimSize`, `ElementType`, ...).
 */
export type MetaImageHeader = Record<string, string>

const types: Record<string, RawArrayType> = {
    MET_UCHAR: [Uint8Array, 1],
    MET_CHAR: [Int8Array, 1],
    MET_SHORT: [Int16Array, 2],
    MET_USHORT: [Uint16Array, 2],
    MET_INT: [Int32Array, 4],
    MET_UINT: [Uint32Array, 4],
    MET_LONG: [Int32Array, 4],
    MET_ULONG: [Uint32Array, 4],
    MET_LONG_LONG: [BigInt64Array, 8],
    MET_ULONG_LONG: [BigUint64Array, 8],
    MET_FLOAT: [Float32Array, 4],
    MET_DOUBLE: [Float64Array, 8],
}

/**
 * Read the text header at the start of a MetaImage file. `dataStart` is the byte after the `ElementDataFile` line,
 * which ends the header (where the data of an `.mha` starts).
 */
export function parseMetaImageHeader(buffer: ArrayBuffer): {header: MetaImageHeader, dataStart: number} {
    const bytes = new Uint8Array(buffer)
    const header: MetaImageHeader = {}
    let pos = 0
    while (pos < bytes.length) {
        let end = bytes.indexOf(10, pos)
        if (end < 0) end = bytes.length
        let line = ''
        for (let i = pos; i < end; i++) line += String.fromCharCode(bytes[i])
        pos = end + 1
        const eq = line.indexOf('=')
        if (eq < 0) {
            if (line.trim()) throw new Error('MetaImage: bad header line ' + JSON.stringify(line.slice(0, 40)))
            continue
        }
        const key = line.slice(0, eq).trim()
        header[key] = line.slice(eq + 1).trim()
        if (key === 'ElementDataFile') return {header, dataStart: pos}
        if (pos > 1 << 20) break
    }
    throw new Error('MetaImage: the header has no ElementDataFile')
}

const numbers = (s?: string) => (s ?? '').split(/\s+/).filter(Boolean).map(Number)
const isTrue = (s?: string) => /^(true|1)$/i.test((s ?? '').trim())

// BinaryData = False: numbers separated by white space, cast to the element type as MetaIO's MET_DoubleToValue does
// (64-bit integers become floats, as in readRawValues)
function readTextValues(raw: ArrayBuffer, count: number, type: RawArrayType) {
    const words = new TextDecoder('latin1').decode(raw).trim().split(/\s+/)
    if (words.length < count || !words[0]) throw new Error(`MetaImage: the text data has ${words[0] ? words.length : 0} values, ${count} are needed`)
    const Ctor = type[0] === BigInt64Array || type[0] === BigUint64Array ? Float32Array : type[0] as Float32ArrayConstructor
    const out = new Ctor(count)
    for (let i = 0; i < count; i++) {
        const v = parseFloat(words[i])
        if (isNaN(v)) throw new Error('MetaImage: ' + words[i] + ' in the text data is not a number')
        out[i] = v
    }
    return out
}

/**
 * The file that holds the data: undefined when it follows the header (`LOCAL`).
 */
export function metaImageDataFile(header: MetaImageHeader) {
    const f = header.ElementDataFile ?? ''
    if (!f || f.toUpperCase() === 'LOCAL') return undefined
    if (f.toUpperCase().startsWith('LIST') || f.includes('%')) throw new Error('MetaImage: data in a list of files is not supported')
    return f
}

export interface ReadMetaImageOptions {
    /**
     * The volume to read from a file with several: the channel of a multi channel image, the frame of a 4D one
     * (`frame * channels + channel`). Default 0.
     */
    frame?: number
}

/**
 * Read a MetaImage as a {@link VolumeData}. `data` is the content of the data file for an `.mhd`; an `.mha` holds its
 * data after the header. The patient space ({@link VolumeData.direction}, {@link VolumeData.origin}) is set when the
 * file gives a `TransformMatrix` or an `AnatomicalOrientation`.
 */
export function readMetaImage(buffer: ArrayBuffer, data?: ArrayBuffer, options: ReadMetaImageOptions = {}): VolumeData & {metaImageHeader: MetaImageHeader} {
    const {header: h, dataStart} = parseMetaImageHeader(buffer)
    if (h.ObjectType && h.ObjectType.toLowerCase() !== 'image') throw new Error('MetaImage: ObjectType ' + h.ObjectType + ' is not an image')
    const nd = parseInt(h.NDims ?? '0')
    const dims = numbers(h.DimSize)
    if (!(nd >= 2 && nd <= 4) || dims.length < nd || dims.some(d => !(d >= 1))) throw new Error('MetaImage: NDims and DimSize must give 2 to 4 sizes')
    const size = [0, 1, 2].map(i => i < nd ? dims[i] : 1) as [number, number, number]
    const type = types[(h.ElementType ?? '').toUpperCase()]
    if (!type) throw new Error('MetaImage: ElementType ' + h.ElementType + ' is not supported')
    const channels = Math.max(1, parseInt(h.ElementNumberOfChannels ?? '1') || 1)
    const frames = (nd === 4 ? dims[3] : 1) * channels
    const frame = Math.floor(options.frame ?? 0)
    if (frame < 0 || frame >= frames) throw new Error(`MetaImage: volume ${frame} is out of the ${frames} in the file`)

    const littleEndian = !isTrue(h.ElementByteOrderMSB ?? h.BinaryDataByteOrderMSB)
    const count = size[0] * size[1] * size[2]
    const total = count * frames * type[1]
    const external = metaImageDataFile(h)
    if (external && !data) throw new Error('MetaImage: the data file ' + external + ' is needed')
    let raw: ArrayBuffer = external ? data! : buffer.slice(dataStart)
    // BinaryData = False: the values as text, separated by white space (MetaIO reads each as a double and casts it
    // to the element type, and compresses only binary data)
    const binary = h.BinaryData === undefined || isTrue(h.BinaryData)
    const compressed = binary && isTrue(h.CompressedData)
    // HeaderSize (MetaIO M_ReadElements): where the data starts in the file that holds it, also before compressed data;
    // -1: the (uncompressed) data is at the end of the file. For LOCAL data that file is this one, from its start.
    const skip = parseInt(h.HeaderSize ?? '0') || 0
    if (skip < 0 && (!binary || compressed)) throw new Error('MetaImage: HeaderSize -1 needs uncompressed binary data')
    if (skip) {
        const file = external ? data! : buffer
        raw = file.slice(skip < 0 ? file.byteLength - total : skip)
    }
    if (compressed) {
        // CompressedDataSize, when given, ends the compressed stream
        const compressedSize = parseInt(h.CompressedDataSize ?? '0') || 0
        const u = decompressSync(new Uint8Array(raw, 0, compressedSize > 0 ? Math.min(compressedSize, raw.byteLength) : raw.byteLength))
        raw = u.byteOffset === 0 && u.byteLength === u.buffer.byteLength ? u.buffer as ArrayBuffer : u.slice().buffer
    }
    const all = binary ? readRawValues(raw, 0, count * frames, type, littleEndian, 'MetaImage') : readTextValues(raw, count * frames, type)
    // the values of one volume: one channel (interleaved) of one frame
    const channel = frame % channels, frameStart = Math.floor(frame / channels) * count * channels
    let values = all
    if (frames > 1) {
        values = new (all.constructor as any)(count)
        for (let i = 0; i < count; i++) values[i] = all[frameStart + i * channels + channel]
    }

    const spacing = numbers(h.ElementSpacing ?? h.ElementSize)
    const res = new VolumeData({
        data: values,
        size,
        spacing: [0, 1, 2].map(i => Math.abs(spacing[i]) || 1) as [number, number, number],
        units: 'mm',
    }) as VolumeData & {metaImageHeader: MetaImageHeader}
    res.metaImageHeader = h
    res.fieldIndex = frame
    const m = numbers(h.TransformMatrix ?? h.Rotation ?? h.Orientation)
    if (m.length >= nd * nd || h.AnatomicalOrientation) {
        // LPS to RAS: x and y change sign
        const axis = (i: number) => i < nd && m.length >= nd * nd ? [0, 1, 2].map(j => j < nd ? m[i * nd + j] : 0) : [0, 1, 2].map(j => j === i ? 1 : 0)
        res.direction = rasDirection([0, 1, 2].map(i => {
            const a = axis(i)
            return [-a[0], -a[1], a[2]]
        }))
        const o = numbers(h.Offset ?? h.Position ?? h.Origin)
        if (o.length >= 3) res.origin = [-o[0], -o[1], o[2]]
    }
    return res
}
