import {DataUtils} from 'threepipe'

/**
 * The compact copy of an HDR map, in the header of its own EXR file.
 *
 * The EXR has an extra header attribute, `ijhdr`, before the pixels: two 8-bit images (AVIF), a base (sRGB) and a gain
 * (the brightness of each pixel, log2), that give the HDR map together. EXR readers skip an attribute they don't know, so
 * the file opens everywhere, whole. A reader of the compact copy needs only the first bytes of the file: their number is
 * in the URL, `map_2k.exr?ijhdr=69555`, so it is one HTTP range request.
 */

const EXR_MAGIC = 20000630
const ATTRIBUTE = 'ijhdr'
const COMPACT_MAGIC = 0x44484a49 // "IJHD", a little-endian uint32

export interface CompactEnvMapHeader {
    /** version of the format, 1 */
    v: number
    /** size of the map in pixels */
    w: number
    h: number
    /** mime type of the two images */
    mime: string
    /** bytes of the base image, then of the gain image, which follow the header */
    base: number
    gain: number
    /** log2 of the scale for the gain 0 and 255 */
    lo: number
    hi: number
}

/** The bytes to request for the compact copy, from the `ijhdr` parameter of the URL. 0 without a valid one. */
export function compactEnvMapHint(url: string): number {
    if (!/^(https?:)?\/\/|^[^:]*$/i.test(url)) return 0 // blob: and data: urls have no range requests
    const value = /[?&]ijhdr=(\d+)(?:&|#|$)/.exec(url)?.[1]
    const bytes = value ? parseInt(value) : 0
    return Number.isSafeInteger(bytes) ? bytes : 0
}

/** The compact copy in the first bytes of an EXR file, or null when they don't hold a whole one. */
export function findCompactEnvMap(buffer: ArrayBuffer): ArrayBuffer | null {
    const bytes = new Uint8Array(buffer)
    const view = new DataView(buffer)
    if (bytes.length < 8 || view.getUint32(0, true) !== EXR_MAGIC) return null
    let offset = 8
    const text = () => {
        const end = bytes.indexOf(0, offset)
        if (end < 0) return null
        const s = String.fromCharCode(...bytes.subarray(offset, end))
        offset = end + 1
        return s
    }
    // attributes: name, type, size, value; an empty name ends the header
    while (offset < bytes.length && bytes[offset] !== 0) {
        const name = text()
        const type = text()
        if (name === null || type === null || offset + 4 > bytes.length) return null
        const size = view.getUint32(offset, true)
        offset += 4
        if (type === ATTRIBUTE) return offset + size <= bytes.length ? buffer.slice(offset, offset + size) : null
        offset += size
    }
    return null
}

/** The header and the two images of a compact copy. */
export function readCompactEnvMap(buffer: ArrayBuffer): {header: CompactEnvMapHeader, base: Blob, gain: Blob} {
    const view = new DataView(buffer)
    if (buffer.byteLength < 8 || view.getUint32(0, true) !== COMPACT_MAGIC) throw new Error('compact env map: not one')
    const start = 8 + view.getUint32(4, true)
    if (start > buffer.byteLength) throw new Error('compact env map: header cut short')
    const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, start - 8))) as CompactEnvMapHeader
    if (header.v !== 1) throw new Error(`compact env map: unknown version ${header.v}`)
    if (start + header.base + header.gain > buffer.byteLength) throw new Error('compact env map: images cut short')
    const image = (offset: number, size: number) => new Blob([new Uint8Array(buffer, offset, size)], {type: header.mime})
    return {header, base: image(start, header.base), gain: image(start + header.base, header.gain)}
}

/**
 * The HDR pixels from the pixels of the two images (RGBA bytes, top row first): RGBA, linear, the bottom row first as
 * three.js's EXRLoader gives them, half floats or floats.
 */
export function combineCompactEnvMap(header: CompactEnvMapHeader, base: ArrayLike<number>, gain: ArrayLike<number>, half: boolean): Uint16Array<ArrayBuffer> | Float32Array<ArrayBuffer> {
    const {w, h, lo, hi} = header
    // every pair of base and gain, so a pixel is one lookup for each channel
    const table = half ? new Uint16Array(65536) : new Float32Array(65536)
    for (let b = 0; b < 256; b++) {
        const v = b / 255
        const linear = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
        for (let g = 0; g < 256; g++) {
            const value = linear * 2 ** (lo + g / 255 * (hi - lo))
            // the largest half: an infinity spreads through the filtered map
            table[b << 8 | g] = half ? DataUtils.toHalfFloat(Math.min(value, 65504)) : value
        }
    }
    const out = half ? new Uint16Array(w * h * 4) : new Float32Array(w * h * 4)
    const one = half ? 0x3c00 : 1
    for (let y = 0; y < h; y++) {
        let i = (h - 1 - y) * w * 4
        let o = y * w * 4
        for (let x = 0; x < w; x++, i += 4, o += 4) {
            const g = gain[i]
            out[o] = table[base[i] << 8 | g]
            out[o + 1] = table[base[i + 1] << 8 | g]
            out[o + 2] = table[base[i + 2] << 8 | g]
            out[o + 3] = one
        }
    }
    return out
}

function create2d(w: number, h: number) {
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), {width: w, height: h})
    const context = canvas.getContext('2d', {willReadFrequently: true}) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
    if (!context) throw new Error('compact env map: no 2D canvas')
    return context
}

const bitmapOptions: ImageBitmapOptions = {colorSpaceConversion: 'none', premultiplyAlpha: 'none'}

async function imagePixels(image: Blob, w: number, h: number) {
    const bitmap = await createImageBitmap(image, bitmapOptions)
    try {
        if (bitmap.width !== w || bitmap.height !== h) throw new Error('compact env map: the size of an image differs from the header')
        const context = create2d(w, h)
        context.drawImage(bitmap, 0, 0)
        return context.getImageData(0, 0, w, h).data
    } finally {
        bitmap.close()
    }
}

let exactReadback: Promise<boolean> | undefined

/**
 * Whether a 2D canvas gives back the pixels drawn on it. Some browsers change them against fingerprinting (Brave,
 * Firefox with resistFingerprinting), which would be noise of several stops in the gain image. Checked once.
 */
async function hasExactReadback() {
    exactReadback ??= (async() => {
        try {
            const size = 64
            const drawn = new Uint8ClampedArray(size * size * 4)
            for (let i = 0; i < drawn.length; i++) drawn[i] = i % 4 === 3 ? 255 : (i * 37 + 11) % 256
            const bitmap = await createImageBitmap(new ImageData(drawn, size, size), bitmapOptions)
            const context = create2d(size, size)
            context.drawImage(bitmap, 0, 0)
            bitmap.close()
            return context.getImageData(0, 0, size, size).data.every((v, i) => v === drawn[i])
        } catch {
            return false
        }
    })()
    return exactReadback
}

/** Decodes a compact copy. The browser decodes the two images, off the main thread. Throws when it can't. */
export async function decodeCompactEnvMap(buffer: ArrayBuffer, half: boolean) {
    if (!await hasExactReadback()) throw new Error('compact env map: this browser alters the pixels read from a canvas')
    const {header, base, gain} = readCompactEnvMap(buffer)
    const [basePixels, gainPixels] = await Promise.all([imagePixels(base, header.w, header.h), imagePixels(gain, header.w, header.h)])
    return {width: header.w, height: header.h, data: combineCompactEnvMap(header, basePixels, gainPixels, half)}
}
