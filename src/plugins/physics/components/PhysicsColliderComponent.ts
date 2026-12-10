import {ComponentDefn, literalStrings} from '../../extras/components/componentTypes'
import {APhysicsComponent} from './APhysicsComponent'
import {numberArray} from '../../extras/components/stateTypes'

export const physicsColliderShapes = ['auto', 'box', 'sphere', 'capsule', 'cylinder', 'cone', 'hull', 'trimesh', 'heightfield'] as const
export type PhysicsColliderShape = typeof physicsColliderShapes[number]

export const physicsAxes = ['x', 'y', 'z'] as const
export type PhysicsAxis = typeof physicsAxes[number]

/**
 * The material defaults of {@link PhysicsColliderComponent}, which a physics plugin also gives a body's fallback
 * collider (one made from its meshes when it has no collider component), so it is the same on every engine.
 */
export const physicsColliderDefaults = {density: 1, friction: 0.5, restitution: 0} as const

/**
 * A collider, as data. It goes on the nearest {@link PhysicsBodyComponent} on its object or a parent, placed where the
 * object is relative to that body; with no body above it, it is a fixed collider in the world (a floor, a wall).
 *
 * The shape is in one convention for every engine (half sizes; round shapes along an axis). With `fit` (the default)
 * it is made from the object's geometry: 'auto' picks the geometry's primitive (box, sphere, capsule, cylinder, cone)
 * while its vertices are still the primitive's, else a convex hull on a dynamic body and a triangle mesh on a fixed or
 * kinematic one; the other shapes fit the geometry's bounds. The object's world scale is baked in: without `fit` it
 * stretches the shape as turned by `offsetRotation`, so a turn other than by quarter turns under an uneven scale skews
 * a box or a round shape's axis into a hull (a sphere, and a round shape's section, take their bounding circle; a
 * capsule scaled other than evenly is a hull, its ends ellipsoids).
 *
 * The material, the filter and the events are flat properties (not nested objects) so each one is a state property:
 * its change is seen, saved and shown in the UI.
 */
export class PhysicsColliderComponent extends APhysicsComponent {
    static ComponentType = 'PhysicsColliderComponent'
    /**
     * The state keys a physics plugin applies to a live collider (its material, filter and events); any other key
     * rebuilds it (its touches carry on).
     */
    static readonly InPlaceKeys: readonly string[] = ['friction', 'restitution', 'density', 'materialId', 'filterLayer', 'filterMask', 'contactEvents', 'hitEvents', 'hitThreshold']
    static StateProperties: ComponentDefn['StateProperties'] = [
        {key: 'shape', type: literalStrings(physicsColliderShapes)},
        {key: 'fit', label: 'Fit to geometry'},
        {key: 'halfExtents', type: numberArray},
        'radius', 'halfHeight',
        {key: 'axis', type: literalStrings(physicsAxes)},
        {key: 'offsetPosition', type: numberArray},
        {key: 'offsetRotation', label: 'Offset rotation (quaternion)', type: numberArray},
        'density', 'friction', 'restitution', 'materialId',
        'sensor',
        {key: 'filterLayer', label: 'Filter layer (16 bits)'},
        {key: 'filterMask', label: 'Filter mask (16 bits)'},
        'contactEvents',
        'hitEvents',
        {key: 'hitThreshold', label: 'Hit threshold (speed)'},
    ]

    shape: PhysicsColliderShape = 'auto'
    /** Make the shape from the object's geometry (its bounds for a primitive), else from the parameters below. */
    fit = true
    /** Box half extents (with `fit` off). */
    halfExtents: number[] = [0.5, 0.5, 0.5]
    /** Sphere, capsule, cylinder and cone radius (with `fit` off). */
    radius = 0.5
    /** Capsule (its segment, without the caps), cylinder and cone half height (with `fit` off). */
    halfHeight = 0.5
    /** The axis a capsule, cylinder or cone runs along (with `fit` off). */
    axis: PhysicsAxis = 'y'
    /** The shape's offset from its object, in the object's frame (with `fit` off). */
    offsetPosition: number[] = [0, 0, 0]
    offsetRotation: number[] = [0, 0, 0, 1]
    /** kg per cubic world unit. A body's `mass` overrides the total. */
    density: number = physicsColliderDefaults.density
    friction: number = physicsColliderDefaults.friction
    restitution: number = physicsColliderDefaults.restitution
    /** A number for gameplay (footstep sounds, surface types), returned by queries. */
    materialId = 0
    /** Detects overlaps (sensor events) and pushes nothing. */
    sensor = false
    /** The collision layers this collider is in (16 bits). */
    filterLayer = 0x0001
    /** The layers it collides with (16 bits); two colliders collide when each one's mask has a layer of the other. */
    filterMask = 0xffff
    /** Dispatch touchBegin and touchEnd for this collider (sensors always report sensorEnter and sensorExit). */
    contactEvents = false
    /** Dispatch a hit when it starts touching something faster than `hitThreshold`. */
    hitEvents = false
    /** World units per second. */
    hitThreshold = 1
}
