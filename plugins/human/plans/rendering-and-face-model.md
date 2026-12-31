# Rendering and face model: what was built and measured

> The first plan of this plugin, with its measurements. The plan for everything is [PLAN.md](../PLAN.md): where the two differ, that one counts.

Detailed human faces in threepipe, for any face: skin, eyes and hair that render well on any head model, an open
parametric head to make heads from, and a tool that turns portraits into a face asset.

- **Phase 1: skin and eyes.** `SkinPlugin` and `EyePlugin`, material extensions for `PhysicalMaterial` on the WebGL
  renderer. They work on any head with UVs: a scan, a game character, a generated head.
- **Phase 2: the head model.** [GNM Head](https://github.com/google/gnm) (Apache-2.0) in threepipe: identity and
  expression controls, one topology and one UV layout for every face.
- **Phase 3: the fitter.** Portraits in, one GLB out: shape, skin maps and expression shapes. Runs offline on a GPU.
- **Phase 4: strand hair.** Needs compute shaders, so it follows the WebGPU renderer.
- **Phase 5: soft tissue** (skin that can be pulled). Optional, decided after phase 4.

Each phase is its own pull requests, and is useful without the ones after it.

**Status:** a still picture of the head of "nobody", drawn with the plugins here from its geometry and maps, is close to the original. The same plugins draw a second person, with expressions and controls, in `examples/human-face`. It is not real time yet. See [Compared with the original](#compared-with-the-original) and [Status of phase 1](#status-of-phase-1).

**The rule that keeps it general: no code for one face.** A fix is made in a map, in the settings of a region (nose,
cheek, lip, ...) or in the shading model, so that every face gets it. A shader branch for one head is not merged.

## Where this comes from

[Nobody](https://github.com/EddizEge/nobody) (MIT, WebGPU) draws one invented man at a quality real-time faces in a
browser rarely have. What its source shows:

- The shading is known work, done carefully: skin colour from melanin and blood, scattering in UV space, two highlight
  lobes with their own normals, pores in real millimetres.
- The likeness is measured: tables of creases, spots and small grids, fitted to portraits. The scripts that measured
  them are not published.
- The last part of the quality is hand-made corrections at fixed places of this man's face, in the shader
  (`src/cizici/yuzey.wgsl`: a highlight for one temple at one age, with 19 traced creases).

The first can be ported. The second needs a fitter (phase 3). The third does not carry over to another face: a shared
topology with regions (phase 2) replaces it.

## Phase 1: skin and eyes

### `SkinPlugin`

A material extension, registered by the plugin, on when `material.userData._skin` is set. Saved in glTF as
`WEBGI_materials_skin`, like `AnisotropyPlugin` and the other material extensions.

| Part | What it does | Reference |
|---|---|---|
| Colour | Either the usual `map`, or a melanin and a blood map (with oxygen as a value) read through a 3D colour table. The table is computed once on the CPU: two-layer Kubelka-Munk over 31 wavelengths | Nobody `src/cizici/renk.ts`; absorption data of [OMLC](https://omlc.org/spectra/hemoglobin/) |
| Scattering | The diffuse light is drawn into the UV space of the mesh, blurred per colour channel in millimetres, and read back in the main render | Burley's diffusion profile as a sum of Gaussians; d'Eon and Luebke, GPU Gems 3, chapter 14 |
| Thin parts | Light through the ears and nostrils, from a thickness map | Same chapter |
| Highlight | Two GGX lobes. The narrow one sees the pores, the wide one a smoother normal | Nobody `yuzey.wgsl` |
| Fine relief | Close up, a 3D cell pattern cut by the surface, in millimetres: it does not stretch where the UVs do | Nobody `src/hucre/kubbe.wgsl` |
| Regions | A region map sets oiliness, pore size, relief and scattering per region. Without one, one setting for the whole material | |
| Fuzz | The soft edge of vellus hair at grazing angles, from three.js's `sheen` | |

**Why the blur is in UV space, not on the screen.** It needs no G-buffer and no split of the forward render into
diffuse and specular targets, it is steady under temporal anti-aliasing, and light can spread around a nose that hides
part of the cheek. The cost: one more draw of the skin per frame, and the mesh needs UVs that do not overlap.

Frame order, per skin mesh:

1. Shadow maps only (`renderWithModes`, `sceneRender: false`), so that this frame's shadows are used.
2. The skin into a half float target, `gl_Position` from the UVs: diffuse light without the albedo, coverage in alpha.
3. The borders of the UV islands are filled, then the blur, separable, scaled by a map of millimetres per texel.
4. The main render reads it instead of its own diffuse light. Specular light stays per pixel.

### `EyePlugin`

For a separate cornea and eyeball, as GNM and most game characters have: refraction of the view ray at the cornea, an
iris with depth, a soft edge between iris and white, the wet line on the lower lid, and the shadow of the lids. One
mesh with a painted iris gets the cornea highlight and refraction from an analytic eyeball.

### Feasibility test (done)

The question was whether a plugin can light skin in UV space, with shadows and environment light, without a change in
the core. It can. A material extension and one extra draw, on released threepipe 0.7.0, with a head scan, a directional
light, an environment and a ball that casts a shadow on the face
([the test page](https://files.threepipe.org/b/threepipe/pr-468/demo/skin-uv/index.html)):

- The head with its diffuse light read from the UV map against normal shading, 8 bit per channel, over the head: median
  difference 0, 95% within 1, 99% within 5. The map was 512 x 512.
- With a blur the edge of the shadow turns soft, as on skin.

What it showed that the plugin has to handle:

- **UVs outside 0 to 1.** The scan's bust repeats its texture there and turned black. Wrap or offset per island, and
  fall back to normal shading where the coverage is 0.
- **Lights and layers.** three.js skips lights and shadow casters that the camera's layers exclude. The UV draw has to
  select the skin mesh without losing them; the test changed the layers for the draw and put them back.
- **Mirrored UVs** (from three.js's shader, the scan has none). Their triangles are back faces in UV space. Drawn double sided, three.js flips the normal, so the
  extension must use the facing of the mesh, not `gl_FrontFacing`. Overlapping mirrored UVs (both halves of a face on
  the same texels) can not hold two different lights: normal shading with a warning.

### Phase 1 steps

1. Measure the UV draw and blur on a GPU, desktop and phone. Set the time budget from the numbers. **Done on a desktop, a phone is open.**
2. `SkinPlugin`: scattering, two lobes, `map` colour. Saving and loading, UI, unit tests. **Done.**
3. Melanin and blood colour, with the table checked against published skin reflectance.
4. Fine relief and regions. Light through thin parts (ears), from a thickness map.
5. `EyePlugin`.
6. Examples `skin-plugin` (done) and `eye-plugin`, docs pages, e2e tests.

No core change is planned. If one turns out to be needed, it is proposed on its own first.

### Status of phase 1

**Speed**, on an Apple M1 Pro (in a virtual machine, Chrome, Metal), 1920 x 1080, the head scan of the example (17,684 triangles), one frame with the GPU's work included. Two runs differ by up to 0.5 ms:

| | 512 map | 1024 map | 2048 map |
|---|---|---|---|
| Without skin | 2.8 ms | 2.8 ms | 2.8 ms |
| Only the camera moves | 2.9 ms | 3.0 ms | 3.0 ms |
| The light, the pose or the material changes | 3.8 ms | 5.5 ms | 12.7 ms |

In a close-up, 512 differs from 2048 by at most 8 of 255 for 99% of the pixels, and 1024 by 5. The default is 1024. Not measured: phones, where 512 is the likely choice.

What changed from the plan above while building it:

- **The light is drawn by a material of its own** (`SkinLightMaterial`), not by the skin material in another mode. Extensions that read screen buffers (ambient occlusion, contact shadows) would read them at the wrong place in UV space. It is drawn with a scene that has only the lights and a stand-in for the mesh, so nothing in the user's scene is changed.
- **It is a pass of the pipeline**, not a listener: the RenderManager's budget of shadow maps holds only inside its render. The shadow maps drawn for it are not drawn again by the main render.
- **It does not depend on the camera**, so it is drawn only when something it depends on changed (`lightState`, `meshState`).
- **Three blurs** (0.5, 1.4 and 4 mm) fit the diffusion profile as well as four, within 5.5% of the light at any distance over 0.3 mm. The weights are fitted for any scatter distance; the default distances are measured skin (Jensen 2001).
- **Samples on another UV island are left out by their distance on the head**, from a map of the position of each texel. That keeps the light of one lip off the other.
- **`realSize`** sets the scale (the longest side of the mesh in mm), as a model can have any unit.

Checked on two models that share no settings: the head scan, and a Rocketbox avatar with a skeleton, morph targets and darker skin.

Known gaps: seams between UV islands get no light from the other side (none seen on these two models); normals and lights changed by other extensions (`CustomBumpMapPlugin`, `CascadedShadowsPlugin`) are not in the light map; one material per mesh.

### Compared with the original

The lab page draws the geometry, maps, strands and lamps of "nobody" with `SkinPlugin`, `HairPlugin`, `EyePlugin`, `AreaLightShadowPlugin` and `PortraitCameraPlugin`, at the camera of a still of the original: [both pictures](https://files.threepipe.org/b/threepipe/pr-468/original-and-threepipe.png), [live](https://files.threepipe.org/b/threepipe/pr-468/lab/index.html).

Mean colour at 12 places on the face and hair, of 255: 8 are within 6 in every channel. The others: the lit cheek (15 too dark), the chin (13 too light), the neck (38 too dark), the ear (12 too little red against green and blue). The ambient light of the scene was fitted to the still (a quarter of the original's number), and so were the wall and the turn of the eyes.

What is missing, most visible first:

1. **Speed.** On an M1 Pro (virtual machine, 1100 x 773), with the GPU waited for in each frame, in the Human Face example: 46 to 48 ms while a light, the head or the face moves, 63 ms while the camera moves, 96 ms for each averaged frame of a still picture (first person; the second one has more hair: 60, 83 and 178 ms). The original runs in real time. While something moves, 10 of the 52 shadow views are drawn at once, about 3.5 ms each, and the others in the next frames; the light on the skin and its shadow lookups take about 15 ms, and in a still picture drawing every strand takes the most.
2. **A seam** down the back of a head without hair: the skin colour of the original's bake differs on the two sides of its UV cut. Its hair hides it.
3. **Ears**: the light that bounces inside the ear. Light that comes through from behind works.
4. **Eyes**: the reflection of the window and the wet edge of the lids.
5. **Hair**: a few white pixels in the beard, and it is too dark under the jaw.
6. The streak on the temple of the original is a lobe placed by hand for this face. It stays out; `detailMap` can paint one.

### Two people

`examples/human-face` shows two heads with the same code. What differs is data: positions, maps, strands, and settings for melanin, eyes and hair.

- **First:** the head of "nobody".
- **Second:** the shape is a sample of GNM (phase 2), carried over to the mesh of the original: GNM was fitted to that mesh (0.84 mm), and its difference between two people was added. The skin maps are the original's bake for age 24. The skin tone is a melanin filter on its colour; the hair on the head is from `growHair()`.
- **Expressions** of both are from GNM, carried over the same way: smile, kiss, frown. The lips are kept closed, because there are no teeth yet. Closing the eyes comes from the original.
- They are morph targets, and the neck is a skeleton of two bones. Hair follows both with `HairPlugin.Follow()`.

### Any number of people

`Face` makes a person from a recipe, and `examples/face-maker` has sliders for it. This is the first part of phase 2, on the mesh of "nobody" in place of GNM's own: its lids, lips and folds are finer.

- **Shape:** the man of the mesh was fitted with GNM's identity numbers (0.73 mm from his face). A person is his mesh, moved by the difference of the numbers. How it is done: `scripts/face-model/README.md`.
- **Sliders:** the most likely change of a face for a measure, from how 2,400 sampled faces vary.
- **Skin:** drawn on the GPU into the maps of three ages (24, 58, 90).
- **Still the same in all faces:** pores and folds of one head, the shape of the ears' inside, the shirt. No teeth, so no open mouth.

### A real person, beside a photo

`examples/face-from-scan` is Abraham Lincoln, from two casts of his face (CC0), seen from where the camera of his photo of 1863 stood. For a face recognition network (dlib: the same person under 0.6) the page is 0.49 from the photo, the 100 numbers alone 0.58, the average head with his hair 0.68, and other prints of the same sitting 0.26 to 0.28. So it is taken for him, and is not as near as a photo. What it still misses: his own skin (spots, pores, the mole), the fold of his lids, and his hair, which is not combed by hand.

What is left for a real person's face is phase 3: photos in, `modes`, a surface and maps out.

## Phase 2: the head model

GNM Head v4, code and weights under Apache-2.0. Read from its data file:

| | |
|---|---|
| Mesh | 17,821 vertices, 17,662 quads: skin (12,410 quads), eyeballs with separate corneas, teeth and gums, tongue |
| Controls | 253 for identity (170 head, 3 eyes, 80 teeth), 383 for expression, 4 joints |
| Regions | Vertex groups for forehead, brows, temples, eye sockets, cheeks, nose, lips, chin, ears and more |
| UVs | One tile per part, not mirrored. A 4096 skin map has 0.12 mm per texel (median; 0.09 to 0.18 for the middle 90%) |
| Not in it | Skin colour, pores, wrinkles, hair |

What this gives: one region map and one set of region settings, made once, fit every GNM face.

- **`GNMHead`**: the model in TypeScript, for the browser and Node.js. Google's
  [XR Blocks sample](https://github.com/google/xrblocks/tree/main/samples/avatar_lab/gnm) (Apache-2.0) has a JavaScript
  port to follow, with fitting to face landmarks.
- **Download size.** The two bases are 136 MB as floats. Stored as int8 and gzipped they are 9.4 MB, with an error
  of at most 0.23 mm in each (measured on 24 random faces and 24 random expressions). Loaded at runtime from a URL a user can set, not
  part of the npm package.
- **Subdivision.** Two steps give about 199,000 skin quads, for displacement of the larger wrinkles. Smaller ones are
  normal maps and the fine relief: 0.12 mm per texel is too coarse for pores close up.
- **Baked heads.** A face exports as a normal GLB with [68 OpenXR](https://github.com/google/gnm/blob/main/gnm/prediction/README.md)
  expression shapes as morph targets, so it loads without GNM.

Limits of the model, from its authors: trained with two gender labels and four broad groups of ancestry. The sliders
and the docs say so, and the test set below is chosen to show where it fails.

## Phase 3: the fitter

An offline tool on a machine with a GPU. In: one or more portraits. Out: a GLB for phases 1 and 2.

1. **Shape and expression:** GNM Prediction (Apache-2.0): 729 landmarks, a mesh regressor, a fitter that solves one
   identity from several photos.
2. **Finer shape:** offsets of the subdivided mesh, solved from the shading.
3. **Removing the light:** albedo and lighting apart. The Marigold lighting model runs in the browser already
   (`examples/marigold-relight`), but is not trained on faces. Whether it is good enough for skin is the first thing to
   test. The license of its weights (OpenRAIL++-M) has use restrictions to pass on.
4. **Skin maps:** melanin and blood from the albedo, by inverting the colour table of phase 1. Creases and spots as
   strokes with a place, direction, size and strength, as Nobody stores them: sharp at any size, small to store.
5. **What no photo shows** (the back of the head, behind the ears) is filled from the region settings and marked in a
   confidence map.

**This is the part with the most risk.** No face colour model was found that is clearly free for commercial use:

| Source | Status |
|---|---|
| [AlbedoMM](https://github.com/waps101/AlbedoMM) | Academic research only |
| [Controllable Biophysical Human Faces](https://arxiv.org/abs/2612.40133) (Meta) | The closest to this plan. No code or weights found |
| [FFHQ-UV](https://github.com/csbhr/FFHQ-UV) | Not for commercial use: the code is MIT, but the photos it is made from (FFHQ) are CC BY-NC-SA |
| XR Blocks `gnm_texture_from_photo.py` | Paints a GNM skin map with a Gemini image model: a second way to compare with |

**Real people.** A face asset of a real person needs that person's consent. The tool says so, and examples use invented
faces or scans with a license that allows it.

## Phase 4: hair

- **Done, in WebGL:** `HairPlugin` draws strands as ribbons (191,639 on the head of "nobody"), too slowly for real time.
- **Strands:** drawn by a compute shader with exact pixel coverage. `feat/webgpu-renderer` does not run pipeline passes
  or material extensions yet, so this starts after it does. References:
  [frostbitten-hair-webgpu](https://github.com/Scthe/frostbitten-hair-webgpu) (MIT) and Nobody `src/kil/`.
- Models that make strands from a photo: the ones found so far do not allow commercial use, or say nothing about it.

`SkinPlugin` and `EyePlugin` need a TSL version for the WebGPU renderer. The maths stays in small functions with a
TypeScript twin for the unit tests, so both versions are checked against the same numbers.

## How it is checked

- **Test heads:** at least 12, over four age groups and the 10 shades of the
  [Monk Skin Tone scale](https://skintone.google/), in three lightings (studio, outdoor HDRI, one hard light). GNM
  gives the shapes; the skin maps come from openly licensed scans first, from the fitter later.
- **Same light:** without blur, the UV path matches normal shading (the numbers of the feasibility test, as an e2e test).
- **Skin colour:** the colour table against published reflectance; the fitter's result against its portrait, in CIEDE2000.
- **Blind comparison** with real photos at the same size and light, for each phase that changes the look. The pass
  mark is set before the first one is run.
- **A new head** that was not used while tuning is added for every release.

## Licenses

Every table, weight and scan that ships is listed in `NOTICE` with its source. Anything for research only stays out,
also from the fitter and the tests.

## Open questions

- Should `SkinPlugin` and `EyePlugin` be in `@threepipe/webgi-plugins`, next to the other material extensions, with only
  GNM and hair here? This plan keeps them together, as they share the regions and the eye geometry.
- Where the fitter lives: it is Python with large models, so probably its own repository.
- The terms of generated portraits as fitting input, for each image service.

## Closer to the original (after the split)

The head of the original, drawn by our plugins, against captures of the original: the same camera, lamps and data. Mean light and contrast (standard deviation / mean, in linear light) of pieces of the picture.

| | Original | Before | Now |
|---|---|---|---|
| Hair at the side, contrast | 0.82 | 0.60 | 0.73 |
| Hair at the side, red / green | 1.34 | 1.21 | 1.36 |
| Hair at the side, light | 0.098 | 0.100 | 0.085 |
| Highlights on the cheek, contrast | 1.01 | 0.77 | 0.99 |
| Highlights on the nose tip, contrast | 1.36 | 1.08 | 1.22 |
| Highlights on the nose tip, light | 0.040 | 0.029 | 0.028 |

What did it, each a setting that works for any head:

- **Tufts.** Strands that grow together share their light and leave dark gaps. Without them hair is even, like felt. Shading alone was not enough: they lean together too, and are drawn a little fewer and wider.
- **Light from the skin under the hair.** Physical hair in grey tones looks green next to skin. The roots get warm light, tips stay neutral.
- **The catchlight.** The original mirrors its lamp in the eye more brightly than nature does. Without it eyes look dead.
- **Lamps with a bright middle** (`SoftboxPlugin`). A second look-up of the lamp cost 22 ms on the skin of a portrait; following the mirrored ray to its place on the lamp costs about 5 and fades more softly.
- **Bounce light** from skin to skin, collected in the UV space together with the shadows.

Together they cost about 6 ms for each moving frame of `human-face` (28 to 34 ms, 1100 x 773, M1 Pro in a virtual machine). `speed.md` has what was done about it.

### Side by side again, close up

Fresh stills of the original against the live page `human-face`, the same cameras and lamps, 58 years: [all five](https://files.threepipe.org/b/threepipe/pr-468/same-man.jpg). At the distance of a portrait they are hard to tell apart. Close up ours lacks, most visible first:

| | Original | Ours | What to do |
|---|---|---|---|
| Fine hair of the face | Grown for each triangle from a seed, only from near and at the edge of the face | None | The same in `HairPlugin`: strands without storage, by distance |
| Eye | Darker iris, shadow of the lid on the ball, wet line on the lower lid, pink and wet inner corner | Too light, no shadow, and the inner corner is a dark lump | Shadow by the distance to the lid; a new shape and shine for the corner |
| Shine | Oily nose and temple with fine bumps | Duller nose, and pores of the cheek sparkle more | A map of oil with a slider; softer relief in the highlight |
| Beard | Dense, with light tips | Thinner and darker | Width and light of short strands from near |
| Hair | Soft and fine, hides the skin | Coarser, single bright strands, more skin shows | Less brightness for white strands, more strands from near |
| Nostrils and ear | Dark and soft inside | A red edge in the nostril, a pale ear | Thickness inside of the nose; bounce light in the ear |

**Done since:** [the same views again](https://files.threepipe.org/b/threepipe/pr-468/same-man-2.jpg).

- Eyes: the shader knows where the lids touch the ball (`eyeLids()`), and makes the shadow, the pink edges, the wet line and the lashes in the reflection from it. New corners.
- Fine hair: `FaceRecipe.fuzz`, about 40,000 strands that `HairSettings.fade` leaves out from further away.
- Oil: `skin.oil` in Face Maker, and new maps for `human-face`.
- Beard wider, hair finer with darker roots, pores that sparkle less.

It did not change the time of a frame at the distance of a portrait (15 ms for `human-face`, 17 for `face-maker`), and costs 1.5 ms close up.

**And after that** ([beside the original](https://files.threepipe.org/b/threepipe/pr-468/same-man-3.jpg)):

- Beard: more than half of its strands are white in the data. They did not show, as the beard shared the settings of the hair of the head, which lies in its own shadow. It has its own mesh and settings now.
- Hair of the head is 1.35 times as wide, and covers the skin at the sides.
- Corner of the eye: the bump lay behind the skin of the new heads, and in front of a deep hole in the old one. `eyeCorner()` measures the valley between the lids, and the tissue fills it.
- Nostrils: close to the original, with a faint red edge left.
- The person of `character-plugin` was saved again.

Still open: the red inside of the ear. Making the ear thinner for the light did nothing: it is light that goes from skin to skin inside of it, which nothing here follows. Relief that is finer than the maps.

Older list, still different, in the order in which it is seen:

1. Oil: the tip of the nose and the forehead are more shiny there, painted by hand for that head. For us: a map of oil for the face model, with a slider.
2. Relief finer than the maps: from very close, the original draws cells and pores in the shader. For us: a detail relief of `SkinPlugin`, in mm on the surface.
3. The corners of the eyes, the wet edge of the lid, and the shadow of the upper lid on the iris.
4. Ears and nostrils, and the edge of the upper lip.

### What still comes from one man, and what is made from numbers now

[The list with pictures](https://files.threepipe.org/p/face-assets/index.html) has every part. Made from numbers since:

| Part | Settings | How |
| --- | --- | --- |
| White of the eye | `eyes.veins`, `yellow`, a seed | `createScleraMap()`, a port of `damar.ts` of "nobody". 25 ms to draw again, about 0.4 s for new veins |
| Pores | `skin.poreSize`, a seed | Cells and pits in space that the skin cuts, 65 % of the fine relief. The rest is his: it runs along the lines of the skin, ours does not yet |
| Fine wrinkles | `skin.wrinkles` | Strength of his |
| Hairline | `hair.line`, `temples`, `crown` | A rule on top of his hairline. It only goes back, not lower |
| Lashes | `eyes.lashes` | His roots, with amount, length and curl |
| Folds | `lines`, eight regions and a seed | See below |
| All of the skin | `Face.setPicture()` | A picture that someone brings. It is not part of the recipe or of a link, a GLB has it |

Still his, in the order of what one sees most:

1. **Colour of the skin.** More pictures of skins, from image models: each one that fits the template is one more to mix. Not tried yet with a real one: only the templates and the guide were put on a face.
2. **Lids:** the fold above the eye (none, low, high) as a shape.
3. **Roughness, strength of the shine, thickness.** `oil` covers most of what one notices.

A pull at a face turns the seed and the sliders of its shape into plain `modes`: the sliders for feminine and ancestry are then hidden.

**Folds of each person** (`face/folds.ts`). Lines from rules alone look drawn, so the measured ones are kept and made personal:

- What the ages of the model do is taken apart. Sagging is what the coarse mesh can follow (the mean over the points that move each vertex). The rest is folds, with a depth of about 0.2 mm (rms).
- The folds are drawn once into a map of 1024 texels in the layout of the skin. A person reads them up to a few mm beside each vertex, and on the other side of the face here and there. A seed gives the places. The maps of the skin move by the same amount, so colour, relief and shape stay together.
- On the forehead and between the brows, 65 % is replaced by lines from rules: how many, how they bend, where they break. There people differ most.
- Eight regions have a strength, for folds and sagging. At eyes, mouth, nose and ears nothing moves, so that lids and lips fit.

Looking the folds up in space instead was slow (0.7 s for a person) and left seams where the mesh is coarse. From the map it takes about 0.02 s.

### What a portrait still needed code for

Another agent matched a portrait with only the published packages. The shape, the lines, the skin and the eyes came from a recipe. The rest was code that reached into private parts of `Face`. That is a list of what was missing:

| What it did | Now |
| --- | --- |
| Changed the mask of the beard, moved and scaled each strand | `beard.moustache`, `chin`, `sides`, `curls`, `grey`, `width`, and `beard.mask`, a picture |
| Teeth from boxes, lips moved apart by hand | `grin` and `open`, with GNM's own teeth, gums and tongue (`mouth.py`). They follow the numbers of the person |
| Brought the skin in by code, after the recipe | `skin.picture`, a URL (also `data:`): one JSON is a whole person. Face Maker saves and loads it so |
| Offsets for 26,000 vertices | `face.surface` did that already, but nobody could know. It is documented now |
| Lines stronger than the sliders go (2.95) | Works: the recipe has no limit, only the sliders have |

Not covered:

- **Colour by hand** on the skin, spot by spot from the view of a photo. A better picture of the skin is the way for that.
- **Clothes and things worn**: any object can be added to `face.neck` or `face.object`.
- **Fitting to a photo.** `fit.py` fits a scan. For a photo it needs landmarks and a camera too. A likeness of a real person needs that person's consent, so it should stay a tool that someone runs for their own picture.
- Expressions from GNM's other parts (one brow, one corner of the mouth): two more could be added in the way of `mouth.py`, at about 3 MB on the GPU each.
