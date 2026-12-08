import {ComponentDefn, ComponentJSON, literalStrings, Object3DComponent} from 'threepipe'
import type {RapierDamageBody} from '../rapier/RapierDamageBody'
import type {DamageDeformer} from '../three/DamageDeformer'
import type {BodyFit} from '../fit'
import type {SoftDamagePlugin} from './SoftDamagePlugin'

/**
 * How a {@link SoftDamageComponent}'s lattice follows its object: 'shape' fits a body description to the object's
 * meshes (`fitBodyToMesh`, the wheels left out and used for the axles), 'bounds' scales the stand-in body to the
 * meshes' bounds (`fitBody`), 'none' uses the stand-in at its own size (4.2 x 1.7 x 1.3 m).
 */
export const softDamageFits = ['shape', 'bounds', 'none'] as const
export type SoftDamageFit = typeof softDamageFits[number]

/**
 * Soft damage for its object (a car model: +z forward, +y up, the origin on the ground under the middle), as data:
 * the {@link SoftDamagePlugin} makes a damage body when the component starts (the EntityComponentPlugin plays) and
 * removes it when it stops, restoring the object's pose and its meshes' geometry. The plugin's one loop deforms the
 * meshes; the component never runs per frame.
 *
 * The damage body is the object's rigid body (a dynamic body with the lattice in its frame, its collider a compound
 * of convex hulls of the lattice, rebuilt from the dents): the object must not have a `PhysicsBodyComponent`, which would
 * make a second body with its own colliders.
 *
 * The lattice ({@link fit}): by default a body description fitted to the object's meshes; or the stand-in body (an 80s
 * three-box car) scaled to their bounds, or at its own size. The wheels (meshes under an object named like a wheel, or
 * marked with `userData.softDamageWheel`, see {@link SoftDamagePlugin.isWheel}) are left out of the fit and of the
 * deformation, and give the fit its axles. For a hand-written body, give the plugin a body
 * ({@link SoftDamagePlugin.bodyFor}): it overrides the fit.
 */
export class SoftDamageComponent extends Object3DComponent {
    static ComponentType = 'SoftDamageComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        'mass', {key: 'fit', type: literalStrings(softDamageFits)}, 'paint', 'intruders', 'friction', 'restitution',
        'impactThreshold', 'ccd', 'angularDamping',
    ]

    /** The body's mass (kg): the hull's colliders, and the damage lattice's {@link SoftDamagePlugin.LATTICE_MASS_SHARE}. */
    mass = 1200
    /**
     * How the lattice follows the object: 'shape' (default: a body description fitted to its meshes' shape, the wheels
     * left out), 'bounds' (the stand-in body scaled to the meshes' bounds) or 'none' (the stand-in at its own size). The
     * plugin's `bodyFor` overrides it.
     */
    fit: SoftDamageFit = 'shape'
    /** The damage paint on the meshes' physical materials (crease normals, scratches, primer, bare metal). */
    paint = true
    /** The obstacle's shape intrudes into the lattice (else only the footprint splat). */
    intruders = true
    friction = 0.5
    restitution = 0.05
    /** Impacts above this impulse in a step dent (N s). */
    impactThreshold = 200
    /** Continuous collision detection for the body (a fast car against thin dynamic bodies). */
    ccd = true
    angularDamping = 0.05

    /** The damage body while the component plays (set by the plugin): its lattice, read-outs and Rapier body. */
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
    }

    /**
     * Scenes saved before `fit` had modes stored a boolean: false (the stand-in at its own size) loads as 'none', true
     * (the bounds fit) as 'bounds'. Every load (fromJSON, the entity plugin's state) goes through here.
     */
    setState(state: ComponentJSON['state']) {
        const fit = state && typeof state === 'object' ? (state as {fit?: unknown}).fit : undefined
        if (typeof fit === 'boolean') state = {...state, fit: fit ? 'bounds' : 'none'}
        return super.setState(state)
    }

    protected _plugin() {
        const p = this.ctx?.viewer.getPlugin<SoftDamagePlugin>('SoftDamagePlugin')
        if (!p) console.warn('SoftDamageComponent: add the SoftDamagePlugin to the viewer')
        return p
    }

    start() {
        this._plugin()?.addComponent(this)
    }

    stop() {
        this._plugin()?.removeComponent(this)
    }

    /** A fresh, undamaged lattice and hull (the object keeps its pose). */
    repair() {
        this.damage?.reset()
    }
}
