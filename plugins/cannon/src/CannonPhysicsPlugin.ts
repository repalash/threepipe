import {
    type EventListener,
    APhysicsComponent,
    AViewerPluginSync,
    BufferGeometry,
    CharacterControllerComponent,
    characterBodySpec,
    createCoreCharacter,
    dispatchPhysicsEvent,
    PhysicsPairTracker,
    PhysicsComponentIndex,
    isPhysicsBodyObject,
    PhysicsPluginDiagnostics,
    PhysicsStepHooks,
    writePhysicsRayHit,
    createPhysicsShapeHit,
    physicsJointTargetMissing,
    physicsJointFrames, type PhysicsJointFrame,
    effectiveMass,
    springCoefficients,
    EntityComponentPlugin,
    FixedStepClock,
    ICharacterMover,
    IObject3D,
    IPhysicsPlugin,
    getPhysicsPlugin,
    IPhysicsComponentHost,
    ISerializedConfig,
    Matrix4,
    Object3D,
    onChange,
    PhysicsBodyComponent,
    PhysicsCapabilities,
    PhysicsColliderComponent,
    physicsColliderDefaults,
    PhysicsContactPlane,
    PhysicsEvent,
    PhysicsHitEvent,
    PhysicsJointComponent,
    PhysicsOverlapOptions,
    PhysicsPluginEventMap,
    PhysicsQueryOptions,
    PhysicsRayHit,
    PhysicsShape,
    PhysicsShapeCache,
    PhysicsShapeDesc,
    PhysicsShapeHit,
    PoseSnapshot,
    ProgressivePlugin,
    Q4Like,
    Quaternion,
    SerializationMetaType,
    serialize,
    setObjectWorldPose,
    shapeFromCollider,
    shapeFromObject,
    shapeVolume,
    startedPhysicsComponents,
    ThreeViewer,
    uiButton,
    uiFolderContainer,
    uiMonitor,
    uiNumber,
    uiSlider,
    uiDropdown,
    uiToggle,
    uiVector,
    UnlitLineMaterial,
    V3Like,
    Vector3,
    worldPose,
} from 'threepipe'
import type {CANNON, CannonModule} from './types'
import {cannonShapes, CannonShapePart, inflateShape} from './cannonShapes'
import {CannonConstraintClasses, CannonJoint, createCannonJoint, createConstraintClasses, JointFrame} from './cannonJoints'
import {CannonDebugView} from './CannonDebugView'

type BodyType = 'dynamic' | 'static' | 'kinematic'

/** An object following a body, drawn between the last two steps (as `@threepipe/rapier`'s bindings). */
interface Binding {
    prevPos: Vector3
    prevRot: Quaternion
    awake: boolean
    rest: boolean
    parentInv: Matrix4 | null
    parentRotInv: Quaternion | null
    /** Ancestors up to the root, for writing parents before children (see _orderBound). */
    depth: number
    /** An ancestor is bound or driven (a body on a body): the parent's matrix is read again at every write. */
    follow: boolean
    /** The parent's world matrix as last read, for a resting follower. */
    parentMatrix: Matrix4 | null
    /** A static body: never moves, its object is written when bound, snapped, or under a parent that moved. */
    fixed: boolean
}

/** The event options of shapes the plugin did not make: an adopted body's ({@link CannonPhysicsPlugin.adoptBody}), a provider's ({@link CannonPhysicsPlugin.setColliderProvider}). */
export interface ExternalColliderOptions {
    /** Its shapes send touch events (`touchBegin`/`touchEnd`, `colliderTouchBegin`...; default false). */
    contactEvents?: boolean
    /** Its shapes send `hit` events at the start of a contact (default false). */
    hitEvents?: boolean
    /** The approach speed below which a contact sends no hit (default 0). */
    hitThreshold?: number
}

/** Options of {@link CannonPhysicsPlugin.adoptBody}. */
export interface AdoptBodyOptions extends ExternalColliderOptions {
    /** The object follows the body, as the component bodies' objects do (default true). */
    follow?: boolean
}

/**
 * Shapes a package brings for the body of an object's {@link PhysicsBodyComponent} (a vehicle's damage hull), see
 * {@link CannonPhysicsPlugin.setColliderProvider}.
 */
export interface CannonColliderProvider {
    /**
     * Puts the shapes on `body` (the object's PhysicsBodyComponent's body, just made or remade) and returns them. The
     * body's position is its centre of mass, not the object's origin (see {@link CannonPhysicsPlugin.originOf}): an
     * offset from the object's origin is at `offset - body.centerOfMassOffset` in the body (so is a shape added later,
     * before refreshColliders).
     */
    attach(body: CANNON.Body): readonly CANNON.Shape[]
    /** Takes its shapes off `body`: the body goes (removed, rebuilt, the play stopped) or the provider was replaced. */
    detach(body: CANNON.Body): void
    /** Its shapes now (read by refreshColliders, after the provider changed them itself). */
    colliders(): readonly CANNON.Shape[]
    /** The mass its shapes bring (kg), added to the body's (cannon-es has one mass per body); none: 0. */
    mass?(): number
}

/** Shapes the plugin did not make, an adopted body's or a provider's: their event options and infos (one per shape). */
interface ExternalShapes {
    contactEvents: boolean
    hitEvents: boolean
    hitThreshold: number
    /** Its shapes' infos, kept over a refresh (their pairs carry on). */
    infos: Map<CANNON.Shape, ColliderInfo>
}

/** Static bodies made with cannon-es, of one object (see adoptColliders): each body's shapes and their event options. */
interface AdoptedColliders {
    bodies: Map<CANNON.Body, ExternalShapes>
}

/** A provider's shapes on a body component's body (see setColliderProvider). */
interface ProvidedState extends ExternalShapes {
    provider: CannonColliderProvider
    /** Its shapes on the body, as attached or last refreshed. */
    shapes: CANNON.Shape[]
}

/** A body of a body component, a character, a fixed collider component, or one made with cannon-es and adopted (see adoptBody). */
interface BodyRecord {
    /** Null: an adopted body (the caller's, not built or removed by the plugin; in `_adopted`, never in `_records`). */
    owner: PhysicsBodyComponent | CharacterControllerComponent | PhysicsColliderComponent | null
    adopted: ExternalShapes | null
    /** A provider's shapes on a body component's body (not in `colliders`: the plugin neither builds nor removes them). */
    provided: ProvidedState | null
    object: IObject3D
    body: CANNON.Body
    type: BodyType
    /** The total mass to give the body (kg); 0: from the colliders' density and volume. */
    mass: number
    gravityScale: number
    /** The shapes of each collider (null: the fallback, or a character's). */
    colliders: Map<PhysicsColliderComponent | null, CANNON.Shape[]>
    seq: number
    fallback: boolean
    /** The object moves the body (a kinematic body component); else the body moves the object (binding). */
    drive: {from: Vector3, fromRot: Quaternion, to: Vector3, toRot: Quaternion, moving: boolean} | null
    binding: Binding | null
    /** A kinematic target for the next step (characters, setKinematicTarget). */
    target: {position: Vector3, quaternion: Quaternion | null} | null
    preLin: Vector3 | null
    preAng: Vector3 | null
    /** The colliders' volumes x densities (the mass when none is given). */
    volumeMass: number
    /** The fallback's or character's collider info, kept over rebuilds (its pairs carry on). */
    ownInfo: ColliderInfo | null
    /**
     * More static bodies at the body's pose, holding a static triangle mesh's prisms in spatial groups (see
     * {@link CannonPhysicsPlugin._addShapes}); null: none.
     */
    chunks: CANNON.Body[] | null
}

/**
 * What a collider is, by its cannon shapes: for events and queries. One per collider component (or fallback / character
 * collider), kept while its shapes are rebuilt, so the pairs it is in carry on over a rebuild.
 */
interface ColliderInfo {
    /** Its cannon shapes now (several for a capsule; 0: gone or being rebuilt). */
    live: number
    /** Its shape's volume (for the mass from density). */
    volume: number
    object: IObject3D
    bodyObject: IObject3D
    record: BodyRecord | null
    comp: PhysicsColliderComponent | null
    /** The adopted body's or provider's shapes it is one of (their event options); null: the plugin made it. */
    ext: ExternalShapes | null
    contactEvents: boolean
    hitEvents: boolean
    hitThreshold: number
    sensor: boolean
    materialId: number
    layer: number
    mask: number
    id: number
    /**
     * The collider's shape in its body's object's frame (for the CCD sweep of the actual shapes; the body's frame is at
     * `- body.centerOfMassOffset` from it); null: a shape the sweep can't cast.
     */
    desc: PhysicsShapeDesc | null
}

interface CharacterRecord {
    comp: CharacterControllerComponent
    record: BodyRecord
    mover: ICharacterMover | null
}

interface JointRecord {
    joint: CannonJoint | null
    bodyA: CANNON.Body | null
    bodyB: CANNON.Body | null
    frameB: JointFrame | null
    /** A distance joint's rest length, kept with frame B (see createCannonJoint's `state`). */
    restLength?: number | null
    /** Its target was found once (a name that never matched is warned about). */
    resolved: boolean
    /**
     * With collideConnected false and an end that is a chunked static mesh (its shapes on chunk bodies, see _addShapes):
     * a NoCollisionConstraint between the other end and each chunk (see _syncNoCollide).
     */
    noCollide?: CANNON.Constraint[]
}

/**
 * cannon-es body settings the core components don't have, for {@link CannonPhysicsPlugin.bodyOptions} (cannon-es's own
 * values and conventions: its damping is `v (1 - d)^dt`, not the component's).
 */
export interface CannonBodyOptions {
    linearDamping?: number
    angularDamping?: number
    allowSleep?: boolean
    /** Speed under which the body may sleep (default 0.1 x the length units per metre). */
    sleepSpeedLimit?: number
    /** Seconds under the sleep speed before it sleeps (cannon-es's default 1). */
    sleepTimeLimit?: number
    /** Scales the body's linear motion per axis (0: locked on that axis). */
    linearFactor?: V3Like
    /** Scales the body's rotation per axis (the component's `lockRotation` sets 0 or 1). */
    angularFactor?: V3Like
    /** No rotation at all (an infinite inertia). */
    fixedRotation?: boolean
}

/**
 * cannon-es shape settings for {@link CannonPhysicsPlugin.shapeOptions} (and the fallback's and characters'). Friction and
 * restitution win over the collider's (they choose the shapes' material, see {@link CannonPhysicsPlugin.contactMaterial}).
 */
export interface CannonColliderOptions {
    /**
     * The shapes push (default: not for a sensor). False: contacts are found and reported (touch events, a ghost the
     * player walks through) but not solved.
     */
    collisionResponse?: boolean
    friction?: number
    restitution?: number
}

/** A cannon-es ContactMaterial's values, see {@link CannonPhysicsPlugin.contactMaterial}. */
export interface CannonContactMaterialOptions {
    friction: number
    restitution: number
    contactEquationStiffness: number
    contactEquationRelaxation: number
    frictionEquationStiffness: number
    frictionEquationRelaxation: number
}

/**
 * The events of {@link CannonPhysicsPlugin}: the physics contract's, and its build events with the cannon-es objects. A
 * build event is sent synchronously each time the plugin makes an engine object from a component, the first time and
 * every time it makes it again (a state change that rebuilds it, a reset, a new play): a tweak made in a listener is made
 * again on each, so it survives the rebuilds that a tweak made once from code would not. Their listeners are guarded as
 * the physics events' (one that throws is reported; the build goes on).
 */
export interface CannonPhysicsPluginEventMap extends PhysicsPluginEventMap {
    /**
     * A body of a body component or a character was made and added to the world, with its shapes (their `colliderBuilt`
     * came first), mass and velocities set: a tweak here is the last word.
     */
    bodyBuilt: {component: PhysicsBodyComponent | CharacterControllerComponent, object: IObject3D, body: CANNON.Body}
    /**
     * The shapes of a collider were made: of a collider component (`component`), or a body's fallback from its meshes, a
     * character's or one shape a collider provider attached to a new body (`component` null, see
     * {@link CannonPhysicsPlugin.setColliderProvider}). Several for one collider: a capsule is spheres and a cylinder, a static triangle
     * mesh thin prisms. `body` is the body they are on: a fixed collider's own static body (cannon-es has no collider
     * without a body); a big static triangle mesh's prisms are spread over more static bodies (each shape's `body`).
     */
    colliderBuilt: {component: PhysicsColliderComponent | null, object: IObject3D, body: CANNON.Body | null, shapes: CANNON.Shape[]}
    /**
     * A joint of a joint component was made: its constraint and/or spring (`joint.constraint`, `joint.spring`). A force
     * cap of this joint alone: set its equations' `maxForce` (N; and `minForce` to minus it for two-sided ones) here (see
     * {@link CannonPhysicsPlugin.jointMaxForce}).
     */
    jointBuilt: {component: PhysicsJointComponent, joint: CannonJoint}
}

/** The build events' types, guarded as the physics events. */
const buildEventTypes = ['bodyBuilt', 'colliderBuilt', 'jointBuilt'] as const

/** A material the plugin made: the collider values it stands for (see CannonPhysicsPlugin._material). */
type PluginMaterial = CANNON.Material & {_f: number, _r: number, _id: number}

const _v1 = new Vector3(), _v2 = new Vector3(), _v3 = new Vector3(), _q1 = new Quaternion(), _q2 = new Quaternion(), _q3 = new Quaternion(), _s = new Vector3()
const _vTeleport = new Vector3()
/** Scratch of the conversions between a body's pose and its object's (see centerOfMassOffset). */
const _vOrigin = new Vector3(), _cOffset = {x: 0, y: 0, z: 0}
/** The collider component properties live shapes take in place (no rebuild: their contacts carry on). */
const identity = new Matrix4()
const isIdentity = (m: Matrix4) => {
    const a = m.elements, b = identity.elements
    for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false
    return true
}
/** Rapier's damping `v / (1 + d dt)` (the core's convention) as cannon-es's `v (1 - c)^dt`: `c = 1 - e^-d`. */
const cannonDamping = (d: number) => 1 - Math.exp(-Math.max(0, d))

/**
 * cannon-es physics for threepipe: a cannon-es world, stepped at a fixed rate on the viewer's `preFrame`, built from
 * threepipe's core physics components (PhysicsBodyComponent, PhysicsColliderComponent, PhysicsJointComponent,
 * CharacterControllerComponent). Implements `IPhysicsPlugin`: switching to another engine (`@threepipe/rapier`) is
 * removing this plugin and adding the other; the scene's components stay the same data.
 *
 * The module is `@threepipe/cannon-es`, threepipe's fork of cannon-es 0.20: forces in N (joint caps, motors), Coulomb
 * friction (mu times each contact's normal force, as on Rapier), contact events that don't stop past 32,767 shapes.
 *
 * - The same loop as `@threepipe/rapier`'s: a fixed step (core FixedStepClock), objects of awake bodies drawn between the
 *   last two steps, nothing allocated per frame, the viewer marked dirty and the shadows reset once, only when
 *   something moved; the converge-mode recording clock.
 * - What cannon-es lacks is done another way and reported in {@link capabilities}: capsules from spheres and a
 *   cylinder, cones and hulls as convex polyhedra, a dynamic triangle mesh as its hull and a static one as thin prisms
 *   (cannon-es's Trimesh collides only with spheres and planes), gravity scale as a force, shape casts and overlaps
 *   through cannon-es's own narrowphase (casts by stepping and bisection), prismatic and rope joints from cannon-es
 *   equations, a revolute position motor as a velocity motor, CCD as a swept bounding sphere (see `_sweep`). Not at all:
 *   revolute limits, prismatic and spherical motors.
 * - Mass from density: cannon-es takes a body's mass; the plugin sums its colliders' volumes x densities. cannon-es puts
 *   a body's centre of mass at its origin and its inertia from its bounding box.
 * - Bodies made with cannon-es in {@link world} join the plugin (contract methods, events, queries, the object following
 *   the body) through {@link adoptBody}.
 *
 * ```ts
 * import * as CANNON from '@threepipe/cannon-es'
 * const physics = viewer.addPluginSync(new CannonPhysicsPlugin(CANNON))
 * ecp.addComponent(mesh, PhysicsBodyComponent)
 * ```
 */
@uiFolderContainer('Cannon Physics')
export class CannonPhysicsPlugin extends AViewerPluginSync<CannonPhysicsPluginEventMap> implements IPhysicsPlugin, IPhysicsComponentHost {
    public static readonly PluginType = 'CannonPhysicsPlugin'
    readonly isPhysicsPlugin = true
    /** The physics contract this plugin implements (a literal: not threepipe's PHYSICS_CONTRACT_VERSION, which may be newer). */
    readonly contractVersion = 1
    dependencies = [EntityComponentPlugin]

    @serialize()
    @uiToggle('Enabled')
        enabled = true

    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiToggle('Running')
        running = true

    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiVector('Gravity', undefined, 0.01, (t: CannonPhysicsPlugin) => ({onChange: () => t._applySettings()}))
        gravity = new Vector3(0, -9.81, 0)

    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiSlider('Step rate (Hz)', [30, 480], 1)
        stepRate = FixedStepClock.DEFAULT_STEP_RATE

    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiNumber('Max steps per frame')
        maxStepsPerFrame = FixedStepClock.MAX_STEPS_PER_FRAME

    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiToggle('Frame budget')
        budget = false

    /** Solver iterations (cannon-es's default 10): more for stacks and chains. */
    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiNumber('Solver iterations')
        solverIterations = 10

    /** Scene units in a metre (scales the sleep speed and the thickness of static triangle meshes). */
    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiNumber('Length units per metre')
        lengthUnitsPerMeter = 1

    /**
     * The `maxForce` of each joint's constraint equations in N (cannon-es's default 1e6): a joint pulled harder gives, so
     * weaker joints stretch under heavy loads. Not the motors' (the components' `motorMaxForce`, also in N) nor the
     * springs'. 0 or less: the default. One joint alone: the `jointBuilt` event.
     */
    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._rebuildJoints)
    @uiNumber('Joint max force')
        jointMaxForce = 1e6

    /**
     * The broad phase: 'sap' (sweep and prune, default: piles of hundreds of bodies) or 'naive' (every pair: a few
     * bodies spread far apart). {@link broadphaseFactory} wins when set.
     */
    @serialize()
    @onChange(CannonPhysicsPlugin.prototype.updateBroadphase)
    @uiDropdown('Broad phase', ['sap', 'naive'].map(label => ({label})))
        broadphase: 'sap' | 'naive' = 'sap'

    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiToggle('Debug view')
        debug = false

    @uiButton('Step once (while paused)')
        stepOnce = () => this.clock.stepOnce()

    @uiButton('Reset')
        resetButton = () => this.reset()

    @uiMonitor('Awake bodies')
        awake = 0

    /** The frame's time step (s) from the viewer's delta time (s); null: the delta time or the recording's. */
    timeSource: ((deltaTime: number) => number) | null = null

    /**
     * cannon-es-only settings added to each component body, from code (read at each build; they win over the
     * component's values). A character's body: {@link characterOptions}. For what options can't say, the `bodyBuilt`
     * event gives the body itself.
     */
    bodyOptions: ((component: PhysicsBodyComponent) => CannonBodyOptions | undefined) | null = null
    /** cannon-es-only settings of each collider component's shapes, from code (read at each build and material change). */
    shapeOptions: ((component: PhysicsColliderComponent) => CannonColliderOptions | undefined) | null = null
    /** Settings of the fallback shapes of a body component without collider components (made from its meshes). */
    fallbackShapeOptions: ((component: PhysicsBodyComponent) => CannonColliderOptions | undefined) | null = null
    /**
     * Settings of a character's body and shapes, from code (added to the plugin's: no sleep, no damping, no friction
     * or restitution, as the movers expect).
     */
    characterOptions: ((component: CharacterControllerComponent) => {body?: CannonBodyOptions, shape?: CannonColliderOptions} | undefined) | null = null
    /**
     * The contact material of two colliders' materials, from their `materialId`s: what the plugin would use otherwise
     * (`defaults`: the two frictions and restitutions averaged, cannon-es's equation stiffness 1e7 and relaxation 3)
     * changed by the values returned (null: the defaults). Called once per pair of materials when the pair is first
     * needed (in either order: a function of the two ids, symmetric). A fallback's and a character's material id is 0.
     * Set it before the play starts, or call {@link updateContactMaterials} after changing it.
     *
     * ```ts
     * // ice (id 2) slides on everything; rubber (id 3) bounces off the ground (id 0)
     * cannon.contactMaterial = (a, b) => a === 2 || b === 2 ? {friction: 0.01} : a + b === 3 ? {restitution: 0.8} : null
     * ```
     */
    contactMaterial: ((materialIdA: number, materialIdB: number, defaults: Readonly<CannonContactMaterialOptions>) => Partial<CannonContactMaterialOptions> | null | undefined) | null = null
    /**
     * Makes the world's broad phase, from code (wins over {@link broadphase}). It must implement `aabbQuery` (the queries,
     * the CCD sweep and the contact seeding use it): cannon-es's SAPBroadphase and NaiveBroadphase do, its
     * GridBroadphase does not. Read when the world is made: to change a live world's, call {@link updateBroadphase}.
     */
    broadphaseFactory: ((world: CANNON.World) => CANNON.Broadphase) | null = null

    readonly capabilities: PhysicsCapabilities = {
        engine: 'cannon-es',
        // the plugin sweeps fast CCD bodies before each step, see _sweep
        ccd: 'emulated',
        shapeCast: 'emulated',
        overlap: 'emulated',
        dynamicTrimesh: 'emulated',
        // heightfield: cannon-es's needs square cells (others are prisms) and a dynamic one is its hull
        shapes: {box: 'native', sphere: 'native', capsule: 'emulated', cylinder: 'native', cone: 'emulated', hull: 'emulated', trimesh: 'emulated', heightfield: 'emulated'},
        gravityScale: 'emulated',
        lockRotation: 'native',
        joints: {fixed: 'native', revolute: 'native', prismatic: 'emulated', spherical: 'native', distance: 'emulated'},
        // spherical: the twist limit is symmetric (the larger of lower and upper)
        jointLimits: {fixed: false, revolute: false, prismatic: 'emulated', spherical: 'emulated', distance: 'emulated'},
        // revolute: a velocity motor; the position mode is a velocity towards the target angle
        jointMotors: {fixed: false, revolute: 'emulated', prismatic: false, spherical: false, distance: false},
        jointSprings: {fixed: false, revolute: false, prismatic: false, spherical: false, distance: 'native'},
        // cannon-es can't break joints: the plugin reads the equations' forces after each step
        breakableJoints: 'emulated',
        // the same JS engine gives the same results; cannon-es and the plugin use Math.pow, exp and atan2, which JS
        // engines may round differently, so not across browsers
        determinism: 'same-build',
        characterController: 'core',
    }

    readonly C: CannonModule | null = null
    /** The cannon-es world (null until a module is given). */
    world: CANNON.World | null = null
    readonly clock = new FixedStepClock()
    private _classes: CannonConstraintClasses | null = null
    private _debugView: CannonDebugView | null = null

    /**
     * @param cannon - the cannon-es module, threepipe's fork (`import * as CANNON from '@threepipe/cannon-es'`), or
     *   nothing and {@link init} later.
     */
    constructor(cannon?: CannonModule) {
        super()
        if (cannon) this.init(cannon)
    }

    /** Creates the world with the cannon-es module. */
    init(cannon: CannonModule) {
        if (this.world) return this.world
        // upstream cannon-es, or an older fork, fails later on a body's centre of mass with no word of why
        if (typeof cannon.Body?.prototype?.alignCenterOfMass !== 'function' || typeof cannon.WarmStartCache !== 'function')
            throw new Error('CannonPhysicsPlugin: needs @threepipe/cannon-es 0.22 or later (this module has no Body.alignCenterOfMass or WarmStartCache)')
        ;(this as {C: CannonModule | null}).C = cannon
        const world = this.world = new cannon.World({gravity: new cannon.Vec3(this.gravity.x, this.gravity.y, this.gravity.z)})
        world.allowSleep = true
        this.updateBroadphase()
        // friction and restitution come from the per-pair contact materials (the colliders' values averaged)
        world.defaultContactMaterial.friction = 0.5
        world.defaultContactMaterial.restitution = 0
        world.addEventListener('beginShapeContact', this._onBeginShapeContact)
        world.addEventListener('endShapeContact', this._onEndShapeContact)
        this._classes = createConstraintClasses(cannon)
        this._query = new cannon.Body({mass: 1, type: cannon.Body.DYNAMIC})
        this.clock.clock = this._clock
        this._applySettings()
        for (const c of this._comps.bodies) this._createBody(c)
        for (const c of this._comps.colliders) if (!this._colliderRecord(c) && !this._comps.bodyOf(c)) this._createFixedCollider(c)
        for (const c of this._comps.characters) this._addCharacter(c)
        this._jointsDirty = true
        return world
    }

    private _clock = (dt: number) => {
        if (this.timeSource) return this.timeSource(dt)
        const d = this._viewer?.getPlugin(ProgressivePlugin)?.postFrameConvergedRecordingDelta()
        return d === undefined || d < 0 ? dt : d
    }

    protected _applySettings() {
        const w = this.world
        // the decorated settings call this while the fields are made, before the clock exists
        if (!this.clock) return
        this.clock.running = this.running
        if (this.stepRate > 0) this.clock.stepRate = this.stepRate
        this.clock.maxStepsPerFrame = Math.max(1, Math.floor(this.maxStepsPerFrame) || 1)
        this.clock.budget = this.budget
        if (!w || !this.C) return
        const wg = w.gravity
        if (wg.x !== this.gravity.x || wg.y !== this.gravity.y || wg.z !== this.gravity.z) {
            wg.set(this.gravity.x, this.gravity.y, this.gravity.z)
            // sleeping bodies don't feel a new gravity (as Rapier's setter, every dynamic body wakes)
            this._wakeAll()
        }
        ;(w.solver as CANNON.GSSolver).iterations = Math.max(1, Math.floor(this.solverIterations) || 10)
        if (this.debug && !this._debugView) {
            this._debugView = new CannonDebugView(this.C, w, new UnlitLineMaterial({color: '#ff6a1f', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false}))
            const g = this._debugView.group
            g.userData.excludeFromExport = true
            g.userData.userSelectable = false
        }
        if (this._debugView) {
            const g = this._debugView.group
            if (this.debug && this._viewer && g.parent !== this._viewer.scene) this._viewer.scene.addObject(g, {addToRoot: true})
            this._debugView.visible = this.debug
        }
        this._needsRedraw = true
        this.uiConfig?.uiRefresh?.(true)
    }

    fromJSON(data: ISerializedConfig, meta?: SerializationMetaType): this | null | Promise<this | null> {
        const r = super.fromJSON(data, meta)
        this._applySettings()
        return r
    }

    /**
     * Puts the broad phase of {@link broadphaseFactory}, else of {@link broadphase}, on the world (called when it is made
     * and when `broadphase` changes). Sweep and prune by default instead of the naive O(n^2) pairs: piles of hundreds of
     * bodies.
     */
    updateBroadphase() {
        const w = this.world, C = this.C
        if (!w || !C) return
        const old = w.broadphase as CANNON.Broadphase & {_addBodyHandler?: unknown, _removeBodyHandler?: unknown}
        const next = this.broadphaseFactory?.(w) ?? (this.broadphase === 'naive' ? new C.NaiveBroadphase() : new C.SAPBroadphase(w))
        if (next === old) return
        // a sweep and prune keeps its body list from the world's addBody / removeBody events: the old one's listeners go,
        // or it would go on tracking the bodies for nothing
        if (old && typeof old._addBodyHandler === 'function') {
            w.removeEventListener('addBody', old._addBodyHandler as (e: unknown) => void)
            w.removeEventListener('removeBody', old._removeBodyHandler as (e: unknown) => void)
        }
        // (the world's constructor does this for the first one: a new one learns the bodies already in the world)
        next.setWorld(w)
        w.broadphase = next
    }

    /** The joints made again (a joint setting changed, see {@link jointMaxForce}), keeping their frames. */
    private _rebuildJoints() {
        // the decorated settings call this while the fields are made
        if (!this._joints) return
        for (const c of [...this._joints.keys()]) this._removeJoint(c, true)
        this._jointsDirty = true
    }

    // ---------- the frame ----------

    private _needsRedraw = false
    /** Warnings and errors reported once, and the guarded physics listeners. */
    private readonly _diag = new PhysicsPluginDiagnostics('CannonPhysicsPlugin', this, buildEventTypes)
    private _offPreFrame?: () => void
    frameTimeMs = 0
    /** Steps done since the world was made. */
    get steps() { return this.clock.steps }
    get bodyCount() { return this.world?.bodies.length ?? 0 }

    private _preFrame = (e: {deltaTime: number}) => {
        const viewer = this._viewer, w = this.world
        if (!viewer || !w || this.isDisabled()) return
        try {
            const t0 = performance.now()
            if (this._jointsDirty) this._buildJoints()
            this._syncGravity()
            const moved = this._update((e.deltaTime || 0) / 1000)
            this.frameTimeMs = performance.now() - t0
            if (moved || this._needsRedraw) {
                this._needsRedraw = false
                viewer.renderManager.resetShadows()
                viewer.setDirty(this)
            }
        } catch (err) {
            this._failed(err)
        }
    }

    private _moved = false
    private _drivenMoved = false

    /**
     * Runs the physics for `seconds` in frames of `frameTime` now, without rendering (the same steps as live): a scene
     * settled before its first frame, a test. Returns whether anything moved.
     */
    /** `gravity` edited in place (or assigned) goes to the world before the next step; the sleeping bodies wake (as Rapier's). */
    private _syncGravity() {
        const g = this.world?.gravity
        if (!g || g.x === this.gravity.x && g.y === this.gravity.y && g.z === this.gravity.z) return
        g.set(this.gravity.x, this.gravity.y, this.gravity.z)
        this._wakeAll()
    }

    simulate(seconds: number, frameTime = 1 / 60) {
        if (!this.world) return false
        let moved = false
        for (let t = 0; t < seconds - 1e-9; t += frameTime) {
            if (this._jointsDirty) this._buildJoints()
            this._syncGravity()
            if (this._update(frameTime)) moved = true
        }
        if (moved) this._needsRedraw = true
        return moved
    }

    /** Steps the world for the frame and moves the objects; returns whether anything moved. */
    private _update(deltaTime: number) {
        if (this._driven.length) this._readDriven()
        this.clock.frame(deltaTime, this._step)
        this._drivenMoved = false
        if (this.clock.lastSteps > 0) for (const r of this._driven) {
            const d = r.drive!
            if (d.moving) this._drivenMoved = true
            d.from.copy(d.to)
            d.fromRot.copy(d.toRot)
        }
        this._moved = this._drivenMoved
        if (!this.clock.still) this._sync(this.clock.alpha)
        if (this._debugView?.visible && (this._moved || this._debugDirty)) {
            this._debugView.update()
            this._debugDirty = false
        }
        return this._moved
    }

    private readonly _step = (dt: number, index: number, count: number) => {
        const w = this.world!
        // a change between the frames left colliders without their touches: those end before the step
        this._pairs.settle()
        if (this._reclaimDue) this._reclaimMaterials()
        // forces, targets and inputs for this step, before the characters and kinematic targets read theirs
        this._stepHooks.run(this, this._viewer, dt)
        // the joints the hooks changed (a joint change removes the joint: rebuilt only before the frame, one changed each
        // step never stepped)
        if (this._jointsDirty) this._buildJoints()
        for (const cr of this._characters.values()) cr.mover?.step(dt)
        if (this._wakeRegions.length) this._wakeSleepers()
        // objects driving kinematic bodies: the velocity to the object's pose spread over the frame's steps
        if (this._driven.length) {
            const t = (index + 1) / Math.max(count, index + 1)
            for (const r of this._driven) {
                const d = r.drive!
                if (!d.moving) { r.body.velocity.setZero(); r.body.angularVelocity.setZero(); continue }
                this._velocityTo(r.body, _v1.lerpVectors(d.from, d.to, t), _q1.slerpQuaternions(d.fromRot, d.toRot, t), dt)
            }
        }
        for (const r of this._targeted) {
            if (r.target) this._velocityTo(r.body, r.target.position, r.target.quaternion, dt)
        }
        // gravity scale: the difference as a force
        for (const r of this._scaled) {
            if (r.body.sleepState === this.C!.Body.SLEEPING) continue
            const k = (r.gravityScale - 1) * r.body.mass
            r.body.force.x += w.gravity.x * k
            r.body.force.y += w.gravity.y * k
            r.body.force.z += w.gravity.z * k
        }
        for (const jr of this._joints.values()) jr.joint?.update?.(dt)
        if (this._pairs.hitInfos.size > 0) {
            for (const r of this._records.values()) this._storePreVelocity(r)
            for (const r of this._adopted.values()) this._storePreVelocity(this._typed(r))
        }
        if (index === count - 1) this._storePoses()
        if (this._ccd.size) for (const r of this._ccd) this._sweep(r, dt)
        if (this._held.size) this._collectHeld()
        w.step(dt)
        if (this._kinematicPoses.length) this._finishKinematic()
        if (this._swept.size) this._unsweep(dt)
        // a kinematic target is for one step
        if (this._targeted.size) {
            for (const r of this._targeted) {
                r.target = null
                r.body.velocity.setZero()
                r.body.angularVelocity.setZero()
            }
            this._targeted.clear()
        }
        if (this._contactQueue.length || this._heldCheck.length || this._pairs.hasSuspects) this._processContacts()
        if (this._breakable.size) this._checkBreaks()
        // dispatched after the step, in order; a listener's changes can drop events still queued (see PhysicsPairTracker.endInfo)
        this._pairs.dispatchQueued()
        this._stepEvent.dt = dt
        this.dispatchEvent(this._stepEvent)
    }

    /** The velocities before the step: a hit's approach speed (after the step the contact has stopped it). */
    private _storePreVelocity(r: BodyRecord) {
        if (r.type === 'static') return
        if (!r.preLin) { r.preLin = new Vector3(); r.preAng = new Vector3() }
        r.preLin.copy(r.body.velocity as unknown as Vector3)
        r.preAng!.copy(r.body.angularVelocity as unknown as Vector3)
    }

    private readonly _stepEvent: {type: 'step', dt: number} = {type: 'step', dt: 0}
    /** The `beforeStep` event and the components' `fixedUpdate`, before each step. */
    private readonly _stepHooks = new PhysicsStepHooks()

    /**
     * Sets a kinematic body's velocities so it reaches the pose at the end of the step (the contacts in the step see
     * that motion), and keeps the pose to set after it (see _finishKinematic): cannon-es turns a body by a first-order
     * quaternion step, which falls short of a large turn (90 degrees in a step: 76).
     */
    private _velocityTo(body: CANNON.Body, position: V3Like, quaternion: Q4Like | null, dt: number) {
        // the object's pose to the body's (its centre of mass)
        position = this._toBody(body, position, quaternion ?? body.quaternion, _cOffset)
        body.velocity.set((position.x - body.position.x) / dt, (position.y - body.position.y) / dt, (position.z - body.position.z) / dt)
        const f = this._kinematicPoses
        f.push({body, x: position.x, y: position.y, z: position.z, q: quaternion ? {x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w} : null})
        if (!quaternion) { body.angularVelocity.setZero(); return }
        // q_delta = q_target q^-1, the shortest way: axis x angle / dt
        const qd = _q2.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w).multiply(_q1.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w).invert())
        if (qd.w < 0) qd.set(-qd.x, -qd.y, -qd.z, -qd.w)
        const s = Math.sqrt(qd.x * qd.x + qd.y * qd.y + qd.z * qd.z)
        if (s < 1e-9) { body.angularVelocity.setZero(); return }
        const angle = 2 * Math.atan2(s, qd.w)
        const k = angle / s / dt
        body.angularVelocity.set(qd.x * k, qd.y * k, qd.z * k)
    }

    /** Bodies whose origin moved to their centre of mass since the joints were built: theirs are rebuilt (see _applyMass). */
    private readonly _comMoved = new Set<CANNON.Body>()

    /** The poses the kinematic bodies were driven to in this step (see _velocityTo). */
    private readonly _kinematicPoses: {body: CANNON.Body, x: number, y: number, z: number, q: Q4Like | null}[] = []

    /** After the step: each kinematic body driven in it at the pose it was driven to, exactly. */
    private _finishKinematic() {
        for (const k of this._kinematicPoses) {
            const b = k.body
            b.position.set(k.x, k.y, k.z)
            if (k.q) b.quaternion.set(k.q.x, k.q.y, k.q.z, k.q.w)
            b.aabbNeedsUpdate = true
        }
        this._kinematicPoses.length = 0
    }

    private _readDriven() {
        for (const r of this._driven) {
            const d = r.drive!
            worldPose(r.object, d.to, d.toRot, _s)
            d.moving = !d.to.equals(d.from) || !d.toRot.equals(d.fromRot)
        }
    }

    private _storePoses() {
        const SLEEPING = this.C!.Body.SLEEPING
        for (const r of this._bound) {
            const b = r.binding!, body = r.body
            if (b.fixed) continue
            const asleep = body.sleepState === SLEEPING
            if (asleep && b.rest) continue
            b.rest = asleep
            b.prevPos.set(body.position.x, body.position.y, body.position.z)
            b.prevRot.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w)
        }
    }

    /** The parent's inverse world transform, read now (null when it is the identity). */
    private _readParent(r: BodyRecord, b: Binding) {
        const p = r.object.parent
        if (p) {
            p.updateWorldMatrix(true, false)
            if (!isIdentity(p.matrixWorld)) {
                b.parentInv = (b.parentInv ?? new Matrix4()).copy(p.matrixWorld).invert()
                b.parentRotInv = b.parentRotInv ?? new Quaternion()
                p.matrixWorld.decompose(_v3, b.parentRotInv, _s)
                b.parentRotInv.invert()
                return
            }
        }
        b.parentInv = null
        b.parentRotInv = null
    }

    /** Whether the parent's world matrix changed since the binding last read it. */
    private _parentMoved(r: BodyRecord, b: Binding) {
        const p = r.object.parent
        if (!p) return false
        p.updateWorldMatrix(true, false)
        if (!b.parentMatrix) { b.parentMatrix = p.matrixWorld.clone(); return true }
        if (b.parentMatrix.equals(p.matrixWorld)) return false
        b.parentMatrix.copy(p.matrixWorld)
        return true
    }

    /**
     * Orders the bound records parents first and marks those under a bound or driven ancestor, after bindings or drives
     * changed: a body on a body is written after its parent's object moved, through the parent's current matrix.
     */
    private _orderBound() {
        this._boundDirty = false
        const moving = new Set<Object3D>()
        for (const r of this._bound) if (!r.binding!.fixed) moving.add(r.object)
        for (const r of this._driven) moving.add(r.object)
        for (const r of this._bound) {
            const b = r.binding!
            let depth = 0, follow = false
            for (let p = r.object.parent; p; p = p.parent) {
                depth++
                if (moving.has(p)) follow = true
            }
            b.depth = depth
            b.follow = follow
        }
        this._bound.sort((x, y) => x.binding!.depth - y.binding!.depth)
    }

    /** Writes the object at the body's pose `pos`, `rot` (its centre of mass, see {@link originOf}). */
    private _write(r: BodyRecord, pos: Vector3, rot: Quaternion) {
        const o = r.object, b = r.binding!
        pos = this._toOrigin(r.body, pos, rot, _vOrigin)
        if (b.follow) this._readParent(r, b)
        if (b.parentInv) {
            o.position.copy(pos).applyMatrix4(b.parentInv)
            o.quaternion.copy(_q2.copy(b.parentRotInv!).multiply(rot))
        } else {
            o.position.copy(pos)
            o.quaternion.copy(rot)
        }
        o.updateMatrix()
        this._moved = true
    }

    /**
     * The object's origin for the body at `pos`, `rot` (the body's position is its centre of mass once aligned, see
     * {@link _applyMass}): `pos - rot * body.centerOfMassOffset`, into `target`.
     */
    private _toOrigin(body: CANNON.Body, pos: V3Like, rot: Q4Like, target: Vector3) {
        const c = body.centerOfMassOffset
        target.set(pos.x, pos.y, pos.z)
        if (!c || c.x === 0 && c.y === 0 && c.z === 0) return target
        return target.sub(_v3.set(c.x, c.y, c.z).applyQuaternion(_q3.set(rot.x, rot.y, rot.z, rot.w)))
    }

    /** The body's position for its object's origin at `pos`, turned by `rot`: `pos + rot * body.centerOfMassOffset`. */
    private _toBody(body: CANNON.Body, pos: V3Like, rot: Q4Like, target: V3Like) {
        const c = body.centerOfMassOffset
        if (!c || c.x === 0 && c.y === 0 && c.z === 0) { target.x = pos.x; target.y = pos.y; target.z = pos.z; return target }
        const d = _v3.set(c.x, c.y, c.z).applyQuaternion(_q3.set(rot.x, rot.y, rot.z, rot.w))
        target.x = pos.x + d.x; target.y = pos.y + d.y; target.z = pos.z + d.z
        return target
    }

    /**
     * Where the object of `body` is (its origin), when the body's position is its centre of mass: the plugin moves a
     * dynamic body's origin there (cannon-es turns a body about its origin), and keeps the move in
     * `body.centerOfMassOffset`. A pose in the object's frame (a point, a shape's offset) is at `p - centerOfMassOffset`
     * in the body's.
     */
    originOf(body: CANNON.Body, target = new Vector3()) {
        return this._toOrigin(body, body.position, body.quaternion, target)
    }

    private _sync(alpha: number) {
        const SLEEPING = this.C!.Body.SLEEPING
        let awake = 0
        if (this._boundDirty) this._orderBound()
        for (const r of this._bound) {
            const b = r.binding!, body = r.body
            if (b.fixed) {
                // a static body under a moving parent: its local pose changes when the parent moved
                if (b.follow && this._parentMoved(r, b)) this._write(r, b.prevPos, b.prevRot)
                continue
            }
            if (body.sleepState === SLEEPING) {
                // asleep under a moving parent: its local pose changes, written when the parent moved (a resting scene
                // stops redrawing)
                if (b.follow && !b.awake) {
                    if (this._parentMoved(r, b)) this._write(r, b.prevPos, b.prevRot)
                    continue
                }
                if (!b.awake) continue
                b.awake = false
                b.rest = true
                b.prevPos.set(body.position.x, body.position.y, body.position.z)
                b.prevRot.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w)
                this._write(r, b.prevPos, b.prevRot)
                continue
            }
            b.awake = true
            awake++
            const pos = _v1.set(body.position.x, body.position.y, body.position.z)
            const rot = _q1.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w)
            if (alpha < 1) this._write(r, pos.lerpVectors(b.prevPos, pos, alpha), rot.slerpQuaternions(b.prevRot, rot, alpha))
            else this._write(r, pos, rot)
        }
        this.awake = awake
    }

    private _bindRecord(r: BodyRecord) {
        const b: Binding = {prevPos: new Vector3(), prevRot: new Quaternion(), awake: true, rest: false, parentInv: null, parentRotInv: null, depth: 0, follow: false, parentMatrix: null, fixed: r.type === 'static'}
        this._readParent(r, b)
        b.prevPos.set(r.body.position.x, r.body.position.y, r.body.position.z)
        b.prevRot.set(r.body.quaternion.x, r.body.quaternion.y, r.body.quaternion.z, r.body.quaternion.w)
        r.binding = b
        this._bound.push(r)
        this._boundDirty = true
        this._write(r, b.prevPos, b.prevRot)
        this._needsRedraw = true
    }

    /** The object stops following the body (it keeps its last drawn pose). */
    private _unbindRecord(r: BodyRecord) {
        const bi = this._bound.indexOf(r)
        if (bi >= 0) { this._bound[bi] = this._bound[this._bound.length - 1]; this._bound.pop(); this._boundDirty = true }
        r.binding = null
    }

    private _snap(r: BodyRecord) {
        const b = r.binding
        if (!b) return
        b.awake = true
        b.rest = false
        b.prevPos.set(r.body.position.x, r.body.position.y, r.body.position.z)
        b.prevRot.set(r.body.quaternion.x, r.body.quaternion.y, r.body.quaternion.z, r.body.quaternion.w)
        this._write(r, b.prevPos, b.prevRot)
        this._needsRedraw = true
    }

    private _wakeAll() {
        for (const b of this.world?.bodies ?? []) if (b.type === this.C!.Body.DYNAMIC) b.wakeUp()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        // one physics plugin a viewer: the components talk to the first (getPhysicsComponentHost); a second would build
        // the same bodies in its own world, out of sync. It stays idle until added again without the other
        const other = getPhysicsPlugin(viewer)
        if (other && other !== this) {
            console.error(`CannonPhysicsPlugin: the viewer already has a physics plugin (${other.capabilities.engine}): remove it before adding this one; this one does nothing`)
            return
        }
        this._offPreFrame = viewer.on('preFrame', {order: -1, callback: this._preFrame})
        const ecp = viewer.getPlugin(EntityComponentPlugin)
        if (!ecp) console.error('CannonPhysicsPlugin: EntityComponentPlugin is required')
        // the core components (kept when removed: data)
        for (const t of [PhysicsBodyComponent, PhysicsColliderComponent, PhysicsJointComponent, CharacterControllerComponent]) if (ecp && !ecp.hasComponentType(t)) ecp.addComponentType(t)
        ecp?.addEventListener('unregisterComponent', this._onUnregister)
        this._applySettings()
        for (const c of startedPhysicsComponents(viewer)) this.physicsComponentStarted(c)
    }

    private _onUnregister = (e: {component: unknown, object?: Object3D}) => {
        if (!(e.component instanceof PhysicsBodyComponent) || !this.world) return
        // its collider components go on the next body above, or become fixed colliders
        const rebuild = new Set<BodyRecord>()
        // (on its object and below: the only ones it can have held)
        for (const c of e.object ? this._comps.collidersAround(e.object) : this._comps.colliders) {
            if (this._colliderRecord(c)) continue
            const body = this._comps.bodyOf(c)
            const r = body && this._records.get(body)
            if (r) rebuild.add(r)
            else if (!body) this._createFixedCollider(c)
        }
        for (const r of this._boundsUsersFrom(e.object ?? null)) rebuild.add(r)
        for (const r of rebuild) this._buildColliders(r)
        this._pairs.settle()
    }

    onRemove(viewer: ThreeViewer) {
        this._offPreFrame?.()
        this._offPreFrame = undefined
        viewer.getPlugin(EntityComponentPlugin)?.removeEventListener('unregisterComponent', this._onUnregister)
        // the adopted bodies are given back (they stay in the world, the caller's)
        for (const r of [...this._adopted.values()]) this._release(r)
        for (const [o, st] of [...this._adoptedColliders]) this._releaseColliders(o, st)
        // the bodies go (their providers detached); the providers are forgotten
        this._teardown(false)
        this._providers = new WeakMap()
        this._comps.clear()
        this._debugView?.group.removeFromParent()
        super.onRemove(viewer)
    }

    dispose() {
        // still built (disposed without its removal): the providers take their shapes off first
        for (const r of this._records.values()) this._detachProvider(r)
        this._providers = new WeakMap()
        this._debugView?.dispose()
        this._debugView = null
        this._wakeRegions.length = 0
        this.world = null
        super.dispose()
    }

    // ---------- components ----------

    /** The started physics components, by kind, and the colliders each body owns. */
    private readonly _comps = new PhysicsComponentIndex()
    private readonly _records = new Map<NonNullable<BodyRecord['owner']>, BodyRecord>()
    /** The adopted bodies' records, by object (see adoptBody); in `_byObject` too, never in `_records`. */
    private readonly _adopted = new Map<Object3D, BodyRecord>()
    /** The adopted static bodies' shapes, by object (see adoptColliders). */
    private readonly _adoptedColliders = new Map<Object3D, AdoptedColliders>()
    /**
     * The collider providers by object, with their options (see setColliderProvider): kept while no body uses them (weak:
     * an object dropped without unsetting its provider is not held).
     */
    private _providers = new WeakMap<Object3D, {provider: CannonColliderProvider, options: ExternalColliderOptions}>()
    private readonly _byObject = new Map<Object3D, BodyRecord>()
    private readonly _characters = new Map<CharacterControllerComponent, CharacterRecord>()
    private readonly _joints = new Map<PhysicsJointComponent, JointRecord>()
    private readonly _breakable = new Map<PhysicsJointComponent, JointRecord>()
    private _jointsDirty = false
    private readonly _poses = new PoseSnapshot()
    private readonly _shapeInfo = new Map<CANNON.Shape, ColliderInfo>()
    /** Bodies whose objects follow them, in a dense array (the sync loop). */
    private readonly _bound: BodyRecord[] = []
    /** Bound or driven records changed: order them again before the next sync (see _orderBound). */
    private _boundDirty = false
    /** Kinematic bodies following their objects. */
    private readonly _driven: BodyRecord[] = []
    private readonly _targeted = new Set<BodyRecord>()
    private readonly _scaled = new Set<BodyRecord>()
    private _seq = 0
    private _debugDirty = false

    /** The cannon-es body of an object's body component, character or adopted body, or null. */
    bodyOf(object: Object3D): CANNON.Body | null { return this._byObject.get(object)?.body ?? null }

    /**
     * A body made through cannon-es's own API (added to {@link world}) taking part in the plugin as if a component made
     * it: `object` gets the IPhysicsPlugin body methods (`hasBody`, `getVelocity`, `applyImpulse`...), its shapes' touch,
     * hit and sensor events (by `options`; a shape without `collisionResponse` is a sensor) and the queries name
     * `object` (each shape a collider, its layer and mask its collision filter group and mask), and unless `follow` is
     * false the object follows the body as the components' bodies' objects do. Joint components can target it.
     *
     * The body stays the caller's: {@link releaseBody} gives it back (it stays in the world); {@link reset} and the
     * play's stop leave it. Shapes added to or removed from the body later: call adoptBody again (it refreshes; the
     * shapes still there carry their touches on, those gone end theirs after the next step, after the new shapes'
     * begins, so swapping a body's shapes sends no body-level end and begin); release it before removing the body from
     * the world.
     *
     * Refused (warned) for a body not in the world, an object with a component body or character, or a body a component
     * or another object holds. Adopting another body for the same object releases the first. A component body or
     * character started later on the object takes it over (the adopted body is released, warned).
     */
    adoptBody(object: Object3D, body: CANNON.Body, options: AdoptBodyOptions = {}) {
        const w = this.world
        if (!w) throw new Error('CannonPhysicsPlugin: no cannon-es module yet (pass it to the constructor or call init)')
        if (!w.bodies.includes(body)) { console.warn('CannonPhysicsPlugin.adoptBody: the body is not in the world (add it to plugin.world first)', body); return }
        const held = this._byObject.get(object)
        if (held && !held.adopted) { console.warn('CannonPhysicsPlugin.adoptBody: the object has a component body or character; not adopted', object); return }
        for (const r of [...this._records.values(), ...this._adopted.values()]) {
            if ((r.body === body || r.chunks?.includes(body)) && r.object !== object) { console.warn('CannonPhysicsPlugin.adoptBody: the body belongs to another object; not adopted', r.object); return }
        }
        // a static body taken by adoptColliders: its shapes would be the plugin's twice
        const by = [...this._adoptedColliders].find(([, st]) => st.bodies.has(body))?.[0]
        if (by) { console.warn('CannonPhysicsPlugin.adoptBody: the body is adopted with adoptColliders (release it first); not adopted', by); return }
        let r = this._adopted.get(object)
        if (r && r.body !== body) { this._release(r); r = undefined }
        if (!r) {
            r = {
                owner: null, adopted: {contactEvents: false, hitEvents: false, hitThreshold: 0, infos: new Map()}, provided: null, object: object as IObject3D, body,
                type: 'dynamic', mass: 0, gravityScale: 1, colliders: new Map(), seq: 0, fallback: false, drive: null, binding: null, target: null,
                preLin: null, preAng: null, volumeMass: 0, ownInfo: null, chunks: null,
            }
            this._adopted.set(object, r)
            this._byObject.set(object, r)
        }
        const a = r.adopted!
        setExternalOptions(a, options)
        this._typed(r)
        this._takeShapes(r, a, body.shapes)
        r.colliders.set(null, body.shapes.slice())
        const follow = options.follow ?? true
        if (follow && !r.binding) this._bindRecord(r)
        else if (!follow && r.binding) this._unbindRecord(r)
        else if (r.binding) r.binding.fixed = r.type === 'static'
        // joint components waiting for a body on the object (or its children) find this one
        this._jointsDirty = true
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._pairs.settle()
        this._needsRedraw = true
    }

    /**
     * Gives back a body adopted with {@link adoptBody}: its shapes leave the plugin (their touches end, as for any
     * removed collider), the object stops following it, the joint components on it let go. The body stays in the world.
     */
    releaseBody(object: Object3D) {
        const r = this._adopted.get(object)
        if (!r) return
        this._release(r)
        this._pairs.settle()
    }

    /** {@link releaseBody} without ending the touches yet (the caller settles). */
    private _release(r: BodyRecord) {
        this._adopted.delete(r.object)
        if (this._byObject.get(r.object) === r) this._byObject.delete(r.object)
        for (const s of [...r.adopted!.infos.keys()]) this._dropExternalShape(r.adopted!, s)
        r.colliders.clear()
        this._unbindRecord(r)
        this._targeted.delete(r)
        r.target = null
        // the joints on it come off the body, which stays in the world; made again if it comes back
        for (const [jc, jr] of this._joints) if (jr.bodyA === r.body || jr.bodyB === r.body) this._removeJoint(jc, true)
        this._jointsDirty = true
        this._needsRedraw = true
    }

    /**
     * The contacts newly adopted shapes are in already, queued as begins for the next step's contacts (no hit: no impact
     * starts now). cannon-es reports a contact's begin only, and that came before the shapes were the plugin's; its end
     * ends them as usual. Found by cannon-es's narrowphase now, with the bodies whose bounds meet the body's (asleep ones
     * too: cannon-es skips a resting pair until a body wakes, so such a pair is held, see _held). A kinematic body's pair
     * with a static or kinematic one is only tested by cannon-es (no contact; the narrowphase would write the test into
     * the world's record of the step's overlaps): those from that record, what overlapped in the last step.
     */
    private _seedContacts(body: CANNON.Body, fresh: CANNON.Shape[]) {
        const w = this.world!, B = this.C!.Body
        const mine = new Set(fresh)
        const queue = (a: CANNON.Shape, b: CANNON.Shape) => this._contactQueue.push({a, b, begin: true, seeded: true})
        body.updateAABB()
        // the bodies joined to it with their collisions off (a joint's collideConnected false, a NoCollisionConstraint):
        // cannon-es's step drops their pairs, so a contact seeded with one would begin and never end
        const apart = new Set<CANNON.Body>()
        for (const c of w.constraints) {
            if (c.collideConnected) continue
            if (c.bodyA === body) apart.add(c.bodyB)
            else if (c.bodyB === body) apart.add(c.bodyA)
        }
        const solid: CANNON.Body[] = [], tested: CANNON.Body[] = []
        for (const o of w.broadphase.aabbQuery(w, body.aabb, [])) {
            if (o === body || body.type === B.STATIC && o.type === B.STATIC || apart.has(o)) continue
            // the bodies' filters (cannon-es's broadphase checks them; the narrowphase the shapes')
            if (!(body.collisionFilterGroup & o.collisionFilterMask) || !(o.collisionFilterGroup & body.collisionFilterMask)) continue
            const kinematic = body.type === B.KINEMATIC || o.type === B.KINEMATIC
            if (kinematic && body.type !== B.DYNAMIC && o.type !== B.DYNAMIC) tested.push(o)
            else solid.push(o)
        }
        if (solid.length) {
            const result = this._qResult
            w.narrowphase.getContacts(solid.map(() => body), solid, w, result, this._qPool, this._qFriction, this._qFrictionPool)
            for (const c of result) if (mine.has(c.si) || mine.has(c.sj)) queue(c.si, c.sj)
            // the equations back to the pool (as the queries')
            for (const c of result) this._qPool.push(c)
            result.length = 0
            for (const f of this._qFriction) this._qFrictionPool.push(f)
            this._qFriction.length = 0
        }
        const keeper = w.shapeOverlapKeeper
        if (!tested.length || !keeper.current.length) return
        const keys = new Set(keeper.current)
        for (const o of tested) for (const so of o.shapes) {
            if (!this._shapeInfo.has(so)) continue
            for (const s of fresh) if (keys.has(keeper.getKey(s.id, so.id))) queue(s, so)
        }
    }

    /**
     * Takes `now` as the shapes of `ext` on the record's body (an adopt, a provider's attach or refresh; without a record,
     * `body`'s shapes as `object`'s, see adoptColliders). The shapes gone
     * are replaced by the new ones: their touches end after the next step unless carried on, behind the new shapes'
     * begins (no body-level end and begin in between). Those still there keep their infos (their pairs carry on), with
     * the options now; the new ones are registered, and seeded when the body is in the world (a body just made has no
     * contacts yet: they begin with its first step).
     */
    private _takeShapes(r: BodyRecord | null, ext: ExternalShapes, now: readonly CANNON.Shape[], object: IObject3D = r!.object, body: CANNON.Body = r!.body) {
        for (const [s] of ext.infos) if (!now.includes(s)) this._dropExternalShape(ext, s, true)
        const fresh: CANNON.Shape[] = []
        for (const s of now) {
            let info = ext.infos.get(s)
            if (!info) {
                info = {
                    live: 1, volume: 0, object, bodyObject: object, record: r, comp: null, ext, contactEvents: false, hitEvents: false,
                    hitThreshold: 0, sensor: false, materialId: 0, layer: 1, mask: 0xffff, id: ++this._infoId, desc: null,
                }
                ext.infos.set(s, info)
                this._shapeInfo.set(s, info)
                this._pairs.built(info)
                fresh.push(s)
            }
            this._readExternalInfo(info, ext, s)
            if (s.collisionFilterMask & 0xffff) this._masklessShapes.delete(s)
            else this._masklessShapes.add(s)
        }
        if (fresh.length && this.world!.bodies.includes(body)) this._seedContacts(body, fresh)
    }

    /**
     * A shape of an adopted body or a provider leaves the plugin: its touches wait (ended in settle unless it comes back;
     * with `replaced`, after the next step, see PhysicsPairTracker.replaced).
     */
    private _dropExternalShape(ext: ExternalShapes, s: CANNON.Shape, replaced = false) {
        const info = ext.infos.get(s)
        ext.infos.delete(s)
        this._unregisterShape(s)
        if (replaced && info && info.live <= 0) this._pairs.replaced(info)
    }

    /**
     * A cannon-es shape the plugin didn't make (an adopted body's, a provider's) as a shape description in its body's
     * frame, for the CCD sweep: a box, a sphere, a convex polyhedron (a cylinder too) as the hull of its vertices. Null for
     * the other kinds (a trimesh, a heightfield, a plane: static ground, not swept) and a shape not on a body.
     */
    private _describeShape(s: CANNON.Shape): PhysicsShapeDesc | null {
        const b = s.body, T = this.C!.Shape.types
        const i = b ? b.shapes.indexOf(s) : -1
        if (!b || i < 0) return null
        let shape: PhysicsShape
        if (s.type === T.BOX) {
            const h = (s as CANNON.Box).halfExtents
            shape = {type: 'box', halfExtents: {x: h.x, y: h.y, z: h.z}}
        } else if (s.type === T.SPHERE) shape = {type: 'sphere', radius: (s as CANNON.Sphere).radius}
        else if (s.type === T.CONVEXPOLYHEDRON || s.type === T.CYLINDER) {
            const v = (s as CANNON.ConvexPolyhedron).vertices, points = new Float32Array(v.length * 3)
            for (let k = 0; k < v.length; k++) { points[k * 3] = v[k].x; points[k * 3 + 1] = v[k].y; points[k * 3 + 2] = v[k].z }
            shape = {type: 'hull', points}
        } else return null
        // in the object's frame, as the plugin's own shapes' (the body's is from its centre of mass, see originOf)
        const o = b.shapeOffsets[i], q = b.shapeOrientations[i], c = b.centerOfMassOffset
        return {shape, position: new Vector3(o.x + c.x, o.y + c.y, o.z + c.z), quaternion: new Quaternion(q.x, q.y, q.z, q.w)}
    }

    /** An adopted body's or provider's shape's info: the event options, its filter and sensor from the shape. */
    private _readExternalInfo(info: ColliderInfo, a: ExternalShapes, s: CANNON.Shape) {
        // its shape for the CCD sweep (made from cannon-es's own shape data; none for a kind the sweep can't cast)
        info.desc = this._describeShape(s)
        info.contactEvents = a.contactEvents
        info.hitEvents = a.hitEvents
        info.hitThreshold = a.hitThreshold
        info.sensor = !s.collisionResponse
        info.layer = s.collisionFilterGroup
        info.mask = s.collisionFilterMask
        this._pairs.updateHits(info)
    }

    /**
     * Static bodies made with cannon-es (a level's floor, walls and ramps), taking part as a fixed collider component's
     * do: the queries (`raycast`, `shapeCast`, `overlap`, and so the core character's ground probe) see their shapes and
     * name `object`, and they send touch, hit and sensor events by `options` (a sensor's always; touches they are in
     * already begin with the next step). Several bodies can make one object (a level of many meshes). `object` gets no
     * body (`hasBody` is false): for a moving body, {@link adoptBody}.
     *
     * The bodies stay the caller's: {@link releaseColliders} gives them back (their touches end, they stay in the world);
     * {@link reset} and the play's stop leave them. Bodies or shapes added or removed later: call adoptColliders again
     * with all the bodies (the shapes still there carry their touches on). Release them before removing them from the
     * world.
     *
     * Skipped (warned): a body not in the world, one that is not static, one the plugin has already (a component's, an
     * adopted body, another object's). {@link adoptBody} refuses a body adopted here.
     */
    adoptColliders(object: Object3D, bodies: readonly CANNON.Body[], options: ExternalColliderOptions = {}) {
        const w = this.world
        if (!w) throw new Error('CannonPhysicsPlugin: no cannon-es module yet (pass it to the constructor or call init)')
        const B = this.C!.Body
        let st = this._adoptedColliders.get(object)
        const now: CANNON.Body[] = []
        for (const body of bodies) {
            if (now.includes(body)) continue
            if (!w.bodies.includes(body)) { console.warn('CannonPhysicsPlugin.adoptColliders: the body is not in the world (add it to plugin.world first); skipped', body); continue }
            if (body.type !== B.STATIC) { console.warn('CannonPhysicsPlugin.adoptColliders: the body is not static (adopt it with adoptBody); skipped', body); continue }
            const held = [...this._records.values(), ...this._adopted.values()].find(r => r.body === body || r.chunks?.includes(body))
            const other = held ? held.object : [...this._adoptedColliders].find(([o, a]) => o !== object && a.bodies.has(body))?.[0]
            if (other) { console.warn('CannonPhysicsPlugin.adoptColliders: the body is the plugin\'s already (a component\'s, an adopted body or another object\'s); skipped', other); continue }
            now.push(body)
        }
        if (!st) {
            if (!now.length) return
            st = {bodies: new Map()}
            this._adoptedColliders.set(object, st)
        }
        for (const [body, ext] of [...st.bodies]) {
            if (now.includes(body)) continue
            for (const sh of [...ext.infos.keys()]) this._dropExternalShape(ext, sh)
            st.bodies.delete(body)
        }
        for (const body of now) {
            let ext = st.bodies.get(body)
            if (!ext) st.bodies.set(body, ext = {contactEvents: false, hitEvents: false, hitThreshold: 0, infos: new Map()})
            setExternalOptions(ext, options)
            this._takeShapes(null, ext, body.shapes, object as IObject3D, body)
        }
        if (!st.bodies.size) this._adoptedColliders.delete(object)
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._pairs.settle()
        this._needsRedraw = true
    }

    /**
     * Gives back the static bodies adopted with {@link adoptColliders} for `object`: their shapes leave the plugin (their
     * touches end) and they stay in the world.
     */
    releaseColliders(object: Object3D) {
        const st = this._adoptedColliders.get(object)
        if (!st) return
        this._releaseColliders(object, st)
        this._pairs.settle()
    }

    private _releaseColliders(object: Object3D, st: AdoptedColliders) {
        this._adoptedColliders.delete(object)
        for (const ext of st.bodies.values()) for (const sh of [...ext.infos.keys()]) this._dropExternalShape(ext, sh)
        st.bodies.clear()
        this._debugDirty = true
        this._needsRedraw = true
    }

    /** A component body or character made on an adopted object takes it over: the adopted body is given back. */
    private _yieldAdopted(object: Object3D) {
        const r = this._adopted.get(object)
        if (!r) return
        console.warn('CannonPhysicsPlugin: a component body or character on an adopted object; the adopted body is released', object)
        this._release(r)
    }

    /**
     * Shapes a package brings for the body of `object`'s {@link PhysicsBodyComponent} (a vehicle's damage hull, rebuilt
     * as it dents), in place of the fallback shape a body without collider components gets from its meshes. The
     * component's body stays as it is (its controllers, joints, mass, damping, the contract methods) and its collider
     * components build as usual.
     *
     * Each time the component's cannon-es body is made (the play starts, a reset, a setting that remakes the body) the
     * plugin calls `provider.attach(body)`, after the component's own shapes and before the mass and the build events.
     * The shapes it returns take part as an adopted body's do: each one a collider for the events and queries, which
     * name `object` (its layer and mask its collision filter group and mask; a shape without `collisionResponse` is a
     * sensor); touch and hit events by `options` (a sensor's always); `colliderBuilt` for each (`component` null). A
     * rebuild of the component's shapes on the same body leaves them as they are. Before the body goes (removed, remade,
     * the play stopped) they leave the plugin and `provider.detach(body)` is called; a remade body's new shapes carry
     * the body's touches on (no body-level end and begin). After the provider changed its shapes itself:
     * {@link refreshColliders}.
     *
     * Mass: cannon-es has one mass per body: the component's (its `mass`, else its collider components' volume x
     * density) plus `provider.mass()`; 1 kg when both are 0.
     *
     * Kept while the object has no started body (set before the play, or on an object without a body component) and
     * used when the body is made; kept over the play's stop. `null`, or another provider, detaches the current one (its
     * shapes' touches end now, as {@link releaseBody}'s), builds the body's shapes again (the fallback may come back) and
     * attaches the new one; the same provider again takes the new options. Removing the plugin detaches and forgets all.
     * Not for a character (its collider is its own): ignored, warned.
     */
    setColliderProvider(object: Object3D, provider: CannonColliderProvider | null, options: ExternalColliderOptions = {}) {
        if (provider && EntityComponentPlugin.GetComponent(object as IObject3D, CharacterControllerComponent)) {
            console.warn('CannonPhysicsPlugin.setColliderProvider: a character\'s collider is its own; ignored', object)
            return
        }
        const set = this._providers.get(object)
        const r = this._byObject.get(object)
        if (provider && set?.provider === provider) {
            set.options = {...options}
            const s = r?.provided
            if (r && s) {
                setExternalOptions(s, options)
                this._takeShapes(r, s, s.shapes)
            }
            return
        }
        if (!provider && !set) return
        if (provider) this._providers.set(object, {provider, options: {...options}})
        else this._providers.delete(object)
        if (!r || !(r.owner instanceof PhysicsBodyComponent)) return
        this._detachProvider(r)
        // the fallback comes back without a provider, goes with one; the new provider is attached in the build
        this._buildColliders(r)
        this._pairs.settle()
        this._needsRedraw = true
    }

    /**
     * The provider of `object` changed its shapes on the body itself (a rebuilt hull): those gone leave the plugin
     * (their touches end after the next step unless a new shape carries them on: no body-level end and begin), the new
     * ones join (registered, and begun in the contacts they are in already), those kept keep their touches. The body's
     * mass (with `provider.mass()` now), inertia and bounds again. Nothing when the object has no started body with a
     * provider.
     */
    refreshColliders(object: Object3D) {
        const r = this._byObject.get(object), s = r?.provided
        if (!r || !s) return
        // what rested on it or under it wakes (cannon-es wakes nothing for a shape change): its bounds from before the
        // provider's change (not updated yet), and its new ones below
        this._pushWakeRegion(r.body.aabb)
        const now = this._providerShapes(r, s.provider.colliders())
        this._takeShapes(r, s, now)
        s.shapes = now
        const mass = r.body.mass
        this._applyMass(r)
        this._wakeAround(r.body)
        // as a change of the component's mass: its springs take the new mass
        if (r.body.mass !== mass) this._respringJointsOf(r.body)
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._pairs.settle()
        this._needsRedraw = true
    }

    /** Attaches the object's provider (if any) to its body component's body, just made or with a new provider. */
    private _attachProvider(r: BodyRecord) {
        const set = this._providers.get(r.object)
        if (!set || !(r.owner instanceof PhysicsBodyComponent)) return false
        const s: ProvidedState = {provider: set.provider, contactEvents: false, hitEvents: false, hitThreshold: 0, infos: new Map(), shapes: []}
        setExternalOptions(s, set.options)
        r.provided = s
        let shapes: readonly CANNON.Shape[] = []
        // guarded as the build listeners: a throw must not leave the body half made
        try {
            shapes = set.provider.attach(r.body) ?? []
        } catch (err) {
            this._diag.report('a collider provider\'s attach threw (the body has none of its shapes)', err)
        }
        s.shapes = this._providerShapes(r, shapes)
        this._takeShapes(r, s, s.shapes)
        return true
    }

    /**
     * Takes the provider's shapes off a body component's body (it goes, is remade, or the provider changed): they leave
     * the plugin first (with `replaced`, a remade body's new shapes carry their touches on), then `detach`.
     */
    private _detachProvider(r: BodyRecord, replaced = false) {
        const s = r.provided
        if (!s) return
        r.provided = null
        for (const sh of s.shapes) this._dropExternalShape(s, sh, replaced)
        try {
            s.provider.detach(r.body)
        } catch (err) {
            this._diag.report('a collider provider\'s detach threw', err)
        }
    }

    /** The provider's shapes on the record's body; one elsewhere is left out (warned): its events would name the wrong body. */
    private _providerShapes(r: BodyRecord, shapes: readonly CANNON.Shape[]) {
        const out: CANNON.Shape[] = []
        for (const s of shapes) {
            if (out.includes(s)) continue
            if (s.body === r.body) out.push(s)
            else this._diag.warnOnce('providerShape', 'CannonPhysicsPlugin: a collider provider gave a shape that is not on the body; left out', s)
        }
        return out
    }

    /** The mass a provider's shapes bring (kg; 0 without a provider, a `mass`, or a positive one). */
    private _providedMass(r: BodyRecord) {
        const p = r.provided?.provider
        if (!p?.mass) return 0
        let m = 0
        try {
            m = p.mass()
        } catch (err) {
            this._diag.report('a collider provider\'s mass threw (taken as 0)', err)
        }
        return m > 0 ? m : 0
    }

    /** An adopted body's type read from the body (the caller can change it); a component's as built. */
    private _typed(r: BodyRecord) {
        if (r.adopted) {
            const B = this.C!.Body
            r.type = r.body.type === B.STATIC ? 'static' : r.body.type === B.KINEMATIC ? 'kinematic' : 'dynamic'
        }
        return r
    }

    /** The record of an object's body (an adopted one with its type read again). */
    private _recordOf(object: Object3D) {
        const r = this._byObject.get(object)
        return r ? this._typed(r) : undefined
    }

    /**
     * Holds a contact cannon-es doesn't report but that holds: for a package that solves a contact itself and turns
     * the engine's off (a crush). Counted with the engine's shape pairs: a new pair begins (touch events by the
     * colliders' contact events, with the next step's events), and with `hit` a `hit` event when a collider has hit
     * events and the speed reaches its threshold; a pair touching already goes on. Each hold needs its
     * {@link releaseHeldContact}, or ends with its shape (removed, or rebuilt: hold the new one before the next step to keep
     * the touch). Both shapes must be the plugin's (a component's, an adopted body's or a provider's);
     * false for an unknown one or a sensor.
     */
    holdContact(shapeA: CANNON.Shape, shapeB: CANNON.Shape, hit?: {point: V3Like, normal: V3Like, speed: number}): boolean {
        const a = this._shapeInfo.get(shapeA), b = this._shapeInfo.get(shapeB)
        if (!a || !b || a === b || a.sensor || b.sensor) return false
        const pairs = this._pairs
        const known = !!pairs.get(pairs.pairId(a, b))
        const pair = pairs.hold(a, b)
        if (pair && !known && hit && (a.hitEvents && hit.speed >= a.hitThreshold || b.hitEvents && hit.speed >= b.hitThreshold)) {
            pairs.queue({type: 'hit', objectA: a.bodyObject, objectB: b.bodyObject, colliderA: a.object, colliderB: b.object,
                point: new Vector3(hit.point.x, hit.point.y, hit.point.z), normal: new Vector3(hit.normal.x, hit.normal.y, hit.normal.z), speed: hit.speed}, pair.id)
        }
        return true
    }

    /** Releases a {@link holdContact}: the pair ends (`touchEnd` with the next step's events) when neither the engine nor another hold keeps it. */
    releaseHeldContact(shapeA: CANNON.Shape, shapeB: CANNON.Shape) {
        const a = this._shapeInfo.get(shapeA), b = this._shapeInfo.get(shapeB)
        if (!a || !b) return
        const pair = this._pairs.get(this._pairs.pairId(a, b))
        if (pair) this._pairs.unhold(pair)
    }

    /** The cannon-es shapes of a collider component (several for a capsule), or an empty array. */
    shapesOf(component: PhysicsColliderComponent): readonly CANNON.Shape[] {
        const r = this._colliderRecord(component)
        return r?.colliders.get(component) ?? []
    }

    /** The cannon-es constraint of a joint component, or null (built before the next step). */
    constraintOf(component: PhysicsJointComponent): CANNON.Constraint | null {
        if (this._jointsDirty) this._buildJoints()
        return this._joints.get(component)?.joint?.constraint ?? null
    }

    physicsComponentStarted(c: APhysicsComponent) {
        if (c instanceof PhysicsBodyComponent) this._addBodyComponent(c)
        else if (c instanceof PhysicsColliderComponent) this._addColliderComponent(c)
        else if (c instanceof PhysicsJointComponent) {
            this._playStarts()
            this._comps.add(c)
            this._jointsDirty = true
        } else if (c instanceof CharacterControllerComponent) this._addCharacter(c)
        this._pairs.settle()
    }

    physicsComponentStopped(c: APhysicsComponent) {
        if (c instanceof PhysicsBodyComponent) this._removeBodyComponent(c)
        else if (c instanceof PhysicsColliderComponent) this._removeColliderComponent(c)
        else if (c instanceof PhysicsJointComponent) {
            this._comps.remove(c)
            this._removeJoint(c)
        } else if (c instanceof CharacterControllerComponent) this._removeCharacter(c)
        this._pairs.settle()
    }

    physicsComponentChanged(c: APhysicsComponent, key: string) {
        if (c instanceof PhysicsBodyComponent) this._refreshBody(c, key)
        else if (c instanceof PhysicsColliderComponent) {
            // a material, filter or event setting goes on the live shapes; a shape change rebuilds them (its touches carry
            // on when it still touches)
            if (!PhysicsColliderComponent.InPlaceKeys.includes(key) || !this._updateCollider(c, key)) this._refreshCollider(c)
        } else if (c instanceof PhysicsJointComponent) {
            if (!this._comps.has(c)) return
            // a motor or a limit keeps the joint's frames; a new target, type or frame A recomputes an automatic frame B
            this._removeJoint(c, !PhysicsJointComponent.FrameKeys.includes(key))
            this._jointsDirty = true
        } else if (c instanceof CharacterControllerComponent) this._refreshCharacter(c, key)
        this._pairs.settle()
        this._needsRedraw = true
    }

    reset() {
        if (!this._viewer) return
        this._teardown(true)
        this._comps.clear()
        this.clock.reset()
        for (const c of startedPhysicsComponents(this._viewer)) {
            if (c instanceof PhysicsJointComponent) c.broken = false // a reset replays the scene as it started
            this.physicsComponentStarted(c)
        }
        this._pairs.settle()
        this._needsRedraw = true
    }

    private _teardown(keepPoses: boolean) {
        for (const c of [...this._joints.keys()]) this._removeJoint(c)
        for (const c of [...this._characters.keys()]) this._dropCharacter(c)
        // newest first, so a rebuild adds them in the same order
        for (const r of [...this._records.values()].sort((a, b) => b.seq - a.seq)) this._removeRecord(r)
        this._poses.restoreAll(keepPoses, CannonPhysicsPlugin.PluginType)
        // the touches end with the scene (reported, as for any removed collider)
        this._pairs.settle()
        // what is left is the adopted bodies' and colliders' (their shape pairs among themselves, their maskless shapes,
        // their seeded contacts): kept, a reset leaves them (queued contacts of shapes gone are skipped)
        if (!this._adopted.size && !this._adoptedColliders.size) {
            this._pairs.clear()
            this._shapePairs.clear()
            this._shapeKeys.clear()
            this._held.clear()
            this._masklessShapes.clear()
            this._contactQueue.length = 0
        }
        this._infos.clear()
        this._reclaimMaterials()
        this._needsRedraw = true
    }

    private _playStarts() {
        if (this._comps.empty) this.clock.reset()
    }

    /** The record holding a collider component's shapes: its body's, or its own fixed one. */
    private _colliderRecord(c: PhysicsColliderComponent): BodyRecord | null {
        const own = this._records.get(c)
        if (own) return own
        const body = this._comps.bodyOf(c)
        const r = body ? this._records.get(body) : undefined
        return r && r.colliders.has(c) ? r : null
    }

    private _addBodyComponent(c: PhysicsBodyComponent) {
        if (this._comps.has(c)) return
        this._playStarts()
        this._comps.add(c)
        this._poses.save(c.object)
        if (this.world) this._createBody(c)
    }

    private _removeBodyComponent(c: PhysicsBodyComponent) {
        if (!this._comps.remove(c)) return
        const r = this._records.get(c)
        if (r) this._removeRecord(r)
        this._poses.restore(c.object, false, CannonPhysicsPlugin.PluginType)
        this._needsRedraw = true
    }

    private _refreshBody(c: PhysicsBodyComponent, key: string) {
        if (!this._comps.has(c) || !this.C) return
        const r = this._records.get(c)
        if (key === 'enabled') {
            if (c.enabled && !r) this._createBody(c)
            else if (!c.enabled && r) this._removeRecord(r)
            return
        }
        if (!r) return
        const b = r.body
        if (PhysicsBodyComponent.NextPlayKeys.includes(key)) return
        if (key === 'linearDamping') b.linearDamping = cannonDamping(c.linearDamping)
        else if (key === 'angularDamping') b.angularDamping = cannonDamping(c.angularDamping)
        else if (key === 'canSleep') {
            b.allowSleep = c.canSleep
            if (!c.canSleep) b.wakeUp()
        } else if (key === 'gravityScale') this._setGravityScale(r, c.gravityScale)
        else if (key === 'lockRotation') b.angularFactor.set(c.lockRotation[0] ? 0 : 1, c.lockRotation[1] ? 0 : 1, c.lockRotation[2] ? 0 : 1)
        else if (key === 'ccd') this._setCcd(r, c.ccd)
        else if (key === 'mass' && this._bodyType(c) === r.type) {
            r.mass = this._bodyMass(c)
            this._applyMass(r)
            if (r.type === 'dynamic') b.wakeUp()
            this._respringJointsOf(b)
        } else {
            // the type changed: rebuilt where it is, moving on as it was
            const lin = b.velocity.clone(), ang = b.angularVelocity.clone()
            const pos = this.originOf(b), rot = b.quaternion.clone()
            this._removeRecord(r, true)
            this._createBody(c, {pos, rot, lin, ang}, r.ownInfo)
        }
        this._needsRedraw = true
    }

    private _setCcd(r: BodyRecord, on: boolean) {
        if (on && r.type === 'dynamic') this._ccd.add(r)
        else this._ccd.delete(r)
    }

    /** CCD bodies (swept before each step). */
    private readonly _ccd = new Set<BodyRecord>()
    /** Each CCD body's bounding sphere as a query shape (its own object: the query shape cache keeps one per body). */
    private readonly _sweepShapes = new WeakMap<BodyRecord, {type: 'sphere', radius: number}>()
    private readonly _sweepOptions: PhysicsQueryOptions = {exclude: []}
    private readonly _sweepSeen = new Set<ColliderInfo>()
    private readonly _sweepPos = new Vector3()
    private readonly _sweepRot = new Quaternion()
    private readonly _sweepDir = new Vector3()
    /** The sweep's cast results, reused (no allocation per CCD body per step). */
    private readonly _sweepHit = createPhysicsShapeHit()
    private readonly _sweepShapeHit = createPhysicsShapeHit()

    /**
     * Continuous collision for a fast body (cannon-es has none): its bounding sphere is swept along its motion of the
     * coming step, and when it would hit something on the way it is moved to the hit (a little into the collider), so the
     * step's narrowphase finds a shallow contact there and the solver stops it, instead of finding it deep inside (a cannonball
     * at 38 m/s moves 0.3 m in a 120 Hz step: it ended embedded in a block, which did not move) or past a thin collider.
     * Motion clamping as in Bullet's CCD; only for a body that moves more than a quarter of its thinnest shape's width
     * along the motion in the step (a disc swept along its axis is as thick as the disc, not as wide as its radius).
     */
    private _sweep(r: BodyRecord, dt: number) {
        const b = r.body
        // a body that pushes nothing (collisionResponse off) gets no contact to stop it: nothing to sweep for
        if (b.sleepState === this.C!.Body.SLEEPING || !b.collisionResponse) return
        const radius = b.boundingRadius
        // the step's motion as cannon-es will integrate it: the velocity damped, then the forces applied for the step
        // (applyForce from fixedUpdate or beforeStep, gravity), then the position (a body at rest launched by a force this
        // step was not swept, and passed a wall in it)
        const g = this.world!.gravity, damp = Math.pow(1 - b.linearDamping, dt), im = b.invMass
        const dx = (b.velocity.x * damp + (b.force.x * im + g.x) * dt) * dt
        const dy = (b.velocity.y * damp + (b.force.y * im + g.y) * dt) * dt
        const dz = (b.velocity.z * damp + (b.force.z * im + g.z) * dt) * dt
        const len = Math.hypot(dx, dy, dz)
        if (!(radius > 0) || !(len > 0)) return
        // the thinnest shape's half width along the motion: one moving less than half of it can't pass anything in the
        // step (its start and end overlap), and the push into a hit below stays under it
        const dir = this._sweepDir.set(dx / len, dy / len, dz / len)
        let half = Infinity
        for (const s of b.shapes) {
            const info = this._shapeInfo.get(s)
            // its shapes that push (not sensors or ghosts): only those are stopped by a contact
            if (!info?.desc || info.sensor || !s.collisionResponse) continue
            const rot = this._sweepRot.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).multiply(info.desc.quaternion)
            half = Math.min(half, widthAlong(info.desc.shape, rot, dir) / 2)
        }
        if (len < half * 0.5) return
        let shape = this._sweepShapes.get(r)
        if (!shape) this._sweepShapes.set(r, shape = {type: 'sphere', radius})
        shape.radius = radius
        // not what the body can't collide with: itself, and the bodies joined to it with their collisions off (a joint's
        // collideConnected false, a NoCollisionConstraint): stopped at one of those, it got no contact there and its
        // remaining motion went on through a wall farther along the same step
        const exclude = this._sweepOptions.exclude as Object3D[]
        exclude.length = 0
        exclude.push(r.object)
        for (const c of this.world!.constraints) {
            if (c.collideConnected) continue
            const other = c.bodyA === b ? c.bodyB : c.bodyB === b ? c.bodyA : null
            const o = other?.shapes.length ? this._shapeInfo.get(other.shapes[0])?.bodyObject : null
            if (o && !exclude.includes(o)) exclude.push(o)
        }
        // only what the body collides with: its shapes' layers and masks against the other colliders', both ways (the
        // solver ignores the others, and a sweep stopped at one would move the body for nothing)
        let layer = 0, mask = 0
        for (const s of b.shapes) if (s.collisionResponse) { layer |= s.collisionFilterGroup; mask |= s.collisionFilterMask }
        this._sweepOptions.layer = layer & 0xffff
        this._sweepOptions.mask = mask & 0xffff
        const delta = {x: dx, y: dy, z: dz}
        // the bounding sphere first (one cast, most fast bodies hit nothing), then the body's own shapes: the sphere
        // touching something doesn't mean they do (a cube face on reaches 0.5, its sphere 0.87), and moved only to the
        // sphere's hit the body stayed apart, got no contact, and integrated the whole step through a thin wall. A sphere
        // that starts in a collider is no answer either: the body may still be apart from it (a cube face on, 0.3 from a
        // wall its sphere reaches into), so its shapes decide then too
        const hit = this.shapeCast(shape, b.position, _q1.identity(), delta, this._sweepOptions, this._sweepHit)
        if (!hit || !hit.startedInside && hit.fraction >= 1) return
        let fraction = Infinity
        const seen = this._sweepSeen
        seen.clear()
        for (const s of b.shapes) {
            const info = this._shapeInfo.get(s)
            if (!info?.desc || info.sensor || !s.collisionResponse || seen.has(info)) continue
            seen.add(info)
            const d = info.desc
            const rot = this._sweepRot.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)
            // its offset is in the object's frame, the body's position at the centre of mass (see originOf)
            const com = b.centerOfMassOffset
            const pos = this._sweepPos.copy(d.position).sub(_v3.set(com.x, com.y, com.z)).applyQuaternion(rot)
            pos.x += b.position.x; pos.y += b.position.y; pos.z += b.position.z
            rot.multiply(d.quaternion)
            // this shape's own filter (the union, for the sphere above, would stop it at what only another shape hits)
            this._sweepOptions.layer = s.collisionFilterGroup & 0xffff
            this._sweepOptions.mask = s.collisionFilterMask & 0xffff
            // past the colliders it starts in (left to the solver), the first it meets
            const h = this._cast(d.shape, pos, rot, delta, this._sweepOptions, this._sweepShapeHit, true)
            if (h && h.fraction < fraction) fraction = h.fraction
        }
        if (!(fraction < 1)) return
        // a little into it: cannon-es makes contacts only for overlapping shapes, and one just short of the collider would
        // get none and integrate through it. Less than half the thinnest shape's half width: still overlapping what it hit
        // (moved past a wall thinner than the push, a thin disc would be through it before the step)
        const k = Math.min(1, (fraction * len + Math.min(0.02 * radius, 0.5 * half)) / len)
        b.position.x += dx * k
        b.position.y += dy * k
        b.position.z += dz * k
        b.aabbNeedsUpdate = true
        // the step integrates the whole step's velocity on top: what it moves the body for the part of the step it took to
        // get here is taken back after it (see _unsweep), so the step moves it k of the way and then 1 - k at the velocity
        // the contact leaves (a fast body grazing a wall moved 1.8 times its speed along it)
        this._swept.set(r, k)
    }

    /** CCD bodies moved to their hit before this step, with the fraction of the step that took. */
    private readonly _swept = new Map<BodyRecord, number>()

    /** After the step: the part of its motion that repeats the CCD advance, taken back (motion clamping, as Bullet's CCD). */
    private _unsweep(dt: number) {
        for (const [r, k] of this._swept) {
            const b = r.body
            b.position.x -= b.velocity.x * dt * k
            b.position.y -= b.velocity.y * dt * k
            b.position.z -= b.velocity.z * dt * k
            b.aabbNeedsUpdate = true
        }
        this._swept.clear()
    }

    private _setGravityScale(r: BodyRecord, scale: number) {
        // a body asleep (in the air at scale 0) wakes to take the new one (the step skips sleeping bodies' scaled gravity)
        if (r.gravityScale !== scale && r.type === 'dynamic') r.body.wakeUp()
        r.gravityScale = scale
        if (scale !== 1 && r.type === 'dynamic') this._scaled.add(r)
        else this._scaled.delete(r)
    }

    private _bodyType(c: PhysicsBodyComponent): BodyType {
        return c.resolvedType()
    }

    private _bodyMass(c: PhysicsBodyComponent) {
        return c.resolvedMass()
    }

    private _newBody(type: BodyType, pos: V3Like, rot: Q4Like) {
        const C = this.C!
        const body = new C.Body({type: type === 'dynamic' ? C.Body.DYNAMIC : type === 'kinematic' ? C.Body.KINEMATIC : C.Body.STATIC, mass: type === 'dynamic' ? 1 : 0})
        body.position.set(pos.x, pos.y, pos.z)
        body.quaternion.set(rot.x, rot.y, rot.z, rot.w)
        body.previousPosition.copy(body.position)
        body.interpolatedPosition.copy(body.position)
        body.previousQuaternion.copy(body.quaternion)
        body.interpolatedQuaternion.copy(body.quaternion)
        // the colliders' filters decide (cannon checks the bodies' too)
        body.collisionFilterGroup = -1
        body.collisionFilterMask = -1
        const u = this.lengthUnitsPerMeter || 1
        body.sleepSpeedLimit = 0.1 * u
        return body
    }

    private _createBody(c: PhysicsBodyComponent, live?: {pos: V3Like, rot: Q4Like, lin: V3Like, ang: V3Like}, ownInfo?: ColliderInfo | null) {
        const w = this.world
        if (!w || this._records.has(c) || !c.enabled) return
        const o = c.object
        this._yieldAdopted(o)
        const type = this._bodyType(c)
        const pose = worldPose(o)
        const body = this._newBody(type, live?.pos ?? pose.position, live?.rot ?? pose.quaternion)
        body.linearDamping = cannonDamping(c.linearDamping)
        body.angularDamping = cannonDamping(c.angularDamping)
        body.allowSleep = c.canSleep && type === 'dynamic'
        if (c.lockRotation.some(Boolean)) body.angularFactor.set(c.lockRotation[0] ? 0 : 1, c.lockRotation[1] ? 0 : 1, c.lockRotation[2] ? 0 : 1)
        this._applyBodyOptions(body, this.bodyOptions?.(c))
        const r: BodyRecord = {
            owner: c, adopted: null, provided: null, object: o, body, type, mass: this._bodyMass(c), gravityScale: 1, colliders: new Map(), seq: ++this._seq,
            fallback: false, drive: null, binding: null, target: null, preLin: null, preAng: null, volumeMass: 0, ownInfo: ownInfo ?? null, chunks: null,
        }
        this._records.set(c, r)
        this._byObject.set(o, r)
        this._setGravityScale(r, c.gravityScale)
        this._setCcd(r, c.ccd)
        // what its colliders' stand-ins (fixed colliders until now) leave wakes, but not this body, made before them
        const regions = this._wakeRegions.length
        this._buildColliders(r, false)
        for (let k = regions; k < this._wakeRegions.length; k++) this._wakeRegions[k].after = Math.min(this._wakeRegions[k].after, body.id)
        w.addBody(body)
        if (type === 'dynamic') {
            const lv = live?.lin ?? {x: c.linearVelocity[0] ?? 0, y: c.linearVelocity[1] ?? 0, z: c.linearVelocity[2] ?? 0}
            const av = live?.ang ?? {x: c.angularVelocity[0] ?? 0, y: c.angularVelocity[1] ?? 0, z: c.angularVelocity[2] ?? 0}
            body.velocity.set(lv.x, lv.y, lv.z)
            body.angularVelocity.set(av.x, av.y, av.z)
            if (!live && c.startAsleep && c.canSleep) body.sleep()
        }
        if (type === 'kinematic') {
            r.drive = {from: pose.position.clone(), fromRot: pose.quaternion.clone(), to: pose.position.clone(), toRot: pose.quaternion.clone(), moving: false}
            this._driven.push(r)
            this._boundDirty = true
        } else this._bindRecord(r) // dynamic, and static (written again only under a moving parent)
        // the body as the plugin leaves it, in the world: a listener's tweaks are not undone by the plugin's own setup
        this._colliderBuiltEvents(r, true)
        if (this._records.get(c) === r) this.dispatchEvent({type: 'bodyBuilt', component: c, object: o, body})
        for (const above of this._boundsUsersFrom(o.parent)) this._buildColliders(above)
        this._jointsDirty = true
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._needsRedraw = true
    }

    /** The bodies whose fallback (a box around their meshes) changes when a body is added or removed below `object`. */
    private _boundsUsersFrom(object: Object3D | null) {
        const rebuild = new Set<BodyRecord>()
        for (let a = object; a; a = a.parent) {
            const comps = this._comps.collidersOn(a)
            if (comps && !(a as Object3D & {geometry?: BufferGeometry}).geometry?.isBufferGeometry) {
                for (const c of comps) {
                    const r = this._colliderRecord(c)
                    if (!r) continue
                    if (r.owner === c) { this._removeRecord(r); this._createFixedCollider(c) } else rebuild.add(r)
                }
            }
            const bc = EntityComponentPlugin.GetComponent(a as IObject3D, PhysicsBodyComponent) as PhysicsBodyComponent | null
            if (bc) {
                const r = this._records.get(bc)
                if (r?.fallback) rebuild.add(r)
                break
            }
        }
        return rebuild
    }

    /**
     * Removes a record's body, its shapes' infos and its binding (the pose is left to the caller). `replaced`: the body
     * is remade at once (its provider's new shapes carry the touches on, see setColliderProvider).
     */
    private _removeRecord(r: BodyRecord, replaced = false) {
        if (!r.owner || this._records.get(r.owner) !== r) return
        this._records.delete(r.owner)
        if (this._byObject.get(r.object) === r) this._byObject.delete(r.object)
        // a provider's shapes leave first, then the provider takes them off; the body goes after
        this._detachProvider(r, replaced)
        for (const shapes of r.colliders.values()) for (const s of shapes) this._unregisterShape(s)
        r.colliders.clear()
        this._unbindRecord(r)
        const di = this._driven.indexOf(r)
        if (di >= 0) { this._driven.splice(di, 1); this._boundDirty = true }
        this._targeted.delete(r)
        this._scaled.delete(r)
        this._ccd.delete(r)
        // its joints go with it (rebuilt when it comes back)
        for (const [jc, jr] of this._joints) if (jr.bodyA === r.body || jr.bodyB === r.body) this._removeJoint(jc, true)
        this._removeChunks(r)
        // what rested on it falls (cannon-es wakes nothing when a body goes)
        this._wakeAround(r.body)
        this.world?.removeBody(r.body)
        this._jointsDirty = true
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._needsRedraw = true
    }

    private _addColliderComponent(c: PhysicsColliderComponent) {
        if (this._comps.has(c)) return
        this._playStarts()
        this._comps.add(c)
        if (!this.world) return
        const body = this._comps.bodyOf(c)
        if (!body) this._createFixedCollider(c)
        else {
            const r = this._records.get(body)
            if (r) this._buildColliders(r)
        }
    }

    /** The scene is stopping: every component stops in this pass, so a body's colliders are not rebuilt for one that
     * stops before it (the body takes them out of the world as it stops). */
    private _sceneStopping() {
        return this._viewer?.getPlugin(EntityComponentPlugin)?.running === false
    }

    private _removeColliderComponent(c: PhysicsColliderComponent) {
        if (!this._comps.remove(c)) return
        const r = this._colliderRecord(c)
        if (r) {
            if (r.owner === c) this._removeRecord(r)
            else if (!this._sceneStopping()) this._buildColliders(r)
        }
        // its touches end now (not carried on: the collider is gone)
        const info = this._infos.get(c)
        if (info) {
            this._infos.delete(c)
            if (!info.live) this._pairs.endInfo(info)
        }
    }

    /**
     * Puts a material, filter or event setting on the live shapes (no rebuild: what it touches goes on touching). False
     * when it has no shapes now.
     */
    private _updateCollider(c: PhysicsColliderComponent, key: string) {
        const r = this._colliderRecord(c)
        const shapes = r?.colliders.get(c)
        const info = this._infos.get(c)
        if (!r || !shapes?.length || !info) return false
        if (key === 'friction' || key === 'restitution' || key === 'materialId') {
            // the material id chooses the contact materials too (see contactMaterial)
            const m = this._shapeMaterial(c, this.shapeOptions?.(c))
            for (const s of shapes) s.material = m
        } else if (key === 'filterLayer' || key === 'filterMask') {
            for (const s of shapes) {
                s.collisionFilterGroup = c.filterLayer
                s.collisionFilterMask = c.filterMask
                if (c.filterMask & 0xffff) this._masklessShapes.delete(s)
                else this._masklessShapes.add(s)
            }
            // what it touches is solved again, as on Rapier: a pair asleep (cannon-es drops the contacts of resting
            // bodies) is only checked once a body of it is awake, so a box asleep on a floor that stops colliding with it
            // hung in the air. The dynamic bodies whose bounds meet the collider's, with or without contact events (the
            // tracked pairs are only those that report)
            this._wakeOverlapping(shapes)
        }
        this._readInfo(info, c)
        if (key === 'density' && r.owner instanceof PhysicsBodyComponent) {
            let volumeMass = 0
            for (const [cc, ss] of r.colliders) {
                const i = ss[0] && this._shapeInfo.get(ss[0])
                if (i) volumeMass += i.volume * (cc ? cc.density : physicsColliderDefaults.density)
            }
            r.volumeMass = volumeMass
            this._applyMass(r)
            // a new mass wakes it, as on Rapier (what rests on it or under it is solved again); its springs keep their
            // hertz (their stiffness follows the mass), as for a change of the body's mass
            if (r.type === 'dynamic') r.body.wakeUp()
            this._respringJointsOf(r.body)
        }
        this._needsRedraw = true
        return true
    }

    private _refreshCollider(c: PhysicsColliderComponent) {
        if (!this._comps.has(c) || !this.world) return
        const r = this._colliderRecord(c)
        if (r && r.owner !== c) this._buildColliders(r)
        else {
            if (r) this._removeRecord(r)
            if (!this._comps.bodyOf(c)) {
                this._createFixedCollider(c)
                // the sleeping bodies its new shape meets (the old one's woke as it went)
                const now = this._records.get(c)
                if (now) this._wakeAround(now.body)
            }
        }
    }

    /** A collider without a body above it: a static body of its own at its object's pose. */
    private _createFixedCollider(c: PhysicsColliderComponent) {
        const w = this.world
        if (!w || this._records.has(c)) return
        const pose = worldPose(c.object)
        const body = this._newBody('static', pose.position, pose.quaternion)
        const r: BodyRecord = {
            owner: c, adopted: null, provided: null, object: c.object, body, type: 'static', mass: 0, gravityScale: 1, colliders: new Map(), seq: ++this._seq,
            fallback: false, drive: null, binding: null, target: null, preLin: null, preAng: null, volumeMass: 0, ownInfo: null, chunks: null,
        }
        const desc = shapeFromCollider(c, c.object, pose, false, isPhysicsBodyObject)
        const shapes = desc ? this._addShapes(r, desc, c, c.object, this.shapeOptions?.(c)) : []
        if (!shapes.length) {
            console.warn('PhysicsColliderComponent: no geometry to make a collider from', c.object)
            return
        }
        r.colliders.set(c, shapes)
        this._applyMass(r)
        this._records.set(c, r)
        w.addBody(body)
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._needsRedraw = true
        this.dispatchEvent({type: 'colliderBuilt', component: c, object: c.object, body, shapes})
    }

    private _materials = new Map<string, CANNON.Material>()
    /** The cache size past which the unused materials are reclaimed before the next step (see {@link _reclaimMaterials}). */
    private _materialsLimit = 16
    private _reclaimDue = false
    /**
     * A material per friction, restitution and material id, with a contact material for every pair (their values
     * averaged, then {@link contactMaterial}'s). The pairs grow with the square of the materials, so values no shape uses
     * any more (a friction animated or dragged in the editor) are reclaimed once the cache doubles.
     */
    private _material(friction: number, restitution: number, materialId = 0) {
        const key = friction + ',' + restitution + ',' + materialId
        let m = this._materials.get(key) as PluginMaterial | undefined
        if (m) return m
        const C = this.C!, w = this.world!
        // not here: the shapes of a body being built are not in the world yet, and would lose their material
        if (this._materials.size >= this._materialsLimit) this._reclaimDue = true
        // -1: the contact materials decide (cannon multiplies the materials' own values otherwise)
        m = new C.Material({friction: -1, restitution: -1}) as PluginMaterial
        m._f = friction
        m._r = restitution
        m._id = materialId
        this._materials.set(key, m)
        for (const other of this._materials.values()) w.addContactMaterial(new C.ContactMaterial(m, other, this._contactOptions(m, other as PluginMaterial)))
        return m
    }

    /** A pair's contact material values: the colliders' averaged, cannon-es's equation defaults, then {@link contactMaterial}'s. */
    private _contactOptions(a: PluginMaterial, b: PluginMaterial): CannonContactMaterialOptions {
        // cannon-es's ContactMaterial defaults for the equations (the world's default contact material has the same)
        const o: CannonContactMaterialOptions = {
            friction: (a._f + b._f) / 2, restitution: (a._r + b._r) / 2,
            contactEquationStiffness: 1e7, contactEquationRelaxation: 3, frictionEquationStiffness: 1e7, frictionEquationRelaxation: 3,
        }
        if (!this.contactMaterial) return o
        try {
            const x = this.contactMaterial(a._id, b._id, {...o})
            // only the known keys, and numbers: anything else would end in cannon-es's solver
            if (x) for (const k of Object.keys(o) as (keyof CannonContactMaterialOptions)[]) if (typeof x[k] === 'number') o[k] = x[k]!
        } catch (err) {
            // a contact material is made while a body is built: a throw must not leave it half made
            this._diag.report('contactMaterial threw (the pair keeps the defaults)', err)
        }
        return o
    }

    /** Puts {@link contactMaterial}'s values on the contact materials made so far (after it changed). */
    updateContactMaterials() {
        const w = this.world
        if (!w) return
        const ours = new Set(this._materials.values())
        for (const cm of w.contactmaterials) {
            const [a, b] = cm.materials as [PluginMaterial, PluginMaterial]
            if (ours.has(a) && ours.has(b)) Object.assign(cm, this._contactOptions(a, b))
        }
    }

    /** Removes the materials no shape in the world uses, and their contact materials. Between steps (all shapes in the world). */
    private _reclaimMaterials() {
        this._reclaimDue = false
        const w = this.world
        if (!w) return
        const used = new Set<CANNON.Material>()
        for (const b of w.bodies) for (const sh of b.shapes) if (sh.material) used.add(sh.material)
        const gone = new Set<CANNON.Material>()
        for (const [key, m] of this._materials) if (!used.has(m)) { this._materials.delete(key); gone.add(m) }
        if (gone.size) {
            for (const cm of [...w.contactmaterials]) {
                if (gone.has(cm.materials[0]) || gone.has(cm.materials[1])) w.removeContactMaterial(cm)
            }
        }
        this._materialsLimit = Math.max(16, this._materials.size * 2)
    }

    private _infoId = 0
    /** The info of each collider component, kept while it plays (over rebuilds of its shapes). */
    private readonly _infos = new Map<PhysicsColliderComponent, ColliderInfo>()

    private _readInfo(info: ColliderInfo, c: PhysicsColliderComponent | null) {
        info.contactEvents = !!c?.contactEvents
        info.hitEvents = !!c?.hitEvents
        info.hitThreshold = c?.hitThreshold ?? 0
        info.sensor = !!c?.sensor
        info.materialId = c?.materialId ?? 0
        info.layer = c?.filterLayer ?? 1
        info.mask = c?.filterMask ?? 0xffff
        this._pairs.updateHits(info)
    }

    /**
     * Adds the cannon shapes of a core shape to the record's body, with the collider's material, filter and sensor, under
     * its component's info (the same over rebuilds; a fallback's or character's on its record). The body's mass and
     * bounds are left to the caller ({@link _applyMass}, once for all its shapes: cannon-es's addShape updates them per
     * shape, which made a static triangle mesh of thousands of prisms quadratic to build).
     */
    /**
     * The material of a collider's shapes: from its friction, restitution and material id (a fallback's: physicsColliderDefaults, material id 0), the
     * options' friction and restitution winning.
     */
    private _shapeMaterial(c: PhysicsColliderComponent | null, options?: CannonColliderOptions) {
        return this._material(options?.friction ?? c?.friction ?? physicsColliderDefaults.friction, options?.restitution ?? c?.restitution ?? physicsColliderDefaults.restitution, c?.materialId ?? 0)
    }

    private _addShapes(r: BodyRecord, desc: PhysicsShapeDesc, c: PhysicsColliderComponent | null, object: IObject3D, options?: CannonColliderOptions): CANNON.Shape[] {
        const C = this.C!
        const u = this.lengthUnitsPerMeter || 1
        if (desc.shape.type === 'trimesh' && r.type === 'dynamic') this._diag.warnOnce('dynamicTrimesh', 'CannonPhysicsPlugin: a triangle mesh on a dynamic body is its convex hull on cannon-es')
        const parts = cannonShapes(C, desc, {dynamic: r.type === 'dynamic', trimeshThickness: 0.1 * u})
        if (!parts.length) return []
        let info = c ? this._infos.get(c) : r.ownInfo
        if (!info) {
            info = {
                live: 0, volume: 0, object, bodyObject: object, record: null, comp: c, ext: null, contactEvents: false, hitEvents: false,
                hitThreshold: 0, sensor: false, materialId: 0, layer: 1, mask: 0xffff, id: ++this._infoId, desc,
            }
            if (c) this._infos.set(c, info)
            else r.ownInfo = info
        }
        info.object = object
        this._pairs.rehome(info, r.owner instanceof PhysicsColliderComponent ? object : r.object)
        info.record = r.owner instanceof PhysicsColliderComponent ? null : r
        info.desc = desc
        info.volume = shapeVolume(desc.shape)
        info.live += parts.length
        this._readInfo(info, c)
        this._pairs.built(info)
        const material = this._shapeMaterial(c, options)
        const shapes: CANNON.Shape[] = []
        // a static triangle mesh's prisms on bodies of their own, in groups near each other: cannon-es tests every shape
        // pair of two bodies whose bounds meet, so thousands of prisms on one body cost each body near the mesh thousands
        // of tests a step (30 balls on 9,800 triangles: 28 ms a frame, 1.7 on 200); in groups, the broad phase keeps only
        // the groups under them
        const groups = r.type === 'static' && parts.length > CannonPhysicsPlugin.CHUNK_SHAPES ? chunkParts(parts, CannonPhysicsPlugin.CHUNK_SHAPES) : [parts]
        for (const group of groups) {
            if (groups.length > 1) {
                const chunk = this._newChunk(r)
                this._pushShapes(chunk, group, c, info, material, shapes, true, options)
                // a sleeping body its prisms meet wakes (a rebuilt mesh: the record's own body has no shapes to wake around)
                this._wakeAround(chunk)
            } else this._pushShapes(r.body, group, c, info, material, shapes, false, options)
        }
        return shapes
    }

    /** Static triangle meshes are split into bodies of at most this many prisms (see _addShapes). */
    static CHUNK_SHAPES = 64

    /** A static body at the record's pose, in the world, for a group of its prisms. */
    private _newChunk(r: BodyRecord) {
        const b = this._newBody('static', this.originOf(r.body, _v1), r.body.quaternion)
        ;(r.chunks ??= []).push(b)
        this.world!.addBody(b)
        // a joint on this mesh with collideConnected false: its NoCollisionConstraints follow the chunks (_syncNoCollide)
        this._jointsDirty = true
        return b
    }

    private _pushShapes(body: CANNON.Body, parts: CannonShapePart[], c: PhysicsColliderComponent | null, info: ColliderInfo, material: CANNON.Material, shapes: CANNON.Shape[], chunk: boolean, options?: CannonColliderOptions) {
        const C = this.C!
        for (const p of parts) {
            const s = p.shape
            s.material = material
            s.collisionFilterGroup = c?.filterLayer ?? 1
            s.collisionFilterMask = c?.filterMask ?? 0xffff
            // the constructor's option is ignored for false (cannon-es 0.20, and @threepipe/cannon-es 0.21)
            s.collisionResponse = options?.collisionResponse ?? !c?.sensor
            // cannon-es's Body.addShape without its per-shape mass and bounds update
            body.shapes.push(s)
            // in the body's frame (its origin at the centre of mass, see originOf)
            const com = body.centerOfMassOffset
            body.shapeOffsets.push(new C.Vec3(p.offset.x - com.x, p.offset.y - com.y, p.offset.z - com.z))
            body.shapeOrientations.push(new C.Quaternion(p.orientation.x, p.orientation.y, p.orientation.z, p.orientation.w))
            s.body = body
            this._shapeInfo.set(s, info)
            if (!(s.collisionFilterMask & 0xffff)) this._masklessShapes.add(s)
            shapes.push(s)
        }
        if (chunk) {
            // its bounds now (a record's own body gets them in _applyMass)
            body.updateMassProperties()
            body.updateBoundingRadius()
        }
        body.aabbNeedsUpdate = true
    }

    /**
     * Removes every shape of a body but a provider's (cannon-es's removeShape, without its per-shape updates; the caller
     * updates).
     */
    private _clearShapes(r: BodyRecord) {
        for (const shapes of r.colliders.values()) for (const s of shapes) this._unregisterShape(s)
        r.colliders.clear()
        const b = r.body
        const keep = r.provided?.shapes
        if (keep?.length) {
            // a provider's shapes stay on the body (see setColliderProvider), with their offsets and orientations
            for (let i = b.shapes.length - 1; i >= 0; i--) {
                if (keep.includes(b.shapes[i])) continue
                b.shapes[i].body = null
                b.shapes.splice(i, 1)
                b.shapeOffsets.splice(i, 1)
                b.shapeOrientations.splice(i, 1)
            }
        } else {
            for (const s of b.shapes) s.body = null
            b.shapes.length = 0
            b.shapeOffsets.length = 0
            b.shapeOrientations.length = 0
        }
        b.aabbNeedsUpdate = true
        this._removeChunks(r)
    }

    private _removeChunks(r: BodyRecord) {
        if (!r.chunks) return
        // the joints' NoCollisionConstraints with these chunks go with them (_syncNoCollide makes them again for new ones)
        for (const jr of this._joints.values()) if (jr.noCollide?.some(k => r.chunks!.includes(k.bodyA) || r.chunks!.includes(k.bodyB))) this._dropNoCollide(jr)
        this._jointsDirty = true
        for (const chunk of r.chunks) {
            // what rested on its prisms wakes (the record's own body has no shapes when it is chunked)
            this._wakeAround(chunk)
            for (const s of chunk.shapes) s.body = null
            this.world?.removeBody(chunk)
        }
        r.chunks = null
    }

    /**
     * A shape goes (removed or rebuilt): its shape pairs are let go without an end. When it was its collider's last, the
     * collider's touches wait: rebuilt, the next step carries on those it still has (and ends the others); removed,
     * they end in the tracker's `settle`. The bodies it touched wake, so the next step makes their contacts again.
     */
    private _unregisterShape(s: CANNON.Shape) {
        const info = this._shapeInfo.get(s)
        if (!info) return
        this._shapeInfo.delete(s)
        this._masklessShapes.delete(s)
        const keys = this._shapeKeys.get(s)
        if (keys) {
            this._shapeKeys.delete(s)
            for (const k of keys) {
                const sp = this._shapePairs.get(k)
                if (!sp) continue
                this._shapePairs.delete(k)
                this._held.delete(k)
                const other = sp.a === s ? sp.b : sp.a
                this._shapeKeys.get(other)?.delete(k)
                // the collider pair's last shape pair: a suspect
                const pair = this._pairs.get(sp.pairId)
                if (pair && this._pairs.releaseContact(pair)) {
                    for (const rr of [pair.a.record, pair.b.record]) if (rr && rr.type !== 'static') rr.body.wakeUp()
                }
            }
        }
        if (--info.live > 0) return
        info.live = 0
        this._pairs.emptied(info)
    }

    /**
     * (Re)creates a body's shapes: its collider components (on its object and below, down to another body), or a
     * fallback when there are none and no collider provider. A provider attaches to a body just made (or after it
     * changed, see setColliderProvider); on the same body its shapes stay as they are. `events`: send their
     * `colliderBuilt` now (a new body sends them once it is in the world, see _createBody).
     */
    private _buildColliders(r: BodyRecord, events = true) {
        if (!(r.owner instanceof PhysicsBodyComponent)) return
        const owner = r.owner
        const own = this._comps.ownColliders(owner)
        const previous = new Set<BodyRecord>()
        for (const c of own) {
            // collider components that were fixed colliders until this body came above them
            const fixed = this._records.get(c)
            if (fixed) { this._removeRecord(fixed); continue }
            // or on a body above until this body came between: that body is rebuilt without them
            if (r.colliders.has(c)) continue
            const info = this._infos.get(c)
            if (info?.record && info.record !== r && info.record.colliders.has(c)) previous.add(info.record)
        }
        // a body rebuilt (not one just made): it and what rests on it wake, before and after (its new bounds)
        const rebuilt = r.body.shapes.length > 0, mass = r.body.mass
        if (rebuilt) this._wakeAround(r.body)
        this._clearShapes(r)
        // the colliders' local transforms from the body's object, not from the body: while it moves, the objects are drawn
        // at the interpolated pose, up to a step behind the body, and that gap would be built into the shapes for good
        const frame = worldPose(r.object)
        const dynamic = r.type === 'dynamic'
        let volumeMass = 0
        for (const c of own) {
            const desc = shapeFromCollider(c, c.object, frame, dynamic, isPhysicsBodyObject)
            const shapes = desc ? this._addShapes(r, desc, c, c.object, this.shapeOptions?.(c)) : []
            if (!shapes.length) {
                console.warn('PhysicsColliderComponent: no geometry to make a collider from', c.object)
                continue
            }
            r.colliders.set(c, shapes)
            volumeMass += shapeVolume(desc!.shape) * c.density
        }
        r.fallback = !r.colliders.size && !this._providers.has(r.object)
        if (r.fallback) {
            const desc = shapeFromObject(r.object, {frame, dynamic, skip: isPhysicsBodyObject})
            const shapes = desc ? this._addShapes(r, desc, null, r.object, this.fallbackShapeOptions?.(owner)) : []
            if (shapes.length) {
                r.colliders.set(null, shapes)
                volumeMass += shapeVolume(desc!.shape)
            } else console.warn('PhysicsBodyComponent: no geometry to make a collider from', r.object)
        }
        r.volumeMass = volumeMass
        const attached = !r.provided && this._attachProvider(r)
        this._applyMass(r)
        if (rebuilt) {
            this._wakeAround(r.body)
            // its springs take the new mass (a collider resized, added or removed)
            if (r.body.mass !== mass) this._respringJointsOf(r.body)
        }
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._needsRedraw = true
        if (events) this._colliderBuiltEvents(r, attached)
        for (const other of previous) this._buildColliders(other)
    }

    /** `colliderBuilt` for each collider of a body just (re)built, and with `provided` each shape its provider just attached. */
    private _colliderBuiltEvents(r: BodyRecord, provided = false) {
        for (const [comp, shapes] of [...r.colliders]) {
            // a listener may have rebuilt or removed the body: only the shapes it still has
            if (r.colliders.get(comp) !== shapes) continue
            this.dispatchEvent({type: 'colliderBuilt', component: comp, object: comp?.object ?? r.object, body: r.body, shapes})
        }
        if (!provided || !r.provided) return
        for (const s of r.provided.shapes.slice()) {
            if (!r.provided?.shapes.includes(s)) continue
            this.dispatchEvent({type: 'colliderBuilt', component: null, object: r.object, body: r.body, shapes: [s]})
        }
    }

    /** cannon-es body settings from {@link bodyOptions} or {@link characterOptions}, on a body being built. */
    private _applyBodyOptions(b: CANNON.Body, o: CannonBodyOptions | undefined) {
        if (!o) return
        if (o.linearDamping !== undefined) b.linearDamping = o.linearDamping
        if (o.angularDamping !== undefined) b.angularDamping = o.angularDamping
        if (o.allowSleep !== undefined) b.allowSleep = o.allowSleep
        if (o.sleepSpeedLimit !== undefined) b.sleepSpeedLimit = o.sleepSpeedLimit
        if (o.sleepTimeLimit !== undefined) b.sleepTimeLimit = o.sleepTimeLimit
        if (o.linearFactor) b.linearFactor.set(o.linearFactor.x, o.linearFactor.y, o.linearFactor.z)
        if (o.angularFactor) b.angularFactor.set(o.angularFactor.x, o.angularFactor.y, o.angularFactor.z)
        // its inertia follows in the mass update after the shapes (cannon-es's updateMassProperties reads it)
        if (o.fixedRotation !== undefined) b.fixedRotation = o.fixedRotation
    }

    /**
     * The body's mass (given, or from its colliders' density and volume, plus a provider's), inertia and bounds, after
     * its shapes changed. A dynamic body's origin goes to its centre of mass (cannon-es turns a body about its origin;
     * Rapier about the centre of mass): `body.centerOfMassOffset` keeps the object's origin (see {@link originOf}), its
     * joints are rebuilt at the new pivots, its drawn pose moves with it. Only a body component's (an adopted body is
     * the caller's).
     */
    private _applyMass(r: BodyRecord) {
        const b = r.body
        if (r.type === 'dynamic') {
            const total = (r.mass > 0 ? r.mass : r.volumeMass) + this._providedMass(r)
            b.mass = total > 0 ? total : 1
        } else b.mass = 0
        b.updateMassProperties()
        // a character's body does not turn (its mover reads its origin); a fixed collider's or an adopted body is not here
        if (r.type === 'dynamic' && r.owner instanceof PhysicsBodyComponent) {
            const d = b.alignCenterOfMass()
            if (d.x !== 0 || d.y !== 0 || d.z !== 0) {
                // the drawn pose (interpolated from the body's) moves as the body's position did
                const bi = r.binding
                if (bi) bi.prevPos.add(_v3.set(d.x, d.y, d.z).applyQuaternion(bi.prevRot))
                this._jointsDirty = true
                this._comMoved.add(b)
            }
        }
        b.updateBoundingRadius()
        b.aabbNeedsUpdate = true
    }

    // ---------- characters ----------

    /**
     * Makes a character's body and mover: at its object's pose (a play starts), or moving on from the body it replaces
     * (`live`, after a change of its shape or mode).
     */
    private _addCharacter(c: CharacterControllerComponent, live?: {position: V3Like, quaternion: Q4Like, velocity: V3Like, ownInfo: ColliderInfo | null, mover: ICharacterMover | null}) {
        if (this._characters.has(c)) return
        this._playStarts()
        this._comps.add(c)
        if (!live) this._poses.save(c.object)
        const w = this.world
        if (!w) return
        const o = c.object
        this._yieldAdopted(o)
        const pose = live ?? worldPose(o)
        // the collider along `up` in the body's frame (the body has the object's rotation)
        const spec = characterBodySpec(c, pose.quaternion)
        const body = this._newBody(spec.type, pose.position, pose.quaternion)
        body.allowSleep = false
        body.linearDamping = 0
        body.angularDamping = 0
        if (spec.type === 'dynamic') body.angularFactor.set(0, 0, 0)
        const extra = this.characterOptions?.(c)
        this._applyBodyOptions(body, extra?.body)
        const r: BodyRecord = {
            owner: c, adopted: null, provided: null, object: o, body, type: spec.type, mass: spec.mass, gravityScale: 1, colliders: new Map(), seq: ++this._seq,
            fallback: false, drive: null, binding: null, target: null, preLin: null, preAng: null, volumeMass: 0, ownInfo: live?.ownInfo ?? null, chunks: null,
        }
        this._records.set(c, r)
        this._byObject.set(o, r)
        // slides along walls (the movers own the friction)
        const shapes = this._addShapes(r, spec.collider, null, o, {friction: 0, restitution: 0, ...extra?.shape})
        r.colliders.set(null, shapes)
        this._applyMass(r)
        this._setGravityScale(r, spec.gravityScale)
        w.addBody(body)
        if (live && spec.type === 'dynamic') body.velocity.set(live.velocity.x, live.velocity.y, live.velocity.z)
        this._bindRecord(r)
        const cr: CharacterRecord = {comp: c, record: r, mover: null}
        this._characters.set(c, cr)
        // cannon-es has no character controller: the core one, on this plugin's queries, filtered as its shapes collide
        let layer = 0, mask = 0
        for (const s of shapes) { layer |= s.collisionFilterGroup; mask |= s.collisionFilterMask }
        const mover = cr.mover = createCoreCharacter(this, c, {layer, mask})
        if (live) {
            if (live.mover) mover.carryOver?.(live.mover)
            mover.teleported(_vTeleport.set(live.position.x, live.position.y, live.position.z))
        }
        if (this._debugView) this._debugView.needsRebuild = true
        this._needsRedraw = true
        this.dispatchEvent({type: 'colliderBuilt', component: null, object: o, body, shapes})
        // (a listener of the shapes may have removed the character)
        if (this._records.get(c) === r) this.dispatchEvent({type: 'bodyBuilt', component: c, object: o, body})
    }

    /**
     * A character setting changed: its shape or mode makes the body and mover again, moving on from where the body is
     * at its velocity; the mass and gravity scale go on the live body; the movers read the others each step.
     */
    private _refreshCharacter(c: CharacterControllerComponent, key: string) {
        if (!this._comps.has(c)) return
        const cr = this._characters.get(c)
        if (!cr) return
        const r = cr.record, b = r.body
        if (CharacterControllerComponent.BodyKeys.includes(key)) {
            // a kinematic body's velocity is cleared after each step (it is moved to its targets): its world velocity is
            // the mover's read-out (its own and the ground's)
            const v = r.type === 'kinematic' ? c.velocity : b.velocity
            const live = {
                position: {x: b.position.x, y: b.position.y, z: b.position.z}, quaternion: {x: b.quaternion.x, y: b.quaternion.y, z: b.quaternion.z, w: b.quaternion.w},
                velocity: {x: v.x, y: v.y, z: v.z}, ownInfo: r.ownInfo, mover: cr.mover,
            }
            this._dropCharacter(c)
            this._addCharacter(c, live)
            return
        }
        if (r.type !== 'dynamic') return
        if (key === 'mass') {
            r.mass = Math.max(c.mass, 1e-3)
            this._applyMass(r)
        } else if (key === 'gravityScale') this._setGravityScale(r, c.gravityScale)
    }

    private _dropCharacter(c: CharacterControllerComponent) {
        const cr = this._characters.get(c)
        if (!cr) return
        cr.mover?.dispose()
        this._characters.delete(c)
        this._removeRecord(cr.record)
    }

    private _removeCharacter(c: CharacterControllerComponent) {
        this._dropCharacter(c)
        this._comps.remove(c)
        this._poses.restore(c.object, false, CannonPhysicsPlugin.PluginType)
        this._needsRedraw = true
    }

    // ---------- joints ----------

    private _worldBody: CANNON.Body | null = null

    /**
     * The joint's target object in the scene: `targetObject`, else `target` (a uuid or a name). Null when it names none
     * or one that is not in the scene (removed, or a name that never matched): see {@link _buildJoints}.
     */
    private _targetObject(c: PhysicsJointComponent): Object3D | null {
        const scene = this._viewer?.scene
        return scene ? c.findTarget(scene) : null
    }

    private _jointRecordOf(object: Object3D | null): BodyRecord | null {
        for (let o = object; o; o = o.parent) {
            const r = this._byObject.get(o)
            if (r) return r
        }
        return null
    }

    /**
     * The springs on a body whose mass changed: their stiffness and damping from the bodies' effective mass now (they
     * were set from it when made: four times the mass sagged four times as far at the same hertz). In place: a joint
     * made again would take its rest length from where the bodies are now.
     */
    private _respringJointsOf(body: CANNON.Body) {
        for (const [c, jr] of this._joints) {
            const spring = jr.joint?.spring
            if (!spring || jr.bodyA !== body && jr.bodyB !== body) continue
            const ma = spring.bodyA.type === this.C!.Body.DYNAMIC ? spring.bodyA.mass : 0
            const mb = spring.bodyB.type === this.C!.Body.DYNAMIC ? spring.bodyB.mass : 0
            const k = springCoefficients(c.springHertz, c.springDampingRatio, effectiveMass(ma, mb) || 1)
            spring.stiffness = k.stiffness
            spring.damping = k.damping
        }
    }

    private _removeJoint(c: PhysicsJointComponent, keepFrame = false) {
        const jr = this._joints.get(c)
        if (!jr) return
        if (jr.joint?.constraint) this.world?.removeConstraint(jr.joint.constraint)
        this._dropNoCollide(jr)
        // the bodies it held wake (cannon-es's removeConstraint wakes nothing: a ball asleep on a spring hung on after
        // the spring went), a spring's too (it has no constraint)
        if (jr.joint) {
            this._wakeDynamic(jr.bodyA)
            this._wakeDynamic(jr.bodyB)
        }
        jr.joint = null
        jr.bodyA = jr.bodyB = null
        this._breakable.delete(c)
        if (!keepFrame) this._joints.delete(c)
    }

    private _anchor() {
        const w = this.world!
        if (!this._worldBody || !w.bodies.includes(this._worldBody)) {
            this._worldBody = this._newBody('static', {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0, w: 1})
            w.addBody(this._worldBody)
        }
        return this._worldBody
    }

    private _buildJoints() {
        this._jointsDirty = false
        const w = this.world, C = this.C
        if (!w || !C || !this._classes) return
        const moved = new Set(this._comMoved)
        this._comMoved.clear()
        for (const c of this._comps.joints) {
            let jr = this._joints.get(c)
            if (!jr) this._joints.set(c, jr = {joint: null, bodyA: null, bodyB: null, frameB: null, resolved: false})
            if (c.broken) continue
            const ra = this._jointRecordOf(c.object)
            const target = this._targetObject(c)
            if (physicsJointTargetMissing(c, jr, target, this._diag.warnOnce, 'CannonPhysicsPlugin')) {
                if (jr.joint) this._removeJoint(c, true)
                continue
            }
            const rb = target ? this._jointRecordOf(target) : null
            if (!ra || target && !rb) continue
            const bodyB = rb?.body ?? this._anchor()
            // kept unless a body changed, or moved its origin to its centre of mass again (see _applyMass)
            if (jr.joint && jr.bodyA === ra.body && jr.bodyB === bodyB && !moved.has(ra.body) && !moved.has(bodyB)) { this._syncNoCollide(c, jr); continue }
            if (jr.joint?.constraint) w.removeConstraint(jr.joint.constraint)
            // the objects' poses from the bodies' simulated ones (their objects are drawn between the last two steps: from
            // those, a moving body was held behind where it is)
            const poseOf = (body: CANNON.Body) => ({position: this.originOf(body), quaternion: body.quaternion})
            const frames = physicsJointFrames(c, jr, poseOf(ra.body), rb ? poseOf(rb.body) : null)
            // the frames are in the objects' frames: the pivots in the bodies' (from their centres of mass)
            const atBody = (f: PhysicsJointFrame, body: CANNON.Body) => {
                const o = body.centerOfMassOffset
                return {position: f.position.clone().sub(_v1.set(o.x, o.y, o.z)), quaternion: f.quaternion}
            }
            const frameA = atBody(frames.frameA, ra.body), frameB = atBody(frames.frameB, bodyB)
            const mass = effectiveMass(ra.type === 'dynamic' ? ra.body.mass : 0, rb?.type === 'dynamic' ? rb.body.mass : 0)
            const joint = createCannonJoint(C, this._classes, c, ra.body, bodyB, frameA, frameB, mass, this._diag.warnOnce, this.jointMaxForce > 0 ? this.jointMaxForce : 1e6, jr)
            jr.joint = joint
            jr.bodyA = ra.body
            jr.bodyB = bodyB
            if (joint?.constraint) w.addConstraint(joint.constraint)
            if (joint?.constraint || joint?.spring) {
                ra.body.wakeUp()
                bodyB.wakeUp()
                if (c.breakForce > 0) this._breakable.set(c, jr)
            }
            this._syncNoCollide(c, jr)
            if (joint) this.dispatchEvent({type: 'jointBuilt', component: c, joint})
        }
    }

    /**
     * A joint with collideConnected false keeps its ends from colliding through its constraint (cannon-es skips the
     * contacts of a constraint's two bodies). An end that is a chunked static mesh has its shapes on chunk bodies, not on
     * the record's body the joint holds: each chunk gets a NoCollisionConstraint with the other end. Kept in step with
     * the joint and the chunks (a rebuilt mesh makes new chunks: _removeChunks and _newChunk mark the joints dirty).
     */
    private _syncNoCollide(c: PhysicsJointComponent, jr: JointRecord) {
        const want: [CANNON.Body, CANNON.Body][] = []
        if (jr.joint && !c.broken && !c.collideConnected && jr.bodyA && jr.bodyB) {
            for (const chunk of this._chunksOf(jr.bodyA)) want.push([chunk, jr.bodyB])
            for (const chunk of this._chunksOf(jr.bodyB)) want.push([jr.bodyA, chunk])
        }
        const have = jr.noCollide ?? []
        if (have.length === want.length && have.every((k, i) => k.bodyA === want[i][0] && k.bodyB === want[i][1])) return
        this._dropNoCollide(jr)
        if (!want.length || !this._classes) return
        jr.noCollide = want.map(([a, b]) => new this._classes!.NoCollisionConstraint(a, b))
        for (const k of jr.noCollide) this.world?.addConstraint(k)
    }

    private _dropNoCollide(jr: JointRecord) {
        if (!jr.noCollide) return
        for (const k of jr.noCollide) this.world?.removeConstraint(k)
        jr.noCollide = undefined
    }

    /** The chunk bodies of the record whose body is `body` (none when its shapes are on it). */
    private _chunksOf(body: CANNON.Body): readonly CANNON.Body[] {
        for (const r of this._records.values()) if (r.body === body) return r.chunks ?? []
        for (const r of this._adopted.values()) if (r.body === body) return r.chunks ?? []
        return []
    }

    /**
     * Joints whose equations (a spring: its force) pushed harder than their break force in the step are removed (until
     * the next play).
     */
    private _checkBreaks() {
        for (const [c, jr] of this._breakable) {
            const joint = jr.joint
            if (!joint) continue
            let max = joint.spring ? joint.springForce ?? 0 : 0
            if (!joint.spring && joint.constraint) for (const eq of joint.constraint.equations) max = Math.max(max, Math.abs(eq.multiplier))
            if (max > c.breakForce) {
                if (joint.constraint) this.world?.removeConstraint(joint.constraint)
                this._dropNoCollide(jr)
                jr.joint = null
                c.broken = true
                this._breakable.delete(c)
                // with the step's other events, after them
                this._pairs.queue({type: 'jointBreak', object: c.object as IObject3D, target: this._targetObject(c) as IObject3D | null, force: max}, '')
            }
        }
    }


    // ---------- events ----------

    /** The step's shape contact begins and ends; `seeded`: a contact an adopted shape was in already (see adoptBody). */
    private readonly _contactQueue: {a: CANNON.Shape | null, b: CANNON.Shape | null, begin: boolean, seeded?: boolean}[] = []
    private readonly _onBeginShapeContact = (e: {shapeA: CANNON.Shape | null, shapeB: CANNON.Shape | null}) => {
        this._contactQueue.push({a: e.shapeA, b: e.shapeB, begin: true})
    }
    private readonly _onEndShapeContact = (e: {shapeA: CANNON.Shape | null, shapeB: CANNON.Shape | null}) => {
        this._contactQueue.push({a: e.shapeA, b: e.shapeB, begin: false})
    }
    /**
     * Active collider pairs, suspects and the step's events (see PhysicsPairTracker). A collider pair counts its shape
     * pairs (a capsule is three shapes); a sensor pair keeps its sensor first (picked at its end from the colliders' flags,
     * a sensor turned solid while overlapping named the other collider as the sensor, and no body-level exit came).
     */
    private readonly _pairs = new PhysicsPairTracker<ColliderInfo>((e: PhysicsEvent) => {
        this.dispatchEvent(e)
        dispatchPhysicsEvent(e)
    }, {sensorFirst: true})
    /** Shape pairs in contact (by cannon shape ids), with their collider pair, see _processContacts. */
    private readonly _shapePairs = new Map<string, {a: CANNON.Shape, b: CANNON.Shape, pairId: string}>()
    /** The shape pair keys of each shape (a removed shape lets go of its pairs). */
    private readonly _shapeKeys = new Map<CANNON.Shape, Set<string>>()
    /**
     * Shape pairs whose contact cannon-es dropped when both bodies came to rest (a body asleep on a static one or on
     * another sleeping one): the touch goes on. Once a body of the pair is awake at the start of a step, that step either
     * makes the contact again (a begin, which carries the touch on) or not: then the touch ended (a sleeping box
     * teleported into the air, see {@link _checkHeld}).
     */
    private readonly _held = new Map<string, {a: CANNON.Shape, b: CANNON.Shape}>()
    /** Held pairs with an awake body at the start of the step (see _held). */
    private readonly _heldCheck: string[] = []

    private _wakeDynamic(b: CANNON.Body | null | undefined) {
        if (b && b.type === this.C!.Body.DYNAMIC) b.wakeUp()
    }

    /** Wakes the shapes' dynamic bodies and every dynamic body whose bounds meet theirs (a filter change, see _updateCollider). */
    private _wakeOverlapping(shapes: readonly CANNON.Shape[]) {
        const own = new Set<CANNON.Body>()
        for (const s of shapes) if (s.body) own.add(s.body)
        for (const b of own) this._wakeAround(b)
    }

    /** The bounds of bodies that changed or went since the last step: the sleeping bodies they meet wake before it. Each
     * with the first body id made after it (cannon-es's ids count up): a body made since (a collider's static stand-in
     * replaced by its body component, put to sleep by startAsleep) was not there to rest on what changed. */
    private readonly _wakeRegions: {box: CANNON.AABB, after: number}[] = []

    /**
     * Wakes a body (dynamic) and, before the next step, the sleeping dynamic bodies whose bounds meet its now: its shapes
     * change or it goes, and cannon-es wakes nothing then (a body asleep on it would hang where it rested). Called before a
     * change or a removal, and after a change (the new bounds). The bounds are kept and checked once before the step
     * (see _wakeSleepers): checked here, a reset or a stop that removes every body one by one cost the square of them.
     */
    private _wakeAround(b: CANNON.Body) {
        if (!this.world) return
        this._wakeDynamic(b)
        if (!b.shapes.length) return
        if (b.aabbNeedsUpdate) b.updateAABB()
        this._pushWakeRegion(b.aabb)
    }

    private _pushWakeRegion(box: CANNON.AABB) {
        this._wakeRegions.push({box: box.clone(), after: this.C!.Body.idCounter})
    }

    /** Before the step: the sleeping dynamic bodies that meet the bounds kept by _wakeAround wake (none asleep: nothing). */
    private _wakeSleepers() {
        const regions = this._wakeRegions, w = this.world, C = this.C!
        if (w) for (const o of w.bodies) {
            if (o.type !== C.Body.DYNAMIC || o.sleepState !== C.Body.SLEEPING) continue
            if (o.aabbNeedsUpdate) o.updateAABB()
            for (const a of regions) if (o.id < a.after && o.aabb.overlaps(a.box)) { o.wakeUp(); break }
        }
        regions.length = 0
    }

    private _resting(b: CANNON.Body | null | undefined) {
        return !b || b.sleepState === this.C!.Body.SLEEPING || b.type === this.C!.Body.STATIC
    }

    /** Before the step: the held pairs it decides (a body awake now, so its narrowphase sees the pair). */
    private _collectHeld() {
        const check = this._heldCheck
        check.length = 0
        for (const [k, h] of this._held) if (!this._resting(h.a.body) || !this._resting(h.b.body)) check.push(k)
    }

    /** After the step's contacts: the held pairs it checked and found no contact for ended. */
    private _checkHeld() {
        for (const k of this._heldCheck) {
            const h = this._held.get(k)
            if (!h) continue
            this._held.delete(k)
            this._shapeEnd(k)
        }
        this._heldCheck.length = 0
    }

    /** A shape pair stopped touching: its collider pair ends with its last shape pair. */
    private _shapeEnd(shapeKey: string) {
        const sp = this._shapePairs.get(shapeKey)
        if (!sp) return
        this._shapePairs.delete(shapeKey)
        this._shapeKeys.get(sp.a)?.delete(shapeKey)
        this._shapeKeys.get(sp.b)?.delete(shapeKey)
        const pair = this._pairs.get(sp.pairId)
        if (pair) this._pairs.removeContact(pair)
    }

    private _keyOf(s: CANNON.Shape, key: string) {
        let keys = this._shapeKeys.get(s)
        if (!keys) this._shapeKeys.set(s, keys = new Set())
        keys.add(key)
    }

    private _processContacts() {
        const q = this._contactQueue, pairs = this._pairs
        for (const {a: sa, b: sb, begin, seeded} of q) {
            const a = sa && this._shapeInfo.get(sa), b = sb && this._shapeInfo.get(sb)
            if (!a || !b || a === b) continue
            const shapeKey = sa!.id < sb!.id ? sa!.id + ':' + sb!.id : sb!.id + ':' + sa!.id
            if (!begin) {
                // cannon-es drops the contacts of a body that fell asleep on a static one or another sleeping one: the
                // touch goes on (as in Rapier), held until a body of the pair wakes (see _held)
                if (this._resting(sa!.body) && this._resting(sb!.body)) {
                    if (this._shapePairs.has(shapeKey)) this._held.set(shapeKey, {a: sa!, b: sb!})
                    continue
                }
                this._held.delete(shapeKey)
                this._shapeEnd(shapeKey)
                continue
            }
            // a held pair touching again (a woken body): it never stopped. (A seeded one again is another contact point
            // of the same shape pair, which says nothing of a woken body)
            if (this._shapePairs.has(shapeKey)) {
                if (!seeded) this._held.delete(shapeKey)
                continue
            }
            const id = pairs.pairId(a, b)
            const sensor = a.sensor || b.sensor
            let pair = pairs.get(id)
            if (pair && pair.sensor !== sensor) {
                // it became a sensor or stopped being one (rebuilt): the old pair ends, the new one begins
                pairs.end(pair)
                pair = undefined
            }
            // a contact an adopted shape was in, of two resting bodies: cannon-es has none for them (it skips their pair
            // until one wakes), so it is held
            const held = seeded && this._resting(sa!.body) && this._resting(sb!.body)
            if (pair) {
                // another shape pair of colliders already touching, or a rebuilt collider still touching: it goes on
                this._shapePairs.set(shapeKey, {a: sa!, b: sb!, pairId: id})
                this._keyOf(sa!, shapeKey)
                this._keyOf(sb!, shapeKey)
                if (held) this._held.set(shapeKey, {a: sa!, b: sb!})
                pairs.addContact(pair)
                continue
            }
            const begun = pairs.begin(a, b, sensor)
            if (!begun) continue
            this._shapePairs.set(shapeKey, {a: sa!, b: sb!, pairId: id})
            this._keyOf(sa!, shapeKey)
            this._keyOf(sb!, shapeKey)
            if (held) this._held.set(shapeKey, {a: sa!, b: sb!})
            // (a contact that was there before its shape was adopted is no impact)
            if (!sensor && !seeded && (a.hitEvents || b.hitEvents)) {
                const hit = this._hitEvent(sa!, sb!, a, b)
                if (hit) pairs.queue(hit, id)
            }
        }
        q.length = 0
        if (this._heldCheck.length) this._checkHeld()
        // pairs of rebuilt colliders that did not begin again in this step: they stopped touching
        pairs.endSuspects()
    }

    /** A hit: the mean point and normal of the pair's contacts in this step, the speed from before the step. */
    private _hitEvent(sa: CANNON.Shape, sb: CANNON.Shape, a: ColliderInfo, b: ColliderInfo): PhysicsHitEvent | null {
        const ba = sa.body, bb = sb.body
        if (!ba || !bb) return null
        const point = new Vector3(), normal = new Vector3()
        let n = 0
        for (const c of this.world!.contacts) {
            const flip = c.bi === bb && c.bj === ba
            if (!flip && !(c.bi === ba && c.bj === bb)) continue
            const ss = c.si.body === ba ? c.si : c.sj.body === ba ? c.sj : null
            const so = c.si.body === bb ? c.si : c.sj.body === bb ? c.sj : null
            if (ss !== sa || so !== sb) continue
            point.x += c.bi.position.x + c.ri.x; point.y += c.bi.position.y + c.ri.y; point.z += c.bi.position.z + c.ri.z
            // ni points from bi to bj: from A to B unless flipped
            if (flip) normal.x -= c.ni.x, normal.y -= c.ni.y, normal.z -= c.ni.z
            else normal.x += c.ni.x, normal.y += c.ni.y, normal.z += c.ni.z
            n++
        }
        if (!n) return null
        point.divideScalar(n)
        normal.normalize()
        const va = this._preVelocityAt(a.record, point, _v1)
        const vb = this._preVelocityAt(b.record, point, _v2)
        const speed = -vb.sub(va).dot(normal)
        if (!(a.hitEvents && speed >= a.hitThreshold || b.hitEvents && speed >= b.hitThreshold)) return null
        return {type: 'hit', objectA: a.bodyObject, objectB: b.bodyObject, colliderA: a.object, colliderB: b.object, point, normal, speed}
    }

    private _preVelocityAt(r: BodyRecord | null, point: Vector3, target: Vector3) {
        target.set(0, 0, 0)
        if (!r || !r.preLin) return target
        const arm = _v3.set(point.x - r.body.position.x, point.y - r.body.position.y, point.z - r.body.position.z)
        return target.crossVectors(r.preAng!, arm).add(r.preLin)
    }


    /**
     * The frame failed outside any listener (the engine or this plugin): the simulation stops (`running` false: a broken
     * world doesn't go on as if running) and an `error` event says why. Set `running` to try again.
     */
    private _failed(err: unknown) {
        this._diag.report('the physics frame failed; stopped (set running to go on)', err)
        this.running = false
        this.dispatchEvent({type: 'error', error: err})
    }

    // ---------- guarded listeners ----------

    /** Listeners of the physics events ({@link physicsEventTypes}) are called guarded: one that throws is reported once
     * per distinct error and doesn't stop the others, the events or the simulation (as DOM events). */
    addEventListener<T extends Extract<keyof CannonPhysicsPluginEventMap, string>>(type: T, listener: EventListener<CannonPhysicsPluginEventMap[T], T, this>): void {
        super.addEventListener(type, this._diag.wrap(type, listener))
    }

    removeEventListener<T extends Extract<keyof CannonPhysicsPluginEventMap, string>>(type: T, listener: EventListener<CannonPhysicsPluginEventMap[T], T, this>): void {
        super.removeEventListener(type, this._diag.added(type, listener))
    }

    hasEventListener<T extends Extract<keyof CannonPhysicsPluginEventMap, string>>(type: T, listener: EventListener<CannonPhysicsPluginEventMap[T], T, this>): boolean {
        return super.hasEventListener(type, this._diag.added(type, listener))
    }


    // ---------- bodies (IPhysicsPlugin) ----------

    hasBody(object: Object3D) { return this._byObject.has(object) }

    getVelocity(object: Object3D, linear?: Vector3, angular?: Vector3) {
        const r = this._recordOf(object)
        if (!r) return false
        linear?.set(r.body.velocity.x, r.body.velocity.y, r.body.velocity.z)
        angular?.set(r.body.angularVelocity.x, r.body.angularVelocity.y, r.body.angularVelocity.z)
        return true
    }

    getPose(object: Object3D, position?: Vector3, quaternion?: Quaternion) {
        const r = this._recordOf(object)
        if (!r) return false
        const b = r.body
        if (position) this.originOf(b, position)
        quaternion?.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)
        return true
    }

    setVelocity(object: Object3D, linear?: V3Like | null, angular?: V3Like | null) {
        const r = this._recordOf(object)
        if (!r || r.type === 'static') return
        if (linear) r.body.velocity.set(linear.x, linear.y, linear.z)
        if (angular) r.body.angularVelocity.set(angular.x, angular.y, angular.z)
        r.body.wakeUp()
    }

    private readonly _rel = (r: BodyRecord, atPoint?: V3Like) => {
        const C = this.C!
        return atPoint ? new C.Vec3(atPoint.x - r.body.position.x, atPoint.y - r.body.position.y, atPoint.z - r.body.position.z) : undefined
    }

    applyImpulse(object: Object3D, impulse: V3Like, atPoint?: V3Like) {
        const r = this._recordOf(object)
        if (!r || r.type !== 'dynamic') return
        r.body.applyImpulse(new this.C!.Vec3(impulse.x, impulse.y, impulse.z), this._rel(r, atPoint))
    }

    applyForce(object: Object3D, force: V3Like, atPoint?: V3Like) {
        const r = this._recordOf(object)
        if (!r || r.type !== 'dynamic') return
        // cannon-es clears the forces after each step: for the next step only
        r.body.applyForce(new this.C!.Vec3(force.x, force.y, force.z), this._rel(r, atPoint))
    }

    setKinematicTarget(object: Object3D, position: V3Like, quaternion?: Q4Like) {
        const r = this._recordOf(object)
        if (!r || r.type !== 'kinematic') return
        if (r.drive) {
            setObjectWorldPose(object, position, quaternion)
            // from a step's hooks: the body goes there in this step. The frame's drive was read from the object before
            // its steps: it would take the body to where the object was, a frame behind
            if (this._stepHooks.inHooks) {
                const d = r.drive
                worldPose(object, d.to, d.toRot, _s)
                d.from.copy(d.to)
                d.fromRot.copy(d.toRot)
                d.moving = true
            }
            return
        }
        if (!r.target) r.target = {position: new Vector3(), quaternion: null}
        r.target.position.set(position.x, position.y, position.z)
        r.target.quaternion = quaternion ? (r.target.quaternion ?? new Quaternion()).set(quaternion.x, quaternion.y, quaternion.z, quaternion.w) : null
        this._targeted.add(r)
    }

    setPose(object: Object3D, position: V3Like, quaternion?: Q4Like) {
        const r = this._recordOf(object)
        if (!r) return
        if (r.drive) {
            setObjectWorldPose(object, position, quaternion)
            r.drive.from.set(position.x, position.y, position.z)
            r.drive.to.copy(r.drive.from)
            if (quaternion) { r.drive.fromRot.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w); r.drive.toRot.copy(r.drive.fromRot) }
        }
        // a kinematic target set before it is dropped (as Rapier resets its next kinematic pose): the next step would
        // move the body from here back to it
        if (r.target) {
            r.target = null
            this._targeted.delete(r)
            r.body.velocity.setZero()
            r.body.angularVelocity.setZero()
        }
        // what rested on it where it was, and what it lands in, wake (cannon-es wakes nothing: a box asleep on a static
        // platform moved away hung in the air)
        this._wakeAround(r.body)
        if (quaternion) r.body.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w)
        // the object's origin there: the body's position is its centre of mass (see originOf)
        this._toBody(r.body, position, r.body.quaternion, r.body.position)
        r.body.previousPosition.copy(r.body.position)
        r.body.aabbNeedsUpdate = true
        r.body.wakeUp()
        this._wakeAround(r.body)
        if (r.chunks) for (const chunk of r.chunks) {
            // its prisms' old place and new one wake what they meet, as the body's own shapes above
            this._wakeAround(chunk)
            chunk.position.set(position.x, position.y, position.z)
            chunk.previousPosition.copy(chunk.position)
            chunk.quaternion.copy(r.body.quaternion)
            chunk.aabbNeedsUpdate = true
            this._wakeAround(chunk)
        }
        // a fixed collider's own static body has neither a drive nor a binding: its object goes there too (an adopted
        // body's object only when it follows the body)
        if (!r.drive && !r.binding && r.owner) {
            setObjectWorldPose(r.object, position, quaternion)
            this._needsRedraw = true
        }
        // a character's mover keeps its own position: it carries on from here, else its next step moves the body back
        for (const cr of this._characters.values()) if (cr.record === r) cr.mover?.teleported(_vTeleport.set(position.x, position.y, position.z))
        this._snap(r)
    }

    wake(object: Object3D) { this._recordOf(object)?.body.wakeUp() }
    sleep(object: Object3D) {
        const r = this._recordOf(object)
        if (r?.type === 'dynamic') r.body.sleep()
    }
    isSleeping(object: Object3D) {
        const r = this._recordOf(object)
        return !!r && r.body.sleepState === this.C!.Body.SLEEPING
    }
    getMass(object: Object3D) {
        const r = this._recordOf(object)
        return r && r.type === 'dynamic' ? r.body.mass : 0
    }

    // ---------- queries (IPhysicsPlugin) ----------

    private _passes(info: ColliderInfo | undefined, options?: PhysicsQueryOptions) {
        if (!info) return false
        if (!options) return !info.sensor
        if (info.sensor && !options.includeSensors) return false
        if (!(info.layer & (options.mask ?? 0xffff))) return false
        if (options.layer !== undefined && !(info.mask & options.layer)) return false
        if (options.exclude?.length && (options.exclude.includes(info.object) || options.exclude.includes(info.bodyObject))) return false
        if (options.predicate && !options.predicate(info.object)) return false
        return true
    }

    private _hitOf<T extends PhysicsRayHit = PhysicsRayHit>(info: ColliderInfo, point: V3Like, normal: V3Like, distance: number, out?: T): T {
        const velocity = this._hitVel.set(0, 0, 0)
        const r = info.record
        if (r && r.type !== 'static') {
            const v = r.body.getVelocityAtWorldPoint(new this.C!.Vec3(point.x, point.y, point.z), new this.C!.Vec3())
            velocity.set(v.x, v.y, v.z)
        }
        return writePhysicsRayHit(out, info.bodyObject, info.object, point, normal, distance, info.materialId, velocity)
    }

    private readonly _hitVel = new Vector3()

    private readonly _rayFirst = new Map<CANNON.Shape, {distance: number, back: boolean, info: ColliderInfo, point: V3Like, normal: V3Like}>()

    private _rayBox: CANNON.AABB | null = null
    private readonly _rayCands: CANNON.Body[] = []
    /** The shapes whose bounds hold the ray's origin (only these can be exited past `maxDistance`). */
    private readonly _rayInside = new Set<CANNON.Shape>()
    private readonly _rayShapeBox = {lo: null as CANNON.Vec3 | null, hi: null as CANNON.Vec3 | null, pos: null as CANNON.Vec3 | null, rot: null as CANNON.Quaternion | null}

    /** How far a ray goes: `maxDistance`, or through the far side of each collider shape whose bounds hold the origin. */
    private _rayLength(origin: CANNON.Vec3, maxDistance: number) {
        const w = this.world!, C = this.C!
        const box = this._rayBox ??= new C.AABB()
        box.lowerBound.copy(origin)
        box.upperBound.copy(origin)
        const cands = this._rayCands
        cands.length = 0
        this._rayInside.clear()
        w.broadphase.aabbQuery(w, box, cands)
        if (!cands.length) return maxDistance
        const t = this._rayShapeBox
        const lo = t.lo ??= new C.Vec3(), hi = t.hi ??= new C.Vec3(), pos = t.pos ??= new C.Vec3(), rot = t.rot ??= new C.Quaternion()
        let length = maxDistance
        for (const b of cands) {
            for (let i = 0; i < b.shapes.length; i++) {
                const s = b.shapes[i]
                if (!this._shapeInfo.has(s) || !Number.isFinite(s.boundingSphereRadius)) continue
                b.quaternion.vmult(b.shapeOffsets[i], pos)
                pos.vadd(b.position, pos)
                b.quaternion.mult(b.shapeOrientations[i], rot)
                s.calculateWorldAABB(pos, rot, lo, hi)
                if (origin.x < lo.x || origin.y < lo.y || origin.z < lo.z || origin.x > hi.x || origin.y > hi.y || origin.z > hi.z) continue
                this._rayInside.add(s)
                // past the shape's far side from anywhere inside it (and a little)
                length = Math.max(length, origin.distanceTo(pos) + s.boundingSphereRadius * 1.01 + 1e-3)
            }
        }
        cands.length = 0
        return length
    }

    /**
     * The hits along a ray, one per collider (the nearest). A ray from inside a collider hits it at distance 0 (the
     * contract's, as Rapier's solid rays): cannon-es reports the faces it crosses, and a shape whose first face crossed
     * faces away from the ray (its exit) has the origin inside. cannon-es reports only the faces within the segment (a
     * short ray from a sphere's centre crosses none), so the ray goes on through every shape whose bounds hold the origin,
     * and the crossings past `maxDistance` count only as such exits.
     */
    private _rayHits(origin: V3Like, direction: V3Like, maxDistance: number, options: PhysicsQueryOptions | undefined, all: boolean): PhysicsRayHit[] {
        const w = this.world, C = this.C
        const out: PhysicsRayHit[] = []
        if (!w || !C) return out
        const dir = _v1.set(direction.x, direction.y, direction.z).normalize()
        const from = new C.Vec3(origin.x, origin.y, origin.z)
        const length = this._rayLength(from, maxDistance)
        const to = new C.Vec3(origin.x + dir.x * length, origin.y + dir.y * length, origin.z + dir.z * length)
        const first = this._rayFirst
        first.clear()
        // every shape reaches the callback: _passes skips sensors by the collider's sensor flag (a ghost collider,
        // shapeOptions' collisionResponse: false, is not a sensor and stays hittable)
        w.raycastAll(from, to, {skipBackfaces: false, checkCollisionResponse: false, collisionFilterMask: -1, collisionFilterGroup: -1}, res => {
            const info = res.shape ? this._shapeInfo.get(res.shape) : undefined
            if (!info || !this._passes(info, options)) return
            const f = first.get(res.shape!)
            if (f && f.distance <= res.distance) return
            const n = res.hitNormalWorld
            first.set(res.shape!, {
                distance: res.distance, back: n.x * dir.x + n.y * dir.y + n.z * dir.z > 0, info,
                point: {x: res.hitPointWorld.x, y: res.hitPointWorld.y, z: res.hitPointWorld.z}, normal: {x: n.x, y: n.y, z: n.z},
            })
        })
        const inside = _v2.set(-dir.x, -dir.y, -dir.z)
        for (const [shape, f] of first) {
            if (f.distance > maxDistance && !(f.back && this._rayInside.has(shape))) continue
            if (f.back) out.push(this._hitOf(f.info, origin, inside, 0))
            else out.push(this._hitOf(f.info, f.point, f.normal, f.distance))
        }
        first.clear()
        this._rayInside.clear()
        out.sort((a, b) => a.distance - b.distance)
        // one hit per collider (a capsule is several shapes), the nearest
        for (let i = out.length - 1; i > 0; i--) for (let k = 0; k < i; k++) if (out[k].collider === out[i].collider) { out.splice(i, 1); break }
        if (!all && out.length > 1) out.length = 1
        return out
    }

    raycast(origin: V3Like, direction: V3Like, maxDistance: number, options?: PhysicsQueryOptions, out?: PhysicsRayHit): PhysicsRayHit | null {
        const h = this._rayHits(origin, direction, maxDistance, options, false)[0]
        if (!h) return null
        // cannon-es's ray allocates as it goes: `out` spares only the result
        return out ? writePhysicsRayHit(out, h.object, h.collider, h.point, h.normal, h.distance, h.materialId, h.velocity) : h
    }

    raycastAll(origin: V3Like, direction: V3Like, maxDistance: number, options?: PhysicsQueryOptions): PhysicsRayHit[] {
        return this._rayHits(origin, direction, maxDistance, options, true)
    }

    /** The query body: the query shape's parts on a body outside the world, for cannon-es's narrowphase. */
    private _query: CANNON.Body | null = null
    /**
     * The cannon parts of each query description, by its sizes and the margin it was grown by (a character's capsule
     * is cast with none and overlapped with its skin: both stay cached), and the margin each could apply.
     */
    private readonly _queryParts = new PhysicsShapeCache<{parts: CannonShapePart[], margin: number}>(4)
    private _partsMargin = 0
    private readonly _makeParts = (shape: PhysicsShape) => {
        const C = this.C!
        const grown = inflateShape(shape, this._partsMargin)
        const s = grown.shape
        const parts = s.type === 'capsule' ? capsuleSpheres(C, s.radius, s.halfHeight) : cannonShapes(C, {shape: s, position: new Vector3(), quaternion: new Quaternion()}, {dynamic: true})
        return parts.length ? {parts, margin: grown.margin} : null
    }
    private readonly _qCandidates: CANNON.Body[] = []
    private readonly _qP1: CANNON.Body[] = []
    private readonly _qP2: CANNON.Body[] = []
    private readonly _qResult: CANNON.ContactEquation[] = []
    private readonly _qPool: CANNON.ContactEquation[] = []
    private readonly _qFriction: CANNON.FrictionEquation[] = []
    private readonly _qFrictionPool: CANNON.FrictionEquation[] = []

    /** Puts the query shape (grown by `margin`) on the query body at the pose; returns the margin applied (see inflateShape). */
    private _setQuery(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, mask: number, margin = 0) {
        const C = this.C!, q = this._query!
        this._partsMargin = margin
        const entry = this._queryParts.get(shape, this._makeParts, margin)
        if (!entry) return -1
        const parts = entry.parts
        if (q.shapes.length !== parts.length || q.shapes[0] !== parts[0].shape) {
            q.shapes.length = 0
            q.shapeOffsets.length = 0
            q.shapeOrientations.length = 0
            for (const p of parts) {
                q.shapes.push(p.shape)
                q.shapeOffsets.push(new C.Vec3(p.offset.x, p.offset.y, p.offset.z))
                q.shapeOrientations.push(new C.Quaternion(p.orientation.x, p.orientation.y, p.orientation.z, p.orientation.w))
            }
            q.updateBoundingRadius()
        }
        for (const p of parts) {
            p.shape.collisionFilterGroup = 0xffff
            p.shape.collisionFilterMask = mask
        }
        q.position.set(position.x, position.y, position.z)
        q.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w)
        q.aabbNeedsUpdate = true
        q.updateAABB()
        return entry.margin
    }

    /**
     * Shapes whose mask has no layer (they collide with nothing): cannon-es's narrowphase checks both shapes' filters,
     * so a query would never touch them, while without a query `layer` the contract leaves the colliders' masks
     * unchecked (_passes filters the rest). Their masks open for the query's narrowphase (see _contacts).
     */
    private readonly _masklessShapes = new Set<CANNON.Shape>()

    /** The contacts of the query body with the candidates (cannon-es's narrowphase), as planes. */
    private _contacts(candidates: readonly CANNON.Body[], options: PhysicsOverlapOptions | undefined, margin: number, out: PhysicsContactPlane[]) {
        const w = this.world!, q = this._query!
        const p1 = this._qP1, p2 = this._qP2
        p1.length = p2.length = 0
        for (const b of candidates) { p1.push(q); p2.push(b) }
        const result = this._qResult
        const open = this._masklessShapes.size > 0 && options?.layer === undefined
        if (open) for (const s of this._masklessShapes) s.collisionFilterMask = 0xffff
        try {
            w.narrowphase.getContacts(p1, p2, w, result, this._qPool, this._qFriction, this._qFrictionPool)
        } finally {
            if (open) for (const s of this._masklessShapes) s.collisionFilterMask = this._shapeInfo.get(s)?.mask ?? 0
        }
        for (const c of result) {
            const queryIsI = c.bi === q
            const other = queryIsI ? c.bj : c.bi
            const shape = c.si.body === other ? c.si : c.sj.body === other ? c.sj : null
            const info = shape ? this._shapeInfo.get(shape) : undefined
            if (!info || !this._passes(info, options)) continue
            // g = ni . (xj + rj - xi - ri), below 0 when overlapping
            const g = c.ni.x * (c.bj.position.x + c.rj.x - c.bi.position.x - c.ri.x) +
                c.ni.y * (c.bj.position.y + c.rj.y - c.bi.position.y - c.ri.y) +
                c.ni.z * (c.bj.position.z + c.rj.z - c.bi.position.z - c.ri.z)
            const s = queryIsI ? -1 : 1
            const pt = queryIsI ? {x: c.bj.position.x + c.rj.x, y: c.bj.position.y + c.rj.y, z: c.bj.position.z + c.rj.z} : {x: c.bi.position.x + c.ri.x, y: c.bi.position.y + c.ri.y, z: c.bi.position.z + c.ri.z}
            const plane: PhysicsContactPlane = {
                object: info.bodyObject, collider: info.object, normal: new Vector3(c.ni.x * s, c.ni.y * s, c.ni.z * s),
                depth: -g - margin, point: new Vector3(pt.x, pt.y, pt.z),
            }
            this._planeInfo.set(plane, info)
            this._planeShape.set(plane, shape!)
            out.push(plane)
        }
        // the equations back to the pool (no allocation in the next query)
        for (const c of result) this._qPool.push(c)
        result.length = 0
        for (const f of this._qFriction) this._qFrictionPool.push(f)
        this._qFriction.length = 0
        return out
    }

    overlap(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, options?: PhysicsOverlapOptions): PhysicsContactPlane[] {
        const out: PhysicsContactPlane[] = []
        const w = this.world
        if (!w || !this._query) return out
        // the shape grown by the margin, its contacts' depths less the margin (a heightfield query can't grow: no margin)
        const margin = this._setQuery(shape, position, quaternion, options?.mask ?? 0xffff, Math.max(options?.margin ?? 0, 0))
        if (margin < 0) return out
        const candidates = this._qCandidates
        candidates.length = 0
        w.broadphase.aabbQuery(w, this._query.aabb, candidates)
        this._contacts(candidates, options, margin, out)
        // one plane per collider and direction (the deepest): a capsule's spheres touch a wall at several points
        for (let i = out.length - 1; i >= 0; i--) {
            const p = out[i]
            for (let k = 0; k < i; k++) {
                const o = out[k]
                if (o.collider !== p.collider || o.normal.dot(p.normal) < 0.999) continue
                if (p.depth > o.depth) out[k] = p
                out.splice(i, 1)
                break
            }
        }
        return out
    }

    /**
     * Sweeps the shape (cannon-es has no shape cast): overlaps along the translation in steps of a quarter of the shape's
     * width along it, where its bounds meet a candidate's, then bisection to the first contact (12 halvings). A collider the shape starts in and moves
     * out of is let go (as Rapier's cast with stopAtPenetration off).
     */
    shapeCast(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, translation: V3Like, options?: PhysicsQueryOptions, out?: PhysicsShapeHit): PhysicsShapeHit | null {
        return this._cast(shape, position, quaternion, translation, options, out, false)
    }

    /**
     * {@link shapeCast}, or with `ccd` the cast of the CCD sweep: the first collider shape met that pushes (not a ghost,
     * `collisionResponse` off: no contact is solved there, and moved to it the body went on through a wall behind it)
     * and that the shape isn't already in at the start (a body resting a little into the floor and moved deeper by
     * gravity is the contact solver's, and stopping there skipped the sweep).
     */
    private _cast(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, translation: V3Like, options: PhysicsQueryOptions | undefined, out: PhysicsShapeHit | undefined, ccd: boolean): PhysicsShapeHit | null {
        const w = this.world, q = this._query, C = this.C
        if (!w || !q || !C) return null
        const len = Math.hypot(translation.x, translation.y, translation.z)
        const mask = options?.mask ?? 0xffff
        // the candidates along the whole sweep
        if (this._setQuery(shape, position, quaternion, mask) < 0) return null
        const aabb = new C.AABB()
        aabb.copy(q.aabb)
        const aabb0Lo = aabb.lowerBound.clone(), aabb0Hi = aabb.upperBound.clone()
        q.position.set(position.x + translation.x, position.y + translation.y, position.z + translation.z)
        q.aabbNeedsUpdate = true
        q.updateAABB()
        aabb.extend(q.aabb)
        const candidates = this._qCandidates
        candidates.length = 0
        w.broadphase.aabbQuery(w, aabb, candidates)
        // only what the query can hit (the excluded, masked and sensor ones would only add samples)
        const cands = candidates.filter(b => (!ccd || b.collisionResponse) && b.shapes.some(sh => (!ccd || sh.collisionResponse) && this._passes(this._shapeInfo.get(sh), options)))
        if (!cands.length) return null
        const dir = _v2.set(translation.x, translation.y, translation.z)
        const planes: PhysicsContactPlane[] = []
        const skip = this._castSkip
        skip.clear()
        /** Planes blocking the move at fraction t: overlapping and moving into them (not the shapes in `skip`). */
        const blocking = (t: number) => {
            planes.length = 0
            this._setQuery(shape, {x: position.x + translation.x * t, y: position.y + translation.y * t, z: position.z + translation.z * t}, quaternion, mask)
            this._contacts(cands, options, 0, planes)
            let best: PhysicsContactPlane | null = null
            for (const p of planes) {
                if (!(p.depth > 0 && p.normal.dot(dir) < 0)) continue
                const sh = this._planeShape.get(p)!
                if (skip.size && skip.has(sh) || ccd && !sh.collisionResponse) continue
                if (!best || p.depth > best.depth) best = p
            }
            return best
        }
        let start = blocking(0)
        if (start && ccd) {
            // every shape it starts in and moves into, left to the solver
            for (const p of planes) if (p.depth > 0 && p.normal.dot(dir) < 0) skip.add(this._planeShape.get(p)!)
            start = null
        }
        if (start) {
            const h = this._shapeHit(start, 0, 0, out)
            h.startedInside = true
            return h
        }
        if (!(len > 0)) { skip.clear(); return null }
        // sampled in steps of a quarter of the shape's width along the sweep (see widthAlong), only where its bounds meet a
        // candidate's: the shapes can't touch elsewhere, and a thin shape's fine steps cost nothing in the open (a 2 mm
        // disc swept 3 m: 6,000 overlaps, 13 ms a cast; a few now)
        const dt = Math.max(widthAlong(shape, quaternion, {x: translation.x / len, y: translation.y / len, z: translation.z / len}) * 0.25, 1e-4) / len
        const spans = sweptSpans(aabb0Lo, aabb0Hi, translation, cands, this._sweepSpans)
        // each candidate's span sampled at its own step: a quarter of the span at most (a small obstacle met diagonally
        // overlaps for less than the shape's width along the sweep, and a step past the whole span sampled only its end,
        // where they part again). Spans are not merged: a wide body's span (a compound of parts far apart) would swallow
        // a small obstacle's and step over it. All samples in order, the first blocking one wins.
        const samples = this._sweepSamples
        samples.length = 0
        for (let s = 0; s < spans.length; s += 2) {
            const a = spans[s], b = spans[s + 1]
            const step = Math.min(dt, (b - a) / 4)
            if (!(step > 0)) continue
            for (let t = a + step; ; t += step) {
                const tt = Math.min(t, b)
                samples.push(tt)
                if (tt >= b) break
            }
        }
        samples.sort((x, y) => x - y)
        // lo: the last sample found clear (the start was, see `start`), the bisection's lower bound
        let lo = 0, hi = -1, hit: PhysicsContactPlane | null = null
        for (let i = 0; i < samples.length; i++) {
            const t = samples[i]
            if (i > 0 && t === samples[i - 1]) continue
            const bl = blocking(t)
            if (bl) { hi = t; hit = bl; break }
            lo = t
        }
        samples.length = 0
        if (hi < 0) { skip.clear(); return null }
        for (let k = 0; k < 12; k++) {
            const mid = (lo + hi) / 2
            const b = blocking(mid)
            if (b) { hi = mid; hit = b } else lo = mid
        }
        skip.clear()
        return this._shapeHit(hit!, lo, lo * len, out)
    }

    /** The collider shapes a CCD cast starts in (see {@link _cast}). */
    private readonly _castSkip = new Set<CANNON.Shape>()
    /** The collider shape of each plane the queries made. */
    private readonly _planeShape = new WeakMap<PhysicsContactPlane, CANNON.Shape>()

    private readonly _sweepSpans: number[] = []
    private readonly _sweepSamples: number[] = []

    private _shapeHit(p: PhysicsContactPlane, fraction: number, distance: number, out?: PhysicsShapeHit): PhysicsShapeHit {
        const info = this._planeInfo.get(p)!
        const h = this._hitOf(info, p.point, p.normal, distance, out ?? createPhysicsShapeHit())
        h.fraction = fraction
        h.startedInside = false
        return h
    }

    /** The collider of each plane the queries made (weak: the planes are the caller's). */
    private readonly _planeInfo = new WeakMap<PhysicsContactPlane, ColliderInfo>()
}

/**
 * A query capsule as a chain of spheres along its segment, at most half a radius apart (the surface dips by 3 % of the
 * radius between them): cannon-es's convex-convex contacts give wrong normals for a cylinder against a box face (seen
 * as +y planes on a wall beside a character), its sphere contacts are exact.
 */
function capsuleSpheres(C: CannonModule, radius: number, halfHeight: number): CannonShapePart[] {
    const n = Math.max(1, Math.ceil(2 * halfHeight / (radius / 2)))
    const parts: CannonShapePart[] = []
    for (let i = 0; i <= n; i++) parts.push({shape: new C.Sphere(radius), offset: new Vector3(0, -halfHeight + 2 * halfHeight * i / n, 0), orientation: new Quaternion()})
    return parts
}

/**
 * The shape's width along a unit direction `d` (world space; the shape turned by `q`, its axis local y): a sweep along
 * `d` sampled at a quarter of it has a sample while the shape enters anything lying across its path (a thin disc swept
 * along its axis is as wide as it is thick, not as its radius).
 */
function widthAlong(shape: PhysicsShape, q: Q4Like, d: V3Like): number {
    const l = _v3.set(d.x, d.y, d.z).applyQuaternion(_q3.set(-q.x, -q.y, -q.z, q.w))
    const ax = Math.abs(l.x), ay = Math.abs(l.y), az = Math.abs(l.z)
    const across = Math.sqrt(Math.max(0, 1 - ay * ay))
    switch (shape.type) {
    case 'box': return 2 * (shape.halfExtents.x * ax + shape.halfExtents.y * ay + shape.halfExtents.z * az)
    case 'sphere': return 2 * shape.radius
    case 'capsule': return 2 * (shape.radius + shape.halfHeight * ay)
    case 'cylinder': return 2 * (shape.halfHeight * ay + shape.radius * across)
    case 'cone': {
        // the tip at +halfHeight, the base circle at -halfHeight
        const tip = shape.halfHeight * l.y, base = -shape.halfHeight * l.y, r = shape.radius * across
        return Math.max(tip, base + r) - Math.min(tip, base - r)
    }
    case 'hull': return projectedWidth(shape.points, l)
    case 'trimesh': return projectedWidth(shape.vertices, l)
    // a heightfield query: steps of 0.025, as before
    default: return 0.1
    }
}

/**
 * The fractions of a sweep where the moving bounds (`lo`..`hi` at the start, moved by `t * translation`) meet each
 * body's bounds, one span per body (not merged: each is sampled at its own resolution), as [start, end, start, end,
 * ...] in `out`.
 */
function sweptSpans(lo: V3Like, hi: V3Like, translation: V3Like, bodies: readonly CANNON.Body[], out: number[]) {
    out.length = 0
    const axes = ['x', 'y', 'z'] as const
    for (const b of bodies) {
        let t0 = 0, t1 = 1
        for (const k of axes) {
            const d = translation[k], blo = b.aabb.lowerBound[k], bhi = b.aabb.upperBound[k]
            if (d === 0) {
                if (hi[k] < blo || lo[k] > bhi) { t0 = 1; t1 = 0; break }
                continue
            }
            // lo + t d <= bhi and hi + t d >= blo
            let a = (blo - hi[k]) / d, c = (bhi - lo[k]) / d
            if (a > c) { const x = a; a = c; c = x }
            if (a > t0) t0 = a
            if (c < t1) t1 = c
            if (t0 > t1) break
        }
        if (t0 <= t1) out.push(t0, t1)
    }
    return out
}

function projectedWidth(points: ArrayLike<number>, l: V3Like) {
    let lo = Infinity, hi = -Infinity
    for (let i = 0; i + 2 < points.length; i += 3) {
        const t = points[i] * l.x + points[i + 1] * l.y + points[i + 2] * l.z
        if (t < lo) lo = t
        if (t > hi) hi = t
    }
    return hi > lo ? hi - lo : 0
}

/**
 * Splits shape parts into groups of at most `size` near each other: halved at the median of their offsets along the
 * axis they spread most on, until small enough (a kd-tree's leaves).
 */
function chunkParts(parts: CannonShapePart[], size: number): CannonShapePart[][] {
    const out: CannonShapePart[][] = []
    const split = (list: CannonShapePart[]) => {
        if (list.length <= size) { out.push(list); return }
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
        for (const p of list) {
            const o = p.offset
            if (o.x < minX) minX = o.x; if (o.x > maxX) maxX = o.x
            if (o.y < minY) minY = o.y; if (o.y > maxY) maxY = o.y
            if (o.z < minZ) minZ = o.z; if (o.z > maxZ) maxZ = o.z
        }
        const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ
        const axis = dx >= dy && dx >= dz ? 'x' : dy >= dz ? 'y' : 'z'
        list.sort((a, b) => a.offset[axis] - b.offset[axis])
        const mid = list.length >> 1
        split(list.slice(0, mid))
        split(list.slice(mid))
    }
    split(parts.slice())
    return out
}

/** An adopted body's or provider's event options from the caller's. */
function setExternalOptions(ext: ExternalShapes, o: ExternalColliderOptions) {
    ext.contactEvents = !!o.contactEvents
    ext.hitEvents = !!o.hitEvents
    ext.hitThreshold = o.hitThreshold ?? 0
}
