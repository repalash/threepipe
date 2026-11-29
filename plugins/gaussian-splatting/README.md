# @threepipe/plugin-gaussian-splatting

[threepipe](https://threepipe.org/) plugin to load and render [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) files (`.spz`, `.splat`, `.ksplat`, `.sog`, `.ply`), with [Spark](https://sparkjs.dev) (MIT License, World Labs) bundled in.

[Github](https://github.com/repalash/threepipe/tree/dev/plugins/gaussian-splatting) &mdash;
[Examples](https://threepipe.org/examples/?q=splat#splat-load/) &mdash;
[API Reference](https://threepipe.org/docs/)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-gaussian-splatting.svg)](https://www.npmjs.com/package/@threepipe/plugin-gaussian-splatting)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://opensource.org/license/apache-2-0/)

**Documentation and Guides**: [threepipe.org/package/plugin-gaussian-splatting](https://threepipe.org/package/plugin-gaussian-splatting.html)

```bash
npm install @threepipe/plugin-gaussian-splatting
```

```typescript
import {ThreeViewer} from 'threepipe'
import {GaussianSplattingPlugin} from '@threepipe/plugin-gaussian-splatting'

const viewer = new ThreeViewer({canvas: document.getElementById('mcanvas')})
viewer.addPluginSync(GaussianSplattingPlugin) // add it before PLYLoadPlugin to load splat .ply files

await viewer.load('https://samples.threepipe.org/splat/bonsai.splat', {autoCenter: true, autoScale: true})
```

glTF and GLB files with [`KHR_gaussian_splatting`](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_gaussian_splatting) load as splats, and splats are written with it when exported (plugin setting `gltfExport`: `'auto'` writes the URL of a splat loaded from one, and the splats of the others).

Version 0.3.0 and later need threepipe 0.7.0 (three.js r187) or later.
