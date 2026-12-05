# Changelog for @threepipe/plugin-r3f

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- `pointsMaterial2` element (`PointsMaterial2`). The peer dependency is now `threepipe >=0.7.1-0`, the first version with it

## [0.2.1] - 2026-12-01

### Changed

- ESM only, as it is built (`vite.config.js` makes `dist/index.mjs` only): `main` is `dist/index.mjs` and the exports have no `require` condition. Both pointed at `dist/index.js`, which the build never made, so `require('@threepipe/plugin-r3f')` failed

## [0.2.0] - 2025-10-18

### Changed

- Changed signature of `useViewerImporter`. It no longer accepts `viewerRef` parameter.

## [0.1.7] - 2025-09-03

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/dev/plugins/r3f
[0.1.6]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-r3f-v0.1.6
[0.1.7]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-r3f-0.1.7
[0.2.0]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-r3f-0.2.0
