import {BufferGeometry} from 'three'

/**
 * Load options for point clouds (PLY files without faces, and the XYZ and PCD importers of
 * `@threepipe/plugins-extra-importers`). Pass via `viewer.load(url, options)`.
 */
export interface PointCloudLoadOptions {
    /**
     * Size of the points in world units. By default it's worked out from the cloud with {@link estimatePointSize}, so
     * neighbouring points about touch, at any scale.
     */
    pointSize?: number
}

/**
 * A point size, in world units, at which neighbouring points of a cloud about touch: the spacing of the points, the
 * median distance from a point to its nearest other point. Measured for up to 64 points spread evenly through the
 * position array (fewer for very large clouds, so the work stays under about 64 million distance checks; 0.1 s for 10
 * million points), the same points every time.
 * Repeated points are skipped. Returns 1 (`PointsMaterial`'s default) when there are fewer than two distinct points.
 */
export function estimatePointSize(geometry: BufferGeometry): number {
    const position = geometry.getAttribute('position')
    const n = position?.count ?? 0
    if (n < 2) return 1
    // flat x, y, z for the inner loop (getX/getY/getZ per point would be much slower). Interleaved, other item sizes and
    // normalized integers (quantized positions: getX decodes them) are copied out as floats first
    let xyz = position.array as ArrayLike<number>
    if ((position as any).isInterleavedBufferAttribute || position.itemSize !== 3 || position.normalized) {
        const flat = new Float32Array(n * 3)
        for (let i = 0; i < n; i++) {
            flat[i * 3] = position.getX(i)
            flat[i * 3 + 1] = position.getY(i)
            flat[i * 3 + 2] = position.getZ(i)
        }
        xyz = flat
    }
    const samples = Math.min(n, Math.max(8, Math.min(64, Math.floor(64e6 / n))))
    const distances: number[] = []
    for (let s = 0; s < samples; s++) {
        const i = Math.floor((s + 0.5) * n / samples)
        const x = xyz[i * 3], y = xyz[i * 3 + 1], z = xyz[i * 3 + 2]
        let nearest = Infinity
        for (let j = 0; j < n; j++) {
            const dx = xyz[j * 3] - x, dy = xyz[j * 3 + 1] - y, dz = xyz[j * 3 + 2] - z
            const d2 = dx * dx + dy * dy + dz * dz
            if (d2 > 0 && d2 < nearest) nearest = d2
        }
        if (nearest < Infinity) distances.push(Math.sqrt(nearest))
    }
    if (!distances.length) return 1
    distances.sort((a, b) => a - b)
    const size = distances[distances.length >> 1]
    return Number.isFinite(size) && size > 0 ? size : 1
}
