# Changelog for @threepipe/cannon

All notable changes to this package will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.1.0] - unreleased

### Added

- First version. `CannonPhysicsPlugin`: cannon-es as `@threepipe/cannon-es` 0.21, threepipe's fork of cannon-es 0.20 (forces in N, Coulomb friction, contact events that don't stop past 32,767 shapes; the user's module, never imported at runtime) on threepipe's core physics components (`PhysicsBodyComponent`, `PhysicsColliderComponent`, `PhysicsJointComponent`, `CharacterControllerComponent`), implementing `IPhysicsPlugin`: switch with `@threepipe/rapier` by removing one plugin and adding the other. The same loop as `@threepipe/rapier` (fixed step, interpolation, only awake bodies synced, a redraw only when something moved, the recording clock); queries (`raycast`, `raycastAll`, `shapeCast` and `overlap` through cannon-es's narrowphase); touch, hit and sensor events after each step (a touch survives its bodies falling asleep); joints (fixed, revolute with motors, spherical with cone and twist limits, prismatic and rope made of cannon-es equations, distance springs, breakable joints); the core character controller; `reset()` (it replays); honest `capabilities` with defined fallbacks for what cannon-es lacks (capsules, cones, hulls, triangle meshes, gravity scale); materials per friction and restitution with averaged contact materials; mass from density; a debug view ported from cannon-es-debugger; `simulate(seconds)` runs the physics without rendering. Examples: the physics playground, demolition, marble run, ragdolls and character examples run on it from their engine dropdown
- A dynamic body's origin is at its centre of mass (cannon-es turns a body about its origin): `body.centerOfMassOffset` keeps the object's origin, `originOf(body)` reads it; `getPose`, `setPose`, kinematic targets, joint frames and the CCD sweep convert. Needs `@threepipe/cannon-es` 0.21.1 (inertia from the shapes, a module `.d.ts`).
