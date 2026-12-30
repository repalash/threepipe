# Changelog for @threepipe/plugin-path-tracing

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.3.0] - 2026-12-01

### Added

- `three-gpu-pathtracer` (`^0.0.28`) as an optional `peerDependency`: its types (`WebGLPathTracer`) are in the declarations; install it for `skipLibCheck: false`. The bundle includes it.

### Changed

- The bundle includes `three-mesh-bvh` `^0.9.18` (a `devDependency` now; before, the hoisted copy that `three-gpu-pathtracer` resolved, 0.9.1)
- `three-gpu-pathtracer` 0.0.28 (was 0.0.23) in the bundle. The WebGL path tracer from it:
  - sheen is no longer darkened at grazing angles (an extra `cos θ` term removed)
  - `alphaMap` uses its texture transform (offset, repeat, rotation)
  - with no `scene.environment`, the environment adds no light (0.0.23 set its intensity to 0 only when the environment changed to none)
  - lights that are not visible because a parent is hidden are left out
  - procedural equirect textures are half float (were float)
  - a scene whose materials change order or count without a geometry change gets its material indices again
  - `WebGLPathTracer.dispose` works (0.0.23 threw); `WebGLPathTracer2.dispose` now calls it and also disposes the low resolution path tracer
  - `WebGLPathTracer` logs a deprecation warning once per instance: upstream work moved to `WebGPUPathTracer` (`three-gpu-pathtracer/webgpu`), which needs three.js r187, so this plugin keeps the WebGL one
- Needs threepipe with `TextureSource` exported from three (three-modded with `TextureSource`, the name of `Source` in three.js r186), which three-gpu-pathtracer 0.0.24 and later import
- `three-gpu-pathtracer` 0.0.28 declares `three >=0.187.0` and `three-mesh-bvh >=0.9.17` as peers. With three-modded 0.168, `npm install` of it (for its types) fails with `ERESOLVE` unless the app has `"overrides": {"three": "$three"}`, as for other packages that ask for a newer three; with it, npm uses the app's three for it. `three-mesh-bvh` stays at 0.9: 0.10.0 removes the `maxLeafTris` option and the `MeshBVHOptions` type, which three-gpu-pathtracer 0.0.28 still uses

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
