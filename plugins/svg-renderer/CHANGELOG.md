# Changelog

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [0.4.0-r177.2] - 2026-12-15

Release candidate of the three.js r177 upgrade lane, under the npm dist-tag `three-r177`, for threepipe 0.8.0-r177.2. From `master`: `BasicSVGRendererPlugin.render()` updates the scene bounds and the camera's near/far first (`RootScene.flushSceneBounds()`, #214), since threepipe now does that once per frame; with an older core, which refits them on every change, it skips that.

## [0.4.0-r177.1] - 2026-12-05

Was 0.3.0-r177.1 (not published), which sorts below the released 0.3.0.

Release candidate of the three.js r177 upgrade lane, under the npm dist-tag `three-r177`, for threepipe 0.8.0-r177.1: the changes listed under [Unreleased] below.

## [Unreleased]

### Fixed

- `BasicSVGRendererPlugin.render()` updates the scene bounds and the camera's near/far first (`RootScene.flushSceneBounds()`, #214), so a render right after a change of the scene, between frames, uses the new near/far. With a core older than #214, which refits them on every change, it skips that

### Changed

- `license` in `package.json` is the SPDX id `GPL-3.0-only` (was `GPLV3`, not an SPDX id), as the bundled `three-svg-renderer` is GPLv3 with no "or any later version" notice (the bundled CGAL build is GPL-3.0-or-later, which allows it); the same in the README and the docs

### Fixed

- The npm package no longer has the unit tests of the bundled `three-mesh-halfedge` and `three-svg-renderer` (`*.test.ts`, `setuptests.ts` and `utils/testutils.ts` in `src`, and their `.d.ts` in `dist`)
- `assignPolygons` skips a hit whose `faceIndex` is `null` (allowed by the three.js r172 types), as it skipped `undefined`

## [0.3.0] - 2026-12-01

### Changed

- Update `three-mesh-bvh` (bundled, optional `peerDependency`) from `^0.7.4` to `^0.9.18`. `SVGMesh` builds its BVH with `targetLeafSize: 1` (was the deprecated `maxLeafTris`), and `SVGMeshOptions.bvhOptions` is a `BVHOptions` (was the deprecated `MeshBVHOptions`, the same fields)

### Fixed

- Remove a `BufferGeometry.boundsTree` declaration that conflicted with three-mesh-bvh's

## [0.2.6] - 2026-10-23

### Fixed

- `@svgdotjs/svg.js` and `three-mesh-bvh` (bundled) are optional `peerDependencies`: install them for full types with `skipLibCheck: false` ([#60](https://github.com/repalash/threepipe/pull/60))
- Type declarations resolve in consumer projects with `moduleResolution: bundler`, `node16` and `nodenext` ([#60](https://github.com/repalash/threepipe/pull/60)): the `.d.ts` files imported `../../threepipe` from a tsconfig `paths` alias, which resolves nowhere; relative imports carry `.js`

## [0.2.5] - 2025-09-03

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/svg-renderer
[0.2.6]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-svg-renderer-0.2.6
[0.2.4]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-svg-renderer-v0.2.4
[0.2.5]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-svg-renderer-0.2.5
