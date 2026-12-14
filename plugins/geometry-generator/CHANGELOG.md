# Changelog for @threepipe/plugin-geometry-generator

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.8.2] - 2026-12-01

### Fixed

- A text geometry made before any font has loaded threw (`FontLibrary.GetFont` returned a font without data). It is empty now (`FontLibrary.EmptyFont`), until the font loads

## [0.8.1] - 2026-10-23

### Fixed

- Type declarations resolve in consumer projects with `moduleResolution: bundler`, `node16` and `nodenext` ([#60](https://github.com/repalash/threepipe/pull/60)): the `.d.ts` files imported a tsconfig `paths` alias of `three`, which resolves nowhere; relative imports carry `.js`

## [0.8.0]

### Breaking Changes

- Basic geometry generators (plane, box, sphere, circle, torus, cylinder) have been moved to core threepipe and are no longer part of this package.
- `GeometryGeneratorPlugin` has been renamed to `GeometryGeneratorExtrasPlugin`. It now only provides the text generator and FontLibrary.
- If you were importing basic generators from this package, remove the dependency and use the built-in generators from core threepipe instead.

## [0.7.3] - 2025-10-27

### Changed

- The `height` parameter of `TextGeometryGenerator` has been renamed to `depth`.
- Update [threepipe](https://threepipe.org/) in `peerDependencies` to [0.4.0](https://github.com/repalash/threepipe/releases/tag/v0.4.0)

## [0.6.3] - 2025-10-12

### Fixed

- Fix for materials being passed into `geometry.userData` when an object is created using `generateObject`
- Fixes material UI interfering with `PickingPlugin`
- Set default material name if none is present

## [0.6.2] - 2025-09-03

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/geometry-generator
[0.8.1]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-geometry-generator-0.8.1
[0.8.0]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-geometry-generator-0.8.0
[0.7.3]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-geometry-generator-0.7.3
[0.6.3]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-geometry-generator-0.6.3
[0.6.2]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-geometry-generator-0.6.2
[0.6.1]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-geometry-generator-0.6.1
