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
4. Attach to the user's body: `plugin.attach(object, body, options)`; component `body: 'own' | 'external'` (Q2).
5. Crush out of the Rapier adapter: engine-neutral `crush.ts` behind a `DamageEngine` interface,
   `RapierDamageEngine` (Q3, Q4). Pure move: the Rapier suite unchanged, bit for bit; `crush.ts` unit tests on a fake
   engine.
6. Typed events: `impact`, `crushStart`, `crushEnd`, `partChanged`, `settled`, `repaired`; component handlers;
   `heldBy` / `carOf` become plugin policies that survive rebuilds (Q5 for the core physics events).
7. Snapshot / restore / regional repair (`DamageLattice.snapshot`, `restore`, `repairRegion`); damage kept through a
   refresh; saved in the scene opt-in (Q6).
8. Options and scaling: (a) zones, key points, cage, parts, blocks and a body provider (for step 5's trucks and
   bikes); (b) thresholds relative to mass and size, today's values at 1200 kg / 4.2 m (Q8); (c) frame and units,
   `lengthUnitsPerMeter` (Q7).
9. Public surface trimmed (Q9), CHANGELOG, docs.

## Decisions

- Q1 saved scenes: no legacy compatibility at all (no `OldPluginType`, no component alias): nothing released uses
  it; update wreck-arena's code and data (threepipe-webgi) in the same change (user, 2026-12-08). The `fit` boolean
  migration on #271 was reverted for the same reason.
- Q2 attaching to a `PhysicsBodyComponent`'s body: pending.
- Q3 where the crush goes (package or threepipe core): pending.
- Q4 cannon scope: pending.
- Q5 crashes and the core physics events: pending.
- Q6 damage in scene files: pending.
- Q7 units: pending.
- Q8 threshold semantics: pending.
- Q9 `./rapier` and `./three` public: pending.
