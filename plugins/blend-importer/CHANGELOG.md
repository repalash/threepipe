# Changelog for @threepipe/plugin-blend-importer

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Changed

- **The modifier stack runs on polygon meshes, as Blender's does.** Each modifier takes the faces the previous one
  made, and the triangles and normals are made once, from the final faces. 0.4.0 ran each modifier on the
  triangulated render geometry, which gave the four known limitations listed under 0.4.0. Each is fixed, and each is
  checked against Blender 5.3's evaluated mesh (`tests/modifier-stacks.test.ts`) by a test that fails on 0.4.0:
  - **Subdivision after Mirror, Array or Solidify** subdivides the faces those modifiers make. 0.4.0 used a Loop
    fallback on their triangles. On Blender's Mr Elephant demo, a cylinder with Solidify then Subdivision now has
    Blender's 11 776 triangles (0.4.0: 12 224).
  - **Solidify after a Simple Subdivision** keeps faces that only touch apart, with a rim between them.
  - **Normals are computed on the result**, with Blender's rules:
    - an Array that merges a smooth curved strip is smooth at the joins;
    - a Mirror keeps a sharp edge in the mirror plane sharp;
    - after Subdivision, sharp edges (both halves of a split edge) and Auto Smooth / Smooth by Angle apply too.
      0.4.0 used three.js vertex normals there.
- **Mirror is ported from Blender's `mesh_mirror.cc` on polygon meshes.** Faces that land on each other in the
  mirror plane are dropped. It is checked in 8 cases against Blender 5.3 (`tests/mirror-mesh.test.ts`): Flip U/V,
  UDIM, offsets and merge distance.
- **Array and Solidify are `@threepipe/mesh-kernel`'s ports of Blender's modifiers**, bundled into the build. They
  are checked against Blender 5.3's evaluated meshes in the kernel: geometry, UVs, material slots and shading flags.
  Solidify runs on the mesh's arrays as Blender's modifier does (`solidifyMeshData`), as fast as 0.4.0's on Mr
  Elephant. It now also does:
  - Even Thickness;
  - High Quality Normals;
  - Clamp and Angle Clamp;
  - shell and rim material offsets.

  0.4.0 ignored these settings.
- **Settings that aren't supported are warned about.** These were ignored or only partly supported before:
  - Array: object offset, caps and fit to curve;
  - Mirror: bisect and a mirror object;
  - Solidify: Complex mode and a vertex group.
- **Objects that share a mesh and an identical modifier stack share its result,** as they share the mesh's own
  geometry: it is computed once and held once.
- **Load time:** files with modifier stacks load a little more slowly: Mr Elephant in 2.45-2.67 s instead of
  2.33-2.52 s, in Node on the same machine. Solidify takes as long as in 0.4.0.
- **Known limitation, unchanged from 0.4.0:** Subdivision doesn't project to the limit surface. Blender's "Use
  Limit Surface", on by default, moves the vertices onto it, so subdivided vertices away from the mesh's corners and
  boundaries sit slightly off Blender's.

### Fixed

- **Camera lens shift** (Shift X/Y) is applied: the camera frames what Blender renders. It was only kept in
  `userData`. Checked against Blender 5.3's camera frame in 72 cases (perspective and orthographic, each sensor fit,
  landscape, square and portrait renders).
- **TIFF images**, packed or external. An external TIFF goes to the importer registered for TIFF, the
  `TIFFLoadPlugin` of `@threepipe/plugin-volume`, when there is one; without it, and for packed TIFFs, the plugin
  decodes them itself (UTIF.js, three.js's TIFFLoader's decoder, loaded only when a file has a TIFF). The plugin
  registers no TIFF importer of its own. A packed TIFF was left out ("packed in a format that can't be decoded"), an
  external one had no importer (`.tif`) or went to the browser's image decoder, which only Safari has for TIFF
  (`.tiff`).
- **External EXR textures were upside down.** The plugin set `flipY` on every `DataTexture` it imported, but a
  `DataTexture` (an EXR, a TIFF from `TIFFLoadPlugin`) comes with its rows bottom up and already samples like an image
  texture. Checked in Chromium: the same image as PNG, EXR and TIFF on three planes now looks as in Blender.
- **Materials built from node groups:** the groups are opened as Blender's glTF exporter reads a material, so a
  Principled BSDF inside a group, the textures reaching it through the group's inputs, and the group's input values
  are used. A colour or value from RGB, Value and Mix nodes of constants is evaluated too. The shader ball of
  threepipe's asset catalog had a grey plane where Blender shows a checker texture.
- **Images saved with an absolute path** on the author's disk (`/Users/...`, `C:\...`, `\\server\...`) are looked
  for by their file name next to the `.blend`, as Blender's Find Missing Files does. They were requested from the
  site root (`https://<site>/Users/...`, a 404) or read as a URL scheme (`C:`). The warning about a missing image
  names the path as saved.

## [0.4.0] - 2026-12-14

Works with threepipe 0.1.0 and later, as its peer range says: every name the build imports from threepipe is exported by 0.1.0, the same files load to the same scenes with threepipe 0.1.0, 0.2.0, 0.3.0 and 0.7.0 (checked in Chromium), and the declarations compile with 0.1.0, 0.2.0, 0.3.0, 0.4.4, 0.5.1, 0.6.0 and 0.7.0 with `skipLibCheck` off. The `onBlendLoad` callback and the parsed file it receives are unchanged (`blend.thumbnail`, `blend.objects`, the raw DNA structs such as `Object.modifiers.first`/`.next` and `ModifierData.type`).

### Added

- **`readBlendThumbnail(bytes)`**, with `BLEND_THUMBNAIL_BYTES` and `blendThumbnailImageData`, in both entry points: reads the preview image from the start of a `.blend` (uncompressed, gzip or zstd; Blender 2.5 to 5.x), without parsing it, to show it while the full load runs. It stops at the preview, so passing the whole file costs about as much as passing its start. The preview was in the first 2-64 KB of 16 files measured. `BLEND_THUMBNAIL_BYTES` is 256 KB, because a zstd decoder can need up to ~130 KB. Returns the same `{width, height, data}` as `blend.thumbnail`, or null.
- **`maxTextureSize` and `downsizedMipmaps`** on `BlendLoadPlugin` and on the plain three.js `BlendLoader`. `maxTextureSize` is the longest side, in pixels, of packed images: a bigger one is shrunk while it is decoded, keeping its aspect ratio, and packed images then decode one at a time. `downsizedMipmaps: false` skips mipmaps for the shrunk images. Both are off by default. Blender's Mr Elephant demo: ~246 MB of texture memory as stored, 192 MB at 2048, 111 MB at 1024, 98 MB at 1024 without those mipmaps. The plain three.js `BlendLoader` also gets `evaluationMode`, which only the plugin had.
- Each packed image is decoded once per import (per color space). Every node using it gets its own clone that shares the image and, on three r138+, the GPU upload, so a Mapping node in front of one use doesn't change the others. It was decoded again for every use: 44 decodes for 37 images in Mr Elephant.
- **Plain three.js entry point: `@threepipe/plugin-blend-importer/three`.** Exports `BlendLoader`, a three.js loader (`load`/`loadAsync`/`parse`/`parseAsync`, `LoadingManager`, `setPath`/`setResourcePath`/`setCrossOrigin`) that resolves with `{scene, blend}`, for projects that don't use threepipe. It imports only `three` (as a namespace, with runtime checks for APIs that changed between versions, such as `colorSpace` vs `encoding`), so it works with the project's own three.js; tested on r125, r137, r150, r160, r170 and r187. fflate, fzstd and the parser are bundled. External textures load with three's `TextureLoader` (TGA with a built-in decoder); `setTextureLoader(fn)` plugs in EXR/HDR/other loaders. ES module (`dist/threejs.mjs`) and UMD (`dist/threejs.js`, global `BlendLoader`) builds.
- **Modifier stack.** Subdivision Surface (Catmull-Clark on the n-gon cage, as Blender's OpenSubdiv; Simple; capped to a triangle budget), Mirror, Array and Solidify are evaluated per object, in stack order. Mirror and Array keep the mesh's normals (flat faces, sharp edges, Smooth by Angle), reflected on a mirrored copy. Solidify (Simple mode) is ported from `MOD_solidify_extrude.cc`: the mesh and a reversed copy moved along Blender's vertex normals by its thickness and offset, facing out (in with Flip Normals), a rim on the mesh's open edges (not at UV seams or sharp edges) with the UVs of the edge, the mesh's UVs and normals kept. "Smooth by Angle" (Blender 4.1+ Auto Smooth) is applied through the normals. Subdivision follows Boundary Smooth ("All" smooths the open edges and their corners, "Keep Corners" pins a corner vertex of a single face, as OpenSubdiv's `VTX_BOUNDARY_EDGE_ONLY` / `EDGE_AND_CORNER`). Array's Merge welds the copies' vertices within its distance as `MOD_array.cc` does: a merged vertex moves onto the one it merges into, and faces that become duplicates are dropped (`find_duplicate_faces`). The Subdivision triangle budget lowers the level until it fits, and leaves the mesh as it is when one level is over. Known limitation: a Subdivision after Mirror, Array or Solidify uses the render vertices of their output, not Blender's mesh topology, so the result can differ at the seams; and a Solidify after a Simple Subdivision finds the mesh's vertices by position, so faces that only touch are joined. The modifiers carry the mesh's normals forward instead of computing them again on their result, as Blender does: Array's Merge keeps the copies' own normals where they join (a smooth curved strip shows creases at the joins), and Mirror smooths across a sharp edge lying on the mirror plane (all planned for 0.4.1, which computes Blender's corner normals once on the evaluated mesh). Other modifiers are reported once per object. A modifier that throws is skipped and the object keeps its geometry from before it, as Blender continues past a modifier that errors.
- **`BlendLoadPlugin.evaluationMode`** (`'viewport'` default, or `'render'`). Blender evaluates every modifier stack in one of two modes, and the mode decides which modifiers run (`eModifierMode_Realtime` vs `eModifierMode_Render`, `mesh_data_update.cc:303`) and which Subsurf level is used (`levels` vs `renderLevels`, `MOD_subsurf.cc:86`). The importer used to mix them, running modifiers by their render flag at their render level. It now follows one mode, defaulting to the viewport like Blender's own exporters (`IO_wavefront_obj.hh:53`). On the 171 MB bugatti test car, whose densest parts are authored Subsurf viewport 0 / render 2, that is 10.2M triangles instead of 12.3M.
- **Blender-accurate normals.** Flat-shaded faces, Auto Smooth (`Mesh.flag`/`smoothresh` before 4.1, the "Smooth by Angle" modifier from 4.1), sharp edges and sharp faces are now honoured. Normals are angle-weighted per corner like Blender's, and vertices are split at hard edges and UV seams. Previously every mesh got three.js `computeVertexNormals` (or Blender's smooth vertex normals), so hard-surface models looked blobby, with shading smeared across their edges. Checked against Blender 5.3's evaluated corner normals: 0.00° error on a Blender 3.0 scene and on a 5.x test file (flat cube, smooth sphere, sharp edges, Smooth by Angle modifier, concave n-gons). The error was 29° on average before.
- **Object transforms ported from Blender** (`BKE_object_to_mat4` and `solve_parenting`): parent inverse matrices, delta transforms and every rotation mode, so parented and delta-transformed objects land where Blender puts them. Cameras and lights get the glTF exporter's forward-axis correction; objects parented to them don't, so they stay where Blender has them.
- **Lights as bright as in Blender's renders** (`lightUnits: 'blender'`, the default). Blender's watts are radiometric and its renderers shade with them as they are, as three.js does: a point or spot light of P W has the intensity P / 4π, a sun of strength S lights a surface facing it with S. The importer multiplied every light by 683 (watts to lumens, the glTF exporter's "Standard" mode, meant for a renderer with a physical camera exposure, which three.js doesn't have), so lights were 683 times too bright: Mr Elephant came out white. `lightUnits: 'photometric'` keeps the x 683. Checked against Cycles renders in Blender 5.3 of each light type on a white diffuse plane; the expected intensities are in `tests/scenes-lights.test.ts`.
  - **Area lights** are a spot light lighting the half-space in front (90° cone, full penumbra) at P / π, which is what a Blender area light gives straight ahead, with the same total power and a falloff close to its cosine. They were a point light at P / 4π times the light's area, and Blender multiplies by the area only when the light's "Normalize" box is unticked (`LA_UNNORMALIZED`, 4.2+). Mr Elephant's 3.3 m "Spot.001" was 10.9 x too bright from that alone.
  - **Shadows follow the light's "Shadow" box** (ray or buffer shadows before 2.80, as Blender converts them); every light cast them before. How many shadow maps the GPU can take is left to the renderer: threepipe's `RenderManager.maxShadowMaps` keeps within `maxTextures` (Mr Elephant has 16 shadow-casting lights, more than an Apple GPU's 16 texture units allow in one shader with the materials' maps).
  - **"Normalize" unticked** multiplies the power by Blender's `BKE_light_area`: the area light's size times its object scale (its size, positive, for a mirrored object too), a point or spot light's sphere, a sun's disk.
  - **Lights from before Blender 2.80** get the power and colour Blender opens them with (`light_emission_unify`): Blender Internal's energy x 100 (suns as they are), or, in a Cycles file, the Strength and Color of the light's Emission node (100 W, 1 for a sun, with no nodes). They were 100 times too dark, or 1 W where Cycles had the strength in nodes. Blender's Classroom demo (2.79) matches Blender 5.3 light for light.
  - Point and spot lights have `decay = 2` (inverse square, as Blender), three's default only from r155. On the plain three.js entry with three before r155, also set `renderer.physicallyCorrectLights = true` (r150-r154: `useLegacyLights = false`) for the intensities to mean the same.
  - **The power Blender renders with.** Files from Blender 4.0 on keep it in `energy_new`, and their `energy` is a copy for older versions with the exposure applied and area lights / (π/4); the importer read that copy, so 4.0+ lights with an exposure got it twice. Files from before 4.0 store area lights on an older scale that Blender converts with x π/4 when it opens them; the importer now does too.
- **Cameras like Blender's glTF exporter:** perspective/orthographic with sensor fit and `clip_start`/`clip_end`, lens shift in `userData`. Sun, spot and area lights get the exporter's forward-axis correction and spot cone and blend.
- **`scene`** (plugin and plain `BlendLoader`): the name of the Blender scene to import. Default: the scene open when the file was saved. A name the file doesn't have is warned about (with the names it has) and the open scene is imported. **`blendScenes(blend)`** lists a file's scenes, which one is open, and their background scenes. A scene's **Background Scene** is imported with it, as Blender shows it.
- **`blendViewSettings(blend, scene?)`**: the scene's color management (view transform, look, exposure, gamma) and the three.js tone mapping and `toneMappingExposure` closest to it, to show the file as Blender shows it. Standard is `LinearToneMapping`, AgX `AgXToneMapping`, Khronos PBR Neutral `NeutralToneMapping`; three.js has no Filmic (the default in 2.80-3.6), `AgXToneMapping` is the nearest.
- **`blendViewport(blend, scene?)`**: the view Blender opens a file with, its saved 3D viewport (perspective or orthographic: place, rotation, centre, angle) or the scene camera it looked through, ported from Blender's `ED_view3d_to_m4` and `BKE_camera_params_from_view3d`.
- **Mapping node** in front of an Image Texture sets the texture's UV transform as Blender computes it (`node_shader_mapping.cc`: Point, Texture and Vector types, scale before rotation, rotation in Blender's direction): as repeat, rotation and offset when they can express it (also with a zero scale on one axis, e.g. Scale (2, 0, 1) with a quarter turn), else as the texture's matrix (`matrixAutoUpdate` off: a non-uniform scale with a rotation other than quarter turns).
- **TGA textures**, packed or external. Browsers can't decode TGA, so a packed one used to fall back to its file path (usually missing) and an external one had no loader. A decoder taken from three's TGALoader (`src/loader/tga.js`) now reads them; `BlendLoadPlugin` registers a `.tga` importer with the AssetImporter when none is registered.
- **Emission and Background shaders** wired straight into the output now load as an unlit material (Color × Strength, with the texture as `map`), as Blender's glTF exporter does. Before, they rendered as lit 0.8 grey with the emission added on top. **Diffuse BSDF** outputs map to a fully rough, non-specular material.
- Pre-2.63 meshes (`MFace` only) load instead of coming out empty.

### Fixed

- **Only what Blender shows is imported.** The importer built every object in the file, so objects Blender doesn't show piled up in the scene. Mr Elephant (Blender's demo) got 88 meshes from a collection kept only for reuse (white cabinets and books at the origin, inside the couch). A 2.7x car with 10 scenes got all 560 objects on top of each other. Now, as Blender does:
  - **The active scene:** its collection tree since 2.80, its objects on its visible layers before.
  - **Hidden objects left out**, following `evaluationMode`: collections excluded in the view layer, collections and objects disabled in the viewport (or, with `'render'`, in renders), and the view layer's eye icons (viewport only).
  - **Collection instances** (an empty placing a collection, a "group" before 2.80) are expanded at the empty, moved by the collection's instance offset. The copies share geometry and materials. Barcelona Pavilion: its 4 chairs. Sun and spot lights in a copy aim at their own target (three's `clone()` gave them a detached one, aiming at the origin).
  - **Hidden parents:** the parent of a shown object is still made, as an empty, for the transform.
  - **A collection linked in more than one place** shows its objects when one of its places shows them: the view layer's exclude and eye flags are per place, as in Blender.
  - **One note per file** says how many objects were left out and why. `allObjects: true` (plugin and plain `BlendLoader`) imports every object as before. A file whose scene has no objects (an asset library) imports all of them either way.
  - **Checked against Blender 5.3 on 17 files, in both modes:** the imported objects are exactly the scene's shown ones, and the instanced meshes are at Blender's positions. Particle and geometry-nodes instancing are still not imported.
- **Memory.** Loading Blender's Mr Elephant demo (Blender 2.93, 116 MB uncompressed, 69 MB gzip) peaked at 594-613 MB of JS heap in Chromium and kept 429 MB after the load, for as long as the page lived; it now peaks at 157-276 MB and keeps 42 MB. In Node: peak heap 1.1 GB -> 0.13-0.28 GB, peak RSS 1.6 GB -> 0.7-0.8 GB, and once the app lets go of the parsed file only the scene's geometry stays (50 MB). Loads are also 1-1.5 s faster. What changed:
  - The parser no longer copies the whole decompressed file before reading it, and keeps nothing of a file in its module state after the parse (it kept the last file, its buffer and every parsed block, until the next parse).
  - Arrays of structs (a mesh's vertices, loops, faces, UVs...) no longer get a JS object per element up front: elements are made when first read, and the mesh code reads the block's bytes directly. That was ~520 MB of heap for this file.
  - The Subdivision cage (nested arrays per vertex, face and corner) is made only for a mesh with a Subdivision modifier, and isn't kept on `geometry.userData.__cage` after the import. It was made for every mesh and kept for the life of the scene: most of the ~230 MB of heap the build added.
  - `blend.thumbnail.data` is a copy, so keeping the thumbnail doesn't keep the file's buffer.
  - `blend.objects[type]` lists each array block once (its first element), not every element: `objects.MVert` had one entry per vertex. ID types (`Object`, `Mesh`, `Material`, `Scene`...) are unchanged.
  - The importer's output is identical on 12 test files (7 Blender demo files and 5 fixtures), in both evaluation modes.
  - Much of the rest in a WebKit page with software GL is textures: this file packs 57 images, 43 MB compressed but 88 megapixels decoded (~340 MB as RGBA, ~450 MB with mipmaps), held as decoded images and as GPU textures.
- **External images.** A material is built once its external images have loaded (both entry points). A missing or failed image leaves the material as it is without it, with its own colour and factors; it kept a blank map and a white base colour. Textures from a promise-returning `setTextureLoader` keep their class (an EXR's `DataTexture`, a KTX2's `CompressedTexture`): they were copied into a plain `Texture`, which uploads them as an image and fails. Each file loads once per import, and a promise-returning `setTextureLoader` works in Node, without a DOM.
- **Missing triangles on n-gons.** Pre-4.0 files (`MPoly`) were triangulated with a step-2 strip that dropped triangles from every face with 5+ corners, and padded the index with zeros. All mesh layouts now share one triangulation that matches Blender's: quads split like `is_quad_flip_v3_first_third_fast`, and n-gons are ear-clipped in their plane, so concave faces are no longer filled across their gaps.
- **Pre-3.6 files with a Subsurf modifier failed to load.** A Blender 2.7x car (171 MB) loaded on 0.2.0 and, with the modifier stack, worked for ~80 s and then `load()` resolved empty. Four defects stacked: (1) the `MPoly` path sized its buffers as `floor(totloop * 3 / 2)` and triangulated with a step-2 strip, so the index was padded with zeros, was usually not a whole number of triangles, and every face of five or more corners lost the triangles the strip missed - 0.2.0 rendered that car ~389k triangles short; now a fan with exact `n - 2` sizing, triangles and quads unchanged. (2) Subsurf read that index three at a time and ran off its end; `subdivideGeometry` now rejects such a buffer with a message that says so. (3) One failing modifier failed the whole file; each now runs in isolation, and a failure is logged and the geometry from before it kept, as Blender continues past a modifier that errors. (4) The `MPoly` path had no Catmull-Clark cage, so Subsurf fell back to Loop on a per-corner buffer that it could not smooth and whose boundary pass was quadratic; it now builds the same cage as the 3.6-4.x path, and the boundary pass is linear (output bit-identical).
- **Blender 5.x files with more than one mesh showed the same geometry everywhere.** Blender 5.x writes per-datablock pointer addresses, so the same address recurs in every mesh. The parser kept one global address map, so each mesh resolved to the last mesh's attribute arrays. Pointers now resolve within the owning ID's DATA blocks first, as Blender's reader does.
- **Fields after a 3-D array in a struct were read from the wrong offset.** The parser only understood two array dimensions, so in Blender 3.0+ `Image` (`*gputexture[3][2][2]`) `source`, `packedfile` and `packedfiles` were misread, and packed textures fell back to loading a file that isn't there.
- **Missing images are one warning per file.** An external image that isn't there, or whose format no importer reads, used to log several AssetImporter errors each. The plugin now checks first (the importer's registered extensions, and a `HEAD` request for http(s) URLs) and reports what it left out in one warning when the import finishes; packed images in formats it can't decode (HDR, EXR) are in the same warning. Objects of types that aren't imported (curves, armatures, light probes...) are listed in one warning too, instead of a warning per object.
- Multi-material meshes get one geometry group per material slot, not one per run of faces.
- **Solidify sees the mesh's vertices, not its positions.** It found the open edges (for the rim) and the vertex normals by welding render vertices at the same position, so faces that only touch were joined (no rim between them) and Mirror and Array copies were joined whether or not those modifiers merge. The geometry builder, Subdivision, Mirror, Array and Solidify now carry each render vertex's mesh vertex through the stack. **Array's Merge** (and First Last) is ported from `MOD_array.cc` for this, and drops the faces merging makes duplicates, as `mesh_merge_verts` does. Checked against Blender 5.3 on touching faces, Subdivision, Mirror and Array with and without merging: the same triangle counts (`solidify-topology-5.3.blend`). The rim no longer fails on a mesh with very many open edges (an argument-list overflow skipped the modifier).
- **Mirror UVs as `mesh_mirror.cc`:** the copy's UV is flipped (Flip U/V) also at a vertex merged on the mirror plane, which kept the original's UV and stretched the texture over the mirrored faces next to it; such a vertex is now two render vertices with one position and normal. Flip within the UDIM tile (`MOD_MIR_MIRROR_UDIM`) and the copy's UV offset (`uv_offset_copy`) are read too.
- **Mirror merges as `mesh_mirror.cc`:** a vertex merges with its copy when the two are closer than the tolerance (so less than half of it from the plane), and both move to their midpoint on the plane. It merged up to the whole tolerance from the plane, and stayed off it, which joined vertices Blender keeps apart (a following Solidify then left out rims there).
- **Mirror seams follow the faces' shading:** the geometry builder records which render vertices belong to flat-shaded faces (Mirror and Array pass it on), and Mirror keeps a crease at the plane only for those. It told flat corners by their normal being the face normal, so a smooth face lying flat in its plane (a smooth roof sloping to the plane) got a crease on the seam.
- **Subdivision keeps flat shading:** the sub-faces of a flat-shaded face are flat, as `subdiv_mesh.cc` copies face data to the faces it makes, with their own vertices and face normal; smooth sub-faces average their normals over smooth faces only. A flat-shaded cube with Subdivision came out smooth.
- **An edge used by a flat face is sharp, as `mesh_edges_sharp_tag`:** the flat face counts as a user of the edge, so an edge of two smooth faces and a flat one no longer joins the smooth faces' normals (it is non-manifold, so sharp, in Blender).
- **Area lights with Normalize unticked in a collection instance** shine with the instance's scale (Blender's `BKE_light_area` uses the instance's matrix). Every copy had the source light's power.
- **Normal Map and Mix nodes:** the image is taken from the Normal Map's Color input and the Mix's colour inputs. An image linked into the Strength or Factor input was used instead when it was linked first.
- **A camera or light with a scaled object** (or a scaled parent) got the forward-axis correction after its matrix was decomposed, so a non-uniform scale was sheared into the rotation. The correction is now part of the matrix.
- **External images with a texture loader that returns some textures right away and others as promises** (`setTextureLoader`): the ones returned right away were dropped from the rebuilt material.
- An external EXR (or other float/data texture) was flipped by reversing its rows in the importer's own texture, which changed it for every other user of that file. It is now a clone with `flipY`, which WebGL applies to typed-array uploads too (checked in Chromium on 8-bit and float textures).
- **Meshes without faces crashed three's renderer.** A mesh with only loose edges or points (common as a geometry-nodes input, e.g. in Blender's hexgrid demo) became a `BufferGeometry` with no `position` attribute, and three's `WebGLRenderer` throws on that every frame. It now gets an empty `position` and draws nothing, as in Blender.
- **Cameras are framed like Blender's.** The field of view (and an orthographic camera's size) came from the camera's sensor shape, 3:2, but Blender fits the sensor to the scene's render resolution. Files rendered in another shape were framed wrong, by up to 2x in portrait renders: Blender's Wasp Bot demo got a 12.1° vertical field of view instead of 21.3°. Cameras now follow `BKE_camera_params` with the active scene's resolution and pixel aspect, and match Blender's `view_frame` on seven demo files.
- **Blender 2.80 and older node materials lost their plain values.** Those versions save an unlinked socket's value (a Base Color, Metallic, Roughness...) as raw bytes without a struct type, and the loader read nothing from it, so a plain red metallic Principled BSDF came out white and rough. The value is now read by the socket's type. On Blender's Race Spaceship demo (2.80), 11 materials were white; all 145 unlinked Principled colors, metallic and roughness values in five demo files now match Blender.
- Materials keep their Blender names (they were all unnamed).
- **CMYK JPEGs.** WebKit decodes a packed CMYK JPEG but refuses to upload it to WebGL ("texSubImage2D: bad image data"); two of Mr Elephant's images are CMYK. They are now drawn to a canvas (RGBA) first. Other images upload as they are.
- **The second `.blend` of a session could be misread.** The parser cached the struct layout (SDNA) per Blender version string and reused it for the next file with the same version, but files with the same 3-digit version can lay their structs out differently. In an app that loads several files, the later one read fields at the wrong offsets (two Blender 2.66 demo files: 4 of 6 materials and the scene camera lost, depending on the order). Every file now gets its own layout from its own DNA block.

### Changed

- The loader core (`src/loader/`) no longer imports from threepipe: three.js classes and constants come through `Ctx` (`createCtx(threeNamespace, overrides)`), which `BlendLoadPlugin` fills with threepipe's classes, and its types are three's. The `/three` entry's declarations compile in a project with only `three` and `@types/three` (r126 to r187, `skipLibCheck` off). `decompressBlend` takes the gunzip function as an argument. No change for threepipe users.
- `three` is an optional peer dependency (>= 0.125), and so is `threepipe`: install the one you use. npm installs neither and doesn't warn when one is missing.
- The geometry is indexed: corners are welded into shared vertices and split only at hard edges and UV seams, so meshes have fewer vertices than before (1.35M instead of 3.1M on Blender's Mr Elephant demo, for the same faces).

## [0.3.1] - 2026-10-24

### Fixed

- **Metallic textures had no effect.** A texture linked to the Principled BSDF Metallic input set `metalnessMap` but left `metalness` at 0, and three.js multiplies the map by that factor, so the surface stayed non-metallic. `metalness` is now 1 when the map is set.
- **Emission textures were not applied.** The emission texture was loaded and used to pick the emissive color, but never assigned to `emissiveMap`, so the surface emitted a flat color (white with Blender's default black factor) instead of the texture pattern. It is now set as `emissiveMap`.

## [0.3.0] - 2026-10-23

### Added

- **Blender 5.0 (file format version 1) support.** Reads the new 17-byte header (`BLENDER17-01v0500`) and the reordered 32-byte `LargeBHead8` block layout (64-bit lengths, `SDNAnr`/`len` swapped). Added `int8_t`/`int16_t`/`int32_t`/`int64_t`/`uint*` explicit-width SDNA field types (Blender 5.0 DNA uses them widely). Verified against the bundled Blender 5.0 startup file and 3 geometry-nodes scenes; all 41 legacy fixtures (Blender 1.69 → 4.5) remain byte-identical.
- **Blender 5.0 mesh geometry via `attribute_storage`.** Blender 5.0 moved mesh data out of CustomData (`vdata`/`ldata`) into a new `AttributeStorage` of named attributes. The loader now reads `position` (Float3) and `.corner_vert` (Int32) from it, using each attribute's stored `AttributeArray.size` (the Mesh `tot*` fields are runtime/post-geometry-nodes counts that don't match the stored arrays). NaN/Inf verts are sanitized; out-of-range face indices are skipped.
- **UV extraction** from the first user `UVMap` (Float2 corner-domain attribute) on the Blender 5.0 path. Per-vertex assignment (exact away from UV seams).
- **PBR materials, ported from Blender's glTF exporter mapping.** `createMaterial` resolves the shader feeding the active Material Output (not just any Principled BSDF) and maps its sockets to `MeshPhysicalMaterial` following [glTF-Blender-IO](https://github.com/KhronosGroup/glTF-Blender-IO)'s Principled-BSDF → glTF-PBR logic (threepipe is glTF-first): Base Color (clamped), Roughness, Metallic, Normal (+ strength from the Normal Map node), Alpha, IOR, Emission (with the `>1` strength/colour split), plus Transmission / Clearcoat / Sheen / Specular. Socket names handle both Blender 4.x and 3.x (e.g. `Emission Color`/`Emission`, `Transmission Weight`/`Transmission`, `Coat Weight`/`Clearcoat`). Previously only the legacy `mat.r/g/b` viewport colour (0.8 grey for most files) was used, so every loaded `.blend` rendered flat grey. Falls back to the legacy colour for procedural materials with no Principled BSDF.
- **Packed textures** for base colour, roughness, metallic, normal, emissive and alpha inputs. When a socket is linked to an Image Texture node whose image is packed into the `.blend`, the embedded image (PNG/JPEG/BMP/WebP) is decoded into the matching `material.*Map` with the correct colour space (sRGB for base/emissive, linear for data maps).
- **External (file-path) textures.** Image Texture nodes whose image is a file reference (Blender `IMA_SRC_FILE`, path in `Image.name`, e.g. `//textures/wood.png`) are now loaded too — resolved relative to the `.blend`'s directory through threepipe's `LoadingManager` (so the asset cache, dropped-sibling-file remap and progress tracking all apply), matching how the glTF/OBJ importers resolve sibling resources. Blender's `//` (blend-relative) prefix and Windows separators are normalised; the loads are awaited before the scene is returned, and a missing file logs a warning and is skipped rather than failing the import. Skipped in Node (no DOM).
- **Multiple materials per mesh.** Meshes with more than one material slot now render each face with its assigned material instead of only slot 0's. Per-face material index is mapped to `BufferGeometry` groups and `mesh.ts` hands three.js the full material-slot array. In a 56-file fixture scan **33% of meshes use >1 slot**, so this fixes a common, visible gap (e.g. an air-conditioner model whose black fan housing and orange knobs previously rendered flat grey). Covers all three storage layouts: legacy `mpoly.mat_nr`, the Blender 3.6–4.x `corner_vert` path (`pdata` `material_index` layer), and the 5.0 `attribute_storage` path (`material_index` Face attribute). Even a single-slot run is grouped, so a mesh whose faces all use slot 2 renders `material[2]`, not `material[0]`.
- **Double-sided rendering.** Blender materials default to backface culling OFF, i.e. they render double-sided; the glTF exporter maps this as `doubleSided = not use_backface_culling`. The loader now sets `material.side = DoubleSide` unless the material's `blend_flag` has the "Backface Culling" bit (`MA_BL_CULL_BACKFACE`) set (and for meshes with no material slot, which use Blender's double-sided default material). Previously everything was three.js `FrontSide`, so thin/open geometry (planes, leaves, interiors) was invisible from behind.
- **Alpha cutout (clip) mode.** Materials with the Eevee `blend_method` set to `CLIP` now use `material.alphaTest` (from the material's `alpha_threshold`, default 0.5) instead of alpha blending — the correct treatment for cutout foliage/decals. `HASHED`/`BLEND` still map to alpha blend. The alpha mode is only applied when the material actually has an alpha input (a constant `Alpha < 1` or an alpha texture), so opaque materials are never turned see-through — including the default material, which reports `HASHED` but is opaque at `Alpha = 1`. Verified on blender-3.5-splash (2 clip materials → alpha test, 1056 stay opaque, 6/6 textures intact).

### Fixed

- **Textured meshes had no UVs on the Blender 3.6–4.x path.** The mid `corner_vert` geometry path (files newer than `mpoly` but pre-5.0 — a very common range) extracted positions and faces but never read the UV layer, so any textured mesh got its `material.map` but no `uv` attribute → the texture sampled a single texel and surfaces rendered flat/untextured (e.g. a labelled bottle rendering plain white). It now reads the `UVMap` Float2 corner layer (`CD_PROP_FLOAT2`) from `ldata` and assigns per-vertex UVs, matching the 5.0 `attribute_storage` and legacy `mpoly` paths. Verified: the WaterBottle sample's wrapped label and a `pbrMetallicRoughness` decal now map correctly.
- **Parser dropped material slots after an empty one.** The `Type**` pointer-array reader (`pointerProp2`) walked the array until the first NULL pointer and stopped, so a mesh with an empty material slot before a used one (e.g. `[null, Material.007]`) read as `[]`/truncated — losing the later materials. Combined with multi-material grouping this rendered those faces invisibly (verified: 7 meshes in blender-3.5-splash). It now reads the whole allocated array (block length ÷ pointer size), preserving null/empty slots, and uses the file's pointer size instead of a hard-coded 8 (also fixing 32-bit pointer files). `mesh.ts` pads the material array defensively so an out-of-range `material_index` can never make a face invisible.
- **Emission textures rendered no light.** When an image was wired into a Principled "Emission Color" socket whose stored default is black (Blender's default), the black factor multiplied the emissive map to zero. A connected emission texture with a missing/black colour factor is now treated as white so the map shows.
- **Alpha-cutout textures used the wrong channel.** When the Alpha input is the same image as Base Color (the usual `Image.Color→Base Color`, `Image.Alpha→Alpha` foliage setup), the loader no longer also assigns a `material.alphaMap` — three.js samples `alphaMap` from the GREEN channel, which is not the mask. The base `material.map` (RGBA) already supplies per-pixel opacity from the texture's alpha channel, so cutouts (grass/leaves) are now correct.
- Packed-image decoding bounds-checks `PackedFile.size`/address against the buffer, so a corrupt embedded image is skipped instead of throwing an uncaught `RangeError` that failed the whole import. External-texture loading resolves (never rejects) on a synchronous loader error too, preserving the "one bad path doesn't fail the import" guarantee.
- `ERROR` is module-global in the parser and wasn't reset between parses — a failed parse (e.g. an unsupported big-endian file) leaked its error onto the next successful parse. Now reset per parse.
- Big-endian `.blend` files (ancient Blender < 2.0) are rejected with a clear message instead of producing garbage geometry.
- Alignment-safe TypedArray reads (`alignedTypedArray` + `BLENDER_FILE.readTypedArray`) — Blender packs blocks with no padding, so on Blender 5.0 (and some older files) attribute payloads land at unaligned offsets where a direct `new Float32Array(buf, oddOffset, n)` threw `RangeError`.

## [0.2.0] - 2026-06-05

### Added

- Support for compressed `.blend` files: gzip (Blender ≤ 2.93) via fflate, and zstd (Blender 3.0+ default save format) via [fzstd](https://github.com/101arrowz/fzstd). Magic-byte detection mirrors Blender's own `BLO_file_reader_uncompressed`. Verified end-to-end against 13 official Blender demo files spanning v1.69 → v4.5.
- Typed `BlendFile` and `BlendLoadOptions` interfaces exported from the plugin entry, with JSDoc and a worked example. The existing `onBlendLoad` callback was already wired in but undiscoverable; consumers can now use it to access Blender's embedded preview thumbnail (`blend.thumbnail`, RGBA8 `{width, height, data: Uint32Array}` — typically 128×128, present in ~9 of 10 real .blend files) and the raw parsed DNA tree without re-parsing. Not put on `userData` to avoid round-tripping the typed array through serialization / export.

### Changed

- Loader now rejects files whose first bytes don't match `BLENDER`, gzip, or zstd magic, with a diagnostic error including the offending bytes in hex. Previously such inputs reached the parser and produced a logged warning + empty scene; the new behavior surfaces the failure clearly to callers.

### Fixed

- Bounds guard added to the parser's SDNA-search loop. On certain Blender 4.x geometry-nodes files the DNA1 search walked past EOF and `DataView.getInt32` threw `RangeError` synchronously, killing the entire `viewer.load(...)` promise. Now sets `ERROR` softly and lets the parser return a partial result, matching the soft-error pattern already used in the main block loop.

## [0.1.0] - 2025-09-03

### Fixed

- Fix `peerDependency` issue on npm.

## [0.0.9] - 2025-09-01

### Changed

- Update [threepipe](https://threepipe.org/) `peerDependency` to [0.1.0](https://github.com/repalash/threepipe/releases/tag/v0.1.0)

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/blend-importer
[0.4.0]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-blend-importer-0.4.0
[0.3.1]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-blend-importer-0.3.1
[0.3.0]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-blend-importer-0.3.0
[0.2.0]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-blend-importer-0.2.0
[0.1.0]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-blend-importer-0.1.0
[0.0.9]: https://github.com/repalash/threepipe/releases/tag/@threepipe/plugin-blend-importer-0.0.9
