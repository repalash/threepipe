# Changelog for @threepipe/vehicle-damage

All notable changes to this package will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.1.0] - unreleased

### Added

- First version: soft-body vehicle damage, a lattice that dents, crushes and tears from physics contacts, ported from the wreck-arena game.
- `@threepipe/vehicle-damage`: the damage lattice (`buildShellLattice`, `DamageLattice`), the mesh binding (`LatticeBinding`), shape matching, body descriptions (`standInBody`, `bodyLattice`, `fitBody`), the engine-neutral crush (`DamageCrush`) and the `DamageEngine` contract for physics adapters. Settings scale with the body's mass and size.
- `@threepipe/vehicle-damage/rapier`: `RapierDamageBody` (crashes resolved through the lattice's crush), `RapierDamageParts` (loose panels on joints) and `DamageRoster` (several damage bodies in one world).
- `@threepipe/vehicle-damage/cannon`: `CannonDamageBody`, a damage body in a cannon-es world, from rigid impacts only (cannon-es can't run the crush). Its lattice frame follows a body moved to its centre of mass (`body.centerOfMassOffset`, `@threepipe/cannon-es` 0.21.1).
- `@threepipe/vehicle-damage/three`: `DamageDeformer` (meshes bend with the lattice), `computeVertexNormalsFast`, the paint attributes and `DamageXray`.
- Auto-fit: `fitBodyToMesh` fits a body description to any car mesh (its wheels found and used for the axles), around the meshes' middle and in true metres; `buildBodyLattice` and `scaleBody`.
- `@threepipe/vehicle-damage/plugin`: `VehicleDamagePlugin` with `VehicleDamageComponent`: a lattice fitted to the object's shape (`fit`: `'shape'`, `'bounds'` or `'none'`; or the component's `body`, or the plugin's `bodyProvider`), the car's axes (`forward`, `up`), the damage paint as a material extension, an x-ray, and stop restores the objects. A car with a `PhysicsBodyComponent` keeps its body, and the crush's contacts show in the physics events.
- `AGENT_GUIDE.md`: how to add vehicle damage to a car, with templates for another physics engine and another renderer.
- Examples: `examples/vehicle-damage-plugin` and `examples/vehicle-damage-car` (Khronos' Car Concept, CC BY 4.0).
