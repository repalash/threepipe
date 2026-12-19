import type {Object3D} from 'three'
import {ComponentDefn, literalStrings} from '../../extras/components/componentTypes'
import {physicsJointTypes, PhysicsJointType} from '../types'
import {APhysicsComponent} from './APhysicsComponent'
import {numberArray} from '../../extras/components/stateTypes'

export const physicsMotorModes = ['off', 'velocity', 'position'] as const
export type PhysicsMotorMode = typeof physicsMotorModes[number]

/**
 * A joint between the body of its object (body A: the nearest {@link PhysicsBodyComponent} on the object or a parent)
 * and the body of {@link target} (body B; none: the world), as data.
 *
 * Frames: `frameA` and `frameB` are the joint's frame in each body's own frame (from the body's origin, its object's
 * pose, not its centre of mass). The frames' x axis is the joint's axis: the hinge axis of a revolute joint, the slide
 * axis of a prismatic one, the twist axis of a spherical one. A distance joint keeps the frames' origins apart.
 *
 * Limits: revolute (radians) and prismatic (world units) between `limitLower` and `limitUpper`; spherical: a cone of
 * `swingLimit` around the x axis and a twist between `limitLower` and `limitUpper`; distance: the distance between
 * them (`limitLower` 0 and `limitUpper` 2: a rope of 2).
 *
 * Springs are in hertz and damping ratio (independent of the masses: the plugins convert them per engine).
 */
export class PhysicsJointComponent extends APhysicsComponent {
    static ComponentType = 'PhysicsJointComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        {key: 'type', type: literalStrings(physicsJointTypes)},
        {key: 'target', label: 'Target (uuid or name)'},
        {key: 'frameAPosition', type: numberArray},
        {key: 'frameARotation', label: 'Frame A rotation (quaternion)', type: numberArray},
        {key: 'frameBPosition', type: numberArray},
        {key: 'frameBRotation', label: 'Frame B rotation (quaternion)', type: numberArray},
        {key: 'autoFrameB', label: 'Frame B from the bodies\' poses'},
        'collideConnected',
        'limitEnabled', 'limitLower', 'limitUpper', 'swingLimit',
        {key: 'motorMode', type: literalStrings(physicsMotorModes)},
        'motorTarget', 'motorMaxForce',
        'springHertz', 'springDampingRatio',
        {key: 'breakForce', label: 'Break force (0: never)'},
    ]

    type: PhysicsJointType = 'spherical'
    /**
     * Body B's object: its uuid or its name (empty: the world). {@link targetObject}, set from code, wins. A target that
     * is not in the scene (removed, or a name that matches nothing) makes no joint until it is there: never a joint to
     * the world.
     */
    target = ''
    private _targetObject: Object3D | null = null
    /**
     * Body B's object from code (not saved), e.g. for joints made at runtime (a ragdoll). Set while the scene plays, the
     * joint is made again to the new target (null: back to {@link target}), its automatic frame B from where the bodies
     * are then.
     */
    get targetObject(): Object3D | null { return this._targetObject }
    set targetObject(object: Object3D | null) {
        if (object === this._targetObject) return
        this._targetObject = object
        // not a state property (an object is not saved), so it tells the plugin itself, as the state changes do
        if (this.started) this._plugin()?.physicsComponentChanged(this, 'targetObject')
    }

    /** Whether it names a target ({@link targetObject} or {@link target}); none: a joint to the world. */
    get namesTarget() {
        return !!this._targetObject || !!this.target
    }

    /**
     * The object its target names in `scene` now: {@link targetObject} while it is in the scene, else the object with
     * {@link target} as its uuid, else as its name; null when none is (or none is named).
     */
    findTarget(scene: Object3D): Object3D | null {
        if (this._targetObject) {
            let o: Object3D | null = this._targetObject
            while (o && o !== scene) o = o.parent
            return o ? this._targetObject : null
        }
        const t = this.target
        if (!t) return null
        return scene.getObjectByProperty('uuid', t) ?? scene.getObjectByName(t) ?? null
    }

    frameAPosition: number[] = [0, 0, 0]
    frameARotation: number[] = [0, 0, 0, 1]
    frameBPosition: number[] = [0, 0, 0]
    frameBRotation: number[] = [0, 0, 0, 1]
    /**
     * Frame B is where frame A is when the play starts, in body B's frame (the bodies hold the pose they start in). Off:
     * `frameBPosition` and `frameBRotation`.
     */
    autoFrameB = true
    /** Contacts between the two bodies (default off: joined bodies usually overlap). */
    collideConnected = false

    limitEnabled = false
    limitLower = -Math.PI / 4
    limitUpper = Math.PI / 4
    /** Spherical joints: the cone around the x axis (radians). */
    swingLimit = Math.PI / 4

    motorMode: PhysicsMotorMode = 'off'
    /** Velocity (rad/s or units/s) or position (rad or units) along the joint's axis. */
    motorTarget = 0
    /** The most force (or torque) the motor applies. */
    motorMaxForce = 1000

    /** 0: rigid. A soft joint (a distance spring, a springy limit and a position motor), in hertz. */
    springHertz = 0
    springDampingRatio = 1

    /** The joint breaks (is removed until the next play) above this force; 0 never. */
    breakForce = 0

    /**
     * The state keys that change where the joint's frames are: after a change of one of these a plugin computes an
     * automatic frame B again ({@link autoFrameB}); a change of any other (a motor, a limit) keeps the frames it has.
     */
    static readonly FrameKeys: readonly string[] = ['type', 'target', 'targetObject', 'frameAPosition', 'frameARotation', 'frameBPosition', 'frameBRotation', 'autoFrameB']

    /** Set by the plugin when the joint broke; cleared when a play starts and by the plugin's `reset()`. */
    broken = false

    start() {
        this.broken = false
        super.start()
    }
}
