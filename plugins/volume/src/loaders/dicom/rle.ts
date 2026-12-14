// DICOM RLE Lossless (PS3.5 Annex G): a 64 byte header (the number of segments and their offsets, 32-bit little
// endian), then one PackBits segment per byte of each sample, the most significant byte first.

/**
 * Decode one RLE frame into the bytes of the native pixel data (little endian), `rows * columns * samples * bytes`.
 */
export function decodeDicomRle(frame: Uint8Array, rows: number, columns: number, bytesPerSample: number, samples = 1): Uint8Array {
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
    const segments = view.getUint32(0, true)
    const pixels = rows * columns
    if (segments !== bytesPerSample * samples) throw new Error(`DICOM RLE: ${segments} segments, ${bytesPerSample * samples} expected`)
    const out = new Uint8Array(pixels * bytesPerSample * samples)
    for (let s = 0; s < segments; s++) {
        const start = view.getUint32(4 + s * 4, true)
        const end = s + 1 < segments ? view.getUint32(8 + s * 4, true) : frame.byteLength
        // segment s holds byte (bytesPerSample - 1 - s % bytesPerSample) of sample floor(s / bytesPerSample), for each
        // pixel; native data is little endian with the samples interleaved (planar configuration 0)
        const sample = Math.floor(s / bytesPerSample)
        const byte = bytesPerSample - 1 - s % bytesPerSample
        const stride = bytesPerSample * samples
        let o = sample * bytesPerSample + byte
        const last = out.length
        let i = start
        while (i < end && o < last) {
            const n = (frame[i++] << 24) >> 24 // signed byte
            if (n >= 0) {
                // n + 1 literal bytes
                for (let k = 0; k <= n && i < end && o < last; k++, o += stride) out[o] = frame[i++]
            } else if (n > -128) {
                // the next byte -n + 1 times
                const v = frame[i++]
                for (let k = 0; k <= -n && o < last; k++, o += stride) out[o] = v
            }
        }
    }
    return out
}
