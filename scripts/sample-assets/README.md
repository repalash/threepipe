# Sample asset catalog scripts

They fill threepipe cloud's asset catalog (`threepipe_assets`, `threepipe_asset_files`, `threepipe_asset_tags`,
`threepipe_asset_parts` and `threepipe_asset_links` in `services/cloud/teenybase.ts`).
How the catalog is queried and used: [Sample Asset Catalog](https://threepipe.org/guide/asset-catalog.html)
(`website/guide/asset-catalog.md`). This file is for adding assets. Each script's header lists its options.

An asset is a **kind**, a **source**, tags, files and a licence with its credit, named `<source>/<name>`:

- The kind is the viewer that shows it on /catalog, and the renderer of its previews here (`render-catalog.mjs`
  `RENDERERS`): `model` (a 3D view: meshes, worlds, point clouds, splats, 3D tiles), `material` (on the shader ball),
  `environment` (lights a scene: hdr, exr, or an image), `texture` (an image), `page` (an html or md page),
  `animation` (a skeletal clip, played on a model with its rig), `link` (read or watched elsewhere), `image` (a picture
  shown as itself: concept art, a UI concept, a reference sheet, a render; or a sequence of frames) and `file`
  (anything else, to download: code, docs, data, zips, video, audio). Any format can be in any kind: the format only
  picks the loader, except an image (png, jpg, webp, avif, gif, svg) and a file (its format the extension of its url):
  `kind-files.mjs` has their rules, which the Worker and `catalog-tables.mjs` both check. What an asset is (a world, a
  generator, a demo, a test) is a tag. Textures and pages have no renderer yet: they keep their source's preview. An
  image has none either: its previews are resized copies of itself (`thumb-512.webp`, `thumb-1024.webp`; a sequence's
  of its first frame); a file has none, its card shows its format (or the picture its `preview` gives).
- The source is who made it, or the collection its maker publishes it in under its licence: `threepipe` for our own
  (models, worlds, demos, tests), `poly-haven`, `ambientcg`, `khronos`, `threejs`, `sketchfab`, `microsoft-rocketbox`,
  ... The makers are the `authors`. A new source gets its name and home page as a row,
  and so does a licence with terms of its own: no code, no deploy (services/cloud/README.md, Sources and licences).
- The textures inside a model's file are its parts (`threepipe_asset_parts`: one per texture and material slot, with a
  thumbnail), not assets.
- The status (`catalog-tables.mjs` `CATALOG_STATUSES`): `ok` (listed), `wip` (it shows, but not right yet: a threepipe
  issue), `broken` (it doesn't load or render), `hidden` (left out of lists: a copy of an asset the catalog has from its
  source), `pending` (a submission waiting for review). Lists show `ok` by default. Only our own markers set it:
  `metadata.broken`, `metadata.wip` or `metadata.hidden` with the reason (a list entry's `broken`, `wip`, `hidden`).
  A source's tags never do: ambientCG's `broken` tag means broken tiles.
- Tags are trimmed and lower-case. Facets are prefixed tags from the fixed vocabulary in `facets.mjs` (`style:gothic`,
  `size:large`, ...; a new value goes there first), and the open facet `rig:` (any slug: `rig:rocketbox-female`).
- Links between assets (`threepipe_asset_links`), relations from one list (`CATALOG_RELATIONS`, as the Worker's): `uses`
  (a page or a world uses a model), `preview_on` (an animation's preview plays on that model; its other models are those
  with the same `rig:` tag), `variant_of` (the same asset in another form or copy), `generated_by`, `derived_from`,
  `optimized_from`.

### Where the files are

- **Copies of others' files** (a model we converted, zipped or encoded, a source that doesn't allow cross-origin
  loads): an **a/ folder** of threepipe cloud per asset, `https://files.threepipe.org/a/<id>/<the source's file names>`.
  The id is the hash of the folder's files (`a-folders.mjs`, as the server computes it), so the rows have their final
  URLs before the upload; a folder can't change once it is there (a changed file is a new folder) and only staff remove
  one.
- **threepipe's own files** (procedural models, generator modules, worlds): `p/` (`p/ssgi-worlds/`, `p/generators/`).
- **Previews** (thumbnails, videos, screenshots, the parts' texture thumbnails): `p/samples/<source>/<name>/`; the
  assets added before 2026-12-14 keep the folders their URLs have (`p/samples/<folder>/<name>/`).
- **The samples bucket** (`samples.threepipe.org`) holds only the open-source samples the examples use and the models
  copied there before 2026-12-14 (the `khronos`, `gltf-research-scenes`, `poly-haven` and `bucket` groups: a rebuild of
  them gives the URLs their rows have). Nothing new goes there.
- **Linked files** stay where their source has them (Poly Haven, ambientCG, Khronos' other versions): the asset link
  `/api/v1/assets/<source>/<name>/<name>.<format>` keeps an app's URL the same if we host one later.

## Groups (`npm run assets -- catalog --group <group>`)

| Group | What | Files |
|---|---|---|
| `khronos` | [glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets) (licences from its REUSE.toml) | samples bucket (before 2026-12-14) |
| `gltf-research-scenes` | [glTF research scenes](https://github.com/ErfanMo77/gltf-research-scenes) v1.3.0 (the extended file when a scene has one) | an a/ folder each (since v1.3.0; the copies of v1.2.0 in the samples bucket are on the delete list) |
| `bucket` | the models already in the samples bucket (`bucket-models.mjs`: threepipe's demos, minimal examples and tests, tags `demo`, `minimal`, `test`; the copies of others' models among them with their maker's source, licence and credit) | linked where they are |
| `poly-haven` | models picked from Poly Haven, packed to one GLB with WebP textures | samples bucket (before 2026-12-14) |
| `poly-haven-models` | every model of Poly Haven (its API): the glTF nearest 2k packed to one GLB with WebP textures, Poly Haven's image as the thumbnail until our render. `--skip-existing` leaves out what the catalog has (`--api`), `--drop-sources` deletes each download once it is staged, `--limit N` the first N | an a/ folder each |
| `smithsonian` | every 3D model of the Smithsonian's Open Access records (CC0 per model, checked on each), from the Open Access API (`SI_API_KEY` from api.data.gov, else `DEMO_KEY`: two requests a build) and the 3D API: the Medium GLB (2k textures, Draco) as it is, the High and Low GLBs and the full-resolution scan linked, the scene image as the thumbnail; tags `smithsonian`, `scan`, the unit, `category:animal`/`plant` for natural history. `--skip-existing`, `--drop-sources`, `--limit` | an a/ folder each |
| `landmarks` | [Landmarks](https://github.com/alexwohlbruck/landmarks) (Alex Wohlbruck and contributors, CC0), at a pinned commit: 3,716 low-poly models of real buildings, bridges, stadiums and monuments at their real size, made from code by people with AI models (tags `landmark`, its type, its own tags, its place): the finer GLB the default (lod 0), the one for maps lod 1. Its coordinates and OSM elements are ODbL and are left out | an a/ folder each |
| `simready` | [NVIDIA's SimReady assets](https://huggingface.co/datasets/nvidia/simready-assets) (CC BY 4.0), 2,595 real objects at their real size, in [CodePawl's conversion](https://huggingface.co/datasets/codepawl/simready-glb) from USD to GLB (both at a pinned commit): textures up to 1024 px, three simpler levels (KTX2 textures), the joints, masses and colliders in the file (tag `articulated`, `metadata.physics`); its render as the thumbnail until ours. `--skip-existing`, `--limit` | an a/ folder each |
| `scenario` | the models of [Scenario's 3D collection](https://huggingface.co/datasets/scenario-labs/3d-collection) (CC BY 4.0) in `scenario-models.json`: the ones Claude Opus 5.5 and GPT-6 Astra built in Blender, with a name (the collection has only prompts). The GLB, and its .blend as another format. Left out: three without a GLB, and a milk carton made from another dataset's model. `--skip-existing`, `--limit` | an a/ folder each |
| `kenney`, `quaternius` | the makers' packs, listed in `kenney-kits.json` and `quaternius-packs.json` (the zips on OpenGameArt: kenney.nl refuses scripts, Quaternius's own downloads are Drive folders): one row per model, `<kit>-<model>`, tagged `kit:<source>-<kit>`; a GLB keeps its files, a glTF is packed to a GLB with WebP, an OBJ or FBX is zipped with its files; the pack's preview image as the thumbnail until our render. `--kits a,b` some packs only. A `.7z` pack needs `7z` (p7zip) | an a/ folder each |
| `lists` | hand-picked files of any format, from `lists/*.json` (the 3D Viewer's samples: `lists/viewer-samples.json`) | an a/ folder each, or linked |
| `poly-haven-hdris`, `poly-haven-materials` | every HDRI (kind `environment`) and material of Poly Haven | linked |
| `ambientcg-hdris`, `ambientcg-materials` | every HDRI (kind `environment`) and material of ambientCG | linked |
| `ambientcg-textures` | ambientCG's decals and atlases as textures (kind `texture`): the colour JPEG the default file, the maps that answer as one `maps` file (`map_urls`), the zips linked (PNG and animated ones as variants) | linked |
| `ambientcg-zip-textures` | ambientCG's brushes and terrain heightmaps, which come only in zips: the maps of the smallest JPEG zip (a TIFF as PNG), the main one the colour, else the heightmap, else the opacity; every zip linked | an a/ folder each |
| `pixar-128` | Pixar One Twenty Eight (CC BY 4.0, credit Pixar Animation Studios): each texture's colour, bump and normal TIFFs converted to PNG (browsers open no TIFF), the library's folders as tags | an a/ folder each |
| `solar-system-scope` | Solar System Scope's textures (CC BY 4.0, from NASA's data): one per map, the 2k image the default and the largest (4k, 8k) a second file; the Earth's TIFF maps as PNG | an a/ folder each |
| `nasa-blue-marble` | NASA's Blue Marble: Next Generation (`LicenseRef-NASA-Media`): each month of 2004, plain, with topography, and with topography and bathymetry, and GEBCO's elevation and depth (greyscale); the 5400 x 2700 JPEG copied, the 21600 x 10800 linked | an a/ folder each |
| `physically-based` | Physically Based's measured materials (CC0): each a threepipe material file (`.pmat`, a PhysicalMaterial as its `toJSON` writes it) from the linear sRGB colour, metalness, roughness, IOR, transmission, dispersion and thin film; what three.js has no input for (a metal's edge tint, subsurface radius) is said in the row's changes | an a/ folder each |
| `cgbookcase`, `texturecan` | PBR sets (CC0) as materials: the maps of the 1k zip copied to an a/ folder (cgbookcase's CDN answers only with its page as the Referer, so its files can't be linked), and a `.pmat` naming them by URL in another (`mapsMaterial`: set up as threepipe's ambientCG loader sets up a zip's maps); a normal map's convention is read from its height map (green against the height's slope: checked on ambientCG's GL and DX maps), else DirectX for cgbookcase; TextureCan has both and the OpenGL one is used. TextureCan's own preview is the thumbnail until our render; its downloads are slow from some places (30 KB/s from India) and fast from a cloud machine | two a/ folders each |
| `sharetextures` | ShareTextures' PBR sets (`LicenseRef-ShareTextures`: its "custom CC0-based license", any use but no redistribution without its permission; its API's list, early-access ones left out) as materials, as cgbookcase's: the 1K zip's maps (newer `_basecolor-1K`, older `-diffuse` names; an older set's specular map has no metal-roughness counterpart and is left out) and a `.pmat` of them; the normal convention from the height map, else OpenGL | two a/ folders each |
| `texture-ninja` | Texture Ninja's photos (CC0) as textures: its files have no CORS headers, so a copy at most 2048 px (JPEG, quality 90) goes to a/ and the original is linked (an image view only); the photos shown with another are rows of their own | an a/ folder each |

- **glTF** is read here with gltf-transform: counts, cameras, clips, and its textures as parts (each with a thumbnail).
- **Any other format** is copied as it is. The render page counts what it loads: triangles, points, meshes, materials,
  textures and clips. A 3D tileset gets no counts, because what it loads depends on the view.
- **Zips:** a file is zipped (`<file name>.zip`) when the zip is at most 75% of its size, or when it saves requests
  (a model with its textures). threepipe loads the zip and opens the file in it (the file's `entry`). These are never
  zipped:
  - containers and compressed formats: 3mf, usdz, drc, ktx2, zip;
  - 3D tiles, because the renderer fetches each tile.
- **HDRIs and materials** are linked to the source's files:
  - `url` is the default file: a 2k HDR for a Poly Haven HDRI, ambientCG's single LQ EXR (1536 x 768: its downloads
    are zips, which stay files of the asset) for an ambientCG HDRI; a 1k Poly Haven glTF or a 1K-JPG ambientCG zip for a
    material.
  - Every other resolution and format is in `metadata.files` of `catalog.json` (rows of `threepipe_asset_files` once
    written).
  - `load_as` gives the extension to load with when the file's own doesn't pick the loader: `phmatgltf` for a Poly
    Haven material, `acgzip` for an ambientCG zip (`PolyhavenMaterialLoadPlugin` and `AmbientCGLoadPlugin` of
    `@threepipe/plugins-extra-importers`), `tpgen` for a generator module, `tileset` for a 3D tileset's JSON.
  - ambientCG's own download link redirects without a CORS header, so the file URL it redirects to is stored instead.
- **Licences:** each source's own, as an SPDX expression (`LicenseRef-*` for one without an SPDX id). A list entry gives
  it, or `null` with a `license_note` when it isn't known. A row with no licence shows up in the build's summary.

### A list entry

```json
{"source": "threejs", "label": "Stormtrooper", "url": "https://…/stormtrooper.dae", "files": ["Stormtrooper_D.jpg"],
 "license": "CC-BY-4.0", "authors": ["StrykerDoesAnimation"], "source_url": "https://sketchfab.com/strykerdoesgames"}
```

- **Required:** `source`, `label`, and where the file is. That's `url`, or `zip` plus `entry` for a file inside the
  source's zip, or `encode: "draco"` to make a Draco file from the STL at `url`.
- **Optional:**
  - `name`, when two files would get the same one;
  - `kind`, when it isn't a `model`; `folder`, the folder of its previews when it isn't the source (older rows);
  - an image (`kind: "image"`): its `url` (copied as it is, never zipped, or linked with `link: true`); a sequence has
    `frames`, its frames' URLs in order (anywhere: each can be in an a/ folder of its own), and `fps` (24 without it):
    one row, its files the frames, `metadata.frames` `{count, fps}`, its previews made from the first frame;
  - a file (`kind: "file"`): its `url`, copied as it is or linked (never zipped, never read: a GLB there is a download),
    and `preview`, a picture's URL for its card (optional: without it the card shows its format);
  - `files`, the files next to it;
  - `crawl: "tileset"`, to fetch every tile of a 3D tileset;
  - `link: true`, to keep the source's URL (nothing is copied);
  - `alt_files`, the other files of the asset (`format`, `variant`, `url`, `size`, `label`);
  - `wip`, `broken`, `hidden`: the reason, which sets the status;
  - `links`, `changes`, `tags`.
- The list's `tag` goes on every row.

### Files: format and variant

Each file of an asset is a row of `threepipe_asset_files`, the default one first (its URL is the asset's `url`):

- `format`: the extension the file loads with, its URL's: `glb`, `gltf`, `hdr`, `exr`, `zip`, `jpg`, `js`, `html`,
  `json`, `blend`, `usdz`, ... (a map set: its maps'). `load_as` when a plugin's loader opens it (above).
- `variant`: what tells it from the plain file of the same format, resolution and lod: `draco`, `ktx2`, `meshopt`,
  `quantized`, `webp`, `embedded`, `ibl` (Khronos' versions), `png` (ambientCG's PNG zips next to the JPG ones), `maps`
  (single map images), `studio` (Blender's shader ball for material studios), `facial` (all of a Rocketbox avatar's
  face shapes), ... None for the plain file.
- `resolution` (`1k`, `2k`, `1.5k`, `512`), `lod` (0 is the full model), `maps` (the image format of the maps in a zip),
  `map_urls` (a map set's images), `size`, `triangles`, `width`, `height`, `label`; anything else in its `metadata`
  (`entry` of a zip, `count`).

Two files of an asset must differ in format, variant, resolution or lod: that is what the asset link
`/api/v1/assets/<source>/<name>?format&variant&res&lod` picks a file by. The checks (below) refuse a set where they
don't.

### Blender files (`source: "blender"`: `lists/blender-demos.json`, `lists/preview-objects.json`)

The default file is a GLB that Blender exported itself, and `alt_files` holds the `.blend`. Both are made on a machine
with Blender and are in the samples bucket under `blender/` (uploaded before 2026-12-14):

- `blender-export-glb.py` exports the active scene with Blender's glTF exporter and writes a report of what the GLB
  can't hold (area lights, the world, hair, procedural materials, ...): `Blender -b <file> --python
  scripts/sample-assets/blender-export-glb.py -- --out <file.glb> --report <file.json>`.
- `blend-zstd.py` compresses a `.blend` the way Blender saves a compressed file (zstd with a seek table), and checks
  that it decompresses to the same bytes. Run it with the Python inside Blender, which has `zstandard`.

### The threepipe examples (`lists/examples.json`, `npm run assets -- render-examples`)

Every example in `examples/` (a folder with an `index.html`; the `_` folders are the repo's tools) is a `page` row,
`threepipe/example-<folder>`: its page on threepipe.org (the released build), its source on GitHub (`source_url`), tags
`example`, its category in examples/index.html and the plugins it shows, Apache-2.0, the authors from the folder's git
history. Its own script makes the rows (the list has `builder`, so `assets -- catalog` leaves it out):

1. `npm run assets -- examples-list` writes `lists/examples.json` from the index and the folders, and asks threepipe.org
   for each page: one that doesn't answer 200 (not released yet) is `broken` with the reason.
2. `npm run assets -- render-examples --out <out> [--only a,b]` opens each page in the GPU browser (as `render` does;
   `--browser launch --allow-software --scale 1` here on SwiftShader, for the recipes only) and writes its previews to
   `<out>/p/samples/threepipe/example-<folder>/`: the still at 1600 × 900 (`thumb-1600x900.webp`, the page at 800 × 450
   twice the pixels), its middle square at 512 and 1024 (`thumb-512.webp`, `thumb-1024.webp`), and a 16:9 video at 512
   and 1024 wide (`video-512.mp4`, `video-1024.mp4`). It writes `<out>/catalog.json` with the rows, and their `uses`
   links: the catalog's assets the page loaded, by their URL (or, for a copy in our buckets, by name). A page not
   released yet is rendered from dev.threepipe.org.
   - **The video is frame-exact**: `capture-clock.js` (an init script) stops the page's clock for the recording and
     steps it by 1/30 s per frame (`requestAnimationFrame`, `performance.now`, `Date.now`, and the timers set while
     recording: three.js' Clock, the viewer's timeline, Popmotion, an example's own loop and its waits follow it), so it is smooth however slow a frame is to capture.
   - **The recipe** of an example, `examples/<folder>/capture.json` (the options are in the script's header): its
     viewport, a query for its URL, which UI it shows, the steps before the still (click a label, drag or tap in the
     canvas, keys, type, upload or drop a file, scroll, wait for an event or a selector, set the camera, run a line in the
     page) and the video's steps. Without one: ready (the e2e's `_testFinish`), the UI panels hidden, the still once the
     progressive render has converged, and 8 s of the camera swinging 20° each way around its target (a loop).
3. `npm run assets -- examples-sheet --out <out> [--local]` makes a contact sheet to look at every still and video:
   `<out>/sheet/index.html` (with what each render found: ready or timed out, page errors, the assets it loaded) and the
   same as images (`sheet-NN.jpg`).
4. `npm run assets -- upload --out <out> --previews-only --apply`; then `assets -- render-examples --out <out> --rows released
   --no-render` (catalog.json with only the pages threepipe.org has: the insert checks each page's URL) and
   `assets -- insert --out <out> --remote --apply`. The examples not released yet go in after the release
   (`examples-list` again, then `--rows all`).

### Showcase examples (`lists/examples-showcase.json`: `add-example`, `fork-example`)

The examples that matter for threepipe's own code stay in `examples/` and run from the repo. The showcases live only in
the catalog: a page row whose code is an a/ folder, pinned to a released threepipe. Staff, and agents with a staff key
(`TP_CLOUD_KEY` in `~/.config/threepipe-cloud/.env`, from an access link: /account → Apps & keys), add them with two
commands:

- `npm run assets -- fork-example <catalog key or repo example folder> <dir>` copies an example to edit: a showcase's a/
  folder as it is, or a repo example made to run on its own (its TypeScript as JavaScript, the repo's builds in the
  import map as the latest release on jsDelivr, the shared `examples-utils` files it uses next to it). `fork.json` says
  what it came from.
- `npm run assets -- add-example <dir> --name <slug> --label "<label>" --category <category> [--tags a,b] [--license <SPDX>]
  [--author "<name>"] [--source <slug>] [--fork-of <key>] [--no-render] [--no-insert]` checks the folder (an
  `index.html`; every threepipe import an exact version npm has; nothing outside the folder: it says what to fix and
  changes nothing), uploads it as an a/ folder, adds or updates its entry in `lists/examples-showcase.json` (commit it:
  the row `threepipe/example-<slug>`, tags `example`, `showcase` and the category, `derived_from` the `--fork-of` row or
  fork.json's), renders its previews (the GPU browser, one client; a `capture.json` in the folder is its recipe), uploads
  them and writes the row. The same `--name` again updates it: a new a/ folder, the row pointing at it.
  `--no-render`: no previews yet; `--no-insert`: only the insert's checks.

### Microsoft Rocketbox (`npm run assets -- rocketbox`, `rocketbox/`)

[Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT, archived in 2022): its 115 avatars and 25
animals as `model` assets and its 471 animation clips as `animation` assets, source `microsoft-rocketbox`, named as
upstream (`Female_Adult_01`, `Dog_Beagle_01`, `f_walk_neutral_01`). Its own script, because the files are made here from
the FBX sources (in Blender) rather than copied. The conversion is ported from
[ch-bas/rocketbox-threejs](https://github.com/ch-bas/rocketbox-threejs) (MIT), credited on every row as a `tool`
author; its wiki explains the material fixes, the rig and the clips.

- `rocketbox.mjs` runs it all (its header has the sparse checkout of the sources and the options), `convert-model.py`
  and `convert-clip.py` are the Blender steps, `files.mjs` makes the files, `lib.mjs` has the steps on the glTF
  (tested in `tests/unit/rocketbox-catalog.test.ts`).
- An avatar or an animal has `<Name>-lod0.glb` (the default: the source's mesh, 1024 px textures), `-lod1.glb` and
  `-lod2.glb` (simplified with meshoptimizer: 512 and 256 px textures), `-lod0-2k.glb` (2048 px textures) and, for an
  avatar, `-facial.glb` (all 175 face shapes; the others keep ARKit's 52 and the 15 visemes). The sources have only the
  hipoly mesh (the authored lower levels are only in the 3ds Max files), so the levels are made from it: every level
  keeps the whole skeleton, the skin weights and the face shapes, and they share one skin (the same joints and inverse
  bind matrices: one skeleton can drive them all; checked). The simplifier works on a mesh's materials together, so
  their borders stay closed; it weighs normals, UVs and the movement of the lips and eyelids; hair cards, lashes and
  glasses stay whole. WebP textures and meshopt geometry: the files need the meshopt decoder.
- A clip is `<clip>.glb`: the skeleton of the avatar it is made on (`Female_Adult_01` for `f_` clips, `Male_Adult_01`
  for `m_`) and the clip, bound by bone names, so it plays on every avatar of its rig and every level of detail (the
  tracks of the face bones a few avatars lack are left out by three.js). Its `preview_on` link names that avatar (the
  viewer and its preview play it there), and the clip and every avatar it plays on have the tag
  `rig:rocketbox-female` or `rig:rocketbox-male` (the children play their gender's clips with the pelvis scaled by
  their `metadata.rig.clip_scale`); `rig`, `variant`, `root_motion`, `duration`, `loop` (its last frame is its first)
  and `speed` describe it. An avatar's `-facial.glb` is its file of `variant` `facial`.
- The files go to threepipe cloud as an `a/` folder per asset (its id is known before the upload, so the rows have the
  final URLs). `npm run assets -- rocketbox-check` loads every file with three.js in Node (skins, face shapes, levels,
  bounds, facing, and the clips on the bodies of their rig); `npm run assets -- upload --out <out>` uploads the
  folders and the previews (after the a/ folders are deployed), then `assets -- insert` writes the rows.

## Steps

1. **Build:** `npm run assets -- catalog --group <group> --out <out> [--src <cache>] [--only Name] [--limit N]`. This writes
   `<out>/catalog.json`, the copied files in `<out>/a/<id>/` (an a/ folder per asset; the older groups:
   `<out>/samples/`) and the source screenshots in `<out>/p/samples/`. Nothing is uploaded.
2. **Render the previews on a GPU** (a Mac, or the Mac's browser from here; see `render-catalog.mjs`'s header for the
   options): run the dev server and
   `npm run assets -- render --out <out> --page <dev server> [--models <URL of out>] --video-sizes 512,1024 --hevc-host local`.
   `--models` serves `<out>` before the upload: its `a/` and `samples/` folders stand in for the files' URLs. The
   renders stop on a software renderer (SwiftShader): a preview is never rendered without a GPU.
   - **Models:** stills at 512 and 1024; turntables on `#000000` (`video-<size>-dark.mp4`), on `#ffffff` (`-light`),
     and with alpha (WebM, and HEVC `.mov` on a Mac).
   - **Environments:** chrome and matte balls in front of the HDRI. It is their background, so there is one video per
     size (`render-hdris.mjs` makes their Poly Haven-like stills).
   - **Materials:** a sphere under the studio HDRI.
   - A finished render writes `.rendered` in its folder, with the counts for formats read on the page. A rerun skips
     what is done (`--force` redoes it), and a rebuilt `catalog.json` gets the URLs and counts back from the folders.
3. **Look at the results** before the upload: an a/ folder can't change once it is there.
4. **Upload:** `npm run assets -- upload --out <out> --apply`: each a/ folder (its id checked against the one the
   server answers) and the previews to `p/samples/` (these can be redone). Without `--apply` it checks the folders.
5. **Write the rows:** `npm run assets -- insert --out <out> --remote --token-file <.prod.vars> --apply [--purge]`.
   Without `--apply` it only checks (below); `--remote` checks every URL on the web instead of in `<out>`, and looks up
   on the catalog the assets a link names outside the set. Each asset goes through `POST /api/v1/catalog/assets`
   (below) with its outgoing links, a link's target written first; `--purge` purges the catalog's cached responses
   once at the end. A failed request writes none of its assets and links, and the run lists what is left: run it again
   (it replaces in place, the links too: a link removed from the set goes).
6. **Old previews:** after a new render is uploaded and the rows are written, delete the files that no row uses with
   `DELETE /api/v1/uploads/<path>` and the cloud key. They then answer 410.

## The tables

`catalog.json` keeps the older shape of a row: JSON text columns and the files in `metadata.files`.
`catalog-tables.mjs` turns a row into what the cloud stores (`toAsset`), and every script writes through
`POST /api/v1/catalog/assets` with the admin token or a staff member's key (`TP_CLOUD_KEY`, from the environment or `~/.config/threepipe-cloud/.env`: `insert` uses it when no admin token is given; the scripts that read the tables, `migrate-*`, `patch-*` and `rename-source`, need the admin token, since the table API refuses keys): an asset's row, its files, tags and parts in one D1 batch. A
rewritten asset keeps its id and created; its files, tags and parts are replaced, and its outgoing links when the
request has them (assets -- insert sends them). From the row it takes:

- `status` from our markers (above); the tags normalised (trimmed, lower-case).
- `commercial` (1, 0, or empty when not known) and `attribution` (1 when the licence asks for credit, or isn't known)
  from the SPDX expression: AND needs every part to allow it, OR any. CC0, the Unlicense: commercial, no credit. CC BY,
  BY-SA, BY-ND (also `LicenseRef-CC-*`), MIT, Apache, BSD, GPL, `LicenseRef-PDL-1.0`, `LicenseRef-Web3D-Savage`, `LicenseRef-NASA-Media`:
  commercial with credit. NC, the testing-only licences (`LicenseRef-3DRT-Testing`, `LicenseRef-CRYENGINE-Agreement`)
  and a bought model for threepipe's own pages (`LicenseRef-Bought-Threepipe-Only`, also `hidden`):
  not commercial. `LicenseRef-LegalMark-*` (a trademark notice) decides neither. Any other licence: commercial not known.
- the files out of `metadata.files`, the default first, with `format` and `variant` (above; `fileShape` reads the
  shape of before too); its `parts` as they are. The endpoint sets `key` (`<source>/<name>`), `files_main` and the tag
  rows.

Before anything is written, every asset is checked as the Worker checks it (`assetProblems`): its kind and status, a
slug source and name, http(s) URLs only (the asset's, its files', previews' and parts'), an SPDX licence, authors as
`{name, role, kind, url?, credit?}`, normalised tags and known facets, one default file that is the `url`, files a
stable link can tell apart, and no URL of another asset in its metadata (an animation's model is a `preview_on` link).
The links: a relation of `CATALOG_RELATIONS`, both ends in the set or in the catalog, one `preview_on` per animation.

The catalog tables are admin-only to read too, so every script sends the token (`--token-file`). Other scripts:

| Script | Does |
|---|---|
| `npm run assets -- migrate-schema` | converts the catalog of before 2026-12-10 (`set_name`; kinds hdri, scene, texture; files in metadata; status tags) to kinds, sources and parts, and reports what changes: dry run by default (below) |
| `npm run assets -- upload` | uploads a build's a/ folders and previews (step 4) |
| `npm run assets -- rename-source` | a source under a new name, with its files, tags, parts and links, and how much its assets were used |
| `npm run assets -- patch-generators` | stages the generators' build as an a/ folder (`--build`), and gives assets already in the tables (or a pending set, `--rows`) their generator pinned by hash (the migration and `--convert` pin with `--generators`): `metadata.generator` `{url, sha256, chunks: [{url, sha256}], load_as, seed}`, the module and every chunk it imports, which /catalog loads with that integrity |
| `npm run assets -- patch-material-parts` | gives the materials already in the tables their maps as parts (kind texture: role, size, a 256 px thumbnail, the map's URL), as a model's textures are: Poly Haven's 1k JPEG maps from its API, ambientCG's single-file maps; `--apply` uploads the thumbnails, writes the rows and purges the catalog's cache |
| `npm run assets -- patch-ambientcg` | adds ambientCG's single files to its assets already in the tables |
| `npm run assets -- migrate-authors` | authors as objects (done in December 2026; kept for older exports) |

## The catalog deploy (the migration of 2026-12-14)

The order (services/cloud/README.md has the Worker's side): export production → deploy → a/ uploads → migrate →
inserts. Nothing may write the catalog between the export and the migration. The Worker refuses a procedural model
whose `metadata.generator` is not pinned by hash, and /catalog runs a module only when its a/ URL and sha256 match:
the migration and the inserts write the generators pinned to the a/ folder of their build (`G` below:
`https://files.threepipe.org/a/d985790a6625dea0/`, staged in `tmp/generators-2026-12-14/a/d985790a6625dea0` by
`assets -- patch-generators --build`), so that folder is uploaded before them. Done 2026-12-15. A rerun (or a convert)
today pins to the current build instead, `https://files.threepipe.org/a/3b718d36386fb195/` (staged in
`tmp/generators-2026-12-16/a/3b718d36386fb195`): a write refuses a folder that is no longer in `GENERATOR_FOLDERS`.

1. **Export**, right before the deploy, with the admin token (an anonymous read of the table API can be an answer the
   edge cached, so stale): `npm run assets -- migrate-schema --export tmp/catalog-export-<date> --token-file <.prod.vars>`.
   It saves `assets.json`, `links.json` and `export.json` (when, from where, the counts) and writes nothing. It is the
   only copy of the rows the migration deletes: keep it until the read-back passes.
2. **Check it:** `npm run assets -- migrate-schema --from tmp/catalog-export-<date> --generators G --generators-dir tmp/generators-2026-12-14/a/d985790a6625dea0`
   says what the migration writes: kinds, sources, re-keyed rows, bucket copies moved to their sources, statuses, files
   by format and variant, links by relation, the generators pinned, and any problem (a row with a problem stops `--apply`).
3. **Deploy** the Worker (it renames `set_name` to `source` and adds the columns and tables) with the a/ folders (#327).
4. **a/ uploads** (`npm run assets -- upload --out <dir> --apply`: each folder's id checked against the server's): the
   generators (`tmp/generators-2026-12-14`), the research scenes of v1.3.0 (`tmp/research-2026-12-14`), the 3D Viewer's
   samples (`tmp/viewer-samples-2026-12-14`) and Rocketbox (`tmp/rocketbox/rows`). Their previews are on p/ already.
5. **Migrate:** `npm run assets -- migrate-schema --from tmp/catalog-export-<date> --generators G --token-file <.prod.vars> --apply --purge`
   (the generators' hashes are read from G, uploaded in step 4). It writes every asset, deletes the export's rows it
   replaced (old keys, the embedded textures) and the files, tags, parts and links of keys of the export that no asset
   has now, writes the export's links by their new keys, and reads every asset back. It refuses to run when the tables
   hold rows of the old shape that are not in the export (written after it: export again).
6. **Inserts** (`npm run assets -- insert --out <dir> --remote --token-file <.prod.vars> --apply`), each checked first
   without `--apply` (`--remote` checks every file on the web and looks up on the migrated catalog the assets a link
   names outside the set): the 41 models' previews (`tmp/catalog-previews-41`), the glass assets' new previews
   (`tmp/catalog-glass`), batch-2 with the props gallery (`tmp/models-batch2/rows-2026-12-14`: converted with
   `--convert … --from <export> --generators G`, below), the viewer samples, the research scenes, Rocketbox. Then
   `POST /api/v1/catalog/purge` once (`--purge` on the last).

`assets -- patch-generators` is for later: a new build of the generators (`--build`, upload, then `--base <its a/ URL>`
pins the rows in the tables). /catalog runs scripts only from the folders in `GENERATOR_FOLDERS`
(services/cloud/src/catalogRules.ts; the page's CSP), and a catalog write refuses a generator outside them: add the new
folder's id there and deploy before the rows point at it; once no row uses the old folder, take it out. Done once:
2026-12-16's build (`3b718d36386fb195`, update only for the models that change over time), rows switched 2026-12-18.
The p/generators/v1/ copies stay for now; no row points at them after step 5.

**A rerun** of step 5 with the same export gives the same tables for the export's assets and links. Rows and links
other inserts wrote since are left as they are, except that an asset of the export an insert updated since is written
back as the export has it: run those inserts again after a rerun (they replace in place).

**Rows built before 2026-12-10** (`set_name`, kinds scene and hdri, links by the old keys, like batch-2's
`tmp/models-batch2/rows/catalog.json`): `npm run assets -- migrate-schema --convert <catalog.json> --to <dir> --generators G`
converts them by the migration's own rules (their generators pinned to G) into `<dir>/catalog.json` for `assets -- insert`; with `--from <export>`, an asset the
export has too keeps the export's links from it (an insert replaces an asset's links: batch-2's gallery links the 77
models of the export and its 20 new ones). `assets -- insert` refuses the old shape.
