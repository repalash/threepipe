import {ComponentDefn, literalStrings, Object3DComponent} from 'threepipe'
import type {RapierDamageBody} from '../rapier/RapierDamageBody'
import type {DamageDeformer} from '../three/DamageDeformer'
import type {BodyFit} from '../fit'
import type {VehicleDamagePlugin} from './VehicleDamagePlugin'

/**
 * How a {@link VehicleDamageComponent}'s lattice follows its object: 'shape' fits a body description to the object's
 * meshes (`fitBodyToMesh`, the wheels left out and used for the axles), 'bounds' scales the stand-in body to the
 * meshes' bounds (`fitBody`), 'none' uses the stand-in at its own size (4.2 x 1.7 x 1.3 m).
 */
export const vehicleDamageFits = ['shape', 'bounds', 'none'] as const
export type VehicleDamageFit = typeof vehicleDamageFits[number]

/**
 * Vehicle damage for its object (a car model: +z forward, +y up, the origin on the ground under the middle), as data:
 * the {@link VehicleDamagePlugin} makes a damage body when the component starts (the EntityComponentPlugin plays) and
 * removes it when it stops, restoring the object's pose and its meshes' geometry. The plugin's one loop deforms the
 * meshes; the component never runs per frame.
 *
 * The damage body is the object's rigid body: a dynamic body with the lattice in its frame, its colliders a compound of
 * convex hulls of the lattice (the hull), rebuilt from the dents. Without a `PhysicsBodyComponent` on the object the
 * plugin makes that body and registers it with the RapierPhysicsPlugin (`adoptBody`), with {@link ccd} and
 * {@link angularDamping}. With one (dynamic), the car keeps that component's body (its settings, joints, controllers),
 * and the hull is its colliders in place of the fallback collider from the meshes (the RapierPhysicsPlugin's collider
 * provider): {@link mass} is the hull's (the body component's own `mass` scales only its collider components'
 * colliders), and {@link ccd} and {@link angularDamping} are not used (the body component has its own). When the
 * physics plugin remakes that body (a setting such as its `canSleep`, a reset), the damage goes on to the new body.
 * The component stopped while the body plays gives the body its fallback collider back. A body component that is not
 * dynamic gets no hull (warned).
 *
 * The lattice ({@link fit}): by default a body description fitted to the object's meshes; or the stand-in body (an 80s
 * three-box car) scaled to their bounds, or at its own size. The wheels (meshes under an object named like a wheel, or
 * marked with `userData.vehicleDamageWheel`, see {@link VehicleDamagePlugin.isWheel}) are left out of the fit and of the
 * deformation, and give the fit its axles. For a hand-written body, give the plugin a body
 * ({@link VehicleDamagePlugin.bodyFor}): it overrides the fit.
 */
export class VehicleDamageComponent extends Object3DComponent {
    static ComponentType = 'VehicleDamageComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        'mass', {key: 'fit', type: literalStrings(vehicleDamageFits)}, 'paint', 'intruders', 'friction', 'restitution',
        'impactThreshold', 'ccd', 'angularDamping', 'contactEvents', 'hitEvents', 'hitThreshold', 'saveDamage',
        {key: 'savedDamage', uiConfig: {hidden: true}},
    ]

    /** The body's mass (kg): the hull's colliders, and the damage lattice's {@link VehicleDamagePlugin.LATTICE_MASS_SHARE}. */
    mass = 1200
    /**
     * How the lattice follows the object: 'shape' (default: a body description fitted to its meshes' shape, the wheels
     * left out), 'bounds' (the stand-in body scaled to the meshes' bounds) or 'none' (the stand-in at its own size). The
     * plugin's `bodyFor` overrides it.
     */
    fit: VehicleDamageFit = 'shape'
    /** The damage paint on the meshes' physical materials (crease normals, scratches, primer, bare metal). */
    paint = true
    /** The obstacle's shape intrudes into the lattice (else only the footprint splat). */
    intruders = true
    friction = 0.5
    restitution = 0.05
    /** Impacts above this impulse in a step dent (N s). */
    impactThreshold = 200
    /** Continuous collision detection for the body (a fast car against thin dynamic bodies). Only for the car's own
     * body: a PhysicsBodyComponent's body has its own setting. */
    ccd = true
    /** The body's angular damping. Only for the car's own body: a PhysicsBodyComponent's body has its own setting. */
    angularDamping = 0.05
    /** The physics plugin's touch events (`touchBegin`, `touchEnd`) for the car's hull, as a collider's. */
    contactEvents = false
    /** The physics plugin's `hit` events for the car's hull, above {@link hitThreshold}, as a collider's. */
    hitEvents = false
    /** Approach speed (m/s) above which a contact is a `hit`. */
    hitThreshold = 0
    /**
     * Keep the damage with the scene: when the lattice settles, its state is written to {@link savedDamage} (saved with
     * the component), and the next play starts from it. Off: every play starts undamaged.
     */
    saveDamage = false
    /** The damage kept by {@link saveDamage}: `DamageLattice.encodeState`'s string ('' undamaged). Written by the plugin. */
    savedDamage = ''

    /** The damage body while the component plays (set by the plugin): its lattice, read-outs and Rapier body. On a
     * PhysicsBodyComponent's body: null until that body is made, and a new one each time the body is remade. */
    damage: RapierDamageBody | null = null
    /** The meshes that follow the lattice while the component plays. */
    deformer: DamageDeformer | null = null
    /** The shape fit of the latest damage body (`fit` 'shape'; null otherwise, or with `bodyFor`): the fitted
     * description, the profile, and notes on what it assumed. Set by the plugin. */
    bodyFit: BodyFit | null = null

    constructor() {
        super()
        for (const key of ['mass', 'fit', 'paint', 'friction', 'restitution', 'impactThreshold', 'ccd', 'angularDamping'] as const) {
            this.onStateChange(key, () => this._plugin()?.refreshComponent(this))
        }
        this.onStateChange('intruders', v => { if (this.damage) this.damage.intruders = v })
        // the car registered again with the physics plugin, the damage kept
        for (const key of ['contactEvents', 'hitEvents', 'hitThreshold'] as const) {
            this.onStateChange(key, () => this._plugin()?.registerComponent(this))
        }
    }

    protected _plugin() {
        const p = this.ctx?.viewer.getPlugin<VehicleDamagePlugin>('VehicleDamagePlugin')
        if (!p) console.warn('VehicleDamageComponent: add the VehicleDamagePlugin to the viewer')
        return p
    }

    start() {
        this._plugin()?.addComponent(this)
    }

    stop() {
        this._plugin()?.removeComponent(this)
    }

    /** A fresh, undamaged lattice and hull (the object keeps its pose); the saved damage cleared. */
    repair() {
        this.ctx?.viewer.getPlugin<VehicleDamagePlugin>('VehicleDamagePlugin')?.repairComponent(this)
        this.savedDamage = ''
    }
}
