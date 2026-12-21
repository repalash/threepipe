/**
 * The decoders for the images browsers can't decode (TGA, TIFF), by file name: a promise of RGBA8 pixels, rows top
 * down. Always a promise, even for the synchronous TGA decoder, so a file that fails to decode rejects: a throw
 * before the promise left the load of an unreadable image pending, and the import waiting for it forever.
 */
import {decodeTGA} from './tga.js'
import {decodeTIFF} from './tiff'

export interface RGBAPixels {data: Uint8Array & {buffer: ArrayBuffer}, width: number, height: number}

export function rgbaDecoderFor(path: string): ((bytes: ArrayBuffer) => Promise<RGBAPixels>) | null {
    const file = path.split(/[?#]/)[0]
    if (/\.tga$/i.test(file)) return async(bytes) => decodeTGA(bytes)
    if (/\.tiff?$/i.test(file)) return async(bytes) => decodeTIFF(bytes)
    return null
}
