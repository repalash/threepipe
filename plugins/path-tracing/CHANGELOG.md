# Changelog for @threepipe/plugin-path-tracing

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Fixed

- Lamps (point, spot, directional and area lights) and the environment map lit rough surfaces up to a quarter too little: the surface shadowed itself

## [0.3.0] - 2026-12-01

### Added

- `three-gpu-pathtracer` (`^0.0.23`) as an optional `peerDependency`: its types (`WebGLPathTracer`) are in the declarations; install it for `skipLibCheck: false`. The bundle includes it.

### Changed

- The bundle includes `three-mesh-bvh` `^0.9.18` (a `devDependency` now; before, the hoisted copy that `three-gpu-pathtracer` resolved, 0.9.1)

## [0.2.0] - 2025-10-27

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.4.0](https://github.com/repalash/threepipe/releases/tag/v0.4.0)

## [0.1.4] - 2025-09-03

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/path-tracing
[0.1.3]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-path-tracing-v0.1.3
[0.1.4]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-path-tracing-0.1.4
[0.2.0]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-path-tracing-0.2.0
