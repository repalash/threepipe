/**
 * `@threepipe/cannon`: cannon-es physics for threepipe, on `@threepipe/cannon-es` (threepipe's fork of cannon-es).
 * `CannonPhysicsPlugin` reads threepipe's core physics components (PhysicsBodyComponent, PhysicsColliderComponent,
 * PhysicsJointComponent, CharacterControllerComponent) and implements `IPhysicsPlugin`, like `@threepipe/rapier`'s
 * RapierPhysicsPlugin: switch engines by removing one and adding the other.
 * @module
 */
export {
    CannonPhysicsPlugin, type AdoptBodyOptions, type CannonPhysicsPluginEventMap, type CannonBodyOptions, type CannonColliderOptions,
    type CannonContactMaterialOptions, type CannonColliderProvider, type ExternalColliderOptions,
} from './CannonPhysicsPlugin'
export {CannonDebugView} from './CannonDebugView'
export {cannonShapes, cannonHull, inflateShape, type CannonShapePart, type CannonShapeOptions} from './cannonShapes'
export {createCannonJoint, createConstraintClasses, withAlignedPose, hingeAngle, type CannonJoint, type JointFrame, type CannonConstraintClasses} from './cannonJoints'
export {LegacyCannon3DBodyComponent, LegacyCannon3DShapeComponent, LegacyCannonRagdollComponent, legacyCannonComponents} from './legacyComponents'
export type {CannonModule, CANNON} from './types'
