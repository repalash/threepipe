# Homepage assets

All models and their previews are original work for this page. Files are hosted in an [immutable ThreePipe Cloud folder](https://files.threepipe.org/a/db7d18dc4fac0e5a/). The folder ID is derived from its contents. If the set changes, upload a new folder with `npm run cloud:upload -- <folder> a/ --folder` and update the references to `db7d18dc4fac0e5a` in the site, examples and API stylesheet.

The coupe and pagoda use [repaired meshes](https://files.threepipe.org/a/6bb39cd659e3062c/coupe.glb) with overlapping faces trimmed. The other studio models and their previews keep the original URLs. See `assets.js`.

The viewer loads a matched pair of ThreePipe and WebGI builds from [99e385cb6](https://github.com/repalash/threepipe/commit/99e385cb603c95d145e6bdee0821e799f7a0d60a).
Use `npm run build` and `npm run build --workspace=@threepipe/webgi-plugins` at the same revision.
The [Cloud build](https://files.threepipe.org/a/3c497133749b7158/source.txt) contains each package's UMD index.js, dependencies.txt and license in core/ and webgi/ respectively. Update the folder in load-scripts.js as a pair.

GLBs use metres, Y up, with the default views defined in `viewer.js`. Keep the lamp's
paint material named `Enamel` so the live material controls can find it.

- The [loading illustration](https://files.threepipe.org/a/a5c86f4907694551/courtyard.svg)
  uses the courtyard camera, the stair strip endpoints, branch axes and a sample of leaf positions.
  It replaces the previous lighting preview in the viewer, Cloud tab and docs.
- [`courtyard.glb`](https://files.threepipe.org/a/224b9fc1e18afab7/courtyard.glb) is a cutaway with a winding stone stair, an olive tree, recessed
  lights and a skylight. The plaster texture is a reduced copy of [White Plaster 02](https://polyhaven.com/a/white_plaster_02)
  by Rob Tuytel, [CC0](https://polyhaven.com/license). The GLB contains four `KHR_lights_punctual` spots, two wall washers, a tree uplight
  and a stair downlight. Keep the emissive lenses and step strips on the `Light` material.
  The unlit `Dusk` backdrop must never cast shadows across the skylight or window.
  The architecture and trunk store ambient visibility sampled over 128 cosine-weighted
  directions per vertex out to 2.2 m. The occlusion UV interpolates between black and white
  texels in a linear data texture. This affects ambient light only. The viewer adds sun,
  sky and shadow maps in both modes. The trunk has shared rings at its bends and closed branch ends. Keep the `Olive` and `Bark` nodes in room coordinates
  with a shared root at (-1.12, 0.38, -0.73) for the wind interaction. WebGI adds screen-space bounce at runtime.
- `studio.hdr` is a 256 × 128 copy of [Studio Small 03](https://polyhaven.com/a/studio_small_03)
  by Greg Zaal, [CC0](https://polyhaven.com/license), used only for the individual objects.
- The five sample objects are bundled separately from the catalog. The homepage
  displays their WebP previews and loads a GLB on selection. The second viewer
  loads the lamp when it enters the viewport.
- The product views use the existing [ThreePipe Editor screenshot](/images/threepipe-editor-2.webp)
  and a browser capture of the [public Cloud catalog](https://cloud.threepipe.org/catalog)
  saved as `catalog.webp`. The latter shows catalog thumbnails in their original interface,
  where each asset links to its own credits and usage terms.
