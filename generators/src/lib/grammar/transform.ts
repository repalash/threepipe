// Ported from bevy_symbios_shape 0.11.0 src/transform.rs (MIT, TheJanusStream; LICENSE-bevy_symbios_shape), lines
// 1–63: `scope_to_transform`, a scope (f64, anchored at its minimum corner) to a placement (f32, at its centroid, the
// extents as the scale) for the unit meshes of mesh.ts and for registered assets.
//
// The f32 quaternion is normalized as glam 0.33 does on aarch64 (its NEON `Vec4`): the dot product is the pairwise
// sum (x² + y²) + (z² + w²), then multiplied by `1 / sqrt(dot)`. The goldens are made there. glam's SSE2 build
// (x86_64) divides by sqrt(dot) and sums as (x² + z²) + (y² + w²), and its scalar build sums left to right, so a Bevy
// build on another platform can differ from this in the last bit of a rotation.

import {quatMulVec3, type Quat, type Vec3, vec3Add, vec3Scale} from './math.js'
import type {Scope} from './scope.js'

const f = Math.fround

/** A placement (Bevy's `Transform`): f32 values, the rotation a unit quaternion (x, y, z, w). */
export interface Transform {
    translation: [number, number, number]
    rotation: [number, number, number, number]
    scale: [number, number, number]
}

/**
 * `v` away from zero, its sign kept (`nonzero`): at least 1e-3 (depth-buffer safety: a flat scope at 1e-5 would
 * z-fight with its neighbours at typical camera distances).
 */
export function nonzero(v: number): number {
    const m = f(1e-3)
    // `v.max(1e-3)`; `v.min(-1e-3)` (f32::min: a NaN gives the bound; NaN ≥ 0 is false, so it lands here)
    if (v >= 0) return v > m ? v : m
    return Number.isNaN(v) ? -m : v < -m ? v : -m
}

/** glam's NEON `Quat::normalize` of an f32 quaternion */
export function quatNormalizeF32(q: readonly [number, number, number, number]): [number, number, number, number] {
    const [x, y, z, w] = q
    const dot = f(f(f(x * x) + f(y * y)) + f(f(z * z) + f(w * w)))
    const r = f(1 / f(Math.sqrt(dot)))
    return [f(x * r), f(y * r), f(z * r), f(w * r)]
}

/**
 * A scope to a placement (`scope_to_transform`): the centroid `position + rotation · (size / 2)` in f64, then f32;
 * the rotation to f32 and normalized; the scale the size (sign kept: a negative size mirrors), each at least 1e-3
 * from zero.
 */
export function scopeToTransform(scope: Scope): Transform {
    const halfSize: Vec3 = vec3Scale(scope.size, 0.5)
    const center = vec3Add(scope.position, quatMulVec3(scope.rotation, halfSize))
    const dq: Quat = scope.rotation
    return {
        translation: [f(center[0]), f(center[1]), f(center[2])],
        rotation: quatNormalizeF32([f(dq[0]), f(dq[1]), f(dq[2]), f(dq[3])]),
        scale: [nonzero(f(scope.size[0])), nonzero(f(scope.size[1])), nonzero(f(scope.size[2]))],
    }
}
