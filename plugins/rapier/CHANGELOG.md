# Changelog for @threepipe/rapier

All notable changes to this package will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.1.0] - unreleased

### Added

- First version. `@threepipe/rapier` (plain three.js, no threepipe import): `RapierPhysics`, a Rapier world made with the user's Rapier module (`RapierPhysics.create(RAPIER)`, any build, one copy of the WebAssembly), stepped at a fixed rate (120 Hz) with a step cap per frame and an optional cost budget; `drive(object, body)` (an object moves a kinematic body); `bind(object, body)` with interpolation between the last two steps, only awake bodies visited (a body that falls asleep gets its final pose once), `matrix` written directly, no allocation in the loop, and `update()` returning whether anything moved; the `clock` hook (a zero-time frame changes nothing); impacts with point, normal and impulse (`onImpact`) and contact start/stop (`onCollision`), with `impactContacts: false` to skip the point and normal query; `storePosesEveryStep` (a `beforeStep` hook reads each step's poses from the bindings); `contactFilters` (Rapier's `filterContactPair` physics hook: drop a pair's contacts for a step, decided from state prepared before the step); `lastSteps`, `lastCap` and `lastBudgetMs` for a frame-time graph; CCD options; colliders from three.js meshes (`auto`, box, sphere, capsule, cylinder, convex hull, triangle mesh; `addObject`, `objectColliderDesc`, `createFixedColliders`); `RapierDebugView`. Ported from the wreck-arena game's physics core
- `@threepipe/rapier/plugin`: `RapierPhysicsPlugin`, one system loop on the viewer's `preFrame` that marks the viewer dirty and resets the shadows once, only when something moved, with UI and serialization (running, gravity, step rate, step cap, budget, debug view) and a clock that follows the converge-mode recording; `RapierBodyComponent` and `RapierColliderComponent` as data through the `EntityComponentPlugin` (`userData.physicsMass` as the mass default; `startAsleep` for bodies placed at rest), registered on start and removed on stop, which restores the poses from before the start; a play after a stop replays the same steps for bodies with one collider each
- Example: `examples/rapier-physics-plugin`, a playground: click to throw balls at a brick wall and a plank tower, growing dominoes into a pyramid of crates, a spinning kinematic sweeper, Reset
