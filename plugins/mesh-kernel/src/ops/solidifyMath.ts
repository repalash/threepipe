/**
 * The vector helpers of Solidify, ported from Blender's `math_vector.cc` / `math_geom_inline.cc`, shared by the BMesh
 * port (`solidify.ts`) and the array port (`solidifyMesh.ts`). Internal: not exported from the package.
 */
import {Vec3, v3add, v3cross, v3dot, v3len, v3mul, v3normalize, v3sub} from '../math'

/** `SMALL_NUMBER` from `math_geom_inline.cc:18`, the guard inside the shell-distance helpers. */
const SMALL_NUMBER = 1e-8

// region Blender maths helpers

/** `safe_asinf`: `asin` with the argument clamped, so a rounding overshoot cannot produce NaN. */
function safeAsin(x: number): number {
    return Math.asin(Math.max(-1, Math.min(1, x)))
}

/**
 * Angle between two unit vectors. Port of `angle_normalized_v3v3` (`math_vector.cc:335`), which goes
 * through the chord length rather than `acos(dot)` because that loses precision near 0 and pi - and
 * near 0 is exactly where a nearly flat surface lives.
 */
export function angleNormalized(a: Vec3, b: Vec3): number {
    if (v3dot(a, b) >= 0) return 2 * safeAsin(v3len(v3sub(a, b)) / 2)
    return Math.PI - 2 * safeAsin(v3len(v3add(a, b)) / 2)
}

/** `angle_v3v3` (`math_vector.cc:250`): normalise both, then {@link angleNormalized}. */
function angleV3V3(a: Vec3, b: Vec3): number {
    return angleNormalized(v3normalize(a), v3normalize(b))
}

/**
 * `shell_v3v3_normalized_to_dist` (`math_geom_inline.cc:133`): how far along the unit vector `a` you
 * must travel for the component along the unit vector `b` to be one unit, i.e. `1 / |cos|`.
 *
 * This single line is the whole of "even thickness". Offsetting a vertex along its own normal moves
 * it `cos(angle)` of the way off each of its faces, so a corner comes out thin; multiplying by
 * `1 / cos(angle)` puts it back.
 */
export function shellNormalizedToDist(a: Vec3, b: Vec3): number {
    const angleCos = Math.abs(v3dot(a, b))
    return angleCos < SMALL_NUMBER ? 1 : 1 / angleCos
}

/** `project_plane_normalized_v3_v3v3`: the component of `v` perpendicular to the unit `axis`. */
function projectPlaneNormalized(v: Vec3, axis: Vec3): Vec3 {
    return v3sub(v, v3mul(axis, v3dot(v, axis)))
}

/**
 * `angle_signed_on_axis_v3v3_v3` (`math_vector.cc:379`): the angle from `v2` round to `v1` about
 * `axis`, in `0..2pi` rather than `0..pi`. Solidify feeds it two face normals and the shared edge, so
 * the result is a dihedral angle in which below pi means convex and above means concave - which is
 * the distinction both the angle clamp and `bevel_convex` are made of.
 */
export function angleSignedOnAxis(v1: Vec3, v2: Vec3, axis: Vec3): number {
    const v1Proj = projectPlaneNormalized(v1, axis)
    const v2Proj = projectPlaneNormalized(v2, axis)
    const angle = angleV3V3(v1Proj, v2Proj)
    if (v3dot(v3cross(v2Proj, v1Proj), axis) < 0) return 2 * Math.PI - angle
    return angle
}

/**
 * `mid_v3_v3v3_angle_weighted` (`math_vector.cc:227`): the bisector of two unit normals, scaled by
 * how far apart they are.
 *
 * Blender's constant looks wrong and is not: `M_2_PI` is `2/pi`, not `2*pi`, so the scale is
 * `(4/pi) * acos(|a + b| / 2)`, running 0 for parallel normals to 2 for opposed ones. Its own comment
 * says the point is a 0-1-ish factor rather than an angle. Only the high-quality normal pass uses it.
 */
export function midAngleWeighted(a: Vec3, b: Vec3): Vec3 {
    const sum = v3add(a, b)
    const len = v3len(sum)
    const dir: Vec3 = len !== 0 ? [sum[0] / len, sum[1] / len, sum[2] / len] : [0, 0, 0]
    // `normalize_v3` returns the length it had before normalising, which is what `acosf` is given.
    const factor = (2 / Math.PI) * 2 * Math.acos(Math.max(-1, Math.min(1, len / 2)))
    return v3mul(dir, factor)
}

