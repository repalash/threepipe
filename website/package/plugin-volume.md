---
prev: 
    text: '@threepipe/plugin-gaussian-splatting'
    link: './plugin-gaussian-splatting'

next: 
    text: '@threepipe/plugin-svg-renderer'
    link: './plugin-svg-renderer'

---

# @threepipe/plugin-volume

Volume rendering for [threepipe](https://threepipe.org): scans, microscopy, simulation data and effects as normal scene objects, with transfer functions and presets.

[Example](https://threepipe.org/examples/#volume-plugin/) &mdash;
[Benchmark](https://threepipe.org/examples/#volume-benchmark/) &mdash;
[Lighting](https://threepipe.org/examples/#volume-lighting/) &mdash;
[Showcase](https://threepipe.org/examples/#volume-showcase/) &mdash;
[Nebula](https://threepipe.org/examples/#volume-nebula/) &mdash;
[Clouds](https://threepipe.org/examples/#volume-clouds/) &mdash;
[Cloud forms](https://threepipe.org/examples/#volume-cloud-forms/) &mdash;
[Cloud flight](https://threepipe.org/examples/#volume-cloud-flight/) &mdash;
[Fractal](https://threepipe.org/examples/#volume-fractal/) &mdash;
[Transfer function](https://threepipe.org/examples/#volume-transfer-function/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/plugins/volume/src/index.ts) &mdash;
[API Reference](https://threepipe.org/plugins/volume/docs)

```bash
npm install @threepipe/plugin-volume
```

```ts
import {ThreeViewer, ProgressivePlugin, GBufferPlugin} from 'threepipe'
import {NRRDLoadPlugin, VolumeObject} from '@threepipe/plugin-volume'

const viewer = new ThreeViewer({canvas, plugins: [ProgressivePlugin, GBufferPlugin, NRRDLoadPlugin]})

const volume = await viewer.load<VolumeObject>('https://threejs.org/examples/models/nrrd/stent.nrrd', {autoScale: true, autoCenter: true})
volume.material.mode = 'composite'          // 'mip' | 'minip' | 'average' | 'iso' | 'xray'
volume.material.setPreset('colormap:inferno') // or 'CT-Bone', 'MR-Default', ... (volumePresets)
volume.material.range.set(0.1, 1)           // value range shown, in data units
```

Your own data:

```ts
import {VolumeData, VolumeObject} from '@threepipe/plugin-volume'

const data = new VolumeData({data: new Uint8Array(64 ** 3), size: [64, 64, 64], spacing: [1, 1, 1], units: 'mm'})
viewer.scene.addObject(new VolumeObject(data))
```

Made on the GPU from a GLSL function (noise functions included, see `volumeNoiseGLSL`):

```ts
import {generateVolume, VolumeObject} from '@threepipe/plugin-volume'

const clouds = generateVolume(viewer.renderManager.webglRenderer, {
    size: [192, 96, 192],
    glsl: `float density(vec3 p) { return smoothstep(0.45, 0.7, volFbm(p * 6.0, 5)) * smoothstep(0.0, 0.2, p.y); }`,
})
viewer.scene.addObject(new VolumeObject(clouds))
```

## What is in it

| Class | What it is |
| --- | --- |
| `VolumeObject` | A volume in the scene: a three.js `BoxGeometry` mesh sized from the voxel count and spacing, with named fields (as a USD `UsdVolVolume`) and a `VolumeMaterial`. The object owns its fields; the material shows `material.sourceField` (else the active field), so one material can be shared. Move, select, copy and dispose it like any mesh |
| `VolumeData` | One field on a regular grid; extends three.js `Volume`, so `NRRDLoader` results and `VolumeSlice` work with it. Uploads as R8 (8-bit), R16F (default for everything else) or R32F, downsampled when it is over `maxGpuBytes` (512 MiB by default) or the GPU's 3D texture size |
| `VolumeMaterial` | The ray march. Modes: composite, MIP, MinIP, average, isosurface, x-ray. Opacity corrected for the step length, jittered ray start that `ProgressivePlugin` averages, lower sampling rate while moving, empty space skipping, lighting by the scene (surface, volume or hybrid shading), shadows, ambient occlusion, tricubic sampling |
| `TransferFunction` | Value to colour and opacity, as control points; baked into a lookup texture |
| `LabelTable` | The look of each label of a label map (segmentation): name, colour, opacity, visibility; NiiVue, ITK-SNAP, 3D Slicer and FreeSurfer tables (`parseLabelTable`) |
| `volumePresets` | The 30 VolView presets (CT, MR, ultrasound) and one preset per colour map (viridis, magma, inferno, plasma, grayscale, cool-warm, black-body, x-ray, jet) |
| `VolumePlugin` | glTF saving and loading, the quality switch while moving, building the derived fields before each frame |
| `MinMaxBlocks`, `EmptySpaceMap`, `GradientField` | Derived fields, computed on the GPU and cached: the value range of each block of voxels, the distance from each block to the nearest one that shows (for skipping), the gradient |
| `LightVolume`, `AmbientOcclusionVolume` | Derived fields for lighting: the light that reaches each point from the shadow light, and the local ambient occlusion |
| `VolumeGBufferMaterial` | Draws an isosurface into the G-buffer (depth, normal, flags), so SSAO and the other G-buffer effects see it |
| `DerivedField`, `VolumeKernel` | Make your own: a GLSL function run once per voxel into a 3D render target, a few layers per frame |
| `NRRDLoadPlugin` | `.nrrd` files through the three.js `NRRDLoader` |
| `NIfTILoadPlugin` | NIfTI-1 and NIfTI-2 (`.nii`, `.nii.gz`): brain MRI and most research scans; scaled by the file's slope and intercept, the frame of a 4D file with `fieldIndex`, label maps as segmentations |
| `MetaImageLoadPlugin` | MetaImage (`.mha`, `.mhd` with its data file next to it), the format of ITK and 3D Slicer; compressed data, multi channel images (`fieldIndex`) |
| `DICOMLoadPlugin` | DICOM series (a dropped folder, a zip, `loadSeries(urls)`) and multi-frame files (`.dcm`, enhanced CT and MR): slices sorted by position, spacing from positions, patient space, rescale to real units; uncompressed, deflated and RLE files read as they are, JPEG, JPEG lossless, JPEG-LS, JPEG 2000 and HTJ2K decoded by the Cornerstone codecs, fetched on first use |
| `TIFFLoadPlugin` | TIFF: stacks (several pages, OME-TIFF, ImageJ hyperstacks; `fieldIndex` for the channel and time point; voxel size from the file) as volumes, numbered single-page slices loaded together as one stack (`fieldIndex` for the sample of RGB slices), and single images as textures in every browser. geotiff.js, fetched on first use |
| `FITSLoadPlugin` | FITS images and cubes (`.fits`, `.fits.gz`), the format of astronomy: BSCALE and BZERO, undefined values made empty, more axes with `fieldIndex`, the header in `data.fitsHeader` |
| `generateVolume`, `volumeNoiseGLSL` | A volume made on the GPU from `float density(vec3 p)`, one layer per draw, read back into a `VolumeData` (so it is processed and saved like loaded data); value, fractal and cellular noise and domain warping in GLSL |
| `generateCloudVolume`, `applyCloudMaterial` | Clouds from Cloud Lab's catalog (MIT): 8 forms (cumulus, cumulonimbus, cirrus, lenticular, mammatus, stratocumulus, supercell, sea of clouds) from a seed, baked on the GPU as Cloud Lab's distance-like field; the material makes its density and extinction per km, so edges stay smooth at any scale. `cloudLightingRigs` and `cloudSkyTexture` give Cloud Lab's 7 lights and their skies |
| `CloudDetailExtension` | Cloud Lab's render-time detail for those clouds: erosion near the surface finer than the voxels (5 m features on a 72 m grid) and the motion of the cloud (`time`, `wind`, `shear`, `lift`, `swirl`), which moves its light with it. It bounds what it changes (`skipBounds`), so empty space skipping stays on and exact |
| `VolumeShaftsPlugin` | Cloud Lab's air round a cloud: light shafts (the air in the cloud's shadow darkens, the lit air glows toward the sun) and beams from the sun through the openings of the cloud. With `VolumeMaterial.nearFade` and `haze`, and Cloud Lab's tone curve (`CloudLabFilmToneMapping` for `TonemapPlugin`), the clouds look as in Cloud Lab |

### Notes

- **`VolumePlugin`** builds the empty space maps, the lighting and the shadow and occlusion volumes before each frame, and saves volumes in glb files. The load plugins add it; add it to the viewer yourself when no loader does (volumes made in code). Without it, volumes are drawn unlit and without skipping.
- **DICOM**: drop a folder or a zip of DICOM files (any names, with or without an extension) or call `viewer.getPlugin(DICOMLoadPlugin).loadSeries(urls)`: the files are grouped as one asset (`IImporter.group` in threepipe's importer), split into series (by series, size and orientation; several echoes or phases at the same positions give several volumes), the slices sorted along their normal and spaced by their positions (a warning when the spacing is uneven). Values go through the rescale (Hounsfield units for CT); MONOCHROME1 is inverted as ITK does. `data.dicomSeries` holds the series uid, description and modality. Compressed files fetch their decoder the first time it is needed, from jsDelivr (`dicomCodecs.baseUrl` to serve them yourself). Not supported: colour images, 12-bit JPEG (extended process), segmentation objects beyond their binary masks.
- **Orientation** (`volume.orientation`): scans load standing in their patient space, from the file (NRRD `space` and `space directions`, the NIfTI sform or qform, the MetaImage `TransformMatrix`, the DICOM image orientation and positions): the head up (+y), the face toward +z, the patient's left toward +x, oblique scans turned to match. `data.direction` and `data.origin` hold it (RAS). `'data'` shows the grid in its voxel axes instead. Change it with `volume.setOrientation('data')` or the Orientation menu of the object's UI. It sets the object's rotation, and a negative x scale for a mirrored grid (common in NIfTI). A saved scene keeps its own rotation. Data with no patient space (made in code) is not turned.
- **Slanted grids**: a grid whose slices are not square to its rows and columns (a CT scan with a tilted gantry, a NIfTI or NRRD with a sheared affine) is drawn as a slanted box (`volume.boxShear`), each voxel where its file puts it; nothing is resampled (3D Slicer and dcm2niix resample such scans).
- **Label maps** (segmentations, atlases): a field with `data.labelMap = true` holds integer label ids, stored exactly on the GPU and never averaged. Set `material.labelField` to its name: the labels are drawn with the look of each id from `material.labels` (a `LabelTable`: colour, opacity, show or hide, `showOnly`), as smooth, lit surfaces (a colour volume built on the GPU, filtered linearly). When the label map is the field shown, only the labels show; else they show over the scan in the same ray march, so the two mix correctly. A label map on another grid lines up through the patient spaces of the two fields. `material.importLabelTable(text)` reads NiiVue (JSON), ITK-SNAP, 3D Slicer and FreeSurfer tables. NIfTI files with the label intent and 3D Slicer `.seg.nrrd` files (with their segment names and colours) load as label maps; `viewer.load(url, {segmentation: true})` makes any file one. Composite mode only; empty space skipping is off while labels show (the skip maps do not know them yet).
- **Value scale** (`material.valueScale`): `log`, `sqrt` or `asinh` spread the values over the transfer function so faint values get more of it, for data with a large dynamic range (astronomy, fluorescence, simulations). The functions of SAOImage DS9 (`logExponent` for log). The iso value, the empty space maps, the lighting and the histogram of the editor follow it.
- **Depth**: add `GBufferPlugin` and rays stop at opaque meshes inside the volume. Without it, the volume box is depth tested as a whole.
- **Camera far plane**: the volume is drawn with the back faces of its box, so a pixel whose back face is past `camera.far` is not drawn at all, also the part of the volume in front of the far plane. Keep the volume inside the far plane, or raise `camera.far` (rays also stop at `camera.near` and `camera.far`).
- **Opacity** is per distance: the transfer function opacity is for `material.opacityUnitDistance` in the units of the field (the smallest voxel spacing by default), and each step is corrected for its physical length, so data with thick slices looks the same from every side.
- **Clip planes**: set `material.clippingPlanes` (three.js planes); as for any three.js material they apply only with `viewer.renderManager.webglRenderer.localClippingEnabled = true`. The planes shorten the rays; with `clipIntersection` a point is clipped only when all planes clip it. The global planes of the renderer (`webglRenderer.clippingPlanes`) cut too, each on its own. Both cut the shadows and the ambient occlusion as well. `material.cropMin` and `cropMax` crop the box in texture coordinates.
- **Shader hooks**: the march calls `volSample`, `volClassify`, `volShade` and `volBlend`. A material extension replaces one by defining `VOL_CUSTOM_SAMPLE`, `VOL_CUSTOM_CLASSIFY`, `VOL_CUSTOM_SHADE` or `VOL_CUSTOM_BLEND` and the function in its `parsFragmentSnippet`. See `src/shaders/volume.frag.glsl`. `volSample` and `volClassify` (and the voxel model around them) are in `src/shaders/classify.glsl`, shared with the kernels that build the shadow and ambient occlusion volumes: an extension that replaces one sets `lightingKernels: true` (`VolumeMaterialExtension`) when its code uses only the names there (`volumeMap`, `transferMap`, `uValueMap`, `volReconstruct`, `volClassifyTransfer`) and its own uniforms, and the kernels then use it too. Without it, shadows and ambient occlusion are not drawn for that material.
- **Saving**: a volume is saved in a glb as a link to its data file (the `WEBGI_volume` node extension) with its material settings; the voxels are not embedded. A volume made in code has no file to link to, so only its box is saved.
- **Empty space skipping** (`material.emptySpaceSkipping`, on by default): rays jump over blocks of voxels (`skipBlockSize`, 8³ by default) that add nothing: all their values have zero opacity on the transfer function (composite, x-ray), they do not contain the iso value (iso), or they cannot change the result so far (MIP, MinIP). The jumps use a Chebyshev distance map of the empty blocks (Deakin and Knackstedt 2019). Only samples that add nothing are left out, so the image is the same. The maps are built on the GPU by `VolumePlugin` and rebuilt when the transfer function, range, mode or data change; without the plugin every sample is read. It is off with a material extension that replaces `volSample` or `volClassify`. Gains depend on the data: sparse data gains the most, dense data with nothing to skip pays a small cost per block. See the benchmark example, and `material.debugSteps` for the samples per pixel.
- **Memory**: a field larger than `VolumeData.maxGpuBytes` (default `VolumeData.defaultMaxGpuBytes`, 512 MiB) or the GPU's `MAX_3D_TEXTURE_SIZE` is uploaded downsampled, with a warning; `data.textureSize` gives the size on the GPU. `VolumePlugin` shows the GPU memory of the volumes and their derived fields.
- **Lighting** (`material.shading`): `surface` shades each sample as a surface with the gradient as its normal (Lambert and GGX, like a mesh), `volume` scatters the light with a phase function (`anisotropy`), `hybrid` mixes them by the gradient length (`gradientFactor`). The light comes from the three.js lights of the scene (directional, point, spot, hemisphere, ambient, light probes) and from `scene.environment`, which `VolumePlugin` turns into spherical harmonics. A volume next to a mesh of the same shape is lit the same. Iso mode is shaded as a surface. The shading model follows vtk.js and Exposure Render. `multipleScattering` adds light scattered more than once (the octave approximation of Wrenninge 2015, as in Frostbite's clouds), for bright, soft clouds.
- **Transfer function editor** (`material.transferFunctionEditor`): drag the opacity curve over the histogram of the data (click to add a point, double-click or long press to remove), drag or tap the colour stops, and drag the window bar to set the range; presets, `.clut` load and save; each drag is one undo step with `UndoManagerPlugin`. It is plain DOM: Tweakpane shows it in the "Transfer Function" folder of `material.uiConfig`, and `editor.element` goes anywhere else. (The Blueprint UI does not show it yet.)
- **Transfer function files**: `material.importTransferFunction(text)` reads an MRIcroGL `.clut` table, a NiiVue colour map (JSON) or a saved transfer function, and takes the file's value range when it has one; `material.transferFunction.toClut(range)` writes one. `data.histogram(bins)` counts the values, for editors.
- **Intensity** (`material.intensity`): scales the colour in every mode. Unlit, the transfer function colour is emitted light, and above 1 it glows with `BloomPlugin` (from `@threepipe/webgi-plugins`).
- **Hooks with bounds**: a material extension can replace `volWarp` (where the march reads the field and its light for a point of the ray: content that moves, the box and the depth stay) besides `volSample`, `volClassify`, `volShade` and `volBlend`. With `lightingKernels: 'base'` the lighting fields are built from the stored field without its hooks. With `skipBounds()` (how far it can change a value, and move content) empty space skipping stays on: the map widens each block's range by the value and the march shortens its skips by the move, so the image is the same.
- **Cloud light** (`material.lightModel = 'cloud'`, volume or hybrid shading): Cloud Lab's light for clouds, smoke and other thick media. A `LightCache` per volume (Cloud Lab's cache, at most about 2 million voxels, built from mips of the extinction) holds the sun's optical depth by a widening cone, how open the sky is above and the space below, and the lit mass, whose mips are the light from lit neighbours. The march adds two short taps toward the sun for the detail finer than the cache, three scattering orders that fade slowly, and the sky and ground fill (from the environment, plus `cloudSkyLight` and `cloudGroundLight`). `cloudScattering` scales the scattered light; `cloudDebug` shows each part. It replaces the light volume, the occlusion volume and the octaves of the standard model. The mips are made with a WebGL call from the plugin: three.js r168 cannot make them for 3D render targets.
- **Steps that grow** (`material.stepGrowth`, composite mode): the step grows by this fraction per world unit from the camera (Cloud Lab's clouds: 0.04 per km), so the far parts of a large volume take fewer samples. The samples follow a fixed series per pixel, so empty space skipping still reads the same ones. `applyCloudMaterial` sets Cloud Lab's growth; with it and Cloud Lab's taps toward the sun (a coarser erosion for the first, the stored field for the second, read by hooks through `volSampleDetail`), the cloud examples draw in about 21 ms on an Apple M4 Pro at 2040×1214, against Cloud Lab's 23 ms on the same view.
- **Air** (Cloud Lab's): `material.haze` fades what the volume shows toward `hazeColor` with the distance its light travels (extinction per world unit; Cloud Lab's is 0.0062 per km times its haze), and `nearFade` thins the volume next to the camera so a camera inside a cloud sees through it (composite mode). `VolumeShaftsPlugin` adds the shafts and beams: a half resolution pass traces the camera's transmittance through the volume as it is drawn (its `volWarp` and `volSample` hooks too) and the air toward the sun through the `LightCache`; a full resolution pass darkens the shadowed air and adds the light the lit air scatters, before the temporal filter averages its noise; the beams are added in the screen pass after the tone mapping, as Cloud Lab adds them on its display image. `rays`, `haze` and `beams` are Cloud Lab's settings; `kmPerUnit` for scenes not in km. One volume (`volume`, else the first with a cloud light), perspective cameras; meshes do not cut the shafts yet. `VolumePlugin` registers Cloud Lab's tone curve with `TonemapPlugin` (`toneMapping = CloudLabFilmToneMapping`).
- **Path tracing** (`material.lightModel = 'pathtrace'`, composite mode with shading): the ground truth of the lit volume, a WebGL2 port of volren (nihofm/volren, MIT) that converges over the frames of `ProgressivePlugin`. A path finds its collisions by delta tracking and its light from the environment by ratio tracking, both against the largest optical depth of each block (built with the empty space map, walked block by block); at each collision it samples the environment by its luminance (`PathEnvironment`, an importance map with its mips) and the Henyey-Greenstein phase function (`anisotropy`), weighted by multiple importance sampling, until Russian roulette or `pathBounces` ends it. At each collision it scatters as the material shades in real time: with `hybrid` shading it is a surface (Lambert and GGX, `roughness`, `specular`, normal from the gradient) with the probability `1 - exp(-gradientFactor |gradient|)`, else the phase function (Exposure Render's stochastic choice, Kroes et al. 2012); `surface` and `volume` shading take only one. The transfer function's colour times `pathAlbedo` is the albedo. The scene's directional, point and spot lights and its environment light it (equirectangular; cube maps are not supported yet), with `environmentIntensity` and its rotation. A white medium in a uniform environment of 0.5 converges to 0.50004 (float sums).
- **Shadows** (`material.shadows`): the volume shadows itself from one light: the first directional, spot or point light that casts shadows (else the first directional light). A light volume at `lightingResolution` (0.5 per axis by default) is built on the GPU by sweeping slices from the side of the light, rebuilt when the light, the transfer function, the crop box or the data change (what the crop cuts away casts no shadow), and kept double buffered so it does not flicker. Point and spot lights are taken as coming from the centre of the volume. The volume does not yet receive the shadows of meshes, or cast shadows on them.
- **Ambient occlusion** (`material.ambientOcclusion`, `aoRadius`): darkens the environment and ambient light in creases and inside dense parts, from a precomputed occlusion volume.
- **Tricubic sampling** (`material.sampling = 'cubic'`): a B-spline from 8 linear lookups, smoother surfaces and normals, about 8 times the texture reads.
- **Isosurfaces** write their depth, so they are depth tested with the scene, and are drawn into the G-buffer (`VolumeGBufferMaterial`, the `customGBufferMaterial` of the object) for SSAO, outlines and depth of field.
- **Gradient texture** (`material.gradientTexture`): shading reads a precomputed gradient (4 bytes per voxel) instead of six samples, which makes lit composite rendering cheaper.
- **Transparency with rgbm**: with `rgbm: true` (the viewer default), threepipe up to 0.6.1 blends transparent objects, volumes included, with their opacity applied twice, which darkens faint parts. Fixed in the next threepipe release; `rgbm: false` gives the correct result before.

### Not yet

More file formats (Zarr, OpenVDB, tile-compressed FITS), crop and clip handles in the view, slice views, shadows between volumes and meshes. Planned in the next phases.

## License

Apache-2.0. Includes data and shader code from other projects, see [NOTICE](https://github.com/repalash/threepipe/blob/master/plugins/volume/NOTICE).
