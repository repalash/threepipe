import type {TypedArray} from 'threepipe'

/**
 * A typed array type of raw volume files, and its size in bytes.
 */
export type RawArrayType = [new (b: ArrayBuffer) => TypedArray | BigInt64Array | BigUint64Array, number]

/**
 * Read `count` values of a type from `start` in the buffer: a copy (aligned for the typed array) in this machine's byte
 * order. 64-bit integers become 32-bit floats (GPU textures have no 64-bit integers).
 */
export function readRawValues(buffer: ArrayBuffer, start: number, count: number, type: RawArrayType, littleEndian: boolean, format = 'Volume'): TypedArray {
    const [Ctor, bytes] = type
    if (start < 0 || start + count * bytes > buffer.byteLength) throw new Error(format + ': the file ends before the image data')
    const raw = buffer.slice(start, start + count * bytes)
    if (!littleEndian && bytes > 1) {
        const u = new Uint8Array(raw)
        for (let i = 0; i < u.length; i += bytes) for (let a = 0, b = bytes - 1; a < b; a++, b--) {
            const t = u[i + a]
            u[i + a] = u[i + b]
            u[i + b] = t
        }
    }
    const arr = new Ctor(raw)
    if (arr instanceof BigInt64Array || arr instanceof BigUint64Array) {
        const out = new Float32Array(arr.length)
        for (let i = 0; i < arr.length; i++) out[i] = Number(arr[i])
        return out
    }
    return arr
}
