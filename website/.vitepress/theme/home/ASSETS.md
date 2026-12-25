# Homepage assets

All models and their previews are original work for this page. Files are hosted in an [immutable ThreePipe Cloud folder](https://files.threepipe.org/a/db7d18dc4fac0e5a/). The folder ID is derived from its contents. If the set changes, upload a new folder with `npm run cloud:upload -- <folder> a/ --folder` and update the references to `db7d18dc4fac0e5a` in the site, examples and API stylesheet.

The coupe and pagoda use [repaired meshes](https://files.threepipe.org/a/6bb39cd659e3062c/coupe.glb) with overlapping faces trimmed. The other studio models and their previews keep the original URLs. See `assets.js`.

The viewer loads a matched pair of ThreePipe and WebGI builds from [99e385cb6](https://github.com/repalash/threepipe/commit/99e385cb603c95d145e6bdee0821e799f7a0d60a).
Use `npm run build` and `npm run build --workspace=@threepipe/webgi-plugins` at the same revision.
The [Cloud build](https://files.threepipe.org/a/3c497133749b7158/source.txt) contains each package's UMD index.js, dependencies.txt and license in core/ and webgi/ respectively. Update the folder in load-scripts.js as a pair.

GLBs use metres, Y up, with the default views defined in `viewer.js`. Keep the lamp's
paint material named `Enamel` so the live material controls can find it.

- The [loading preview](https://files.threepipe.org/a/5fe1f7568d0e31e5/courtyard.webp)
  is a transparent WebGI canvas capture of this courtyard at the initial time of day.
  Refresh it when the model, framing or lighting changes. The viewer, Cloud tab and guides share it.
- [`courtyard.glb`](https://files.threepipe.org/a/f513896ff66bb167/courtyard.glb) is a cutaway with a winding stone stair, an olive tree, recessed
  lights and a skylight. The plaster texture is a reduced copy of [White Plaster 02](https://polyhaven.com/a/white_plaster_02)
  by Rob Tuytel, [CC0](https://polyhaven.com/license). The GLB contains four `KHR_lights_punctual` spots, two wall washers, a tree uplight
  and a stair downlight. Keep the emissive lenses and step strips on the `Light` material.
  The unlit `Dusk` backdrop must never cast shadows across the skylight or window.
  The architecture and trunk store ambient visibility sampled over 128 cosine-weighted
  directions per vertex out to 2.2 m. The occlusion UV interpolates between black and white
  texels in a linear data texture. This affects ambient light only. The viewer adds sun,
  sky and shadow maps in both modes. WebGI adds screen-space bounce at runtime.
  The stair, plinth and paving use a generated limestone texture. The paving adds
  tangent-space normals, a roughness map and subtle variation between slabs.
  Keep the `Breeze` morph target at index 0 on `Bark`, `Shoots`, `Olive`, `Sedge`
  and `Ivy`. The three olive meshes share the same bend in room coordinates. Grass
  blades bend from the soil and vines hang from the oculus. Their roots stay fixed.
- `studio.hdr` is a 256 × 128 copy of [Studio Small 03](https://polyhaven.com/a/studio_small_03)
  by Greg Zaal, [CC0](https://polyhaven.com/license), used only for the individual objects.
- The five sample objects are bundled separately from the catalog. The homepage
  displays their WebP previews and loads a GLB on selection. The second viewer
  loads the lamp when it enters the viewport.
- [Turntable views](https://files.threepipe.org/a/b3252bb01ac63830/coupe.webp)
  were rendered from the same five models with the studio HDR. Each transparent WebP
  contains 16 angles in a four-by-four grid, ordered left to right, then top to bottom.
  Frames are 320 × 320 except for the coupe at 496 × 248. Keep the bottom edge
  aligned across frames so the reflection meets the object. The five sheets total
  1.1 MB and load near the shelf when motion is enabled. Keep the single-frame
  previews for reduced motion, initial display and network failures.
- The [Tweakpane Editor](https://files.threepipe.org/a/b5b9fa1633fcf0fe/tweakpane.webp)
  shows the repaired coupe in the studio. The [Catalog](https://files.threepipe.org/a/b5b9fa1633fcf0fe/catalog.webp)
  shows the public browse view. The same Cloud folder contains canvas captures of
  `ssgi-plugin`, `ssao-plugin` and `r3f-router-transitions-demo` for the Examples gallery.
- The [standalone Editor](https://files.threepipe.org/a/f9f398a3386c8910/editor.webp)
  shows the same lamp as the material workbench. Its link opens that GLB.
