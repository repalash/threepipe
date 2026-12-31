# Changelog for @threepipe/plugin-character-creator

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- `FaceModel` and `Face`: people from numbers. A recipe (seed, age, sex, ancestry, 22 named sliders for the shape, skin, hair, beard, eyes) gives a detailed head with skin, eyes, strands and expressions, live while a slider moves. `randomFace()` makes recipes of people who do not exist, `FaceModel.Blend()` mixes them, `Face.prepare()` works out the next one ahead, so that they show at once, `Face.baked()` saves the head as GLB, and `Face.surface` adds the surface of a scan. The model is loaded from a URL; `scripts/face-model` makes it
- `SculptHead`: a head to sculpt, on the mesh of GNM Head, subdivided twice (`subdivide()`, Catmull-Clark). Three layers stay apart: the person, lines of age from rules (`linesOfAge()`), and clay from brushes. `HeadCage.pull()` finds the most likely person that has one place of the face somewhere else. Example `head-sculpt`. A first version: it has no skin maps, hair or teeth yet
- A model for `FaceModel` on the mesh of GNM Head itself, subdivided twice, with clean lids, lips that stay closed when it smiles, and no lumps of one portrait. The Face Maker uses it. Its surface is GNM's own, without the folds, eye bags and lips of a portrait, which come with age only, and it has all 170 of GNM's numbers for a head
- `FaceRecipe.brows`: `width` and `length`. Brows are grown by rules, no longer the strands of one man
- `Face.Create({scale, strands})`: smaller maps of the skin and fewer, wider hairs, for phones. Models can have maps at half the size for it (`halfSkins`). Decoded maps are freed once they are on the GPU, and at a smaller scale those of other ages too
- Teeth, gums and tongue, and the expressions `grin` and `open`, for models that have them (`scripts/face-model/mouth.py`)
- `beard` of a recipe: a length for moustache, chin and sides, `curls`, `grey`, `width`, and `mask`, a picture of where it grows
- `skin.picture` of a recipe: the URL of a picture of a skin
- `FaceRecipe.lines`: each person has lines and folds of their own (`FoldMaker`), with a strength for each of eight regions
- `Face.setPicture()`: a picture of a skin that someone brings, with fine relief made from it, and `scripts/face-model/templates.py`, which makes the templates
- `FaceModel.pull()`: takes hold of a place of a face, like Smart pull of `SculptHead`. A pull at the limit goes along it and no longer stops
- More of a face comes from numbers: `skin.poreSize` and `wrinkles`, `eyes.veins`, `yellow` and `lashes`, `hair.line`, `temples` and `crown`. Each seed has its own pores and veins
- `FaceRecipe.fuzz`: the fine fair hair of a face, and `skin.oil`: a nose, a forehead and a chin that shine. The eyes know where the lids are
- `FaceSkin`: draws the skin of one person into the maps: melanin, redness, freckles, moles, age spots, blemishes, a shaved beard, between the skins of three ages
- The fine hair of a face is dark on dark skin, also when the hair is dyed. It was blond
- Lids are GNM's own, laid on our eyeball, so each person has theirs; eyes close with GNM's wink. Lashes grow by rules: curved, longer to the outside, in clumps
- `FaceRecipe.top`: a high collar (`funnel`) and leather. `FaceRecipe.jewelry`: an ear cuff that finds the rim of the ear. `brows.mask`: a picture of where brows grow
- `FaceRecipe.eyes`: `white` and `shine`, how bright the white is and the lights in it
- `FaceRecipe.hair.coils`: ringlets, as wide as you want. `scripts/from-pictures`: the shape and the skin of a person from a few pictures
