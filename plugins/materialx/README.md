# @threepipe/plugin-materialx

[MaterialX](https://materialx.org) (`.mtlx`) materials for [threepipe](https://threepipe.org/), on the WebGL renderer: texture materials (ambientCG, Poly Haven, GPUOpen) as `PhysicalMaterial` properties and maps, procedural node graphs as GLSL generated from MaterialX's own `genglsl` node library.

[Github](https://github.com/repalash/threepipe/tree/master/plugins/materialx) &mdash;
[Example](https://threepipe.org/examples/#materialx-load/) &mdash;
[API Reference](https://threepipe.org/plugins/materialx/docs/)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-materialx.svg)](https://www.npmjs.com/package/@threepipe/plugin-materialx)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://opensource.org/license/apache-2-0/)

**Documentation and Guides**: [threepipe.org/package/plugin-materialx](https://threepipe.org/package/plugin-materialx.html)

```bash
npm install @threepipe/plugin-materialx
```

```typescript
import {PhysicalMaterial, ThreeViewer} from 'threepipe'
import {MaterialXPlugin} from '@threepipe/plugin-materialx'

const viewer = new ThreeViewer({canvas, plugins: [MaterialXPlugin]})

const marble = await viewer.load<PhysicalMaterial>('https://example.com/standard_surface_marble_solid.mtlx')
const rock = await viewer.load<PhysicalMaterial>('https://dl.polyhaven.org/file/ph-assets/Textures/mtlx/1k/rock_wall_08/rock_wall_08_1k.mtlx', {
    materialx: {displacementFactor: 0},
})
const plate = await viewer.load<PhysicalMaterial>('https://.../DiamondPlate003_1K-JPG.zip') // an ambientCG zip with a .mtlx
viewer.timeline.start() // the time node follows the viewer timeline
```

The node library is generated from MaterialX 1.39.6 (`npm run generate:library`, from a clone in `.repos/MaterialX`), see [NOTICE](./NOTICE).
