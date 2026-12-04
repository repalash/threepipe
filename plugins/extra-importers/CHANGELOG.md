# Changelog for @threepipe/plugins-extra-importers

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- `PCDLoadOptions.pcdUpAxis` (`'-y'`, the default, `'z'` or `'y'`): which way is up in a PCD file, which the file doesn't say. The default is PCL's camera frame (Y down), turned upright as before; `'z'` turns Z-up scans (lidar, surveys) upright
- The load option `pointSize` for PCD and XYZ files

### Changed

- Needs threepipe 0.7.1 (`estimatePointSize`)

### Fixed

- PCD and XYZ files load with a `PointsMaterial2` in world units (the object's scale applies, round points)
- PCD and XYZ points are sized to the cloud (`estimatePointSize`: neighbouring points about touch), not a fixed 0.005 or 0.1 world units, which made small scans blobs and large ones nearly invisible. XYZ no longer adds normals computed as if the points were triangles

- 3MF and AMF models open upright: both formats are Z-up, and the result is now turned to three.js' Y-up (-90° around X), as three.js' GCodeLoader does. They used to lie on their side

## [0.2.7] - 2026-10-23

### Fixed

- Type declarations resolve in consumer projects with `moduleResolution: bundler`, `node16` and `nodenext` ([#60](https://github.com/repalash/threepipe/pull/60)): the `.d.ts` files imported a tsconfig `paths` alias of `three`, which resolves nowhere; relative imports carry `.js`

## [0.2.6] - 2025-19-24

### Fixes

- Fixed an issue when saving collada files loaded with ColladaLoader with library in userData.
- Kinematics and Library in the model are now saved in the result Scene under `colladaKinematics` and `colladaLibrary` instead of `userData`.

## [0.2.5] - 2025-09-03

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/dev/plugins/extra-importers
[0.2.7]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugins-extra-importers-0.2.7
[0.2.5]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugins-extra-importers-0.2.5
[0.2.4]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugins-extra-importers-0.2.4
