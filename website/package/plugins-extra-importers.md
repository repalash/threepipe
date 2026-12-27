---
prev: 
    text: '@threepipe/plugin-gltf-transform'
    link: './plugin-gltf-transform'

next: 
    text: '@threepipe/plugin-network'
    link: './plugin-network'

---

# @threepipe/plugins-extra-importers

Exports several plugins to add support for various file types.

[Example](https://threepipe.org/examples/#extra-importer-plugins/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/plugins/extra-importers/src/index.ts) &mdash;
[API Reference](https://threepipe.org/plugins/extra-importers/docs)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugins-extra-importers.svg)](https://www.npmjs.com/package/@threepipe/plugins-extra-importers)

```bash
npm install @threepipe/plugins-extra-importers
```

This package exports several plugins to add support for several file types using the following plugins

- [TDSLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/TDSLoadPlugin.html) - Load 3DS Max (.3ds) files
- [ThreeMFLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/ThreeMFLoadPlugin.html) - Load 3MF (.3mf) files
- [ColladaLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/ColladaLoadPlugin.html) - Load Collada (.dae) files
- [AMFLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/AMFLoadPlugin.html) - Load AMF (.amf) files
- [BVHLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/BVHLoadPlugin.html) - Load BVH (.bvh) files
- [VOXLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/VOXLoadPlugin.html) - Load MagicaVoxel (.vox) files
- [GCodeLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/GCodeLoadPlugin.html) - Load GCode (.gcode) files
- [MDDLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/MDDLoadPlugin.html) - Load MDD (.mdd) files
- [PCDLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/PCDLoadPlugin.html) - Load Point cloud data (.pcd) files
- [VRMLLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/VRMLLoadPlugin.html) - Load VRML (.wrl) files
- [LDrawLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/LDrawLoadPlugin.html) - Load LDraw (.mpd) files
- [VTKLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/VTKLoadPlugin.html) - Load VTK (.vtk) files
- [XYZLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/XYZLoadPlugin.html) - Load XYZ (.xyz) files
- [OCCTLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/OCCTLoadPlugin.html) - Load CAD files: STEP (.step, .stp), IGES (.iges, .igs) and BREP (.brep), with OpenCascade (see [CAD files](#cad-files-step-iges-brep) below)
- [AmbientCGLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/AmbientCGLoadPlugin.html) - Load [ambientCG](https://ambientcg.com) material zips as a PhysicalMaterial and HDRI zips as an environment map (`fileExtension: 'acgzip'`)
- [PolyhavenMaterialLoadPlugin](https://threepipe.org/plugins/extra-importers/docs/classes/PolyhavenMaterialLoadPlugin.html) - Load [Poly Haven](https://polyhaven.com/textures) material glTFs as a PhysicalMaterial (`fileExtension: 'phmatgltf'`), also straight from their CDN

To add all the plugins at once use `extraImportPlugins`. This adds support for loading all the above file types.
```typescript
import {ThreeViewer} from 'threepipe'
import {extraImportPlugins} from '@threepipe/plugins-extra-importers'

const viewer = new ThreeViewer({...})
viewer.addPluginsSync(extraImportPlugins)

// Now load any file as is.
const model = await viewer.load<IObject3D>('file.3mf')

// To load the file as a data url, use the correct mimetype
const model1 = await viewer.load<IObject3D>('data:model/3mf;base64,...')
```

Remove the `<IObject3D>` if using javascript and not typescript.

## CAD files (STEP, IGES, BREP)

`OCCTLoadPlugin` reads CAD files with [OpenCascade](https://dev.opencascade.org/), compiled to WebAssembly by
[occt-import-js](https://github.com/kovacsv/occt-import-js). A CAD file has exact surfaces, not triangles: the loader
tessellates them, and keeps the file's assembly tree, the names of its parts and their colours (of whole parts and of
single faces). CAD files are Z up; the result is turned to Y up. Sizes are in millimetres by default.

The library (2.6 MB of JavaScript and 7.6 MB of WebAssembly) is downloaded the first time a file loads, from jsDelivr,
and runs in a worker that later files reuse. Set `OCCTLoader.LIBRARY_PATH` to a copy of occt-import-js's `dist/` folder to
load nothing from a CDN (an app that works offline, or must not download code).

```typescript
import {OCCTLoader, OCCTLoadPlugin} from '@threepipe/plugins-extra-importers'

viewer.addPluginSync(OCCTLoadPlugin)
OCCTLoader.LIBRARY_PATH = '/libs/occt-import-js/' // optional: your own copy
// optional: finer triangles (the distance to the surface as a part of the model's size)
OCCTLoader.PARAMS = {linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.0002}

const model = await viewer.load<IObject3D>('part.step')
```

occt-import-js and OpenCascade are under the [LGPL-2.1](https://github.com/kovacsv/occt-import-js/blob/main/LICENSE.md):
the plugin loads them as separate files (it does not bundle them), so an app can use or replace them as the licence asks.
Example: [step-load](https://threepipe.org/examples/#step-load/).
