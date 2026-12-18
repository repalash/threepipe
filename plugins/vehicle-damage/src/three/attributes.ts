import {BufferAttribute, BufferGeometry} from 'three'
import type {LatticeBinding} from '../lattice'

/**
 * The per-vertex damage attributes a damage paint shader reads (the plugin's `vehicleDamagePaintExtension`):
 * - `restPosition`: the vertex at rest, the domain of the paint's noise, so creases and chips stay put on the panel as
 *   it bends;
 * - `damage`: x = crush (the lattice's accumulated plastic compression, interpolated with the skinning weights),
 *   y = distortion (how far the local deformation gradient is from a rotation, |F^T F - I| / 2): the lattice bends at
 *   its node spacing, and this says where the metal between its nodes would have creased.
 */

/**
 * Adds the attributes the damage paint reads (rest position, zero damage). The rest positions are each vertex's decoded
 * xyz (an interleaved position attribute's array holds the other attributes too, a normalized one encoded values).
 */
export function initDamageAttributes(geometry: BufferGeometry) {
    const p = geometry.getAttribute('position')
    const rest = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
        rest[3 * i] = p.getX(i)
        rest[3 * i + 1] = p.getY(i)
        rest[3 * i + 2] = p.getZ(i)
    }
    geometry.setAttribute('restPosition', new BufferAttribute(rest, 3))
    geometry.setAttribute('damage', new BufferAttribute(new Float32Array(p.count * 2), 2))
}

/** Per binding, its gradients' buffer: reused each update (a new 9 x points array per part per frame was garbage). */
const gradientBuffers = new WeakMap<LatticeBinding, Float32Array<ArrayBuffer>>()

/** Per-vertex crush and distortion from the lattice through the binding (call when the lattice moved); pass the
 * lattice's `nodeGradients()` when several meshes update from the same state. */
export function updateDamageAttributes(geometry: BufferGeometry, binding: LatticeBinding, crush: ArrayLike<number>, nodeGradients?: Float32Array) {
    const a = geometry.getAttribute('damage') as BufferAttribute, d = a.array as Float32Array
    const ids = binding.nodeIds, w = binding.weights
    let buf = gradientBuffers.get(binding)
    if (!buf || buf.length !== 9 * binding.numPoints) gradientBuffers.set(binding, buf = new Float32Array(9 * binding.numPoints))
    const F = binding.gradients(buf, 'smooth', nodeGradients)
    for (let i = 0; i < binding.numPoints; i++) {
        let c = 0
        for (let k = 0; k < 4; k++) c += Math.max(0, w[4 * i + k]) * crush[ids[4 * i + k]]
        // C = F^T F; distortion = |C - I| (Frobenius), 0 for a rigid motion
        // F's 3x3 of point i at o (by offset: a subarray per point was a view object per point per frame)
        const o = 9 * i
        let s = 0
        for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) {
            const cij = F[o + r] * F[o + q] + F[o + 3 + r] * F[o + 3 + q] + F[o + 6 + r] * F[o + 6 + q]
            const e = cij - (r === q ? 1 : 0)
            s += e * e
        }
        d[2 * i] = c
        d[2 * i + 1] = Math.sqrt(s) * 0.5
    }
    a.needsUpdate = true
}
