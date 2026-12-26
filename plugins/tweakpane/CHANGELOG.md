# Changelog for @threepipe/plugin-tweakpane

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [0.12.0-r187.1] - 2026-12-26

Was 0.11.0-r187.1 (not published), which sorts below the released 0.11.0.

Release candidate of the three.js r187 upgrade lane, under the npm dist-tag `three-r187`, for threepipe 0.8.0-r187.1: the changes listed under [Unreleased] below. Its peer range is `threepipe >=0.8.0-r187.1`: the image input bakes normal maps with the core's `bakeNormalScaleSign`, which earlier cores do not have.

## [Unreleased]

### Changed

- `download image` on render target textures awaits `RenderManager.exportRenderTarget()`, which is async since threepipe 0.7.0 (three.js r169 made `EXRExporter.parse()` async)
- A normal map set in the UI is baked with threepipe's `bakeNormalScaleSign`, as its own undo step, so exported files show it the same in other glTF viewers

### Fixed

- `download image` on a Float/HalfFloat `DataTexture` always threw `EXRExporter.parse: Unsupported first parameter` (the texture was passed as the second argument)

## [0.11.0] - 2026-12-01

### Added

- `tpImageInputGenerator`: 3D LUT (`.cube`) thumbnail previews — renders a 3-band reference strip (grayscale luminance ramp, desaturated midtone rainbow, saturated rainbow) trilinearly sampled through the LUT voxel grid so distinct LUTs produce visibly distinct thumbnails. Supports `Uint8`/`Float32` voxel data and both `.texture3D` and legacy `.texture` 2D-fallback wrappers.
- `tpImageInputGenerator`: per-input extension override — `params.extensions` now honours `config.extensions` (e.g. `@uiImage('LUT', {extensions: ['.cube']})`) before falling back to the default image extensions list.
- `tpImageInputGenerator`: `.cube`-only slot guard in `setterTex` that rejects non-LUT values via `renderer.alert(...)`. Catches drag-drop, which bypasses the file-picker accept list.
- `tpImageInputGenerator.proxyGetValue`: generic `staticData.textureMap[ret] = cc` registration so non-`Texture` wrappers (e.g. `LUTCubeTextureWrapper`) survive inter-slot drag-drop recovery in `tweakpane-image-plugin@1.1.404+`, which transfers only the source `<img>`'s `src`/`id`.
- Color modes `clean` and `clean-dark` (`TweakpaneUiPlugin.colorMode`): a property-panel look with Inter at 11px, 24px fields on a grey fill, grey labels, sections split by thin lines with a chevron, 14px checkboxes filled with the accent, a thin slider track with a round knob, and outlined buttons.

### Changed

- The dialogs of `viewer.dialog` (alert, confirm, prompt, choose) have the colours of the color mode: the card, the text, the second buttons and the field (the colour of a Tweakpane field), the accent of the clean modes for the main button, and a light or dark scheme. Before, they followed the light or dark mode of the system, also when it was not the mode of the panels. An app that sets its own `--dialog-*` variables sets them on `body` (or with a more specific rule), because the color mode sets them there.
- Uses uiconfig-tweakpane 2.1.0 (was 1.0.1). The buttons with the tag `context-menu` (`UiTags.ContextMenu`: duplicate, delete, center geometry and the other object actions) are in the header of their folder: as buttons while they fit, and the rest in a ⋮ menu; before, they were full-width buttons in the folder body. `folderMenus = false` on the plugin (before the panels render) shows them in the body. The renderer now runs on the `uiconfig.js` of threepipe (0.4) instead of its own copy (0.2.1), so it has the same timing as the other UIs of threepipe: a value is set and `onChange` runs at once (`UiConfigMethods.DefaultDispatchMode`, `immediate`), not after the next frame; a config with `dispatchMode: 'postFrame'` keeps the old timing. `tweakpane` 3.1.10 and `@tweakpane/core` 1.1.9 are the exact versions that the renderer needs.
- The context menu of a panel's ⋮ button (download/upload preset, reset defaults; `CustomContextMenu` of threepipe core) and of the image input use the colours and font of the color mode, and the panel menu opens below the button inside the panel. Before, it was always dark with a monospace font, and it opened past the right edge of the panel.
- The default color mode, when none is stored, is `clean` (`clean-dark` when the system prefers dark), in every app with `TweakpaneUiPlugin`. Before, it was `light` (or `dark`). An app sets another one with `colorMode` (or the constructor argument).
- Use [@threepipe/tweakpane-image-plugin](https://www.npmjs.com/package/@threepipe/tweakpane-image-plugin) 1.1.406 from npm in `devDependencies`, replacing the `tweakpane-image-plugin` 1.1.404 release tarball. A dropped file that is not an image (like `.hdr`, `.cube`) is now passed on as a `File` and loaded by the asset importer, instead of being set as a broken image texture.

### Fixed

- A dropped `File` was ignored when the current value of the image input was a texture whose image has no `src`, like an `.hdr` environment map.
- `TweakpaneUiPlugin`: a new default colour mode reaches people who opened a page before. Every visit kept the colour mode in `localStorage`, also the default, so the old default stayed (for example `blue`, `dark` or `light` in place of `clean`). The default at the time of the write is now kept too (`tpThemeDefault`), and a kept value that was the default follows the default of now; a colour mode that the person picked stays. It is written only when it changes

## [0.10.2] - 2026-11-15

### Fixed

- `TweakpaneUiPlugin` works in sandboxed documents (an opaque origin, like a page served with `CSP: sandbox` without `allow-same-origin`): the panel keeps its light or dark colour mode in `localStorage`, and any read of `localStorage` throws a SecurityError there, so the plugin stopped at startup. The colour mode now falls back to the system setting and is not remembered on such pages

## [0.10.1] - 2025-10-27

### Changed

- Update [uiconfig-tweakpane](https://threepipe.org/) in `devDependencies` to [1.0.1](https://github.com/repalash/threepipe/releases/tag/v1.0.1)

## [0.10.0] - 2025-10-27

### Changed

- Update [uiconfig-tweakpane](https://threepipe.org/) in `devDependencies` to [1.0.0](https://github.com/repalash/threepipe/releases/tag/v1.0.0)

## [0.9.0] - 2025-10-27

### Changed

- Update [threepipe](https://threepipe.org/) in `peerDependencies` to [0.4.0](https://github.com/repalash/threepipe/releases/tag/v0.4.0)

## [0.8.4] - 2025-09-03

### Fixed

- Fix `peerDependency` issue on npm.

## [0.8.3] - 2025-09-01

### Added

- Add `tsconfig.json` to package files.

### Changed

- Move `uiconfig-tweakpane` from `dependencies` to `peerDependencies`.

## [0.8.2] - 2025-09-01

### Changed

- Move `uiconfig-tweakpane` from `peerDependencies` to `dependencies`.

## [0.8.1] - 2025-09-01

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/tweakpane
[0.8.1]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-tweakpane-0.8.1
