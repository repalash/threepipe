# Changelog for @threepipe/plugin-character-creator

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- `FaceModel` and `Face`: people from numbers. A recipe (seed, age, sex, ancestry, 22 named sliders for the shape, skin, hair, beard, eyes) gives a detailed head with skin, eyes, strands and expressions, live while a slider moves. `randomFace()` makes recipes of people who do not exist, `FaceModel.Blend()` mixes them, `Face.prepare()` works out the next one ahead, so that they show at once, `Face.baked()` saves the head as GLB, and `Face.surface` adds the surface of a scan. The model is loaded from a URL; `scripts/face-model` makes it
- `FaceSkin`: draws the skin of one person into the maps: melanin, redness, freckles, moles, age spots, blemishes, a shaved beard, between the skins of three ages
