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
(procedural models, 22 procedural worlds such as dioramas, a cathedral and a riad, demos and tests); HDRIs and materials from
[Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com). Each one comes with a thumbnail, its licence and
credit, and counts to filter on (size, triangles); models also have turntable videos.

The catalog is an API you can query from any app, script or agent, with no key. It holds no files, only URLs: you
find assets with a query, then load each file from its URL. Browse it at
[cloud.threepipe.org/samples](https://cloud.threepipe.org/samples).

It holds about 4,700 assets (December 2026): 356 models (22 of them worlds), 1,440 environments, 2,919 materials and 2
pages, and the 1,319 textures inside 210 of the models.

## What an asset is

An asset is a **kind**, a **source**, **tags**, **files**, and a **licence** with its credit. It is named
`<source>/<name>`: `khronos/DamagedHelmet`, `threepipe/tile_harbour`, `poly-haven/venice_sunset`.

- **Kind:** the viewer that shows it. Any format can be in any kind: the format only picks the loader.

  | Kind | Viewer (on /samples) | Formats |
  |---|---|---|
  | `model` | a 3D view, with a generator's parameters when it has one | glb, gltf, fbx, obj, ply, stl, usdz, drc, 3dm, splats, 3D tiles, ... |
  | `material` | the material on a shader ball, with shapes and lights | a Poly Haven material glTF (`phmatgltf`), an ambientCG zip (`acgzip`) |
  | `environment` | the map around a chrome and a matte ball, with its exposure | hdr, exr, or an image: jpg, png, webp |
  | `texture` | the image | jpg, png, webp, ... |
  | `page` | the page in a frame, with a link to open it | html, md |
  | `animation` | the clip, played on the model it is made for (`metadata.preview_model`) | glb, gltf (a skeleton and its clip) |

- **Source:** who made it: `threepipe` (our own), `poly-haven`, `ambientcg`, `khronos`, `gltf-research-scenes`,
  `blender`, `microsoft-rocketbox`, ... (`summary` lists them with their labels).
- **Tags:** what it is and what it has: `world`, `generator`, `demo`, `test`, `animated`, `transmission`, facets like
  `style:gothic` (below). What an asset is, a world or a generator, is a tag, not a kind.
- **Files:** `url`, the default file, and `files`, every file of it (other formats, resolutions, levels of detail).
- **Licence and credit:** `license`, `authors`, `source_url`, and `commercial` and `attribution`, read from the licence.

## Finding assets

The API is at `https://cloud.threepipe.org/api/v1/catalog/`:

| Endpoint | Returns |
|---|---|
| `GET …/assets?kind=…&source=…&tag=…&q=…&order=…&limit=…` | `{items, next}`: a page of cards (below), and the cursor of the next page |
| `GET …/assets/<source>/<name>` | one asset: its card with `source_url`, `metadata`, `files`, `tags`, `parts` and `links` |
| `GET …/assets/<source>/<name>/files` | `{files}`: only its files |
| `GET …/parts?kind=texture&role=…` | `{items, next}`: what is inside the assets' files, across assets (below) |
| `GET …/summary` | `{total, kinds, sources, statuses, source_info}`: how many assets of each kind and source, and the sources' labels |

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
| `kind` | `model`, `material`, `environment`, `texture`, `page` or `animation` |
| `source` | who made it: `threepipe`, `poly-haven`, `ambientcg`, `khronos`, ... |
| `tag` | assets with this tag; repeat it for assets with all of them: `tag=style:cycladic&tag=size:large` |
| `not_tag` | assets without this tag (repeat it: none of them) |
| `commercial` | `1`: the licence allows commercial use; `0`: it doesn't; `unknown` |
| `attribution` | `0`: the licence asks for no credit; `1`: it does (or isn't known) |
| `key` | one asset by `<source>/<name>`; repeat it for several (up to 100) |
| `q` | text in the label or the name |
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
| Made with AI | `tag=ai-generated` (only AI authors), `tag=ai-assisted` (with people) |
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
| `url` | the default file to load |
| `files_main` | every resolution of the default file's format, smallest first: `[{resolution, size, url, load_as?}]`; the default file alone when it has no resolution (most models) |
| `thumb_url` | a square still, 512 px |
| `video_url` | a 512 px turntable video on black (models) |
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

Cards also carry `key` (`<source>/<name>`, the same name in one field) and `status` (`ok` unless asked for others with
`status=wip`, `broken` or `all`), and one asset its `links` to other assets (below).

A card in an app, with the resolution picked from `files_main`:

```ts
const env = (await fetch(`${API}/assets?kind=environment&limit=1`).then(r => r.json())).items[0]
const file = env.files_main.find(f => f.resolution === '1k') ?? env.files_main[0]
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

`https://cloud.threepipe.org/api/v1/assets/<source>/<name>` redirects (302) to the asset's default file, wherever it is
(threepipe's buckets or the source). Use it when you want a link that keeps working if the file moves, for example when
threepipe starts hosting a file it links to today. `format`, `res` and `lod` pick another file; a 404 lists the files
there are:

```ts
await viewer.setEnvironmentMap('https://cloud.threepipe.org/api/v1/assets/poly-haven/venice_sunset?res=2k', {fileExtension: 'hdr'})
await viewer.load('https://cloud.threepipe.org/api/v1/assets/threepipe/alligator?lod=1', {fileExtension: 'glb'})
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
- **What it is:** `world` (a procedural world or diorama, a model), `generator` (built live by threepipe's
  GeneratorPlugin), `procedural`, `world-asset` (a model the worlds use), `demo`, `test`, `gallery`, `scan`.
- **From the source:** Khronos's own tags (`core`, `showcase`, `testing`, `pbrtest`, `video`, `written`, `issues`,
  `extension`), `research` for the research scenes, Poly Haven's categories.
- **Facets:** prefixed tags for assets that share a look, to fetch them together and build a scene:
  `category:` (`tree`, `building`, `furniture`, `vehicle`, ...), `style:` (`cycladic`, `gothic`, `japanese`,
  `industrial`, ...), `setting:` (`coastal`, `forest`, `urban`, `interior`, ...), `era:` (`ancient`, `medieval`,
  `modern`, ...), `size:` (`tiny` under 0.3 m, `small` under 1.2 m, `medium` under 4 m, `large` under 20 m, `huge`),
  `material:` (`stone`, `wood`, `metal`, ...) and `palette:` (`warm`, `cool`, `white`, ...). The procedural models have
  them; the other assets follow. `tag=style:cycladic&tag=size:large` finds the large Cycladic ones.

`broken` and `wip` are not tags: they are `status`.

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

An asset's previews are in one folder, `https://files.threepipe.org/p/samples/<folder>/<name>/` (the folder is the
source's name when the asset was added: threepipe's are in `models`, `scenes`, `demos`, `minimal`, `tests`):

| File | |
|---|---|
| `thumb-512.webp`, `thumb-1024.webp` | the still, on a transparent background |
| `video-512-dark.mp4`, `video-512-light.mp4` | the turntable on `#000000` and `#ffffff` (also at 1024) |
| `video-512-alpha.webm` | with transparency (VP9; Chrome, Firefox) |
| `video-512-alpha.mov` | with transparency for Safari (HEVC) |
| `video-512.mp4` | only this, for a model that has its own background |

The background of the solid videos is added after rendering, so nothing in the model reflects it. Previews may be
rendered again (a new threepipe, a better camera), so link to the row rather than to a preview file.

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

## Environments, materials, procedural assets and animations

- **Environments** (`kind=environment`, the HDRIs): `url` is a 2k HDR (Poly Haven) or a 2K zip (ambientCG); every
  resolution and format is in `files` (for ambientCG also its preview EXRs, single files: `format: 'exr'`, 1536 × 768
  and 6144 × 3072). `metadata.light` describes the light: `sunElevation` and `sunAzimuth` (degrees), `sunShare` (how
  much of the light comes from the sun: near 0 overcast, over 0.5 a hard sun), `stops` (dynamic range) and `kelvin`.
  `metadata.exposure` is the exposure its preview was rendered with. Use one as the environment:
  ```ts
  const [file] = env.files_main // the smallest; load_as is set when the url's extension doesn't pick the loader
  await viewer.setEnvironmentMap(file.url, {fileExtension: file.load_as, setBackground: true})
  ```
- **Materials** (`kind=material`): `url` is a Poly Haven material glTF (1k) or an ambientCG zip (1K-JPG), loaded
  with `fileExtension: file.load_as` (`phmatgltf`, `acgzip`) as a PhysicalMaterial. Their loaders are coming in
  `@threepipe/plugins-extra-importers` (`PolyhavenMaterialLoadPlugin`, `AmbientCGLoadPlugin`). An ambientCG material
  also lists its preview maps as single files: one file with `format: 'maps'` and `map_urls`
  (`color`, `normal` in DirectX convention, `roughness`, `displacement`, and for some `ao`, `metalness`, `opacity`;
  1024 × 2048 JPEG).
- **Procedural assets** (tag `procedural`): generated by code, with each level of detail in `files` (tag `lods`) and
  `metadata.params` documenting the parameters. A model with the tag `generator` has `metadata.generator`: its module,
  built live with its parameters by threepipe's GeneratorPlugin (`viewer.load(generator.url, {fileExtension: 'tpgen',
  params, seed})`). The plugin is not in a threepipe release yet: until it is, load `url`, the baked GLB, which works in
  any viewer. A world (tag `world`) is a model like any other; the galleries of the worlds are pages.

- **Animations** (`kind=animation`): a skeletal clip in a file of its own: the skeleton it was made on (no mesh) and the
  clip. Its tracks bind by bone name, so any model with those bones plays it; `metadata.preview_model` (`{key, url}`)
  is the model it was made on, which the viewer and the preview video play it on. `metadata` also has `rig`,
  `duration`, `loop`, `root_motion` (`none`: in place; `xy`: the hips travel on the ground, `speed` in m/s; `xyz`: they
  travel and change height, `turn_deg` for a turn) and `category`. Play one on a model:
  ```ts
  await viewer.addPluginSync(GLTFMeshOptDecodePlugin).initialize() // the Rocketbox files are meshopt-compressed
  viewer.addPluginSync(GLTFAnimationPlugin)
  const clip = (await viewer.import(row.url)).animations[0]
  const model = await viewer.import(row.metadata.preview_model.url) // or any model with the same skeleton
  model.animations = [clip]
  viewer.scene.addObject(model)
  viewer.getPlugin(GLTFAnimationPlugin).playAnimation()
  ```
- **Microsoft Rocketbox** (`source=microsoft-rocketbox`, MIT): 115 avatars and 25 animals (`kind=model`, tags `avatar`,
  `animal`) and 471 animations made on the avatars' two Biped rigs (tags `female-rig`, `male-rig`). Each model has its
  levels of detail in `files` (`lod` 0 to 2, one skeleton: any clip plays on any level), a 2048 px variant, and for an
  avatar a file with all 175 face shapes (the others keep ARKit's 52 and 15 visemes). An avatar's `metadata.rig.clips`
  says which rig's clips it plays; a child plays its gender's, with the pelvis track scaled by `rig.clip_scale`.

Environments and materials are linked where their source hosts them (with CORS); their thumbnail is the source's own
preview until threepipe's render of it replaces it.

## Links between assets

One asset's `links` names the assets it uses and the ones that use it, each by its key:

```bash
curl -s https://cloud.threepipe.org/api/v1/catalog/assets/threepipe/worlds   # links.uses: the worlds the gallery shows
```

Today every link is a gallery page that `uses` the assets it shows (the worlds, the procedural models). Later: an
optimized file `optimized_from` its original, a world `generated_by` its generator, a variant `derived_from` its origin.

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

- Models we host are on `https://samples.threepipe.org/<folder>/<file name of the source>` (the folder is the source's
  name when the file was added): a GLB directly, a glTF of several files in a folder with the source's own layout. Files
  there never change; a new version gets a new path, and a new source name doesn't move them.
- Previews are on `https://files.threepipe.org/p/samples/…`, and can be rendered again.
- Some files are linked from their source instead (the larger versions of Poly Haven's models, in `files`).
- All of them answer with CORS, so a page on any site can load them.

## Adding assets

A tool or a session that makes assets can publish them with a manifest in the catalog's own shape (the rows as JSON,
like https://files.threepipe.org/p/ssgi-worlds/props/manifest.json): add it to a list in `scripts/sample-assets/lists`
and run the steps below. Assets are added by the threepipe maintainers with the scripts in
[`scripts/sample-assets`](https://github.com/repalash/threepipe/tree/master/scripts/sample-assets): they read the
sources, render the previews with threepipe on a GPU, upload them, and write the rows with the cloud's admin token.
The steps are in its README. Only the admin token writes the catalog (`POST /api/v1/catalog/assets`: an asset's row, files,
tags and parts at once); anyone reads it through the API above.

The tables are defined in
[`services/cloud/teenybase.ts`](https://github.com/repalash/threepipe/blob/master/services/cloud/teenybase.ts):
`threepipe_assets` (one row per asset), `threepipe_asset_files`, `threepipe_asset_tags` (one row per tag, so a tag
filter uses an index), `threepipe_asset_parts` and `threepipe_asset_links`. Their teenybase table API (`/api/v1/table/…`) is admin-only: read
the catalog through `/api/v1/catalog/`.
