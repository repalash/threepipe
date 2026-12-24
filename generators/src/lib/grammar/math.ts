// Double-precision vectors, quaternions and 3×3 matrices with glam's formulas (glam's DVec2, DVec3, DQuat, DMat3).
// Ported from glam 0.33 src/f64/{dvec3.rs, dvec4.rs, dquat.rs, dmat3.rs} (MIT OR Apache-2.0, Cameron Hart).
// The values are plain arrays in glam's serde order, so they are the same JSON as upstream: a vector is `[x, y, z]`,
// a quaternion `[x, y, z, w]`, a matrix its nine numbers column by column. JavaScript numbers are f64, as glam's D types.

/** A 2-component vector `[x, y]` (glam's DVec2). */
export type DVec2 = readonly [number, number]
/** A 3-component vector `[x, y, z]` (glam's DVec3, symbios-shape's `Vec3`). */
export type Vec3 = readonly [number, number, number]
/** A quaternion `[x, y, z, w]` (glam's DQuat, symbios-shape's `Quat`). */
export type Quat = readonly [number, number, number, number]
/** A 3×3 matrix, column-major: `[x_axis.x, x_axis.y, x_axis.z, y_axis.x, …]` (glam's DMat3). */
export type DMat3 = readonly [number, number, number, number, number, number, number, number, number]

export const VEC3_ZERO: Vec3 = [0, 0, 0]
export const VEC3_ONE: Vec3 = [1, 1, 1]
export const VEC3_X: Vec3 = [1, 0, 0]
export const VEC3_Y: Vec3 = [0, 1, 0]
export const VEC3_Z: Vec3 = [0, 0, 1]
export const VEC3_NEG_X: Vec3 = [-1, 0, 0]
export const VEC3_NEG_Y: Vec3 = [0, -1, 0]
export const VEC3_NEG_Z: Vec3 = [0, 0, -1]
export const QUAT_IDENTITY: Quat = [0, 0, 0, 1]

/** A vector. */
export function vec3(x: number, y: number, z: number): Vec3 {
    return [x, y, z]
}

/** `a + b`. */
export function vec3Add(a: Vec3, b: Vec3): Vec3 {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

/** `a - b`. */
export function vec3Sub(a: Vec3, b: Vec3): Vec3 {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/** `v * s`. */
export function vec3Scale(v: Vec3, s: number): Vec3 {
    return [v[0] * s, v[1] * s, v[2] * s]
}

/** `a * b`, component by component. */
export function vec3Mul(a: Vec3, b: Vec3): Vec3 {
    return [a[0] * b[0], a[1] * b[1], a[2] * b[2]]
}

/** `-v`. */
export function vec3Neg(v: Vec3): Vec3 {
    return [-v[0], -v[1], -v[2]]
}

/** The dot product. */
export function vec3Dot(a: Vec3, b: Vec3): number {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/** The cross product. */
export function vec3Cross(a: Vec3, b: Vec3): Vec3 {
    return [a[1] * b[2] - b[1] * a[2], a[2] * b[0] - b[2] * a[0], a[0] * b[1] - b[0] * a[1]]
}

/** The squared length. */
export function vec3LengthSquared(v: Vec3): number {
    return vec3Dot(v, v)
}

/** The length. */
export function vec3Length(v: Vec3): number {
    return Math.sqrt(vec3Dot(v, v))
}

/** `v / |v|` as glam computes it (`v * (1 / |v|)`); not finite for a zero vector. */
export function vec3Normalize(v: Vec3): Vec3 {
    return vec3Scale(v, 1 / vec3Length(v))
}

/** The absolute value of each component. */
export function vec3Abs(v: Vec3): Vec3 {
    return [Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2])]
}

/** The smaller of each pair of components, as glam picks it (`if a < b { a } else { b }`). */
export function vec3Min(a: Vec3, b: Vec3): Vec3 {
    return [a[0] < b[0] ? a[0] : b[0], a[1] < b[1] ? a[1] : b[1], a[2] < b[2] ? a[2] : b[2]]
}

/** The larger of each pair of components, as glam picks it (`if a > b { a } else { b }`). */
export function vec3Max(a: Vec3, b: Vec3): Vec3 {
    return [a[0] > b[0] ? a[0] : b[0], a[1] > b[1] ? a[1] : b[1], a[2] > b[2] ? a[2] : b[2]]
}

/** Whether every component is finite. */
export function vec3IsFinite(v: Vec3): boolean {
    return Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2])
}

/** A quaternion from its components. */
export function quatFromXYZW(x: number, y: number, z: number, w: number): Quat {
    return [x, y, z, w]
}

/** The squared length of a quaternion. */
export function quatLengthSquared(q: Quat): number {
    return q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]
}

/** The length of a quaternion. */
export function quatLength(q: Quat): number {
    return Math.sqrt(quatLengthSquared(q))
}

/** `q / |q|` as glam computes it (`q * (1 / |q|)`). */
export function quatNormalize(q: Quat): Quat {
    const r = 1 / quatLength(q)
    return [q[0] * r, q[1] * r, q[2] * r, q[3] * r]
}

/** Whether every component is finite. */
export function quatIsFinite(q: Quat): boolean {
    return Number.isFinite(q[0]) && Number.isFinite(q[1]) && Number.isFinite(q[2]) && Number.isFinite(q[3])
}

/** Whether `q` has length 1, within glam's threshold (`|len² - 1| <= 2e-4`). */
export function quatIsNormalized(q: Quat): boolean {
    return Math.abs(quatLengthSquared(q) - 1) <= 2e-4
}

/** The inverse of a unit quaternion (its conjugate). */
export function quatInverse(q: Quat): Quat {
    return [-q[0], -q[1], -q[2], q[3]]
}

/** `a * b`: the rotation `b` then `a`. */
export function quatMul(a: Quat, b: Quat): Quat {
    const [x0, y0, z0, w0] = a
    const [x1, y1, z1, w1] = b
    return [
        w0 * x1 + x0 * w1 + y0 * z1 - z0 * y1,
        w0 * y1 - x0 * z1 + y0 * w1 + z0 * x1,
        w0 * z1 + x0 * y1 - y0 * x1 + z0 * w1,
        w0 * w1 - x0 * x1 - y0 * y1 - z0 * z1,
    ]
}

/** `q * v`: `v` rotated by `q` (glam's `mul_vec3`). */
export function quatMulVec3(q: Quat, v: Vec3): Vec3 {
    const w = q[3]
    const b: Vec3 = [q[0], q[1], q[2]]
    const b2 = vec3Dot(b, b)
    return vec3Add(vec3Add(vec3Scale(v, w * w - b2), vec3Scale(b, vec3Dot(v, b) * 2)), vec3Scale(vec3Cross(b, v), w * 2))
}

/** A matrix from its nine numbers, column-major (glam's `from_cols_array`). */
export function mat3FromColsArray(m: readonly number[]): DMat3 {
    return [m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]]
}

/** A diagonal matrix. */
export function mat3FromDiagonal(d: Vec3): DMat3 {
    return [d[0], 0, 0, 0, d[1], 0, 0, 0, d[2]]
}

/** The rotation matrix of a unit quaternion (glam's `DMat3::from_quat`). */
export function mat3FromQuat(q: Quat): DMat3 {
    const [x, y, z, w] = q
    const x2 = x + x, y2 = y + y, z2 = z + z
    const xx = x * x2, xy = x * y2, xz = x * z2
    const yy = y * y2, yz = y * z2, zz = z * z2
    const wx = w * x2, wy = w * y2, wz = w * z2
    return [
        1 - (yy + zz), xy + wz, xz - wy,
        xy - wz, 1 - (xx + zz), yz + wx,
        xz + wy, yz - wx, 1 - (xx + yy),
    ]
}

/** `m * v` (glam's `mul_vec3`: the columns scaled by v's components and summed in order). */
export function mat3MulVec3(m: DMat3, v: Vec3): Vec3 {
    let res = vec3Scale([m[0], m[1], m[2]], v[0])
    res = vec3Add(res, vec3Scale([m[3], m[4], m[5]], v[1]))
    res = vec3Add(res, vec3Scale([m[6], m[7], m[8]], v[2]))
    return res
}

/** `a * b`. */
export function mat3Mul(a: DMat3, b: DMat3): DMat3 {
    const c0 = mat3MulVec3(a, [b[0], b[1], b[2]])
    const c1 = mat3MulVec3(a, [b[3], b[4], b[5]])
    const c2 = mat3MulVec3(a, [b[6], b[7], b[8]])
    return [c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], c2[0], c2[1], c2[2]]
}

/** The transpose. */
export function mat3Transpose(m: DMat3): DMat3 {
    return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]
}
