import {BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute} from 'three'

// an id for each buffer seen: a replaced index, position or normal buffer changes the key
const bufferIds = new WeakMap<BufferAttribute | InterleavedBuffer, number>()
let nextBufferId = 0

function bufferKey(attribute: BufferAttribute | InterleavedBufferAttribute | null | undefined): string {
    if (!attribute) return '-'
    const data = (attribute as InterleavedBufferAttribute).isInterleavedBufferAttribute ? (attribute as InterleavedBufferAttribute).data : attribute as BufferAttribute
    let id = bufferIds.get(data)
    if (id === undefined) bufferIds.set(data, id = nextBufferId++)
    return id + '.' + data.version
}

/**
 * What the glass caches read of a geometry (the BVH of TransmissionGlassTracer, the containers of TransmissionSorter):
 * its index, position and normal buffers (which ones, and their versions), its groups and its draw range. An edit of
 * the vertices (geometry.translate, an attribute with needsUpdate) or of the topology changes it.
 */
export function transmissionGeometryKey(geometry: BufferGeometry): string {
    const range = geometry.drawRange
    return geometry.uuid + ':' + bufferKey(geometry.index) + ',' + bufferKey(geometry.attributes.position) + ',' +
        bufferKey(geometry.attributes.normal) + ':' + geometry.groups.map(g => g.start + '+' + g.count + '>' + (g.materialIndex ?? 0)).join(',') +
        ':' + range.start + '+' + range.count
}
