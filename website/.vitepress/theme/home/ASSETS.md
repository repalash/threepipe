# Homepage assets

All models and their previews are original work for this page. Files are hosted in an [immutable ThreePipe Cloud folder](https://files.threepipe.org/a/db7d18dc4fac0e5a/). The folder ID is derived from its contents. If the set changes, upload a new folder with `npm run cloud:upload -- <folder> a/ --folder` and update the references to `db7d18dc4fac0e5a` in the site, examples and API stylesheet.
GLBs use metres, Y up, with the default views defined in `viewer.js`. Keep the lamp's
paint material named `Enamel` so the live material controls can find it.

- `courtyard.glb` is a cutaway with a winding stone stair, an olive tree, recessed
  lights and a skylight. The plaster texture is a reduced copy of [White Plaster 02](https://polyhaven.com/a/white_plaster_02)
  by Rob Tuytel, [CC0](https://polyhaven.com/license). The model includes vertex shading and
  emissive strips. WebGI adds screen-space indirect light at runtime.
- `studio.hdr` is a 256 × 128 copy of [Studio Small 03](https://polyhaven.com/a/studio_small_03)
  by Greg Zaal, [CC0](https://polyhaven.com/license), used only for the individual objects.
- The five sample objects are bundled separately from the catalog. The homepage
  displays their WebP previews and loads a GLB on selection. The second viewer
  loads the lamp when it enters the viewport.
- The product views use the existing [ThreePipe Editor screenshot](/images/threepipe-editor-2.webp)
  and a browser capture of the [public Cloud catalog](https://cloud.threepipe.org/catalog)
  saved as `catalog.webp`. The latter shows catalog thumbnails in their original interface,
  where each asset links to its own credits and usage terms.
