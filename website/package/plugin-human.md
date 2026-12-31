---
prev:
  text: '@threepipe/plugin-materialx'
  link: './plugin-materialx'

next:
  text: '@threepipe/plugin-character'
  link: './plugin-character'

aside: false
---

# @threepipe/plugin-human

Draws realistic people: skin, hair and eyes, on any head or body model.

| Plugin | | Example |
|---|---|---|
| [SkinPlugin](#skinplugin) | Light that spreads in the skin, two highlight lobes | [Skin](https://threepipe.org/examples/#skin-plugin/) |
| [HairPlugin](#hairplugin) | Hair, strand by strand, and `growHair()` to grow it on a mesh | [Hair](https://threepipe.org/examples/#hair-plugin/) |
| [EyePlugin](#eyeplugin) | Eyes with a cornea and an iris behind it, and `createIrisMaps()` | [Eyes](https://threepipe.org/examples/#eye-plugin/) |

What goes well with it:

- [@threepipe/plugin-character](./plugin-character) loads people from a GLB and moves their face and eyes.
- [@threepipe/plugin-character-creator](./plugin-character-creator) makes the people: with sliders, at random or from a scan.
- [@threepipe/webgi-plugins](./webgi-plugins#portrait-studio) has the soft shadows of area lights and the camera of the portraits. All three together: [Human Face](https://threepipe.org/examples/#human-face/).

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
| `bounce` | `1` | Light that goes from skin to skin: warm light under the chin, beside the nose and in the ears, in place of black. `0`: none. It needs `scatter` |
| `uvChannel` | `0` | The UV set to map the light in |

Of the plugin: `mapSize` (1024), the width of the light map of each mesh, and `alwaysUpdate`.

### How it works

The diffuse light on each skin mesh is drawn into its UV space, with the lights, shadows and the environment of the scene. It is blurred there at 0.5, 1.4 and 4 mm, by distances on the surface, and the material mixes the blurs for each colour. The highlight is drawn as usual, with two lobes.

Light that goes from skin to skin is collected in the UV space too: each place looks at a few others in each frame, for some frames after a change, and keeps the average. How much of its view is skin comes from `AreaLightShadowPlugin`, when the viewer has it.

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

For short hair and beards, `tufts: 0.7` lets strands lean together in small tufts. Hair without them looks like fur or felt. `gatherTufts(strands, 0.7)` does it to strands from another program. The size of a tuft follows from the length and the radius of the strands.

Strands from another program work too: `CreateHair({points, counts, radius, taper, pigment, triangles})`. `triangles`, the triangle under each strand, is only needed to follow a mesh. `pigment` has two numbers for each strand: eumelanin (0.2 blond, 1.3 brown, 6 black) and pheomelanin (red).

Settings, in `material.userData._hair` and in the UI of the material: `roughness`, `scatter` (light that goes from strand to strand), `specular`, `depth` (how dark the roots are), `tufts` (0 to 1: how much strands that grow together shine as one, with dark gaps between them), `underColor` (what the hair grows on, by default skin: its light warms the roots), `width`, `minWidth` and `movingMinWidth` (pixels: strands thinner than this are drawn fewer and wider). `fade` (px) is for the fine hair of a face: thinner strands are not drawn at all, so it costs nothing from further away.

Strands are thinner than a pixel, so a single frame has noise, which `ProgressivePlugin` averages in a still image. While something moves, use `msaa: true` in the viewer and `TemporalAAPlugin` with `pass.sharpHistory = true` (`@threepipe/webgi-plugins`): white hair flickers half as much with it. Hair is saved in glTF files, every strand, with the `WEBGI_hair_strands` extension. `HairPlugin.GetStrands(hair)` gives the strands back, to change them.

## EyePlugin

```typescript
import {EyePlugin, IRIS_COLORS} from '@threepipe/plugin-human'

const eye = EyePlugin.CreateEye(0.0116, {iris: {...IRIS_COLORS.blue, seed: 3}, pupil: 1.6})
head.add(eye)
eye.lookAt(viewer.scene.mainCamera.position) // it looks along its +z
```

Lids are wider than the eyeball. `EyePlugin.CreateTissue(0.0116, nose)` makes the pink skin that is seen in the corners: put it at the same place, but do not turn it with the eye. `nose` is the side of the nose along x, -1 or 1.

The radius is that of the white, in the unit of the scene. Settings, in `material.userData._eye`: `pupil` (mm), `irisColor`, `scleraColor`, `limbus` (the dark ring), `limbusWidth`, `relief`, `catchlight` (strength of the mirrored lights: 1 as in nature, 3 by default, like with the small extra light of a photographer), `iris` (what the maps of the iris are made from: a file then has only these numbers), or the textures `irisMap` and `irisHeightMap` themselves, and `scleraMap`. They are saved in glTF files with the `WEBGI_materials_eye` extension.

`createIrisMaps()` and `createScleraMap({veins, yellow, seed})` make the iris and the white with its veins. With `iris` and `sclera` in the settings a saved file has only those numbers.

Tell an eye where the lids of its head are, and it sits in the face: a soft shadow under the upper lid, pink skin at the edges, a wet line on the lower lid, and lashes in what it mirrors.

```typescript
eye.material.userData._eye.lids = eyeLids(position, index, [x, y, z], 0.0116) // vertices of the head, and the middle of the eyeball there
```

The corner at the nose is as deep as the head happens to be made. `EyePlugin.FitTissue(tissue, nose, eyeCorner(position, index, center, nose))` fills it with wet tissue that stays behind the lids. `tissue` is from `EyePlugin.CreateTissue()`, `nose` is 1 or -1: where the nose is along x.
