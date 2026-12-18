import {ComponentDefn, literalStrings, Object3DComponent} from 'threepipe'
import type {RAPIER} from '../types'
import {ColliderShape, colliderShapes} from '../colliders'
import type {RapierPhysicsPlugin} from './RapierPhysicsPlugin'

/**
 * A collider from its object's geometry, as data. It goes on the nearest {@link RapierBodyComponent} on its object or
 * a parent, placed where the object is relative to the body; with no body above it, it is a fixed collider in the
 * world (a floor, a wall). The {@link RapierPhysicsPlugin} creates it when the component starts and removes it when it
 * stops.
 *
 * The object's world scale is baked into the shape (Rapier shapes have no scale).
 */
export class RapierColliderComponent extends Object3DComponent {
    static ComponentType = 'RapierColliderComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        {key: 'shape', type: literalStrings(colliderShapes)},
        'friction', 'restitution', 'density', 'sensor',
        {key: 'collisionMembership', label: 'Collision groups (member)'},
        {key: 'collisionFilter', label: 'Collision groups (filter)'},
        {key: 'impactThreshold', label: 'Impact threshold (N, -1 off)'},
    ]

    /**
     * 'auto': the geometry's primitive (box, sphere, capsule, cylinder), else a convex hull on a dynamic body and a
     * triangle mesh on a fixed or kinematic one (a triangle mesh has no volume: no mass for a dynamic body). 'box',
     * 'sphere', 'capsule' and 'cylinder' fit the geometry's bounds.
     */
    shape: ColliderShape = 'auto'
    friction = 0.7
    restitution = 0.05
    /** kg/m^3 (Rapier's default 1). A body's `mass` overrides the total. */
    density = 1
    /** Detects overlaps (collision events) and pushes nothing. */
    sensor = false
    /** The 16 collision group bits this collider is in. */
    collisionMembership = 0xffff
    /** The 16 collision group bits this collider collides with (both colliders' filters must match). */
    collisionFilter = 0xffff
    /** Report impacts above this force (N) through the physics' `onImpact`; -1: none. */
    impactThreshold = -1

    /** The Rapier collider while the component plays (set by the plugin). */
    collider: RAPIER.Collider | null = null

    constructor() {
        super()
        for (const key of ['shape', 'friction', 'restitution', 'density', 'sensor', 'collisionMembership', 'collisionFilter', 'impactThreshold'] as const) {
            this.onStateChange(key, () => this._plugin()?.refreshCollider(this))
        }
    }

    protected _plugin() {
        const p = this.ctx?.viewer.getPlugin<RapierPhysicsPlugin>('RapierPhysicsPlugin')
        if (!p) console.warn('RapierColliderComponent: add the RapierPhysicsPlugin to the viewer')
        return p
    }

    start() {
        this._plugin()?.addColliderComponent(this)
    }

    stop() {
        this._plugin()?.removeColliderComponent(this)
    }
}
