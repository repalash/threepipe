/**
 * `@threepipe/rapier/plugin`: the threepipe plugin. It reads threepipe's core physics components (PhysicsBodyComponent,
 * PhysicsColliderComponent, PhysicsJointComponent, CharacterControllerComponent) and implements `IPhysicsPlugin`.
 * Everything from `@threepipe/rapier` is exported here too.
 * @module
 */
export * from '../index'
export {RapierPhysicsPlugin, type RapierPhysicsPluginOptions, type RapierPhysicsPluginEventMap, type AdoptBodyOptions, type ExternalColliderOptions, type RapierColliderProvider} from './RapierPhysicsPlugin'
export {RapierCharacterMover} from './RapierCharacter'
export {rapierShapeDesc, rapierColliderDesc, rapierShape} from './rapierShapes'
