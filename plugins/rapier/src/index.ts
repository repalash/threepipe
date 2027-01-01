/**
 * `@threepipe/rapier`: Rapier physics for three.js scenes. No threepipe import here; the threepipe plugin is
 * `@threepipe/rapier/plugin`.
 * @module
 */
export {RapierPhysics} from './RapierPhysics'
export type {Bindable, PhysicsBinding, RapierPhysicsOptions, AdvanceResult} from './RapierPhysics'
export {RapierDebugView} from './RapierDebugView'
export {
    colliderShapes, autoShape, geometryColliderDesc, objectColliderDesc, boundsColliderDesc, placeColliderDesc,
    worldPose, scaledPositions, triangleIndex, signedVolume, worldTriangles, createFixedColliders,
} from './colliders'
export type {ColliderShape, Frame, GeometryShapeOptions, FixedColliders} from './colliders'
export {ALL_GROUPS, collisionGroups, ROLLING_DAMPING} from './types'
export type {RapierModule, RAPIER, V3, Q4, Impact, CollisionEvent, BodyType, BodyOptions, ColliderOptions} from './types'
