import type {BatchedMesh} from 'threepipe'

/** The instances of a BatchedMesh: each one's geometry id (three.js r168 keeps them private; later ones have methods) */
export function instancesOf(mesh: BatchedMesh): number[] {
    const m = mesh as any
    if (m.getGeometryIdAt) return Array.from({length: m.instanceCount}, (_, i) => m.getGeometryIdAt(i))
    return m._drawInfo.map((d: {geometryIndex: number}) => d.geometryIndex)
}

/** Where a geometry of it lies in its buffers (in indices, or in vertices when it has none) */
export function rangeOf(mesh: BatchedMesh, geometry: number): {start: number, count: number} {
    const m = mesh as any
    return m.getGeometryRangeAt ? m.getGeometryRangeAt(geometry) : m._drawRanges[geometry]
}
