import {BufferAttribute, BufferGeometry} from 'three'

/**
 * BufferGeometry.computeVertexNormals (three.js r168, core/BufferGeometry.js) on the typed arrays directly: the same
 * area-weighted face normals summed per vertex and normalized, without the per-vertex attribute accessors
 * (fromBufferAttribute, setXYZ, getX). A damaged body's meshes are re-deformed and re-normaled every frame while the
 * damage lattice moves ({@link DamageDeformer}); in the wreck-arena game three's version took 290 ms of a 2.5 s rail
 * hit (headless CPU profile), a stutter after the hit. Falls back to three's for attributes it can't index directly
 * (interleaved, normalized, not 3 components).
 */
export function computeVertexNormalsFast(geometry: BufferGeometry) {
    const position = geometry.getAttribute('position') as BufferAttribute | undefined
    let normal = geometry.getAttribute('normal') as BufferAttribute | undefined
    const plain = (a?: BufferAttribute) => !!a && !(a as any).isInterleavedBufferAttribute && a.itemSize === 3 && !a.normalized && a.array instanceof Float32Array
    if (!position || !plain(position) || (normal && !plain(normal))) return geometry.computeVertexNormals()
    if (!normal) {
        normal = new BufferAttribute(new Float32Array(position.count * 3), 3)
        geometry.setAttribute('normal', normal)
    }
    const p = position.array as Float32Array, n = normal.array as Float32Array
    n.fill(0)
    const index = geometry.index
    const add = (a: number, b: number, c: number) => {
        const ax = p[3 * a], ay = p[3 * a + 1], az = p[3 * a + 2]
        const bx = p[3 * b], by = p[3 * b + 1], bz = p[3 * b + 2]
        const cx = p[3 * c], cy = p[3 * c + 1], cz = p[3 * c + 2]
        // cb x ab, as three.js: cb = c - b, ab = a - b
        const ux = cx - bx, uy = cy - by, uz = cz - bz
        const vx = ax - bx, vy = ay - by, vz = az - bz
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
        n[3 * a] += nx; n[3 * a + 1] += ny; n[3 * a + 2] += nz
        n[3 * b] += nx; n[3 * b + 1] += ny; n[3 * b + 2] += nz
        n[3 * c] += nx; n[3 * c + 1] += ny; n[3 * c + 2] += nz
    }
    if (index) {
        const ix = index.array
        for (let i = 0, il = index.count; i < il; i += 3) add(ix[i], ix[i + 1], ix[i + 2])
    } else {
        for (let i = 0, il = position.count; i < il; i += 3) add(i, i + 1, i + 2)
    }
    // normalizeNormals: a zero vector stays zero (Vector3.normalize divides by length || 1)
    for (let i = 0; i < n.length; i += 3) {
        const l = Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1
        n[i] /= l; n[i + 1] /= l; n[i + 2] /= l
    }
    normal.needsUpdate = true
}
