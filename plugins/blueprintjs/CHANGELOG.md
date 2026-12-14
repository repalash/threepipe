# Changelog for @threepipe/plugin-blueprintjs

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.7.0] - 2026-12-01

### Changed

- With uiconfig-blueprint `0.1.0-dev.19`, the buttons with the tag `context-menu` (`UiTags.ContextMenu`: duplicate, delete, center geometry and the other object actions) are in the header of their folder: as buttons while they fit, and the rest in the ⋯ menu; before, all of them were in the ⋯ menu. A `context-menu` button that also has the tag `inline` stays in the folder body, and the menu uses the text size of the panel.

### Fixed

- Update [uiconfig-blueprint](https://www.npmjs.com/package/uiconfig-blueprint) in `devDependencies` and `peerDependencies` to `0.1.0-dev.19` (was `0.1.0-dev.12`). The UI panel now renders in sandboxed documents (an opaque origin, like a page in an `<iframe sandbox>` or served with `CSP: sandbox`), where any access to `localStorage` throws. Before, the panel stopped with a `SecurityError` on such pages. The dark mode and the theme then use the defaults, and a choice lasts until reload.

## [0.6.0] - 2025-10-27

### Fixed

- Update [threepipe](https://threepipe.org/) in `peerDependencies` to [0.4.0](https://github.com/repalash/threepipe/releases/tag/v0.4.0)

## [0.5.4] - 2025-09-03

### Fixed

- Fix `peerDependency` issue on npm.

## [0.5.3] - 2025-09-01

### Added

- Add `tsconfig.json` to package files.

### Changed

- Make `uiconfig-blueprintjs` non-optional peerDependency.

## [0.5.2] - 2025-09-01

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/blueprintjs
[0.5.4]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-blueprintjs-0.5.4
[0.5.3]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-blueprintjs-0.5.3
[0.5.2]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-blueprintjs-0.5.2
