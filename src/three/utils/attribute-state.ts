import type {BufferAttribute, InterleavedBufferAttribute} from 'three'

/** The buffer of an attribute or an index and its version, also of an interleaved one. To know when to draw something again */
export function attributeState(a?: BufferAttribute | InterleavedBufferAttribute | null): unknown[] {
    const buffer = (a as InterleavedBufferAttribute | undefined)?.data ?? a
    // three.js has the version of an interleaved attribute on its buffer
    return [a, buffer, (buffer as BufferAttribute | undefined)?.version]
}
