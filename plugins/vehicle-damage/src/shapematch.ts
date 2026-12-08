/**
 * Shape matching (Müller et al. 2005, "Meshless deformations based on shape matching"): the rigid motion that best
 * fits a set of moved points to their rest positions: the translation is the move of the centroid, the rotation the
 * rotational part of Apq = sum (p - c)(q - c0)^T (p moved, q rest). For a rigid part bound to the damage lattice (an
 * engine block, `DamageDeformer`'s rigid groups in `@threepipe/vehicle-damage/three`): it slides back and turns with the
 * crushed bay around it instead of only sliding (as three-pbd's ShapeMatchingConstraint3d does).
 *
 * The rotation is extracted with Müller, Bender, Chentanez, Macklin 2016, "A Robust Method to Extract the Rotational
 * Part of Deformations" (MIG '16), Algorithm 1: iterate q <- exp(omega) q with
 * omega = sum_i r_i x a_i / (|sum_i r_i . a_i| + 1e-9), r_i and a_i the columns of R(q) and A. Robust for flat and
 * inverted point sets (no polar decomposition, no eigen solve), and warm started from the last frame's rotation. Pure
 * TypeScript: no three.js.
 */
export interface Quat {x: number, y: number, z: number, w: number}

/**
 * The best rotation `q` (updated in place, its current value the start) and the centroids, of `points` (moved) against
 * `rest`, both flat xyz arrays of the same length. `c0` and `c` receive the rest and moved centroids. The rigid motion
 * is then x -> R(q) (x - c0) + c.
 */
export function matchShape(rest: Float32Array, points: Float32Array, q: Quat, c0: {x: number, y: number, z: number}, c: {x: number, y: number, z: number}, maxIter = 20) {
    const n = Math.min(rest.length, points.length) / 3
    if (n < 1) return q
    let rx = 0, ry = 0, rz = 0, px = 0, py = 0, pz = 0
    for (let i = 0; i < 3 * n; i += 3) {
        rx += rest[i]; ry += rest[i + 1]; rz += rest[i + 2]
        px += points[i]; py += points[i + 1]; pz += points[i + 2]
    }
    c0.x = rx / n; c0.y = ry / n; c0.z = rz / n
    c.x = px / n; c.y = py / n; c.z = pz / n
    // A = sum (p - c)(q - c0)^T; column j = sum (p - c) * (q - c0)_j
    let a00 = 0, a10 = 0, a20 = 0, a01 = 0, a11 = 0, a21 = 0, a02 = 0, a12 = 0, a22 = 0
    for (let i = 0; i < 3 * n; i += 3) {
        const ux = points[i] - c.x, uy = points[i + 1] - c.y, uz = points[i + 2] - c.z
        const vx = rest[i] - c0.x, vy = rest[i + 1] - c0.y, vz = rest[i + 2] - c0.z
        a00 += ux * vx; a10 += uy * vx; a20 += uz * vx
        a01 += ux * vy; a11 += uy * vy; a21 += uz * vy
        a02 += ux * vz; a12 += uy * vz; a22 += uz * vz
    }
    return extractRotation([a00, a10, a20, a01, a11, a21, a02, a12, a22], q, maxIter)
}

/** Müller et al. 2016, Algorithm 1, on a column-major 3 x 3 matrix; `q` is the start and receives the result. */
export function extractRotation(A: ArrayLike<number>, q: Quat, maxIter = 20) {
    for (let iter = 0; iter < maxIter; iter++) {
        // R(q)'s columns
        const {x, y, z, w} = q
        const r0x = 1 - 2 * (y * y + z * z), r0y = 2 * (x * y + w * z), r0z = 2 * (x * z - w * y)
        const r1x = 2 * (x * y - w * z), r1y = 1 - 2 * (x * x + z * z), r1z = 2 * (y * z + w * x)
        const r2x = 2 * (x * z + w * y), r2y = 2 * (y * z - w * x), r2z = 1 - 2 * (x * x + y * y)
        // sum r_i x a_i and sum r_i . a_i
        const ox = (r0y * A[2] - r0z * A[1]) + (r1y * A[5] - r1z * A[4]) + (r2y * A[8] - r2z * A[7])
        const oy = (r0z * A[0] - r0x * A[2]) + (r1z * A[3] - r1x * A[5]) + (r2z * A[6] - r2x * A[8])
        const oz = (r0x * A[1] - r0y * A[0]) + (r1x * A[4] - r1y * A[3]) + (r2x * A[7] - r2y * A[6])
        const dot = r0x * A[0] + r0y * A[1] + r0z * A[2] + r1x * A[3] + r1y * A[4] + r1z * A[5] + r2x * A[6] + r2y * A[7] + r2z * A[8]
        const k = 1 / (Math.abs(dot) + 1e-9)
        const wx = ox * k, wy = oy * k, wz = oz * k, angle = Math.hypot(wx, wy, wz)
        if (angle < 1e-9) break
        // q <- quat(angle about omega) * q
        const s = Math.sin(angle / 2) / angle, dx = wx * s, dy = wy * s, dz = wz * s, dw = Math.cos(angle / 2)
        const nx = dw * x + dx * w + dy * z - dz * y
        const ny = dw * y - dx * z + dy * w + dz * x
        const nz = dw * z + dx * y - dy * x + dz * w
        const nw = dw * w - dx * x - dy * y - dz * z
        const l = Math.hypot(nx, ny, nz, nw) || 1
        q.x = nx / l; q.y = ny / l; q.z = nz / l; q.w = nw / l
    }
    return q
}
