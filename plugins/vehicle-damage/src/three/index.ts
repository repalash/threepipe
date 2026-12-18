/**
 * `@threepipe/vehicle-damage/three`: plain three.js (no threepipe) for a damage body's look. {@link DamageDeformer} bends
 * meshes with the damage lattice (re-deformed only where it moved, normals from the deformed surface by
 * {@link computeVertexNormalsFast}, rigid groups by shape matching, loose panels frozen), the damage attributes a paint
 * shader reads ({@link initDamageAttributes}, {@link updateDamageAttributes}), and the x-ray of the lattice
 * ({@link DamageXray}, three/examples fat lines; {@link DamageXrayBase} for other line classes), and a model part's rigid
 * block ({@link findRigidBlock}) and its split into the block's pieces and the rest ({@link splitByBlock}).
 * @module
 */
export {computeTangentsFast, computeVertexNormalsFast} from './normals'
export {initDamageAttributes, updateDamageAttributes} from './attributes'
export {DamageDeformer, plainPositions, plainDeformAttributes} from './DamageDeformer'
export type {DeformedPart, DeformedPartOptions, RigidGroup} from './DamageDeformer'
export {DamageXrayBase, XRAY_MODES, XRAY_STYLE} from './DamageXrayBase'
export type {XrayMode, XrayClasses} from './DamageXrayBase'
export {DamageXray} from './DamageXray'
export {findRigidBlock, geometryPieces, splitByBlock} from './blocks'
export type {GeometryPiece} from './blocks'
