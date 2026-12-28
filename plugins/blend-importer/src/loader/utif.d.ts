/** The part of UTIF.js (`utif.js`) the loader uses. */
declare const UTIF: {
    decode(buffer: ArrayBuffer): {width: number, height: number, [tag: string]: any}[]
    decodeImage(buffer: ArrayBuffer, ifd: any): void
    toRGBA8(ifd: any): Uint8Array & {buffer: ArrayBuffer}
}
export default UTIF
