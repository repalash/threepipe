# Changelog for @threepipe/rapier

All notable changes to this package will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.1.0] - unreleased

### Added

- First version. `RapierPhysics` (plain three.js): a fixed-step Rapier world made with your Rapier module (`RapierPhysics.create(RAPIER)`), objects bound to bodies with interpolation (`bind`, `drive`), impact and collision events, contact filters, CCD, colliders from meshes (`addObject`, `objectColliderDesc`, `createFixedColliders`) and `RapierDebugView`.
- `@threepipe/rapier/plugin`: `RapierPhysicsPlugin`, implementing threepipe's `IPhysicsPlugin` on the core physics components, with UI and serialization, queries, events, joints, Rapier's character controller, `adoptBody` and `adoptColliders` for bodies and colliders made with Rapier's API.
- Example: `examples/rapier-physics-plugin`.
