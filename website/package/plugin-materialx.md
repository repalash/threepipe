---
prev:
  text: '@threepipe/plugin-annotations'
  link: './plugin-annotations'

next:
  text: '@threepipe/plugin-human'
  link: './plugin-human'

aside: false
---

# @threepipe/plugin-materialx

Loads [MaterialX](https://materialx.org) documents (`.mtlx`) as threepipe materials on the WebGL renderer: a `PhysicalMaterial` (or an `UnlitMaterial`), with threepipe's lights, shadows, transmission, post-processing and material extensions.

- **Texture materials** (ambientCG, Poly Haven, GPUOpen, any `.mtlx` of images): each surface input becomes a material property or a map, with its colour space, tiling and uv set.
- **Procedural graphs** (noise, patterns, ramps, math on textures, the `time` node): the inputs that are not a constant or one texture are compiled to GLSL from MaterialX's own `genglsl` node library and added to the material by a material extension.

[Example](https://threepipe.org/examples/#materialx-load/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/plugins/materialx/src/MaterialXPlugin.ts) &mdash;
[API Reference](https://threepipe.org/plugins/materialx/docs/classes/MaterialXPlugin.html)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-materialx.svg)](https://www.npmjs.com/package/@threepipe/plugin-materialx)

```bash
npm install @threepipe/plugin-materialx
```

<iframe src="https://threepipe.org/examples/materialx-load/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe MaterialX Load Example"></iframe>

```typescript
import {PhysicalMaterial, ThreeViewer} from 'threepipe'
import {MaterialXPlugin} from '@threepipe/plugin-materialx'

const viewer = new ThreeViewer({canvas, plugins: [MaterialXPlugin]})

// one material (the first of the document)
const marble = await viewer.load<PhysicalMaterial>('https://example.com/standard_surface_marble_solid.mtlx')
mesh.material = marble

// a Poly Haven .mtlx from their CDN: the textures are found on the CDN
const rock = await viewer.load<PhysicalMaterial>('https://dl.polyhaven.org/file/ph-assets/Textures/mtlx/1k/rock_wall_08/rock_wall_08_1k.mtlx', {
    materialx: {displacementFactor: 0}, // no displacement (it is in scene units)
})

// an ambientCG zip: the .mtlx in it, with the textures of the zip
const plate = await viewer.load<PhysicalMaterial>('https://.../DiamondPlate003_1K-JPG.zip')

// every material of a document, or one by name
const all = await viewer.assetManager.importer.import<PhysicalMaterial>('library.mtlx')
const brass = await viewer.load<PhysicalMaterial>('library.mtlx', {materialx: {material: 'Brass'}})

// a document in a string
const material = await viewer.load<PhysicalMaterial>(new File([text], 'material.mtlx'))

// the time node follows the viewer timeline
viewer.timeline.start()
```

A `.mtlx` dropped with its textures, or in a zip, finds its textures by their paths relative to it. Those textures have no url, so a saved material embeds them.

## Surfaces

| MaterialX surface | Material |
|---|---|
| `standard_surface`, `open_pbr_surface`, `gltf_pbr`, `UsdPreviewSurface` | `PhysicalMaterial`; in the `UsdPreviewSurface` specular workflow, `specularColor` (the reflectance, F0) is divided by 0.04, the F0 of three.js at IOR 1.5 |
| `surface_unlit` | `UnlitMaterial`; below opacity 1 its colour carries the opacity, blended with (One, OneMinusSrcAlpha) |
| `displacement` (the `displacementshader` of the material) | `displacementMap`, `displacementScale`, `displacementBias` |

The surface inputs are mapped onto three.js's physical material, as the three.js `MaterialXLoader` of `WebGPURenderer` does: base colour, metalness, roughness, specular, IOR, transmission (with attenuation), coat, sheen, thin film (iridescence), anisotropy, emission, opacity and normals. An input that the material has no property for (like `subsurface`) is reported in the console when its value is not the default. MaterialX BSDF graphs (`layer`, `dielectric_bsdf`, ...) and lights are not loaded.

## Texture materials

The node graph of each input is reduced, with constant folding, to:

- a **constant**: a material property (`color`, `roughness`, ...). Colours in another colour space (`srgb_texture`, `acescg`, ...) are converted with the colour transforms of MaterialX (`cmlib`).
- **one texture times a factor**: a map and its property as the factor (`map` and `color`, `roughnessMap` and `roughness`, ...). Through `image`, `tiledimage`, `gltf_image`, `UsdUVTexture`, `normalmap`, `extract` and `place2d`, `texcoord`, `uvtiling`, `uvoffset`. The texture gets:
  - the colour space of its file: `srgb_texture` is decoded by the GPU (`SRGBColorSpace`), `lin_rec709`, `raw` are linear. A texture in another colour space is read by the generated code, with its transform.
  - the address modes (`periodic` is `RepeatWrapping`, `mirror` `MirroredRepeatWrapping`, `clamp` and `constant` `ClampToEdgeWrapping`) and the `closest` filter.
  - the uv set (`texcoord` index 0 to 3: `uv` to `uv3`) and the transform as `offset`, `repeat`, `rotation`.
  - packed channels (`extract` of a glTF ORM texture): the map reads the channel three.js reads (`.g` roughness, `.b` metalness, `.r` occlusion).

A `clamp` of a texture to a range that holds [0, 1] is dropped for an 8-bit texture; for a float texture (EXR, HDR), whose values are not bounded, the input is generated with the clamp. Matrix products and quotients (`multiply`, `divide` of `matrix33`/`matrix44`) use the MaterialX GLSL implementations, not constant folding.

A float image (roughness, metalness) is read by MaterialX from `.r`, where three.js maps read `.g` or `.b`. For those maps the loader gives the texture with its red channel in r, g and b (`MaterialXLoader.GreyRGBA`): a greyscale file saved as RGB is used as it is (it keeps its url), a single-channel texture (like a Poly Haven roughness EXR, `RedFormat`) or a file whose channels differ is copied (saved with its data). When its pixels can't be read (a compressed KTX2 texture, or an image in Node.js), the input is generated instead. The alpha of a greyscale image is not its value, so `sheen_roughness` and `specular` weights (read from alpha by three.js) from a float image are generated too.

Some maps are read differently by MaterialX and three.js. The loader sets flags in `userData._materialX` (`MxMaterialFlags`), and `MaterialXMaterialExtension` changes the three.js chunks to match MaterialX:

- `flatZeroNormals`: a normal map sample of (0, 0, 0) is the flat normal in MaterialX (`mx_normalmap`), where three.js decodes it as (-1, -1, -1).
- `colorMapRGB`: a colour image gives its rgb only (`mx_image_color3`), where three.js's `map` also multiplies the opacity by its alpha.
- `texcoords`: the texture coordinates are flipped in V on a glTF mesh, see below.
- `normalFrameUv0`: a normal map that is rotated, mirrored or on another uv set takes its tangent frame from uv0, as MaterialX does (MaterialXView makes a mesh's tangents from uv0). three.js derives it from the map's transformed uvs on a geometry without tangents, which would turn the normal.

The result is a normal material: it saves to JSON and glTF, and works without the plugin (without it, these flags are not applied).

### UV origin

MaterialX reads texture coordinates with (0, 0) at the bottom left of the images, as three.js geometries (`SphereGeometry`, `PlaneGeometry`) have them. glTF has (0, 0) at the top left: MaterialXView flips the uvs of the glTF meshes it loads, three.js loads glTF textures with `flipY = false` instead. threepipe marks the geometries `GLTFLoader2` loads with `geometry.userData.uvOrigin = 'top-left'`, and on such a mesh the extension flips the texture coordinates of the material in V (the `mx_uv_top_left` uniform, set for each mesh drawn, for the maps and the generated code), so a MaterialX material looks the same on a glTF model as in MaterialXView, and on a three.js geometry. One material can be on meshes of both kinds.

glTF export saves `uvOrigin` in the extras of the primitives (`bottom-left` for a geometry with uvs that does not have it), so a geometry keeps its origin when loaded again.

### G-buffer

The G-buffer pass (`GBufferPlugin`: depth, normals and flags for SSAO, SSR, depth of field and others) draws each object with a `GBufferMaterial`, which registers the extension too and reads the object's material from `sourceMaterial`. The depth and normals match the render: a generated opacity cuts the depth under the alpha test (MASK), a generated normal is the normal of the G-buffer, the colour map's alpha cuts nothing (`colorMapRGB`), a normal map sample of (0, 0, 0) is flat, and the texture coordinates flip on a glTF mesh. The other targets (colour, roughness, emission and the rest) are not in the G-buffer.

## Procedural graphs

Any other input (a noise, a pattern, a ramp, math on textures, a texture in a colour space the GPU does not decode) is compiled to GLSL, as MaterialX ShaderGen does for `genglsl`:

- the node functions are MaterialX's own GLSL (`stdlib`, `pbrlib` value nodes), with their `#include`s, the inline `sourcecode` nodes, and the nodegraph implementations inlined
- string inputs with an enumeration are their index, `filename` inputs are `sampler2D` uniforms of the material's textures
- the geometry nodes (`position`, `normal`, `tangent`, `bitangent` in object or world space, `texcoord` 0 to 3, `geomcolor`) are varyings; without a tangent attribute, the tangent frame comes from the derivatives, as three.js's normal maps
- `time` is the time of the viewer timeline (seconds), `frame` counts the frames the timeline ran; a frame is rendered when they change and a material reads them
- `transformpoint`, `transformvector`, `transformnormal` between object and world space use `modelMatrix`

`MaterialXMaterialExtension` (registered by the plugin) adds the code to the material's shader and sets each target after the three.js chunk that computes it (`diffuseColor`, `roughnessFactor`, `metalnessFactor`, the normal, `totalEmissiveRadiance`, the ambient occlusion, and the physical uniforms like `clearcoat`, `sheenColor`, `ior`). The code is generated once per document and material, and is the program cache key.

The material keeps the document in `material.userData._materialX` (the text, the material name, its url, and the textures of the generated code). It is saved in threepipe JSON (`.pmat`, the scene JSON) and loaded back with the plugin. `_` keys are not written to glTF: a glTF export has the properties and maps, not the generated targets.

Every node of the MaterialX 1.39.6 library with a value output is compiled in Chromium by a test (`tests/materialx-nodes.spec.ts`).

## Options

`materialx` in the import options (`viewer.load(url, {materialx: {...}})`):

| Option | Default | |
|---|---|---|
| `material` | all | Load only the material with this name |
| `displacementFactor` | `1` | A factor on the displacement of the document, which is in scene units; `0` turns it off |
| `resolveFile` | | `(uri, documentUrl) => url \| undefined`: the url of a file of the document, before the defaults |

`MaterialXLoader.FileResolvers` resolves the files of known hosts; it has `polyhavenMaterialXFileUrl` (Poly Haven's CDN keeps the textures of a `.mtlx` in other folders). Some Poly Haven documents name files that are not on the CDN (like `_diff_` for `_diffuse_`): those textures fail to load.

## Not supported yet

- A procedural `displacement` (vertex stage): reported, not applied. A displacement texture works.
- `geompropvalue` (named geometry attributes): its default is used, with a warning.
- MaterialX `units`, `<UDIM>` file names, `xi:include`, MaterialX lights and BSDF graphs.
- `transform*` nodes with instanced meshes (the instance matrix is not used).
- `WebGPURenderer`: three.js has its own `MaterialXLoader` there (TSL nodes).
