# Spring joints and CCD after a body's mass or colliders change

Found 2026-12-08 while implementing collider providers (physics-collider-provider.md). All three items checked with
tests on both engines; the real bugs are fixed on #304.

1. ~~Rapier: a distance joint's spring keeps the stiffness of the mass it was made with.~~ Wrong for a mass or density
   change (read from the code, not run: the tests "a spring joint keeps its hertz when its body's mass changes" and
   "... when its body's mass comes from a collider density that changes" pass on Rapier). cannon's density path did
   lose it: fixed on #304 (a Codex finding).
2. **A collider component added to a body changes its mass without re-springing its joints**: the guess was cannon;
   the test ("a spring joint keeps its hertz when a collider component added to its body adds mass") showed it on
   Rapier instead (4x the mass, 4x the sag: the joint kept the stiffness of its first mass). Fixed: Rapier's
   `_applyMass` makes a body's spring joints again (frames and rest length kept) when its mass changed. cannon had it
   for a resized collider (a Codex finding: "... when its body's collider is resized", 8x the sag): `_buildColliders`
   re-springs a rebuilt body's joints when its mass changed.
3. **cannon: CCD swept only the shapes the plugin made**: a component body whose only shapes are a provider's (or an
   adopted body's) got no CCD on cannon (a box at 150 m/s went through a 5 cm wall). Fixed: an external cannon-es shape
   (box, sphere, convex polyhedron, cylinder) is described from its own data for the sweep (`_describeShape`); a trimesh,
   heightfield or plane is not swept (static ground). Test: "ccd on a body whose only collider is a provider's".

## Status

- [x] All three, tests on both engines (each shown to fail without its fix). Can move to issues/closed once #304 merges.
