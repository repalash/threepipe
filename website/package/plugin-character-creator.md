---
prev:
  text: '@threepipe/plugin-character'
  link: './plugin-character'

next:
  text: '@threepipe/rapier'
  link: './rapier'

aside: false
---

# @threepipe/plugin-character-creator

Makes people who do not exist, or who do, from a scan. [Face Maker](https://threepipe.org/examples/#face-maker/) is built with it.

[Example](https://threepipe.org/examples/#face-maker/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/plugins/character-creator/src/face/Face.ts) &mdash;
[API Reference](https://threepipe.org/plugins/character-creator/docs/classes/Face.html)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-character-creator.svg)](https://www.npmjs.com/package/@threepipe/plugin-character-creator)

```bash
npm install @threepipe/plugin-character-creator @threepipe/plugin-character @threepipe/plugin-human
```

[@threepipe/plugin-human](./plugin-human) draws the people. A page that only shows one does not need this package.

## Face

Makes people who do not exist. Everything about them is one plain object, the recipe.

```typescript
import {ProgressivePlugin, ThreeViewer} from 'threepipe'
import {EyePlugin, HairPlugin, SkinPlugin} from '@threepipe/plugin-human'
import {Face, FaceModel, randomFace} from '@threepipe/plugin-character-creator'
import {AreaLightShadowPlugin} from '@threepipe/webgi-plugins'

const viewer = new ThreeViewer({canvas, msaa: true, rgbm: false, plugins: [new ProgressivePlugin(64), AreaLightShadowPlugin, HairPlugin, EyePlugin, SkinPlugin]})

const model = await FaceModel.Load('https://files.threepipe.org/a/a8b0aa7fa8ac942d/')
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
| `skin` | `melanin`, `blood`, `unevenness`, `freckles`, `moles`, `spots`, `blemishes`, `clear`, `lips`, `shaved`, `poreSize`, `wrinkles`, `oil` (nose, forehead, chin), `shine`, `pores`, `scatter`, and a `seed` for the places |
| `eyes` | `color`, `pupil`, `open`, `veins`, `yellow` and `white` (how bright the white is), `shine`, `lashes` (`amount`, `length`, `curl`) |
| `hair`, `beard` | `amount`, `length` and `sides` (mm), `curls`, `coils` (ringlets, mm wide; `hair` only), `color`, `grey`, `comb`, `volume`, `line`, `temples`, `crown` (where it goes back), `shine`, `style` (`full`, `goatee`, `curtain`) |
| `beard` | Also `moustache`, `chin` and `sides` (length of each area, as a share of `length`, 0 for none), `curls`, `grey`, `width`, `mask` |
| `lines` | Folds of age: `forehead`, `frown`, `crowsFeet`, `eyeBags`, `smileFolds`, `mouthCorners`, `neck`, `hollows`. 1 is usual for the age, 0 none, 1.5 strong. A `seed` for other lines. `null`: those of the head that the model was made from |
| `fuzz` | The fine fair hair all over a face, 1 is normal. It is drawn only from near |
| `brows` | `amount`, `width` (0.6 narrow, 1.5 bushy), `length` (mm), `color`, `mask` (a picture of where they grow) |
| `top` | `style` (`crew`: a round neck, `funnel`: a high collar), `material` (`cotton`, `leather`), `color` |
| `jewelry` | `cuff` (an ear cuff: `left`, `right`, `both`), `metal` (`silver`, `gold`, `rose`, `black` or a colour) |

- **Random people:** `randomFace(seed, {age: 40})` chooses skin, hair and eyes that go together, and keeps what you give it.
- **How real is it:** `FaceModel.Unusual(face.modes)` is about 0.7 to 1.3 for most people. Sliders far out make it grow.
- **While a slider moves:** `face.set(recipe, true)` changes the shape at once and leaves out what takes longer. Call it without `true` at the end.
- **The next person:** `face.prepare(recipe)` works a person out ahead, a few ms at a time while the page goes on. `face.set()` with the same recipe then only has to show them. The [Face Maker](https://threepipe.org/examples/#face-maker/) does it for its button "New person".
- **Save:** the recipe is JSON. `face.baked(o => viewer.export(o, {exportExt: 'glb'}))` gives a GLB with everything: maps, strands of hair, eyes and expressions. [@threepipe/plugin-character](./plugin-character) loads it.
- **Phones:** `Face.Create(model, renderer, recipe, {scale: 0.5, strands: 0.5})` uses about a third of the memory: smaller maps of the skin, and half as many hairs that are wider. Safari on an iPhone reloads a page that needs more than about 1 GB, without an error. Make the shadows and the light in the skin smaller too (`AreaLightShadowPlugin.size = 2048`, `SkinPlugin.mapSize = 512`), and do not `prepare()` a second person. The examples do this in `portrait-studio.ts`; `?quality=phone` shows it on a computer.
- **Pictures in a recipe:** `skin.picture` is the URL of a skin (with `pictureAmount` and `pictureRelief`), and `beard.mask` of where a beard grows, white on black. Both are laid out like the [templates](https://files.threepipe.org/p/face-assets/index.html). A `data:` URL works too: then the recipe is a whole person in one JSON.
- **An open mouth:** `face.setExpression({grin: 1})` shows the teeth, `open` drops the jaw, and both together are a laugh. Teeth, gums and tongue are `face.mouth`, and follow the numbers of the person.
- **Exact shapes:** set `face.surface`, an offset for each vertex (x y z, in m), for what numbers cannot say, like from a scan or a sculpt. Then call `face.set()`.
- **Your own skin:** `face.setPicture({image})` puts a picture on the face, and makes fine relief from it. It must be laid out like the templates that `scripts/face-model/templates.py` makes ([pictures and a guide](https://files.threepipe.org/p/face-assets/index.html)): give one to an image model and ask for another skin. `amount` mixes it with the skin of the recipe, `relief: 0` keeps the pores that were there.
- **Pull at a face:** `model.pull(face.modes, vertex)` gives a function of x, y, z (m): the numbers of the most likely person that has this vertex moved so far. Set them as `modes` of the recipe.
- **Without graphics:** `FaceModel` works in Node.js too: `model.shape(model.identity({seed: 7}), 40)` gives the vertices.

### From a scan

A scan belongs to the model it was measured on: this one uses `https://files.threepipe.org/a/658327264a497faf/`, on another mesh.

[Face from a Scan](https://threepipe.org/examples/#face-from-scan/) rebuilds Abraham Lincoln from casts of his face, next to a photo of him. A scan gives two things: the numbers of the person (`modes`), and what the numbers can't say, how much further each vertex goes to reach the real surface.

```typescript
face.surface = offsets // a Float32Array with x, y and z for each vertex of the model
await face.set({...recipe, modes, age: 24, skin: {age: 55}}) // the folds are in the surface, the age of the skin is its own
```

The fit runs offline: [scripts/face-model/lincoln](https://github.com/repalash/threepipe/tree/master/plugins/character-creator/scripts/face-model/lincoln). There is no fit from photos alone yet.

Limits: ages below 24, teeth, and hair tied back are not there yet. All faces share the pores and folds of one head, mirrored in places and mixed over three ages. The groups of sex and ancestry are those of [GNM](https://github.com/google/gnm), which has two and four: they are averages and do not describe a person.

## Sculpting

A first version, to try out: [Head Sculpt](https://threepipe.org/examples/#head-sculpt/). A head that is pulled and sculpted by hand, in three layers that stay apart. When the person changes, the lines of age and the clay go along.

```typescript
import {HeadCage, linesOfAge, SculptHead} from '@threepipe/plugin-character-creator'

const model = await HeadCage.Load('https://files.threepipe.org/a/343baaf7a9d364bc/') // GNM Head by Google, Apache 2.0, 5 MB
const head = new SculptHead(model)
viewer.scene.addObject(new Mesh2(head.geometry, new PhysicalMaterial()))

// 1. the person: takes hold of a place of the face, and finds the most likely person that has it somewhere else
const hit = head.hit(raycaster.ray)
const pull = head.pull(hit)
head.modes = pull(0, 0, 0.005) // 5 mm to the front, also many times while the hand moves
// 2. lines of age, from rules
head.lines = linesOfAge(60) // or {forehead: 0.5, crowsFeet: 1}
head.update()
// 3. clay, in metres
head.dab('build', hit, {radius: 0.014, strength: 0.6})
```

| | |
|---|---|
| `modes` | The numbers of the person. `SculptHead.RandomModes(model, seed)` makes one, `model.slide(modes, {noseWidth: 1})` changes one by a named slider |
| `lines` | `forehead`, `frown`, `crowsFeet`, `eyeBags`, `smileFolds`, `mouthCorners`, `neck`, `hollows`, 0 to 1 |
| `expressions` | `browsUp`, `browsDown`, `squint`, `smile`, `pucker`, 0 to 1. The mouth has no inside yet |
| `dab(brush, hit, settings)` | `build`, `smooth`, `crease`, `lines` (paints the lines of age), `erase` |
| `grab(hit, settings)` | Takes hold of the clay: call the result with how far the hand moved |
| `state` | All of it, to save it or to go back |

`subdivide()` works on any mesh of quads. It gives fixed mixes of the old points, so sliders and expressions of a coarse mesh move the fine one too.
