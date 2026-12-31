---
prev:
  text: '@threepipe/plugin-human'
  link: './plugin-human'

next:
  text: '@threepipe/plugin-character-creator'
  link: './plugin-character-creator'

aside: false
---

# @threepipe/plugin-character

People in a scene. It loads them from a GLB with skin, eyes, strands of hair and expressions, and moves their face and eyes. It brings the plugins that draw them ([@threepipe/plugin-human](./plugin-human)), and does not need what made them.

[Example](https://threepipe.org/examples/#character-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/plugins/character/src/CharacterPlugin.ts) &mdash;
[API Reference](https://threepipe.org/plugins/character/docs/classes/CharacterPlugin.html)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-character.svg)](https://www.npmjs.com/package/@threepipe/plugin-character)

```bash
npm install @threepipe/plugin-character @threepipe/plugin-human
```

```typescript
import {ThreeViewer} from 'threepipe'
import {CharacterPlugin} from '@threepipe/plugin-character'

const viewer = new ThreeViewer({canvas, plugins: [CharacterPlugin]})
const anna = CharacterPlugin.Get(await viewer.load('anna.glb'))

anna.setExpression({smile: 0.6})
anna.lookAt(viewer.scene.mainCamera) // or a place, or any object. null: straight ahead
```

| | |
|---|---|
| `expressions` | The names of the expressions of this character |
| `setExpression({smile: 0.6})` | 0 to 1. What is left out stays |
| `lookAt(target)` | The eyes follow it, as far as eyes turn |
| `headShare` | How much of the way the head turns too, 0 to 1 |
| `gaze` | `'camera'` looks at the viewer, without a call to `lookAt` |
| `blinking` | Blinks now and then. A picture that refines while nothing moves starts again with each one |
| `turn(yaw, pitch, roll)` | Turns the head, in degrees |

It is a component of `EntityComponentPlugin`, so it has a panel in the editor, and is saved with the object.

## Your own model

Any model can be a character. Say which nodes are its eyes and its head, and what its expressions move:

```typescript
viewer.getPlugin(CharacterPlugin).make(model, {
    eyes: ['eye_L', 'eye_R'], // nodes that look along +z
    head: 'neck_bone',
    expressions: [
        {name: 'smile', tracks: [{name: 'face.morphTargetInfluences[Smile]', times: [0, 1], values: [0, 1]}]},
        {name: 'open', tracks: [{name: 'jaw.quaternion', times: [0, 1], values: [0, 0, 0, 1, 0.17, 0, 0, 0.98]}]},
    ],
})
```

The names of the tracks are those of an `AnimationClip`. Expressions add up: each one adds what differs from its first value.

## The file

`viewer.export(model, {exportExt: 'glb'})` saves all of it. What glTF has no place for is in extensions, which other viewers skip:

| | |
|---|---|
| `WEBGI_character` | Eyes, head, expressions and the licence of the character |
| `KHR_character_expression` and others | The same expressions, as in a [draft of Khronos](https://github.com/KhronosGroup/glTF/pull/2512), for other programs. Files that have only this load too. It can still change |
| `WEBGI_hair_strands` | Strands: about 2 MB for 100,000 short ones |
| `WEBGI_materials_skin`, `_eye`, `_hair` | The settings of the materials |

Files are large so far (56 MB for a person of Face Maker), most of it the mesh at full detail. There are no levels of detail yet.
