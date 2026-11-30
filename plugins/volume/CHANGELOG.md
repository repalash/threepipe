# Changelog for @threepipe/plugin-volume

All notable changes to this plugin will be documented in this file.

[//]: # (The format is based on [Keep a Changelog]&#40;https://keepachangelog.com/en/1.1.0/&#41;, and this project adheres to [Semantic Versioning]&#40;https://semver.org/spec/v2.0.0.html&#41;.)

## [Unreleased]

### Added

- First version: `VolumeObject`, `VolumeData` (extends three.js `Volume`), `VolumeMaterial` (composite, MIP, MinIP, average, isosurface and x-ray modes; replaceable shader hooks; clip planes and crop box; stops at opaque meshes with `GBufferPlugin`; jitter averaged by `ProgressivePlugin`; lower sampling rate while moving), `TransferFunction`, the VolView presets and colour maps, `VolumePlugin` (glTF saving as a link to the data file, `WEBGI_volume`), `NRRDLoadPlugin`. Example: `examples/volume-plugin`
- Empty space skipping (`VolumeMaterial.emptySpaceSkipping`, on by default; `skipBlockSize`): per-block value ranges (`MinMaxBlocks`) and a Chebyshev distance map of the empty blocks (`EmptySpaceMap`), built on the GPU by `VolumePlugin`; composite, x-ray and iso rays jump over empty space, MIP and MinIP rays over blocks that cannot change the result. The image is the same with and without it
- Derived fields: `DerivedField` and `VolumeKernel`, GLSL kernels run per voxel into 3D render targets, a few layers per frame within `VolumePlugin.kernelBudget`, cached on the field (`VolumeData.getDerived`) and rebuilt when their inputs change or the WebGL context is restored. `GradientField` and `VolumeMaterial.gradientTexture`
- Memory budget: `VolumeData.maxGpuBytes` / `defaultMaxGpuBytes` and `VolumeData.maxTextureSize` (set from the GPU by `VolumePlugin`); a larger field is uploaded downsampled (`textureSize`, `downsampled`). `VolumePlugin.gpuMemoryMiB`
- Lighting: `VolumeMaterial.shading` (`none`, `surface`, `volume`, `hybrid`) with the three.js lights of the scene and the environment as spherical harmonics (`VolumePlugin`); `gradientFactor`, `anisotropy`, `roughness`, `specular`
- Shadows of the volume on itself (`shadows`, `LightVolume`, light propagation on the GPU) and local ambient occlusion (`ambientOcclusion`, `aoRadius`, `AmbientOcclusionVolume`), at `lightingResolution`, double buffered
- Tricubic B-spline sampling (`sampling: 'cubic'`)
- Iso mode writes its depth and goes into the G-buffer (`VolumeGBufferMaterial`, `VolumeObject.customGBufferMaterial`). Example: `examples/volume-lighting`
- `VolumeMaterial.debugSteps`: shows the samples read per pixel. Example: `examples/volume-benchmark`, frame time and samples per pixel with skipping off and on
- Fields belong to the `VolumeObject`; `VolumeMaterial.sourceField` picks one by name (else the active field), so a material can be shared by volumes with different data. Opacity per distance (`opacityUnitDistance`), so anisotropic voxels look right from every side. `clipIntersection` clip planes
- `TransferFunctionEditor`: a DOM editor for the transfer function and the range (opacity curve over the histogram, colour stops, window bar, presets, load and save), one undo step per drag; in the material's uiConfig (Tweakpane) as `material.transferFunctionEditor`. Example: `examples/volume-transfer-function`
- Transfer function files: `VolumeMaterial.importTransferFunction` reads MRIcroGL `.clut` tables, NiiVue colour maps and saved transfer functions (with their range); `TransferFunction.toClut`; `parseClut`, `toClut`, `parseNiiVueColormap`. `VolumeData.histogram`
- `VolumeMaterial.intensity` (HDR colour: emission above 1 blooms) and `multipleScattering` (Wrenninge's octave approximation for volume shading)
- `generateVolume`: a volume made on the GPU from a GLSL `density(p)` function, read back into a `VolumeData`; `volumeNoiseGLSL` (value, fractal and cellular noise, domain warping). Examples: `examples/volume-nebula`, `examples/volume-clouds`, `examples/volume-fractal`, and `examples/volume-showcase` (a cinematic render of a CT angiography of the head and neck)
- Orientation: scans stand in their patient space (`VolumeObject.orientation`, `'anatomical'` by default, or `'data'` for the voxel axes; `setOrientation`, `applyOrientation`, and an Orientation menu in the object's UI). `VolumeData.direction` and `origin` (RAS), read from NRRD `space`, `space directions` and `space origin`; `nrrdSpaceToRas`, `rasDirection`
- `NIfTILoadPlugin`: NIfTI-1 and NIfTI-2 (`.nii`, `.nii.gz`), the sform or qform as the patient space, slope and intercept, 4D frames (`fieldIndex`), label maps; `readNifti`, `parseNiftiHeader`, `niftiAffine`. `MetaImageLoadPlugin`: `.mha` and `.mhd` + data file, compressed, multi channel; `readMetaImage`. `VolumeLoadOptions` shared by the loaders. Example: `examples/volume-mri` (the MNI 152 brain from a NIfTI file)
- The shadow and ambient occlusion volumes leave out what the crop box cuts away (`VolumeOpacityParams.cropMin`, `cropMax`), so a cut surface is lit
- Label maps: `VolumeData.labelMap` (exact ids on the GPU, picked when downsampled, `labelIds`), `LabelTable` (look per id, `showOnly`), `VolumeMaterial.labelField`, `labels`, `labelOpacity`, `importLabelTable`, `labelTransform` (label maps on another grid line up by the patient space); a GPU colour volume per label map (`LabelColorVolume`) for smooth, lit label surfaces, alone or over the scan in one march; labels in the shadow and occlusion volumes. NIfTI label intent and 3D Slicer `.seg.nrrd` segments load as label maps. `parseLabelTable` (NiiVue, ITK-SNAP, Slicer, FreeSurfer), `toSlicerColorTable`. Example: `examples/volume-labels` (the Allen Human Reference Atlas)
- `VolumeMaterial.valueScale` (`linear`, `log`, `sqrt`, `asinh`, as SAOImage DS9) and `logExponent`
