/**
 * `@threepipe/vehicle-damage/plugin`: the threepipe plugin. {@link VehicleDamagePlugin} with {@link VehicleDamageComponent}
 * (threepipe's `EntityComponentPlugin`) gives an object vehicle damage in the `RapierPhysicsPlugin`'s world
 * (`@threepipe/rapier/plugin`); the damage paint ({@link vehicleDamagePaintExtension}) and the x-ray with threepipe's fat
 * lines ({@link ThreepipeDamageXray}). Everything of `.`, `./rapier` and `./three` is exported here too, except the
 * x-ray with three/examples' lines (`DamageXray`): threepipe's import maps don't map three/examples, use
 * {@link ThreepipeDamageXray}.
 * @module
 */
export * from '../index'
export * from '../rapier/index'
export {computeTangentsFast, computeVertexNormalsFast} from '../three/normals'
export {initDamageAttributes, updateDamageAttributes} from '../three/attributes'
export {DamageDeformer, plainPositions, plainDeformAttributes} from '../three/DamageDeformer'
export type {DeformedPart, DeformedPartOptions, RigidGroup} from '../three/DamageDeformer'
export {DamageXrayBase, XRAY_MODES, XRAY_STYLE} from '../three/DamageXrayBase'
export type {XrayMode, XrayClasses} from '../three/DamageXrayBase'
export {findRigidBlock, geometryPieces, splitByBlock} from '../three/blocks'
export type {GeometryPiece} from '../three/blocks'
export {VehicleDamagePlugin} from './VehicleDamagePlugin'
export type {
    VehicleDamageBody, VehicleDamageBodyContext, VehicleDamageBodyProvider,
} from './VehicleDamagePlugin'
export {VehicleDamageComponent} from './VehicleDamageComponent'
export type {VehicleDamageBodyOptions} from './VehicleDamageComponent'
export {ThreepipeDamageXray} from './ThreepipeDamageXray'
export {vehicleDamagePaintExtension, setVehicleDamageTextures, loadVehicleDamageTextures} from './paint'
