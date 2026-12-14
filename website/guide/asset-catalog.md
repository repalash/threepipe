---
prev:
    text: 'Loading Files'
    link: './loading-files'

next:
    text: 'Materials Guide'
    link: './materials'
---

# Sample Asset Catalog

threepipe cloud keeps a public catalog of sample assets: models from the
[Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets), the
[glTF research scenes](https://github.com/ErfanMo77/gltf-research-scenes), [Poly Haven](https://polyhaven.com) and threepipe's own
demos, and the textures inside them; HDRIs and materials from [Poly Haven](https://polyhaven.com) and
[ambientCG](https://ambientcg.com); and procedural assets made with threepipe (models, and 22 scenes such as dioramas, a cathedral and a riad, with their galleries). Each one comes with a thumbnail, its
licence and credit, and counts to filter on (size, triangles); models also have turntable videos.

The catalog is an API you can query from any app, script or agent, with no key. It holds no files, only URLs: you
find assets with a query, then load each file from its URL.

As of December 2026 it holds about 5,500 assets: 225 models (26 of them procedural), 934 textures embedded in
them, 1,440 HDRIs, 2,919 materials and 24 procedural scenes (22 scenes and 2 gallery pages).

## Finding assets

The API is at `https://cloud.threepipe.org/api/v1/catalog/`:

| Endpoint | Returns |
|---|---|
| `GET …/assets?kind=…&set=…&tag=…&q=…&order=…&limit=…` | `{items, next}`: a page of cards (below), and the cursor of the next page |
| `GET …/assets/<set>/<name>` | one asset: its card with `source_url`, `metadata`, `files`, `tags` and `links` |
| `GET …/assets/<set>/<name>/files` | `{files}`: only its files |
| `GET …/summary` | `{total, kinds, sets, statuses, set_info}`: how many assets of each kind and set, and the sets' labels |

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
| `kind` | `model`, `texture`, `hdri`, `material` or `scene` |
| `set` | one set: `khronos`, `poly-haven`, `ambientcg`, `models`, `scenes`, ... |
| `tag` | assets with this tag; repeat it for assets with all of them: `tag=style:cycladic&tag=size:large` |
| `not_tag` | assets without this tag (repeat it: none of them) |
| `status` | `ok` (the default), `wip`, `broken` or `all` |
| `commercial` | `1`: the licence allows commercial use; `0`: it doesn't; `unknown` |
| `attribution` | `0`: the licence asks for no credit; `1`: it does (or isn't known) |
| `key` | one asset by `<set>/<name>`; repeat it for several (up to 100) |
| `q` | text in the label or the name |
| `order` | `name` (the default), `created`, `size`, `triangles`; a `-` first for largest or newest first: `-created` |
| `limit` | cards per page, up to 100 (50 without it) |
| `cursor` | the `next` of the page before: the page after it. `next` is `null` on the last page |
| `count` | `1` adds `total`, how many assets match |

| Find | Query |
|---|---|
| Models | `kind=model` |
| Free to use for anything, no credit | `commercial=1&attribution=0` |
| Commercial use allowed (credit may be needed) | `commercial=1` |
| By tag | `tag=transmission` |
| Assets that share a look (facets, below) | `tag=style:cycladic&tag=size:large` |
| Leave out the live pages | `kind=scene&not_tag=page` |
| One set, newest first | `set=poly-haven&order=-created` |
| By name | `q=helmet` |
| Made with AI | `tag=ai-generated` (only AI authors), `tag=ai-assisted` (with people) |
| A few assets you know | `key=khronos/DamagedHelmet&key=poly-haven/courtyard` |

Every page of a set or a list, one after the other:

```ts
const all = []
let cursor = ''
do {
    const page = await fetch(`${API}/assets?set=poly-haven&limit=100${cursor ? '&cursor=' + cursor : ''}`).then(r => r.json())
    all.push(...page.items)
    cursor = page.next
} while (cursor)
```

## An asset

A card (an item of a list) has these fields; one asset (`…/assets/<set>/<name>`) adds `source_url`, `metadata`,
`files`, `tags` and `links`. JSON fields come parsed.

| Field | |
|---|---|
| `key` | `<set_name>/<name>`: how the files, tags and links name it |
| `kind` | `model`, `texture`, `hdri`, `material` or `scene` (a composed or generated world, or a live page) |
| `set_name`, `name` | where it comes from (`khronos`, `gltf-research-scenes`, `poly-haven`, `demos`, `minimal`, `tests`) and its name there. Together they name the asset: `khronos/DamagedHelmet` |
| `label` | the name to show |
| `status` | `ok`; `wip` (not final); `broken` (it doesn't load or render right; why in `metadata.broken`). Lists show `ok` unless asked |
| `url` | the default file to load |
| `files_main` | every resolution of the default file's format, smallest first: `[{resolution, size, url, load_as?}]`; the default file alone when it has no resolution (most models) |
| `thumb_url` | a square still, 512 px (models) |
| `video_url` | a 512 px turntable video on black (models) |
| `size` | bytes of the file to load (all its files, for a glTF with separate files) |
| `triangles`, `poly` | triangle count, and `low` / `mid` / `high` |
| `tags` | what's in it and what it needs (below) |
| `license` | an [SPDX](https://spdx.org/licenses/) expression like `CC-BY-4.0`, or `CC-BY-4.0 AND CC0-1.0` for an asset whose parts have different licences. Empty when not known |
| `commercial`, `attribution` | what the licence allows (below) |
| `authors` | `[{name, role, kind, url?, credit?}]` (below) |
| `created`, `updated` | when the asset was added and last changed |
| `source_url` | where it comes from |
| `metadata` | the rest (below) |
| `files` | every file of the asset, the default first (below) |
| `links` | `{uses: [{relation, asset}], used_by: [{relation, asset}]}`: links to other assets (below) |

A card in an app, with the resolution picked from `files_main`:

```ts
const hdri = (await fetch(`${API}/assets?kind=hdri&limit=1`).then(r => r.json())).items[0]
const file = hdri.files_main.find(f => f.resolution === '1k') ?? hdri.files_main[0]
await viewer.setEnvironmentMap(file.url, {fileExtension: file.load_as, setBackground: true})
```

### Files

`files` (and `…/files`) lists every file of an asset: other formats, resolutions, levels of detail, map sets,
generator modules, the source `.blend` next to its GLB. Each has the fields it needs:

| Field | |
|---|---|
| `format` | `glb`, `gltf`, `draco`, `ktx2`, `hdr`, `exr`, `zip`, `maps` (a map set), `tpgen` (a generator module), `blend`, `page`, ... |
| `url` | the file (a map set has `map_urls` instead) |
| `is_default` | `true` for the asset's `url` |
| `resolution`, `width`, `height` | `1k`, `2k`, ...; pixels |
| `lod`, `triangles` | level of detail (0 the finest) and its triangles |
| `size` | bytes |
| `label` | what it is, when the format doesn't say |
| `load_as` | the extension to load it with when the URL's own doesn't pick the loader: `fileExtension: file.load_as` (`phmatgltf`, `acgzip`, `tpgen`, `tileset`) |
| `maps` | the image format of the maps in a material zip: `jpg` or `png` |
| `map_urls`, `normal_convention` | a map set: `{color, normal, roughness, displacement, ao?, metalness?, opacity?}`, and `opengl` or `directx` |
| `metadata` | anything else: `zip`, `entry` (the file in a zip to open), `count`, `version` |

#### Stable links

`https://cloud.threepipe.org/api/v1/assets/<set>/<name>` redirects (302) to the asset's default file, wherever it is
(threepipe's buckets or the source). Use it when you want a link that keeps working if the file moves, for example when
threepipe starts hosting a file it links to today. `format`, `res` and `lod` pick another file; a 404 lists the files
there are:

```ts
await viewer.setEnvironmentMap('https://cloud.threepipe.org/api/v1/assets/poly-haven/venice_sunset?res=2k', {fileExtension: 'hdr'})
await viewer.load('https://cloud.threepipe.org/api/v1/assets/models/saguaro?lod=1', {fileExtension: 'glb'})
```

The link has no file extension, so pass `fileExtension` (the file's format, or its `load_as`). Each
request through a link is counted (which assets are used), so prefer the file's own `url` in a loop that loads it often.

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
- `kind`: `person`, `organisation` or `ai`. A row with an AI author has the tag `ai-generated` (only AI authors) or
  `ai-assisted` (with people).
- `credit`: the source's own words for the contribution, when it has them (Poly Haven's `All`, `Photography`; the
  year of a copyright line).

Credit for a CC BY asset is the names of its `author`, `co-author` and `original` entries, with `source_url`.

### Tags

- **What the model uses:** `textured`, `animated`, `skinned`, `morph`, `camera` (it has its own cameras), `lights`,
  `unlit`, `variants` (glTF material variants), and the glTF material extensions by name: `transmission`, `volume`,
  `ior`, `specular`, `clearcoat`, `sheen`, `iridescence`, `anisotropy`, `dispersion`, `emissive_strength`,
  `diffuse_transmission`, `pbrSpecularGlossiness`.
- **How the file is compressed:** `draco`, `meshopt`, `quantized`, `ktx2`; `lods` when `files` has levels
  of detail.
- **From the source:** Khronos's own tags (`core`, `showcase`, `testing`, `pbrtest`, `video`, `written`, `issues`,
  `extension`), `research` for the research scenes, Poly Haven's categories.
- **Textures:** `embedded`, and what the texture is used for: `baseColor`, `normal`, `metallicRoughness`,
  `occlusion`, `emissive`.
- **Facets:** prefixed tags for assets that share a look, to fetch them together and build a scene:
  `category:` (`tree`, `building`, `furniture`, `vehicle`, ...), `style:` (`cycladic`, `gothic`, `japanese`,
  `industrial`, ...), `setting:` (`coastal`, `forest`, `urban`, `interior`, ...), `era:` (`ancient`, `medieval`,
  `modern`, ...), `size:` (`tiny` under 0.3 m, `small` under 1.2 m, `medium` under 4 m, `large` under 20 m, `huge`),
  `material:` (`stone`, `wood`, `metal`, ...) and `palette:` (`warm`, `cool`, `white`, ...). The procedural models have
  them; the other assets follow. `tag=style:cycladic&tag=size:large` finds the large Cycladic ones.

The status is not a tag: it is `status`.

### `metadata`

| Key | |
|---|---|
| `thumbnails` | `[{url, width, height, size}]`: the stills at 512 and 1024 px |
| `videos` | `[{url, size, background, color, …}]`: the turntables (below) |
| `screenshots` | `[{label, url}]`: images that came with the source |
| `views` | the model's own cameras `[{name, position, target, yfov, …}]`; the first one is the view of the thumbnail |
| `animations`, `play` | the clips and their lengths, and the ones the video plays |
| `vertices`, `meshes`, `materials`, `textures`, `extensions` | more counts, and the glTF extensions used |
| `changes` | what we changed from the source (for example compressed to fit the upload limit) |
| `broken` | why its status is `broken` |
| `version`, `versions` | for assets we author: the version of `url`, and `[{version, url, date}]` for the others |

The files are not in `metadata`: they are `files`.

### Previews

A model's previews are in one folder, `https://files.threepipe.org/p/samples/<set>/<model>/`:

| File | |
|---|---|
| `thumb-512.webp`, `thumb-1024.webp` | the still, on a transparent background |
| `video-512-dark.mp4`, `video-512-light.mp4` | the turntable on `#000000` and `#ffffff` (also at 1024) |
| `video-512-alpha.webm` | with transparency (VP9; Chrome, Firefox) |
| `video-512-alpha.mov` | with transparency for Safari (HEVC) |
| `video-512.mp4` | only this, for a model that has its own background |

The background of the solid videos is added after rendering, so nothing in the model reflects it. Previews may be
rendered again (a new threepipe, a better camera), so link to the row rather than to a preview file.

### Textures

A texture row is a texture found inside a model, so its `url` is the model's file: the image is inside it. It has a
256 px `thumb_url`, its size in pixels in `metadata.width` and `metadata.height`, and a link to the models that use it
(below). One texture used by several models of a set is one row.

## HDRIs, materials and procedural assets

- **HDRIs** (`kind == 'hdri'`): `url` is a 2k HDR (Poly Haven) or a 2K zip (ambientCG); every resolution and format is
  in `files` (for ambientCG also its preview EXRs, single files: `format: 'exr'`, 1536 × 768 and 6144 × 3072).
  `metadata.light` describes the light: `sunElevation` and `sunAzimuth` (degrees), `sunShare` (how much of the light
  comes from the sun: near 0 overcast, over 0.5 a hard sun), `stops` (dynamic range) and `kelvin`. Use one as the
  environment:
  ```ts
  const [file] = hdri.files_main // the smallest; load_as is set when the url's extension doesn't pick the loader
  await viewer.setEnvironmentMap(file.url, {fileExtension: file.load_as, setBackground: true})
  ```
- **Materials** (`kind == 'material'`): `url` is a Poly Haven material glTF (1k) or an ambientCG zip (1K-JPG), loaded
  with `fileExtension: file.load_as` (`phmatgltf`, `acgzip`) as a PhysicalMaterial. Their loaders are coming in
  `@threepipe/plugins-extra-importers` (`PolyhavenMaterialLoadPlugin`, `AmbientCGLoadPlugin`). An ambientCG material
  also lists its preview maps as single files: one file with `format: 'maps'` and `map_urls`
  (`color`, `normal` in DirectX convention, `roughness`, `displacement`, and for some `ao`, `metalness`, `opacity`;
  1024 × 2048 JPEG).
- **Procedural assets** (tag `procedural`): generated by code. `metadata.recipe` says how to make one again
  (`generator`, `version`, `params`, `seed`), `metadata.params` documents the parameters, and `files` lists
  each level of detail (tag `lods`). A `scene` with the tag `page` is a live page (`url`, `metadata.page_url`), and it
  `uses` the assets it shows (see Links below). threepipe's own are in the sets `models` (procedural models, and the assets
  the scenes use: tag `world-asset`) and `scenes`. A procedural model with `metadata.generator` is also a generator
  module, built live with its parameters by threepipe's RuntimeGeneratorPlugin (`viewer.load(generator.url,
  {fileExtension: 'tpgen', params, seed})`). The plugin is not in a threepipe release yet: until it is, load `url`, the
  baked GLB, which works in any viewer.

HDRIs and materials are linked where their source hosts them (with CORS); their thumbnail is the source's own preview
until threepipe's render of it replaces it.

## Links between assets

One asset's `links` names the assets it uses and the ones that use it, each by its key:

```bash
curl -s https://cloud.threepipe.org/api/v1/catalog/assets/khronos/Fox                   # links.uses: its textures
curl -s https://cloud.threepipe.org/api/v1/catalog/assets/khronos/texture-61c8b109ee7f  # links.used_by: the models
```

Today every link is a model that `uses` a texture, or a gallery page that `uses` the assets it shows. Later: a material
`part_of`, an optimized file `optimized_from` its original, a scene that `uses` its parts and is `generated_by` its
generator, a variant `derived_from` its origin.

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
- An expression with `AND` has parts under each licence; all of them apply.
- An empty `license` is not known yet: don't use those in public work.

## Where the files are

- Models we host are on `https://samples.threepipe.org/<set>/<file name of the source>`: a GLB directly, a glTF of
  several files in a folder with the source's own layout. Files there never change; a new version gets a new path.
- Previews are on `https://files.threepipe.org/p/samples/…`, and can be rendered again.
- Some files are linked from their source instead (the larger versions of Poly Haven's models, in `files`).
- All of them answer with CORS, so a page on any site can load them.

## Adding assets

A tool or a session that makes assets can publish them with a manifest in the catalog's own shape (the rows as JSON,
like https://files.threepipe.org/p/ssgi-worlds/props/manifest.json): add it to a list in `scripts/sample-assets/lists`
and run the steps below. Assets are added by the threepipe maintainers with the scripts in
[`scripts/sample-assets`](https://github.com/repalash/threepipe/tree/master/scripts/sample-assets): they read the
sources, render the previews with threepipe on a GPU, upload them, and write the rows with the cloud's admin token.
The steps are in its README. Only the admin token writes the catalog (`POST /api/v1/catalog/assets`: an asset's row, files
and tags at once); anyone reads it through the API above.

The tables are defined in
[`services/cloud/teenybase.ts`](https://github.com/repalash/threepipe/blob/master/services/cloud/teenybase.ts):
`threepipe_assets` (one row per asset), `threepipe_asset_files`, `threepipe_asset_tags` (one row per tag, so a tag
filter uses an index) and `threepipe_asset_links`. Their teenybase table API (`/api/v1/table/…`) is admin-only: read
the catalog through `/api/v1/catalog/`.
