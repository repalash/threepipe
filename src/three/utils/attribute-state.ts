import type {BufferAttribute, BufferGeometry, InterleavedBufferAttribute} from 'three'

/** The buffer of an attribute or an index and its version, also of an interleaved one. To know when to draw something again */
export function attributeState(a?: BufferAttribute | InterleavedBufferAttribute | null): unknown[] {
    const buffer = (a as InterleavedBufferAttribute | undefined)?.data ?? a
    // three.js has the version of an interleaved attribute on its buffer
    return [a, buffer, (buffer as BufferAttribute | undefined)?.version]
}

/** {@link attributeState} of all that says where the vertices of a geometry are: its attributes, its index and its morph targets */
export function geometryState(g: BufferGeometry): unknown[] {
    return [g, g.drawRange.start, g.drawRange.count, ...[...Object.values(g.attributes), g.index, ...Object.values(g.morphAttributes).flat()].flatMap(a => attributeState(a as any))]
}
