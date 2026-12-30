# @threepipe/plugin-character-creator

Makes realistic people for [threepipe](https://threepipe.org/): faces from sliders, at random or from a scan, with skin, eyes, hair and expressions. [@threepipe/plugin-human](https://threepipe.org/package/plugin-human.html) draws them.

[Github](https://github.com/repalash/threepipe/tree/master/plugins/character-creator) &mdash;
Examples: [Face Maker](https://threepipe.org/examples/#face-maker/), [Face from a Scan](https://threepipe.org/examples/#face-from-scan/) &mdash;
[API Reference](https://threepipe.org/plugins/character-creator/docs/)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-character-creator.svg)](https://www.npmjs.com/package/@threepipe/plugin-character-creator)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://opensource.org/license/apache-2-0/)

**Documentation and Guides**: [threepipe.org/package/plugin-character-creator](https://threepipe.org/package/plugin-character-creator.html)

```bash
npm install @threepipe/plugin-character-creator @threepipe/plugin-character @threepipe/plugin-human
```

```typescript
import {ThreeViewer} from 'threepipe'
import {EyePlugin, HairPlugin, SkinPlugin} from '@threepipe/plugin-human'
import {Face, FaceModel, randomFace} from '@threepipe/plugin-character-creator'

const viewer = new ThreeViewer({canvas, plugins: [HairPlugin, EyePlugin, SkinPlugin]})

const model = await FaceModel.Load('https://files.threepipe.org/a/069be6c77df58293/')
const face = await Face.Create(model, viewer.renderManager.webglRenderer, randomFace(7))
viewer.scene.addObject(face.object)
```

The data of the model is not part of the package. It has its own licences (MIT and Apache 2.0), which are next to it. How it is made: [scripts/face-model](./scripts/face-model/README.md). The plan: [PLAN.md](../human/PLAN.md).
