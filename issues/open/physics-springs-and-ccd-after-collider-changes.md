# Spring joints and CCD after a body's mass or colliders change

Found 2026-12-08 while implementing collider providers (physics-collider-provider.md); checked in the code, not yet
reproduced in a test.

1. **Rapier: a distance joint's spring keeps the stiffness of the mass it was made with.** `_makeJoint` computes
   `springCoefficients(springHertz, springDampingRatio, mass)` once (plugins/rapier/src/plugin/RapierPhysicsPlugin.ts,
   the 'distance' case); a live mass change (`PhysicsBodyComponent.mass`, a density change, a collider rebuild, a
   provider's refresh) goes through `_remass` / `_applyMass` and never touches the joint. The spring's frequency then
   drifts from `springHertz` (k fixed, m changed: f = sqrt(k / m) / 2 pi). cannon re-springs the joints of a body whose
   mass changed (`_respringJointsOf`).
2. **cannon: a collider component added or removed changes the body's mass (its volume mass) without re-springing its
   joints**: only the `mass` key path and a provider's refresh call `_respringJointsOf`.
3. **cannon: CCD sweeps only the shapes the plugin made** (it needs each shape's description): a body whose only shapes
   are an adopted body's or a provider's gets no CCD on cannon. Rapier's CCD is the engine's and covers every
   collider.

## To do

- A test on both engines per item (a spring's period after a mass change; a fast provider-only body against a thin
  wall on cannon), then the fixes: re-spring (or rebuild) a body's spring joints after any mass change on Rapier, and on
  cannon after a collider rebuild; describe external shapes for the sweep (from cannon-es's own shape data).
