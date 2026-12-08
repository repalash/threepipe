# cannon-es fork: forces in newtons, Coulomb friction, wide pair keys

Decided 2026-12-08: fix the cannon-es bugs found in the physics audit in a fork, as a GitHub fork
(repalash/cannon-es), published as `@threepipe/cannon-es`. Each fix can also go upstream as its own PR. Upstream
pmndrs/cannon-es has had no release since 0.20.0 (August 2022) and no commits since January 2024; no maintained fork
fixes these. `@threepipe/cannon` keeps "report only" until the fork is published, then depends on it.

Parent: [physics-packages-audit.md](physics-packages-audit.md). Issues it closes:
[cannon-equation-bounds-per-step.md](cannon-equation-bounds-per-step.md),
[cannon-shape-id-overflow-events.md](cannon-shape-id-overflow-events.md).

## Fixes (one commit and one test file each, in the fork)

1. **Equation bounds are forces.** `GSSolver.solve` solves `lambda`, an impulse over the step, and clamps it with
   `minForce` / `maxForce` (forces): every cap acts `1/dt` times stronger than it says (120x at 120 Hz). Clamp with
   `minForce * h` / `maxForce * h`. Fixes `maxForce` on every constraint, the hinge motor's `motorMaxForce` and the
   friction caps at once. `multiplier` (already `lambda / dt`) is unchanged, so breakable joints read the same.
   Contacts: `ContactEquation`'s default `maxForce` 1e6 would then cap a real 1e6 N (a 1000 kg body landing at 10 m/s
   needs 1e4 N s in one step, 8333 at 120 Hz): contacts are unbounded in Box2D, Bullet and Rapier, so their default
   becomes `Infinity`.
2. **Friction from the normal impulse (Coulomb).** Today each friction equation gets `maxForce = mu g m_reduced`: a
   gravity guess, per contact point (a box with 4 points grips 4x), blind to load (a stacked box, a slope, a car's
   suspension). Port Box2D's / Bullet's: each friction equation keeps its contact equation, and the solver clamps the
   friction impulse to `mu * lambda_contact` each iteration (b2ContactSolver::SolveVelocityConstraints,
   btSequentialImpulseConstraintSolver). `enableFrictionReduction`'s averaged pair uses the sum of its contacts'
   impulses. `World.frictionGravity` is deprecated (see Decisions).
3. **Stale shape pairs.** Found while testing 4 (as 3a): `emitContactEvents` cleared its shared additions / removals
   after the body events only, so with a shape contact listener the shape pairs reached the next step's body events
   as body ids (a `beginContact` with null or wrong bodies). The plugin listens to shape events only, so it was not
   hit; a user's `beginContact` on `plugin.world` was.
4. **Wide pair keys.** `OverlapKeeper.getKey` packs two ids into `(i << 16) | j`: after 32,768 shapes or bodies the
   keys collide and begin / end events stop. Move the plugin's `WideOverlapKeeper` (keys `i * 2^26 + j`) into
   `OverlapKeeper`.

## Then

5. Package: name `@threepipe/cannon-es`, version `0.21.0`, repository and readme point to the fork, a changelog
   entry per fix. The user publishes (no npm token here).
6. `@threepipe/cannon`: depend on `@threepipe/cannon-es`; drop `WideOverlapKeeper`; `jointMaxForce` and
   `motorMaxForce` documented in N; README's "acts step-rate times stronger" note goes; the plugin's tests (friction
   0.001 slides, a joint cap holds its force in N) replace the repro.
7. Upstream: a PR per fix from the fork (needs access to pmndrs/cannon-es, or the user opens them).

## Decisions

- Fork home: GitHub fork (user, 2026-12-08).
- `frictionGravity`: deprecated, ignored with a warning once; friction is always Coulomb (user, 2026-12-08).

## Status

- [x] 1 bounds (ad81eb4)  - [x] 2 Coulomb friction (a38842e)  - [x] 3 stale shape pairs (bf094ca)  - [x] 4 wide keys
  (b2253cc)  - [x] 5 package (branch `threepipe` on repalash/cannon-es, 102 tests)  - [ ] review and merge [repalash/cannon-es#1](https://github.com/repalash/cannon-es/pull/1), then publish (user)  - [ ] 6
  plugin  - [ ] 7 upstream
- Checked before the switch: threepipe's unit tests pass with the fork's dist in place of cannon-es 0.20.0
  (feat/cannon-package 1683, feat/soft-damage-fit 1797).
