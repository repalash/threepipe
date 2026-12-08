# Spring joints and CCD after a body's mass or colliders change

Found 2026-12-08 while implementing collider providers (physics-collider-provider.md); checked in the code, not yet
reproduced in a test.

1. ~~Rapier: a distance joint's spring keeps the stiffness of the mass it was made with.~~ Wrong (read from the code,
   not run): the tests "a spring joint keeps its hertz when its body's mass changes" and "... when its body's mass
   comes from a collider density that changes" pass on Rapier. cannon's density path did lose it: fixed on #304 (a
   Codex finding).
2. **cannon: a collider component added or removed changes the body's mass (its volume mass) without re-springing its
   joints**: only the `mass` key path and a provider's refresh call `_respringJointsOf`.
3. **cannon: CCD sweeps only the shapes the plugin made** (it needs each shape's description): a body whose only shapes
   are an adopted body's or a provider's gets no CCD on cannon. Rapier's CCD is the engine's and covers every
   collider.

## To do

- A test on both engines per item (a spring's period after a mass change; a fast provider-only body against a thin
  wall on cannon), then the fixes: re-spring (or rebuild) a body's spring joints after any mass change on Rapier, and on
  cannon after a collider rebuild; describe external shapes for the sweep (from cannon-es's own shape data).
