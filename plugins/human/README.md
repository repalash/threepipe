# @threepipe/plugin-human

Realistic human faces in [threepipe](https://threepipe.org/), on the WebGL renderer: skin that light spreads in, hair strand by strand, eyes, soft shadows of area lights and a portrait camera, for any head or body model.

[Github](https://github.com/repalash/threepipe/tree/master/plugins/human) &mdash;
Examples: [Skin](https://threepipe.org/examples/#skin-plugin/), [Hair](https://threepipe.org/examples/#hair-plugin/), [Eyes](https://threepipe.org/examples/#eye-plugin/), [Area light shadows](https://threepipe.org/examples/#area-light-shadow-plugin/) &mdash;
[API Reference](https://threepipe.org/plugins/human/docs/)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-human.svg)](https://www.npmjs.com/package/@threepipe/plugin-human)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://opensource.org/license/apache-2-0/)

**Documentation and Guides**: [threepipe.org/package/plugin-human](https://threepipe.org/package/plugin-human.html)

```bash
npm install @threepipe/plugin-human
```

```typescript
import {ThreeViewer} from 'threepipe'
import {SkinPlugin} from '@threepipe/plugin-human'

const viewer = new ThreeViewer({canvas, plugins: [SkinPlugin]})

const head = await viewer.load('https://example.com/head.glb')
head.traverse(o => {
    if (o.isMesh && o.material.name === 'skin') SkinPlugin.EnableSkin(o.material)
})
```

What is planned next (packages for characters in games and for making them, a character file, real time) is in [PLAN.md](./PLAN.md).
