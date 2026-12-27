// Character mover maths ported from Box3D (https://github.com/erincatto/box3d):
// b3SolvePlanes and b3ClipVector from src/mover.c, b3SpringDamper from include/box3d/math_functions.h.
//
// SPDX-FileCopyrightText: 2025 Erin Catto
// SPDX-License-Identifier: MIT
//
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
// rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice
// and this permission notice shall be included in all copies or substantial portions of the Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
// WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
// COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

import {Vector3} from 'three'

/**
 * A collision plane between a mover and a surface, for {@link solvePlanes} (Box3D's `b3CollisionPlane`). The plane
 * holds the points `p` with `dot(normal, p) = offset`, relative to the mover's position: with the mover moved by a
 * delta `d`, its separation from the surface is `dot(normal, d) - offset` (Box3D's `b3PlaneSeparation`). A mover
 * overlapping the surface by `depth` has `offset = depth`.
 */
export interface MoverPlane {
    /** Unit, pointing from the surface towards the mover. */
    normal: Vector3
    offset: number
    /** The most this plane may push the mover (world units). Infinity is rigid; lower values make a soft surface. */
    pushLimit: number
    /** The push {@link solvePlanes} found (world units). */
    push: number
    /** {@link clipVector} clips against this plane (false for soft collision: the velocity along it is kept). */
    clipVelocity: boolean
}

/** The result of {@link solvePlanes}: the same object every call. */
export interface PlaneSolverResult {
    /** The final relative translation. */
    delta: Vector3
    /** The iterations used (for diagnostics). */
    iterationCount: number
}

/** Box3D's `B3_LINEAR_SLOP` (0.005 m) at one length unit per metre. */
export const LINEAR_SLOP = 0.005

const _result: PlaneSolverResult = {delta: new Vector3(), iterationCount: 0}

/**
 * Finds the translation closest to `targetDelta` that keeps the mover out of every plane (Box3D's `b3SolvePlanes`): a
 * Gauss-Seidel loop over the planes, each push accumulated and clamped to `0..pushLimit`, until the pushes settle.
 * Writes each plane's `push`. Returns the same object every call (and `out` when given).
 * @param slop - a small extra separation kept from every plane, against jitter (Box3D's linear slop, scaled by the
 * length units per metre)
 */
export function solvePlanes(targetDelta: Vector3, planes: readonly MoverPlane[], count = planes.length, slop = LINEAR_SLOP, out: PlaneSolverResult = _result): PlaneSolverResult {
    for (let i = 0; i < count; ++i) planes[i].push = 0

    const delta = out.delta.copy(targetDelta)
    const tolerance = slop

    let iteration
    for (iteration = 0; iteration < 20; ++iteration) {
        let totalPush = 0
        for (let planeIndex = 0; planeIndex < count; ++planeIndex) {
            const plane = planes[planeIndex]

            // Add slop to prevent jitter
            const separation = plane.normal.dot(delta) - plane.offset + slop

            let push = -separation

            // Clamp accumulated push
            const accumulatedPush = plane.push
            plane.push = Math.min(Math.max(plane.push + push, 0), plane.pushLimit)
            push = plane.push - accumulatedPush
            delta.addScaledVector(plane.normal, push)

            // Track maximum push for convergence
            totalPush += Math.abs(push)
        }

        if (totalPush < tolerance) break
    }

    out.iterationCount = iteration
    return out
}

/**
 * Removes the part of `vector` that goes into the planes that pushed (Box3D's `b3ClipVector`): a velocity stops pushing
 * into the walls and floor it is up against, so speed can't build up against a wall. Skips planes with no push or with
 * `clipVelocity` off. In place.
 */
export function clipVector(vector: Vector3, planes: readonly MoverPlane[], count = planes.length): Vector3 {
    for (let planeIndex = 0; planeIndex < count; ++planeIndex) {
        const plane = planes[planeIndex]
        if (plane.push === 0 || !plane.clipVelocity) continue
        vector.addScaledVector(plane.normal, -Math.min(0, vector.dot(plane.normal)))
    }
    return vector
}

/**
 * One implicit step of a damped spring (Box3D's `b3SpringDamper`): the new velocity of a point at `position` from its
 * rest (positive: stretched) moving at `velocity`, for a spring of `hertz` and `dampingRatio`, over `timeStep`. Stable
 * at any stiffness and step, independent of the mass.
 */
export function springDamper(hertz: number, dampingRatio: number, position: number, velocity: number, timeStep: number): number {
    const omega = 2 * Math.PI * hertz
    const omegaH = omega * timeStep
    return (velocity - omega * omegaH * position) / (1 + 2 * dampingRatio * omegaH + omegaH * omegaH)
}

/**
 * A spring in hertz and damping ratio as a stiffness and a damping coefficient for an effective mass (engines that take
 * absolute values): `k = m w^2`, `c = 2 m zeta w`, with `w = 2 pi hertz`. For two bodies the effective mass is
 * `mA mB / (mA + mB)` ({@link effectiveMass}).
 */
export function springCoefficients(hertz: number, dampingRatio: number, mass: number) {
    const omega = 2 * Math.PI * hertz
    return {stiffness: mass * omega * omega, damping: 2 * mass * dampingRatio * omega}
}

/** The effective mass of two bodies joined (a mass of 0 is infinite: fixed or kinematic). */
export function effectiveMass(massA: number, massB: number) {
    if (massA <= 0) return massB
    if (massB <= 0) return massA
    return massA * massB / (massA + massB)
}
