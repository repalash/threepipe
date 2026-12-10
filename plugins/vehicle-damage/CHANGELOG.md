# Changelog for @threepipe/vehicle-damage

All notable changes to this package will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- `@threepipe/vehicle-damage/cannon`: `CannonDamageBody`, a damage body in a cannon-es world, from rigid impacts only (cannon-es has no contact filter per pair before its solver, no closest points and no swept shape test, so no crush: a heavy obstacle stops the car as a rigid contact and dents it by that impulse). Its hull is a convex polyhedron per cell, rebuilt when the lattice settles; the step's contact equations feed the core's `RigidImpacts`; `impact` ('rigid'), `settled`, `repaired`, snapshot, restore, repairRegion, reset and dispose as on Rapier. `CannonDamageEngine` is the `DamageBodyEngine` on cannon-es. The core exports `hullCells` (the hull's grid of cells) and `hullPolyhedron` (a point set's convex hull as vertices, faces and normals) for adapters that build their own hull.

- Body options for the plugin: the component's `body` (data, saved with it) sets the side profile (`description`), the
  zones' materials, the cage's beams and key points, rigid blocks and loose parts; the plugin's `bodyProvider` gives a
  car any body (its lattice and parts) from the car's fitted size and lattice mass. One order: the provider's body (all
  of it), else the component's `body` field by field over what its `fit` gives (the shape fit's description and cage,
  or the stand-in's); a `description` takes the shape fit's place, scaled to the bounds. A loose part's meshes (under
  the car's child named as its `id`) follow its body once loose, and go back on with a repair.

- Frame and units for the plugin: the component's `forward` and `up` (the car's axes in the object, default +z and +y)
  turn the lattice onto a model facing any way, and lengths come from the RapierPhysicsPlugin's `lengthUnitsPerMeter`
  (a car in centimetres in a scene in centimetres dents as one in metres), the lattice in metres inside. The shape fit
  samples the meshes (and the wheels' bounds) in that frame, so a car facing +x or modelled in centimetres gets the fit
  of the metre car facing +z.
  `RapierDamageBody` reads the world's `lengthUnit` and takes `latticeRotation`; `RapierDamageEngine` works in metres
  in a world of any units (`unit`) and poses the damage body as its lattice's frame (`setLatticeFrame`); the crush asks
  another damage body's pose of its own engine. The events' points are in the world's units; impulses and closing
  speeds stay N s and m/s. The component's `hitThreshold` (m/s) is converted to the scene's units.

### Changed

- `DamageState` holds the hardening as each edge's yield over its zone's (`hardeningCompression`, `hardeningTension`, in place of the absolute `yieldCompression` and `yieldTension`), and `encodeState` strings are `vd2:`. A state restored on the same lattice with other zone yields is as hardened on those: new zones on a dented car while it plays keep the dent and take the new yields (they kept the old ones).

- Settings relative to the body's mass and size replace the absolute ones, so a truck and a bike behave like the car
  with the same defaults: the solver's `minImpulse` (600 N s) is `minSpeedChange` (0.75 m/s of the lattice's mass), its
  `maxDisplacement` (0.85 m) is `maxDisplacementShare` (0.85 / 4.2 of the body's length), and the adapters' and the
  component's `impactThreshold` (200 N s) is `impactSpeedChange` (1/6 m/s of the body's mass); a crush's starting
  direction weight too (internal). `ShellLattice` has `totalMass` and `length`; `DamageLattice.minImpulse` and
  `maxDisplacement` are the values for its body. The stand-in's results are the same, bit for bit.
- The plugin's `bodyFor` is now `bodyProvider` (it gets the car's fitted size and lattice mass, and may give loose
  parts and a built lattice).
- The crush is in the core, engine-neutral: `DamageCrush` runs it on any physics engine that implements `DamageEngine` (poses, velocities and mass properties, impulses, a shape cast, closest points, the contact manifold's normal, the colliders in a box, a per-pair contact filter); `RapierDamageEngine` (`./rapier`) is Rapier's, and `RapierDamageBody` uses it. The rigid impacts too: `RigidImpacts` adds up a step's contacts per obstacle and feeds them through `applyContact` on any `DamageBodyEngine` (the part of `DamageEngine` they need, with `pointDistance`). The same results, bit for bit. The hull cells' grid (`hullCells`), the convex hull helpers and the vector helpers moved to the core with them.

### Fixed

- `CannonDamageBody` on a body that moved its origin to its centre of mass (`Body.alignCenterOfMass` in `@threepipe/cannon-es` 0.21.1, which `CannonPhysicsPlugin` calls on its dynamic bodies): its lattice frame and new hull cells subtract `body.centerOfMassOffset`, so they stay where they were.

- Tangents follow a dent also on a mesh whose uvs are normalized integers (a quantized glTF) or whose normals or tangents are interleaved: `DamageDeformer.addMesh` makes the positions, normals, uvs and tangents plain Float32 attributes (`plainDeformAttributes`), so the fast normal and tangent updates apply (they skipped such a mesh, its tangents left at rest under a dented surface).

- An export of a playing car (GLB, or any model export through the asset manager) shows the exporter each dented mesh's rest geometry (and a loose panel's meshes their own transform, not the panel body's) and the dented ones again after: exported dented, a reloaded car took its dents as its rest shape (its saved damage dented it again, a repair could not bring the model back). The deformer writes into the geometry it was given (`DeformedPart.geometry`), whatever the mesh shows meanwhile.

- A crush against a moving obstacle (another damage body, a tracked or heavy body) scaled its reaction with the
  obstacle's inverse inertia in place of the car's: rapier.js returns a body's world inverse inertia over one scratch
  buffer, and the obstacle's, read second, overwrote the car's. `RapierDamageEngine.invInertia` copies it now. The
  probe's sled into a parked car's side: the door dented 11.07 cm instead of 10.84; two cars head-on: 35.94 / 35.92 cm
  instead of 35.95 / 35.92.
- `fitBody` and `scaleBody` (so the shape fit of a model not in metres) gave `endLift: undefined` for a description
  without one: not data (threepipe's component state refuses an object with an undefined key). It is left out now.
- A damage body disposed in a crush with another damage body, its rigid body kept (the plugin rebuilds a car on a `PhysicsBodyComponent`'s body so), left the other's crush against it on: the other went on pressing the disposed one's hull, and the new damage body on that body took up the stale pair. The other's side now ends with it (`crushEnd` 'removed', its contact released), and the new one starts a new pair.
- The plugin's fit (`'shape'`, `'bounds'` or `'none'`) assumed the model's origin was under the middle of the car: a
  model with its origin at the rear axle or the bumper got its lattice centred on the origin, off its meshes, and the
  shape fit measured a car shifted along it (its axles and cabin wrong; the only sign a note in `bodyFit.notes`). The
  description is now fitted around the middle of the meshes' bounds (along and across) and its lattice moved onto them
  (`movedLattice`). The component's `body` points and boxes stay in the object's frame.
- The size guard (a model over `MAX_UNSCALED` times the stand-in) fitted the shape as a car `k` times smaller (the
  guard's factor passed as the fit's `unit`), so the fit's rules in metres (the beads, the minimum cabin, the spikes)
  saw the wrong size. The fit runs in true metres; only its sampling (`PROFILE_STEP`, `PROFILE_CELL`) and the lattice's
  spacing grow with `k`.

## [0.1.0] - unreleased

### Added

- First version, ported from the wreck-arena game's soft-body damage.
- `@threepipe/vehicle-damage` (no imports): the two-layer plastic XPBD shell lattice (`buildShellLattice`, `DamageLattice`: yield, limits, breaking, zones, a cage of beams and hardpoints, region solve, sleeping), the tet-barycentric mesh binding (`LatticeBinding`), shape matching (`matchShape`, `extractRotation`), the body descriptions and the stand-in body (`standInBody`, `bodyLattice`, `bodyCage`, `fitBody`), obstacles pressed into the lattice where they are (`pressObstacle`, `obstacleReaction`: a crush, with Coulomb friction, resolved at `crushSubsteps`), and the adapter contract (`CONTACT`, `applyContact`, `lightObstacleCap`, `damageReadouts`, `regionDisplacement`).
- `@threepipe/vehicle-damage/rapier`, on `@threepipe/rapier`: `RapierDamageBody` (a dynamic body with the lattice in its frame. A crash runs through the car's crush: from the step its hull would first touch an obstacle that stops it (the static world, a held rail, another damage body, a tracked or heavy body), the hull's contact with it is off (`@threepipe/rapier`'s `contactFilters`), the obstacle is pressed into the lattice where it is, and the nodes' reaction decelerates the body and turns it, off centre, inelastically; when it has stopped, or at the crush's limit, the hull is rebuilt from the dented nodes and the dented nose rests against the obstacle. The stand-in into a wall at 50 km/h: 0.42 m of crush over 75 ms at 19 g mean. A light prop is knocked away by the hull and dents by its impulse, capped by its momentum. A floor for the lattice), `RapierDamageParts` (loose panels on revolute and ball joints, torn off by crush or by load), `DamageRoster` (several damage bodies in one world: two crush each other to the middle of their overlap and share the reactions, conserving momentum). The hull's cells are round convex hulls (eroded by 2 cm and rounded by it: the same faces), so Rapier's contact normals against a large ground stay right. Collision groups, mass, friction and the hull's slicing and rounding are options; `dispose()` removes what it made, newest first.
- `@threepipe/vehicle-damage/three`: `DamageDeformer` (meshes bend with the lattice, only where it moved; nested meshes through their transform; rigid groups by shape matching; loose parts left alone), `computeVertexNormalsFast` (three.js r168's `computeVertexNormals` on the typed arrays), the paint attributes, and `DamageXray` with three/examples' `LineSegments2`.
- `@threepipe/vehicle-damage/plugin`: `VehicleDamagePlugin` with `VehicleDamageComponent` (threepipe's `EntityComponentPlugin`) in the `RapierPhysicsPlugin`'s world: the lattice fitted to the object's shape, to its bounds, or the stand-in (or `bodyProvider`), the meshes bent by one `preFrame` loop that marks the viewer dirty and resets the shadows only when a lattice moved, the damage paint as a material extension (`vehicleDamagePaintExtension`, optional textures with `loadVehicleDamageTextures`), the x-ray with threepipe's fat lines (`ThreepipeDamageXray`); stop restores the objects' poses, geometries, materials and visibility. UI and serialization for `enabled` and `xray`.
- The plugin's fitted lattice keeps its 0.25 m spacing for models up to twice the stand-in's size; a larger model (a car in centimetres) gets a coarser lattice and a warning to scale it to metres, instead of millions of nodes.
- Auto-fit (`.`): `fitBodyToMesh` fits a body description to a car mesh, its wheels apart (`sampleBodyProfile`, the profile every 5 cm along the car; `bodyFromProfile`, the rules of `FIT_RULES`, ported from how the wreck-arena game's eight cars were measured by hand and calibrated on them). `unit` for models not in metres, `overrides` for hand-measured fields; the result has the profile and notes on what it assumed (no roof, a body off centre, no wheels: then the axles from the wheel arches or a default).
- `buildBodyLattice` (`.`): the cage, the lattice and the build of a description in one call.
- `scaleBody` (`.`): a description in other units (every length times a factor, the beads' ridge heights included); the auto-fit's `unit` uses it.
- `buildShellLattice` keeps the inner layer from twisting a prism at a sharp corner of the grid: a relaxation pass's moves that twist a prism are halved or undone, and an offset that still twists one is shortened. Lattices that built before are unchanged bit for bit; descriptions that twisted at some spacings or seeds build.
- The plugin's `VehicleDamageComponent.fit` is `'shape'` (the default: the fit to the object's meshes), `'bounds'` (the stand-in scaled to their bounds) or `'none'`; `component.bodyFit` keeps the fit. Wheels are found by name or `userData.vehicleDamageWheel` (`VehicleDamagePlugin.isWheel`), left out of the fit and of the bending, and give the fit its axles.
- `AGENT_GUIDE.md` (in the package): adding vehicle damage to a car with threepipe, three.js with Rapier, or another physics engine; the contract and its pitfalls; an adapter template and a deformer template (tested in `tests/unit/vehicle-damage-adapter.test.ts`); how to check the result.
- Examples: `examples/vehicle-damage-plugin`, the stand-in car driven into a wall, with the x-ray, Crash again and Repair; `examples/vehicle-damage-car`, Khronos' Car Concept (CC BY 4.0), its lattice fitted to its shape, into a wall or a pole.
- A car with a (dynamic) `PhysicsBodyComponent` keeps that component's body: the damage hull is its colliders, through the `RapierPhysicsPlugin`'s collider provider (`setColliderProvider`, `refreshColliders`), with the damage carried over when the physics plugin remakes the body; without one, the car's own body (`adoptBody`) as before.
- A crush's contact (the engine's off while the lattice carries it) is reported through `RapierDamageBody.contacts` (`hold` / `release` of one collider pair per crush); the plugin passes it to the `RapierPhysicsPlugin`'s `holdContact` / `releaseHeldContact`, so the car touches, and hits, what it crushes into in the physics events.
