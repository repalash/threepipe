/**
 * Gaussian splatting for threepipe, rendered with [Spark](https://sparkjs.dev) (MIT License, World Labs).
 */
export {GaussianSplattingPlugin} from './GaussianSplattingPlugin'
export {GaussianSplatLoader, type SplatImportOptions} from './GaussianSplatLoader'
export {setupSplatObject, isSplatMesh, type ISplatObject} from './splatObject'
export {readPlyHeader, isGaussianSplatPly, type PlyHeader} from './splatPly'

/**
 * The [Spark](https://sparkjs.dev) library bundled in this package (with threepipe's three.js): `SplatMesh`,
 * `SplatEdit`, `dyno`, `PackedSplats` and the rest, for apps that make or edit splats in code.
 */
export * as spark from '@sparkjsdev/spark'
