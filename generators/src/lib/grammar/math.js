// Double-precision vectors, quaternions and 3×3 matrices with glam's formulas (glam's DVec2, DVec3, DQuat, DMat3).
// Ported from glam 0.33 src/f64/{dvec3.rs, dvec4.rs, dquat.rs, dmat3.rs} (MIT OR Apache-2.0, Cameron Hart).
// The values are plain arrays in glam's serde order, so they are the same JSON as upstream: a vector is `[x, y, z]`,
// a quaternion `[x, y, z, w]`, a matrix its nine numbers column by column. JavaScript numbers are f64, as glam's D types.
export const VEC3_ZERO = [0, 0, 0];
export const VEC3_ONE = [1, 1, 1];
export const VEC3_X = [1, 0, 0];
export const VEC3_Y = [0, 1, 0];
export const VEC3_Z = [0, 0, 1];
export const VEC3_NEG_X = [-1, 0, 0];
export const VEC3_NEG_Y = [0, -1, 0];
export const VEC3_NEG_Z = [0, 0, -1];
export const QUAT_IDENTITY = [0, 0, 0, 1];
/**
 * The transcendental functions of the engine: JavaScript's `Math` by default. Rust's std calls the platform's libm
 * (glibc on Linux), and V8's results differ from glibc's in the last bit (1 ulp) for a few percent of inputs, so a
 * roof's coordinates can differ from a Rust build by ~1e-15. A host that needs models bit-identical to a Rust build
 * on one platform can set these to an implementation with that platform's results.
 */
export const libm = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    atan: Math.atan,
    pow: Math.pow,
    /** f64 `acos` (mikktspace's angle weights: `(x as f64).acos() as f32`) */
    acos: Math.acos,
    /** f32 `sin` (Rust's `f32::sin`, the platform's `sinf`), of and to an f32 value; the mesher's round sections */
    sinf: (x) => Math.fround(Math.sin(x)),
    /** f32 `cos` (Rust's `f32::cos`, the platform's `cosf`) */
    cosf: (x) => Math.fround(Math.cos(x)),
};
/** A vector. */
export function vec3(x, y, z) {
    return [x, y, z];
}
/** `a + b`. */
export function vec3Add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
/** `a - b`. */
export function vec3Sub(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
/** `v * s`. */
export function vec3Scale(v, s) {
    return [v[0] * s, v[1] * s, v[2] * s];
}
/** `a * b`, component by component. */
export function vec3Mul(a, b) {
    return [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
}
/** `-v`. */
export function vec3Neg(v) {
    return [-v[0], -v[1], -v[2]];
}
/** The dot product. */
export function vec3Dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
/** The cross product. */
export function vec3Cross(a, b) {
    return [a[1] * b[2] - b[1] * a[2], a[2] * b[0] - b[2] * a[0], a[0] * b[1] - b[0] * a[1]];
}
/** The squared length. */
export function vec3LengthSquared(v) {
    return vec3Dot(v, v);
}
/** The length. */
export function vec3Length(v) {
    return Math.sqrt(vec3Dot(v, v));
}
/** `v / |v|` as glam computes it (`v * (1 / |v|)`); not finite for a zero vector. */
export function vec3Normalize(v) {
    return vec3Scale(v, 1 / vec3Length(v));
}
/** The absolute value of each component. */
export function vec3Abs(v) {
    return [Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2])];
}
/** The smaller of each pair of components, as glam picks it (`if a < b { a } else { b }`). */
export function vec3Min(a, b) {
    return [a[0] < b[0] ? a[0] : b[0], a[1] < b[1] ? a[1] : b[1], a[2] < b[2] ? a[2] : b[2]];
}
/** The larger of each pair of components, as glam picks it (`if a > b { a } else { b }`). */
export function vec3Max(a, b) {
    return [a[0] > b[0] ? a[0] : b[0], a[1] > b[1] ? a[1] : b[1], a[2] > b[2] ? a[2] : b[2]];
}
/** Whether every component is finite. */
export function vec3IsFinite(v) {
    return Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
}
/** A quaternion from its components. */
export function quatFromXYZW(x, y, z, w) {
    return [x, y, z, w];
}
/** The squared length of a quaternion. */
export function quatLengthSquared(q) {
    return q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
}
/** The length of a quaternion. */
export function quatLength(q) {
    return Math.sqrt(quatLengthSquared(q));
}
/** `q / |q|` as glam computes it (`q * (1 / |q|)`). */
export function quatNormalize(q) {
    const r = 1 / quatLength(q);
    return [q[0] * r, q[1] * r, q[2] * r, q[3] * r];
}
/** Whether every component is finite. */
export function quatIsFinite(q) {
    return Number.isFinite(q[0]) && Number.isFinite(q[1]) && Number.isFinite(q[2]) && Number.isFinite(q[3]);
}
/** Whether `q` has length 1, within glam's threshold (`|len² - 1| <= 2e-4`). */
export function quatIsNormalized(q) {
    return Math.abs(quatLengthSquared(q) - 1) <= 2e-4;
}
/** The inverse of a unit quaternion (its conjugate). */
export function quatInverse(q) {
    return [-q[0], -q[1], -q[2], q[3]];
}
/** `a * b`: the rotation `b` then `a`. */
export function quatMul(a, b) {
    const [x0, y0, z0, w0] = a;
    const [x1, y1, z1, w1] = b;
    return [
        w0 * x1 + x0 * w1 + y0 * z1 - z0 * y1,
        w0 * y1 - x0 * z1 + y0 * w1 + z0 * x1,
        w0 * z1 + x0 * y1 - y0 * x1 + z0 * w1,
        w0 * w1 - x0 * x1 - y0 * y1 - z0 * z1,
    ];
}
/** `q * v`: `v` rotated by `q` (glam's `mul_vec3`). */
export function quatMulVec3(q, v) {
    const w = q[3];
    const b = [q[0], q[1], q[2]];
    const b2 = vec3Dot(b, b);
    return vec3Add(vec3Add(vec3Scale(v, w * w - b2), vec3Scale(b, vec3Dot(v, b) * 2)), vec3Scale(vec3Cross(b, v), w * 2));
}
/** A matrix from its nine numbers, column-major (glam's `from_cols_array`). */
export function mat3FromColsArray(m) {
    return [m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]];
}
/** A diagonal matrix. */
export function mat3FromDiagonal(d) {
    return [d[0], 0, 0, 0, d[1], 0, 0, 0, d[2]];
}
/** The rotation matrix of a unit quaternion (glam's `DMat3::from_quat`). */
export function mat3FromQuat(q) {
    const [x, y, z, w] = q;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    return [
        1 - (yy + zz), xy + wz, xz - wy,
        xy - wz, 1 - (xx + zz), yz + wx,
        xz + wy, yz - wx, 1 - (xx + yy),
    ];
}
/** `m * v` (glam's `mul_vec3`: the columns scaled by v's components and summed in order). */
export function mat3MulVec3(m, v) {
    let res = vec3Scale([m[0], m[1], m[2]], v[0]);
    res = vec3Add(res, vec3Scale([m[3], m[4], m[5]], v[1]));
    res = vec3Add(res, vec3Scale([m[6], m[7], m[8]], v[2]));
    return res;
}
/** `a * b`. */
export function mat3Mul(a, b) {
    const c0 = mat3MulVec3(a, [b[0], b[1], b[2]]);
    const c1 = mat3MulVec3(a, [b[3], b[4], b[5]]);
    const c2 = mat3MulVec3(a, [b[6], b[7], b[8]]);
    return [c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], c2[0], c2[1], c2[2]];
}
/** The transpose. */
export function mat3Transpose(m) {
    return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}
// ── Used by the interpreter ──────────────────────────────────────────────────
/** Rust's `f64::signum`: 1 or −1 by the sign bit (−0 gives −1), NaN for NaN. */
export function signumF64(v) {
    if (Number.isNaN(v))
        return NaN;
    return v < 0 || Object.is(v, -0) ? -1 : 1;
}
/** Any unit vector orthogonal to a unit vector (glam's `any_orthonormal_vector`, Pixar's ONB). */
export function vec3AnyOrthonormalVector(v) {
    const sign = signumF64(v[2]);
    const a = -1 / (sign + v[2]);
    const b = v[0] * v[1] * a;
    return [b, sign + v[1] * v[1] * a, -v[1]];
}
/** The rotation of `angle` radians about a unit `axis` (glam's `from_axis_angle`: `axis * sin(a/2)`, `cos(a/2)`). */
export function quatFromAxisAngle(axis, angle) {
    const s = libm.sin(angle * 0.5), c = libm.cos(angle * 0.5);
    const v = vec3Scale(axis, s);
    return [v[0], v[1], v[2], c];
}
/** The rotation about X (glam's `from_rotation_x`). */
export function quatFromRotationX(angle) {
    return [libm.sin(angle * 0.5), 0, 0, libm.cos(angle * 0.5)];
}
/** The rotation about Y (glam's `from_rotation_y`). */
export function quatFromRotationY(angle) {
    return [0, libm.sin(angle * 0.5), 0, libm.cos(angle * 0.5)];
}
/** The rotation about Z (glam's `from_rotation_z`). */
export function quatFromRotationZ(angle) {
    return [0, 0, libm.sin(angle * 0.5), libm.cos(angle * 0.5)];
}
/** The rotation whose matrix has these unit columns (glam's `from_rotation_axes`, DirectXMath's method). */
export function quatFromRotationAxes(xAxis, yAxis, zAxis) {
    const [m00, m01, m02] = xAxis;
    const [m10, m11, m12] = yAxis;
    const [m20, m21, m22] = zAxis;
    if (m22 <= 0) {
        // x² + y² >= z² + w²
        const dif10 = m11 - m00;
        const omm22 = 1 - m22;
        if (dif10 <= 0) {
            const fourXsq = omm22 - dif10;
            const inv4x = 0.5 / Math.sqrt(fourXsq);
            return [fourXsq * inv4x, (m01 + m10) * inv4x, (m02 + m20) * inv4x, (m12 - m21) * inv4x];
        }
        const fourYsq = omm22 + dif10;
        const inv4y = 0.5 / Math.sqrt(fourYsq);
        return [(m01 + m10) * inv4y, fourYsq * inv4y, (m12 + m21) * inv4y, (m20 - m02) * inv4y];
    }
    // z² + w² >= x² + y²
    const sum10 = m11 + m00;
    const opm22 = 1 + m22;
    if (sum10 <= 0) {
        const fourZsq = opm22 - sum10;
        const inv4z = 0.5 / Math.sqrt(fourZsq);
        return [(m02 + m20) * inv4z, (m12 + m21) * inv4z, fourZsq * inv4z, (m01 - m10) * inv4z];
    }
    const fourWsq = opm22 + sum10;
    const inv4w = 0.5 / Math.sqrt(fourWsq);
    return [(m12 - m21) * inv4w, (m20 - m02) * inv4w, (m01 - m10) * inv4w, fourWsq * inv4w];
}
/** A matrix from its three columns. */
export function mat3FromCols(x, y, z) {
    return [x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]];
}
/** The rotation of a rotation matrix (glam's `DQuat::from_mat3`). */
export function quatFromMat3(m) {
    return quatFromRotationAxes([m[0], m[1], m[2]], [m[3], m[4], m[5]], [m[6], m[7], m[8]]);
}
/** The shortest rotation from unit vector `from` to unit vector `to` (glam's `from_rotation_arc`). */
export function quatFromRotationArc(from, to) {
    const ONE_MINUS_EPS = 1 - 2 * Number.EPSILON;
    const dot = vec3Dot(from, to);
    if (dot > ONE_MINUS_EPS)
        return QUAT_IDENTITY; // 0°: from ≈ to
    if (dot < -ONE_MINUS_EPS)
        return quatFromAxisAngle(vec3AnyOrthonormalVector(from), Math.PI); // 180°
    const c = vec3Cross(from, to);
    return quatNormalize([c[0], c[1], c[2], 1 + dot]);
}
