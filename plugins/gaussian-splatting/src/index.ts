/**
 * Gaussian splatting for threepipe, rendered with [Spark](https://sparkjs.dev) (MIT License, World Labs).
 */
export {GaussianSplattingPlugin} from './GaussianSplattingPlugin'
export {GaussianSplatLoader, type SplatImportOptions} from './GaussianSplatLoader'
export {setupSplatObject, isSplatMesh, type ISplatObject} from './splatObject'
export {
    GaussianSplatOverlayPass,
    SplatOverlayMaterial,
    splatOverlayFragmentShader,
    splatOverlayScreenPatch,
    makeSplatOverlayScreenExtension,
    SPLAT_OVERLAY_TEXTURE,
} from './SplatOverlay'
export {readPlyHeader, isGaussianSplatPly, type PlyHeader} from './splatPly'
export {
    GLTFGaussianSplattingImport,
    GLTFGaussianSplattingExport,
    KHR_GAUSSIAN_SPLATTING,
    splatGltfExportMode,
    canReadSplats,
    type KHRGaussianSplattingDef,
    type SplatGltfExportMode,
} from './gltfGaussianSplatting'
export {
    readSplatData,
    createSplatMesh,
    SH_C0,
    SH_DEGREE_COEFS,
    type SplatData,
    type SplatWriteSource,
    type SplatWriteValues,
} from './splatData'

/**
 * The [Spark](https://sparkjs.dev) library bundled in this package (with threepipe's three.js): `SplatMesh`,
 * `SplatEdit`, `dyno`, `PackedSplats` and the rest, for apps that make or edit splats in code.
 */
export * as spark from '@sparkjsdev/spark'
