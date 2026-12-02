import {ComponentDefn, literalStrings, Object3DComponent} from 'threepipe'
import type {RAPIER, BodyType} from '../types'
import type {RapierPhysicsPlugin} from './RapierPhysicsPlugin'

export const rapierBodyTypes = ['dynamic', 'fixed', 'kinematic'] as const satisfies readonly BodyType[]

/**
 * A rigid body for its object, as data: the {@link RapierPhysicsPlugin} creates the Rapier body when the component
 * starts (the EntityComponentPlugin plays) and removes it when it stops, restoring the object's pose from before the
 * start. The plugin's one loop moves the object; the component never runs per frame.
 *
 * The body's colliders are the {@link RapierColliderComponent}s on its object and below it (down to another body).
 * With none, the body gets an 'auto' collider from its object's geometry (a box around its meshes for a group).
 *
 * The body is in world space: the object may be nested, but its parents are taken as fixed while it plays.
 */
export class RapierBodyComponent extends Object3DComponent {
    static ComponentType = 'RapierBodyComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        {key: 'type', type: literalStrings(rapierBodyTypes)},
        'mass', 'ccd', 'linearDamping', 'angularDamping', 'canSleep', 'startAsleep',
    ]

    /**
     * 'dynamic' (falls and collides), 'fixed' (never moves) or 'kinematic': the object drives the body (move the object
     * by code, an animation or a gizmo; the body follows and pushes dynamic bodies).
     */
    type: BodyType = 'dynamic'
    /**
     * Total mass (kg). 0: the object's `userData.physicsMass` when it is set and above 0, else from the colliders'
     * density and volume. A `userData.physicsMass` of 0 (threepipe's ground plane) makes a 'dynamic' body fixed.
     */
    mass = 0
    /** Continuous collision detection, for fast bodies against thin dynamic ones (fixed colliders never tunnel). */
    ccd = false
    linearDamping = 0.05
    /** Round bodies need more (1.5): Rapier has no rolling resistance and a rolling ball never sleeps. */
    angularDamping = 0.2
    canSleep = true
    /**
     * Start asleep: a body placed at rest (a stacked wall, a tower) stays still until something touches it, instead of
     * settling for a moment when the components start. Rapier wakes both bodies of a contact pair when they start
     * touching (during the first step), so the plugin puts it back to sleep after that step: it moves by one step of
     * gravity (under a millimetre) and then sleeps until something hits it.
     */
    startAsleep = false

    /** The Rapier body while the component plays (set by the plugin), for impulses, velocities and joints. */
    body: RAPIER.RigidBody | null = null

    constructor() {
        super()
        for (const key of ['type', 'mass', 'ccd', 'linearDamping', 'angularDamping', 'canSleep', 'startAsleep'] as const) {
            this.onStateChange(key, () => this._plugin()?.refreshBody(this, key))
        }
    }

    protected _plugin() {
        const p = this.ctx?.viewer.getPlugin<RapierPhysicsPlugin>('RapierPhysicsPlugin')
        if (!p) console.warn('RapierBodyComponent: add the RapierPhysicsPlugin to the viewer')
        return p
    }

    start() {
        this._plugin()?.addBodyComponent(this)
    }

    stop() {
        this._plugin()?.removeBodyComponent(this)
    }
}
