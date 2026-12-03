# Changelog for @threepipe/soft-damage

All notable changes to this package will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.1.0] - unreleased

### Added

- First version, ported from the wreck-arena game's soft-body damage.
- `@threepipe/soft-damage` (no imports): the two-layer plastic XPBD shell lattice (`buildShellLattice`, `DamageLattice`: yield, limits, breaking, zones, a cage of beams and hardpoints, region solve, sleeping), the tet-barycentric mesh binding (`LatticeBinding`), shape matching (`matchShape`, `extractRotation`), the body descriptions and the stand-in body (`standInBody`, `bodyLattice`, `bodyCage`, `fitBody`), obstacles pressed into the lattice where they are (`pressObstacle`, `obstacleReaction`: a crush, with Coulomb friction, resolved at `crushSubsteps`), and the adapter contract (`CONTACT`, `applyContact`, `lightObstacleCap`, `damageReadouts`, `regionDisplacement`).
- `@threepipe/soft-damage/rapier`, on `@threepipe/rapier`: `RapierDamageBody` (a dynamic body with the lattice in its frame. A crash runs through the car's crush: from the step its hull would first touch an obstacle that stops it (the static world, a held rail, another damage body, a tracked or heavy body), the hull's contact with it is off (`@threepipe/rapier`'s `contactFilters`), the obstacle is pressed into the lattice where it is, and the nodes' reaction decelerates the body and turns it, off centre, inelastically; when it has stopped, or at the crush's limit, the hull is rebuilt from the dented nodes and the dented nose rests against the obstacle. The stand-in into a wall at 50 km/h: 0.42 m of crush over 75 ms at 19 g mean. A light prop is knocked away by the hull and dents by its impulse, capped by its momentum. A floor for the lattice), `RapierDamageParts` (loose panels on revolute and ball joints, torn off by crush or by load), `DamageRoster` (several damage bodies in one world: two crush each other to the middle of their overlap and share the reactions, conserving momentum). Collision groups, mass, friction and the hull's slicing are options; `dispose()` removes what it made, newest first.
- `@threepipe/soft-damage/three`: `DamageDeformer` (meshes bend with the lattice, only where it moved; nested meshes through their transform; rigid groups by shape matching; loose parts left alone), `computeVertexNormalsFast` (three.js r168's `computeVertexNormals` on the typed arrays), the paint attributes, and `DamageXray` with three/examples' `LineSegments2`.
- `@threepipe/soft-damage/plugin`: `SoftDamagePlugin` with `SoftDamageComponent` (threepipe's `EntityComponentPlugin`) in the `RapierPhysicsPlugin`'s world: the stand-in lattice fitted to the object's bounds (or `bodyFor`), the meshes bent by one `preFrame` loop that marks the viewer dirty and resets the shadows only when a lattice moved, the damage paint as a material extension (`softDamagePaintExtension`, optional textures with `loadSoftDamageTextures`), the x-ray with threepipe's fat lines (`ThreepipeDamageXray`); stop restores the objects' poses, geometries, materials and visibility. UI and serialization for `enabled` and `xray`.
- The plugin's fitted lattice keeps its 0.25 m spacing for models up to twice the stand-in's size; a larger model (a car in centimetres) gets a coarser lattice and a warning to scale it to metres, instead of millions of nodes.
- Example: `examples/soft-damage-plugin`, the stand-in car driven into a wall, with the x-ray, Crash again and Repair.
