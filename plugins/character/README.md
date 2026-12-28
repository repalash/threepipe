# @threepipe/plugin-character

People in a [threepipe](https://threepipe.org/) scene: loads them from a GLB with skin, eyes, strands of hair and expressions, and moves their face and eyes. [@threepipe/plugin-human](https://threepipe.org/package/plugin-human.html) draws them, [@threepipe/plugin-character-creator](https://threepipe.org/package/plugin-character-creator.html) makes them.

[Github](https://github.com/repalash/threepipe/tree/master/plugins/character) &mdash;
[Example](https://threepipe.org/examples/#character-plugin/) &mdash;
[API Reference](https://threepipe.org/plugins/character/docs/)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-character.svg)](https://www.npmjs.com/package/@threepipe/plugin-character)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://opensource.org/license/apache-2-0/)

**Documentation and Guides**: [threepipe.org/package/plugin-character](https://threepipe.org/package/plugin-character.html)

```bash
npm install @threepipe/plugin-character @threepipe/plugin-human
```

```typescript
import {ThreeViewer} from 'threepipe'
import {CharacterPlugin} from '@threepipe/plugin-character'

const viewer = new ThreeViewer({canvas, plugins: [CharacterPlugin]})
const anna = CharacterPlugin.Get(await viewer.load('anna.glb'))
anna.setExpression({smile: 0.6})
anna.lookAt(viewer.scene.mainCamera)
```
