# Changelog for @threepipe/plugin-gaussian-splatting

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.2.7] - 2026-12-27

### Fixed

- `GaussianSplatMaterialPhysical`, `GaussianSplatMaterialUnlit`, and `GaussianSplatMaterialRaw` now forward `force` in `dispose(force?)` and honor `userData.disposeOnIdle === false` when called with `force: false`.

## [0.2.6] - 2026-10-23

### Fixed

- `comlink` and `@types/emscripten` are optional `peerDependencies`: install them for full types with `skipLibCheck: false` ([#60](https://github.com/repalash/threepipe/pull/60))
- Type declarations resolve in consumer projects with `moduleResolution: bundler`, `node16` and `nodenext` ([#60](https://github.com/repalash/threepipe/pull/60)): `exports` named a `types` file that is not in the package (now `./dist/index.d.ts`, the first condition), `ISort.d.ts` was missing, and relative imports carry `.js`

## [0.2.5] - 2025-09-03

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/gaussian-splatting
[0.2.6]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-gaussian-splatting-0.2.6
[0.2.5]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-gaussian-splatting-0.2.5
[0.2.4]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-gaussian-splatting-0.2.4
