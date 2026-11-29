# Changelog for @threepipe/plugin-gaussian-splatting

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [0.3.0-r187.1] - 2026-11-29

Release candidate of the three.js r187 upgrade lane, under the npm dist-tag `three-r187`, for threepipe 0.7.0-r187.1: the changes listed under [Unreleased] below. Its peer range is `threepipe >=0.7.0-r187.1`: Spark needs three.js r180 or later (`THREE.Timer`, `FullScreenQuad` from threepipe), which threepipe 0.7.0-r187.1 brings.

## [Unreleased]

### Changed

- **Breaking** Splats are rendered with [Spark](https://sparkjs.dev) 2.4.0 (`@sparkjsdev/spark`, MIT License, World Labs), bundled in the package with the three.js of threepipe. The old renderer (a port of zappar's three-gaussian-splat with a wasm sorter) is removed
- `GaussianSplattingPlugin` (`PluginType` `GaussianSplattingPlugin`, `OldPluginType` `ThreeGaussianSplatPlugin`, so saved configs and `getPlugin('ThreeGaussianSplatPlugin')` still find it) adds one Spark `SparkRenderer` to the scene root: not saved, not pickable, not in the scene bounds, not drawn into the GBuffer or the depth buffer. The viewer stops rendering when nothing changes and `ProgressivePlugin` converges: Spark generates and sorts the splats again only when the camera or a splat changed, and the end of a sort renders again
- The plugin settings are Spark's renderer options, saved with the plugin and shown in its UI (Gaussian Splatting): `enabled`, `maxStdDev`, `minAlpha`, `sortRadial`, `falloff`, `blurAmount`, `preBlurAmount`, `focalAdjustment`, `enableLod`, `lodSplatScale`, with Spark's defaults. `plugin.spark` is the `SparkRenderer`, `plugin.updateSplats()` generates and sorts again
- Files: `.spz`, `.splat`, `.ksplat`, `.sog` and `.ply` (3DGS and compressed PLY), downloaded through the viewer's loading manager (relative paths, zips, blobs, progress) and decoded in Spark's worker. A `.ply` file that is not a splat file loads as a mesh, as with `PLYLoadPlugin`; add `GaussianSplattingPlugin` before `PLYLoadPlugin` (it warns when added after it)
- Splat files are turned upright by default (`quaternion.set(1, 0, 0, 0)`, from the y-down convention of 3DGS training), import option `splat: {flipY: false}` to keep the file's orientation; `splat: {lod: true | 'quality'}` builds Spark's level of detail. The options are saved with the object
- A splat object is a Spark `SplatMesh` upgraded to a threepipe object (`setupSplatObject`): pickable, with bounds for auto center, auto scale and fit to view, saved in glTF/GLB as a node with its URL (`userData.rootPath`) and loaded again from it, like 3D tiles (see `gltfExport` below for the splats without a URL)
- The `SparkRenderer` gets a `THREE.Timer` of its own: Spark 2.4 advances its timer (the `time` of dyno effects) only when one is passed in, so without it time-based effects stayed still
- New exports: `GaussianSplatLoader`, `SplatImportOptions`, `setupSplatObject`, `isSplatMesh`, `ISplatObject`, `readPlyHeader`, `isGaussianSplatPly`, `PlyHeader`, and `spark` (all of Spark: `SplatMesh`, `SplatEdit`, `dyno`, `PackedSplats`, `writeSpz` ...)

### Added

- glTF: the plugin loads and writes [`KHR_gaussian_splatting`](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_gaussian_splatting) (registered in the asset manager while the plugin is added: `GLTFGaussianSplattingImport`, `GLTFGaussianSplattingExport`)
  - Import: a splat primitive becomes a `SplatMesh` made from its accessors (normalized integer accessors dequantized), with spherical harmonics of degree 1 to 3, in the file's coordinates (glTF is y-up: no `flipY`); the import options `splat.extSplats` and `splat.lod` apply. `lin_rec709_display` colors are encoded to sRGB, Spark's color convention. A primitive that is not `POINTS`, misses a required attribute or has a required nested extension (like a compression) loads as the base glTF point cloud, with a warning; an unknown `kernel` is rendered as `ellipse`, as the extension asks
  - Export: a splat object is written as a node with a `POINTS` primitive with float32 `POSITION`, `ROTATION`, `SCALE` (linear), `OPACITY`, `SH_DEGREE_0_COEF_0`, the spherical harmonics it has, and `COLOR_0` (the linear diffuse color and opacity, for viewers without the extension), `colorSpace` `srgb_rec709_display`. The extension is in `extensionsUsed`, not in `extensionsRequired`. 72 bytes per splat, 108, 168 and 252 with spherical harmonics of degree 1, 2 and 3
  - The plugin setting `gltfExport` (saved, in the UI): `'auto'` (default) writes a splat loaded from a URL as that URL, as before, and the others (loaded from a file or a blob, or made in code) with their splats; `'always'` writes all of them with their splats; `'url'` only the URLs (splats without one are not saved). A splat written with its splats is not loaded again from its URL. The export warning is now only for splats that are not saved
- Import option `splat: {extSplats: true}`: the splats are kept in a Spark `ExtSplats` (float32 centers, 32 bytes per splat) instead of a `PackedSplats` (half float centers, 16 bytes per splat), for files and glTF primitives
- `readSplatData` (the splats of a `SplatMesh` in float arrays, with the spherical harmonics) and `createSplatMesh` (a `SplatMesh` from splat values, in a `PackedSplats` or an `ExtSplats`)

### Removed

- The `threeGaussianSplat` namespace export and everything in it: `ThreeGaussianSplatPlugin` (use `GaussianSplattingPlugin`), `GaussianSplatMesh`, `GaussianSplatGeometry`, `GaussianSplatMaterialExtension`, `GaussianSplatMaterialPhysical`, `GaussianSplatMaterialRaw`, `GaussianSplatMaterialUnlit`, `computeFocalLengths`, `SplatLoader` (use `GaussianSplatLoader`, or Spark's `spark.SplatLoader`) and `gaussianSplatShaders`
- The wasm sort worker (`cpp-sorter`), and the `comlink` and `@types/emscripten` dependencies and optional peer dependencies

## [0.2.6] - 2026-10-23

### Fixed

- `comlink` and `@types/emscripten` are optional `peerDependencies`: install them for full types with `skipLibCheck: false` ([#60](https://github.com/repalash/threepipe/pull/60))
- Type declarations resolve in consumer projects with `moduleResolution: bundler`, `node16` and `nodenext` ([#60](https://github.com/repalash/threepipe/pull/60)): `exports` named a `types` file that is not in the package (now `./dist/index.d.ts`, the first condition), `ISort.d.ts` was missing, and relative imports carry `.js`

## [0.2.5] - 2025-09-03

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/dev/plugins/gaussian-splatting
[0.2.6]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-gaussian-splatting-0.2.6
[0.2.5]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-gaussian-splatting-0.2.5
[0.2.4]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-gaussian-splatting-0.2.4
