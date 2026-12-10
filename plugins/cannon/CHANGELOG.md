# Changelog for @threepipe/cannon

All notable changes to this package will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.1.0] - unreleased

### Added

- First version. `CannonPhysicsPlugin`: cannon-es (as `@threepipe/cannon-es` 0.22, threepipe's fork of cannon-es 0.20, passed in by you) implementing threepipe's `IPhysicsPlugin` on the core physics components, so you can switch with `@threepipe/rapier` by swapping the plugin. Queries, events, joints, the core character controller, `reset()`, `simulate(seconds)`, a debug view, and `adoptBody` and `adoptColliders` for bodies made with cannon-es's API; `capabilities` says what cannon-es lacks and how it falls back.
- A dynamic body turns about its centre of mass (as on Rapier); the object keeps its origin (`originOf(body)`, `body.centerOfMassOffset`).
- `@threepipe/cannon-es` 0.22: the solver warm-starts the contacts, and friction on a tilted contact is full mu (it was down to 0.44 of it).
