# Changelog

All notable changes to this package will be documented in this file.

## [Unreleased]

First version, for threepipe 0.8.0-r187.1.

- Render models (`--snapshot`, `--sheet`, `--show` in the terminal) in a studio: ground with soft shadows and reflections, ambient occlusion and bloom, in Chromium, also one that already runs on another machine (`--browser-url`)
- `--renderer webgpu`: a quick render in Node.js, without a browser or a GPU
- `--info`, and conversion to GLB (`-o`)
- Run three.js and threepipe scripts (`-f`, `-e`), with the project's own three.js
