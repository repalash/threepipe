# Homepage assets

The homepage models and their sets are Palash's own work, made with OpenAI Codex for PR #436, under the
**MIT licence** (his rule for his works, AI-made ones included). Each is a row of the
[threepipe cloud catalog](https://cloud.threepipe.org/catalog?source=threepipe&q=home), listed in
`scripts/sample-assets/lists/threepipe-homepage.json`:

| Asset | Catalog row | File the page loads |
|---|---|---|
| Courtyard at dusk | [threepipe/home-courtyard](https://cloud.threepipe.org/catalog?a=threepipe%2Fhome-courtyard) | [courtyard.glb](https://files.threepipe.org/a/c41b67339abe0349/courtyard.glb) |
| Mushroom lamp | [threepipe/home-lamp](https://cloud.threepipe.org/catalog?a=threepipe%2Fhome-lamp) | [lamp.glb](https://files.threepipe.org/a/c41b67339abe0349/lamp.glb) |
| Silver coupe | [threepipe/home-coupe](https://cloud.threepipe.org/catalog?a=threepipe%2Fhome-coupe) | [coupe.glb](https://files.threepipe.org/a/c41b67339abe0349/coupe.glb) |
| Pagoda | [threepipe/home-pagoda](https://cloud.threepipe.org/catalog?a=threepipe%2Fhome-pagoda) | [pagoda.glb](https://files.threepipe.org/a/c41b67339abe0349/pagoda.glb) |
| Copper | [threepipe/home-copper](https://cloud.threepipe.org/catalog?a=threepipe%2Fhome-copper) | [copper.glb](https://files.threepipe.org/a/c41b67339abe0349/copper.glb) |
| Olive tree | [threepipe/home-olive](https://cloud.threepipe.org/catalog?a=threepipe%2Fhome-olive) | [olive.glb](https://files.threepipe.org/a/c41b67339abe0349/olive.glb) |
| Chrome shapes | `threepipe/home-shapes`, not yet inserted | [shapes.glb](https://files.threepipe.org/a/c41b67339abe0349/shapes.glb) |
| Watch | [threepipe/webgi-classic-watch](https://cloud.threepipe.org/catalog?a=threepipe%2Fwebgi-classic-watch) | [watch.glb](https://files.threepipe.org/a/c41b67339abe0349/watch.glb) |

The sphere, the cylinder and the watch are those of the earlier homepage. The watch is
[classic-watch.glb](https://samples.threepipe.org/demos/webgi/classic-watch.glb) without its cameras, lights and animations.
It keeps the brushed metal of the dial and the case back (`WEBGI_materials_anisotropy`, read by AnisotropyPlugin) and has the
strap's [leather](https://samples.threepipe.org/demos/webgi/textures/map-normal-leather.jpg), which the original only links, in
the file. Normals have 12 bits: 8 show in polished steel. Its hands, with their inserts, turn on the pivots `Hour`, `Minute`
and `Second`. It is a bought model (a store's licence, probably CGTrader's),
for threepipe's own site only: **do not use it elsewhere or offer it as a download**. `bought` in `studios` leaves out its links.

The six sets are in the same list as `home-set-*` rows, not yet inserted in the catalog.

The courtyard also holds a CC0 texture and the studio light is a CC0 HDR (both below).

## The six sets

Each subject stands in its own 3D set, one GLB in its subject's coordinates and without the subject
([a/2a5f28127a4eb69f](https://files.threepipe.org/a/2a5f28127a4eb69f/lamp.glb), 2.5 MB for the six). The viewer adds
the set to the subject, so both turn, scale (the pagoda is 1.18 times as wide on the page) and cast shadows together.
`stages` in `studios.js` has each set's camera, sun and lights. ChatGPT designed five of the sets and built them in Blender for
this PR; the [concepts](https://files.threepipe.org/b/threepipe/pr-436/scene-sets/art/index.html) and the
[Blender files with their sources](https://files.threepipe.org/b/threepipe/pr-436/scene-sets/build/index.html) are on
threepipe cloud, and the [uncompressed exports](https://files.threepipe.org/a/e432144896384157/lamp.glb) with the colours used here.

- Lamp: a lacquer desk, a walnut tambour screen and a book. Coupe: a pit bay with a canopy. Pagoda: a pond, a bridge and
  a maple. Copper: a sun gallery. Olive tree: a terrace with a pergola and a basin.
- Chrome shapes: an arch, steps and a plinth in pastel plaster, built with Claude in Blender; its
  [uncompressed export](https://files.threepipe.org/a/ec81244e5c2109a4/shapes-set.glb) is with that of the shapes.
- The watch has no set (`bare`): a studio floor with a baked soft shadow, the sun's sharp shadow, which also falls on the dial,
  and a reflection of the watch and of [its strip lights](https://files.threepipe.org/a/de96391f5543260b/watch.hdr).
- Their textures: generated for this PR (walnut, book, tiles, bronze, paint, moss, leaves), and ambientCG's
  [Travertine001](https://ambientcg.com/view?id=Travertine001), [Concrete003](https://ambientcg.com/view?id=Concrete003),
  [Concrete012](https://ambientcg.com/view?id=Concrete012), [Wood049](https://ambientcg.com/view?id=Wood049),
  [Rock003](https://ambientcg.com/view?id=Rock003) and [Bark012](https://ambientcg.com/view?id=Bark012), all CC0.
- The pagoda's lake is AdvancedGroundPlugin's ground at the height of the set's `Indigo water`, for its planar reflection
  and ripples: the viewer hides that mesh and the pool around it (`Pool …`), so the lake goes on over the page. Keep that material name, and those in `stages` (`gloss`), when re-exporting.

All URLs come from `assets.js`; the studio examples keep copies, which `tests/unit/site-assets.test.ts` checks. Upload a changed set with `npm run cloud:upload -- <folder> a/ --folder`, set
the new folder ID in `assets.js` and update the catalog list.

The models folder (`a/c41b67339abe0349`) holds the eight GLBs compressed with EXT_meshopt_compression
(`npm run assets -- meshopt <glb...> --out <folder>`): 5.8 MB for the eight instead of 19.9 MB. The viewer adds
`GLTFMeshOptDecodePlugin`. Quantized positions move each mesh's bounds into its node matrix, so code that moves a mesh
node composes with the node's own transform. The uncompressed exports stay in
[a/91c98bcdd5ad51e0](https://files.threepipe.org/a/91c98bcdd5ad51e0/coupe.glb) (the five subjects) and
[a/f513896ff66bb167](https://files.threepipe.org/a/f513896ff66bb167/courtyard.glb) (the courtyard): the getting-started
snippet and the studio examples load them with a plain viewer. The [studio folder](https://files.threepipe.org/a/db7d18dc4fac0e5a/)
supplies the HDR; the chrome shapes mirror [the same softboxes in a lilac room](https://files.threepipe.org/a/ec81244e5c2109a4/shapes.hdr). The logo and the icons are website/public/logo.svg and its favicons, made from threepipe's
drawing (src/plugins/interaction/loaders/logo.ts) by `npm run brand:icons`. Retain these bindings when re-exporting:

- Watch hands turn about the local y axis of their pivots; at rest they show 10:07:36 (studioMotion's `hands`).
- Coupe steering rotates the Port and Starboard groups about front kingpins
  at (±0.722, 0.332, 1.223) m, with a wheelbase of 2.44 m. The two beams and
  fluted glass change together.
- Lamp bounds exclude the braided flex. Four downward spotlights sample the
  annular diffuser and dim with Opal. The tutorial controls Opal separately.
- Pagoda Paper, Shoji1, Shoji2 and Silk light in sequence. The lake's ripples are a generated normal map with
  AdvancedGroundPlugin's `reflectionDistortion`, which bends the reflection and its roughness taps.
- Olive branches, bark, fruit and leaves share a Breeze morph target.
  A damped impulse moves the crown. The pot and gravel stay still.
- Copper roughness affects the hammered surface independently of the milled base.

The viewer loads a matched pair of threepipe and WebGI builds of this branch (`load-scripts.js`): the npm release
predates the SSGI denoiser and AdvancedGroundPlugin's `edgeFade` and `reflectionDistortion`. Build them with
`npm run build` and `npm run build --workspace=@threepipe/webgi-plugins` at the same revision. The
[Cloud build](https://files.threepipe.org/a/a8936cb42d8306f2/source.txt) contains each package's UMD index.js,
dependencies.txt and license in core/ and webgi/ respectively. Update the folder in load-scripts.js as a pair. After the
next release the loader moves to the released packages on jsdelivr.

GLBs use metres, Y up, with the default views defined in `viewer.js`.

- The [loading previews](https://files.threepipe.org/a/6efb1e9104737202/courtyard-wide.webp) are transparent WebGI frames of
  each scene, with the default control values in studios.js: `<name>-wide.webp` of a 1920 × 950 page, its canvas as wide
  as the page, and `<name>.webp` of a 390 × 844 phone. home.css places the wide one by its subject, 62.4% across.
  Capture them again after a change of `view`, `look`, `frame` or `floor` in `stages`.
  The [models on their own](https://files.threepipe.org/a/0c8b481b0dbda33b/lamp.webp) stay for the guides and thumbnails.
- `courtyard.glb` is a cutaway with a winding stone stair, an olive tree, recessed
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
- The [model buttons' thumbnails](https://files.threepipe.org/a/cd390af08b49d7a2/coupe.webp) are the captures of the models on their own,
  trimmed to the subject in a 128 px square (`npm run home:thumbnails`, 24 KB for the six), so the hero's buttons
  don't load the full previews.
- The [Tweakpane Editor](https://files.threepipe.org/a/0a1a6ff82d6c2a98/tweakpane.webp)
  shows the new coupe in the studio. The [Catalog](https://files.threepipe.org/a/84080e0adf704c9c/catalog.webp)
  shows its front page in the dark (1240 x 670 at 1.5x, the shape of the homepage's card). The Editor's Cloud folder holds captures of `ssgi-plugin`, `ssao-plugin` and
  `r3f-router-transitions-demo`, which the Examples gallery used before it took the catalog's example rows.
- The [Tweakpane Editor example](https://files.threepipe.org/a/a2515867859f30df/tweakpane.webp) with the mushroom lamp, on the homepage's Editor card.
- [Light Studio](https://files.threepipe.org/a/b52194454e300bab/light-studio.jpg) in its split view, a photo and its set (1200 x 630): the homepage's Light Studio
  section, and the studio's own preview picture.
- The [standalone Editor](https://files.threepipe.org/a/f9f398a3386c8910/editor.webp)
  shows the original lamp. Its link opens the compressed lamp of the models folder.

## Rendering layers

Layers pauses the motion and takes three captures in the existing viewer with
the same camera and lighting. The base includes ambient occlusion and planar
ground reflections. The next capture adds SSGI and the last enables screen-space
reflections. Since SSR is inline, the top two plates show absolute differences
of the displayed RGB values multiplied by six, including any postprocessing and
sampling differences. They cannot be summed to reconstruct linear radiance.
Back restores the live viewer with the previous effect settings.

The homepage uses three GI rays on the first frame after an update and six
during progressive refinement and layer inspection. The tutorial keeps its
own sample count. The GI buffers have the canvas's resolution. On a GPU that
draws moving frames slower than 48 fps, the viewer finds the pixels it can keep up
with behind the preview of each scene, and shows them on the Resolution slider,
until a visitor moves the slider. It does not change them in a scene that shows:
a new resolution drops the history of the reflections and the indirect light.
