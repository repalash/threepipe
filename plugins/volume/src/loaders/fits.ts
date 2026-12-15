import {gunzipSync, TypedArray} from 'threepipe'
import {VolumeData} from '../VolumeData'

// FITS images and cubes (radio and optical astronomy), read after the FITS Standard 4.0 (IAU FITS Working Group,
// 2018): 2880 byte blocks of 80 character header cards, big-endian data of BITPIX 8, 16, 32, 64, -32 or -64,
// physical values BZERO + BSCALE * stored, BLANK for undefined integers. NAXIS1 varies fastest; the first pixel is at
// the lower left, so the image rows already go up.

const BLOCK = 2880

/**
 * The header of a FITS HDU: keyword to value (strings without quotes, numbers, booleans), in order.
 */
export type FitsHeader = Map<string, string | number | boolean>

/**
 * Read the header cards from `offset` (the start of an HDU) up to END. Returns the header and where the data starts.
 */
export function parseFitsHeader(bytes: Uint8Array, offset = 0): {header: FitsHeader, dataStart: number} {
    const header: FitsHeader = new Map()
    let pos = offset
    for (;;) {
        if (pos + 80 > bytes.length) throw new Error('FITS: the header has no END')
        let card = ''
        for (let i = 0; i < 80; i++) card += String.fromCharCode(bytes[pos + i])
        pos += 80
        const key = card.slice(0, 8).trim()
        if (key === 'END') break
        // value cards: "KEYWORD = value / comment"
        if (card.slice(8, 10) !== '= ' || !key) continue
        const raw = card.slice(10)
        let value: string | number | boolean
        const s = raw.trimStart()
        if (s.startsWith('\'')) {
            // a string, '' for a quote inside
            let v = '', i = 1
            for (; i < s.length; i++) {
                if (s[i] === '\'') {
                    if (s[i + 1] === '\'') {
                        v += '\''
                        i++
                    } else break
                } else v += s[i]
            }
            value = v.trimEnd()
        } else {
            const v = s.split('/')[0].trim()
            if (v === 'T' || v === 'F') value = v === 'T'
            else {
                const n = Number(v.replace(/[dD]/, 'E'))
                value = Number.isFinite(n) ? n : v
            }
        }
        if (!header.has(key)) header.set(key, value)
    }
    // the data starts at the next block
    return {header, dataStart: Math.ceil((pos - offset) / BLOCK) * BLOCK + offset}
}

const num = (h: FitsHeader, k: string, d: number) => {
    const v = h.get(k)
    return typeof v === 'number' ? v : d
}

/**
 * An HDU with an image: its header and where its data is.
 */
export interface FitsHdu {
    header: FitsHeader
    dataStart: number
    axes: number[]
    bitpix: number
}

/**
 * The HDUs of a FITS file (the primary one and the extensions).
 */
export function fitsHdus(bytes: Uint8Array): FitsHdu[] {
    const out: FitsHdu[] = []
    let pos = 0
    while (pos + BLOCK <= bytes.length) {
        const {header, dataStart} = parseFitsHeader(bytes, pos)
        if (pos === 0 && header.get('SIMPLE') !== true) throw new Error('FITS: not a FITS file (SIMPLE = T missing)')
        const naxis = num(header, 'NAXIS', 0)
        const axes = Array.from({length: naxis}, (_, i) => num(header, 'NAXIS' + (i + 1), 0))
        const bitpix = num(header, 'BITPIX', 8)
        out.push({header, dataStart, axes, bitpix})
        // data size, rounded up to a block (with PCOUNT and GCOUNT for extensions)
        const n = naxis ? axes.reduce((a, b) => a * b, 1) : 0
        const size = Math.abs(bitpix) / 8 * num(header, 'GCOUNT', 1) * (num(header, 'PCOUNT', 0) + n)
        pos = dataStart + Math.ceil(size / BLOCK) * BLOCK
    }
    return out
}

export interface ReadFitsOptions {
    /**
     * The volume to read from a file with more than three axes: the index over the axes after the third (a Stokes
     * parameter, a time). Default 0.
     */
    frame?: number
    /**
     * The HDU to read. Default: the first with an image of two or more axes.
     */
    hdu?: number
    /**
     * The HDU to read by its name ({@link VolumeData.fieldName}): its EXTNAME, `EXTNAME,EXTVER` when other HDUs have
     * the same EXTNAME, or its index for one without. Used when {@link hdu} is not given.
     */
    fieldName?: string
}

/**
 * Read a FITS image or cube (`.fits`, also gzip compressed) as a {@link VolumeData}: values scaled by BSCALE and
 * BZERO (16 and 32-bit unsigned data stays unsigned), undefined values (BLANK, NaN) set to the smallest value so they
 * are empty with the usual transfer functions (their number is in `fitsBlankCount`). Voxels are cubes (`px`): the
 * axes of a cube (position, frequency or velocity) have no common unit; the WCS keywords are in `fitsHeader`.
 */
export function readFits(buffer: ArrayBuffer, options: ReadFitsOptions = {}): VolumeData & {fitsHeader: FitsHeader, fitsBlankCount: number} {
    let bytes: Uint8Array = new Uint8Array(buffer)
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes)
    const hdus = fitsHdus(bytes)
    // images: the primary HDU and IMAGE extensions (IUEIMAGE, the old name, FITS 4.0 section 7.1); tables (TABLE,
    // BINTABLE) have axes too, of bytes
    const isImage = (h: typeof hdus[number]) => {
        const x = h.header.get('XTENSION')
        return x === undefined || x === 'IMAGE' || x === 'IUEIMAGE'
    }
    const extName = (h: typeof hdus[number]) => {
        const v = h.header.get('EXTNAME')
        return typeof v === 'string' ? v.trim() : ''
    }
    // the name of an HDU saved with the volume, unique in the file: its EXTNAME, with its EXTVER when other HDUs have the
    // same name (FITS tells them apart by both, as `SCI,2`), else its index
    const extVer = (h: typeof hdus[number]) => {
        const v = h.header.get('EXTVER')
        return typeof v === 'number' ? v : 1 // the FITS default
    }
    const selector = (h: typeof hdus[number], i: number) => {
        const name = extName(h)
        if (!name) return String(i)
        const same = hdus.filter(o => extName(o) === name)
        if (same.length === 1) return name
        return same.filter(o => extVer(o) === extVer(h)).length === 1 ? name + ',' + extVer(h) : String(i)
    }
    const want = options.fieldName
    const named = want ? [
        (h: typeof hdus[number], i: number) => selector(h, i) === want,
        // a name saved before EXTVER was added to it: the first with that name
        (h: typeof hdus[number]) => extName(h) === want,
        (_: typeof hdus[number], i: number) => String(i) === want,
    ].map(f => hdus.findIndex(f)).find(i => i >= 0) ?? -1 : -1
    if (options.fieldName && named < 0 && options.hdu === undefined) throw new Error('FITS: no HDU named ' + options.fieldName)
    const index = options.hdu ?? (named >= 0 ? named : hdus.findIndex(h => isImage(h) && h.axes.length >= 2 && h.axes[0] > 0))
    const hdu = hdus[index]
    if (hdu && !isImage(hdu)) throw new Error('FITS: HDU ' + index + ' is a ' + hdu.header.get('XTENSION') + ', not an image')
    if (!hdu) {
        const tiled = hdus.some(h => h.header.get('ZIMAGE') === true)
        throw new Error(tiled ? 'FITS: tile-compressed images (fpack, .fz) are not supported' : 'FITS: no image in the file')
    }
    const {header: h, axes, bitpix} = hdu
    const [nx, ny] = axes
    const nz = axes[2] ?? 1
    const count = nx * ny * nz
    let frames = 1
    for (let i = 3; i < axes.length; i++) frames *= Math.max(1, axes[i])
    const frame = Math.floor(options.frame ?? 0)
    if (frame < 0 || frame >= frames) throw new Error(`FITS: frame ${frame} is out of the ${frames} in the file`)
    const bytesPer = Math.abs(bitpix) / 8
    const start = hdu.dataStart + frame * count * bytesPer
    if (start + count * bytesPer > bytes.length) throw new Error('FITS: the file ends before the data')
    const view = new DataView(bytes.buffer, bytes.byteOffset + start, count * bytesPer)
    const bscale = num(h, 'BSCALE', 1), bzero = num(h, 'BZERO', 0)
    const blank = h.get('BLANK')
    const isBlank = (v: number) => typeof blank === 'number' && v === blank
    // the unsigned conventions (FITS 4.0 5.2.5): BZERO 2^15 or 2^31 with BSCALE 1
    let data: TypedArray
    let blanks = 0
    if (bitpix === 16 && bscale === 1 && bzero === 32768 && blank === undefined) {
        data = new Uint16Array(count)
        for (let i = 0; i < count; i++) data[i] = view.getInt16(i * 2) + 32768
    } else if (bitpix === 32 && bscale === 1 && bzero === 2147483648 && blank === undefined) {
        data = new Uint32Array(count)
        for (let i = 0; i < count; i++) data[i] = view.getInt32(i * 4) + 2147483648
    } else if (bitpix === 8 && bscale === 1 && bzero === 0 && blank === undefined) {
        data = new Uint8Array(bytes.buffer.slice(bytes.byteOffset + start, bytes.byteOffset + start + count))
    } else if (bitpix === 16 && bscale === 1 && bzero === 0 && blank === undefined) {
        data = new Int16Array(count)
        for (let i = 0; i < count; i++) data[i] = view.getInt16(i * 2)
    } else {
        const read = bitpix === 8 ? (i: number) => view.getUint8(i) :
            bitpix === 16 ? (i: number) => view.getInt16(i * 2) :
                bitpix === 32 ? (i: number) => view.getInt32(i * 4) :
                    bitpix === 64 ? (i: number) => Number(view.getBigInt64(i * 8)) :
                        bitpix === -32 ? (i: number) => view.getFloat32(i * 4) :
                            bitpix === -64 ? (i: number) => view.getFloat64(i * 8) : undefined
        if (!read) throw new Error(`FITS: BITPIX ${bitpix} is not valid`)
        data = new Float32Array(count)
        let min = Infinity
        for (let i = 0; i < count; i++) {
            const raw = read(i)
            const v = isBlank(raw) ? NaN : bzero + bscale * raw
            data[i] = v
            if (v < min) min = v
        }
        // undefined values: the smallest value, empty with the usual transfer functions
        for (let i = 0; i < count; i++) if (Number.isNaN(data[i])) {
            data[i] = Number.isFinite(min) ? min : 0
            blanks++
        }
    }
    const res = new VolumeData({data, size: [nx, ny, nz], spacing: [1, 1, 1], units: 'px'}) as VolumeData & {fitsHeader: FitsHeader, fitsBlankCount: number}
    res.fitsHeader = h
    res.fitsBlankCount = blanks
    res.fieldIndex = frame
    // the HDU read, saved with the volume (USD fieldName)
    res.fieldName = selector(hdu, index)
    return res
}
