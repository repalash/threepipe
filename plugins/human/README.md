# @threepipe/plugin-human

Skin for realistic human faces in [threepipe](https://threepipe.org/), on the WebGL renderer: light that enters the skin and spreads in it, and highlights of two lobes, for any head or body model with UVs.

[Github](https://github.com/repalash/threepipe/tree/master/plugins/human) &mdash;
[Example](https://threepipe.org/examples/#skin-plugin/) &mdash;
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

What is planned next (eyes, a parametric head, hair) is in [PLAN.md](./PLAN.md).
