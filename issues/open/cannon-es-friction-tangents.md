# cannon-es friction is weaker than mu: the tangents are not unit length

**Status:** open, found 2026-12-08 by the warm-starting work in the fork (repalash/cannon-es).

## What happens

`Vec3.tangents` (used by the narrowphase for each contact's two friction directions) returns vectors that are not of
unit length for most normals. The friction equations' Jacobian uses them as they are, so the friction impulse along a
tangent is scaled by its length, and the Coulomb bound (mu times the contact impulse) holds the body with less than
mu: 0.866 of it on a 30 degree slope, down to 0.436 at some normals. A box with mu 0.62 on a 30 degree slope
(tan 30 = 0.577, so it should hold) slides at 0.35 m/s after 1 s.

## Why it matters

`@threepipe/cannon` documents Coulomb friction with the given coefficient; a scene tuned on Rapier slides on cannon.

## To do

- Fix `Vec3.tangents` in the fork to return an orthonormal pair (as Bullet's btPlaneSpace1 / Box2D's b2Cross with a
  unit normal), with a test of the slope above; then a test in `tests/unit` that a box with mu above tan(angle)
  holds on both engines.
