---
prev:
    text: 'Loading Files'
    link: './loading-files'

next:
    text: 'Shape Grammars'
    link: './grammars'
---

# Sample Asset Catalog

threepipe cloud keeps a public catalog of sample assets: models from the
[Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets), the
[glTF research scenes](https://github.com/ErfanMo77/gltf-research-scenes), [Poly Haven](https://polyhaven.com) and threepipe's own
(procedural models, 22 procedural worlds such as dioramas, a cathedral and a riad, demos and tests); HDRIs and materials from
[Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com). Each one comes with a thumbnail, its licence and
credit, and counts to filter on (size, triangles); models also have turntable videos.

The catalog is an API you can query from any app, script or agent, with no key. It holds no files, only URLs: you
find assets with a query, then load each file from its URL. Browse it at
[cloud.threepipe.org/catalog](https://cloud.threepipe.org/catalog).

It holds about 4,700 assets (December 2026): 356 models (22 of them worlds), 1,440 environments, 2,919 materials and 2
pages, and the 1,319 textures inside 210 of the models. More sources are being added.

## What an asset is

An asset is a **kind**, a **source**, **tags**, **files**, and a **licence** with its credit. It is named
`<source>/<name>`: `khronos/DamagedHelmet`, `threepipe/tile_harbour`, `poly-haven/venice_sunset`.

- **Kind:** the viewer that shows it. Any format can be in any kind: the format only picks the loader.

  | Kind | Viewer (on /catalog) | Formats |
  |---|---|---|
  | `model` | a 3D view, with a generator's parameters when it has one | glb, gltf, fbx, obj, ply, stl, usdz, drc, 3dm, splats, 3D tiles, ... |
  | `material` | the material on a shader ball, with shapes and lights | a Poly Haven material glTF (`phmatgltf`), an ambientCG zip (`acgzip`) |
  | `environment` | the map around a chrome and a matte ball, with its exposure | hdr, exr, or an image: jpg, png, webp |
  | `texture` | the image | jpg, png, webp, ... |
  | `page` | something you open and use on the web, in a frame, with a link to open it (a game, a demo, an app, a tool, a gallery; tags say which). A site that refuses a frame (`metadata.frame: false`) shows its still and video | html, md |
  | `animation` | the clip, played on the model its `preview_on` link names | glb, gltf (a skeleton and its clip) |
  | `image` | the picture, large and zoomable; a sequence (render frames) plays and scrubs | png, jpg, webp, avif, gif, svg |
  | `file` | what a browser shows of it (text, markdown and code as text, a PDF, video and audio), its Download button and its stable link | any (its extension) |
  | `preset` | settings an app applies to what is open in it, with a button to open it there (`metadata.preset`: `{app, type}`): a lighting rig of [Photo Studio](https://studio.threepipe.org), `photo-studio` and `lighting` | json |
  | `link` | something you read, watch or download elsewhere (a book, a paper, a tutorial, a course, an article, a video, a talk, a repo, docs, a tool, a dataset, an asset pack): its cover, what it is (`metadata.resource`: `{type, year?, publisher?, isbn?, doi?, cost?: 'free' \| 'paid', language?}`, `type` one of those) and a link to it | any (a URL) |

- **Source:** who made it, or the collection its maker publishes it in under its licence: `threepipe` (our own),
  `poly-haven`, `ambientcg`, `khronos`, `gltf-research-scenes`, `blender`, `threejs`, `sketchfab`, `microsoft-rocketbox`, ... (`summary` lists
  them with their labels). The makers themselves are the `authors`.
- **Tags:** what it is and what it has: `world`, `generator`, `demo`, `test`, `animated`, `transmission`, facets like
  `style:gothic` (below). What an asset is, a world or a generator, is a tag, not a kind.
- **Files:** `url`, the default file, and `files`, every file of it (other formats, variants, resolutions, levels of
  detail).
- **Licence and credit:** `license`, `authors`, `source_url`, and `commercial` and `attribution`, read from the licence.
- **Status:** `ok` for every asset a list shows by default (below).

## Finding assets

The API is at `https://cloud.threepipe.org/api/v1/catalog/`:

| Endpoint | Returns |
|---|---|
| `GET …/assets?kind=…&source=…&tag=…&q=…&order=…&limit=…` | `{items, next}`: a page of cards (below), and the cursor of the next page |
| `GET …/assets/<source>/<name>` | one asset: its card with `source_url`, `metadata`, `files`, `tags`, `parts` and `links` |
| `GET …/assets/<source>/<name>/files` | `{files}`: only its files |
| `GET …/parts?kind=texture&role=…` | `{items, next}`: what is inside the assets' files, across assets (below) |
| `GET …/tags?prefix=…&kind=…&source=…&status=…&order=…&limit=…` | `{items: [{tag, n}], facets}`: the tags in use with how many assets have each, and the facets' vocabulary (below) |
| `GET …/summary` | `{total, kinds, sources, statuses, source_info}`: how many assets of each kind and source, and the sources' names, home pages and notes |
| `GET …/sources`, `GET …/licenses` | `{items}`: the sources' names, and the licences with terms of their own (`LicenseRef-…`): name, terms, `commercial`, `attribution`. An asset has its own as `license_info` |

Every error of the API (`/api/v1/catalog/…` and the asset links) has one shape, `{code, message, data}`: the HTTP status,
what went wrong, and what helps (a missing file's answer lists the files there are in `data.files`).

```ts
const API = 'https://cloud.threepipe.org/api/v1/catalog'
const query = new URLSearchParams({kind: 'model', commercial: '1', tag: 'animated', order: 'size', limit: '20'})
const {items} = await fetch(`${API}/assets?${query}`).then(r => r.json())

const model = await viewer.load(items[0].url) // a model: load it like any other file
```

From a shell:

```bash
curl -s 'https://cloud.threepipe.org/api/v1/catalog/assets?kind=model&order=-triangles&limit=10'
```

### The list's parameters

| Parameter | |
|---|---|
| `kind` | `model`, `material`, `environment`, `texture`, `page`, `animation`, `link`, `image`, `file` or `preset` |
| `source` | who made it: `threepipe`, `poly-haven`, `ambientcg`, `khronos`, ... |
| `tag` | assets with this tag; repeat it for assets with all of them: `tag=style:cycladic&tag=size:large` |
| `not_tag` | assets without this tag (repeat it: none of them) |
| `commercial` | `1`: the licence allows commercial use; `0`: it doesn't; `unknown` |
| `attribution` | `0`: the licence asks for no credit; `1`: it does (or isn't known) |
| `key` | one asset by `<source>/<name>`; repeat it for several (up to 100) |
| `q` | text in the label or the name, a whole tag, or a facet's value (`q=gothic` finds `style:gothic`) |
| `status` | `ok` (the default), `wip` or `broken` (below); `hidden`, `pending` and `all` for threepipe's admins |
| `order` | `name` (the default), `created`, `size`, `triangles`; a `-` first for largest or newest first: `-created` |
| `limit` | cards per page, up to 100 (50 without it) |
| `cursor` | the `next` of the page before: the page after it. `next` is `null` on the last page |
| `count` | `1` adds `total`, how many assets match |

| Find | Query |
|---|---|
| Models | `kind=model` |
| threepipe's worlds | `kind=model&tag=world` |
| threepipe's procedural models, built live with their parameters | `source=threepipe&tag=generator` |
| Free to use for anything, no credit | `commercial=1&attribution=0` |
| Commercial use allowed (credit may be needed) | `commercial=1` |
| By tag | `tag=transmission` |
| Assets that share a look (facets, below) | `tag=style:cycladic&tag=size:large` |
| One source, newest first | `source=poly-haven&order=-created` |
| By name | `q=helmet` |
| Made with AI | `tag=ai-generated` (only AI authors, or its source says so), `tag=ai-assisted` (with people) |
| A few assets you know | `key=khronos/DamagedHelmet&key=poly-haven/courtyard` |

Every page of a source or a list, one after the other:

```ts
const all = []
let cursor = ''
do {
    const page = await fetch(`${API}/assets?source=poly-haven&limit=100${cursor ? '&cursor=' + cursor : ''}`).then(r => r.json())
    all.push(...page.items)
    cursor = page.next
} while (cursor)
```

## An asset

A card (an item of a list) has these fields; one asset (`…/assets/<source>/<name>`) adds `source_url`, `metadata`,
`files`, `tags`, `parts` and `links`. JSON fields come parsed.

| Field | |
|---|---|
| `kind`, `source`, `name` | the viewer that shows it, who made it, and its name there |
| `label` | the name to show |
| `url` | the default file to load (with `fileExtension: load_as ?? format` of its file) |
| `files_main` | every resolution of the default file's format and variant, smallest first: `[{resolution, size, url, format, load_as?}]`; the default file alone when it has no resolution (most models) |
| `thumb_url` | a square still, 512 px |
| `video_url` | a 512 px video: a model's turntable on black, a material's light turning around it |
| `size` | bytes of the file to load (all its files, for a glTF with separate files) |
| `triangles`, `poly` | triangle count, and `low` / `mid` / `high` |
| `tags` | what it is and what it has (below) |
| `license` | an [SPDX](https://spdx.org/licenses/) expression like `CC-BY-4.0`, or `CC-BY-4.0 AND CC0-1.0` for an asset whose parts have different licences. Empty when not known |
| `commercial`, `attribution` | what the licence allows (below) |
| `authors` | `[{name, role, kind, url?, credit?}]` (below) |
| `created`, `updated` | when the asset was added and last changed |
| `source_url` | where it comes from |
| `metadata` | the rest (below) |
| `files` | every file of the asset, the default first (below) |
| `parts` | what is inside its file: the textures of a model (below) |

Cards also carry `key` (`<source>/<name>`, the same name in one field) and `status`, and one asset its `links` to
other assets (below).

`status` is one of:

| Status | |
|---|---|
| `ok` | listed: what a list returns unless asked for others |
| `wip` | it shows, but not right yet (a threepipe issue; `metadata.wip` says what) |
| `broken` | it doesn't load or render (`metadata.broken` says why) |
| `hidden` | left out of lists: a copy of an asset the catalog has from its source (`metadata.hidden`, and a `variant_of` link to it) |
| `pending` | added by someone, waiting for review |

Only threepipe sets it, with the reason in `metadata`; a source's own tags never do (ambientCG's tag `broken` means broken
tiles, and stays a tag).

A card in an app, with the resolution picked from `files_main`:

```ts
const env = (await fetch(`${API}/assets?kind=environment&limit=1`).then(r => r.json())).items[0]
const file = env.files_main.find(f => f.resolution === '1k') ?? env.files_main[0]
await viewer.setEnvironmentMap(file.url, {fileExtension: file.load_as ?? file.format, setBackground: true})
```

### Files

`files` (and `…/files`) lists every file of an asset: other formats and variants, resolutions, levels of detail, map
sets, generator modules, the source `.blend` next to its GLB. Each has the fields it needs:

| Field | |
|---|---|
| `format` | the extension the file loads with, its URL's: `glb`, `gltf`, `hdr`, `exr`, `zip`, `jpg`, `js`, `html`, `json`, `blend`, `usdz`, ... |
| `variant` | what tells it from the plain file of the same format, resolution and lod: `draco`, `ktx2`, `meshopt`, `quantized`, `webp`, `embedded`, `ibl` (Khronos' versions), `png` (ambientCG's PNG maps next to the JPG ones), `maps` (single map images), `studio` (Blender's shader ball for material studios), ...; none for the plain file |
| `url` | the file (a map set has `map_urls` instead) |
| `is_default` | `true` for the asset's `url` |
| `resolution`, `width`, `height` | `1k`, `2k`, `1.5k`, `512`, ...; pixels |
| `lod`, `triangles` | level of detail (0 the finest) and its triangles |
| `size` | bytes |
| `label` | what it is, in words |
| `load_as` | the extension to load it with when a plugin's loader opens it: `phmatgltf` (a Poly Haven material), `acgzip` (an ambientCG zip), `tpgen` (a generator module), `tileset` (a 3D tileset) |
| `maps` | the image format of the maps in a material zip: `jpg` or `png` |
| `map_urls`, `normal_convention` | a map set: `{color, normal, roughness, displacement, ao?, metalness?, opacity?}`, and `opengl` or `directx` |
| `metadata` | anything else: `entry` (the file in a zip to open), `count` (how many files it is) |

Load a file with `fileExtension: file.load_as ?? file.format`. A zip (`format: 'zip'`) opens the file it holds.

#### Stable links

`https://cloud.threepipe.org/api/v1/assets/<source>/<name>` redirects (302) to the asset's default file, wherever it is
(threepipe's buckets or the source). Use it when you want a link that keeps working if the file moves, for example when
threepipe starts hosting a file it links to today. `format`, `variant`, `res`, `lod` and `version` pick another file
(any of them left out: the plain file, the default's resolution, lod 0, the latest version); a 404 lists the files
there are in `data.files`:

```ts
await viewer.setEnvironmentMap('https://cloud.threepipe.org/api/v1/assets/poly-haven/venice_sunset?format=exr&res=2k', {fileExtension: 'exr'})
await viewer.load('https://cloud.threepipe.org/api/v1/assets/threepipe/alligator?lod=1', {fileExtension: 'glb'})
await viewer.load('https://cloud.threepipe.org/api/v1/assets/khronos/DamagedHelmet', {fileExtension: 'glb'}) // the default file, a GLB
```

The link has no file extension, so pass `fileExtension` (the file's `load_as`, or its `format`). It suits a file that
holds everything (most GLBs, an HDR or EXR, a zip): a glTF or a GLB (Kenney's) whose `.bin` and textures are files next to it (Khronos' glTF
versions, Poly Haven's material glTFs) loads them relative to the URL it was given, the link's, so load those from
the file's own `url`. It works anonymously
and with an access key. Each request through a link is counted, misses too (which assets and files are used: the
most used are the ones threepipe will host), so prefer the file's own `url` in a loop that loads it often.

### Authors

```json
[
  {"name": "Rico Cilliers", "role": "author", "kind": "person", "url": "https://polyhaven.com/all?a=Rico%20Cilliers", "credit": "All"},
  {"name": "Daniel Greenheck", "role": "tool", "kind": "person", "url": "https://github.com/dgreenheck/ez-tree", "credit": "EZ-Tree"},
  {"name": "mrdoob", "role": "original", "kind": "person", "credit": "Codevember 2026 / 18"}
]
```

- `role`: `author`, `co-author`, `original` (the asset is a port or a derivative of their work) or `tool` (what
  generated it).
- `kind`: `person`, `organisation` or `ai`. A row with an AI author has the tag `ai-generated` (only AI authors, or its source says so) or
  `ai-assisted` (with people).
- `credit`: the source's own words for the contribution, when it has them (Poly Haven's `All`, `Photography`; the
  year of a copyright line).

Credit for a CC BY asset is the names of its `author`, `co-author` and `original` entries, with `source_url`.

### Tags

- **What the model uses:** `textured`, `animated`, `skinned`, `morph`, `camera` (it has its own cameras), `lights`,
  `unlit`, `variants` (glTF material variants), and the glTF material extensions by name: `transmission`, `volume`,
  `ior`, `specular`, `clearcoat`, `sheen`, `iridescence`, `anisotropy`, `dispersion`, `emissive_strength`,
  `diffuse_transmission`, `pbrspecularglossiness`. Tags are lower-case.
- **How the file is compressed:** `draco`, `meshopt`, `quantized`, `ktx2` (in the file, or one of its `files`);
  `lods` when `files` has levels of detail.
- **What it is:** `world` (a procedural world or diorama, a model), `generator` (built live by threepipe's
  RuntimeGeneratorPlugin), `procedural`, `world-asset` (a model the worlds use), `demo`, `test`, `gallery`, `scan`.
- **From the source:** Khronos's own tags (`core`, `showcase`, `testing`, `pbrtest`, `video`, `written`, `issues`,
  `extension`), `research` for the research scenes, Poly Haven's categories.
- **Facets:** prefixed tags for assets that share a look, to fetch them together and build a scene:
  `category:` (`tree`, `building`, `furniture`, `vehicle`, ...), `style:` (`cycladic`, `gothic`, `japanese`,
  `industrial`, ...), `setting:` (`coastal`, `forest`, `urban`, `interior`, ...), `era:` (`ancient`, `medieval`,
  `modern`, ...), `size:` (`tiny` under 0.3 m, `small` under 1.2 m, `medium` under 4 m, `large` under 20 m, `huge`),
  `material:` (`stone`, `wood`, `metal`, ...), `palette:` (`warm`, `cool`, `white`, ...), and the open facets `rig:` and `kit:` (any
  slug: `rig:` the skeleton a model has and an animation is made for, a clip plays on the models with its rig tag; `kit:` the
  kit a model is a piece of, e.g. `kit:kenney-city-kit-roads`). The procedural models and the
  avatars have them; the other assets follow. `tag=style:cycladic&tag=size:large` finds the large Cycladic ones, and
  `…/tags?prefix=style:` lists the styles in use. The values are a fixed list
  ([`facets.mjs`](https://github.com/repalash/threepipe/blob/master/scripts/sample-assets/facets.mjs); `…/tags` sends it
  as `facets`).

`…/tags` lists the tags in use, `{items: [{tag, n}], facets}`: `n` is how many assets have the tag, the most used first
(`order=tag`: by name), up to `limit` (100 by default, 1,000 at most). `prefix` keeps the tags that start with it
(`prefix=style:` → the styles), `kind`, `source` and `status` (as in the list) count only those assets. `facets` is the
vocabulary, `{category: ["tree", …], style: […], …, rig: null}`: each facet's values, `null` for an open facet whose value
is any slug.

```bash
curl -s 'https://cloud.threepipe.org/api/v1/catalog/tags?prefix=style:&kind=model'
# {"items":[{"tag":"style:americana-1950s","n":16},{"tag":"style:mediterranean","n":16},…],"facets":{…,"rig":null}}
```

A status is not a tag: `wip`, `broken` and `hidden` are `status` (above).

### `metadata`

| Key | |
|---|---|
| `thumbnails` | `[{url, width, height, size, layout?}]`: the stills at 512 and 1024 px (an environment also 1024 × 768, `layout: 'polyhaven'`) |
| `videos` | `[{url, size, background, color, …}]`: the turntables of a model, a material's light turning (below) |
| `screenshots` | `[{label, url}]`: images that came with the source |
| `views` | the model's own cameras `[{name, position, target, yfov, …}]`; the first one is the view of the thumbnail |
| `animations`, `play` | the clips and their lengths, and the ones the video plays |
| `vertices`, `meshes`, `materials`, `textures`, `extensions` | more counts, and the glTF extensions used |
| `changes` | what we changed from the source (for example compressed to fit the upload limit) |
| `wip`, `broken`, `hidden` | why its status is that |
| `license_note` | the source's words about the licence, when they need more than the SPDX expression |

The files are not in `metadata`: they are `files`.

### Previews

An asset's previews are in one folder, `https://files.threepipe.org/p/samples/<source>/<name>/`. Assets added before
December 14 2026 keep the folder their URLs have: the source's name when they were added (threepipe's are in `models`,
`scenes`, `demos`, `minimal`, `tests`; the worlds' Poly Haven scans in `ssgi-worlds/v1`). Take the URLs from the asset
(`thumb_url`, `video_url`, `metadata.thumbnails`, `metadata.videos`) rather than building them:

| File | |
|---|---|
| `thumb-512.webp`, `thumb-1024.webp` | the still, on a transparent background (an environment: its panorama over the spheres it lights) |
| `thumb-1024x768.webp` | an environment's still in Poly Haven's layout |
| `thumb-1600x900.webp` | a threepipe example's still (a page, tag `example`): the page at 16:9; its `thumb-512` and `thumb-1024` are the middle square of it |
| `video-512-dark.mp4`, `video-512-light.mp4` | a model's turntable on `#000000` and `#ffffff` (also at 1024) |
| `video-512-alpha.webm` | with transparency (VP9; Chrome, Firefox) |
| `video-512-alpha.mov` | with transparency for Safari (HEVC) |
| `video-512.mp4` | a model that has its own background, or a material: the light turning around the shader ball; a threepipe example's video, 16:9 (512 × 288, and `video-1024.mp4` at 1024 × 576: `metadata.videos` has the sizes) |

`video_url` is `video-512-dark.mp4` (or `video-512.mp4`): replace `-dark` with `-light` for the light one. The
background of the solid videos is added after rendering, so nothing in the model reflects it. Previews may be rendered
again (a new threepipe, a better camera), so link to the asset rather than to a preview file.

### Parts: the textures inside a model

A model's `parts` are the textures inside its file: one per texture and the material slot it fills (`role`:
`baseColor`, `normal`, `metallicRoughness`, `occlusion`, `emissive`, or `extension` for a material extension's texture;
an ORM map is a part for each slot). Each has its `name` in the file, `width` and `height`, a 256 px `thumb_url`, and in
`metadata` the `hash` of the image (the same image in several models has the same hash) and its `size` in bytes. They are
not files of their own: the model's `url` loads them all.

`…/parts` searches them across assets, by asset in the order written, with the cursor paging of the list:

```bash
curl -s 'https://cloud.threepipe.org/api/v1/catalog/parts?kind=texture&role=normal&limit=20'
```

| Parameter | |
|---|---|
| `kind` | `texture` (the default; the only kind for now) |
| `role` | the slot: `baseColor`, `normal`, ... |
| `asset` | the parts of one asset, by its key |
| `q` | text in the part's name |
| `limit`, `cursor`, `count` | as in the list |

Each item has the part's fields with its `asset` (the key), and the asset's `asset_label`, `asset_kind`, `license`,
`commercial` and `attribution`: the licence of a texture is its model's.

## Environments, materials, procedural assets, animations, images and files

- **Environments** (`kind=environment`, the HDRIs): `url` is a 2k HDR (Poly Haven), or ambientCG's single EXR of
  1536 × 768 (its downloads are zips: every one is in `files`, `format: 'zip'`, `load_as: 'acgzip'`, with its 6144 ×
  3072 EXR); every resolution and format is in `files`. `metadata.light` describes the light: `sunElevation` and `sunAzimuth` (degrees), `sunShare` (how
  much of the light comes from the sun: near 0 overcast, over 0.5 a hard sun), `stops` (dynamic range) and `kelvin`.
  `metadata.exposure` is the exposure its preview was rendered with. Use one as the environment:
  ```ts
  const [file] = env.files_main // the smallest
  await viewer.setEnvironmentMap(file.url, {fileExtension: file.load_as ?? file.format, setBackground: true})
  ```
- **Materials** (`kind=material`): `url` is a Poly Haven material glTF (1k) or an ambientCG zip (1K-JPG; the PNG ones
  are `variant: 'png'`), loaded with `fileExtension: file.load_as` (`phmatgltf`, `acgzip`) as a PhysicalMaterial.
  `phmatgltf` loads with threepipe 0.7's core (it moves to `PolyhavenMaterialLoadPlugin` of
  `@threepipe/plugins-extra-importers` in its next release); `acgzip` needs `AmbientCGLoadPlugin`, which comes with the
  next release of `@threepipe/plugins-extra-importers` (0.2.7, the one on npm, doesn't have it). An ambientCG material
  also lists its preview maps as single files: one file with `format: 'jpg'`, `variant: 'maps'` and `map_urls`
  (`color`, `normal` in DirectX convention, `roughness`, `displacement`, and for some `ao`, `metalness`, `opacity`;
  1024 × 2048 JPEG), which any app can load without the plugin.
- **Procedural assets** (tag `procedural`): generated by code, with each level of detail in `files` (tag `lods`) and
  `metadata.params` documenting the parameters. A model with the tag `generator` has `metadata.generator`: its module,
  built live with its parameters by threepipe's RuntimeGeneratorPlugin (`viewer.load(generator.url, {fileExtension: 'tpgen',
  params, seed})`; in `files` it is the `js` file with `load_as: 'tpgen'`). It is pinned by hash:
  `{url, sha256, chunks: [{url, sha256}], load_as, seed}` names the module and every module it imports, in an `a/`
  folder that never changes, so a page can load them with that integrity. The plugin is not in a threepipe release yet:
  until it is, load `url`, the baked GLB, which works in any viewer. A world (tag `world`) is a model like any other; the galleries of the worlds are pages.

- **Animations** (`kind=animation`): a skeletal clip in a file of its own: the skeleton it was made on (no mesh) and the
  clip. Its tracks bind by bone name, so any model with those bones plays it: the models with its `rig:` tag. Its
  `preview_on` link names the model it was made on, which the viewer and the preview video play it on. `metadata` also has `rig`,
  `duration`, `loop`, `root_motion` (`none`: in place; `xy`: the hips travel on the ground, `speed` in m/s; `xyz`: they
  travel and change height, `turn_deg` for a turn) and `category`. Play one on a model:
  ```ts
  await viewer.addPluginSync(GLTFMeshOptDecodePlugin).initialize() // the Rocketbox files are meshopt-compressed
  viewer.addPluginSync(GLTFAnimationPlugin)
  const clip = (await viewer.import(asset.url)).animations[0] // asset: kind animation
  // the model of its preview_on link (`asset` read from …/catalog/assets/<source>/<name>), or any model with its rig: tag
  const on = asset.links.uses.find(l => l.relation === 'preview_on').asset
  const model = await viewer.import(`https://cloud.threepipe.org/api/v1/assets/${on}`, {fileExtension: 'glb'})
  model.animations = [clip]
  viewer.scene.addObject(model)
  viewer.getPlugin(GLTFAnimationPlugin).playAnimation()
  ```
- **Images** (`kind=image`): a picture shown as itself (concept art, a UI concept, a reference sheet, a render), in a
  browser image format: `png`, `jpg`, `webp`, `avif`, `gif` or `svg` (an HDR or EXR is an environment, a KTX2 a texture).
  `metadata.width` and `height` are its size; more files are other sizes of it. A **sequence** (render frames) is one
  image with `metadata.frames: {count, fps}`: its `files` are the frames in order (up to 1,000), the first the default
  (`url` and the stable link give it). Load one as a texture with `viewer.load(asset.url)`, a sequence's frames with
  `…/assets/<source>/<name>/files`.
- **Files** (`kind=file`): anything else, to download: code, docs, data, zips, video, audio. Its `format` is the
  extension of its url; `metadata.view` says how a browser shows it, set by the catalog from the format: `text` (code,
  data and html as text, never run), `markdown`, `pdf`, `video`, `audio`, or `download` (a browser can't show it: a zip,
  a `.blend`). Download it from its `url`, or by its stable link `https://cloud.threepipe.org/api/v1/assets/<source>/<name>`.
  The formats and views are listed in `scripts/sample-assets/kind-files.mjs`.
- **Microsoft Rocketbox** (`source=microsoft-rocketbox`, MIT): 115 avatars and 25 animals (`kind=model`, tags `avatar`,
  `animal`) and 471 animations made on the avatars' two Biped rigs (tags `rig:rocketbox-female`, `rig:rocketbox-male`,
  on the clips and on the avatars that play them: `kind=animation&tag=rig:rocketbox-female` and
  `kind=model&tag=rig:rocketbox-female`). Each model has its levels of detail in `files` (`lod` 0 to 2, one skeleton:
  any clip plays on any level), a 2048 px resolution, and for an avatar a file with all 175 face shapes (`variant:
  'facial'`; the others keep ARKit's 52 and 15 visemes). An avatar's `metadata.rig.clips` says which rig's clips it
  plays; a child plays its gender's, with the pelvis track scaled by `rig.clip_scale`. The files are in a/ folders of
  threepipe cloud.

Environments and materials are linked where their source hosts them (with CORS); their thumbnail is the source's own
preview until threepipe's render of it replaces it.

## Links between assets

One asset's `links` has the links from it (`links.uses`) and to it (`links.used_by`), each `{relation, asset}` with
the other asset's key:

```bash
curl -s https://cloud.threepipe.org/api/v1/catalog/assets/threepipe/worlds   # links.uses: the worlds the gallery shows
```

The relations, from one list:

| Relation | |
|---|---|
| `uses` | a page (a game, a demo, a gallery) or a world uses the assets it shows or loads (the worlds, the procedural models); a link (a tutorial) the assets it teaches with |
| `preview_on` | an animation's preview and live view play it on this model (any model with the same `rig:` tag can) |
| `variant_of` | the same asset in another form, look or copy: a demo scene of a source's model, a hidden copy of an asset the catalog has from its source |
| `generated_by` | the generator or kit that builds it |
| `derived_from` | a remix or a seed variant of it; a port or conversion of it (a generator from the library it ports, an asset from the game it was taken from) |
| `based_on` | made by its method or design, nothing copied (a generator from the paper or library it follows) |
| `optimized_from` | an optimized copy of it |

## Licences and credit

Check `license` before you use an asset in something public. `commercial` and `attribution` read it for you
(filter on them in a list): `commercial` is 1 when every part of the licence allows commercial use (either side of an
`OR`), 0 when one doesn't, empty when it isn't known; `attribution` is 1 when a part asks for credit, or the licence
isn't known. A legal mark (`LicenseRef-LegalMark-…`, a trademark notice for a logo) decides neither.

- `CC0-1.0`: no conditions.
- `CC-BY-*`: give visible credit, from `authors` and `source_url`.
- Some are non-commercial (`*-NC-*`) or limited to testing (`LicenseRef-…`, like the CRYENGINE and 3DRT models):
  `commercial` 0.
- `LicenseRef-CC-BY`, `LicenseRef-CC-BY-SA`, `LicenseRef-CC-BY-ND`: a Creative Commons licence that its source gives
  without a version (several of Blender's demo files); `metadata.license_note` has the source's words. Use them as
  that licence: credit; share alike (SA); share only unchanged, a format conversion is fine (ND).
- `LicenseRef-ShareTextures`: [ShareTextures' own licence](https://www.sharetextures.com/p/license), based on CC0 but with rules
  added: use the textures in anything, commercial too, without credit; don't redistribute the files (on another site, in a
  plugin, in a collection) without its written permission.
- An expression with `AND` has parts under each licence; all of them apply.
- An empty `license` is not known yet: don't use those in public work.

## Where the files are

- **Copies of others' files** that threepipe hosts (a model converted, zipped or encoded, or a source without CORS):
  `https://files.threepipe.org/a/<id>/<the source's file names>`, a folder per asset. A folder never changes (its id is
  the hash of its files: a changed file is a new folder) and only threepipe's staff remove one.
- **threepipe's own files** (procedural models, generator modules, worlds): `https://files.threepipe.org/p/…`.
- **The models copied before December 14 2026** stay on `https://samples.threepipe.org/<folder>/<file name of the
  source>` (a GLB directly, a glTF of several files in a folder with the source's own layout). That bucket now holds
  only those and the open-source samples threepipe's examples use; files there never change.
- **Previews** are on `https://files.threepipe.org/p/samples/…`, and can be rendered again.
- **Linked files** stay where their source has them (Poly Haven's and ambientCG's files, Khronos' other versions):
  the asset link (above) keeps an app's URL the same when threepipe hosts one of them later.
- All of them answer with CORS, so a page on any site can load them.

## Adding assets

A tool or a session that makes assets can publish them with a manifest in the catalog's own shape (the rows as JSON,
like https://files.threepipe.org/p/ssgi-worlds/props/manifest.json): add it to a list in `scripts/sample-assets/lists`
and run the steps below. Assets are added by the threepipe maintainers with the scripts in
[`scripts/sample-assets`](https://github.com/repalash/threepipe/tree/master/scripts/sample-assets): they read the
sources, render the previews with threepipe on a GPU, upload them, and write the rows with the cloud's admin token or a staff member's key.
The steps are in its README. Only the admin token and staff members' keys write the catalog (`POST /api/v1/catalog/assets`: an asset's row, files,
tags and parts at once, checked: http(s) URLs, an SPDX licence, author objects, normalised tags and known facets;
`DELETE /api/v1/catalog/assets/<source>/<name>`: an asset with its files, tags, parts and links); anyone reads it
through the API above. A write may set `owner` (a user id; empty for the assets threepipe curates); later, users add their
own, with status `pending` until reviewed.

**Examples** are pages too: the ones in the repo's `examples/` folder (`threepipe/example-<folder>`, tag `example`), and
showcases that live only in the catalog, their code in an a/ folder pinned to a released threepipe (tag `showcase`).
Staff, and an agent with a staff member's key (made from an access link, /account → Apps & keys), fork one and publish
it with two commands: `npm run assets -- fork-example <key or repo example> <dir>` copies it to edit, and
`npm run assets -- add-example <dir> --name <slug> --label "…" --category "…"` checks that its threepipe imports are a
released version, uploads it, renders its still and video and writes its row (`derived_from` the example it was forked
from). The same name again updates it. The README of `scripts/sample-assets` has the options.

The tables are defined in
[`services/cloud/teenybase.ts`](https://github.com/repalash/threepipe/blob/master/services/cloud/teenybase.ts):
`threepipe_assets` (one row per asset), `threepipe_asset_files`, `threepipe_asset_tags` (one row per tag, so a tag
filter uses an index), `threepipe_asset_parts` and `threepipe_asset_links`. Their teenybase table API (`/api/v1/table/…`) is admin-only: read
the catalog through `/api/v1/catalog/`.
