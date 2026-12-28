/**
 * TIFF images, which browsers don't decode: three.js's TIFFLoader (`parse`: the first image, as RGBA8, rows top-down),
 * with UTIF.js (`utif.js`) imported on demand, so files without a TIFF don't load it.
 */

/** A TIFF file's first bytes: `II*\0` (little-endian) or `MM\0*` (big-endian). */
export function isTIFF(bytes: Uint8Array): boolean {
    return bytes.length > 4 && (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0
        || bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0 && bytes[3] === 0x2a)
}

/** Decode a TIFF's first image into RGBA8 pixels, rows top-down. Rejects on invalid or unsupported data. */
export async function decodeTIFF(buffer: ArrayBuffer): Promise<{data: Uint8Array & {buffer: ArrayBuffer}, width: number, height: number}> {
    const UTIF = (await import('./utif.js')).default
    const ifds = UTIF.decode(buffer)
    if (!ifds.length) throw new Error('not a TIFF image')
    UTIF.decodeImage(buffer, ifds[0])
    const data = UTIF.toRGBA8(ifds[0])
    const {width, height} = ifds[0]
    if (!width || !height || data.length < width * height * 4) throw new Error('TIFF image without pixels')
    return {data, width, height}
}
