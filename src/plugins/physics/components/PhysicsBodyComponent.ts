import {ComponentDefn, literalStrings} from '../../extras/components/componentTypes'
import {APhysicsComponent} from './APhysicsComponent'
import {booleanArray, numberArray} from './stateTypes'

export const physicsBodyTypes = ['dynamic', 'static', 'kinematic'] as const
export type PhysicsBodyType = typeof physicsBodyTypes[number]

/**
 * A rigid body for its object, as data (like a Box3D body definition): the viewer's physics plugin (Rapier, cannon-es,
 * your own) creates the body when the component starts (the EntityComponentPlugin plays) and removes it when it stops,
 * restoring the object's pose from before the start. Switching engines keeps this data as it is.
 *
 * The body's colliders are the {@link PhysicsColliderComponent}s on its object and below it (down to another body). With
 * none, the body gets an 'auto' collider from its object's geometry (a box around its meshes for a group).
 *
 * Bodies live in world space: the object may be nested, but its parents are taken as fixed while it plays.
 */
export class PhysicsBodyComponent extends APhysicsComponent {
    static ComponentType = 'PhysicsBodyComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        {key: 'type', type: literalStrings(physicsBodyTypes)},
        'mass', 'linearDamping', 'angularDamping', 'gravityScale',
        {key: 'lockRotation', label: 'Lock rotation (x, y, z)', type: booleanArray},
        'ccd', 'canSleep', 'startAsleep',
        {key: 'linearVelocity', label: 'Initial linear velocity', type: numberArray},
        {key: 'angularVelocity', label: 'Initial angular velocity', type: numberArray},
        'enabled',
    ]

    /**
     * 'dynamic' (falls and collides), 'static' (never moves) or 'kinematic': it follows its object (moved by an
     * animation, code or a gizmo): the object's pose is the body's target each fixed step, turned into a velocity, so
     * riders and pushed bodies see real motion.
     */
    type: PhysicsBodyType = 'dynamic'
    /**
     * Total mass (kg). 0: the object's `userData.physicsMass` when it is set and above 0, else from the colliders'
     * density and volume. A `userData.physicsMass` of 0 (threepipe's ground plane) makes a 'dynamic' body static.
     */
    mass = 0
    linearDamping = 0.05
    /** Round bodies need more (1.5) on engines without rolling resistance (Rapier), or a rolling ball never sleeps. */
    angularDamping = 0.2
    gravityScale = 1
    /** Rotation locked about the world x, y and z axes (a character, a door that only slides). */
    lockRotation: boolean[] = [false, false, false]
    /** Continuous collision detection, for fast bodies (where the engine supports it, see the plugin's capabilities). */
    ccd = false
    canSleep = true
    /**
     * Start asleep: a body placed at rest (a stacked wall, a tower) stays still until something touches it, instead of
     * settling for a moment when the play starts.
     */
    startAsleep = false
    /** The velocity at the start of the play (world units per second). */
    linearVelocity: number[] = [0, 0, 0]
    /** Radians per second, world axes. */
    angularVelocity: number[] = [0, 0, 0]
    /** A disabled body is left out of the world, with its colliders. */
    enabled = true
}
