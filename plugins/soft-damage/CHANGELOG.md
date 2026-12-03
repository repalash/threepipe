# Changelog for @threepipe/soft-damage

All notable changes to this package will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.1.0] - unreleased

### Added

- First version, ported from the wreck-arena game's soft-body damage.
- `@threepipe/soft-damage` (no imports): the two-layer plastic XPBD shell lattice (`buildShellLattice`, `DamageLattice`: yield, limits, breaking, zones, a cage of beams and hardpoints, region solve, sleeping), the tet-barycentric mesh binding (`LatticeBinding`), shape matching (`matchShape`, `extractRotation`), the body descriptions and the stand-in body (`standInBody`, `bodyLattice`, `bodyCage`, `fitBody`), and the adapter contract (`applyContact`, `lightObstacleCap`, `damageReadouts`, `regionDisplacement`).
- `@threepipe/soft-damage/rapier`, on `@threepipe/rapier`: `RapierDamageBody` (a dynamic body with the lattice in its frame, its hull of convex hulls rebuilt once a crush settles, impacts fed as impulses capped by the closing momentum, a floor for the lattice, tracked obstacles), `RapierDamageParts` (loose panels on revolute and ball joints, torn off by crush or by load), `DamageRoster` (several damage bodies in one world, one obstacle per other body). Collision groups, mass, friction and the hull's slicing are options; `dispose()` removes what it made, newest first.
- `@threepipe/soft-damage/three`: `DamageDeformer` (meshes bend with the lattice, only where it moved; nested meshes through their transform; rigid groups by shape matching; loose parts left alone), `computeVertexNormalsFast` (three.js r168's `computeVertexNormals` on the typed arrays), the paint attributes, and `DamageXray` with three/examples' `LineSegments2`.
- `@threepipe/soft-damage/plugin`: `SoftDamagePlugin` with `SoftDamageComponent` (threepipe's `EntityComponentPlugin`) in the `RapierPhysicsPlugin`'s world: the lattice fitted to the object's shape, to its bounds, or the stand-in (or `bodyFor`), the meshes bent by one `preFrame` loop that marks the viewer dirty and resets the shadows only when a lattice moved, the damage paint as a material extension (`softDamagePaintExtension`, optional textures with `loadSoftDamageTextures`), the x-ray with threepipe's fat lines (`ThreepipeDamageXray`); stop restores the objects' poses, geometries, materials and visibility. UI and serialization for `enabled` and `xray`.
- The plugin's fitted lattice keeps its 0.25 m spacing for models up to twice the stand-in's size; a larger model (a car in centimetres) gets a coarser lattice and a warning to scale it to metres, instead of millions of nodes.
- Auto-fit (`.`): `fitBodyToMesh` fits a body description to a car mesh, its wheels apart (`sampleBodyProfile`, the profile every 5 cm along the car; `bodyFromProfile`, the rules of `FIT_RULES`, ported from how the wreck-arena game's eight cars were measured by hand and calibrated on them). `unit` for models not in metres, `overrides` for hand-measured fields; the result has the profile and notes on what it assumed (no roof, a body off centre, no wheels: then the axles from the wheel arches or a default).
- `buildBodyLattice` (`.`): the cage, the lattice and the build of a description in one call.
- `scaleBody` (`.`): a description in other units (every length times a factor, the beads' ridge heights included); the auto-fit's `unit` uses it.
- `buildShellLattice` keeps the inner layer from twisting a prism at a sharp corner of the grid: a relaxation pass's moves that twist a prism are halved or undone, and an offset that still twists one is shortened. Lattices that built before are unchanged bit for bit; descriptions that twisted at some spacings or seeds build.
- The plugin's `SoftDamageComponent.fit` is `'shape'` (the default: the fit to the object's meshes), `'bounds'` (the stand-in scaled to their bounds) or `'none'`; `component.bodyFit` keeps the fit. Wheels are found by name or `userData.softDamageWheel` (`SoftDamagePlugin.isWheel`), left out of the fit and of the bending, and give the fit its axles.
- `AGENT_GUIDE.md` (in the package): adding soft damage to a car with threepipe, three.js with Rapier, or another physics engine; the contract and its pitfalls; an adapter template and a deformer template (tested in `tests/unit/soft-damage-adapter.test.ts`); how to check the result.
- Examples: `examples/soft-damage-plugin`, the stand-in car driven into a wall, with the x-ray, Crash again and Repair; `examples/soft-damage-car`, Khronos' Car Concept (CC BY 4.0), its lattice fitted to its shape, into a wall or a pole.
