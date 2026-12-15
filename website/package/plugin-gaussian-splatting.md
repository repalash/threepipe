---
prev: 
    text: '@threepipe/plugin-blend-importer'
    link: './plugin-blend-importer'

next: 
    text: '@threepipe/plugin-svg-renderer'
    link: './plugin-svg-renderer'

---

# @threepipe/plugin-gaussian-splatting

Exports [GaussianSplattingPlugin](https://threepipe.org/plugins/gaussian-splatting/docs/classes/GaussianSplattingPlugin.html), which loads and renders [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) files: `.spz`, `.splat`, `.ksplat`, `.sog`, `.ply` and `.rad` (streamed with level of detail), and glTF files with the [`KHR_gaussian_splatting`](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_gaussian_splatting) extension.

Splats are rendered with [Spark](https://sparkjs.dev) 2.4 (MIT License, World Labs), bundled in the package with the three.js of threepipe. They are sorted with the meshes of the scene, so a mesh in front of a splat hides it.

Examples: [Load](https://threepipe.org/examples/#splat-load/), [Formats](https://threepipe.org/examples/#splat-formats/), [Streaming LoD](https://threepipe.org/examples/#splat-streaming-lod/), [With meshes](https://threepipe.org/examples/#splat-with-meshes/), [Edit](https://threepipe.org/examples/#splat-edit/), [Effects](https://threepipe.org/examples/#splat-effects/) &mdash;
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
| `.rad` | Spark's paged level of detail format, streamed from its URL (see [Streaming](#streaming-rad-files)) |

The bytes are downloaded through the viewer's loading manager, so paths relative to a root file, files in zips, dropped files, blobs, request headers and the loading progress work as for other files. Spark decodes them in a worker.

A `.ply` file that is not a splat file (a mesh or a point cloud) is loaded as a mesh, the same as with `PLYLoadPlugin`. To load splat `.ply` files in a viewer that also has `PLYLoadPlugin`, add `GaussianSplattingPlugin` first: the first importer of an extension loads the file (the plugin warns when it is added after `PLYLoadPlugin`).

### Streaming `.rad` files

A `.rad` file (Spark's paged level of detail format) holds a level of detail tree of the splats, in pages. The loader gives its URL to Spark (a `PagedSplats`, `SplatMesh.paged`) instead of downloading it: Spark reads the header with a range request, and `viewer.load` resolves then (it fails for a file that is not a `.rad` file). Then, while the viewer renders, Spark fetches with range requests only the pages of splats needed for the view, and draws as many splats as the plugin settings `enableLod` and `lodSplatScale` ask (Spark's default count depends on the device: 2.5M on a desktop, 1M to 1.5M on a phone). Files of tens of millions of splats can be viewed this way (the Coit Tower sample in the streaming example has 51M).

```typescript
const scene = await viewer.load<ISplatObject>('https://example.com/large-scene.rad')
await scene._loadingPromise // the first splats are drawn (autoCenter and autoScale wait for it)
const {meta} = await scene.paged!.getRadMeta() // meta.count: the splats in the file
```

- The bounds of the object are the box of the first splats drawn (the top levels of the tree: the whole scene, coarse), kept.
- With `enableLod` off, the splats drawn stay as they are (Spark stops choosing splats for the view).
- Saved in glTF as its URL, also with `gltfExport` `'always'` (only the pages of the view are loaded).
- A `.rad` blob, data URL or file (dropped, or in a zip) is kept in memory and paged from there; a `.rad` with its chunks in other files can only be loaded from its URL.
- The import options `lod` and `extSplats` do not apply (Spark's renderer sets how paged splats are kept: `plugin.spark.pagedExtSplats`).

### Import options

```typescript
await viewer.load('scene.ply', {
    splat: {
        flipY: false, // keep the orientation of the file
        lod: true, // build a level of detail tree after loading ('quality' for the slower, better one)
        extSplats: true, // float32 centers, for large scenes (32 bytes per splat instead of 16)
    },
})
```

- `flipY` (default `true` for all the formats): files from 3DGS training are y-down (the OpenCV convention), and the loader turns them upright with `quaternion.set(1, 0, 0, 0)` (180° about X), as in Spark's docs and examples. The defaults per file type are in `GaussianSplatLoader.FlipYDefaults`.
- `lod`: Spark builds a level of detail tree in its worker, and the renderer draws a number of splats that depends on the device (`enableLod` and `lodSplatScale` in the plugin).
- `extSplats`: the splats are kept in a Spark `ExtSplats` instead of a `PackedSplats`. A `PackedSplats` (16 bytes per splat) keeps centers as half floats (about 3 decimal digits: a splat 100 units from the origin moves by up to 0.03), colors, opacities and log scales in 8 bits and rotations in 24 bits; an `ExtSplats` (32 bytes per splat) keeps float32 centers, half float colors, opacities and log scales and 32-bit rotations. Spherical harmonics of degree 1, 2 and 3 take 8, 24 and 40 more bytes per splat in a `PackedSplats` (7, 8 and 6 bits per value), 16, 32 and 64 in an `ExtSplats`. Also used for `KHR_gaussian_splatting` primitives in glTF files.

The options are saved with the object (`userData.rootPathOptions`).

## Rendering

The plugin adds one Spark `SparkRenderer` to the root of the scene. It is not saved, not pickable, not in the scene bounds, and it writes no depth and no normals to the GBuffer or the depth buffer (so SSAO, SSR and depth of field do not see the splats).

### Tone mapping

Splats are not tone mapped by default: [`KHR_gaussian_splatting`](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_gaussian_splatting) defines their colours as display colours, and the viewer's tone mapping made them about 12 levels darker. The opt-out is exact, as PlayCanvas's `useTonemap: false`: what is behind a splat is tone mapped, the splat is not, also at its soft edges.

- `toneMapped: false` (default): the `SparkRenderer` is on its own layer (`GaussianSplatOverlayPass.Layer`, 28), which the render pass and the GBuffer pass do not draw. A pipeline pass of the plugin, `GaussianSplatOverlayPass` (`'gsplat'`, after the render and progressive passes, before the screen pass), draws the scene with only that layer into a target of its own (RGBA8, the size of the render), with a `SplatOverlayMaterial`: Spark's shaders and uniforms, the colours in display sRGB, blended in sRGB as they were trained. A splat behind a mesh is not drawn: its depth (at its center) is compared with the depth of `GBufferPlugin` at its pixel, which is why the plugin depends on `GBufferPlugin` (added with it). The screen pass composites the splats over the tone mapped image, in sRGB (an extension with priority -100.5: after `TonemapPlugin`, before outlines), with their alpha on a transparent canvas.
- `toneMapped: true`: the splats are drawn in the render pass with the meshes (depth test, no depth write), and tone mapped with the scene.

Not tone mapped, the splats also skip the effects that run on the image before tone mapping: bloom, depth of field, SSR, SSAO, vignette, film grain and chromatic aberration. Transparent meshes are not in the GBuffer depth: they do not hide the splats behind them. Helper widgets (the selection box, the transform gizmo, light and camera helpers) are drawn in the render pass and are not in the GBuffer depth either, so the splats are drawn over them; a core stage for widgets after tone mapping is planned (threepipe bug log T131). Set `toneMapped: true` while editing to see the widgets over the splats. Renders of the scene outside the viewer's pipeline (`snapObject`, offscreen renders) do not draw the splats while they are not tone mapped: the `SparkRenderer` is then only on the layer of the plugin's pass.

The pass draws without the jitter of `SSAAPlugin`, so the splats do not shimmer while `ProgressivePlugin` accumulates, and draws again only in the first frame after a change (the camera, a sort of Spark, a setting, the size), not in the other frames of progressive rendering. `plugin.overlayPass` is the pass, `plugin.overlayActive` says whether it draws the splats.

Spark updates the splats when the viewer renders, and generates and sorts them again only when the camera or a splat object changed. A sort runs in a worker and renders the viewer again when it ends. So the viewer stops rendering when nothing changes, and `ProgressivePlugin` converges after the last sort.

The settings of the plugin are Spark's renderer options, with Spark's defaults. They are saved with the plugin and shown in its UI:

| Setting | Default | |
|---|---|---|
| `enabled` | `true` | `false` hides the splats |
| `toneMapped` | `false` | Tone map the splats like the rest of the scene. Off, they are composited after tone mapping and skip the effects before it (see Tone mapping) |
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
- It is saved in glTF and GLB files, as its URL or with its splats (see [glTF](#gltf) below).

To make or edit splats in code, use the `spark` export (Spark with the three.js of threepipe), and call `setupSplatObject` before adding a `SplatMesh` to the scene:

```typescript
import {spark, setupSplatObject} from '@threepipe/plugin-gaussian-splatting'

const text = spark.textSplats({text: 'threepipe'})
viewer.scene.addObject(setupSplatObject(text))
```

Duplicating a splat object (or copy and paste in the editor, `clone()`) makes a `SplatMesh` that shares the splats of the source; they are freed with the last one that uses them.

Spark draws a `SplatMesh` with a uniform scale: with a nonuniform scale of the object or a parent (like `[2, 1, 1]`), the splats are drawn with the average of the three. Spark's covariance splats (`covSplats`) would keep it, but the plugin does not use them; loading a glTF file warns for such nodes.

## glTF

The plugin loads and writes the [`KHR_gaussian_splatting`](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_gaussian_splatting) extension (ratified by Khronos): Gaussian splats stored as a `POINTS` mesh primitive with the attributes `POSITION`, `KHR_gaussian_splatting:ROTATION`, `:SCALE`, `:OPACITY`, `:SH_DEGREE_0_COEF_0` and, optionally, the spherical harmonics of degree 1 to 3. Viewers without the extension show the points.

### Loading

```typescript
const scene = await viewer.load('https://example.com/splats.glb')
```

- Each node with a splat primitive becomes a splat object (a `SplatMesh`, as for splat files), with the transform, name and extras of the node. glTF is y-up, so there is no `flipY`.
- Normalized integer accessors (`snorm8`/`snorm16` rotations, `unorm8`/`unorm16` scales and opacities) are dequantized.
- Colors: Spark keeps splat colors as sRGB display values (like the 3DGS training code). `srgb_rec709_display` splats are used as they are; `lin_rec709_display` splats are encoded to sRGB (exact for the diffuse color; the view dependent color of the spherical harmonics is scaled by the slope of the sRGB curve at it).
- The import options `splat.extSplats` (float32 centers) and `splat.lod` work as for splat files (see [Import options](#import-options)); with `lod` the splats are kept along with the level of detail tree, so the object can be saved with its splats again.
- Loaded as the glTF point cloud instead, with a warning: a primitive that is not `POINTS`, misses a required attribute, or has a nested extension listed in `extensionsRequired` (like a compression extension, whose data is not in the accessors). An unknown `kernel` is rendered as `ellipse`, as the extension asks of renderers that do not know a kernel.

### Saving

How a splat object is written to a glTF or GLB file (also scenes saved by the editor) is the plugin setting `gltfExport` (saved with the plugin, in its UI):

| `gltfExport` | Splat loaded from a URL | Other splats (from a file, a blob, made in code) |
|---|---|---|
| `'auto'` (default) | its URL, loaded again from it | its splats |
| `'always'` | its splats | its splats |
| `'url'` | its URL, loaded again from it | not saved (a warning on export) |

```typescript
viewer.getPlugin(GaussianSplattingPlugin)!.gltfExport = 'always'
const glb = await viewer.exportScene()
```

A splat written with its splats is a node (with the transform of the object) with a mesh of one `POINTS` primitive, float32 accessors and `colorSpace` `srgb_rec709_display`. It is not loaded again from its URL. The extension is in `extensionsUsed`, not in `extensionsRequired`, and `COLOR_0` (the linear diffuse color and the opacity) is written for viewers without it.

Size per splat in the file:

| Spherical harmonics | Bytes per splat |
|---|---|
| none (`.splat`, `.ksplat` files) | 72 |
| degree 1 | 108 |
| degree 2 | 168 |
| degree 3 | 252 |

(`POSITION` 12, `ROTATION` 16, `SCALE` 12, `OPACITY` 4, `SH_DEGREE_0_COEF_0` 12, `COLOR_0` 16, and 12 per coefficient of spherical harmonics: 3, 5 and 7 for degree 1, 2 and 3.) For example a 1M splat scene with spherical harmonics of degree 3 is 252 MB; the file can be compressed with a general compressor.

The values written are the ones Spark keeps (see `extSplats` above): for a `PackedSplats`, loading the file again gives the same values, except the rotations, which can move by up to about 0.05° (Spark's 24-bit rotation encoding is not exactly the same when a decoded rotation is encoded again).

A splat object loaded with level of detail (`lod`) keeps only Spark's level of detail tree, not the splats of the file, and a `.rad` file only the pages of the view: they are written as their URL, or not saved when they have none.

Spark scales splats by the average of the scale of their object on x, y and z: a node with a different scale on each axis (which `KHR_gaussian_splatting` allows) renders with that average.

