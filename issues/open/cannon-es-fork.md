# cannon-es fork: forces in newtons, Coulomb friction, wide pair keys

Decided 2026-12-08: fix the cannon-es bugs found in the physics audit in a fork, as a GitHub fork
(repalash/cannon-es), published as `@threepipe/cannon-es`. Each fix can also go upstream as its own PR. Upstream
pmndrs/cannon-es has had no release since 0.20.0 (August 2022) and no commits since January 2024; no maintained fork
fixes these. `@threepipe/cannon` depends on it since 2026-12-08 (0.21.0 published; see Status).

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

## Found after the publish

8. **Types under the new name (0.21.1).** `tsc --outFile` names the bundled declarations after the entry file
   (`declare module "cannon-es"`), so `import * as CANNON from '@threepipe/cannon-es'` finds `dist/cannon-es.d.ts` but
   no module in it: TS2306 "is not a module" (`npm run typecheck` in plugins/cannon fails with 0.21.0's types; the
   JavaScript is fine, so the unit tests pass). Fix in the fork, committed locally, not pushed: `typegen` appends
   `declare module "@threepipe/cannon-es" { export * from "cannon-es" }` (scripts/typegen-alias.cjs), the JavaScript
   byte-identical to 0.21.0's, CHANGELOG 0.21.1, version 0.21.1, 102 tests pass. Then `@threepipe/cannon`'s peer and dev
   ranges go to `^0.21.1`.
9. **Tall stacks settle slower with Coulomb friction**: see [cannon-es-warm-starting.md](cannon-es-warm-starting.md).

## Status

- [x] 1 bounds (ad81eb4)  - [x] 2 Coulomb friction (a38842e)  - [x] 3 stale shape pairs (bf094ca)  - [x] 4 wide keys
  (b2253cc)  - [x] 5 package (102 tests): [repalash/cannon-es#1](https://github.com/repalash/cannon-es/pull/1) merged,
  0.21.0 published on npm (2026-12-08)  - [x] 6 plugin: switched (below)  - [ ] 7 upstream  - [ ] 8 types: push the
  fork's fix, publish 0.21.1 (user), then bump the ranges
- Switched (feat/cannon-package, 2026-12-08): `@threepipe/cannon`'s peer and dev dependency is `@threepipe/cannon-es`
  ^0.21.0 (cannon-es 0.20 is gone from package-lock.json); the tests, examples (import maps from jsDelivr) and docs import
  it. `WideOverlapKeeper` is gone (the world's own keepers; the 40,000-shape test passes on them and checks their wide
  keys). The plugin never set `frictionGravity`. Tests that now state the fork's units, each also failing on cannon-es
  0.20 (checked by swapping its dist in): friction 0.001 slides (5.74 m in 1.5 s; 0.20: stopped at 1.64 m) and 0.5 stops
  a box upright at 1.57 m (Rapier 1.585; 0.20: tipped over at 1.01 m); a joint capped at 1 N gives under a 1.23 N box,
  1.5 N holds it (0.20: 0.12 N held it); a revolute motor at 0.1 N m spins a 1 kg box to 0.54 rad/s in 1 s on both
  engines (0.20: 3 rad/s); the 40,000-shape events (0.20: none). Upstream cannon-es 0.20 is no longer supported (README).
- Checked before the switch: threepipe's unit tests pass with the fork's dist in place of cannon-es 0.20.0
  (feat/cannon-package 1683, feat/soft-damage-fit 1797).
