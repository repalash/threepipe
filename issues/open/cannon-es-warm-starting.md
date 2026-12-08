# cannon: tall stacks jitter and stay awake longer with Coulomb friction (no warm starting)

Found 2026-12-08 while switching `@threepipe/cannon` to `@threepipe/cannon-es` 0.21.0 (parent:
[cannon-es-fork.md](cannon-es-fork.md), item 9). Not a regression in correctness: friction is now what it says; a tall
stack converges slower at the default 10 solver iterations.

## Measured

The demolition example's tower (360 boxes of 40 kg on 24 rings, ground friction 0.8, blocks 0.5), awake from the start,
Node, the plugin's defaults (120 Hz, 10 iterations), mean / max block speed:

| | after 2 s | awake at 2 s | after 6 s | awake at 6 s | after 14 s | ms a step |
|---|---|---|---|---|---|---|
| cannon-es 0.20 | 0.017 / 0.17 m/s | 330 | 0.029 / 0.11 | 313 | 0.019 / 0.12 | 27 |
| @threepipe/cannon-es 0.21 | 0.118 / 0.28 m/s | 360 | 0.082 / 0.23 | 359 | 0.038 / 0.15 | 33 |
| 0.21 at 40 iterations | 0.0004 / 0.04 m/s | | 0 | 0 | 0 | |
| 0.20 at 40 iterations | 0 / 0.004 m/s | | 0 | 0 | 0 | |

No block fell in any run; Rapier has the same tower asleep within 2 s (about 5 ms a step while it settles).

## Cause (to confirm)

cannon-es's GSSolver starts every equation's `lambda` at 0 each step (no warm starting), and 10 Gauss-Seidel iterations
do not carry the load of 24 rings down to the bottom contacts. The fork's Coulomb bound is `mu * lambda_contact` of the
current iteration, so a bottom contact's friction is bounded by an underestimated normal impulse and the blocks creep.
cannon-es 0.20's friction bound was a large constant (`mu g m_reduced`, 120x too strong at 120 Hz), so it did not depend
on the convergence. Box2D and Bullet warm-start contacts (and their friction) from the last step's impulses, which is
what makes their Coulomb friction hold in stacks. With 40 iterations both settle: the iterations, not the friction
model, are short.

## Options

- Warm starting in the fork: keep each contact's (and friction's) accumulated impulse across steps, matched by body pair
  and contact point (cannon-es remakes its ContactEquations from a pool every step, so it needs a persistent key per
  contact point), apply it before the iterations. Box2D's `b2WarmStartContactsTask` / Bullet's
  `btSequentialImpulseConstraintSolver` warm start to port. The proper fix; a fork PR of its own.
- The demolition example could set `solverIterations` for cannon (4x the step cost, already about 30 ms).
- Documented meanwhile: README and the guide (tall stacks benefit from more `solverIterations`; the tower's numbers).

## 2026-12-08: warm starting in the fork (repalash/cannon-es#3, 0.22.0)

Contacts matched across steps by their points on both bodies (Bullet's getCacheEntry, Jolt's two-sided check), factor
0.85 (Bullet's) times the step ratio, friction carried only where it is the pair's only friction. The tower (120 Hz, 10
iterations), measured here with the PR's dist in node_modules: 333 awake at 2 s (mean 0.035 m/s), all asleep by 6 s
(0.21: 359 awake at 6 s, 351 at 14 s), 8 ms a step at 14 s (0.21: 30). The 340 physics unit tests pass on it.
Columns and box-on-box stacks are not better (their contact points come and go). Next, after the release: bump
`@threepipe/cannon` to it and update the README and guide numbers. The larger gain in a prototype, relax iterations
(Solver2D / Box2D v3), is a structural fork change for its own PR (branch proto/relax-iterations of the fork).
