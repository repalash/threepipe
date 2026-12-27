---
prev:
  text: 'Screen Pass Shaders'
  link: './screen-pass'

next: false

description: A shared vocabulary for how a 3D scene or game looks. Seven layers with short codes, from the layout grid to the light and the effects, and well-known games described with them.
---

# Visual Styles

"Make it more vibrant" means something different to everyone. This page gives the parts of a look their names, so a
person, an artist and a coding agent can talk about the same thing.

A look is not one choice. It is seven, and each can change without the others:

| Layer | The question it answers | Codes |
|---|---|---|
| **1. Layout** | How is the world divided? | L1 to L8 |
| **2. View** | Where do we look from? | V1 to V6 |
| **3. Shape** | How true to life are the forms? | S1 to S6 |
| **4. Surface** | What are things made of, and how are they painted? | M1 to M8 |
| **5. Light** | What time and weather is it? | T1 to T8 |
| **6. Light transport** | How does the computer work out the light? | R1 to R6 |
| **7. Grade and effects** | What happens to the picture at the end? | E1 to E9 |

What people call a "style" is a combination of these. Anno 1800 and Manor Lords share their view and their kind of
surface, and still look different, because the shapes and the light are not the same. Name the layer first, then the change: "keep the surface, change the light from T4 to T1".

## 1. Layout

How places, plots and tiles are arranged. It decides how a game is played as much as how it looks.

![Eight ways to lay out a world](../public/images/visual-styles/layouts.svg)

| Code | Name | What it is | Seen in |
|---|---|---|---|
| **L1** | Square grid | Everything snaps to squares. Easy to build and to read, looks man-made | Anno 1800 |
| **L2** | Square grid, isometric | The same squares seen from a corner | Classic city builders |
| **L3** | Hexagon grid | Six equal neighbours, no diagonals. Looks like a board game | Dorfromantik, Civilization VI |
| **L4** | Triangle grid | Rare on its own, often the base of terrain | Terrain meshes |
| **L5** | Organic grid | Four-sided cells of uneven shape. A grid for the computer, a grown town for the eye | [Townscaper](https://boristhebrave.com/docs/sylves/1/articles/tutorials/townscaper.html) |
| **L6** | Radial | Rings and spokes round a centre | Planned cities |
| **L7** | Road-led plots | Roads come first, and plots fit themselves along them, as in real towns | Cities: Skylines, Manor Lords |
| **L8** | Free placement | No grid. Buildings stand and turn anywhere | Tiny Glade |

Two more cut across these: **voxel** worlds are a square grid in three dimensions (Minecraft), and a **map or
diagram** draws any of them in flat vector shapes (see M8).

## 2. View

| Code | Name | What it is |
|---|---|---|
| **V1** | First person | Through the character's eyes |
| **V2** | Third person | Behind the character |
| **V3** | High angle | Looking down at 25 to 60 degrees. The usual view of strategy games and city builders |
| **V4** | Isometric | A high angle with an orthographic camera: far things stay as big as near ones |
| **V5** | Top down | Straight down, like a map |
| **V6** | Diorama | A high angle with a long lens and strong blur in front and behind, so the world looks like a small model. Also called tilt-shift |

A steep view fills the picture with ground, so the ground's colour becomes the picture's colour. A lower view lets the
sky and the horizon in.

## 3. Shape

| Code | Name | What it is |
|---|---|---|
| **S1** | True to life | Real sizes and proportions |
| **S2** | Stylized realism | Real things, tidied up: clearer outlines, slightly thicker parts, less clutter |
| **S3** | Exaggerated | Big roofs, big heads, bent walls, rounded corners. Also called cartoon or storybook |
| **S4** | Low poly | Few, visible, flat faces, by choice |
| **S5** | Retro low poly | Few faces with small blurry or pixelated textures, like the consoles of the 1990s |
| **S6** | Minimal | Plain blocks and clean volumes |

"Stylized" alone covers S2 to S6, so it says very little. Give the code.

## 4. Surface

![One ball with eight kinds of surface](../public/images/visual-styles/surfaces.svg)

| Code | Name | What it is |
|---|---|---|
| **M1** | Flat colour | One colour, no shading |
| **M2** | Toon, or cel shading | Two or three steps of light with hard edges, often with an outline |
| **M3** | Faceted | Each face has its own shade |
| **M4** | Hand-painted | An artist painted the light, the edges and the colour changes into the texture |
| **M5** | Clean PBR | Physically based material with even colour and little wear: new plaster, paint, plastic |
| **M6** | Scanned PBR | Physically based material made from photographs of a real surface, with its stains and grain |
| **M7** | Pixel texture | Visible pixels |
| **M8** | Line | Outlines without fill or with flat fill: blueprint, vector drawing, SVG |

PBR stands for physically based rendering: the material says how rough and how metallic a surface is, and the renderer
works out how it reacts to light.

**Scanned materials pull a scene towards brown and grey.** Real thatch, timber, stone and soil are dull colours. Games
that look fresh with them add pale walls, a few pure accent colours, and a blue sky.

## 5. Light

The same house, with only the light changed:

![The same house in eight kinds of light](../public/images/visual-styles/lights.svg)

| Code | Name | Sun | Shadows | Feels |
|---|---|---|---|---|
| **T1** | Clear midday | Near white, strong | Crisp, blue | Vivid, fresh |
| **T2** | Bright and soft | White, gentle | Very light, slightly violet | Airy, friendly. Also called high-key |
| **T3** | Overcast | None visible | Almost none | Neutral, calm |
| **T4** | Golden hour | Low, yellow-orange | Long, violet | Warm, nostalgic |
| **T5** | Sunset | Very low, orange to red | Long and dark | Dramatic |
| **T6** | Mist | Hidden | None | Quiet, mysterious |
| **T7** | Night | Moon, blue | Dark blue | Lit windows become the focus |
| **T8** | Brown filmic | Yellow | Brown or black | Heavy, old. Often an accident, see below |

Useful words for light:

- **High-key**: most of the picture is bright. **Low-key**: most of it is dark.
- **Contrast**: how far apart the brightest and darkest parts are.
- **Fill**: the light that reaches the shadows, mostly from the sky. Blue fill gives blue shadows, no fill gives black ones.
- **Haze**: distant things fade to a colour. Blue haze looks like clear air, beige haze like dust.

### Why a scene turns brown and dull

Usually several of these at once, so moving the sun alone doesn't fix it:

1. The sun is yellow, and the haze has the sun's colour.
2. The sky light is weak, so shadows go brown or black instead of blue.
3. No sky or water is in view, so no blue balances the browns.
4. Every surface is a middle-dark brown or olive, with nothing pale.
5. The tone curve darkens and shifts the colours (see E1).

## 6. Light transport

How light is worked out. This is what people mean by "ray traced" or "path traced". It decides how *believable* the
light is. It doesn't decide the style: a cartoon can be path traced.

| Code | Name | What it is |
|---|---|---|
| **R1** | Unlit | No light. The texture's colour is shown as it is |
| **R2** | Direct light | The sun and lamps, with shadows. Shaded sides get one even light |
| **R3** | Baked | Bounced light is worked out beforehand and stored. Looks very good, but things and lights can't move much |
| **R4** | Screen space | Bounced light, contact shading and reflections estimated from what is on screen. Live and cheap, but blind to what is out of view |
| **R5** | Hybrid ray tracing | Rays are traced for some parts, such as bounced light or reflections. The rest is drawn as usual |
| **R6** | Path tracing | Nearly all light follows its real paths, with many bounces. The most believable and the most expensive |

**Photoreal** needs S1 shapes, M6 surfaces and R5 or R6 light together. Path tracing a scene of simple shapes gives a
beautifully lit model of simple shapes.

## 7. Grade and effects

What is done to the finished picture. Good for the last tenth of a look, and unable to rescue the rest.

| Code | Name | What it does |
|---|---|---|
| **E1** | Tone curve | Fits the scene's wide range of light into a screen. ACES is contrasty and shifts strong colours. AgX is softer and less saturated. Khronos PBR Neutral stays closest to the material's own colours |
| **E2** | Colour grade | Shifts colours as a whole, often from a lookup table (LUT) |
| **E3** | Bloom | Bright things glow |
| **E4** | Depth of field | Blur in front of and behind the subject |
| **E5** | Ambient occlusion | Darkens corners and contacts. Too much looks dirty |
| **E6** | Outline | Lines round objects |
| **E7** | Grain | Film noise |
| **E8** | Vignette, chromatic aberration | Dark corners, coloured fringes: the faults of a real lens |
| **E9** | Motion blur | Moving things smear |

## Well-known games, described this way

The codes are our reading of each game's public screenshots, except where a source is linked. The links open the store
pages, which have the pictures.

| Game | In words | Codes |
|---|---|---|
| [Tiny Delivery](https://store.steampowered.com/app/3812830) | **Illustrative diorama.** Everyday things under painted-looking light: bright greens, pale paving, violet shadows, strong blur | L8 V6 S2 M4 T1 · E3 E4 |
| [Mirror's Edge](https://store.steampowered.com/app/17410) | **Clean, graphic realism.** A white city, one or two pure colours at a time, hard sun, [bounced light baked in advance](https://www.slideshare.net/slideshow/henrikgdc09-compat/3128065) | L8 V1 S2 M5 T1 R3 · E3 |
| Super Mario 64 and other N64 games | **Retro low poly.** [Few triangles, small blurred textures, colour painted on corners](https://polycount.com/discussion/226167/retro-3d-art-faq-everything-you-need-to-know-to-create-ps1-n64-dreamcast-etc-3d-art), and fog that hides the distance | V2 S5 M3 M7 R1 R2 |
| [Grand Theft Auto V](https://store.steampowered.com/app/3240220) | **Cinematic realism.** A real city, slightly tidied, with a warm film look | L7 V2 S1 M6 T4 · E2 E3 |
| Grand Theft Auto VI | **Photoreal.** [Ray-traced bounced light and reflections, by analysis of its trailers](https://wccftech.com/grand-theft-auto-vi-ray-tracing-global-illumination/), with bright, saturated colour | L7 V2 S1 M6 T1 T4 R5 |
| [Cyberpunk 2077, Overdrive mode](https://www.nvidia.com/en-us/geforce/news/cyberpunk-2077-ray-tracing-overdrive-mode-interview/) | **Path-traced realism** with neon at night | L7 V1 S1 M6 T7 R6 · E3 |
| [Anno 1800](https://store.steampowered.com/app/916440) | **Stylized realism.** Dense, detailed, sunny, blue sea in most views | L1 V3 S2 M6 T1 |
| [Manor Lords](https://store.steampowered.com/app/1363080) | **Naturalistic.** Close to a photo of the countryside, muted | L7 V3 S1 M6 T3 |
| [Cities: Skylines](https://store.steampowered.com/app/255710) | **Simulation look.** Real cities, neutral shapes, a yellow-green tint | L7 V3 S2 M5 T1 · E2 |
| [Tropico 6](https://store.steampowered.com/app/492720) | **Bright holiday.** Pale walls, turquoise water, light violet shadows | V3 S2 M5 T2 |
| [Foundation](https://store.steampowered.com/app/690830) | **Clean cartoon daylight.** Simple, sturdy shapes | L8 V3 S3 M4 T2 |
| [Pioneers of Pagonia](https://store.steampowered.com/app/2155180) | **Storybook.** Oversized roofs, very saturated | V3 S3 M4 T1 |
| [Tiny Glade](https://store.steampowered.com/app/2198150) | **Dreamy storybook.** Soft light, soft haze, flowers | L8 V3 S3 M4 T2 T4 · E4 |
| [Townscaper](https://store.steampowered.com/app/1291340) | **Toy town.** Plain blocks in pastel and primary colours on flat water | L5 V3 S6 M1 T2 |
| [Dorfromantik](https://store.steampowered.com/app/1455840) | **Board game.** Hexagon tiles on a plain coloured table | L3 V3 S4 M1 T2 |

Tiny Delivery and Mirror's Edge look nothing alike, and yet they get their freshness the same way: large pale areas,
a few pure accents, and shadows that are blue or violet, never brown.

## Doing it in threepipe

| Layer | Where to look |
|---|---|
| View | The [camera](./viewer-api), perspective or orthographic. [DepthOfFieldPlugin](../plugin/DepthOfFieldPlugin) for V6 |
| Surface | [Materials](./materials): `PhysicalMaterial` for M5 and M6, `UnlitMaterial` for M1, `flatShading` for M3. The [asset catalog](./asset-catalog) has scanned materials |
| Light | An environment map and its intensity (the sky's fill), a directional light (the sun), `scene.fog` (the haze). [CascadedShadowsPlugin](../plugin/CascadedShadowsPlugin) for large scenes |
| Light transport | [SSGIPlugin](../plugin/SSGIPlugin) and [SSReflectionPlugin](../plugin/SSReflectionPlugin) for R4, [plugin-path-tracing](../package/plugin-path-tracing) for R6 stills |
| Tone curve, grade | [TonemapPlugin](../plugin/TonemapPlugin) (ACES by default, also AgX, Linear, Reinhard, Cineon and Uncharted2), [LUTPlugin](../plugin/LUTPlugin) |
| Effects | [BloomPlugin](../plugin/BloomPlugin), [SSAOPlugin](../plugin/SSAOPlugin), [VignettePlugin](../plugin/VignettePlugin), [FilmicGrainPlugin](../plugin/FilmicGrainPlugin), [ChromaticAberrationPlugin](../plugin/ChromaticAberrationPlugin) |

Not built in yet: a toon material (M2) with outlines on every object, and Khronos PBR Neutral in the `TonemapPlugin`
dropdown.

## Writing down a style

Fill this in before building, and keep it next to the project. When something looks wrong, find the line it breaks.

```md
Style: <a short name>
Reference: <one picture, not five>

Layout:   L7 road-led plots
View:     V3 high angle, about 30 degrees, horizon visible
Shape:    S2 stylized realism
Surface:  M6 scanned, with pale plaster and one accent colour
Light:    T1 clear midday by default, T4 evening, T7 night
Transport: R4 screen space
Effects:  E1 neutral, light E3, no E8

Palette:  3 main colours, 1 accent
Never:    brown shadows, beige haze
```

For a coding agent, give the codes and the reference picture together. The codes say what to change, the picture says
how much.
