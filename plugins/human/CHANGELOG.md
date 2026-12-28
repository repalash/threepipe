# Changelog for @threepipe/plugin-human

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- First version, with `SkinPlugin`: skin as a material extension of `PhysicalMaterial`. The diffuse light on a mesh is drawn into its UV space, blurred there by real distances on the surface (Burley's diffusion profile, for red, green and blue) and read by the material. Two highlight lobes. Works with all the lights, shadows and the environment, skinning and morph targets; the light is drawn again only when it changes, not when the camera moves. Saved in glTF with `WEBGI_materials_skin`
- `SkinPlugin`: `detailMap` (cavity, roughness and share of the wide lobe, strength of the highlight) and `poreHighlight` (steeper relief in the highlight than in the diffuse light); the highlight takes its share from the light that enters the skin; `through`: light of area lights that shines through ears and other thin parts, from the vertex attribute `skinThickness`
- `AreaLightShadowPlugin`: soft shadows for `RectAreaLight` and for ambient light, from many small depth maps per light
- `HairPlugin`: hair drawn strand by strand, coloured by melanin, lit by all lights, with shadows on itself and on the skin. Not saved in glTF yet
- `EyePlugin`: eyeballs with a cornea that bends the view to an iris with depth and relief, a pupil, veins, and a wet highlight. Not saved in glTF yet
- `PortraitCameraPlugin`: exposure, contrast curve, sharpening, grain and the depth of field of a real lens (averaged with `ProgressivePlugin`), in place of `TonemapPlugin`

### Fixed

- Highlights of a `RectAreaLight`: the plugins load the tables that three.js needs for them, without which the light has no highlight on any material
- `SkinPlugin`: the light map is drawn again when the UVs or the index of a mesh change, and when `envMapRotation` changes
