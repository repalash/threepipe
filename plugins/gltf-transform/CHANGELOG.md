# Changelog for @threepipe/plugin-gltf-transform

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Fixed

- `GLTFDracoExportPlugin`: a glTF extension registered with threepipe that keeps its data in a `bufferView` (like the strands of hair of `@threepipe/plugin-human`) has it in the compressed file too. The number of the buffer view was copied, but not its bytes
- `GLTFDracoExporter`: the processors (the encryption, `encrypt: true`) run once, on the file that is returned. They also ran on the uncompressed file before it was compressed, so an encrypted Draco export took the time of both and the encryption limit applied to the uncompressed size. The uncompressed copy (`__uncompressed` on the blob) is no longer made
- `GLTFDracoExporter`: a compression that fails returns the uncompressed file as before, now with `blob.compressionError`, and the next export loads a new encoder (`DRACOLoader2.resetEncoder()`): an encoder that aborted (e.g. out of memory) made every later export of the page uncompressed, without an error

## [0.5.0] - 2026-12-27

### Added

- `GLTFDracoExportPlugin` keeps the material extensions of `TriplanarUVMappingPlugin`, `ThinFilmLayerPlugin` and `LayeredMaterialPlugin` of `@threepipe/webgi-plugins` (`WEBGI_materials_triplanar`, `WEBGI_materials_thin_film_layer`, `WEBGI_materials_layered`)

### Fixed

- `GLTFDracoExportPlugin`: register `EXT_materials_bump` as a generic extension. three.js exports bump maps as `EXT_materials_bump` which is not in glTF-Transform `ALL_EXTENSIONS`, so the bump map was dropped from every material in the draco export round-trip.

## [0.4.0] - 2026-12-01

### Added

- `GLTFLightsAmbientExtensionGP` and `AmbientLightGP`: the `WEBGI_lights_ambient` extension of threepipe (ambient and hemisphere lights) for gltf-transform, in `GLTFDracoExportPlugin.gltfTransformExtensions`, so the lights stay in compressed files. Its lights are at the root of the file, which the generic extension classes do not keep

### Changed

- `peerDependencies.threepipe` is `>=0.7.0-next.1` (was `>=0.1.0`): `GLTFLightsAmbientExtensionGP` imports `GLTFLightsAmbientExtension` from threepipe, which threepipe has from 0.7.0. With an older threepipe the plugin threw when it loaded

## [0.3.0] - 2026-04-19

### Added

- `GLTFDracoExporterBase` — base class accepting `PlatformIO`, enabling Node.js usage with `NodeIO`
- `GLTFSpecGlossinessConverterPluginBase` — base plugin class with abstract `_createIO()` for Node.js usage
- `gltfKhrPbrSpecularGlossinessConverterBase` — IO-agnostic factory function for spec-gloss conversion
- `lib/` build — unbundled ESM with externalized `@gltf-transform/*` dependencies, available via `@threepipe/plugin-gltf-transform/lib`
- `@gltf-transform/core`, `@gltf-transform/extensions` and `@gltf-transform/functions` (`^4.2.0`) as optional `peerDependencies`: install them to use `/lib`; the default bundle includes them
- `EncoderOptions` type, exported from `GLTFDracoExporterBase` (from `KHRDracoMeshCompression.setEncoderOptions`; the declarations imported `@gltf-transform/extensions/dist/...`, which that package does not export)

### Changed

- `GLTFDracoExporter` now extends `GLTFDracoExporterBase` (no breaking change for browser users)
- `GLTFSpecGlossinessConverterPlugin` now extends `GLTFSpecGlossinessConverterPluginBase` (no breaking change for browser users)
- `EncoderOptions` imports changed to `import type` (compile-time only)
- Modernized `vite.config.js` to use shared `vite-utils.mjs` helpers

## [0.2.2] - 2025-09-03

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/gltf-transform
[0.3.0]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-gltf-transform-0.3.0
[0.2.2]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-gltf-transform-0.2.2
[0.2.1]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-gltf-transform-0.2.1
