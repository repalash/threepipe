import {ComponentDefn, literalStrings, numberArray, Object3DComponent} from 'threepipe'
import type {BeamSpec, KeyPointSpec, RigidBlock, ZoneMaterial} from '../lattice'
import type {BodyDescription, PartSpec} from '../body'
import type {RapierDamageBody} from '../rapier/RapierDamageBody'
import type {DamageDeformer} from '../three/DamageDeformer'
import type {BodyFit} from '../fit'
import type {VehicleDamagePlugin} from './VehicleDamagePlugin'

/**
 * How a {@link VehicleDamageComponent}'s lattice follows its object: 'shape' fits a body description to the object's
 * meshes (`fitBodyToMesh`, the wheels left out and used for the axles), 'bounds' scales the stand-in body (or the
 * component's `body.description`) to the meshes' bounds (`fitBody`), 'none' uses it at its own size (the stand-in: 4.2 x
 * 1.7 x 1.3 m). In the lattice's frame: the meshes turned onto the component's `forward` and `up`, in metres.
 */
export const vehicleDamageFits = ['shape', 'bounds', 'none'] as const
export type VehicleDamageFit = typeof vehicleDamageFits[number]

/**
 * Vehicle damage for its object (a car model: by default +z forward, +y up, see {@link forward} and {@link up}; the
 * origin on the ground: the fitted body is placed under the middle of the meshes, wherever the origin is along and
 * across), as data:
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
 * deformation, and give the fit its axles. Lengths are the RapierPhysicsPlugin's: its `lengthUnitsPerMeter` (100 for a
 * scene in centimetres) converts the model to the lattice's metres, before the fit. {@link body} changes the body as
 * data (saved with the component): each field it gives replaces the fit's (another side profile, the zones' materials,
 * the cage, rigid blocks and loose panels). For a body the description can't follow (a bike), give the plugin a body
 * provider ({@link VehicleDamagePlugin.bodyProvider}): it replaces the fit and the component's `body`.
 */
export class VehicleDamageComponent extends Object3DComponent {
    static ComponentType = 'VehicleDamageComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        'mass', {key: 'fit', type: literalStrings(vehicleDamageFits)}, {key: 'forward', type: numberArray},
        {key: 'up', type: numberArray}, 'paint', 'intruders', 'friction', 'restitution', 'impactSpeedChange', 'ccd',
        'angularDamping', 'contactEvents', 'hitEvents', 'hitThreshold', 'saveDamage',
        {key: 'savedDamage', uiConfig: {hidden: true}},
        // any plain object or null: the type system checks a record's keys, and a body's are optional
        {key: 'body', type: {oneOf: new Set(['null', {recordOf: new Map(), type: 'Object'}]), type: 'Union'}, uiConfig: {hidden: true}},
    ]

    /** The body's mass (kg): the hull's colliders, and the damage lattice's {@link VehicleDamagePlugin.LATTICE_MASS_SHARE}. */
    mass = 1200
    /**
     * How the lattice follows the object: 'shape' (default: a body description fitted to its meshes' shape, the wheels
     * left out), 'bounds' (the stand-in body scaled to the meshes' bounds) or 'none' (the stand-in at its own size). A
     * {@link body} `description` takes the place of the shape fit's and of the stand-in's (scaled to the bounds by 'shape'
     * and 'bounds'); the plugin's body provider replaces it all.
     */
    fit: VehicleDamageFit = 'shape'
    /**
     * The car's forward and up axes in the object's frame (x, y, z; default +z and +y). The lattice's frame (in which the
     * body's description, zones, parts, blocks and read-outs are, see {@link body}) is turned onto them: a model facing
     * +x sets `forward` to [1, 0, 0]. `up` is made perpendicular to `forward`. Assign a new array to change one.
     */
    forward: number[] = [0, 0, 1]
    up: number[] = [0, 1, 0]
    /** The damage paint on the meshes' physical materials (crease normals, scratches, primer, bare metal). */
    paint = true
    /** The obstacle's shape intrudes into the lattice (else only the footprint splat). */
    intruders = true
    friction = 0.5
    restitution = 0.05
    /** The damage's `impact` events (and the speed a torn-off panel keeps) from an impulse in a step that changes the
     * body's speed by more than this (m/s): 200 N s on 1200 kg. Denting has its own gates (a crush's closing speed, a
     * rigid impact's deadband, both relative to the body too). */
    impactSpeedChange = 200 / 1200
    /** Continuous collision detection for the body (a fast car against thin dynamic bodies). Only for the car's own
     * body: a PhysicsBodyComponent's body has its own setting. */
    ccd = true
    /** The body's angular damping. Only for the car's own body: a PhysicsBodyComponent's body has its own setting. */
    angularDamping = 0.05
    /** The physics plugin's touch events (`touchBegin`, `touchEnd`) for the car's hull, as a collider's. */
    contactEvents = false
    /** The physics plugin's `hit` events for the car's hull, above {@link hitThreshold}, as a collider's. */
    hitEvents = false
    /** Approach speed (m/s; converted to the scene's units for the physics plugin) above which a contact is a `hit`. */
    hitThreshold = 0
    /**
     * Keep the damage with the scene: when the lattice settles, its state is written to {@link savedDamage} (saved with
     * the component), and the next play starts from it. Off: every play starts undamaged.
     */
    saveDamage = false
    /** The damage kept by {@link saveDamage}: `DamageLattice.encodeState`'s string ('' undamaged). Written by the plugin. */
    savedDamage = ''
    /**
     * The car's body, as data saved with the component ({@link VehicleDamageBodyOptions}; null: all from the {@link fit}).
     * Each field given replaces the fit's (or the stand-in's). Assign a new object to change it (an edit in place is not
     * seen). Not used when the plugin's body provider gives a body.
     */
    body: VehicleDamageBodyOptions | null = null

    /** The damage body while the component plays (set by the plugin): its lattice, read-outs and Rapier body. On a
     * PhysicsBodyComponent's body: null until that body is made, and a new one each time the body is remade. */
    damage: RapierDamageBody | null = null
    /** The meshes that follow the lattice while the component plays. */
    deformer: DamageDeformer | null = null
    /** The shape fit of the latest damage body (`fit` 'shape'; null otherwise, with a `body.description`, with a body
     * from the plugin's body provider, or when the fit failed): the fitted description (in the lattice's frame), the
     * profile, and notes on what it assumed. Set by the plugin. */
    bodyFit: BodyFit | null = null

    constructor() {
        super()
        for (const key of ['mass', 'fit', 'paint', 'friction', 'restitution', 'impactSpeedChange', 'ccd', 'angularDamping', 'body', 'forward', 'up'] as const) {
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

/**
 * A {@link VehicleDamageComponent}'s body, as data (JSON: saved with the component). Every field is optional; what is
 * left out comes from the component's `fit` (the shape fit's description and its cage, or the stand-in's). Points and
 * boxes are in the lattice's frame (the car's: +z forward, +y up, the object's origin, metres; turned onto the
 * component's `forward` and `up`), as the model is: they are not fitted with the description (which is centred under
 * the middle of its body, and moved under the middle of the meshes).
 */
export interface VehicleDamageBodyOptions {
    /** The side profile (three boxes joined by ramps, see `BodyDescription`), in place of the shape fit's and the
     * stand-in's: scaled to the object's bounds when the component's `fit` is 'shape' or 'bounds', at its own size with
     * 'none'. Default: the fit's. */
    description?: BodyDescription
    /** The materials of the four zones the profile is cut into, by `ZONE_NOSE`, `ZONE_CABIN`, `ZONE_TAIL`, `ZONE_DOOR`
     * (default `standInZones()`). A `breakStrain` saved as null (JSON has no Infinity) is read as Infinity. */
    zones?: ZoneMaterial[]
    /** The cage's beams and the key points (default: `bodyCage` of the description, the fitted one too; the stand-in at
     * its own size: its own). */
    beams?: BeamSpec[]
    keyPoints?: KeyPointSpec[]
    /** Rigid parts inside the body (an engine block): the lattice folds around them, a crush stops at them. */
    blocks?: RigidBlock[]
    /** Panels that can come loose. The meshes under the car's child named as a part's `id` follow its body once loose. */
    parts?: PartSpec[]
}
