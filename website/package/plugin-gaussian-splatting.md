---
prev: 
    text: '@threepipe/plugin-blend-importer'
    link: './plugin-blend-importer'

next: 
    text: '@threepipe/plugin-svg-renderer'
    link: './plugin-svg-renderer'

---

# @threepipe/plugin-gaussian-splatting

Exports [GaussianSplattingPlugin](https://threepipe.org/plugins/gaussian-splatting/docs/classes/GaussianSplattingPlugin.html), which loads and renders [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) files: `.spz`, `.splat`, `.ksplat`, `.sog` and `.ply`.

Splats are rendered with [Spark](https://sparkjs.dev) 2.4 (MIT License, World Labs), bundled in the package with the three.js of threepipe. They are sorted with the meshes of the scene, so a mesh in front of a splat hides it.

[Example](https://threepipe.org/examples/#splat-load/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/plugins/gaussian-splatting/src/index.ts) &mdash;
[API Reference](https://threepipe.org/plugins/gaussian-splatting/docs)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-gaussian-splatting.svg)](https://www.npmjs.com/package/@threepipe/plugin-gaussian-splatting)

```bash
npm install @threepipe/plugin-gaussian-splatting
```

::: info three.js r187
Version 0.3.0 and later need threepipe 0.7.0 (three.js r187) or later. The release candidate is under the npm dist-tag `three-r187`: `npm install @threepipe/plugin-gaussian-splatting@three-r187`.
:::

```typescript
import {ThreeViewer, PickingPlugin} from 'threepipe'
import {GaussianSplattingPlugin, ISplatObject} from '@threepipe/plugin-gaussian-splatting'

const viewer = new ThreeViewer({canvas: document.getElementById('mcanvas'), plugins: [PickingPlugin]})
viewer.addPluginSync(GaussianSplattingPlugin)

const splat = await viewer.load<ISplatObject>('https://samples.threepipe.org/splat/bonsai.splat', {
    autoCenter: true,
    autoScale: true,
})
```

## Files

| Extension | Format |
|---|---|
| `.ply` | PLY from the [3DGS](https://github.com/graphdeco-inria/gaussian-splatting) training code and most tools, and the [compressed PLY](https://blog.playcanvas.com/compressing-gaussian-splats/#compressed-ply-format) of SuperSplat |
| `.spz` | [SPZ](https://github.com/nianticlabs/spz) (Niantic) |
| `.splat` | [antimatter15/splat](https://github.com/antimatter15/splat) |
| `.ksplat` | [GaussianSplats3D](https://github.com/mkkellogg/GaussianSplats3D) |
| `.sog` | [SOG](https://developer.playcanvas.com/user-manual/gaussian-splatting/formats/sog/) (PlayCanvas) |

The bytes are downloaded through the viewer's loading manager, so paths relative to a root file, files in zips, dropped files, blobs, request headers and the loading progress work as for other files. Spark decodes them in a worker.

A `.ply` file that is not a splat file (a mesh or a point cloud) is loaded as a mesh, the same as with `PLYLoadPlugin`. To load splat `.ply` files in a viewer that also has `PLYLoadPlugin`, add `GaussianSplattingPlugin` first: the first importer of an extension loads the file (the plugin warns when it is added after `PLYLoadPlugin`).

Spark's paged level of detail format `.rad` is not loaded by the plugin: Spark loads it from a URL in pages. Use `new spark.SplatMesh({url, paged: true})` for it.

### Import options

```typescript
await viewer.load('scene.ply', {
    splat: {
        flipY: false, // keep the orientation of the file
        lod: true, // build a level of detail tree after loading ('quality' for the slower, better one)
    },
})
```

- `flipY` (default `true` for all the formats): files from 3DGS training are y-down (the OpenCV convention), and the loader turns them upright with `quaternion.set(1, 0, 0, 0)` (180° about X), as in Spark's docs and examples. The defaults per file type are in `GaussianSplatLoader.FlipYDefaults`.
- `lod`: Spark builds a level of detail tree in its worker, and the renderer draws a number of splats that depends on the device (`enableLod` and `lodSplatScale` in the plugin).

The options are saved with the object (`userData.rootPathOptions`).

## Rendering

The plugin adds one Spark `SparkRenderer` to the root of the scene. It is not saved, not pickable, not in the scene bounds and not drawn into the GBuffer or the depth buffer (so SSAO, SSR and depth of field do not see the splats). The splats draw with a depth test and without depth write.

Spark updates the splats when the viewer renders, and generates and sorts them again only when the camera or a splat object changed. A sort runs in a worker and renders the viewer again when it ends. So the viewer stops rendering when nothing changes, and `ProgressivePlugin` converges after the last sort.

The settings of the plugin are Spark's renderer options, with Spark's defaults. They are saved with the plugin and shown in its UI:

| Setting | Default | |
|---|---|---|
| `enabled` | `true` | `false` hides the splats |
| `maxStdDev` | `sqrt(8)` | Largest distance from its center at which a splat is drawn, in standard deviations |
| `minAlpha` | `0.5 / 255` | Splats with a lower alpha are not drawn |
| `sortRadial` | `true` | Sort by the distance to the camera, or by the depth along the view direction |
| `falloff` | `1` | 1 is a Gaussian, 0 a flat disc |
| `blurAmount` | `0.3` | Blur added to the 2D size of each splat (anti-aliasing) |
| `preBlurAmount` | `0` | Blur added before the opacity is adjusted (Mip-Splatting) |
| `focalAdjustment` | `1` | Scale of the focal length used to size the splats on screen |
| `enableLod` | `true` | Use the level of detail of splats that have one |
| `lodSplatScale` | `1` | Scale of the number of splats drawn with level of detail |

`plugin.spark` is the `SparkRenderer`, for the other Spark options; call `viewer.setDirty()` after changing one, or `plugin.updateSplats()` when it changes the generated splats or their order.

## Splat objects

A loaded splat is a Spark [`SplatMesh`](https://sparkjs.dev/docs/splat-mesh/) upgraded to a threepipe object (`ISplatObject`, see `setupSplatObject`):

- `PickingPlugin` selects it (Spark's raycast hits splats with an opacity of at least `minRaycastOpacity`, 0.2).
- Its bounds are the box of the splat centers, so `autoCenter`, `autoScale` and fit to view work with it.
- It is saved in glTF and GLB files as a node with the URL it was loaded from (`userData.rootPath`), and loading the file loads the URL again, like the 3D tiles of `TilesRendererPlugin`. The splats are not written into the file: a splat loaded from a file or a blob (no URL) is saved as an empty node, and the plugin warns once on export.

To make or edit splats in code, use the `spark` export (Spark with the three.js of threepipe), and call `setupSplatObject` before adding a `SplatMesh` to the scene:

```typescript
import {spark, setupSplatObject} from '@threepipe/plugin-gaussian-splatting'

const text = spark.textSplats({text: 'threepipe'})
viewer.scene.addObject(setupSplatObject(text))
```
