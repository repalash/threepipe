# Changelog for @threepipe/plugin-materialx

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

## [0.1.1] - 2026-12-28

### Fixed

- A node of a colour or a value with an input that its definitions do not have (a `dot`, `mix` or `convert` with an unknown input) is read with the definition of its type that has the most of its inputs, without the others, with a warning. In 0.1.0 such a `dot` or `mix` was read as a surface shader, so its value became 0 (black), and such a `convert` failed the load

## [0.1.0] - 2026-12-27

### Added

- First version. `MaterialXPlugin`: loads `.mtlx` documents (also in a zip or dropped with their textures) as `PhysicalMaterial` (`standard_surface`, `open_pbr_surface`, `gltf_pbr`, `UsdPreviewSurface`) or `UnlitMaterial` (`surface_unlit`), with the 1.38 to 1.39 upgrade
- Texture materials: each surface input that is a constant or one texture times a factor is a material property or a map, with the colour space, address modes, filter, uv set and texture transform of the image (`image`, `tiledimage`, `gltf_image`, `UsdUVTexture`, `place2d`, `normalmap`, `extract`); `displacement` as the displacement map (`displacementFactor`). Poly Haven `.mtlx` files from their CDN find their textures (`polyhavenMaterialXFileUrl`)
- A surface that matches no definition of the library (an input it does not know, an input of another type, a newer version) is read with the default definition of its category, without those inputs, and with a warning. A material that can not be read is left out with an error; the other materials of the document load
- Procedural graphs: the other inputs are generated as GLSL from the MaterialX `genglsl` library (1.39.6) by `MxGlslGenerator`, and added to the material by `MaterialXMaterialExtension`. Geometry nodes as varyings, `time` and `frame` from the viewer timeline, textures in colour spaces the GPU does not decode with the `cmlib` transforms. The document is kept in `userData._materialX` and saved in threepipe JSON
- `MaterialXLoader.GreyRGBA`: a float image read by a map at `.g` or `.b` (roughness, metalness) is given with its red channel in r, g and b: as it is when greyscale, else a copy (a `Y` EXR, a file whose channels differ); generated when its pixels can't be read (`userData._materialX.generate`)
- Maps read as MaterialX reads them, with flags in `userData._materialX` (`MxMaterialFlags`, `getMaterialXFlags`) that `MaterialXMaterialExtension` applies to the three.js chunks: normal maps read a sample of (0, 0, 0) as the flat normal, as `mx_normalmap` (`flatZeroNormals`); the alpha of a colour map does not change the opacity, as `mx_image_color3` reads rgb (`colorMapRGB`); the texture coordinates are flipped in V on a mesh whose geometry has `userData.uvOrigin = 'top-left'` (glTF), as MaterialXView flips glTF uvs (`texcoords`, the `mx_uv_top_left` uniform, set for each mesh drawn)
- A normal map that is rotated or mirrored (`place2d`), or on another uv set, takes its tangent frame from uv0, as MaterialX: three.js derived it from the map's transformed uvs on a geometry without tangents, so the normal turned with the uvs (`normalFrameUv0` flag)
- The G-buffer pass (`GBufferPlugin`, needs threepipe with `GBufferMaterial.sourceMaterial`): `MaterialXMaterialExtension` applies to the `GBufferMaterial` drawing a MaterialX material, with the settings of the object's material: the generated opacity (alpha test) and normal, the colour map read as rgb, the zero normal map samples and the uv flip, so SSAO, SSR and depth of field see the surface the render shows. The generated vertex code writes out `inverseTransformDirection` (the G-buffer vertex shader has no `<common>`)
- The package has a `LICENSE` file (Apache-2.0, as the repository), and `NOTICE` has the full licence texts of what the package includes from others: the BSD-3 notice of the Open Shading Language noise functions in MaterialX's `mx_noise.glsl` (in `src/library/mxLibraryData.ts`), and the MIT notice of three.js for the surface mappings ported from r187 (`src/surfaces.ts`)
- `npm run materialx:fidelity` (repository script): renders the MTLX Fidelity sample library (bhouston/mtlx-sample-library) on the setup of its three.js renderer and compares the renders with MaterialXView with fidelity-kit

[unreleased]: https://github.com/repalash/threepipe/tree/master/plugins/materialx
