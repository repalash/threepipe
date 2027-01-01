# Changelog for @threepipe/plugin-packs

All notable changes to this plugin will be documented in this file.

## [Unreleased]

### Added

- First version. `PackPlugin` loads packs (kits, things and looks, a folder with a `pack.json`) by their URL, makes their items at the size of the game (`scale`) and dresses them by the roles of their materials (`setLook`). `parsePack` checks a `pack.json`, `checkPack` builds every item at the limits of its settings and checks what comes out
