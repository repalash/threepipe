# Changelog for @threepipe/plugin-human

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- First version, with `SkinPlugin`: skin as a material extension of `PhysicalMaterial`. The diffuse light on a mesh is drawn into its UV space, blurred there by real distances on the surface (Burley's diffusion profile, for red, green and blue) and read by the material. Two highlight lobes. Works with all the lights, shadows and the environment, skinning and morph targets; the light is drawn again only when it changes, not when the camera moves. Saved in glTF with `WEBGI_materials_skin`
- `SkinPlugin`: `detailMap` (cavity, roughness and share of the wide lobe, strength of the highlight) and `poreHighlight` (steeper relief in the highlight than in the diffuse light); the highlight takes its share from the light that enters the skin; `through`: light of area lights that shines through ears and other thin parts, from the vertex attribute `skinThickness`
- `AreaLightShadowPlugin`: soft shadows for `RectAreaLight` and for ambient light, from many small depth maps per light. They are drawn again only when a light or a caster changes, a few of them in each frame of a still image; hair reads its shadows from a texture with a value for each point of a strand. While something moves it draws fewer of them (`movingViews`)
- `HairPlugin`: hair drawn strand by strand, coloured by melanin, lit by all lights, with shadows on itself and on the skin. While something moves it draws fewer and wider strands (`movingMinWidth`). Also in the shadows of directional, spot and point lights and in the G-buffer. Not saved in glTF yet. `growHair()` grows strands on any mesh, by area, with a hairline (a function, or a vertex attribute with `mask`), a way they are combed, waves and white hair
- `HairPlugin.Follow()`: hair that moves with a mesh that has a skeleton or morph targets, with all its shadows. `HairPlugin.SetPigment()` gives strands another colour
- `FaceModel` and `Face`: people from numbers. A recipe (seed, age, sex, ancestry, 22 named sliders for the shape, skin, hair, beard, eyes) gives a detailed head with skin, eyes, strands and expressions, live while a slider moves. `randomFace()` makes recipes of people who do not exist, `FaceModel.Blend()` mixes them, `Face.prepare()` works out the next one ahead, so that they show at once, `Face.baked()` saves the head as GLB, and `Face.surface` adds the surface of a scan. The model is loaded from a URL; `scripts/face-model` makes it
- `FaceSkin`: draws the skin of one person into the maps: melanin, redness, freckles, moles, age spots, blemishes, a shaved beard, between the skins of three ages
- `growHair()`: long hair that falls and lies on head and shoulders (`lieOn`, `steer`, `volume`), combed hair that follows the skin (`hug`), and wisps (`clump`)
- `EyePlugin`: eyeballs with a cornea that bends the view to an iris with depth and relief, a pupil, veins, and a wet highlight. Saved in glTF with `WEBGI_materials_eye`. `EyePlugin.CreateTissue()` makes the wet skin in the corners of the eye. `createIrisMaps()` makes the maps of an iris of any colour
- `PortraitCameraPlugin`: exposure, contrast curve, sharpening, grain and the depth of field of a real lens (averaged with `ProgressivePlugin`), in place of `TonemapPlugin`

### Fixed

- `SkinPlugin`: a `detailMap` that was loaded from a URL is there again after a glTF is saved and loaded
- `SkinPlugin`: the light map is drawn again when the UVs or the index of a mesh change, and when `envMapRotation` changes
