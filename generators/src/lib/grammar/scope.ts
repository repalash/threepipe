// Ported from symbios-shape 0.5.0 src/scope.rs (MIT, TheJanusStream)

import {ShapeError} from './error.js'
import {
    type DVec2, type Quat, QUAT_IDENTITY, quatIsFinite, quatIsNormalized, quatMulVec3, type Vec3, vec3, vec3Add, vec3IsFinite,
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
 * - `footprint` (threepipe's, not upstream's; left out for a box): a horizontal polygon, the scope's cross-section
 *   along its local Y, so the scope is the prism of that polygon (a footprint while `size.y` is 0). Points `[u, w]` in
 *   normalized [0, 1]² of (`size.x`, `size.z`), as the `Polygon` face profile's, so `Size`, `Scale`, `Translate`,
 *   `Rotate` and `Center` move and stretch it with the box; counter-clockwise seen from above (local +Y), no repeated
 *   or collinear points, its bounds the box's ([0, 1] on both axes). `scopeFromFootprint` makes one; footprint.ts has
 *   the plane geometry and interpreter.ts what each op does with it.
 */
export interface Scope {
    position: Vec3
    rotation: Quat
    size: Vec3
    footprint?: DVec2[]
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

/** A scope's footprint in its local metres (`[x, z]`), or `undefined` for a box. */
export function scopeFootprintLocal(scope: Scope): [number, number][] | undefined {
    const fp = scope.footprint
    if (!fp) return undefined
    const [sx, , sz] = scope.size
    return fp.map(([u, w]) => [u * sx, w * sz])
}

/**
 * The scope of a polygon `points` (`[x, z]`, local metres of `parent`), a prism from local height `y0` up by `sy`:
 * its box the polygon's bounds, in the parent's frame, the points normalized into it. `undefined` when the polygon
 * has no width or no depth.
 */
export function footprintScope(parent: Scope, points: readonly (readonly [number, number])[], y0: number, sy: number): Scope | undefined {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (const [x, z] of points) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (z < z0) z0 = z
        if (z > z1) z1 = z
    }
    const w = x1 - x0, d = z1 - z0
    if (!(w > 1e-9) || !(d > 1e-9)) return undefined
    const position = vec3Add(parent.position, quatMulVec3(parent.rotation, [x0, y0, z0]))
    return {position, rotation: parent.rotation, size: [w, sy, d], footprint: points.map(([x, z]) => [(x - x0) / w, (z - z0) / d] as const)}
}

/** Whether a footprint is its whole box: four points on the corners of [0, 1]². */
export function footprintIsRectangle(fp: readonly DVec2[]): boolean {
    if (fp.length !== 4) return false
    const corner = (v: number) => Math.abs(v) <= 1e-9 || Math.abs(v - 1) <= 1e-9
    if (!fp.every(([u, w]) => corner(u) && corner(w))) return false
    return new Set(fp.map(([u, w]) => `${Math.round(u)} ${Math.round(w)}`)).size === 4
}
