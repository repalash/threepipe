/**
 * `@threepipe/soft-damage/plugin`: the threepipe plugin. {@link SoftDamagePlugin} with {@link SoftDamageComponent}
 * (threepipe's `EntityComponentPlugin`) gives an object soft damage in the `RapierPhysicsPlugin`'s world
 * (`@threepipe/rapier/plugin`); the damage paint ({@link softDamagePaintExtension}) and the x-ray with threepipe's fat
 * lines ({@link ThreepipeDamageXray}). Everything of `.`, `./rapier` and `./three` is exported here too, except the
 * x-ray with three/examples' lines (`DamageXray`): threepipe's import maps don't map three/examples, use
 * {@link ThreepipeDamageXray}.
 * @module
 */
export * from '../index'
export * from '../rapier/index'
export {computeVertexNormalsFast} from '../three/normals'
export {initDamageAttributes, updateDamageAttributes} from '../three/attributes'
export {DamageDeformer} from '../three/DamageDeformer'
export type {DeformedPart, DeformedPartOptions, RigidGroup} from '../three/DamageDeformer'
export {DamageXrayBase, XRAY_MODES, XRAY_STYLE} from '../three/DamageXrayBase'
export type {XrayMode, XrayClasses} from '../three/DamageXrayBase'
export {SoftDamagePlugin} from './SoftDamagePlugin'
export {SoftDamageComponent} from './SoftDamageComponent'
export {ThreepipeDamageXray} from './ThreepipeDamageXray'
export {softDamagePaintExtension, setSoftDamageTextures, loadSoftDamageTextures} from './paint'
