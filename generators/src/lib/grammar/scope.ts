// Ported from symbios-shape 0.5.0 src/scope.rs (MIT, TheJanusStream)

import {ShapeError} from './error.js'
import {
    type Quat, QUAT_IDENTITY, quatIsFinite, quatIsNormalized, quatMulVec3, type Vec3, vec3, vec3Add, vec3IsFinite,
    VEC3_ONE, VEC3_ZERO,
} from './math.js'

export type {Quat, Vec3} from './math.js'

/**
 * An oriented bounding box: the coordinate frame of a shape. Every operation turns a parent scope into child scopes.
 * - `position`: where the scope's local origin is in the world, the `(0, 0, 0)` corner of the box, not its centre.
 *   A world corner is `position + rotation * (u·sx, v·sy, w·sz)` with each coordinate in [0, 1] (`scopeWorldPoint`).
 * - `rotation`: local to world, a unit quaternion (`scopeValidate` checks it).
 * - `size`: the extents along local X, Y and Z, not negative. Zero is allowed: a footprint has `size.y = 0` until
 *   `Extrude`, and a face from `Comp(Faces)` has `size.z = 0`.
 */
export interface Scope {
    position: Vec3
    rotation: Quat
    size: Vec3
}

/** A unit scope at the origin with no rotation. */
export function scopeUnit(): Scope {
    return {position: VEC3_ZERO, rotation: QUAT_IDENTITY, size: VEC3_ONE}
}

/** A scope. */
export function scopeNew(position: Vec3, rotation: Quat, size: Vec3): Scope {
    return {position, rotation, size}
}

/**
 * Checks that every field is finite, the rotation is a unit quaternion and no size is negative; throws
 * `InvalidNumericValue` otherwise. Zero sizes pass: a root footprint has Y = 0 before `Extrude`, and a face scope
 * Z = 0. A negative size has no meaning and would corrupt operations such as `Split` downstream.
 */
export function scopeValidate(scope: Scope): void {
    if (!vec3IsFinite(scope.position) || !quatIsFinite(scope.rotation) || !vec3IsFinite(scope.size)) {
        throw new ShapeError('InvalidNumericValue')
    }
    if (!quatIsNormalized(scope.rotation)) throw new ShapeError('InvalidNumericValue')
    if (scope.size[0] < 0 || scope.size[1] < 0 || scope.size[2] < 0) throw new ShapeError('InvalidNumericValue')
}

/** The world position of the local point `(u, v, w)`, each coordinate in [0, 1] of the scope's size. */
export function scopeWorldPoint(scope: Scope, u: number, v: number, w: number): Vec3 {
    const local = vec3(u * scope.size[0], v * scope.size[1], w * scope.size[2])
    return vec3Add(scope.position, quatMulVec3(scope.rotation, local))
}
