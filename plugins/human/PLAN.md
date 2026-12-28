# People in threepipe: the plan

Everything needed to make, show and use realistic people in a browser, as parts that work alone. Three kinds of users decide what the parts are:

| Who | What they want | What they should need |
|---|---|---|
| **Game or app** | Characters that load fast, move and run in real time | A GLB and one small plugin |
| **Portrait** | The quality of the first demo, for a picture or a page | The same GLB, a studio preset |
| **Creator app** | Their own character editor | The tools as plugins, with their own interface |

What was built and measured so far: [plans/rendering-and-face-model.md](./plans/rendering-and-face-model.md).

## Rules

1. **No part knows one head.** Not the renderer, not the editor. What a part needs (where the eyes are, where hair grows) comes with the character, by name.
2. **One recipe, many qualities.** The same person as a portrait, in a game and in a crowd.
3. **The file is the contract.** A character made with the creator opens in any glTF viewer, and at full quality with our plugins. Whoever shows it never loads the creator.
4. **Every tool works without our interface.** It has a method, settings (`uiConfig`), undo and an event. Our own editor uses nothing else.
5. **Quality is measured, not claimed:** same light, same camera, side by side, with the time of a frame next to it.

## The parts

```mermaid
flowchart LR
  subgraph sources["Where a character comes from"]
    A["Detailed head"]
    B["GNM head and body"]
    C["Scan or own GLB"]
    D["MetaHuman"]
  end
  sources --> E["Creator<br>recipe, sliders, sculpt, hair, skin"]
  E --> F[("Character file<br>GLB")]
  F --> G["Character<br>expressions, gaze, animation, detail"]
  G --> H["Rendering<br>skin, eyes, hair, mouth"]
  I["Studio<br>soft lights, camera"] --> H
```

| Package | Has in it | State |
|---|---|---|
| `@threepipe/plugin-human` | **Rendering.** `SkinPlugin`, `EyePlugin`, `HairPlugin`, later `MouthPlugin`. For any mesh | Works, not real time with strands |
| `@threepipe/webgi-plugins` | **Studio.** `AreaLightShadowPlugin`, `PortraitCameraPlugin`. They have nothing to do with people: products and rooms need them too | Works, to be moved here |
| `@threepipe/plugin-character` | **The character in a scene.** Reads and writes the character file, expressions, gaze, blinking, level of detail, animation from other skeletons | New |
| `@threepipe/plugin-character-creator` | **Making one.** Sources, recipe, and the tools | `Face`, `FaceModel`, `FaceSkin` and `growHair` move here |
| `@threepipe/plugin-metahuman` | **MetaHuman as a source,** under its own licence | New |

Dependencies go one way: creator → character → rendering. A game installs the first two, or only the renderer for its own characters.

### How it should feel to use

These are proposals. The names can change, the number of lines should not grow.

```ts
// A game: load a character and use it
viewer.addPluginSync(CharacterPlugin)            // brings skin, eyes and hair
const person = await viewer.load('anna.glb')
const anna = CharacterPlugin.Get(person)
anna.setExpression({smile: 0.6})
anna.lookAt(player)
anna.play(walk)                                  // a clip made for another skeleton
```

```ts
// The first demo: the same file in a studio
viewer.addPluginSync(new PortraitStudioPlugin()) // lights, soft shadows, lens, refinement
await viewer.load('anna.glb')
```

```ts
// Someone's own creator: pick the parts, draw your own buttons
const creator = viewer.addPluginSync(new CharacterCreatorPlugin({source: detailedHead}))
await creator.random({age: 40})
await creator.set({'nose.width': 0.8, 'skin.freckles': 0.3})
viewer.addPluginSync(HairBrushPlugin)
await creator.export({quality: 'game'})          // a GLB
```

Today `examples/human-face` needs 377 lines and `examples/face-maker` 245. The same demos made from these parts are the test of whether it is easy.

## The character file

A GLB. Khronos is drafting [KHR_character](https://github.com/KhronosGroup/glTF/pull/2512) with companies like Meta and pixiv, and VRM is meant to converge with it. We use it where it fits, so that our characters work elsewhere and others' characters work here.

| What | Stored as |
|---|---|
| Expressions, by morph targets or joints | `KHR_character_expression` and its `_morphtarget`, `_joint` |
| Names of others (VRM, ARKit, OpenXR) for the same expressions | `KHR_character_expression_mapping` |
| Which bone is which, and the pose at rest | `KHR_character_skeleton_mapping`, `KHR_character_reference_pose` |
| Licence and maker | `KHR_xmp_json_ld`, so the terms travel with the file |
| Skin and eyes | Our material extensions, which exist: `WEBGI_materials_skin`, `WEBGI_materials_eye` |
| Strands of hair | Own extension: packed points and which triangle they grow on. glTF has nothing for it. Cards next to it for other viewers |
| Named places and regions, levels of detail | Own extension, small |
| The recipe, to go on editing | `userData.generator`, as `RuntimeGeneratorPlugin` stores it |

**Risk:** the draft can still change. Reading and writing it is one module, with a version, and nothing else in the code sees its names.

## Sources: any head, one interface

A source turns a recipe into a character. The creator only knows this:

```ts
interface CharacterSource {
    id: string
    license: {name: string, url?: string, note?: string}
    /** Named controls with range, unit and group: sliders come from these */
    controls: Record<string, GeneratorParam>
    create(recipe: Recipe, quality: Quality): Promise<CharacterParts>
    /** Only what changed. False: create it again */
    update?(parts: CharacterParts, recipe: Recipe): Promise<boolean>
    random?(seed: number, known: Partial<Recipe>): Recipe
    /** A person from places in a photo or on a scan */
    fit?(target: Places): Promise<Recipe>
}
```

`CharacterParts` is mesh, skeleton, expressions, maps, and by name: eyes, jaw, regions, where hair grows. `controls` has the form of the parameters of `RuntimeGeneratorPlugin`, which already has the panel, undo, saving and building again on load. **To test first:** whether a source can be a generator module as it is, with a recipe of about 60 values, and stay as fast as `Face.set()` is now.

What each one is good for, from its files:

| | Detailed head (now) | GNM | MetaHuman |
|---|---|---|---|
| Skin mesh | about 330,000 triangles | about 11,300 quads for the head | about 24,000 vertices for the head |
| Expressions | 4 | 383 numbers | a rig of 870 joints |
| Body and hands | no | yes (preview) | yes |
| Teeth, tongue | no | yes, smooth | yes |
| Levels of detail | none | none | 8 |
| Skin maps | of one man, three ages | none | made by its creator |
| Different people | shape of GNM | from scans | from scans |
| Licence | MIT, Apache 2.0 | Apache 2.0 | Epic's |

No source wins in all rows, so the default is chosen after step 1, not now.

## Quality levels

One recipe, four outputs. The numbers for the last three are **targets to confirm on devices**, not measurements.

| | Portrait | Hero | Game | Crowd |
|---|---|---|---|---|
| For | A still, a product page | One person, close, moving | Several people | Many |
| Frame | refined over 64 frames | 16 ms, laptop GPU, one person | 60 fps with 5 people, laptop | 60 fps with 50 |
| Head mesh | all of it | about 40,000 triangles + relief in the normal map | about 10,000 | about 2,000 |
| Hair | every strand | fewer, thicker strands | cards, baked from the strands | a shell in the texture |
| Skin | light map 1024 or 2048, updated when needed | 512 | one lookup, no extra draw | plain |
| Light | area lights, 52 shadow views | one soft light | shadow map | shadow map |
| File | 36 MB now for a first face | under 15 MB | under 5 MB | under 1 MB |

Measured now, on an Apple M1 Pro at 1100 x 773: 46 to 48 ms while a light or the face moves, 63 ms while the camera does. The most goes to soft shadows and to the light on the skin; in a still picture, to the strands.

## The creator's tools

Each is a plugin that works on a character of any source, or says which control it needs.

| Tool | What it does | State |
|---|---|---|
| Sliders, random, mix two people | From `controls` | Works in Face Maker |
| Drag the face | Handles on named places. The most likely face for the move, as the sliders do | New. The maths exists |
| Sculpt | Offsets on top of the recipe. Kept when the recipe changes | New |
| Hair | Comb, cut, lengthen, thin out, colour, on guide strands. The full hair follows | New |
| Skin | Age, tone, freckles, scars; a brush on the maps | Settings work, the brush is new |
| Expressions and pose | Sliders, clips, face tracking by camera | 4 expressions work |
| Clothes and hair from files | Any skinned GLB, fitted to the body | New |
| Fit | From a scan, then from photos | Scan works offline |

Undo is `UndoManagerPlugin`, picking `PickingPlugin`, the panels `uiConfig`. **Not planned:** sewing patterns and cloth simulation. Humanoit has them, and they are a project of their own.

## Steps

Each step ends with something to use, and a check that decides if it is done. They are ordered by what later steps need.

| | Step | Done when |
|---|---|---|
| **0** | **Merge what is there** (PR 468). The package is private, nothing is published, so the split below can be small pull requests | Merged |
| **1** | **Compare the bases.** A MetaHuman, GNM and our head through our renderer: same light, same camera, still and in motion. Look and time | A page with all three, and a decision on the default |
| **2** | **Split the packages.** Studio plugins to `webgi-plugins`, `Face` to the creator, no import from rendering to the rest | The demos look the same, checked with pictures |
| **3** | **Character file and `CharacterPlugin`.** Export with hair, load without the creator | A person saved in Face Maker opens in an empty page in 5 lines, and looks the same |
| **4** | **Real time.** Levels of detail, hair cards, cheaper skin and shadows. Phones too | The Hero column is measured, not a target |
| **5** | **Mouth and expressions.** Teeth, gums, tongue, `MouthPlugin` for wet surfaces; the common 52 expressions; better ears and nostrils | A person says a sentence, close up |
| **6** | **Creator tools.** Drag the face, hair brushes, skin brush. `examples/character-creator` | Someone else builds a small creator from the docs alone |
| **7** | **MetaHuman package** | A user's own MetaHuman loads, moves and exports |
| **8** | **Body and clothes** | A whole person walks, from the same recipe |
| **9** | **Face from photos** | Judged by face recognition and by eye, on people who agreed |

- Step 1 comes early because it decides the skeleton and expressions of steps 3 and 5.
- Steps 5 and 6 can run side by side after step 3.
- Details of each step go in `plans/<step>.md` when it starts.

**WebGPU** is not a step of its own. `feat/webgpu-renderer` does not run pipeline passes or material extensions yet. When it does, strands drawn by compute shaders are the first thing to move. Until then the maths stays in small functions with a TypeScript twin, so that both renderers can be checked against the same numbers.

## Licences

Terms stay outside the engine. `plugin-svg-renderer` (GPL) is already a package of its own for the same reason.

- **All packages are Apache 2.0,** except `plugin-metahuman`. None of them depends on it.
- **`plugin-metahuman`** is installed by those who want it and accept its terms. Epic's code to read and move the rig, [OpenRigLogic](https://github.com/EpicGames/OpenRigLogic), is MIT. The characters stay under Epic's agreement. The package starts without data: users bring their own character. Before its release Epic's agreement is read once more, for what it asks of a tool that exports.
- **Data packs** (heads, skin, hair) each have their licence in the pack, in `license` of the source, and in every file made with it.
- The creator shows the licence of a source and does nothing more. What users do with it is up to them.

## Changes in the core

None is needed to start. Three may come up. Each is proposed on its own first:

1. **A flag on `MaterialExtension`** for extensions that change light. It replaces the list in `SkinLightMaterial`, which `AreaLightShadowPlugin` imports today and which stops it from moving.
2. **Levels of detail.** threepipe has no general support for them. `CharacterPlugin` can start with its own. If models need it too, it belongs in the core.
3. **Animation from one skeleton to another** in `GLTFAnimationPlugin`.

## Open

- **For step 1:** a MetaHuman exported by someone who accepted Epic's terms, with maps, hair and rig.
- Where the skin of different people comes from. Shape varies, but pores and folds are those of one man. Openly licensed scans first, then step 9. This is the largest gap in quality between two of our people.
- Whether GNM's body is good enough at the shoulders and hips: its authors call it a preview, without corrections for strong bends.
