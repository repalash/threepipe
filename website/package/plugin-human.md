---
prev:
  text: '@threepipe/plugin-materialx'
  link: './plugin-materialx'

next:
  text: '@threepipe/rapier'
  link: './rapier'

aside: false
---

# @threepipe/plugin-human

Realistic human faces and hair, on any head or body model. [Face Maker](https://threepipe.org/examples/#face-maker/) makes new people with sliders, and [Human Face](https://threepipe.org/examples/#human-face/) shows two:

| Plugin | | Example |
|---|---|---|
| [Face](#face) | A whole person from numbers: shape, skin, eyes, hair, expressions | [Face Maker](https://threepipe.org/examples/#face-maker/) |
| [SkinPlugin](#skinplugin) | Light that spreads in the skin, two highlight lobes | [Skin](https://threepipe.org/examples/#skin-plugin/) |
| [HairPlugin](#hairplugin) | Hair, strand by strand, and `growHair()` to grow it on a mesh | [Hair](https://threepipe.org/examples/#hair-plugin/) |
| [EyePlugin](#eyeplugin) | Eyes with a cornea and an iris behind it, and `createIrisMaps()` | [Eyes](https://threepipe.org/examples/#eye-plugin/) |
| [AreaLightShadowPlugin](#arealightshadowplugin) | Soft shadows of `RectAreaLight` and ambient occlusion | [Area light shadows](https://threepipe.org/examples/#area-light-shadow-plugin/) |
| [PortraitCameraPlugin](#portraitcameraplugin) | Curve, sharpness, grain and depth of field of a camera | the same |

## Face

Makes people who do not exist. Everything about them is one plain object, the recipe.

```typescript
import {ProgressivePlugin, ThreeViewer} from 'threepipe'
import {AreaLightShadowPlugin, EyePlugin, Face, FaceModel, HairPlugin, randomFace, SkinPlugin} from '@threepipe/plugin-human'

const viewer = new ThreeViewer({canvas, msaa: true, rgbm: false, plugins: [new ProgressivePlugin(64), AreaLightShadowPlugin, HairPlugin, EyePlugin, SkinPlugin]})

const model = await FaceModel.Load('https://files.threepipe.org/a/658327264a497faf/')
const face = await Face.Create(model, viewer.renderManager.webglRenderer, randomFace(7))
viewer.scene.addObject(face.object)

face.setExpression({smile: 0.6})
face.turn(20)
await face.set({...face.recipe, age: 60}) // only what differs is made again
```

What goes into a recipe. All of it is optional:

| | |
|---|---|
| `seed`, `feminine`, `ancestry`, `variety` | Which person: a random one of a group, and how far from its average |
| `age` | 24 to 90 |
| `shape` | Named sliders, like `{noseWidth: 1.5, jawWidth: -1}`. 1 is how much people differ in it. `model.sliders` lists them |
| `modes` | The numbers of a person, in place of a seed: from `face.modes`, `FaceModel.Blend([a, b])` or a fit |
| `neck` | Width, 0 slim to 1 |
| `skin` | `melanin`, `blood`, `unevenness`, `freckles`, `moles`, `spots`, `blemishes`, `clear`, `lips`, `shaved`, `shine`, `pores`, `scatter`, and a `seed` for the places |
| `eyes` | `color`, `pupil`, `open` |
| `hair`, `brows`, `beard` | `amount`, `length` and `sides` (mm), `curls`, `color`, `grey`, `comb`, `volume`, `shine`, `style` (`full`, `goatee`, `curtain`) |

- **Random people:** `randomFace(seed, {age: 40})` chooses skin, hair and eyes that go together, and keeps what you give it.
- **How real is it:** `FaceModel.Unusual(face.modes)` is about 0.7 to 1.3 for most people. Sliders far out make it grow.
- **While a slider moves:** `face.set(recipe, true)` changes the shape at once and leaves out what takes longer. Call it without `true` at the end.
- **The next person:** `face.prepare(recipe)` works a person out ahead, a few ms at a time while the page goes on. `face.set()` with the same recipe then only has to show them. The [Face Maker](https://threepipe.org/examples/#face-maker/) does it for its button "New person".
- **Save:** the recipe is JSON. `face.baked(o => viewer.export(o, {exportExt: 'glb'}))` gives a GLB of the head with its maps and expressions, without the strands of hair.
- **Without graphics:** `FaceModel` works in Node.js too: `model.shape(model.identity({seed: 7}), 40)` gives the vertices.

### From a scan

[Face from a Scan](https://threepipe.org/examples/#face-from-scan/) rebuilds Abraham Lincoln from casts of his face, next to a photo of him. A scan gives two things: the numbers of the person (`modes`), and what the numbers can't say, how much further each vertex goes to reach the real surface.

```typescript
face.surface = offsets // a Float32Array with x, y and z for each vertex of the model
await face.set({...recipe, modes, age: 24, skin: {age: 55}}) // the folds are in the surface, the age of the skin is its own
```

The fit runs offline: [scripts/face-model/lincoln](https://github.com/repalash/threepipe/tree/master/plugins/human/scripts/face-model/lincoln). There is no fit from photos alone yet.

Limits: ages below 24, teeth, and hair tied back are not there yet. All faces share the pores and folds of one head, mirrored in places and mixed over three ages. The groups of sex and ancestry are those of [GNM](https://github.com/google/gnm), which has two and four: they are averages and do not describe a person.

## SkinPlugin

`SkinPlugin` adds a material extension to `PhysicalMaterial`:

- **Subsurface scattering**: light that enters the skin spreads in it, red the farthest, and leaves somewhere else. The edges of shadows turn soft and red, and fine relief gets a gentle look.
- **Two highlight lobes**: a narrow one that the pores break up, and a wide, smoother one.

[Example](https://threepipe.org/examples/#skin-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/plugins/human/src/skin/SkinPlugin.ts) &mdash;
[API Reference](https://threepipe.org/plugins/human/docs/classes/SkinPlugin.html)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-human.svg)](https://www.npmjs.com/package/@threepipe/plugin-human)

```bash
npm install @threepipe/plugin-human
```

<iframe src="https://threepipe.org/examples/skin-plugin/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe Skin Plugin Example"></iframe>

```typescript
import {ThreeViewer} from 'threepipe'
import {SkinPlugin} from '@threepipe/plugin-human'

const viewer = new ThreeViewer({canvas, plugins: [SkinPlugin]})

const head = await viewer.load('https://example.com/head.glb')
head.traverse(o => {
    if (o.isMesh && o.material.name === 'skin') SkinPlugin.EnableSkin(o.material, {realSize: 300})
})
```

### Settings

Of a material, in `material.userData._skin` and in its UI. Call `material.setDirty()` after a change. They are saved in glTF files with the `WEBGI_materials_skin` extension.

| Setting | Default | |
|---|---|---|
| `scatter` | `1` | Multiplies the scatter distance. `0`: no scattering |
| `scatterDistance` | `[1.044, 0.39, 0.186]` | How far light spreads for red, green and blue, in mm (the scatter distance of Burley's diffusion profile). The default is measured skin (Jensen 2001) |
| `realSize` | `0` | Longest side of the mesh in real life, in mm. Set it when the scattering looks too strong or too weak: a model can have any scale. `0` takes the units of the scene as metres when that gives between 10 cm and 3 m, and 300 mm (a head with its neck) for other sizes |
| `wideShare` | `0.5` | Share of the wide highlight lobe |
| `wideRoughness` | `0.2` | Roughness of the wide lobe, added to the roughness of the material |
| `wideSmooth` | `0.7` | How much of the normal map the wide lobe does not see |
| `poreHighlight` | `1` | How much steeper the normal map is in the narrow highlight |
| `detailMap` | | Linear texture. r: cavity, g: roughness of the wide lobe, b: its share, a: strength of the highlight (0.5: that of the material) |
| `through` | `1` | Light of rect area lights that shines through ears. Needs the thickness of the skin at each vertex, in the unit of the geometry, in the attribute `skinThickness` |
| `uvChannel` | `0` | The UV set to map the light in |

Of the plugin: `mapSize` (1024), the width of the light map of each mesh, and `alwaysUpdate`.

### How it works

The diffuse light on each skin mesh is drawn into its UV space, with the lights, shadows and the environment of the scene. It is blurred there at 0.5, 1.4 and 4 mm, by distances on the surface, and the material mixes the blurs for each colour. The highlight is drawn as usual, with two lobes.

The light map does not depend on the camera. It is drawn again when a light, the pose, a shadow or the material changes, so a camera that moves around a still head adds almost nothing. On an Apple M1 Pro (in a virtual machine, 1920 x 1080, a head of 17,684 triangles):

| | Frame |
|---|---|
| Without skin | 2.8 ms |
| Only the camera moves | 3.0 ms |
| The light changes, `mapSize` 512 | 3.8 ms |
| The light changes, `mapSize` 1024 | 5.5 ms |
| The light changes, `mapSize` 2048 | 12.7 ms |

### Limits

- **UVs must not overlap.** Two parts of the face on the same place of the texture (a mirrored half) can't have two lights. The mesh then gets the normal diffuse light, with a warning in the console that says which other UV set would work.
- Each skin mesh has a light map of its own (28 MB at 1024). Instanced and batched meshes get no scattering.
- A mesh with more than one material gets no scattering.
- Light does not go through thin parts yet (ears against the light).
- Changes that other material extensions make to the normal or the lights (like `CustomBumpMapPlugin` or `CascadedShadowsPlugin`) are not in the light map.

## HairPlugin

Each strand is a line of points, drawn as a ribbon that faces the camera, with the exact share of each pixel that it covers. The colour is melanin.

```typescript
import {ProgressivePlugin, ThreeViewer} from 'threepipe'
import {growHair, HairPlugin} from '@threepipe/plugin-human'

const viewer = new ThreeViewer({canvas, plugins: [new ProgressivePlugin(64), HairPlugin]})

// in the unit of the geometry, here metres
const strands = growHair(head.geometry, {
    count: 100000, length: 0.04, radius: 0.00003,
    where: (position, normal) => position.y > 0.1 ? 1 : 0,
    comb: new Vector3(0, 0, -1), curl: 0.05, pigment: [1.3, 0.1], grey: 0.1,
})
head.add(HairPlugin.CreateHair(strands))
```

On a mesh with a skeleton or morph targets, let the hair follow it. The hair becomes a child of the mesh, and each strand moves and turns with the triangle it grows on, with all its shadows:

```typescript
const hair = HairPlugin.CreateHair(strands)
HairPlugin.Follow(hair, head) // instead of head.add(hair)
```

`mask` in `growHair()` names a vertex attribute (0 to 1) that says where hair grows, like a painted hairline. `HairPlugin.SetPigment(hair, strand => [1.3, 0.1])` gives the strands another colour.

For combed hair, `hug` is how far it stands off the skin that it follows. For long hair, give the spheres it lies on: `lieOn: [skull, neck, shoulder]`. It falls, `volume` is how thick it lies, `steer` can move its points out of the face, and `clump` draws strands together in wisps.

Strands from another program work too: `CreateHair({points, counts, radius, taper, pigment, triangles})`. `triangles`, the triangle under each strand, is only needed to follow a mesh. `pigment` has two numbers for each strand: eumelanin (0.2 blond, 1.3 brown, 6 black) and pheomelanin (red).

Settings, in `material.userData._hair` and in the UI of the material: `roughness`, `scatter` (light that goes from strand to strand), `specular`, `depth` (how dark the roots are), `width`, `minWidth` and `movingMinWidth` (pixels: strands thinner than this are drawn fewer and wider).

Strands are thinner than a pixel, so a single frame has noise, which `ProgressivePlugin` averages in a still image. Use `msaa: true` in the viewer: it smooths the strands while something moves. Hair is not saved in glTF yet.

## EyePlugin

```typescript
import {createIrisMaps, EyePlugin, IRIS_COLORS} from '@threepipe/plugin-human'

const eye = EyePlugin.CreateEye(0.0116, {...createIrisMaps({...IRIS_COLORS.blue, seed: 3}), pupil: 1.6})
head.add(eye)
eye.lookAt(viewer.scene.mainCamera.position) // it looks along its +z
```

Lids are wider than the eyeball. `EyePlugin.CreateTissue(0.0116, nose)` makes the pink skin that is seen in the corners: put it at the same place, but do not turn it with the eye. `nose` is the side of the nose along x, -1 or 1.

The radius is that of the white, in the unit of the scene. Settings, in `material.userData._eye`: `pupil` (mm), `irisColor`, `scleraColor`, `limbus` (the dark ring), `limbusWidth`, `relief`, and the textures `irisMap`, `irisHeightMap` and `scleraMap`. They are saved in glTF files with the `WEBGI_materials_eye` extension.

## AreaLightShadowPlugin

three.js draws `RectAreaLight` without shadows. This plugin draws the depth of the scene from many points on each light, so the shadow is as soft as the light is large. The ambient light and the environment get occlusion the same way.

```typescript
import {ProgressivePlugin, RectAreaLight2, ThreeViewer} from 'threepipe'
import {AreaLightShadowPlugin} from '@threepipe/plugin-human'

const viewer = new ThreeViewer({canvas, plugins: [new ProgressivePlugin(64), AreaLightShadowPlugin]})
```

Meshes cast with `castShadow` and receive with `receiveShadow`. `views` (12) and `ambientViews` (16) are the points on each light and the directions of the ambient light, `perPixel` (4) how many of them a pixel looks up in a frame, `size` (4096) the width of the depth texture, and `bounds` the part of the scene that needs shadows. All views are drawn again when a light or a caster moves, a few per frame in a still image, and none when only the camera moves. With `ProgressivePlugin` only `movingViews` (2) of each light are drawn at once when something moves, and the others in the frames after it.

## PortraitCameraPlugin

Exposure, a contrast curve that keeps the colour of skin, sharpness and grain, in place of `TonemapPlugin` (`tonemap: false` in the viewer options). With an `aperture` (the radius of the opening of the lens, in the unit of the scene) it has the depth of field of a real lens, averaged with `ProgressivePlugin` while the picture is still. `focus` is the sharp distance, by default the target of the camera.
