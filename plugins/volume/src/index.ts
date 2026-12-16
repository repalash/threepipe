/**
 * @threepipe/plugin-volume: volume rendering for threepipe.
 *
 * - {@link VolumeObject}: a volume in the scene, with named fields (as a USD volume) and a {@link VolumeMaterial}.
 * - {@link VolumeData}: one field on a regular grid; extends three.js `Volume`.
 * - {@link VolumeMaterial}: the ray march, built from replaceable shader hooks.
 * - {@link TransferFunction}: value to colour and opacity; presets in {@link volumePresets}.
 * - {@link LabelTable}: the look of each label of a label map ({@link VolumeMaterial.labelField}).
 * - {@link VolumePlugin}: glTF saving and the quality switch while moving.
 * - {@link NRRDLoadPlugin}: `.nrrd` files through the three.js `NRRDLoader`.
 * - {@link NIfTILoadPlugin}: NIfTI files (`.nii`, `.nii.gz`).
 * - {@link MetaImageLoadPlugin}: MetaImage files (`.mha`, `.mhd`).
 * - {@link DICOMLoadPlugin}: DICOM series and multi-frame files.
 * - {@link TIFFLoadPlugin}: TIFF stacks (OME-TIFF, ImageJ hyperstacks, numbered slices) and TIFF textures.
 * - {@link FITSLoadPlugin}: FITS images and cubes (astronomy).
 * - Derived fields, computed on the GPU: {@link MinMaxBlocks}, {@link EmptySpaceMap}, {@link GradientField},
 *   {@link LightVolume} (shadows), {@link AmbientOcclusionVolume}, {@link LightCache} (cloud light), and
 *   {@link DerivedField} / {@link VolumeKernel} for your own.
 */
export {VolumeData, nrrdSpaceToRas, rasDirection, slicerSegments, unitInMetres} from './VolumeData'
export type {VolumeDataOptions, VolumeGpuFormat, VolumeDataEventMap} from './VolumeData'
export {VolumeMaterial} from './VolumeMaterial'
export type {VolumeRenderMode, VolumeShading, VolumeLightModel, VolumeCloudDebug, VolumeDerivedContext, VolumeMaterialExtension} from './VolumeMaterial'
export {VolumeGBufferMaterial} from './VolumeGBufferMaterial'
export {VolumeDepthMaterial} from './VolumeDepthMaterial'
export {VolumeObject, defaultUnitScale} from './VolumeObject'
export type {VolumeObjectOptions, VolumeFieldLink, VolumeOrientation} from './VolumeObject'
export {TransferFunction} from './TransferFunction'
export type {TransferFunctionPreset, TransferFunctionEventMap} from './TransferFunction'
export {LabelTable} from './LabelTable'
export type {VolumeLabel, VolumeLabelInput, LabelTableEventMap} from './LabelTable'
export {parseLabelTable, parseNiiVueLabels, parseItkSnapLabels, toSlicerColorTable} from './library/labelFormats'
export type {ParsedLabelTable, LabelTableFormat} from './library/labelFormats'
export {LabelColorVolume} from './derived/LabelColorVolume'
export type {LabelColorVolumeParams} from './derived/LabelColorVolume'
export {scaleValue, unscaleValue, valueScales, valueScaleGLSL} from './scaling'
export type {VolumeValueScale} from './scaling'
export {VolumePlugin} from './VolumePlugin'
export {NRRDLoadPlugin} from './loaders/NRRDLoadPlugin'
export type {NRRDLoadOptions} from './loaders/NRRDLoadPlugin'
export {NIfTILoadPlugin} from './loaders/NIfTILoadPlugin'
export type {NIfTILoadOptions} from './loaders/NIfTILoadPlugin'
export {MetaImageLoadPlugin} from './loaders/MetaImageLoadPlugin'
export type {MetaImageLoadOptions} from './loaders/MetaImageLoadPlugin'
export type {VolumeLoadOptions} from './loaders/common'
export {DICOMLoadPlugin} from './loaders/DICOMLoadPlugin'
export {TIFFLoadPlugin} from './loaders/TIFFLoadPlugin'
export {FITSLoadPlugin} from './loaders/FITSLoadPlugin'
export type {FITSLoadOptions} from './loaders/FITSLoadPlugin'
export {readFits, parseFitsHeader, fitsHdus} from './loaders/fits'
export type {FitsHeader, FitsHdu, ReadFitsOptions} from './loaders/fits'
export type {TIFFLoadOptions} from './loaders/TIFFLoadPlugin'
export {tiffLibrary, loadGeoTiff, tiffLayout, readTiffVolume, readTiffTexture, stackPages, isTiffStack} from './loaders/tiff'
export type {GeoTiffModule, GeoTiff, GeoTiffImage, TiffLayout, ReadTiffOptions} from './loaders/tiff'
export type {DICOMLoadOptions} from './loaders/DICOMLoadPlugin'
export {parseDicomImage, buildDicomSeries, readDicomSeries, registerDicomDecoder, getDicomDecoder, isDicom, DICOM_NATIVE_SYNTAXES, DICOM_RLE_SYNTAX} from './loaders/dicom/dicom'
export type {DicomImage, DicomFrame, DicomSeries, DicomSeriesInfo, DicomDecoder, DicomFrameInfo} from './loaders/dicom/dicom'
export {dicomCodecs, registerDefaultDicomDecoders} from './loaders/dicom/codecs'
export {decodeDicomRle} from './loaders/dicom/rle'
export {readMetaImage, parseMetaImageHeader, metaImageDataFile} from './loaders/metaImage'
export type {MetaImageHeader, ReadMetaImageOptions} from './loaders/metaImage'
export {readNifti, parseNiftiHeader, niftiAffine, niftiScale, niftiUnits, NIFTI_INTENT_LABEL} from './loaders/nifti'
export type {NiftiHeader, ReadNiftiOptions} from './loaders/nifti'
export {volumeGLTFExtension, VOLUME_GLTF_EXTENSION} from './gltf'
export type {VolumeGltfExtensionData} from './gltf'
export {volumePresets, registerVolumePreset, defaultVolumePresetName, colorMaps, volViewPresets} from './library'
export {parseClut, toClut, parseNiiVueColormap} from './library/transferFormats'
export type {ParsedTransferFunction, NiiVueColormap} from './library/transferFormats'
export {VolumeKernel} from './derived/VolumeKernel'
export type {VolumeKernelOptions} from './derived/VolumeKernel'
export {DerivedField} from './derived/DerivedField'
export type {DerivedFieldPass, DerivedFieldEventMap, DerivedTargetOptions} from './derived/DerivedField'
export {MinMaxBlocks} from './derived/MinMaxBlocks'
export {EmptySpaceMap} from './derived/EmptySpaceMap'
export {PathEnvironment} from './derived/PathEnvironment'
export type {EmptySpaceMode, EmptySpaceParams} from './derived/EmptySpaceMap'
export {GradientField, gradientMaxLength} from './derived/GradientField'
export {LightVolume} from './derived/LightVolume'
export {LightCache} from './derived/LightCache'
export type {LightCacheParams} from './derived/LightCache'
export type {LightVolumeParams} from './derived/LightVolume'
export {decodeLightDepth, encodeLightDepth, LIGHT_DEPTH_K, lightDepthOf} from './derived/lightDepth'
export {AmbientOcclusionVolume} from './derived/AmbientOcclusionVolume'
export type {AmbientOcclusionParams} from './derived/AmbientOcclusionVolume'
export type {VolumeOpacityParams} from './derived/opacityParams'
export {generateVolume, volumeNoiseGLSL} from './procedural'
export {generateCloudVolume, applyCloudMaterial, CLOUD_OPACITY_C} from './clouds/generateCloud'
export type {CloudVolumeOptions} from './clouds/generateCloud'
export {CloudDetailExtension, cloudDetailGLSL, cloudNoiseTexture} from './clouds/CloudDetailExtension'
export {VolumeShaftsPlugin, VolumeShaftsPass} from './VolumeShaftsPlugin'
export type {CloudLabInfo} from './clouds/CloudDetailExtension'
export {cloudForms, cloudLightingRigs, cloudLabDirection, cloudLabToThree, cloudLabRandom, buildCloudScaffold, cloudNoiseTile, cloudShapeGLSL, cloudCommonGLSL, cloudScaffoldGrid, cloudSkyTexture, CLOUD_NOISE_SIZE, cloudLabFrame, cloudLabFlight, CLOUD_FLIGHT_DURATION, cloudLabExperiences, cloudLabExperienceView, cloudLabFilm, CloudLabFilmToneMapping} from './clouds/cloudLab'
export type {CloudForm, CloudFormName, CloudLightingRig, CloudLightingName, CloudLabView, CloudLabExperience} from './clouds/cloudLab'
export {TransferFunctionEditor} from './ui/TransferFunctionEditor'
export type {TransferFunctionEditorOptions, TransferFunctionEditorUndo} from './ui/TransferFunctionEditor'
export type {ProceduralVolumeOptions} from './procedural'
export {studioLightingRigs, studioLightDirection, createStudioLights} from './studio'
export type {StudioLight, StudioLightingRig, StudioLightingName} from './studio'
