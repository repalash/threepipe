# Step 4: `@threepipe/vehicle-damage` (subplan)

Parent: [physics-packages-audit.md](physics-packages-audit.md), step 4. Code: plugins/soft-damage on feat/soft-damage
(#269), then #271. Mapped 2026-12-08 (Plan agent, checked against the code).

## Corrections to the audit

- "Always makes its own body": the Rapier adapter already takes a caller's body (`RapierDamageBody` `options.body`,
  left alone by `dispose`); only `SoftDamagePlugin` never passes one. The example lowers the car by 0.29 m; there is
  no raised invisible ground.
- Not in the audit: the component can't reach loose panels, rigid blocks or hull options (the plugin passes none);
  during a crush the hull-obstacle pairs are filtered out, so a crash sends no core `touchBegin` / `hit` (inferred);
  `adoptBody` must be called again after every hull rebuild (colliders swap), so the package owns the adopt;
  attaching to a `PhysicsBodyComponent`'s body clashes with the engine plugin (it refuses component bodies, and builds a
  fallback collider).

## Order (one reviewable commit each, tests first)

1. Rename to plugins/vehicle-damage: `VehicleDamagePlugin`, `VehicleDamageComponent`, paint extension and texture
   functions, userData keys, cache key, UI labels, example, docs, tests. Engine-level names (`DamageLattice`,
   `RapierDamageBody`) stay. No aliases (Q1); wreck-arena updated with it.
2. Notes and docs: the 21 private-notes references replaced by the reasoning; `./plugin` doc fixed; README.
3. Register through `adoptBody` (not `rp.bind`), re-adopted after each hull rebuild; example drives the car with
   `setVelocity`. Tests: hasBody / getMass / setVelocity / applyImpulse on the car, a raycast names it, a prop's
   touchBegin, no flicker across a rebuild, released on stop, determinism unchanged.
4. Attach to the user's body (Q2): core first, `PhysicsBodyComponent` external-colliders mode on both engines (its
   own commit and tests on #304); then vehicle-damage adds its hull to that body; a code API for a body made by hand.
5. Crush out of the Rapier adapter: engine-neutral `crush.ts` behind a `DamageEngine` interface in the package,
   `RapierDamageEngine` (Q3). Pure move: the Rapier suite unchanged, bit for bit; `crush.ts` unit tests on a fake
   engine. Then a cannon engine for rigid (light) impacts only (Q4), with tests on cannon.
6. Typed events: `impact`, `crushStart`, `crushEnd`, `partChanged`, `settled`, `repaired`; component handlers;
   `heldBy` / `carOf` become plugin policies that survive rebuilds. Core (Q5, on #304): a contract method that raises
   `hit` / `touchBegin` / `touchEnd` through the plugin's pair bookkeeping; a crush uses it.
7. Snapshot / restore / regional repair (`DamageLattice.snapshot`, `restore`, `repairRegion`); damage kept through a
   refresh; saved in the scene with an opt-in component flag (Q6).
8. Options and scaling: (a) zones, key points, cage, parts, blocks and a body provider (for step 5's trucks and
   bikes); (b) thresholds relative to mass and size replace the absolute ones, today's car unchanged (Q8); (c) frame
   (forward, up) as component options, units from the physics plugin's `lengthUnitsPerMeter` only (Q7).
9. Public surface trimmed, `./rapier` and `./three` kept (Q9); CHANGELOG, docs.

## Decisions

- Q1 saved scenes: no legacy compatibility at all (no `OldPluginType`, no component alias): nothing released uses
  it; update wreck-arena's code and data (threepipe-webgi) in the same change (user, 2026-12-08). The `fit` boolean
  migration on #271 was reverted for the same reason.
- Q2 attaching to a `PhysicsBodyComponent`'s body: core "external colliders" mode on `PhysicsBodyComponent` (no
  fallback collider; colliders another package adds are kept through rebuilds and registered for events and queries),
  on both engines (user, 2026-12-08, approved core change). Design (user, 2026-12-08): a collider provider per object,
  `plugin.setColliderProvider(object, body => colliders)`, called on every build and rebuild of the component's body;
  `plugin.refreshColliders(object)` when the package changed them itself (a hull rebuild). Spec:
  [physics-collider-provider.md](physics-collider-provider.md).
- Q3 the crush: in the package's engine-neutral entry (`crush.ts` + `DamageEngine`), not threepipe core (user,
  2026-12-08).
- Q4 cannon: rigid (light) impacts dent the car on cannon; the crush stays Rapier's (cannon-es lacks a per-pair
  contact filter before the solve, closest points and swept shape tests). Documented as an engine difference (user,
  2026-12-08).
- Q5 crashes and the core physics events: a contract method for a helper package to raise `hit` / `touchBegin` /
  `touchEnd` through the physics plugin, through its pair bookkeeping (approved core change, user, 2026-12-08).
- Q6 damage in scene files: an opt-in component flag (off by default) stores a compact snapshot; the snapshot /
  restore code API always works (user, 2026-12-08).
- Q7 units: the physics plugin's `lengthUnitsPerMeter` only (no per-component override); the lattice stays in metres
  inside (user, 2026-12-08).
- Q8 thresholds: relative settings replace the absolute ones (a speed change for a dent, a share of the length for
  the crush limit; today's car unchanged); no absolute overrides kept (user, 2026-12-08).
- Q9 `./rapier` and `./three` stay public, trimmed of internals (user, 2026-12-08).

## Status

- [x] 1 rename (#269, merged into #271 with its own files; wreck-arena df77b30 on feat/wreck-arena; PR
  titles and previews updated). wreck-arena's own suite: same results before and after (241 pass, 6 known failures,
  issues/open/vehicle-damage-crush-game-regressions.md there).
- [x] 2 notes and docs: 18 comments in the package and 9 in its tests say the reason instead of pointing at the
  game's notes; `./plugin` exports what its doc says (5fe08714, c90d9b6c).
- [x] 3 adoptBody (#269 0dda0ab4, core fix on #304 74f334df: a re-adopt after a collider swap keeps the body's
  touches, PhysicsPairTracker.replaced)
- [x] 4 external colliders: the core part on #304 (collider providers, physics-collider-provider.md); the
  package's attach to a PhysicsBodyComponent's body (6a5677b5: the hull through `setColliderProvider`, a
  new damage body with the damage on each new engine body, the fallback back at the stop; a body component that is
  not dynamic gets no hull, warned). A body made by hand: item 8's body provider
- [x] 5 crush.ts + cannon rigid hits: the crush in the package's core (`DamageCrush` behind `DamageEngine`,
  `RapierDamageEngine`), then the rigid impacts and the hull grid (`RigidImpacts`, `DamageBodyEngine`, `hullCells`), each
  a pure move (a probe of 17 Rapier scenarios gave the same JSON before and after); crush.ts tests on a hand-made engine;
  `@threepipe/vehicle-damage/cannon` (`CannonDamageBody`, rigid impacts only, Q4). Found on the way (Codex, #269): a
  damage body disposed mid-crush on a kept body left the other's side on (fixed: `DamageCrush.endPeers`). Rapier
  unchanged checked again independently (a wall, a pole and a head-on probe: the same output on #269 before the merge
  and after). Follow-ups:
  - VehicleDamagePlugin on cannon: `@threepipe/cannon` has the collider provider and holdContact, but no standalone world
    wrapper with step hooks like `RapierPhysics`, and its `hit` events carry the speed, not the impulse.
  - The light-crate test (vehicle-damage-rapier) doesn't exercise `lightObstacleCap`: its 30 kg crate's impulse is under
    both the cap and the dent threshold (removing the cap doesn't fail it). Needs a light body fast enough to pass the
    threshold.
- [x] 6 events: the package's done (151a915f: typed events, heldBy policy; wreck-arena daade0f); core on #304:
  `holdContact` / `releaseHeldContact` on both engines (a held count in PhysicsPairTracker, counted with the engine's
  contacts; a hold ends with its release or its collider). The crush uses it: `RapierDamageBody.contacts` (one
  collider pair per crush, re-held after a hull rebuild on either side), the plugin passes it on.
- [x] 7 snapshot / restore / repairRegion, kept across a settings rebuild (479809ac); saveDamage with a compact encoded
  state (382c5825). Not in a snapshot: loose panels (restore puts them back on).
- [x] 8 options and scaling (feat/vd-options): (a) the component's `body` (description, zones, beams, key points,
  blocks, parts; data) and the plugin's `bodyProvider` (was `bodyFor`), loose parts' meshes follow their bodies
  (443feff8; fitBody's `endLift: undefined` fixed first, 581d7857); (b) Q8: `minSpeedChange`, `maxDisplacementShare`,
  `impactSpeedChange` replace `minImpulse`, `maxDisplacement`, `impactThreshold` (0d20fc67); (c) Q7: the component's
  `forward` / `up`, lengths from `lengthUnitsPerMeter`, the lattice in metres inside (the commit after). The stand-in's
  results the same bit for bit across all three (a probe of 19 scenario groups). Found on the way: rapier.js's
  `effectiveWorldInvInertia` aliases one scratch buffer, so a crush against a moving obstacle used its inverse inertia
  for the car (fixed, 6a057a21). Follow-ups:
  - Small bodies: the plugin keeps the lattice spacing at 0.25 m for a model smaller than the stand-in, and the stand-in
    fitted to 3 m dents about 1/80 as deep at the same speed change (1.5 mm against 12.7 cm), 3.6 m about a quarter; a
    2 m fit fails to build (twisted prism). With spacing and thickness scaled with the size they dent alike (14-21 cm).
    For step 5's bikes: scale the spacing down too (a fixed node count), or a bike body of its own.
  - `CannonDamageBody` has no frame or units options (the plugin does not run on cannon yet).
  - A change of the physics plugin's `lengthUnitsPerMeter` reaches only the cars started after it.
  - Merged into #271 (the shape fit): one order for a car's body, `bodyProvider` > the component's `body` (field by
    field over the fit; its `description` takes the shape fit's place, scaled to the bounds) > `fit` ('shape',
    'bounds', 'none'); the shape fit reads the meshes and wheels in the lattice's frame (forward/up, metres), its
    cache key has the frame and unit; a +x car and a cm scene get the metre +z car's fit (tests).
- [ ] 9 surface

