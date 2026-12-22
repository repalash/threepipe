# Changelog for @threepipe/plugin-env-map

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- First version. `CompactEnvMapLoadPlugin`: an EXR whose URL has `?ijhdr=<bytes>` loads from the compact copy in its header, 25 to 500 kB for most 2k maps. `GGXEnvMapPlugin`: physical materials are lit by a GGX-filtered cube map (a port of three.js r188's PMREMGenerator), closer to the exact result than the blurs of three.js r168

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/env-map
