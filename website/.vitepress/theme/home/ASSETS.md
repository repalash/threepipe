# Homepage assets

The homepage models are original work. Upload changed sets with
`npm run cloud:upload -- <folder> a/ --folder` and set the new folder ID in
`assets.js`. The [studio folder](https://files.threepipe.org/a/db7d18dc4fac0e5a/)
still supplies the logo and HDR. The reflections example shares the new coupe.

The [five subjects](https://files.threepipe.org/a/91c98bcdd5ad51e0/coupe.glb)
include the coupe with cabin, lamps and window glass, and the rebuilt olive tree. Retain these bindings when re-exporting.

- Coupe steering rotates the Port and Starboard groups about front kingpins
  at (±0.722, 0.332, 1.223) m, with a wheelbase of 2.44 m. The two beams and
  fluted glass change together.
- Lamp bounds exclude the braided flex. Four downward spotlights sample the
  annular diffuser and dim with Opal. The tutorial controls Opal separately.
- Pagoda Paper, Shoji1, Shoji2 and Silk light in sequence. The lake uses a
  small displacement of the reflector samples, including the roughness taps.
- Olive branches, bark, fruit and leaves share a Breeze morph target.
  A damped impulse moves the crown. The pot and gravel stay still.
- Copper roughness affects the hammered surface independently of the milled base.

The viewer loads a matched pair of ThreePipe and WebGI builds from [99e385cb6](https://github.com/repalash/threepipe/commit/99e385cb603c95d145e6bdee0821e799f7a0d60a).
Use `npm run build` and `npm run build --workspace=@threepipe/webgi-plugins` at the same revision.
The [Cloud build](https://files.threepipe.org/a/3c497133749b7158/source.txt) contains each package's UMD index.js, dependencies.txt and license in core/ and webgi/ respectively. Update the folder in load-scripts.js as a pair.

GLBs use metres, Y up, with the default views defined in `viewer.js`.

- The [loading previews](https://files.threepipe.org/a/938e90205b60a7c4/courtyard.webp)
  are transparent WebGI frames captured on an Apple M4 Pro. The desktop
  [wide view](https://files.threepipe.org/a/938e90205b60a7c4/courtyard-wide.webp)
  adds 30% to the left of the frame. Capture both with the initial sun and camera
  after the viewer settles. The [five new frames](https://files.threepipe.org/a/938e90205b60a7c4/lamp.webp)
  use the default control values in studios.js.
- The [pagoda lake](https://files.threepipe.org/a/3049714fc40af2f0/pagoda.webp) and
  [olive studio](https://files.threepipe.org/a/3049714fc40af2f0/olive.webp) are AI-generated
  background images, as are the [coupe studio](https://files.threepipe.org/a/463c7eb105e0bb4f/set0.webp),
  [copper studio](https://files.threepipe.org/a/463c7eb105e0bb4f/set1.webp) and
  [lamp studio](https://files.threepipe.org/a/463c7eb105e0bb4f/set2.webp). Their scenery is static. The foreground
  meshes, material highlights and ground reflections are rendered by ThreePipe.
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
  displays their WebP previews and loads a GLB on selection. The photo booth moves
  the whole viewport into the camera, keeping the same renderer and orbit. The
  shutter reads the canvas after eight frames and composites it over solid paper
  in the scene color. The last three JPEGs stay in component memory until
  navigation. They are never sent to a server.
- [Turntable views](https://files.threepipe.org/a/a3e3e406fe611fb9/coupe.webp)
  were rendered from the same five models with the studio HDR. Each transparent WebP
  contains 16 angles in a four-by-four grid, ordered left to right, then top to bottom.
  Frames are 320 × 320 except for the coupe at 496 × 248. Keep the bottom edge
  aligned across frames so the reflection meets the object. The five sheets total
  1.2 MB and load near the shelf when motion is enabled. Keep the single-frame
  previews for reduced motion, initial display and network failures.
- The [Tweakpane Editor](https://files.threepipe.org/a/b5b9fa1633fcf0fe/tweakpane.webp)
  shows the repaired coupe in the studio. The [Catalog](https://files.threepipe.org/a/b5b9fa1633fcf0fe/catalog.webp)
  shows the public browse view. The same Cloud folder contains canvas captures of
  `ssgi-plugin`, `ssao-plugin` and `r3f-router-transitions-demo` for the Examples gallery.
- The [standalone Editor](https://files.threepipe.org/a/f9f398a3386c8910/editor.webp)
  shows the original lamp. Its link opens the updated model.

## Rendering layers

Layers pauses the motion and takes three captures in the existing viewer with
the same camera and lighting. The base includes ambient occlusion and planar
ground reflections. The next capture adds SSGI and the last enables screen-space
reflections. Since SSR is inline, the top two plates show absolute differences
of the displayed RGB values multiplied by six, including any postprocessing and
sampling differences. They cannot be summed to reconstruct linear radiance.
Reassemble restores the live viewer with the previous effect settings.

The homepage uses three GI rays on the first frame after an update and six
during progressive refinement and layer inspection. The tutorial keeps its
own sample count. This never resizes the full-resolution GI buffers.
