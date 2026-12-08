# cannon: friction and equation force caps act step-rate times stronger than they say

**Fixed** (2026-12-08) in the fork `@threepipe/cannon-es` 0.21.0, `@threepipe/cannon`'s dependency since: the solver
clamps with `minForce * dt` / `maxForce * dt`, friction is Coulomb's (see [cannon-es-fork.md](cannon-es-fork.md)).
Tests: physics-extension-hooks (friction 0.001 slides, 0.5 stops a box upright where Rapier does; a joint cap in N),
physics-engines (a revolute motor's `motorMaxForce` in N m, the same spin-up on both engines). Each fails on cannon-es
0.20. Left open for the upstream report (fork item 7).

Found 2026-12-08 while testing the contact material hook (audit step 3 item 6): a box sliding at 4 m/s on the ground
with a contact material friction of 0.001 stopped in 1.6 m, as with 0.5. Not caused by the plugin: plain cannon-es
does the same. Not fixed; the plugin's defaults keep today's behaviour.

## Cause (cannon-es 0.20.0)

`GSSolver.solve` solves each equation's `lambda`, an impulse over the step (it writes `multiplier = lambda / dt`, the
force, at the end), and clamps it with the equation's `minForce` / `maxForce`, which are forces. The cap on the force
is so `maxForce / dt`: at the plugin's 120 Hz, 120 times what it says.

- Friction: `Narrowphase.createFrictionEquationsFromContact` gives each friction equation `maxForce = mu g m` (the
  reduced mass, per contact point, not split between the points). Measured (a body sliding at 4 m/s on a static box,
  `fixedRotation`, mu 0.001; deceleration over 0.25 s in g): a sphere (1 contact) 0.064 at 60 Hz, 0.124 at 120 Hz,
  0.244 at 240 Hz (mu x step rate); a box (4 contacts) 4 times that. Any friction above about 0.005 grips like a large
  one: a 1 m box at 4 m/s tipped over with 0.01, 0.1 and 0.3 alike.
- Joints: the constraints' `maxForce` (the plugin's `jointMaxForce`, default 1e6) caps 1e6 x the step rate in force.
  The revolute motor's `motorMaxForce` (the component's, in N on Rapier) goes through the same clamp (by the code, not
  measured).
- Breakable joints read `multiplier` (a real force), so `breakForce` is in N as on Rapier.

## Options

- Scale the plugin's own caps by the step: equation `maxForce = jointMaxForce * dt`, the motor's `motorMaxForce * dt`
  (changes today's defaults and the feel of every cannon scene with joints: needs a decision).
- Friction: a contact material friction of `mu * dt / contacts` would match, but the number of contact points changes
  per step; better upstream (pmndrs/cannon-es: clamp `lambda` with `maxForce * dt`, or document the units).
- Report upstream with the repro above.
