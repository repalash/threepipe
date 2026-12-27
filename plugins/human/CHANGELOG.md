# Changelog for @threepipe/plugin-human

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- First version, with `SkinPlugin`: skin as a material extension of `PhysicalMaterial`. The diffuse light on a mesh is drawn into its UV space, blurred there by real distances on the surface (Burley's diffusion profile, for red, green and blue) and read by the material. Two highlight lobes. Works with all the lights, shadows and the environment, skinning and morph targets; the light is drawn again only when it changes, not when the camera moves. Saved in glTF with `WEBGI_materials_skin`
