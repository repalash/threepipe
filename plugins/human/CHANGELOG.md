# Changelog for @threepipe/plugin-human

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- First version, with `SkinPlugin`: skin as a material extension of `PhysicalMaterial`. The diffuse light on a mesh is drawn into its UV space, blurred there by real distances on the surface (Burley's diffusion profile, for red, green and blue) and read by the material. Two highlight lobes. Works with all the lights, shadows and the environment, skinning and morph targets; the light is drawn again only when it changes, not when the camera moves. Saved in glTF with `WEBGI_materials_skin`
- `SkinPlugin`: `detailMap` (cavity, roughness and share of the wide lobe, strength of the highlight) and `poreHighlight` (steeper relief in the highlight than in the diffuse light); the highlight takes its share from the light that enters the skin; `through`: light of area lights that shines through ears and other thin parts, from the vertex attribute `skinThickness`
- `HairPlugin`: hair drawn strand by strand, coloured by melanin, lit by all lights, with shadows on itself and on the skin. While something moves it draws fewer and wider strands (`movingMinWidth`). Also in the shadows of directional, spot and point lights and in the G-buffer. `growHair()` grows strands on any mesh, by area, with a hairline (a function, or a vertex attribute with `mask`), a way they are combed, waves and white hair
- `HairPlugin.Follow()`: hair that moves with a mesh that has a skeleton or morph targets, with all its shadows. `HairPlugin.SetPigment()` gives strands another colour
- `growHair()`: long hair that falls and lies on head and shoulders (`lieOn`, `steer`, `volume`), combed hair that follows the skin (`hug`), and wisps (`clump`)
- `EyePlugin`: eyeballs with a cornea that bends the view to an iris with depth and relief, a pupil, veins, and a wet highlight. Saved in glTF with `WEBGI_materials_eye`. `EyePlugin.CreateTissue()` makes the wet skin in the corners of the eye. `createIrisMaps()` makes the maps of an iris of any colour

- `HairPlugin`: strands are saved in glTF files with `WEBGI_hair_strands`, in about a fifth of the bytes of their numbers, and follow their mesh again after loading. `HairPlugin.GetStrands()` gives the strands of a hair object back; `packHair()` and `unpackHair()` for other files
- `EyePlugin`: `iris` in the settings of an eye, what the maps of its iris are made from. A file has only these numbers
- `SkinPlugin`: `bounce`, light that goes from skin to skin
- `HairPlugin`: `tufts` and `underColor`. Strands that grow together catch the light together, with dark gaps between them, and light from the skin warms the roots. `growHair({tufts})` and `gatherTufts()` let short hair lean together
- `EyePlugin`: `catchlight`, the strength of the lights that the wet eye mirrors
- `growHair({edge})`: hair begins with short and fine strands where only few grow, like at a hairline
- `eyeCorner()` and `EyePlugin.FitTissue()`: wet tissue that fills the corner of the eye at the nose, for the shape of each head
- `createScleraMap()`: the white of an eye with veins that grow from a seed, and `sclera` in the settings of an eye, so that a file has only its numbers
- `EyePlugin`: `lids` in the settings of an eye, from `eyeLids()`: where the lids of a head touch it. They throw a soft shadow, the white is pink beside them, the lower one has a wet line, and lashes cut into what the eye mirrors
- `HairPlugin`: `fade`, for hair so fine that one sees it only from near
- Textures in the settings of skin and eyes are images of the glTF file, not text in its JSON

### Changed

- `EyePlugin.CreateTissue()`: the corners of an eye go on from the white, with a smooth small bump
- `HairPlugin`: light between strands has the colour of real hair. Brown and black hair looked orange
- `growHair({grey})`: white strands are a little darker and warmer
- `HairPlugin`: what is the same for all lights is worked out once for each pixel, and while something moves (with MSAA) the shader has no `discard`. The picture is the same

### Fixed

- `HairPlugin`: stubble that is smaller than a pixel made lone white dots
- `HairPlugin`: a strand that stands for others, far away or while something moves, has the average colour of the hair. Grey hair was coarse white and dark dots
- `SkinPlugin`: a `detailMap` that was loaded from a URL is there again after a glTF is saved and loaded
- `SkinPlugin`: the light map is drawn again when the UVs or the index of a mesh change, and when `envMapRotation` changes
- `growHair({coils})`: ringlets, where the strands of a lock share one spring. Tufts gather only neighbours: some hairs leaned to the other side of the head
