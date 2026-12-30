// Ported from symbios-shape 0.5.0 src/scope.rs (MIT, TheJanusStream)
import { ShapeError } from './error.js';
import { QUAT_IDENTITY, quatIsFinite, quatIsNormalized, quatMulVec3, vec3, vec3Add, vec3IsFinite, VEC3_ONE, VEC3_ZERO, } from './math.js';
/** A unit scope at the origin with no rotation. */
export function scopeUnit() {
    return { position: VEC3_ZERO, rotation: QUAT_IDENTITY, size: VEC3_ONE };
}
/** A scope. */
export function scopeNew(position, rotation, size) {
    return { position, rotation, size };
}
/**
 * Checks that every field is finite, the rotation is a unit quaternion and no size is negative; throws
 * `InvalidNumericValue` otherwise. Zero sizes pass: a root footprint has Y = 0 before `Extrude`, and a face scope
 * Z = 0. A negative size has no meaning and would corrupt operations such as `Split` downstream.
 */
export function scopeValidate(scope) {
    if (!vec3IsFinite(scope.position) || !quatIsFinite(scope.rotation) || !vec3IsFinite(scope.size)) {
        throw new ShapeError('InvalidNumericValue');
    }
    if (!quatIsNormalized(scope.rotation))
        throw new ShapeError('InvalidNumericValue');
    if (scope.size[0] < 0 || scope.size[1] < 0 || scope.size[2] < 0)
        throw new ShapeError('InvalidNumericValue');
}
/** The world position of the local point `(u, v, w)`, each coordinate in [0, 1] of the scope's size. */
export function scopeWorldPoint(scope, u, v, w) {
    const local = vec3(u * scope.size[0], v * scope.size[1], w * scope.size[2]);
    return vec3Add(scope.position, quatMulVec3(scope.rotation, local));
}
/** A scope's footprint in its local metres (`[x, z]`), or `undefined` for a box. */
export function scopeFootprintLocal(scope) {
    const fp = scope.footprint;
    if (!fp)
        return undefined;
    const [sx, , sz] = scope.size;
    return fp.map(([u, w]) => [u * sx, w * sz]);
}
/**
 * The scope of a polygon `points` (`[x, z]`, local metres of `parent`), a prism from local height `y0` up by `sy`:
 * its box the polygon's bounds, in the parent's frame, the points normalized into it. `undefined` when the polygon
 * has no width or no depth.
 */
export function footprintScope(parent, points, y0, sy) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of points) {
        if (x < x0)
            x0 = x;
        if (x > x1)
            x1 = x;
        if (z < z0)
            z0 = z;
        if (z > z1)
            z1 = z;
    }
    const w = x1 - x0, d = z1 - z0;
    if (!(w > 1e-9) || !(d > 1e-9))
        return undefined;
    const position = vec3Add(parent.position, quatMulVec3(parent.rotation, [x0, y0, z0]));
    return { position, rotation: parent.rotation, size: [w, sy, d], footprint: points.map(([x, z]) => [(x - x0) / w, (z - z0) / d]) };
}
/** Whether a footprint is its whole box: four points on the corners of [0, 1]². */
export function footprintIsRectangle(fp) {
    if (fp.length !== 4)
        return false;
    const corner = (v) => Math.abs(v) <= 1e-9 || Math.abs(v - 1) <= 1e-9;
    if (!fp.every(([u, w]) => corner(u) && corner(w)))
        return false;
    return new Set(fp.map(([u, w]) => `${Math.round(u)} ${Math.round(w)}`)).size === 4;
}
